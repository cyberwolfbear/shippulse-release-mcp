import type { JiraReceiptResult, JiraSyncResult, LiveJiraIssueSummary } from '../../../src/adapters/contracts';
import type { SignedGateReceipt } from '../../../src/domain/gateReceipt';
import type {
  CommitEntry,
  DriftReport,
  IncidentBlastRank,
  LinkedIncident,
  MinimumPathToGo,
  PullRequestRef,
  ReleaseCandidate,
  ReleaseGateEvaluation,
  ReleaseTrainEdge,
  ReleaseTrainPlan,
  RolloutWave,
  RolloutWaveNode,
  WhatIfOption
} from '../../../src/domain/types';
import type {
  CorrelatedPrContext,
  EnrichedRelease,
  GateReceiptResponse,
  ReleaseDashboard
} from '../../../src/service/releaseService';

export type {
  CommitEntry,
  CorrelatedPrContext,
  DriftReport,
  EnrichedRelease,
  GateReceiptResponse,
  IncidentBlastRank,
  JiraReceiptResult,
  JiraSyncResult,
  LinkedIncident,
  LiveJiraIssueSummary,
  MinimumPathToGo,
  PullRequestRef,
  ReleaseCandidate,
  ReleaseDashboard,
  ReleaseGateEvaluation,
  ReleaseTrainEdge,
  ReleaseTrainPlan,
  RolloutWave,
  RolloutWaveNode,
  SignedGateReceipt,
  WhatIfOption
};

export type McpToolName =
  | 'evaluate-release-gate'
  | 'detect-deploy-drift'
  | 'correlate-pr-context'
  | 'triage-incident-blast';

export interface HostContext {
  isPanel: boolean;
  issueKey?: string;
  colorMode: 'light' | 'dark';
}
