---
name: shippulse-release-mcp
description: Deployment-aware Jira and Bitbucket release-confidence gates, staging/prod drift detection, and incident blast-radius triage via Atlassian Forge MCP.
---

# ShipPulse Release MCP — Open-Source Agent Skill

Connect any MCP-compatible AI coding agent (Cursor, Claude Desktop, Claude Code, or Atlassian Rovo Studio) to live Jira + Bitbucket release readiness context exposed by **ShipPulse MCP** (`rovo:mcp`).

## Exposed MCP Tools

1. `evaluate-release-gate(releaseId)` — Returns deterministic `0–100` confidence score, `GO / CAUTION / HOLD` verdict, and hard blockers (open P1 incidents, failing CI, under-reviewed auth/infra PRs).
2. `detect-deploy-drift(releaseId)` — Computes symmetric set difference between `staging` and `production` commits, isolating unbackported production hotfixes (`P \ S`) and pending release commits (`S \ P`).
3. `correlate-pr-context(issueOrPr)` — Links a Jira issue key (e.g., `ENG-301`) or Bitbucket PR (e.g., `PR-842`) to its service, CI status, approval deficit, and active release gate impact.
4. `triage-incident-blast(serviceName?)` — Ranks active incidents and suspect PRs across affected services by deterministic triage priority.

## Recommended Agent Workflow

1. Before approving a PR or cutting a production release, call `evaluate-release-gate` for the target service.
2. Always call `detect-deploy-drift` to confirm zero unbackported production hotfixes would be overwritten by a deploy.
3. When investigating an active Jira incident or PR, call `correlate-pr-context` and `triage-incident-blast` to surface suspect commits and blocked releases before proposing code changes.
4. Never override a deterministic `HOLD` verdict; report the exact blocking PRs, failing CI checks, or P1 incidents to the engineer.

## Connecting External MCP Clients (Cursor / Claude)

1. Deploy **ShipPulse MCP** (`forge deploy -e production`) and install it on your Atlassian Cloud site.
2. In **Atlassian Administration -> Apps -> Sites -> Connected apps -> ShipPulse MCP -> Tools**, enable external MCP exposure for the four tools above.
3. Add the Atlassian MCP server endpoint in your client configuration (e.g., `.cursor/mcp.json` or `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "shippulse-atlassian": {
      "url": "https://mcp.atlassian.com/v1/sse",
      "headers": {
        "X-Atlassian-Forge-App-Id": "<YOUR_FORGE_APP_UUID>"
      }
    }
  }
}
```
