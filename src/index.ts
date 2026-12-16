import Resolver from '@forge/resolver';
import { createForgeReleaseAdapter } from './adapters/forgeAdapter';
import { createMcpToolHandlers } from './mcpTools';
import { ReleaseService } from './service/releaseService';

function asPayloadObject(payload: unknown): Record<string, unknown> {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return payload as Record<string, unknown>;
  }
  return {};
}

const resolver = new Resolver();
const service = new ReleaseService(createForgeReleaseAdapter());
const mcpTools = createMcpToolHandlers(service);

resolver.define('getDashboard', async () => service.getDashboard());

resolver.define('getIssueTriage', async ({ payload, context }) => {
  const data = asPayloadObject(payload);
  const fromPayload =
    typeof data.issueKey === 'string' && data.issueKey.trim().length > 0
      ? data.issueKey.trim()
      : undefined;
  const ext = context?.extension as { issue?: { key?: string } } | undefined;
  const issueKey = fromPayload ?? ext?.issue?.key ?? 'ENG-301';
  const direct = await service.correlatePrOrIssue(issueKey);
  if (direct.found) {
    return direct;
  }
  const dash = await service.getDashboard();
  const fallbackIssue = dash.simulated
    ? dash.releases[0]?.release.pullRequests[0]?.issueKey
    : undefined;
  if (fallbackIssue) {
    const fallback = await service.correlatePrOrIssue(fallbackIssue);
    return { ...fallback, query: issueKey };
  }
  return direct;
});

resolver.define('loadDemoData', async () => service.loadDemoData());

resolver.define('resetData', async () => service.resetData());

resolver.define('approvePr', async ({ payload }) => {
  const data = asPayloadObject(payload);
  return service.approvePr(
    typeof data.releaseId === 'string' ? data.releaseId : '',
    typeof data.prId === 'string' ? data.prId : ''
  );
});

resolver.define('rerunPrCi', async ({ payload }) => {
  const data = asPayloadObject(payload);
  return service.rerunPrCi(
    typeof data.releaseId === 'string' ? data.releaseId : '',
    typeof data.prId === 'string' ? data.prId : ''
  );
});

resolver.define('resolveIncident', async ({ payload }) => {
  const data = asPayloadObject(payload);
  return service.resolveIncident(
    typeof data.releaseId === 'string' ? data.releaseId : '',
    typeof data.incidentId === 'string' ? data.incidentId : ''
  );
});

resolver.define('backportHotfixes', async ({ payload }) => {
  const data = asPayloadObject(payload);
  return service.backportHotfixes(typeof data.releaseId === 'string' ? data.releaseId : '');
});

resolver.define('promoteRelease', async ({ payload }) => {
  const data = asPayloadObject(payload);
  return service.promoteRelease(typeof data.releaseId === 'string' ? data.releaseId : '');
});

resolver.define('postGateReceipt', async ({ payload, context }) => {
  const data = asPayloadObject(payload);
  const ext = context?.extension as { issue?: { key?: string } } | undefined;
  const issueKey =
    typeof data.issueKey === 'string' && data.issueKey.trim().length > 0
      ? data.issueKey.trim()
      : ext?.issue?.key;
  return service.postGateReceipt(
    typeof data.releaseId === 'string' ? data.releaseId : '',
    issueKey
  );
});

resolver.define('syncLiveJiraIssues', async () => service.syncLiveJiraIssues());

resolver.define('invokeMcpTool', async ({ payload }) => {
  const data = asPayloadObject(payload);
  const tool = typeof data.tool === 'string' ? data.tool : '';
  switch (tool) {
    case 'evaluate-release-gate':
      return mcpTools.evaluateReleaseGateTool(data);
    case 'detect-deploy-drift':
      return mcpTools.detectDeployDriftTool(data);
    case 'correlate-pr-context':
      return mcpTools.correlatePrContextTool(data);
    case 'triage-incident-blast':
      return mcpTools.triageIncidentBlastTool(data);
    default:
      return { ok: false, error: 'Unknown MCP tool requested.' };
  }
});

export const handler = resolver.getDefinitions();
