# ShipPulse MCP — Deployment-Aware Release Gate & Drift Telemetry

> **Codegeist 2026** (Apps for Software Teams · Best App with Atlassian MCP) — [Live Demo Video (1:46)](https://youtu.be/ccWRICuKos4) · [Devpost Submission](https://devpost.com/software/shippulse-mcp) · [Open-Source `SKILL.md`](./SKILL.md)

**ShipPulse MCP** is an Atlassian Forge app for engineering teams connecting **Jira**, **Bitbucket**, and **Atlassian MCP (`rovo:mcp`)**. It replaces manual pre-release tab-switching with deterministic release-confidence gates, symmetric staging-vs-production commit drift detection, incident blast-radius triage, and four MCP tools callable from Rovo Studio, Cursor, or Claude—running 100% on Atlassian infrastructure with **$0 Forge LLM spend**.

## Key Capabilities

- **Native Atlassian MCP Server (`rovo:mcp`), Live Agent Replay & Open-Source `SKILL.md`**: Exposes `evaluate-release-gate`, `detect-deploy-drift`, `correlate-pr-context`, and `triage-incident-blast` to Rovo Studio and external MCP-compatible coding agents, with an in-app **Live MCP Agent Replay Console** (Guardrail & Safe-Rollback Bisection playbooks).
- **Deterministic Release Confidence Gate (`GO / CAUTION / HOLD`) & Canonical Attestation Receipt**: Evaluates PR approval coverage, CI pass rates, staging soak time, open P1/P2 incidents, under-reviewed auth/infra PRs (`>=2` approvals), and production hotfix drift—and stamps a **canonical SHA-256 Gate Attestation Receipt** directly as a native Jira ADF v1 comment (automatically resolving a live project issue on demo workspaces when the sample key does not exist on the site).
- **Kahn's Topological Release-Train Rollout Wave Graph & Counterfactual What-If Solver**: Computes dependency rollout waves across microservices with transitive blocker closure and a **Counterfactual Minimum Path to GO** solver showing the fewest actions to unblock promotion.
- **Staging vs Production Drift Divergence SVG & Safe-Rollback SHA Bisection**: Computes exact symmetric set-difference (`Staging △ Prod`), plots a live **Drift Divergence SVG**, and computes **deterministic safe-rollback SHA bisection** over shared baseline commits with prod-hotfix caveat detection.
- **Zero-Friction Telemetry & Jira Issue Panel**: Automatically seeds 4 multi-service releases across `HOLD`, `CAUTION`, and `GO` verdicts on first access from either the Global Page, Jira Issue Panel, or external `rovo:mcp` tool calls (with atomic Forge KVS initialization respecting explicit **Reset** and one-click **Load Demo Releases**), complete with a 3-column Mission-Control Radar and built-in live MCP JSON Tool Inspector.

## Quick Start

```bash
npm install
npm --prefix static/ui install
npm run typecheck
npm run lint
npm run build
```

## Deploy to Atlassian Forge

```bash
forge login
forge register
forge deploy -e production
forge install -e production
```
