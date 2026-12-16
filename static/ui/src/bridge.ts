import {
  simApprovePr,
  simBackportHotfixes,
  simGetDashboard,
  simGetIssueTriage,
  simInvokeMcpTool,
  simLoadDemo,
  simPostGateReceipt,
  simPromoteRelease,
  simRerunPrCi,
  simReset,
  simResolveIncident,
  simSyncLiveJiraIssues
} from './localSimulator';
import type {
  CorrelatedPrContext,
  EnrichedRelease,
  GateReceiptResponse,
  HostContext,
  JiraSyncResult,
  McpToolName,
  ReleaseDashboard
} from './types';

interface ForgeBridgeApi {
  invoke: <T>(fnName: string, payload?: Record<string, unknown>) => Promise<T>;
  view: {
    getContext: () => Promise<unknown>;
  };
}

let bridgePromise: Promise<ForgeBridgeApi | null> | null = null;
let bridgeAvailable: boolean | null = null;

function isIframeRuntime(): boolean {
  return typeof window !== 'undefined' && window.parent !== window;
}

async function getForgeBridge(): Promise<ForgeBridgeApi | null> {
  if (bridgeAvailable === false || !isIframeRuntime()) {
    bridgeAvailable = false;
    return null;
  }
  if (!bridgePromise) {
    bridgePromise = import('@forge/bridge')
      .then(async (mod) => {
        const api = mod as unknown as ForgeBridgeApi;
        await api.view.getContext();
        bridgeAvailable = true;
        return api;
      })
      .catch(() => {
        bridgeAvailable = false;
        return null;
      });
  }
  return bridgePromise;
}

export async function detectHostContext(): Promise<HostContext> {
  const params = new URLSearchParams(window.location.search);
  const queryTheme = params.get('theme');
  const queryView = params.get('view');
  const queryIssue = params.get('issue') ?? undefined;

  const bridge = await getForgeBridge();
  if (bridge) {
    const ctx = (await bridge.view.getContext()) as {
      extension?: { type?: string; issue?: { key?: string } };
      theme?: { colorMode?: string };
    };
    const hostCtx: HostContext = {
      isPanel: ctx.extension?.type === 'jira:issuePanel',
      colorMode: ctx.theme?.colorMode === 'dark' ? 'dark' : 'light'
    };
    if (ctx.extension?.issue?.key) {
      hostCtx.issueKey = ctx.extension.issue.key;
    }
    return hostCtx;
  }

  const hostCtx: HostContext = {
    isPanel: queryView === 'panel',
    colorMode: queryTheme === 'dark' ? 'dark' : 'light'
  };
  if (queryIssue) {
    hostCtx.issueKey = queryIssue;
  }
  return hostCtx;
}

export async function fetchDashboard(): Promise<ReleaseDashboard> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<ReleaseDashboard>('getDashboard')) as ReleaseDashboard;
  }
  return simGetDashboard();
}

export async function fetchIssueTriage(issueKey: string): Promise<CorrelatedPrContext> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<CorrelatedPrContext>('getIssueTriage', {
      issueKey
    })) as CorrelatedPrContext;
  }
  return simGetIssueTriage(issueKey);
}

export async function triggerLoadDemo(): Promise<ReleaseDashboard> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<ReleaseDashboard>('loadDemoData')) as ReleaseDashboard;
  }
  return simLoadDemo();
}

export async function triggerReset(): Promise<ReleaseDashboard> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<ReleaseDashboard>('resetData')) as ReleaseDashboard;
  }
  return simReset();
}

export async function submitApprovePr(
  releaseId: string,
  prId: string
): Promise<EnrichedRelease> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<EnrichedRelease>('approvePr', {
      releaseId,
      prId
    })) as EnrichedRelease;
  }
  return simApprovePr(releaseId, prId);
}

export async function submitRerunCi(releaseId: string, prId: string): Promise<EnrichedRelease> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<EnrichedRelease>('rerunPrCi', {
      releaseId,
      prId
    })) as EnrichedRelease;
  }
  return simRerunPrCi(releaseId, prId);
}

export async function submitResolveIncident(
  releaseId: string,
  incidentId: string
): Promise<EnrichedRelease> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<EnrichedRelease>('resolveIncident', {
      releaseId,
      incidentId
    })) as EnrichedRelease;
  }
  return simResolveIncident(releaseId, incidentId);
}

export async function submitBackportHotfixes(releaseId: string): Promise<EnrichedRelease> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<EnrichedRelease>('backportHotfixes', {
      releaseId
    })) as EnrichedRelease;
  }
  return simBackportHotfixes(releaseId);
}

export async function submitPromoteRelease(
  releaseId: string
): Promise<{ ok: true; item: EnrichedRelease } | { ok: false; error: string }> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<
      { ok: true; item: EnrichedRelease } | { ok: false; error: string }
    >('promoteRelease', { releaseId })) as
      | { ok: true; item: EnrichedRelease }
      | { ok: false; error: string };
  }
  return simPromoteRelease(releaseId);
}

export async function submitPostGateReceipt(
  releaseId: string,
  issueKey?: string
): Promise<GateReceiptResponse> {
  const bridge = await getForgeBridge();
  if (bridge) {
    const payload: Record<string, unknown> = { releaseId };
    if (issueKey) {
      payload.issueKey = issueKey;
    }
    return (await bridge.invoke<GateReceiptResponse>(
      'postGateReceipt',
      payload
    )) as GateReceiptResponse;
  }
  return simPostGateReceipt(releaseId, issueKey);
}

export async function triggerSyncLiveJira(): Promise<JiraSyncResult> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return (await bridge.invoke<JiraSyncResult>('syncLiveJiraIssues')) as JiraSyncResult;
  }
  return simSyncLiveJiraIssues();
}

export async function callMcpTool(
  tool: McpToolName,
  args: Record<string, string>
): Promise<unknown> {
  const bridge = await getForgeBridge();
  if (bridge) {
    return bridge.invoke<unknown>('invokeMcpTool', { tool, ...args });
  }
  return simInvokeMcpTool(tool, args);
}
