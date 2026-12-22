import type { AdfDocument } from '../domain/gateReceipt';
import type { ReleaseCandidate } from '../domain/types';

export interface ReleaseWorkspaceState {
  releases: ReleaseCandidate[];
  simulated: boolean;
  initialized?: boolean;
  lastUpdatedAt: string;
}

export interface EngineerProfile {
  actorId: string;
  actorName: string;
}

export interface BitbucketSyncStatus {
  connected: boolean;
  simulated: boolean;
  degradedReason?: string;
  checkedAt: string;
}

export interface JiraReceiptResult {
  posted: boolean;
  simulated: boolean;
  issueKey: string;
  commentId?: string;
  httpStatus?: number;
  error?: string;
  postedAt: string;
}

export interface LiveJiraIssueSummary {
  key: string;
  summary: string;
  status: string;
  priority: string;
  issueType: string;
  updatedAt: string;
}

export interface JiraSyncResult {
  synced: boolean;
  simulated: boolean;
  issues: LiveJiraIssueSummary[];
  syncedAt: string;
  error?: string;
}

export interface ReleasePlatformAdapter {
  readonly mode: 'FORGE_LIVE' | 'SIMULATOR';
  loadState(): Promise<ReleaseWorkspaceState>;
  saveState(state: ReleaseWorkspaceState): Promise<void>;
  seedInitialState?(state: ReleaseWorkspaceState): Promise<ReleaseWorkspaceState>;
  getCurrentActor(): Promise<EngineerProfile>;
  checkBitbucketStatus(): Promise<BitbucketSyncStatus>;
  postJiraGateReceipt(issueKey: string, adfBody: AdfDocument): Promise<JiraReceiptResult>;
  fetchLiveJiraIssues(): Promise<JiraSyncResult>;
}
