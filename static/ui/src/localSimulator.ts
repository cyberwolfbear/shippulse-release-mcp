import { createSimulatorReleaseAdapter } from '../../../src/adapters/simulatorAdapter';
import { createMcpToolHandlers } from '../../../src/service/mcpHandlers';
import { ReleaseService } from '../../../src/service/releaseService';
import type {
  CorrelatedPrContext,
  EnrichedRelease,
  GateReceiptResponse,
  JiraSyncResult,
  McpToolName,
  ReleaseDashboard
} from './types';

const service = new ReleaseService(createSimulatorReleaseAdapter());
const tools = createMcpToolHandlers(service);

export async function simGetDashboard(): Promise<ReleaseDashboard> {
  return service.getDashboard();
}

export async function simGetIssueTriage(issueKey: string): Promise<CorrelatedPrContext> {
  const dash = await service.getDashboard();
  if (dash.releases.length === 0) {
    await service.loadDemoData();
  }
  return service.correlatePrOrIssue(issueKey.trim() || 'ENG-301');
}

export async function simLoadDemo(): Promise<ReleaseDashboard> {
  return service.loadDemoData();
}

export async function simReset(): Promise<ReleaseDashboard> {
  return service.resetData();
}

export async function simApprovePr(releaseId: string, prId: string): Promise<EnrichedRelease> {
  return service.approvePr(releaseId, prId);
}

export async function simRerunPrCi(releaseId: string, prId: string): Promise<EnrichedRelease> {
  return service.rerunPrCi(releaseId, prId);
}

export async function simResolveIncident(
  releaseId: string,
  incidentId: string
): Promise<EnrichedRelease> {
  return service.resolveIncident(releaseId, incidentId);
}

export async function simBackportHotfixes(releaseId: string): Promise<EnrichedRelease> {
  return service.backportHotfixes(releaseId);
}

export async function simPromoteRelease(
  releaseId: string
): Promise<{ ok: true; item: EnrichedRelease } | { ok: false; error: string }> {
  return service.promoteRelease(releaseId);
}

export async function simPostGateReceipt(
  releaseId: string,
  issueKey?: string
): Promise<GateReceiptResponse> {
  return service.postGateReceipt(releaseId, issueKey);
}

export async function simSyncLiveJiraIssues(): Promise<JiraSyncResult> {
  return service.syncLiveJiraIssues();
}

export async function simInvokeMcpTool(
  tool: McpToolName,
  args: Record<string, string>
): Promise<unknown> {
  switch (tool) {
    case 'evaluate-release-gate':
      return tools.evaluateReleaseGateTool(args);
    case 'detect-deploy-drift':
      return tools.detectDeployDriftTool(args);
    case 'correlate-pr-context':
      return tools.correlatePrContextTool(args);
    case 'triage-incident-blast':
      return tools.triageIncidentBlastTool(args);
  }
}
