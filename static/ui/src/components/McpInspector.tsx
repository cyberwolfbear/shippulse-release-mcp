import { useEffect, useRef, useState } from 'react';
import type { EnrichedRelease, McpToolName } from '../types';
import { McpAgentReplay } from './McpAgentReplay';

interface McpInspectorProps {
  activeRelease: EnrichedRelease;
  busy: boolean;
  onInvokeTool: (tool: McpToolName, args: Record<string, string>) => Promise<unknown>;
}

type InspectorTab = 'replay' | 'console' | 'setup';

const TOOL_SPECS: Array<{ name: McpToolName; argKey: string; label: string }> = [
  { name: 'evaluate-release-gate', argKey: 'releaseId', label: 'evaluate-release-gate' },
  { name: 'detect-deploy-drift', argKey: 'releaseId', label: 'detect-deploy-drift' },
  { name: 'correlate-pr-context', argKey: 'issueOrPr', label: 'correlate-pr-context' },
  { name: 'triage-incident-blast', argKey: 'serviceName', label: 'triage-incident-blast' }
];

const CURSOR_CONFIG_SNIPPET = `{
  "mcpServers": {
    "shippulse-atlassian": {
      "url": "https://mcp.atlassian.com/v1/sse",
      "headers": {
        "X-Atlassian-Forge-App-Id": "d78cbc9c-4b77-4731-a2e6-5400a37d490e"
      }
    }
  }
}`;

const CLAUDE_CODE_SNIPPET = `claude mcp add --transport sse shippulse-atlassian https://mcp.atlassian.com/v1/sse \\
  --header "X-Atlassian-Forge-App-Id: d78cbc9c-4b77-4731-a2e6-5400a37d490e"`;

const ROVO_SKILL_SNIPPET = `1. Atlassian Admin -> Connected apps -> ShipPulse MCP -> Enable 4 rovo:mcp tools
2. Pair coding agents with SKILL.md (shippulse-release-mcp):
   - Always invoke evaluate-release-gate + detect-deploy-drift before deploy
   - Never override deterministic HOLD verdicts (Rule #4)
   - Use triage-incident-blast -> safeRollbackSha during incident bisection`;

export function McpInspector({ activeRelease, busy, onInvokeTool }: McpInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('replay');
  const [selectedTool, setSelectedTool] = useState<McpToolName>('evaluate-release-gate');
  const [argValue, setArgValue] = useState<string>(activeRelease.release.id);
  const [outputJson, setOutputJson] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [copiedId, setCopiedId] = useState<string>('');
  const runSeqRef = useRef(0);

  const firstIssueKey = activeRelease.release.pullRequests[0]?.issueKey ?? 'ENG-301';

  useEffect(() => {
    runSeqRef.current += 1;
    setOutputJson('');
    setRunning(false);
    if (selectedTool === 'correlate-pr-context') {
      setArgValue(firstIssueKey);
    } else if (selectedTool === 'triage-incident-blast') {
      setArgValue(activeRelease.release.serviceName);
    } else {
      setArgValue(activeRelease.release.id);
    }
  }, [selectedTool, activeRelease.release.id, activeRelease.release.serviceName, firstIssueKey]);

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    const spec = TOOL_SPECS.find((t) => t.name === selectedTool);
    if (!spec) {
      return;
    }
    const seq = runSeqRef.current + 1;
    runSeqRef.current = seq;
    setRunning(true);
    try {
      const res = await onInvokeTool(selectedTool, { [spec.argKey]: argValue });
      if (seq === runSeqRef.current) {
        setOutputJson(JSON.stringify(res, null, 2));
      }
    } catch (err) {
      if (seq === runSeqRef.current) {
        setOutputJson(
          JSON.stringify(
            { ok: false, error: err instanceof Error ? err.message : 'MCP call failed' },
            null,
            2
          )
        );
      }
    } finally {
      if (seq === runSeqRef.current) {
        setRunning(false);
      }
    }
  }

  async function copySnippet(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 1800);
    } catch {
      setCopiedId('');
    }
  }

  return (
    <aside className="mcp-column">
      <section className="panel-card">
        <div className="panel-head">
          <div>
            <p className="eyebrow-tag">ATLASSIAN MCP SERVER · rovo:mcp</p>
            <h3 className="card-h">Agent Flight Recorder &amp; MCP</h3>
          </div>
          <span className="gate-badge badge-violet">4 Tools</span>
        </div>

        <div className="mcp-tabs" role="tablist" aria-label="MCP Inspector views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'replay'}
            className={`mcp-tab ${activeTab === 'replay' ? 'mcp-tab-active' : ''}`}
            onClick={() => setActiveTab('replay')}
          >
            Agent Replay
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'console'}
            className={`mcp-tab ${activeTab === 'console' ? 'mcp-tab-active' : ''}`}
            onClick={() => setActiveTab('console')}
          >
            Tool Console
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'setup'}
            className={`mcp-tab ${activeTab === 'setup' ? 'mcp-tab-active' : ''}`}
            onClick={() => setActiveTab('setup')}
          >
            MCP Setup &amp; SKILL.md
          </button>
        </div>

        {activeTab === 'replay' ? (
          <McpAgentReplay
            activeRelease={activeRelease}
            busy={busy}
            onInvokeTool={onInvokeTool}
          />
        ) : null}

        {activeTab === 'console' ? (
          <div>
            <form className="mcp-form" onSubmit={handleRun}>
              <label className="mcp-label">
                MCP Tool
                <select
                  value={selectedTool}
                  onChange={(e) => setSelectedTool(e.target.value as McpToolName)}
                  aria-label="Select MCP tool"
                >
                  {TOOL_SPECS.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mcp-label">
                Input Argument
                <input
                  type="text"
                  value={argValue}
                  onChange={(e) => setArgValue(e.target.value)}
                  placeholder="REL-2026-301 / ENG-301 / checkout-api"
                />
              </label>
              <button type="submit" className="btn btn-violet full-w" disabled={busy || running}>
                {running ? 'Invoking MCP Tool…' : `Invoke ${selectedTool}`}
              </button>
            </form>

            <pre className="json-console" aria-label="MCP JSON response payload">
              {outputJson ||
                JSON.stringify(
                  {
                    hint: 'Click Invoke to execute the live Forge rovo:mcp tool handler.',
                    exposedTools: TOOL_SPECS.map((t) => t.name)
                  },
                  null,
                  2
                )}
            </pre>
          </div>
        ) : null}

        {activeTab === 'setup' ? (
          <div className="setup-stack">
            <div className="snippet-block">
              <div className="snippet-head">
                <strong className="snippet-title">Cursor (.cursor/mcp.json)</strong>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => void copySnippet('cursor', CURSOR_CONFIG_SNIPPET)}
                >
                  {copiedId === 'cursor' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="json-console">{CURSOR_CONFIG_SNIPPET}</pre>
            </div>

            <div className="snippet-block">
              <div className="snippet-head">
                <strong className="snippet-title">Claude Code CLI</strong>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => void copySnippet('claude', CLAUDE_CODE_SNIPPET)}
                >
                  {copiedId === 'claude' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="json-console">{CLAUDE_CODE_SNIPPET}</pre>
            </div>

            <div className="snippet-block">
              <div className="snippet-head">
                <strong className="snippet-title">Rovo Studio &amp; SKILL.md</strong>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => void copySnippet('rovo', ROVO_SKILL_SNIPPET)}
                >
                  {copiedId === 'rovo' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="json-console">{ROVO_SKILL_SNIPPET}</pre>
            </div>
          </div>
        ) : null}
      </section>
    </aside>
  );
}
