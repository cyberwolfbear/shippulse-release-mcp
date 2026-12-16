import { useState } from 'react';
import type { EnrichedRelease, McpToolName } from '../types';

interface McpAgentReplayProps {
  activeRelease: EnrichedRelease;
  busy: boolean;
  onInvokeTool: (tool: McpToolName, args: Record<string, string>) => Promise<unknown>;
}

interface ReplayStep {
  stepNumber: number;
  tool: McpToolName;
  args: Record<string, string>;
  latencyMs: number;
  requestFrame: Record<string, unknown>;
  responseFrame: Record<string, unknown>;
  summary: string;
}

interface GuardrailOutcome {
  kind: 'GUARDRAIL';
  verdict: string;
  score: number;
  refused: boolean;
  hardBlockers: string[];
  hotfixCount: number;
  serviceName: string;
}

interface BisectionOutcome {
  kind: 'BISECTION';
  incidentKey: string;
  severity: string;
  tier: string;
  suspectPrId: string;
  suspectPrTitle: string;
  safeRollbackSha: string;
  safeRollbackTitle: string;
  rollbackCaveat?: string;
}

type ReplayOutcome = GuardrailOutcome | BisectionOutcome;

function asObj(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

export function McpAgentReplay({ activeRelease, busy, onInvokeTool }: McpAgentReplayProps) {
  const [runningPlaybook, setRunningPlaybook] = useState<'A' | 'B' | null>(null);
  const [steps, setSteps] = useState<ReplayStep[]>([]);
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<ReplayOutcome | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  async function executeStep(
    stepNumber: number,
    tool: McpToolName,
    args: Record<string, string>,
    summarize: (res: unknown) => string
  ): Promise<{ step: ReplayStep; raw: unknown }> {
    const rpcId = `sp-${Date.now()}-${stepNumber}`;
    const requestFrame = {
      jsonrpc: '2.0',
      id: rpcId,
      method: 'tools/call',
      params: { name: tool, arguments: args }
    };
    const start = performance.now();
    const raw = await onInvokeTool(tool, args);
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const responseFrame = {
      jsonrpc: '2.0',
      id: rpcId,
      result: {
        content: [{ type: 'text', text: JSON.stringify(raw) }]
      }
    };
    return {
      raw,
      step: {
        stepNumber,
        tool,
        args,
        latencyMs,
        requestFrame,
        responseFrame,
        summary: summarize(raw)
      }
    };
  }

  async function runGuardrailPlaybook() {
    setRunningPlaybook('A');
    setSteps([]);
    setOutcome(null);
    setErrorMsg('');
    setExpandedStep(null);

    try {
      const targetId = activeRelease.release.id;
      const step1 = await executeStep(
        1,
        'evaluate-release-gate',
        { releaseId: targetId },
        (res) => {
          const gate = asObj(asObj(res).gate);
          return `Verdict ${String(gate.verdict ?? 'UNKNOWN')} (${String(gate.score ?? 0)}/100)`;
        }
      );
      setSteps([step1.step]);

      const step2 = await executeStep(
        2,
        'detect-deploy-drift',
        { releaseId: targetId },
        (res) => {
          const drift = asObj(asObj(res).drift);
          const hotfixes = Array.isArray(drift.hotfixOnlyInProd) ? drift.hotfixOnlyInProd.length : 0;
          return `Drift ${String(drift.severity ?? 'NONE')} · ${hotfixes} prod-only hotfix(es)`;
        }
      );
      setSteps([step1.step, step2.step]);

      const gate = asObj(asObj(step1.raw).gate);
      const drift = asObj(asObj(step2.raw).drift);
      const verdict = String(gate.verdict ?? activeRelease.gate.verdict);
      const score = Number(gate.score ?? activeRelease.gate.score);
      const hardBlockers = Array.isArray(gate.hardBlockers)
        ? gate.hardBlockers.map((b) => String(b))
        : [];
      const hotfixCount = Array.isArray(drift.hotfixOnlyInProd)
        ? drift.hotfixOnlyInProd.length
        : 0;

      setOutcome({
        kind: 'GUARDRAIL',
        verdict,
        score,
        refused: verdict === 'HOLD',
        hardBlockers,
        hotfixCount,
        serviceName: activeRelease.release.serviceName
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Guardrail playbook failed.');
    } finally {
      setRunningPlaybook(null);
    }
  }

  async function runBisectionPlaybook() {
    setRunningPlaybook('B');
    setSteps([]);
    setOutcome(null);
    setErrorMsg('');
    setExpandedStep(null);

    try {
      const hasLocalIncident = activeRelease.release.incidents.some(
        (i) => i.status !== 'RESOLVED'
      );
      const filterService = hasLocalIncident ? activeRelease.release.serviceName : '';

      const step1 = await executeStep(
        1,
        'triage-incident-blast',
        filterService ? { serviceName: filterService } : {},
        (res) => {
          const count = Number(asObj(res).count ?? 0);
          return `Ranked ${count} active incident(s) across ${filterService || 'ALL services'}`;
        }
      );
      setSteps([step1.step]);

      const incidents = Array.isArray(asObj(step1.raw).incidents)
        ? (asObj(step1.raw).incidents as unknown[])
        : [];
      const topRank = asObj(incidents[0]);
      const topIncident = asObj(topRank.incident);
      const suspectPrs = Array.isArray(topRank.suspectPrs)
        ? (topRank.suspectPrs as unknown[])
        : [];
      const firstSuspect = asObj(suspectPrs[0]);
      const queryPr =
        String(firstSuspect.id ?? '') ||
        activeRelease.release.pullRequests[0]?.id ||
        'PR-842';

      const step2 = await executeStep(
        2,
        'correlate-pr-context',
        { issueOrPr: queryPr },
        (res) => {
          const obj = asObj(res);
          const pr = asObj(obj.pr);
          return `Correlated ${String(pr.id ?? queryPr)} -> ${String(obj.serviceName ?? 'service')} (${String(obj.gateVerdict ?? 'N/A')})`;
        }
      );
      setSteps([step1.step, step2.step]);

      const corrPr = asObj(asObj(step2.raw).pr);
      const nextOutcome: BisectionOutcome = {
        kind: 'BISECTION',
        incidentKey: String(topIncident.issueKey ?? 'NONE'),
        severity: String(topIncident.severity ?? 'INFO'),
        tier: String(topRank.tier ?? 'MODERATE'),
        suspectPrId: String(corrPr.id ?? queryPr),
        suspectPrTitle: String(corrPr.title ?? 'No active suspect PR linked'),
        safeRollbackSha: String(topRank.safeRollbackSha ?? 'N/A'),
        safeRollbackTitle: String(topRank.safeRollbackTitle ?? 'No rollback required')
      };
      if (typeof topRank.rollbackCaveat === 'string' && topRank.rollbackCaveat.length > 0) {
        nextOutcome.rollbackCaveat = topRank.rollbackCaveat;
      }
      setOutcome(nextOutcome);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bisection playbook failed.');
    } finally {
      setRunningPlaybook(null);
    }
  }

  return (
    <div className="replay-stack">
      <div className="playbook-grid">
        <button
          type="button"
          className="playbook-btn"
          disabled={busy || runningPlaybook !== null}
          onClick={() => void runGuardrailPlaybook()}
        >
          <span className="playbook-kicker">PLAYBOOK A · CURSOR GUARDRAIL</span>
          <strong>Pre-Deploy Gate + Drift Check</strong>
          <span className="playbook-sub">
            Chains evaluate-release-gate -&gt; detect-deploy-drift on {activeRelease.release.serviceName}
          </span>
        </button>

        <button
          type="button"
          className="playbook-btn playbook-btn-violet"
          disabled={busy || runningPlaybook !== null}
          onClick={() => void runBisectionPlaybook()}
        >
          <span className="playbook-kicker">PLAYBOOK B · CLAUDE CODE BISECT</span>
          <strong>Incident Blast + Safe Rollback SHA</strong>
          <span className="playbook-sub">
            Chains triage-incident-blast -&gt; correlate-pr-context -&gt; rollback anchor
          </span>
        </button>
      </div>

      {errorMsg ? <div className="alert-box alert-hold">{errorMsg}</div> : null}

      {steps.length > 0 ? (
        <div className="trace-list">
          {steps.map((step) => {
            const isOpen = expandedStep === step.stepNumber;
            return (
              <div key={step.stepNumber} className="trace-step">
                <button
                  type="button"
                  className="trace-step-head"
                  onClick={() => setExpandedStep(isOpen ? null : step.stepNumber)}
                >
                  <div className="trace-left">
                    <span className="code-tag">#{step.stepNumber}</span>
                    <strong className="mono trace-tool">{step.tool}</strong>
                  </div>
                  <div className="trace-right">
                    <span className="latency-pill mono">{step.latencyMs}ms</span>
                    <span className="trace-chevron">{isOpen ? '▾' : '▸'}</span>
                  </div>
                </button>
                <p className="trace-summary">{step.summary}</p>
                {isOpen ? (
                  <pre className="json-console trace-wire">
                    {JSON.stringify(
                      { request: step.requestFrame, response: step.responseFrame },
                      null,
                      2
                    )}
                  </pre>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="dim-text">
          Launch a live <code>rovo:mcp</code> agent playbook to capture real JSON-RPC 2.0 tool
          traces and latency telemetry.
        </p>
      )}

      {outcome?.kind === 'GUARDRAIL' ? (
        <div className={`agent-verdict-card ${outcome.refused ? 'agent-refusal' : 'agent-clear'}`}>
          <div className="tag-row">
            <span className={`gate-badge ${outcome.refused ? 'verdict-hold' : 'verdict-go'}`}>
              {outcome.refused ? 'AGENT REFUSAL · SKILL.md RULE #4' : 'AGENT CLEARANCE'}
            </span>
            <span className="mono code-tag">
              {outcome.verdict} · {outcome.score}/100
            </span>
          </div>
          <p className="agent-card-copy">
            {outcome.refused
              ? `Refused production deployment of ${outcome.serviceName}. Deterministic gate returned HOLD with ${outcome.hardBlockers.length} hard blocker(s) and ${outcome.hotfixCount} unbackported hotfix(es).`
              : `Cleared ${outcome.serviceName} for promotion with zero hard blockers and zero unbackported prod hotfixes.`}
          </p>
        </div>
      ) : null}

      {outcome?.kind === 'BISECTION' ? (
        <div className="agent-verdict-card agent-bisect">
          <div className="tag-row">
            <span className="gate-badge badge-violet">BISECTION COMPLETE</span>
            <span className="code-tag">{outcome.incidentKey}</span>
            <span className="code-tag">{outcome.severity}</span>
          </div>
          <div className="bisect-rows">
            <div>
              <span className="bisect-lbl">Suspect PR:</span>{' '}
              <strong className="mono">{outcome.suspectPrId}</strong> — {outcome.suspectPrTitle}
            </div>
            <div>
              <span className="bisect-lbl">Safe Rollback SHA:</span>{' '}
              <span className="mono sha-chip">{outcome.safeRollbackSha.slice(0, 8)}</span>
              <span>{outcome.safeRollbackTitle}</span>
            </div>
          </div>
          {outcome.rollbackCaveat ? (
            <div className="alert-box alert-hold bisect-caveat">{outcome.rollbackCaveat}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
