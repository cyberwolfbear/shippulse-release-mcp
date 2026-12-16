import { useCallback, useEffect, useRef, useState } from 'react';
import {
  callMcpTool,
  detectHostContext,
  fetchDashboard,
  fetchIssueTriage,
  submitApprovePr,
  submitBackportHotfixes,
  submitPostGateReceipt,
  submitPromoteRelease,
  submitRerunCi,
  submitResolveIncident,
  triggerLoadDemo,
  triggerReset,
  triggerSyncLiveJira
} from './bridge';
import { IssueTriagePanel } from './components/IssueTriagePanel';
import { McpInspector } from './components/McpInspector';
import { ReleaseTelemetry } from './components/ReleaseTelemetry';
import { ReleaseTrainGraph } from './components/ReleaseTrainGraph';
import type {
  CorrelatedPrContext,
  GateReceiptResponse,
  HostContext,
  JiraSyncResult,
  McpToolName,
  ReleaseDashboard,
  RolloutWaveNode
} from './types';

export function App() {
  const [host, setHost] = useState<HostContext>({ isPanel: false, colorMode: 'light' });
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [dashboard, setDashboard] = useState<ReleaseDashboard | null>(null);
  const [issueTriage, setIssueTriage] = useState<CorrelatedPrContext | null>(null);
  const [selectedRelId, setSelectedRelId] = useState<string>('');
  const [lastReceipt, setLastReceipt] = useState<GateReceiptResponse | null>(null);
  const [jiraSync, setJiraSync] = useState<JiraSyncResult | null>(null);
  const [initError, setInitError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

  const reqSeqRef = useRef(0);

  const refreshDashboard = useCallback(async () => {
    const seq = reqSeqRef.current + 1;
    reqSeqRef.current = seq;
    const data = await fetchDashboard();
    if (seq !== reqSeqRef.current) {
      return;
    }
    setDashboard(data);
    setSelectedRelId((prev) => {
      if (prev && data.releases.some((r) => r.release.id === prev)) {
        return prev;
      }
      return data.releases[0]?.release.id ?? '';
    });
  }, []);

  const refreshIssuePanel = useCallback(async (issueKey?: string) => {
    setIssueTriage(await fetchIssueTriage(issueKey ?? 'ENG-301'));
  }, []);

  const bootstrap = useCallback(async () => {
    setInitError('');
    try {
      const ctx = await detectHostContext();
      setHost(ctx);
      setTheme(ctx.colorMode);
      if (ctx.isPanel) {
        setIssueTriage(await fetchIssueTriage(ctx.issueKey ?? 'ENG-301'));
      } else {
        const data = await fetchDashboard();
        if (data.releases.length === 0 && data.mode === 'SIMULATOR') {
          const seeded = await triggerLoadDemo();
          setDashboard(seeded);
          setSelectedRelId(seeded.releases[0]?.release.id ?? '');
        } else {
          setDashboard(data);
          setSelectedRelId(data.releases[0]?.release.id ?? '');
        }
      }
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'Failed to initialize ShipPulse MCP.');
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  async function handleLoadDemo() {
    setBusy(true);
    try {
      if (host.isPanel) {
        await triggerLoadDemo();
        await refreshIssuePanel(host.issueKey);
      } else {
        const seeded = await triggerLoadDemo();
        reqSeqRef.current += 1;
        setDashboard(seeded);
        setSelectedRelId(seeded.releases[0]?.release.id ?? '');
      }
      setLastReceipt(null);
      setToast('Loaded 4 demo service releases across 3 dependency waves.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to load demo releases.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    try {
      const empty = await triggerReset();
      reqSeqRef.current += 1;
      setDashboard(empty);
      setSelectedRelId('');
      setLastReceipt(null);
      setJiraSync(null);
      setToast('Workspace reset to blank state.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApprovePr(releaseId: string, prId: string) {
    setBusy(true);
    try {
      await submitApprovePr(releaseId, prId);
      if (host.isPanel) {
        await refreshIssuePanel(host.issueKey);
      } else {
        await refreshDashboard();
      }
      setToast(`Recorded peer approval on ${prId}.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to approve PR.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRerunCi(releaseId: string, prId: string) {
    setBusy(true);
    try {
      await submitRerunCi(releaseId, prId);
      if (host.isPanel) {
        await refreshIssuePanel(host.issueKey);
      } else {
        await refreshDashboard();
      }
      setToast(`CI pipeline re-run PASSED on ${prId}.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'CI rerun failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveIncident(releaseId: string, incidentId: string) {
    setBusy(true);
    try {
      await submitResolveIncident(releaseId, incidentId);
      await refreshDashboard();
      setToast(`Marked incident ${incidentId} RESOLVED.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Incident resolution failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBackportHotfixes(releaseId: string) {
    setBusy(true);
    try {
      await submitBackportHotfixes(releaseId);
      if (host.isPanel) {
        await refreshIssuePanel(host.issueKey);
      } else {
        await refreshDashboard();
      }
      setToast(`Backported production hotfix commits into ${releaseId} staging.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Hotfix backport failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePromoteRelease(releaseId: string) {
    setBusy(true);
    try {
      const res = await submitPromoteRelease(releaseId);
      if (!res.ok) {
        setToast(res.error);
      } else {
        await refreshDashboard();
        setToast(`Promoted ${releaseId} cleanly to production.`);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Promotion failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePostGateReceipt(releaseId: string, issueKey?: string) {
    setBusy(true);
    try {
      const res = await submitPostGateReceipt(releaseId, issueKey);
      setLastReceipt(res);
      if (res.jira.posted) {
        setToast(
          `Signed ADF receipt ${res.receipt.receiptId} posted to ${res.receipt.issueKey}${res.jira.simulated ? ' (simulated)' : ''}.`
        );
      } else {
        setToast(
          `Signed receipt ${res.receipt.receiptId} (${res.receipt.digest.slice(0, 14)}) — ${res.jira.error ?? 'Jira post soft-failed'}.`
        );
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to post gate receipt.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncLiveJira() {
    setBusy(true);
    try {
      const res = await triggerSyncLiveJira();
      setJiraSync(res);
      if (res.synced) {
        setToast(
          `Synced ${res.issues.length} active Jira issue(s)${res.simulated ? ' (simulated)' : ' via /rest/api/3/search/jql'}.`
        );
      } else {
        setToast(`Jira sync unavailable: ${res.error ?? 'soft-failed'}.`);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Jira sync failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleInvokeMcpTool(tool: McpToolName, args: Record<string, string>) {
    return callMcpTool(tool, args);
  }

  if (initError) {
    return (
      <div className="center-msg">
        <p>{initError}</p>
        <button type="button" className="btn btn-cobalt" onClick={() => void bootstrap()}>
          Retry
        </button>
      </div>
    );
  }

  if (host.isPanel) {
    if (!issueTriage) {
      return <div className="center-msg">Loading ShipPulse issue triage…</div>;
    }
    return (
      <IssueTriagePanel
        context={issueTriage}
        busy={busy}
        toast={toast}
        onDismissToast={() => setToast('')}
        onLoadDemo={handleLoadDemo}
        onApprovePr={handleApprovePr}
        onRerunCi={handleRerunCi}
        onBackportHotfixes={handleBackportHotfixes}
        onPostGateReceipt={handlePostGateReceipt}
      />
    );
  }

  if (!dashboard) {
    return <div className="center-msg">Initializing ShipPulse MCP Radar…</div>;
  }

  const activeRelease =
    dashboard.releases.find((r) => r.release.id === selectedRelId) ?? dashboard.releases[0] ?? null;

  const waveNodeByRelId = new Map<string, RolloutWaveNode>();
  for (const wave of dashboard.trainPlan.waves) {
    for (const node of wave.nodes) {
      waveNodeByRelId.set(node.releaseId, node);
    }
  }

  return (
    <div className="radar-shell">
      <header className="telemetry-bar">
        <div className="radar-brand">
          <img src="./icon.svg" alt="ShipPulse MCP" className="radar-icon" />
          <div>
            <div className="brand-line">
              <h1 className="radar-title">ShipPulse MCP</h1>
              <span className="code-tag">
                {dashboard.simulated ? 'SIMULATED TELEMETRY' : 'FORGE LIVE'}
              </span>
              <span
                className={`gate-badge ${dashboard.bitbucket.connected ? 'verdict-go' : 'verdict-caution'}`}
              >
                {dashboard.bitbucket.connected ? 'BITBUCKET LINKED' : 'JIRA SITE-SCOPED'}
              </span>
            </div>
            <p className="radar-sub">
              Multi-Service Release Train DAG · Staging △ Prod Drift · Live Atlassian MCP Server
            </p>
          </div>
        </div>

        <div className="bar-actions">
          <button
            type="button"
            className="btn btn-violet"
            disabled={busy}
            onClick={() => void handleSyncLiveJira()}
          >
            Sync Live Jira
          </button>
          <button type="button" className="btn btn-cobalt" disabled={busy} onClick={handleLoadDemo}>
            Load Demo Releases
          </button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={handleReset}>
            Reset
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          >
            {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
          </button>
        </div>
      </header>

      {toast ? (
        <div className="status-toast" role="status">
          <span>{toast}</span>
          <button
            type="button"
            className="close-btn"
            aria-label="Close notification"
            onClick={() => setToast('')}
          >
            ×
          </button>
        </div>
      ) : null}

      {jiraSync && jiraSync.issues.length > 0 ? (
        <section className="panel-card jira-sync-strip" aria-label="Live Jira sync issues">
          <div className="panel-head">
            <div className="tag-row">
              <span className="gate-badge verdict-go">
                {jiraSync.simulated ? 'JIRA SYNC (SIMULATED)' : 'LIVE JIRA JQL SYNC'}
              </span>
              <span className="dim-text">{jiraSync.issues.length} open issue(s) correlated</span>
            </div>
            <button
              type="button"
              className="close-btn"
              aria-label="Dismiss Jira sync summary"
              onClick={() => setJiraSync(null)}
            >
              ×
            </button>
          </div>
          <div className="jira-chip-row">
            {jiraSync.issues.slice(0, 6).map((issue) => (
              <span key={issue.key} className="jira-issue-chip">
                <strong className="mono">{issue.key}</strong> {issue.summary.slice(0, 42)}
                <em className="code-tag">{issue.status}</em>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="metric-bar" aria-label="Release telemetry KPIs">
        <article className="metric-card">
          <span className="metric-lbl">Tracked Services</span>
          <strong className="metric-num mono">{dashboard.metrics.totalReleases}</strong>
        </article>
        <article className="metric-card">
          <span className="metric-lbl">GO-Live Ready</span>
          <strong className="metric-num mono text-mint">{dashboard.metrics.goCount}</strong>
        </article>
        <article className="metric-card">
          <span className="metric-lbl">Blocked (HOLD)</span>
          <strong className="metric-num mono text-hold">{dashboard.metrics.holdCount}</strong>
        </article>
        <article className="metric-card">
          <span className="metric-lbl">Critical Prod Drift</span>
          <strong className="metric-num mono text-hold">
            {dashboard.metrics.criticalDriftCount}
          </strong>
        </article>
        <article className="metric-card">
          <span className="metric-lbl">Open P1 Incidents</span>
          <strong className="metric-num mono text-hold">{dashboard.metrics.openP1Count}</strong>
        </article>
      </section>

      {dashboard.releases.length === 0 ? (
        <section className="panel-card empty-panel">
          <h2 className="service-title">Ready for Zero-Friction MCP &amp; Release Gate Evaluation</h2>
          <p className="dim-text">
            Click <strong>Load Demo Releases</strong> to seed 4 services with multi-wave DAG
            dependencies, unbackported production hotfixes, P1 incidents, and live{' '}
            <code>rovo:mcp</code> tools.
          </p>
          <button type="button" className="btn btn-cobalt" disabled={busy} onClick={handleLoadDemo}>
            Load Demo Releases
          </button>
        </section>
      ) : (
        <>
          <ReleaseTrainGraph
            plan={dashboard.trainPlan}
            selectedReleaseId={activeRelease?.release.id ?? ''}
            onSelectRelease={setSelectedRelId}
          />

          <main className="three-col-radar">
            <aside className="service-rail" aria-label="Service release candidates">
              <h2 className="rail-title">Release Radar</h2>
              <div className="rail-list">
                {dashboard.releases.map((item) => {
                  const selected = activeRelease?.release.id === item.release.id;
                  const node = waveNodeByRelId.get(item.release.id);
                  const effVerdict = node?.effectiveVerdict ?? item.gate.verdict;
                  return (
                    <button
                      key={item.release.id}
                      type="button"
                      className={`rail-card ${selected ? 'selected' : ''}`}
                      onClick={() => setSelectedRelId(item.release.id)}
                    >
                      <div className="rail-top">
                        <span className="mono rail-id">
                          {node ? `W${node.waveIndex} · ` : ''}
                          {item.release.id}
                        </span>
                        <span className={`gate-badge verdict-${effVerdict.toLowerCase()}`}>
                          {effVerdict}
                        </span>
                      </div>
                      <strong className="rail-svc">{item.release.serviceName}</strong>
                      <div className="rail-foot">
                        <span className="mono">{item.release.versionTag}</span>
                        <span className="mono">{item.gate.score}/100</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {activeRelease ? (
              <ReleaseTelemetry
                item={activeRelease}
                {...(waveNodeByRelId.get(activeRelease.release.id)
                  ? { waveNode: waveNodeByRelId.get(activeRelease.release.id) as RolloutWaveNode }
                  : {})}
                incidentRanks={dashboard.incidentRanks}
                busy={busy}
                lastReceipt={lastReceipt}
                onApprovePr={handleApprovePr}
                onRerunCi={handleRerunCi}
                onResolveIncident={handleResolveIncident}
                onBackportHotfixes={handleBackportHotfixes}
                onPromoteRelease={handlePromoteRelease}
                onPostGateReceipt={handlePostGateReceipt}
              />
            ) : null}

            {activeRelease ? (
              <McpInspector
                activeRelease={activeRelease}
                busy={busy}
                onInvokeTool={handleInvokeMcpTool}
              />
            ) : null}
          </main>
        </>
      )}
    </div>
  );
}
