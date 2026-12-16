import { useEffect, useMemo, useState } from 'react';
import { evaluateReleaseGate } from '../../../../src/domain/releaseGate';
import {
  applyWhatIfActions,
  buildWhatIfOptions,
  solveMinimumPathToGo
} from '../../../../src/domain/releaseTrain';
import type {
  EnrichedRelease,
  GateReceiptResponse,
  IncidentBlastRank,
  RolloutWaveNode
} from '../types';
import { DriftDivergenceSvg } from './DriftDivergenceSvg';

interface ReleaseTelemetryProps {
  item: EnrichedRelease;
  waveNode?: RolloutWaveNode;
  incidentRanks: IncidentBlastRank[];
  busy: boolean;
  lastReceipt: GateReceiptResponse | null;
  onApprovePr: (releaseId: string, prId: string) => Promise<void>;
  onRerunCi: (releaseId: string, prId: string) => Promise<void>;
  onResolveIncident: (releaseId: string, incidentId: string) => Promise<void>;
  onBackportHotfixes: (releaseId: string) => Promise<void>;
  onPromoteRelease: (releaseId: string) => Promise<void>;
  onPostGateReceipt: (releaseId: string, issueKey?: string) => Promise<void>;
}

export function ReleaseTelemetry({
  item,
  waveNode,
  incidentRanks,
  busy,
  lastReceipt,
  onApprovePr,
  onRerunCi,
  onResolveIncident,
  onBackportHotfixes,
  onPromoteRelease,
  onPostGateReceipt
}: ReleaseTelemetryProps) {
  const { release, gate } = item;
  const isPromoted = release.environmentStatus === 'PROMOTED';
  const [selectedWhatIf, setSelectedWhatIf] = useState<string[]>([]);

  useEffect(() => {
    setSelectedWhatIf([]);
  }, [release.id, release.updatedAt]);

  const whatIfOptions = useMemo(
    () => waveNode?.whatIfOptions ?? buildWhatIfOptions(release, gate),
    [waveNode, release, gate]
  );

  const minPathToGo = useMemo(
    () => waveNode?.minPathToGo ?? solveMinimumPathToGo(release, whatIfOptions, gate),
    [waveNode, release, whatIfOptions, gate]
  );

  const previewGate = useMemo(() => {
    if (selectedWhatIf.length === 0) {
      return null;
    }
    const simulated = applyWhatIfActions(release, new Set(selectedWhatIf));
    return evaluateReleaseGate(simulated);
  }, [release, selectedWhatIf]);

  const rankByIncidentId = useMemo(() => {
    const map = new Map<string, IncidentBlastRank>();
    for (const rank of incidentRanks) {
      if (rank.affectedReleaseId === release.id) {
        map.set(rank.incident.id, rank);
      }
    }
    return map;
  }, [incidentRanks, release.id]);

  function toggleWhatIfChip(optionId: string) {
    setSelectedWhatIf((prev) =>
      prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
    );
  }

  function applyMinPathPreview() {
    setSelectedWhatIf(minPathToGo.steps.map((s) => s.id));
  }

  const activeReceipt =
    lastReceipt && lastReceipt.receipt.releaseId === release.id ? lastReceipt : null;

  return (
    <div className="telemetry-stack">
      <section className="panel-card">
        <div className="panel-head">
          <div>
            <div className="tag-row">
              <span className="code-tag">{release.id}</span>
              <span className="code-tag">{release.versionTag}</span>
              <span className="code-tag">{release.repoSlug}</span>
              {waveNode ? <span className="code-tag">{`WAVE ${waveNode.waveIndex}`}</span> : null}
            </div>
            <h2 className="service-title">{release.serviceName}</h2>
          </div>
          <div className="verdict-cluster">
            <span className={`gate-badge verdict-${gate.verdict.toLowerCase()}`}>
              {gate.verdict} · {gate.score}/100
            </span>
            <button
              type="button"
              className="btn btn-outline btn-xs"
              disabled={busy}
              onClick={() => void onPostGateReceipt(release.id, release.pullRequests[0]?.issueKey)}
            >
              Post Signed Gate Receipt
            </button>
            <button
              type="button"
              className={`btn ${gate.verdict === 'HOLD' || isPromoted ? 'btn-muted' : 'btn-mint'}`}
              disabled={busy || isPromoted}
              onClick={() => void onPromoteRelease(release.id)}
            >
              {isPromoted ? 'Promoted to Prod' : 'Promote to Prod'}
            </button>
          </div>
        </div>

        <div className="stat-strip">
          <div className="stat-cell">
            <span>PR Coverage</span>
            <strong className="mono">{gate.prCoveragePercent}%</strong>
          </div>
          <div className="stat-cell">
            <span>CI Pass Rate</span>
            <strong className="mono">{gate.ciPassingPercent}%</strong>
          </div>
          <div className="stat-cell">
            <span>Staging Soak</span>
            <strong className="mono">{release.stagingSoakHours}h</strong>
          </div>
          <div className="stat-cell">
            <span>Env Status</span>
            <strong className="mono">{release.environmentStatus}</strong>
          </div>
        </div>

        {waveNode && waveNode.transitiveBlockers.length > 0 ? (
          <div className="alert-box alert-caution transitive-banner">
            <strong>Transitive DAG Blocker:</strong> Upstream service(s){' '}
            <span className="mono">{waveNode.transitiveBlockers.join(', ')}</span> are in{' '}
            <strong>HOLD</strong>, blocking Wave {waveNode.waveIndex} rollout of{' '}
            {release.serviceName}.
          </div>
        ) : null}

        {gate.hardBlockers.length > 0 ? (
          <div className="alert-box alert-hold">
            <strong>Hard Release-Gate Blockers ({gate.hardBlockers.length}):</strong>
            <ul>
              {gate.hardBlockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="alert-box alert-go">
            <strong>Zero Hard Blockers:</strong> Release confidence gate permits promotion.
          </div>
        )}

        {activeReceipt ? (
          <div className="receipt-strip">
            <div className="tag-row">
              <span className="gate-badge verdict-go">
                {activeReceipt.jira.posted
                  ? `SIGNED ADF RECEIPT POSTED -> ${activeReceipt.receipt.issueKey}`
                  : `RECEIPT SIGNED (${activeReceipt.receipt.issueKey})`}
              </span>
              <span className="code-tag">{activeReceipt.receipt.receiptId}</span>
              <span className="code-tag">{activeReceipt.receipt.digest.slice(0, 18)}</span>
            </div>
            {activeReceipt.jira.error ? (
              <span className="dim-text">{activeReceipt.jira.error}</span>
            ) : null}
          </div>
        ) : null}

        {!isPromoted && whatIfOptions.length > 0 ? (
          <div className="whatif-panel">
            <div className="whatif-head">
              <div>
                <p className="eyebrow-tag">COUNTERFACTUAL SOLVER · ZERO-MUTATION PREVIEW</p>
                <h3 className="card-h">Live &ldquo;What-If&rdquo; Remediation Simulator</h3>
              </div>
              {selectedWhatIf.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => setSelectedWhatIf([])}
                >
                  Clear Preview
                </button>
              ) : null}
            </div>

            {!minPathToGo.alreadyGo && minPathToGo.steps.length > 0 ? (
              <div className="min-path-banner">
                <div>
                  <strong>
                    Minimum Path to {minPathToGo.targetVerdict} ({minPathToGo.steps.length} step
                    {minPathToGo.steps.length === 1 ? '' : 's'} -&gt; {minPathToGo.projectedScore}
                    /100):
                  </strong>{' '}
                  <span className="dim-text">
                    {minPathToGo.steps.map((s) => s.label).join(' + ')}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-violet btn-xs"
                  onClick={applyMinPathPreview}
                >
                  Preview Min Path
                </button>
              </div>
            ) : null}

            <div className="whatif-chips" role="group" aria-label="What-if remediation actions">
              {whatIfOptions.map((opt) => {
                const active = selectedWhatIf.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    className={`whatif-chip ${active ? 'whatif-chip-active' : ''}`}
                    onClick={() => toggleWhatIfChip(opt.id)}
                  >
                    <span>{opt.label}</span>
                    <span className="mono whatif-delta">
                      {opt.scoreDelta >= 0 ? `+${opt.scoreDelta}` : opt.scoreDelta}
                    </span>
                  </button>
                );
              })}
            </div>

            {previewGate ? (
              <div className="whatif-preview-bar">
                <span>
                  Projected Gate ({selectedWhatIf.length} simulated action
                  {selectedWhatIf.length === 1 ? '' : 's'}):
                </span>
                <div className="tag-row">
                  <span className={`gate-badge verdict-${gate.verdict.toLowerCase()}`}>
                    {gate.verdict} {gate.score}
                  </span>
                  <span className="mono">-&gt;</span>
                  <span className={`gate-badge verdict-${previewGate.verdict.toLowerCase()}`}>
                    {previewGate.verdict} {previewGate.score}/100
                  </span>
                  <span className="code-tag">
                    {previewGate.hardBlockers.length} blocker(s) left
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="panel-card">
        <div className="panel-head">
          <div>
            <p className="eyebrow-tag">BITBUCKET PR &amp; CI CORRELATION</p>
            <h3 className="card-h">Pull Requests in Release</h3>
          </div>
        </div>
        <div className="pr-list">
          {release.pullRequests.map((pr) => (
            <div key={pr.id} className="pr-row">
              <div className="pr-info">
                <div className="tag-row">
                  <span className="code-tag">{pr.id}</span>
                  <span className="code-tag">{pr.issueKey}</span>
                  <span className={`gate-badge ci-${pr.ciStatus.toLowerCase()}`}>
                    CI {pr.ciStatus}
                  </span>
                  {pr.touchesAuthOrInfra ? (
                    <span className="gate-badge badge-violet">AUTH/INFRA (&gt;=2)</span>
                  ) : null}
                </div>
                <strong className="pr-title">{pr.title}</strong>
                <span className="pr-meta">
                  Author: {pr.author} · Approvals:{' '}
                  <strong className="mono">
                    {pr.approvals}/{Math.max(pr.touchesAuthOrInfra ? 2 : 1, pr.requiredApprovals)}
                  </strong>
                </span>
              </div>
              <div className="pr-actions">
                <button
                  type="button"
                  className="btn btn-cobalt btn-xs"
                  disabled={busy || isPromoted}
                  onClick={() => void onApprovePr(release.id, pr.id)}
                >
                  +1 Approve
                </button>
                {pr.ciStatus !== 'PASSED' ? (
                  <button
                    type="button"
                    className="btn btn-violet btn-xs"
                    disabled={busy || isPromoted}
                    onClick={() => void onRerunCi(release.id, pr.id)}
                  >
                    Re-run CI
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-head">
          <div>
            <p className="eyebrow-tag">SYMMETRIC SET-DIFFERENCE · STAGING △ PROD</p>
            <h3 className="card-h">Environment Commit Drift Matrix</h3>
          </div>
          <span className={`gate-badge drift-${gate.drift.severity.toLowerCase()}`}>
            DRIFT {gate.drift.severity}
          </span>
        </div>

        <DriftDivergenceSvg release={release} drift={gate.drift} />

        {gate.drift.overwriteRiskWarning ? (
          <div className="alert-box alert-hold drift-alert">
            <span>{gate.drift.overwriteRiskWarning}</span>
            <button
              type="button"
              className="btn btn-cobalt btn-xs"
              disabled={busy || isPromoted}
              onClick={() => void onBackportHotfixes(release.id)}
            >
              Backport Hotfixes to Staging
            </button>
          </div>
        ) : null}

        <div className="drift-cols">
          <div className="drift-box">
            <h4>Pending in Staging ({gate.drift.pendingInStaging.length})</h4>
            {gate.drift.pendingInStaging.length > 0 ? (
              <ul>
                {gate.drift.pendingInStaging.map((c) => (
                  <li key={c.sha}>
                    <span className="mono sha-chip">{c.sha.slice(0, 7)}</span> {c.title}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dim-text">Staging is aligned with production.</p>
            )}
          </div>
          <div className="drift-box">
            <h4>Prod-Only Hotfixes ({gate.drift.hotfixOnlyInProd.length})</h4>
            {gate.drift.hotfixOnlyInProd.length > 0 ? (
              <ul>
                {gate.drift.hotfixOnlyInProd.map((c) => (
                  <li key={c.sha} className="hotfix-line">
                    <span className="mono sha-chip hotfix-sha">{c.sha.slice(0, 7)}</span> {c.title}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dim-text">Zero unbackported production hotfixes.</p>
            )}
          </div>
        </div>
      </section>

      {release.incidents.length > 0 ? (
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <p className="eyebrow-tag">JIRA INCIDENT BLAST RADIUS &amp; SAFE ROLLBACK BISECT</p>
              <h3 className="card-h">Linked Service Incidents</h3>
            </div>
          </div>
          <div className="pr-list">
            {release.incidents.map((inc) => {
              const rank = rankByIncidentId.get(inc.id);
              return (
                <div key={inc.id} className="pr-row">
                  <div className="pr-info">
                    <div className="tag-row">
                      <span className="code-tag">{inc.issueKey}</span>
                      <span className={`gate-badge sev-${inc.severity.toLowerCase()}`}>
                        {inc.severity}
                      </span>
                      <span className="code-tag">{inc.status}</span>
                      {rank?.safeRollbackSha ? (
                        <span className="code-tag">
                          {`SAFE ROLLBACK ${rank.safeRollbackSha.slice(0, 7)}`}
                        </span>
                      ) : null}
                    </div>
                    <strong className="pr-title">{inc.title}</strong>
                    <span className="pr-meta">
                      Suspect PRs:{' '}
                      <span className="mono">{inc.suspectPrIds.join(', ') || 'none'}</span>
                    </span>
                    {rank?.rollbackCaveat ? (
                      <span className="pr-meta text-hold">{rank.rollbackCaveat}</span>
                    ) : null}
                  </div>
                  {inc.status !== 'RESOLVED' ? (
                    <button
                      type="button"
                      className="btn btn-mint btn-xs"
                      disabled={busy}
                      onClick={() => void onResolveIncident(release.id, inc.id)}
                    >
                      Mark Resolved
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
