import { computeSafeRollbackBisection } from './incidentBisect';
import type { IncidentBlastRank, PullRequestRef, ReleaseCandidate } from './types';

export function rankIncidentBlastRadius(
  releases: readonly ReleaseCandidate[],
  serviceFilter?: string
): IncidentBlastRank[] {
  const filterNorm = serviceFilter?.trim().toLowerCase() ?? '';
  const ranked: IncidentBlastRank[] = [];

  for (const rel of releases) {
    if (filterNorm && rel.serviceName.trim().toLowerCase() !== filterNorm) {
      continue;
    }
    const prById = new Map<string, PullRequestRef>();
    for (const pr of rel.pullRequests) {
      const key = pr.id.trim().toLowerCase();
      if (key) {
        prById.set(key, pr);
      }
    }

    const seenIncidents = new Set<string>();
    for (const incident of rel.incidents) {
      if (incident.status === 'RESOLVED') {
        continue;
      }
      const incKey = incident.id.trim().toLowerCase();
      if (!incKey || seenIncidents.has(incKey)) {
        continue;
      }
      seenIncidents.add(incKey);

      const suspectPrs: PullRequestRef[] = [];
      const seenPrKeys = new Set<string>();
      for (const prId of incident.suspectPrIds) {
        const prKey = prId.trim().toLowerCase();
        if (!prKey || seenPrKeys.has(prKey)) {
          continue;
        }
        const match = prById.get(prKey);
        if (match) {
          seenPrKeys.add(prKey);
          suspectPrs.push(match);
        }
      }

      let priorityScore = incident.severity === 'P1' ? 68 : incident.severity === 'P2' ? 42 : 20;
      if (incident.status === 'OPEN') {
        priorityScore += 12;
      }
      if (suspectPrs.some((p) => p.touchesAuthOrInfra)) {
        priorityScore += 12;
      }
      if (suspectPrs.some((p) => p.ciStatus === 'FAILED')) {
        priorityScore += 8;
      }
      priorityScore = Math.min(100, priorityScore);

      const tier: IncidentBlastRank['tier'] =
        priorityScore >= 75 ? 'CRITICAL' : priorityScore >= 45 ? 'HIGH' : 'MODERATE';

      const recommendedAction =
        incident.severity === 'P1'
          ? `Hold ${rel.versionTag} promotion immediately and inspect suspect PR(s): ${suspectPrs.map((p) => p.id).join(', ') || 'unassigned'}.`
          : `Assign triage owner for ${incident.issueKey} before promoting ${rel.versionTag}.`;

      const bisect = computeSafeRollbackBisection(rel, suspectPrs);

      const entry: IncidentBlastRank = {
        incident,
        priorityScore,
        tier,
        affectedReleaseId: rel.id,
        suspectPrs,
        recommendedAction
      };
      if (bisect.safeRollbackSha) {
        entry.safeRollbackSha = bisect.safeRollbackSha;
      }
      if (bisect.safeRollbackTitle) {
        entry.safeRollbackTitle = bisect.safeRollbackTitle;
      }
      if (bisect.rollbackCaveat) {
        entry.rollbackCaveat = bisect.rollbackCaveat;
      }

      ranked.push(entry);
    }
  }

  ranked.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      a.incident.issueKey.localeCompare(b.incident.issueKey) ||
      a.affectedReleaseId.localeCompare(b.affectedReleaseId) ||
      a.incident.id.localeCompare(b.incident.id)
  );
  return ranked;
}
