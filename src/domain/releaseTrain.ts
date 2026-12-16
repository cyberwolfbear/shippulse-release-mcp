import { detectEnvironmentDrift } from './driftDetector';
import { effectiveRequiredApprovals, evaluateReleaseGate } from './releaseGate';
import type {
  MinimumPathToGo,
  ReleaseCandidate,
  ReleaseGateEvaluation,
  ReleaseTrainEdge,
  ReleaseTrainPlan,
  ReleaseVerdict,
  RolloutWave,
  RolloutWaveNode,
  WhatIfOption
} from './types';

function normalizeService(name: string): string {
  return name.trim().toLowerCase();
}

export function applyWhatIfActions(
  release: ReleaseCandidate,
  selectedActionIds: ReadonlySet<string>
): ReleaseCandidate {
  let nextPrs = release.pullRequests.map((pr) => ({ ...pr }));
  let nextIncidents = release.incidents.map((inc) => ({ ...inc }));
  let nextStagingCommits = release.stagingCommits.map((c) => ({ ...c }));

  for (const actionId of selectedActionIds) {
    if (actionId.startsWith('approve:')) {
      const targetPr = actionId.slice('approve:'.length).toLowerCase();
      nextPrs = nextPrs.map((pr) => {
        if (pr.id.toLowerCase() !== targetPr) {
          return pr;
        }
        const needed = effectiveRequiredApprovals(pr);
        return { ...pr, approvals: Math.max(pr.approvals, needed) };
      });
    } else if (actionId.startsWith('rerun:')) {
      const targetPr = actionId.slice('rerun:'.length).toLowerCase();
      nextPrs = nextPrs.map((pr) =>
        pr.id.toLowerCase() === targetPr ? { ...pr, ciStatus: 'PASSED' } : pr
      );
    } else if (actionId === `backport:${release.id}`) {
      const drift = detectEnvironmentDrift({
        ...release,
        stagingCommits: nextStagingCommits
      });
      if (drift.hotfixOnlyInProd.length > 0) {
        nextStagingCommits = [...nextStagingCommits, ...drift.hotfixOnlyInProd];
      }
    } else if (actionId.startsWith('resolve:')) {
      const targetInc = actionId.slice('resolve:'.length).toLowerCase();
      nextIncidents = nextIncidents.map((inc) =>
        inc.id.toLowerCase() === targetInc ? { ...inc, status: 'RESOLVED' } : inc
      );
    }
  }

  return {
    ...release,
    pullRequests: nextPrs,
    incidents: nextIncidents,
    stagingCommits: nextStagingCommits
  };
}

export function buildWhatIfOptions(
  release: ReleaseCandidate,
  baseGate?: ReleaseGateEvaluation
): WhatIfOption[] {
  const gate = baseGate ?? evaluateReleaseGate(release);
  const candidates: Array<{
    id: string;
    kind: WhatIfOption['kind'];
    label: string;
    targetId: string;
  }> = [];

  for (const pr of release.pullRequests) {
    const req = effectiveRequiredApprovals(pr);
    if (pr.approvals < req) {
      const deficit = req - pr.approvals;
      candidates.push({
        id: `approve:${pr.id}`,
        kind: 'APPROVE_PR',
        label: `Approve ${pr.id} (+${deficit})`,
        targetId: pr.id
      });
    }
    if (pr.ciStatus !== 'PASSED') {
      candidates.push({
        id: `rerun:${pr.id}`,
        kind: 'RERUN_CI',
        label: `Pass CI on ${pr.id}`,
        targetId: pr.id
      });
    }
  }

  if (gate.drift.hotfixOnlyInProd.length > 0) {
    candidates.push({
      id: `backport:${release.id}`,
      kind: 'BACKPORT_HOTFIXES',
      label: `Backport ${gate.drift.hotfixOnlyInProd.length} prod hotfix(es)`,
      targetId: release.id
    });
  }

  for (const inc of release.incidents) {
    if (inc.status !== 'RESOLVED') {
      candidates.push({
        id: `resolve:${inc.id}`,
        kind: 'RESOLVE_INCIDENT',
        label: `Resolve ${inc.severity} ${inc.issueKey}`,
        targetId: inc.id
      });
    }
  }

  const options: WhatIfOption[] = candidates.map((cand) => {
    const simulated = applyWhatIfActions(release, new Set([cand.id]));
    const simGate = evaluateReleaseGate(simulated);
    return {
      ...cand,
      scoreDelta: simGate.score - gate.score,
      clearsHardBlocker: simGate.hardBlockers.length < gate.hardBlockers.length,
      projectedScore: simGate.score,
      projectedVerdict: simGate.verdict
    };
  });

  options.sort(
    (a, b) =>
      Number(b.clearsHardBlocker) - Number(a.clearsHardBlocker) ||
      b.scoreDelta - a.scoreDelta ||
      a.id.localeCompare(b.id)
  );
  return options;
}

export function solveMinimumPathToGo(
  release: ReleaseCandidate,
  options: readonly WhatIfOption[],
  baseGate?: ReleaseGateEvaluation
): MinimumPathToGo {
  const gate = baseGate ?? evaluateReleaseGate(release);
  if (gate.verdict === 'GO') {
    return {
      alreadyGo: true,
      reachable: true,
      targetVerdict: 'GO',
      projectedScore: gate.score,
      steps: []
    };
  }

  if (options.length === 0) {
    return {
      alreadyGo: false,
      reachable: false,
      targetVerdict: gate.verdict,
      projectedScore: gate.score,
      steps: []
    };
  }

  const bounded = options.slice(0, 10);
  const n = bounded.length;
  const maxMask = 1 << n;

  let bestGoMask = -1;
  let bestGoSize = n + 1;
  let bestGoScore = -1;

  let bestAnyMask = 0;
  let bestAnyVerdictRank = gate.verdict === 'CAUTION' ? 1 : 0;
  let bestAnyScore = gate.score;
  let bestAnySize = 0;

  for (let mask = 1; mask < maxMask; mask += 1) {
    let size = 0;
    const picked = new Set<string>();
    for (let i = 0; i < n; i += 1) {
      if ((mask & (1 << i)) !== 0) {
        size += 1;
        const opt = bounded[i];
        if (opt) {
          picked.add(opt.id);
        }
      }
    }

    if (bestGoMask !== -1 && size > bestGoSize) {
      continue;
    }

    const simGate = evaluateReleaseGate(applyWhatIfActions(release, picked));
    const vRank = simGate.verdict === 'GO' ? 2 : simGate.verdict === 'CAUTION' ? 1 : 0;

    if (simGate.verdict === 'GO') {
      if (size < bestGoSize || (size === bestGoSize && simGate.score > bestGoScore)) {
        bestGoMask = mask;
        bestGoSize = size;
        bestGoScore = simGate.score;
      }
    }

    if (
      vRank > bestAnyVerdictRank ||
      (vRank === bestAnyVerdictRank && simGate.score > bestAnyScore) ||
      (vRank === bestAnyVerdictRank && simGate.score === bestAnyScore && size < bestAnySize)
    ) {
      bestAnyMask = mask;
      bestAnyVerdictRank = vRank;
      bestAnyScore = simGate.score;
      bestAnySize = size;
    }
  }

  const chosenMask = bestGoMask !== -1 ? bestGoMask : bestAnyMask;
  const steps: WhatIfOption[] = [];
  for (let i = 0; i < n; i += 1) {
    if ((chosenMask & (1 << i)) !== 0) {
      const opt = bounded[i];
      if (opt) {
        steps.push(opt);
      }
    }
  }

  const targetVerdict: ReleaseVerdict =
    bestGoMask !== -1 ? 'GO' : bestAnyVerdictRank === 1 ? 'CAUTION' : 'HOLD';

  return {
    alreadyGo: false,
    reachable: bestGoMask !== -1,
    targetVerdict,
    projectedScore: bestGoMask !== -1 ? bestGoScore : bestAnyScore,
    steps
  };
}

export function buildReleaseTrainPlan(
  releases: readonly ReleaseCandidate[],
  gatesByReleaseId?: ReadonlyMap<string, ReleaseGateEvaluation>
): ReleaseTrainPlan {
  const byService = new Map<string, ReleaseCandidate>();
  const gateByService = new Map<string, ReleaseGateEvaluation>();

  for (const rel of releases) {
    const key = normalizeService(rel.serviceName);
    if (!key) {
      continue;
    }
    byService.set(key, rel);
    const gate = gatesByReleaseId?.get(rel.id) ?? evaluateReleaseGate(rel);
    gateByService.set(key, gate);
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  const validParents = new Map<string, string[]>();

  for (const key of byService.keys()) {
    inDegree.set(key, 0);
    dependents.set(key, []);
    validParents.set(key, []);
  }

  for (const [svcKey, rel] of byService.entries()) {
    const seenDeps = new Set<string>();
    for (const rawDep of rel.dependsOn ?? []) {
      const depKey = normalizeService(rawDep);
      if (!depKey || depKey === svcKey || !byService.has(depKey) || seenDeps.has(depKey)) {
        continue;
      }
      seenDeps.add(depKey);
      dependents.get(depKey)?.push(svcKey);
      validParents.get(svcKey)?.push(depKey);
      inDegree.set(svcKey, (inDegree.get(svcKey) ?? 0) + 1);
    }
  }

  const waveAssignments = new Map<string, number>();
  const waveBuckets: string[][] = [];
  let frontier = Array.from(byService.keys())
    .filter((k) => (inDegree.get(k) ?? 0) === 0)
    .sort((a, b) => a.localeCompare(b));

  let waveIdx = 0;
  while (frontier.length > 0) {
    waveBuckets.push(frontier);
    const nextFrontierSet = new Set<string>();
    for (const u of frontier) {
      waveAssignments.set(u, waveIdx);
      for (const v of dependents.get(u) ?? []) {
        const nextDeg = (inDegree.get(v) ?? 0) - 1;
        inDegree.set(v, nextDeg);
        if (nextDeg === 0) {
          nextFrontierSet.add(v);
        }
      }
    }
    frontier = Array.from(nextFrontierSet).sort((a, b) => a.localeCompare(b));
    waveIdx += 1;
  }

  const remaining = Array.from(byService.keys())
    .filter((k) => !waveAssignments.has(k))
    .sort((a, b) => a.localeCompare(b));
  const hasCycle = remaining.length > 0;
  if (hasCycle) {
    waveBuckets.push(remaining);
    for (const k of remaining) {
      waveAssignments.set(k, waveIdx);
    }
  }

  const transitiveBlockersSets = new Map<string, Set<string>>();
  const effectiveVerdictMap = new Map<string, ReleaseVerdict>();
  const allOrderedKeys = waveBuckets.flat();

  for (const svcKey of allOrderedKeys) {
    const gate = gateByService.get(svcKey);
    if (gate) {
      effectiveVerdictMap.set(svcKey, gate.verdict);
      transitiveBlockersSets.set(svcKey, new Set<string>());
    }
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const svcKey of allOrderedKeys) {
      const rel = byService.get(svcKey);
      const gate = gateByService.get(svcKey);
      const blockers = transitiveBlockersSets.get(svcKey);
      if (!rel || !gate || !blockers) {
        continue;
      }
      const prevSize = blockers.size;
      for (const parentKey of validParents.get(svcKey) ?? []) {
        const parentRel = byService.get(parentKey);
        const parentEff = effectiveVerdictMap.get(parentKey);
        if (parentRel && parentEff === 'HOLD') {
          if (parentRel.serviceName !== rel.serviceName) {
            blockers.add(parentRel.serviceName);
          }
          for (const upstream of transitiveBlockersSets.get(parentKey) ?? []) {
            if (upstream !== rel.serviceName) {
              blockers.add(upstream);
            }
          }
        }
      }
      const nextEff: ReleaseVerdict =
        gate.verdict === 'HOLD' || blockers.size > 0 ? 'HOLD' : gate.verdict;
      if (blockers.size !== prevSize || effectiveVerdictMap.get(svcKey) !== nextEff) {
        effectiveVerdictMap.set(svcKey, nextEff);
        changed = true;
      }
    }
  }

  const transitiveBlockersMap = new Map<string, string[]>();
  for (const [svcKey, set] of transitiveBlockersSets.entries()) {
    transitiveBlockersMap.set(
      svcKey,
      Array.from(set).sort((a, b) => a.localeCompare(b))
    );
  }

  const waves: RolloutWave[] = waveBuckets.map((bucket, idx) => {
    const nodes: RolloutWaveNode[] = [];
    for (const svcKey of bucket) {
      const rel = byService.get(svcKey);
      const gate = gateByService.get(svcKey);
      if (!rel || !gate) {
        continue;
      }
      const whatIfOptions = buildWhatIfOptions(rel, gate);
      const minPathToGo = solveMinimumPathToGo(rel, whatIfOptions, gate);
      const deps = (validParents.get(svcKey) ?? [])
        .map((p) => byService.get(p)?.serviceName ?? p)
        .sort((a, b) => a.localeCompare(b));

      nodes.push({
        releaseId: rel.id,
        serviceName: rel.serviceName,
        versionTag: rel.versionTag,
        waveIndex: idx,
        directScore: gate.score,
        directVerdict: gate.verdict,
        effectiveVerdict: effectiveVerdictMap.get(svcKey) ?? gate.verdict,
        transitiveBlockers: transitiveBlockersMap.get(svcKey) ?? [],
        dependsOnServices: deps,
        whatIfOptions,
        minPathToGo
      });
    }
    return { waveIndex: idx, nodes };
  });

  const edges: ReleaseTrainEdge[] = [];
  for (const [svcKey, parents] of validParents.entries()) {
    const toRel = byService.get(svcKey);
    if (!toRel) {
      continue;
    }
    for (const parentKey of parents) {
      const fromRel = byService.get(parentKey);
      if (!fromRel) {
        continue;
      }
      const blocked = effectiveVerdictMap.get(parentKey) === 'HOLD';
      edges.push({
        fromReleaseId: fromRel.id,
        toReleaseId: toRel.id,
        fromService: fromRel.serviceName,
        toService: toRel.serviceName,
        blocked
      });
    }
  }
  edges.sort(
    (a, b) =>
      a.fromService.localeCompare(b.fromService) || a.toService.localeCompare(b.toService)
  );

  let blockedCount = 0;
  let readyCount = 0;
  for (const eff of effectiveVerdictMap.values()) {
    if (eff === 'HOLD') {
      blockedCount += 1;
    } else if (eff === 'GO') {
      readyCount += 1;
    }
  }

  return {
    waves,
    edges,
    hasCycle,
    blockedCount,
    readyCount
  };
}
