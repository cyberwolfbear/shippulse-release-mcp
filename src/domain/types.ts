export type CiStatus = 'PASSED' | 'RUNNING' | 'FAILED';

export type IncidentSeverity = 'P1' | 'P2' | 'P3';

export type ReleaseVerdict = 'GO' | 'CAUTION' | 'HOLD';

export type DriftSeverity = 'NONE' | 'LOW' | 'ELEVATED' | 'CRITICAL';

export interface CommitEntry {
  sha: string;
  title: string;
  author: string;
  prId?: string;
  committedAt: string;
}

export interface PullRequestRef {
  id: string;
  issueKey: string;
  title: string;
  author: string;
  approvals: number;
  requiredApprovals: number;
  ciStatus: CiStatus;
  touchesAuthOrInfra: boolean;
  mergedToStaging: boolean;
  repoSlug: string;
}

export interface LinkedIncident {
  id: string;
  issueKey: string;
  title: string;
  severity: IncidentSeverity;
  status: 'OPEN' | 'MITIGATED' | 'RESOLVED';
  serviceName: string;
  suspectPrIds: string[];
  openedAt: string;
}

export interface ReleaseCandidate {
  id: string;
  serviceName: string;
  versionTag: string;
  repoSlug: string;
  environmentStatus: 'STAGING' | 'PROMOTED' | 'ROLLED_BACK';
  stagingSoakHours: number;
  dependsOn?: string[];
  pullRequests: PullRequestRef[];
  stagingCommits: CommitEntry[];
  productionCommits: CommitEntry[];
  incidents: LinkedIncident[];
  updatedAt: string;
}

export interface DriftReport {
  releaseId: string;
  serviceName: string;
  pendingInStaging: CommitEntry[];
  hotfixOnlyInProd: CommitEntry[];
  sharedCount: number;
  symmetricDeltaCount: number;
  severity: DriftSeverity;
  overwriteRiskWarning?: string;
}

export interface ReleaseGateEvaluation {
  releaseId: string;
  serviceName: string;
  versionTag: string;
  score: number;
  verdict: ReleaseVerdict;
  hardBlockers: string[];
  warnings: string[];
  prCoveragePercent: number;
  ciPassingPercent: number;
  openP1Count: number;
  openP2Count: number;
  drift: DriftReport;
}

export interface IncidentBlastRank {
  incident: LinkedIncident;
  priorityScore: number;
  tier: 'CRITICAL' | 'HIGH' | 'MODERATE';
  affectedReleaseId: string;
  suspectPrs: PullRequestRef[];
  recommendedAction: string;
  safeRollbackSha?: string;
  safeRollbackTitle?: string;
  rollbackCaveat?: string;
}

export type WhatIfActionKind =
  | 'APPROVE_PR'
  | 'RERUN_CI'
  | 'BACKPORT_HOTFIXES'
  | 'RESOLVE_INCIDENT';

export interface WhatIfOption {
  id: string;
  kind: WhatIfActionKind;
  label: string;
  targetId: string;
  scoreDelta: number;
  clearsHardBlocker: boolean;
  projectedScore: number;
  projectedVerdict: ReleaseVerdict;
}

export interface MinimumPathToGo {
  alreadyGo: boolean;
  reachable: boolean;
  targetVerdict: ReleaseVerdict;
  projectedScore: number;
  steps: WhatIfOption[];
}

export interface RolloutWaveNode {
  releaseId: string;
  serviceName: string;
  versionTag: string;
  waveIndex: number;
  directScore: number;
  directVerdict: ReleaseVerdict;
  effectiveVerdict: ReleaseVerdict;
  transitiveBlockers: string[];
  dependsOnServices: string[];
  whatIfOptions: WhatIfOption[];
  minPathToGo: MinimumPathToGo;
}

export interface RolloutWave {
  waveIndex: number;
  nodes: RolloutWaveNode[];
}

export interface ReleaseTrainEdge {
  fromReleaseId: string;
  toReleaseId: string;
  fromService: string;
  toService: string;
  blocked: boolean;
}

export interface ReleaseTrainPlan {
  waves: RolloutWave[];
  edges: ReleaseTrainEdge[];
  hasCycle: boolean;
  blockedCount: number;
  readyCount: number;
}
