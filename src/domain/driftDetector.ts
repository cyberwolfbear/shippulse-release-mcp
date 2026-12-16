import type { CommitEntry, DriftReport, DriftSeverity, ReleaseCandidate } from './types';

function normalizeSha(sha: string): string {
  return sha.trim().toLowerCase();
}

export function detectEnvironmentDrift(release: ReleaseCandidate): DriftReport {
  const stagingMap = new Map<string, CommitEntry>();
  for (const commit of release.stagingCommits) {
    const key = normalizeSha(commit.sha);
    if (key) {
      stagingMap.set(key, commit);
    }
  }

  const prodMap = new Map<string, CommitEntry>();
  for (const commit of release.productionCommits) {
    const key = normalizeSha(commit.sha);
    if (key) {
      prodMap.set(key, commit);
    }
  }

  const pendingInStaging: CommitEntry[] = [];
  let sharedCount = 0;
  for (const [key, commit] of stagingMap.entries()) {
    if (prodMap.has(key)) {
      sharedCount += 1;
    } else {
      pendingInStaging.push(commit);
    }
  }

  const hotfixOnlyInProd: CommitEntry[] = [];
  for (const [key, commit] of prodMap.entries()) {
    if (!stagingMap.has(key)) {
      hotfixOnlyInProd.push(commit);
    }
  }

  pendingInStaging.sort((a, b) => normalizeSha(a.sha).localeCompare(normalizeSha(b.sha)));
  hotfixOnlyInProd.sort((a, b) => normalizeSha(a.sha).localeCompare(normalizeSha(b.sha)));

  const symmetricDeltaCount = pendingInStaging.length + hotfixOnlyInProd.length;

  let severity: DriftSeverity = 'NONE';
  if (hotfixOnlyInProd.length > 0) {
    severity = 'CRITICAL';
  } else if (pendingInStaging.length >= 6) {
    severity = 'ELEVATED';
  } else if (pendingInStaging.length > 0) {
    severity = 'LOW';
  }

  const report: DriftReport = {
    releaseId: release.id,
    serviceName: release.serviceName,
    pendingInStaging,
    hotfixOnlyInProd,
    sharedCount,
    symmetricDeltaCount,
    severity
  };

  if (hotfixOnlyInProd.length > 0) {
    report.overwriteRiskWarning = `${hotfixOnlyInProd.length} production hotfix commit(s) missing from staging would be overwritten if deployed now.`;
  }

  return report;
}
