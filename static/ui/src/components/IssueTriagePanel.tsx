import type { CorrelatedPrContext } from '../types';

interface IssueTriagePanelProps {
  context: CorrelatedPrContext;
  busy: boolean;
  toast: string;
  onDismissToast: () => void;
  onLoadDemo: () => Promise<void>;
  onApprovePr: (releaseId: string, prId: string) => Promise<void>;
  onRerunCi: (releaseId: string, prId: string) => Promise<void>;
  onBackportHotfixes: (releaseId: string) => Promise<void>;
  onPostGateReceipt: (releaseId: string, issueKey?: string) => Promise<void>;
}

function gaugeStroke(verdict?: string): string {
  if (verdict === 'GO') {
    return 'var(--mint)';
  }
  if (verdict === 'CAUTION') {
    return 'var(--amber)';
  }
  return 'var(--hold)';
}

export function IssueTriagePanel({
  context,
  busy,
  toast,
  onDismissToast,
  onLoadDemo,
  onApprovePr,
  onRerunCi,
  onBackportHotfixes,
  onPostGateReceipt
}: IssueTriagePanelProps) {
  const score = context.gateScore ?? 0;
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100);
  const isPromoted = context.environmentStatus === 'PROMOTED';
  const hotfixCount = context.gate?.drift.hotfixOnlyInProd.length ?? 0;

  return (
    <div className="triage-panel">
      <header className="triage-head">
        <div>
          <p className="eyebrow-tag">SHIPPULSE MCP · COMMAND DECK</p>
          <h2 className="service-title">{context.query} Release Context</h2>
        </div>
        {context.gateVerdict ? (
          <div className="mini-gauge-wrap">
            <svg width="54" height="54" viewBox="0 0 54 54" aria-label={`Confidence score ${score} out of 100`}>
              <circle
                cx="27"
                cy="27"
                r={radius}
                fill="none"
                stroke="var(--border)"
                strokeWidth="5"
              />
              <circle
                cx="27"
                cy="27"
                r={radius}
                fill="none"
                stroke={gaugeStroke(context.gateVerdict)}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 27 27)"
                className="confidence-ring-arc"
              />
              <text x="27" y="31" textAnchor="middle" className="ring-score-text">
                {score}
              </text>
            </svg>
            <span className={`gate-badge verdict-${context.gateVerdict.toLowerCase()}`}>
              {context.gateVerdict}
            </span>
          </div>
        ) : null}
      </header>

      {toast ? (
        <div className="status-toast" role="status">
          <span>{toast}</span>
          <button
            type="button"
            className="close-btn"
            aria-label="Close notification"
            onClick={onDismissToast}
          >
            ×
          </button>
        </div>
      ) : null}

      {context.found && context.pr && context.releaseId ? (
        <section className="panel-card">
          <div className="tag-row">
            <span className="code-tag">{context.pr.id}</span>
            <span className="code-tag">{context.serviceName}</span>
            <span className="code-tag">{context.versionTag}</span>
          </div>
          <h3 className="card-h">{context.pr.title}</h3>
          <div className="stat-strip panel-two-stat">
            <div className="stat-cell">
              <span>CI Pipeline</span>
              <strong className="mono">{context.pr.ciStatus}</strong>
            </div>
            <div className="stat-cell">
              <span>Approvals</span>
              <strong className="mono">
                {context.pr.approvals}/
                {Math.max(context.pr.touchesAuthOrInfra ? 2 : 1, context.pr.requiredApprovals)}
              </strong>
            </div>
          </div>

          <div className="panel-cmd-bar">
            <button
              type="button"
              className="btn btn-cobalt btn-xs"
              disabled={busy || isPromoted}
              onClick={() => void onApprovePr(context.releaseId as string, context.pr!.id)}
            >
              +1 Approve PR
            </button>
            {context.pr.ciStatus !== 'PASSED' ? (
              <button
                type="button"
                className="btn btn-violet btn-xs"
                disabled={busy || isPromoted}
                onClick={() => void onRerunCi(context.releaseId as string, context.pr!.id)}
              >
                Re-run CI
              </button>
            ) : null}
            {hotfixCount > 0 ? (
              <button
                type="button"
                className="btn btn-mint btn-xs"
                disabled={busy || isPromoted}
                onClick={() => void onBackportHotfixes(context.releaseId as string)}
              >
                Backport Hotfixes ({hotfixCount})
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-xs"
              disabled={busy}
              onClick={() => void onPostGateReceipt(context.releaseId as string, context.query)}
            >
              Post Gate Receipt
            </button>
          </div>

          {context.linkedIncidents.length > 0 ? (
            <div className="alert-box alert-hold">
              <strong>Linked Active Incidents ({context.linkedIncidents.length}):</strong>
              <ul>
                {context.linkedIncidents.map((rank) => (
                  <li key={rank.incident.id}>
                    <span className="mono">{rank.incident.issueKey}</span> ({rank.incident.severity})
                    — {rank.incident.title}
                    {rank.safeRollbackSha ? (
                      <div className="mono">
                        Safe Rollback: {rank.safeRollbackSha.slice(0, 7)}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="alert-box alert-go">
              <strong>No Active Linked Incidents</strong> on {context.pr.id}.
            </div>
          )}
        </section>
      ) : (
        <section className="panel-card empty-panel">
          <p className="dim-text">No PR or release candidate correlated to {context.query} yet.</p>
          <button type="button" className="btn btn-cobalt" disabled={busy} onClick={onLoadDemo}>
            Load Demo Releases
          </button>
        </section>
      )}
    </div>
  );
}
