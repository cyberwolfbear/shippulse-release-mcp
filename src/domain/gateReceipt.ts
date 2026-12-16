import type { ReleaseCandidate, ReleaseGateEvaluation } from './types';

export interface AdfNode {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: AdfNode[];
}

export interface AdfDocument {
  version: 1;
  type: 'doc';
  content: AdfNode[];
}

export interface SignedGateReceipt {
  receiptId: string;
  digest: string;
  issuedAt: string;
  releaseId: string;
  serviceName: string;
  versionTag: string;
  issueKey: string;
  verdict: ReleaseGateEvaluation['verdict'];
  score: number;
  signedBy: string;
  adfBody: AdfDocument;
}

function fnv1aHex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function computeDeterministicDigest(canonicalPayload: string): string {
  const laneA = fnv1aHex(canonicalPayload, 0x811c9dc5);
  const laneB = fnv1aHex(`shippulse:${canonicalPayload}`, 0x9e3779b9);
  const laneC = fnv1aHex(`${canonicalPayload}:v1`, 0x050c5d1f);
  const laneD = fnv1aHex(`gate:${canonicalPayload.length}:${canonicalPayload}`, 0x243f6a88);
  return `sp1-${laneA}${laneB}${laneC}${laneD}`;
}

function textNode(text: string, strong = false, code = false): AdfNode {
  const marks: Array<{ type: string }> = [];
  if (strong) {
    marks.push({ type: 'strong' });
  }
  if (code) {
    marks.push({ type: 'code' });
  }
  return marks.length > 0 ? { type: 'text', text, marks } : { type: 'text', text };
}

function bulletItem(nodes: AdfNode[]): AdfNode {
  return {
    type: 'listItem',
    content: [{ type: 'paragraph', content: nodes }]
  };
}

export function buildSignedGateReceipt(
  release: ReleaseCandidate,
  gate: ReleaseGateEvaluation,
  signedBy: string,
  issueKey: string,
  issuedAt = new Date().toISOString()
): SignedGateReceipt {
  const canonicalPayload = JSON.stringify({
    releaseId: release.id,
    serviceName: release.serviceName,
    versionTag: release.versionTag,
    issueKey,
    verdict: gate.verdict,
    score: gate.score,
    hardBlockers: gate.hardBlockers,
    driftSeverity: gate.drift.severity,
    hotfixShas: gate.drift.hotfixOnlyInProd.map((c) => c.sha),
    prCoveragePercent: gate.prCoveragePercent,
    ciPassingPercent: gate.ciPassingPercent,
    signedBy,
    issuedAt
  });

  const digest = computeDeterministicDigest(canonicalPayload);
  const receiptId = `RCPT-${release.id}-${digest.slice(4, 12).toUpperCase()}`;

  const panelType =
    gate.verdict === 'GO' ? 'success' : gate.verdict === 'CAUTION' ? 'warning' : 'error';

  const bullets: AdfNode[] = [
    bulletItem([
      textNode('Confidence Score: ', true),
      textNode(`${gate.score}/100 (${gate.verdict})`, false, true),
      textNode(` · PR Coverage: ${gate.prCoveragePercent}% · CI Pass: ${gate.ciPassingPercent}%`)
    ]),
    bulletItem([
      textNode('Staging vs Prod Drift: ', true),
      textNode(gate.drift.severity, false, true),
      textNode(
        ` (${gate.drift.pendingInStaging.length} pending in staging, ${gate.drift.hotfixOnlyInProd.length} prod-only hotfix(es))`
      )
    ]),
    bulletItem([
      textNode('Hard Blockers: ', true),
      textNode(
        gate.hardBlockers.length > 0 ? gate.hardBlockers.join(' | ') : 'None — clear for promotion'
      )
    ]),
    bulletItem([
      textNode('Signed Receipt Digest: ', true),
      textNode(digest, false, true),
      textNode(` · Signer: ${signedBy} · Issued: ${issuedAt}`)
    ])
  ];

  const adfBody: AdfDocument = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'panel',
        attrs: { panelType },
        content: [
          {
            type: 'paragraph',
            content: [
              textNode(`ShipPulse MCP Release Gate Receipt (${receiptId})`, true),
              textNode(` — ${release.serviceName} ${release.versionTag} is `),
              textNode(gate.verdict, true),
              textNode(` (${gate.score}/100).`)
            ]
          }
        ]
      },
      {
        type: 'bulletList',
        content: bullets
      }
    ]
  };

  return {
    receiptId,
    digest,
    issuedAt,
    releaseId: release.id,
    serviceName: release.serviceName,
    versionTag: release.versionTag,
    issueKey,
    verdict: gate.verdict,
    score: gate.score,
    signedBy,
    adfBody
  };
}
