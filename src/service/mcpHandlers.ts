import type { ReleaseService } from './releaseService';

function asRecord(input: unknown): Record<string, unknown> {
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    return input as Record<string, unknown>;
  }
  return {};
}

function sanitizeInput(input: unknown, maxLen = 64): string {
  if (typeof input !== 'string') {
    return '';
  }
  return input.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

export function createMcpToolHandlers(service: ReleaseService) {
  return {
    async evaluateReleaseGateTool(payload: unknown) {
      const data = asRecord(payload);
      const releaseId = sanitizeInput(data.releaseId);
      const gate = await service.evaluateGate(releaseId);
      if (!gate) {
        return { ok: false, error: `Release ${releaseId || '(missing)'} not found.` };
      }
      return { ok: true, tool: 'evaluate-release-gate', gate };
    },

    async detectDeployDriftTool(payload: unknown) {
      const data = asRecord(payload);
      const releaseId = sanitizeInput(data.releaseId);
      const drift = await service.detectDrift(releaseId);
      if (!drift) {
        return { ok: false, error: `Release ${releaseId || '(missing)'} not found.` };
      }
      return { ok: true, tool: 'detect-deploy-drift', drift };
    },

    async correlatePrContextTool(payload: unknown) {
      const data = asRecord(payload);
      const issueOrPr = sanitizeInput(data.issueOrPr);
      const context = await service.correlatePrOrIssue(issueOrPr);
      return { ok: context.found, tool: 'correlate-pr-context', ...context };
    },

    async triageIncidentBlastTool(payload: unknown) {
      const data = asRecord(payload);
      const serviceName = sanitizeInput(data.serviceName);
      const incidents = await service.triageIncidents(serviceName || undefined);
      return {
        ok: true,
        tool: 'triage-incident-blast',
        serviceFilter: serviceName || 'ALL',
        count: incidents.length,
        incidents
      };
    }
  };
}
