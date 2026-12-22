import { detectEnvironmentDrift } from '../domain/driftDetector';
import { buildSignedGateReceipt } from '../domain/gateReceipt';
import type { SignedGateReceipt } from '../domain/gateReceipt';
import { rankIncidentBlastRadius } from '../domain/incidentTriage';
import { evaluateReleaseGate } from '../domain/releaseGate';
import { buildReleaseTrainPlan } from '../domain/releaseTrain';
import type {
  DriftReport,
  IncidentBlastRank,
  PullRequestRef,
  ReleaseCandidate,
  ReleaseGateEvaluation,
  ReleaseTrainPlan
} from '../domain/types';
import type {
  BitbucketSyncStatus,
  JiraReceiptResult,
  JiraSyncResult,
  ReleasePlatformAdapter,
  ReleaseWorkspaceState
} from '../adapters/contracts';
import { createDemoReleases } from '../adapters/simulatorAdapter';

export interface EnrichedRelease {
  release: ReleaseCandidate;
  gate: ReleaseGateEvaluation;
}

export interface ReleaseDashboard {
  mode: 'FORGE_LIVE' | 'SIMULATOR';
  simulated: boolean;
  actor: { actorId: string; actorName: string };
  bitbucket: BitbucketSyncStatus;
  releases: EnrichedRelease[];
  trainPlan: ReleaseTrainPlan;
  incidentRanks: IncidentBlastRank[];
  metrics: {
    totalReleases: number;
    goCount: number;
    holdCount: number;
    criticalDriftCount: number;
    openP1Count: number;
  };
}

export interface CorrelatedPrContext {
  found: boolean;
  query: string;
  pr?: PullRequestRef;
  releaseId?: string;
  serviceName?: string;
  versionTag?: string;
  environmentStatus?: ReleaseCandidate['environmentStatus'];
  gateVerdict?: ReleaseGateEvaluation['verdict'];
  gateScore?: number;
  gate?: ReleaseGateEvaluation;
  linkedIncidents: IncidentBlastRank[];
}

export interface GateReceiptResponse {
  receipt: SignedGateReceipt;
  jira: JiraReceiptResult;
}

function sanitizeQuery(input: unknown, maxLen = 64): string {
  if (typeof input !== 'string') {
    return '';
  }
  return input.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

export class ReleaseService {
  private readonly adapter: ReleasePlatformAdapter;

  constructor(adapter: ReleasePlatformAdapter) {
    this.adapter = adapter;
  }

  private findReleaseIndex(releases: readonly ReleaseCandidate[], idOrService: string): number {
    const q = sanitizeQuery(idOrService, 64).toLowerCase();
    return releases.findIndex(
      (r) => r.id.toLowerCase() === q || r.serviceName.trim().toLowerCase() === q
    );
  }

  private async ensureInitializedState(): Promise<ReleaseWorkspaceState> {
    const state = await this.adapter.loadState();
    if (
      this.adapter.mode === 'FORGE_LIVE' &&
      !state.initialized &&
      state.releases.length === 0
    ) {
      const seeded: ReleaseWorkspaceState = {
        releases: createDemoReleases(),
        simulated: true,
        initialized: true,
        lastUpdatedAt: new Date().toISOString()
      };
      if (this.adapter.seedInitialState) {
        return this.adapter.seedInitialState(seeded);
      }
      await this.adapter.saveState(seeded);
      return seeded;
    }
    return state;
  }

  async getDashboard(): Promise<ReleaseDashboard> {
    const [state, actor, bitbucket] = await Promise.all([
      this.ensureInitializedState(),
      this.adapter.getCurrentActor(),
      this.adapter.checkBitbucketStatus()
    ]);

    const enriched: EnrichedRelease[] = state.releases.map((release) => ({
      release,
      gate: evaluateReleaseGate(release)
    }));
    const gateMap = new Map<string, ReleaseGateEvaluation>(
      enriched.map((e) => [e.release.id, e.gate])
    );
    const trainPlan = buildReleaseTrainPlan(state.releases, gateMap);
    const incidentRanks = rankIncidentBlastRadius(state.releases);

    return {
      mode: this.adapter.mode,
      simulated: state.simulated || bitbucket.simulated,
      actor,
      bitbucket,
      releases: enriched,
      trainPlan,
      incidentRanks,
      metrics: {
        totalReleases: enriched.length,
        goCount: enriched.filter((e) => e.gate.verdict === 'GO').length,
        holdCount: enriched.filter((e) => e.gate.verdict === 'HOLD').length,
        criticalDriftCount: enriched.filter((e) => e.gate.drift.severity === 'CRITICAL').length,
        openP1Count: enriched.reduce((acc, e) => acc + e.gate.openP1Count, 0)
      }
    };
  }

  async loadDemoData(): Promise<ReleaseDashboard> {
    const releases = createDemoReleases();
    await this.adapter.saveState({
      releases,
      simulated: true,
      initialized: true,
      lastUpdatedAt: new Date().toISOString()
    });
    return this.getDashboard();
  }

  async resetData(): Promise<ReleaseDashboard> {
    await this.adapter.saveState({
      releases: [],
      simulated: this.adapter.mode === 'SIMULATOR',
      initialized: true,
      lastUpdatedAt: new Date().toISOString()
    });
    return this.getDashboard();
  }

  async evaluateGate(releaseIdOrService: string): Promise<ReleaseGateEvaluation | null> {
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, releaseIdOrService);
    const rel = idx >= 0 ? state.releases[idx] : undefined;
    return rel ? evaluateReleaseGate(rel) : null;
  }

  async detectDrift(releaseIdOrService: string): Promise<DriftReport | null> {
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, releaseIdOrService);
    const rel = idx >= 0 ? state.releases[idx] : undefined;
    return rel ? detectEnvironmentDrift(rel) : null;
  }

  async correlatePrOrIssue(issueOrPr: string): Promise<CorrelatedPrContext> {
    const safeQuery = sanitizeQuery(issueOrPr, 64);
    const q = safeQuery.toLowerCase();
    const state = await this.ensureInitializedState();

    for (const rel of state.releases) {
      const pr = rel.pullRequests.find(
        (p) => p.id.toLowerCase() === q || p.issueKey.toLowerCase() === q
      );
      if (pr) {
        const gate = evaluateReleaseGate(rel);
        const linkedIncidents = rankIncidentBlastRadius([rel]).filter((rank) =>
          rank.suspectPrs.some((sp) => sp.id === pr.id)
        );
        return {
          found: true,
          query: safeQuery,
          pr,
          releaseId: rel.id,
          serviceName: rel.serviceName,
          versionTag: rel.versionTag,
          environmentStatus: rel.environmentStatus,
          gateVerdict: gate.verdict,
          gateScore: gate.score,
          gate,
          linkedIncidents
        };
      }
    }

    return {
      found: false,
      query: safeQuery,
      linkedIncidents: []
    };
  }

  async triageIncidents(serviceName?: string): Promise<IncidentBlastRank[]> {
    const state = await this.ensureInitializedState();
    const safeFilter = sanitizeQuery(serviceName, 64);
    return rankIncidentBlastRadius(state.releases, safeFilter || undefined);
  }

  async approvePr(releaseId: string, prId: string): Promise<EnrichedRelease> {
    const safeRelId = sanitizeQuery(releaseId, 64);
    const safePrId = sanitizeQuery(prId, 32);
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, safeRelId);
    const existing = idx >= 0 ? state.releases[idx] : undefined;
    if (!existing) {
      throw new Error(`Release ${safeRelId} not found.`);
    }
    const prFound = existing.pullRequests.some(
      (p) => p.id.toLowerCase() === safePrId.toLowerCase()
    );
    if (!prFound) {
      throw new Error(`Pull request ${safePrId} not found in ${existing.id}.`);
    }
    const nowIso = new Date().toISOString();
    const updated: ReleaseCandidate = {
      ...existing,
      pullRequests: existing.pullRequests.map((p) =>
        p.id.toLowerCase() === safePrId.toLowerCase()
          ? { ...p, approvals: p.approvals + 1 }
          : p
      ),
      updatedAt: nowIso
    };
    const nextReleases = [...state.releases];
    nextReleases[idx] = updated;
    await this.adapter.saveState({ ...state, releases: nextReleases, lastUpdatedAt: nowIso });
    return { release: updated, gate: evaluateReleaseGate(updated) };
  }

  async rerunPrCi(releaseId: string, prId: string): Promise<EnrichedRelease> {
    const safeRelId = sanitizeQuery(releaseId, 64);
    const safePrId = sanitizeQuery(prId, 32);
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, safeRelId);
    const existing = idx >= 0 ? state.releases[idx] : undefined;
    if (!existing) {
      throw new Error(`Release ${safeRelId} not found.`);
    }
    const prFound = existing.pullRequests.some(
      (p) => p.id.toLowerCase() === safePrId.toLowerCase()
    );
    if (!prFound) {
      throw new Error(`Pull request ${safePrId} not found in ${existing.id}.`);
    }
    const nowIso = new Date().toISOString();
    const updated: ReleaseCandidate = {
      ...existing,
      pullRequests: existing.pullRequests.map((p) =>
        p.id.toLowerCase() === safePrId.toLowerCase() ? { ...p, ciStatus: 'PASSED' } : p
      ),
      updatedAt: nowIso
    };
    const nextReleases = [...state.releases];
    nextReleases[idx] = updated;
    await this.adapter.saveState({ ...state, releases: nextReleases, lastUpdatedAt: nowIso });
    return { release: updated, gate: evaluateReleaseGate(updated) };
  }

  async resolveIncident(releaseId: string, incidentId: string): Promise<EnrichedRelease> {
    const safeRelId = sanitizeQuery(releaseId, 64);
    const safeIncId = sanitizeQuery(incidentId, 32);
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, safeRelId);
    const existing = idx >= 0 ? state.releases[idx] : undefined;
    if (!existing) {
      throw new Error(`Release ${safeRelId} not found.`);
    }
    const incFound = existing.incidents.some(
      (i) => i.id.toLowerCase() === safeIncId.toLowerCase()
    );
    if (!incFound) {
      throw new Error(`Incident ${safeIncId} not found in ${existing.id}.`);
    }
    const nowIso = new Date().toISOString();
    const updated: ReleaseCandidate = {
      ...existing,
      incidents: existing.incidents.map((i) =>
        i.id.toLowerCase() === safeIncId.toLowerCase() ? { ...i, status: 'RESOLVED' } : i
      ),
      updatedAt: nowIso
    };
    const nextReleases = [...state.releases];
    nextReleases[idx] = updated;
    await this.adapter.saveState({ ...state, releases: nextReleases, lastUpdatedAt: nowIso });
    return { release: updated, gate: evaluateReleaseGate(updated) };
  }

  async backportHotfixes(releaseId: string): Promise<EnrichedRelease> {
    const safeRelId = sanitizeQuery(releaseId, 64);
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, safeRelId);
    const existing = idx >= 0 ? state.releases[idx] : undefined;
    if (!existing) {
      throw new Error(`Release ${safeRelId} not found.`);
    }
    const drift = detectEnvironmentDrift(existing);
    if (drift.hotfixOnlyInProd.length === 0) {
      return { release: existing, gate: evaluateReleaseGate(existing) };
    }
    const nowIso = new Date().toISOString();
    const updated: ReleaseCandidate = {
      ...existing,
      stagingCommits: [...existing.stagingCommits, ...drift.hotfixOnlyInProd],
      updatedAt: nowIso
    };
    const nextReleases = [...state.releases];
    nextReleases[idx] = updated;
    await this.adapter.saveState({ ...state, releases: nextReleases, lastUpdatedAt: nowIso });
    return { release: updated, gate: evaluateReleaseGate(updated) };
  }

  async promoteRelease(
    releaseId: string
  ): Promise<{ ok: true; item: EnrichedRelease } | { ok: false; error: string }> {
    const safeRelId = sanitizeQuery(releaseId, 64);
    const state = await this.ensureInitializedState();
    const idx = this.findReleaseIndex(state.releases, safeRelId);
    const existing = idx >= 0 ? state.releases[idx] : undefined;
    if (!existing) {
      return { ok: false, error: `Release ${safeRelId} not found.` };
    }
    if (existing.environmentStatus !== 'STAGING') {
      return {
        ok: false,
        error: `Release ${existing.id} cannot be promoted from ${existing.environmentStatus} state.`
      };
    }
    const gate = evaluateReleaseGate(existing);
    if (gate.verdict === 'HOLD') {
      return {
        ok: false,
        error: `Promotion blocked by HOLD gate (${gate.hardBlockers.join('; ')}).`
      };
    }
    const nowIso = new Date().toISOString();
    const updated: ReleaseCandidate = {
      ...existing,
      environmentStatus: 'PROMOTED',
      productionCommits: [...existing.stagingCommits],
      updatedAt: nowIso
    };
    const nextReleases = [...state.releases];
    nextReleases[idx] = updated;
    await this.adapter.saveState({ ...state, releases: nextReleases, lastUpdatedAt: nowIso });
    return { ok: true, item: { release: updated, gate: evaluateReleaseGate(updated) } };
  }

  async postGateReceipt(releaseId: string, issueKey?: string): Promise<GateReceiptResponse> {
    const safeRelId = sanitizeQuery(releaseId, 64);
    const [state, actor] = await Promise.all([
      this.ensureInitializedState(),
      this.adapter.getCurrentActor()
    ]);
    const idx = this.findReleaseIndex(state.releases, safeRelId);
    const existing = idx >= 0 ? state.releases[idx] : undefined;
    if (!existing) {
      throw new Error(`Release ${safeRelId} not found.`);
    }
    const gate = evaluateReleaseGate(existing);
    const explicitKey = sanitizeQuery(issueKey, 32).toUpperCase();
    const defaultReleaseKey = (
      existing.pullRequests[0]?.issueKey ||
      existing.incidents[0]?.issueKey ||
      'ENG-301'
    ).toUpperCase();
    const targetIssue = explicitKey || defaultReleaseKey;
    let receipt = buildSignedGateReceipt(existing, gate, actor.actorName, targetIssue);
    let jira = await this.adapter.postJiraGateReceipt(targetIssue, receipt.adfBody);

    const canFallbackToLiveIssue =
      !jira.posted &&
      this.adapter.mode === 'FORGE_LIVE' &&
      state.simulated &&
      (!explicitKey || explicitKey === defaultReleaseKey) &&
      (jira.httpStatus === undefined || jira.httpStatus === 404);

    if (canFallbackToLiveIssue) {
      const liveSync = await this.adapter.fetchLiveJiraIssues();
      const liveIssueKey = liveSync.synced ? liveSync.issues[0]?.key : undefined;
      if (liveIssueKey && liveIssueKey.toUpperCase() !== targetIssue) {
        const fallbackKey = liveIssueKey.toUpperCase();
        receipt = buildSignedGateReceipt(existing, gate, actor.actorName, fallbackKey);
        jira = await this.adapter.postJiraGateReceipt(fallbackKey, receipt.adfBody);
      }
    }

    return { receipt, jira };
  }

  async syncLiveJiraIssues(): Promise<JiraSyncResult> {
    return this.adapter.fetchLiveJiraIssues();
  }
}
