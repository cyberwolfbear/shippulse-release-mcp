import type { CommitEntry, PullRequestRef, ReleaseCandidate } from './types';

export interface SafeRollbackBisection {
  safeRollbackSha?: string;
  safeRollbackTitle?: string;
  rollbackCaveat?: string;
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function parseEpoch(iso: string): number {
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

export function computeSafeRollbackBisection(
  release: ReleaseCandidate,
  suspectPrs: readonly PullRequestRef[]
): SafeRollbackBisection {
  const stagingMap = new Map<string, CommitEntry>();
  for (const commit of release.stagingCommits) {
    const key = normalizeKey(commit.sha);
    if (key) {
      stagingMap.set(key, commit);
    }
  }

  const sharedCommits: CommitEntry[] = [];
  const prodOnlyHotfixes: CommitEntry[] = [];

  for (const commit of release.productionCommits) {
    const key = normalizeKey(commit.sha);
    if (!key) {
      continue;
    }
    if (stagingMap.has(key)) {
      sharedCommits.push(commit);
    } else {
      prodOnlyHotfixes.push(commit);
    }
  }

  if (sharedCommits.length === 0) {
    return {
      rollbackCaveat:
        'No shared baseline commit exists between staging and production; manual rollback verification required.'
    };
  }

  const suspectPrKeys = new Set<string>(
    suspectPrs.map((p) => normalizeKey(p.id)).filter((k) => k.length > 0)
  );

  let earliestSuspectTs = Number.POSITIVE_INFINITY;
  for (const commit of release.stagingCommits) {
    if (commit.prId && suspectPrKeys.has(normalizeKey(commit.prId))) {
      const ts = parseEpoch(commit.committedAt);
      if (ts < earliestSuspectTs) {
        earliestSuspectTs = ts;
      }
    }
  }

  const preSuspectShared = sharedCommits.filter(
    (c) => parseEpoch(c.committedAt) < earliestSuspectTs
  );

  let anchor: CommitEntry;
  let fallbackCaveat: string | undefined;

  if (preSuspectShared.length > 0) {
    preSuspectShared.sort(
      (a, b) =>
        parseEpoch(b.committedAt) - parseEpoch(a.committedAt) ||
        normalizeKey(a.sha).localeCompare(normalizeKey(b.sha))
    );
    anchor = preSuspectShared[0] as CommitEntry;
  } else {
    sharedCommits.sort(
      (a, b) =>
        parseEpoch(a.committedAt) - parseEpoch(b.committedAt) ||
        normalizeKey(a.sha).localeCompare(normalizeKey(b.sha))
    );
    anchor = sharedCommits[0] as CommitEntry;
    fallbackCaveat =
      'Suspect PR predates or matches all shared commits; fell back to earliest shared baseline.';
  }

  const anchorTs = parseEpoch(anchor.committedAt);
  const newerHotfixes = prodOnlyHotfixes
    .filter((h) => parseEpoch(h.committedAt) > anchorTs)
    .sort((a, b) => normalizeKey(a.sha).localeCompare(normalizeKey(b.sha)));

  const caveats: string[] = [];
  if (fallbackCaveat) {
    caveats.push(fallbackCaveat);
  }
  if (newerHotfixes.length > 0) {
    const shas = newerHotfixes.map((h) => h.sha.trim().slice(0, 7)).join(', ');
    caveats.push(
      `Rolling back to ${anchor.sha.trim().slice(0, 7)} drops ${newerHotfixes.length} newer prod-only hotfix(es) (${shas}); cherry-pick or backport before rollback.`
    );
  }

  const result: SafeRollbackBisection = {
    safeRollbackSha: anchor.sha.trim(),
    safeRollbackTitle: anchor.title
  };
  if (caveats.length > 0) {
    result.rollbackCaveat = caveats.join(' ');
  }
  return result;
}
