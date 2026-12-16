import { detectEnvironmentDrift } from './driftDetector';
import type {
  LinkedIncident,
  PullRequestRef,
  ReleaseCandidate,
  ReleaseGateEvaluation,
  ReleaseVerdict
} from './types';

const ISO_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

export function isValidIsoTimestamp(value: string): boolean {
  const trimmed = value.trim();
  const match = ISO_TIMESTAMP_RE.exec(trimmed);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return false;
  }
  return Number.isFinite(Date.parse(trimmed));
}

function deduplicateById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    const key = item.id.trim().toLowerCase();
    if (key) {
      seen.set(key, item);
    }
  }
  return Array.from(seen.values());
}

export function effectiveRequiredApprovals(pr: PullRequestRef): number {
  const base =
    Number.isFinite(pr.requiredApprovals) && pr.requiredApprovals > 0
      ? Math.round(pr.requiredApprovals)
      : 1;
  return pr.touchesAuthOrInfra ? Math.max(2, base) : base;
}

function normalizedApprovals(pr: PullRequestRef): number {
  return Number.isFinite(pr.approvals) ? Math.max(0, Math.floor(pr.approvals)) : 0;
}

export function evaluateReleaseGate(release: ReleaseCandidate): ReleaseGateEvaluation {
  const drift = detectEnvironmentDrift(release);
  const uniquePrs = deduplicateById<PullRequestRef>(release.pullRequests);
  const uniqueIncidents = deduplicateById<LinkedIncident>(release.incidents);
  const hardBlockers: string[] = [];
  const warnings: string[] = [];

  const openIncidents = uniqueIncidents.filter((i) => i.status === 'OPEN');
  const openP1 = openIncidents.filter((i) => i.severity === 'P1');
  const openP2 = openIncidents.filter((i) => i.severity === 'P2');

  if (openP1.length > 0) {
    hardBlockers.push(
      `${openP1.length} open P1 incident(s): ${openP1.map((i) => i.issueKey).join(', ')}`
    );
  }

  const failingPrs = uniquePrs.filter((p) => p.ciStatus === 'FAILED');
  if (failingPrs.length > 0) {
    hardBlockers.push(`CI pipeline FAILED on ${failingPrs.map((p) => p.id).join(', ')}`);
  }

  const underReviewedSensitive = uniquePrs.filter(
    (p) => p.touchesAuthOrInfra && normalizedApprovals(p) < effectiveRequiredApprovals(p)
  );
  if (underReviewedSensitive.length > 0) {
    hardBlockers.push(
      `Auth/infra PR(s) missing >=2 peer approvals: ${underReviewedSensitive.map((p) => p.id).join(', ')}`
    );
  }

  if (drift.hotfixOnlyInProd.length > 0) {
    hardBlockers.push(
      `Unbackported production hotfix drift (${drift.hotfixOnlyInProd.map((c) => c.sha.trim().slice(0, 7)).join(', ')})`
    );
  }

  const totalPrs = uniquePrs.length;
  const approvedPrs = uniquePrs.filter(
    (p) => normalizedApprovals(p) >= effectiveRequiredApprovals(p)
  ).length;
  const passedCiPrs = uniquePrs.filter((p) => p.ciStatus === 'PASSED').length;

  const prCoveragePercent = totalPrs > 0 ? Math.round((approvedPrs / totalPrs) * 100) : 100;
  const ciPassingPercent = totalPrs > 0 ? Math.round((passedCiPrs / totalPrs) * 100) : 100;

  let score = 100;
  if (prCoveragePercent < 100) {
    const deficit = Math.round(((100 - prCoveragePercent) / 100) * 30);
    score -= deficit;
    warnings.push(`PR approval coverage is ${prCoveragePercent}% (${approvedPrs}/${totalPrs}).`);
  }
  if (ciPassingPercent < 100) {
    const deficit = Math.round(((100 - ciPassingPercent) / 100) * 35);
    score -= deficit;
    warnings.push(`CI pass rate is ${ciPassingPercent}% (${passedCiPrs}/${totalPrs}).`);
  }
  if (openP1.length > 0) {
    score -= Math.min(45, openP1.length * 35);
  }
  if (openP2.length > 0) {
    score -= Math.min(20, openP2.length * 10);
    warnings.push(`${openP2.length} open P2 incident(s) linked to ${release.serviceName}.`);
  }
  if (drift.hotfixOnlyInProd.length > 0) {
    score -= 25;
  } else if (drift.severity === 'ELEVATED') {
    score -= 10;
    warnings.push(`${drift.pendingInStaging.length} unshipped commits queued in staging.`);
  }

  const soakHours =
    Number.isFinite(release.stagingSoakHours) && release.stagingSoakHours >= 0
      ? release.stagingSoakHours
      : 0;
  if (soakHours < 2 && totalPrs > 0) {
    score -= 8;
    warnings.push(`Staging soak time is only ${soakHours}h (recommended >= 2h).`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let verdict: ReleaseVerdict = 'GO';
  if (hardBlockers.length > 0 || score < 55) {
    verdict = 'HOLD';
  } else if (score < 80) {
    verdict = 'CAUTION';
  }

  return {
    releaseId: release.id,
    serviceName: release.serviceName,
    versionTag: release.versionTag,
    score,
    verdict,
    hardBlockers,
    warnings,
    prCoveragePercent,
    ciPassingPercent,
    openP1Count: openP1.length,
    openP2Count: openP2.length,
    drift
  };
}
