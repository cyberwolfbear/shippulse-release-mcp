import type { KeyboardEvent } from 'react';
import type { ReleaseTrainPlan, RolloutWaveNode } from '../types';

interface ReleaseTrainGraphProps {
  plan: ReleaseTrainPlan;
  selectedReleaseId: string;
  onSelectRelease: (releaseId: string) => void;
}

interface NodePosition {
  node: RolloutWaveNode;
  x: number;
  y: number;
}

const NODE_W = 216;
const NODE_H = 86;
const COL_GAP = 84;
const ROW_GAP = 24;
const PAD_X = 24;
const PAD_TOP = 42;
const PAD_BOTTOM = 20;

function verdictStroke(verdict: RolloutWaveNode['effectiveVerdict']): string {
  if (verdict === 'GO') {
    return 'var(--mint)';
  }
  if (verdict === 'CAUTION') {
    return 'var(--amber)';
  }
  return 'var(--hold)';
}

function verdictSoftFill(verdict: RolloutWaveNode['effectiveVerdict']): string {
  if (verdict === 'GO') {
    return 'var(--mint-soft)';
  }
  if (verdict === 'CAUTION') {
    return 'var(--amber-soft)';
  }
  return 'var(--hold-soft)';
}

export function ReleaseTrainGraph({
  plan,
  selectedReleaseId,
  onSelectRelease
}: ReleaseTrainGraphProps) {
  if (plan.waves.length === 0) {
    return null;
  }

  const maxRows = Math.max(1, ...plan.waves.map((w) => w.nodes.length));
  const contentWidth =
    PAD_X * 2 + plan.waves.length * NODE_W + Math.max(0, plan.waves.length - 1) * COL_GAP;
  const svgWidth = Math.max(880, contentWidth);
  const offsetX = Math.round((svgWidth - contentWidth) / 2);
  const contentHeight = maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP;
  const svgHeight = PAD_TOP + contentHeight + PAD_BOTTOM;

  const posById = new Map<string, NodePosition>();
  for (const wave of plan.waves) {
    const colX = offsetX + PAD_X + wave.waveIndex * (NODE_W + COL_GAP);
    const waveHeight =
      wave.nodes.length * NODE_H + Math.max(0, wave.nodes.length - 1) * ROW_GAP;
    const startY = PAD_TOP + Math.round((contentHeight - waveHeight) / 2);
    wave.nodes.forEach((node, idx) => {
      const y = startY + idx * (NODE_H + ROW_GAP);
      posById.set(node.releaseId, { node, x: colX, y });
    });
  }

  function handleKeyDown(e: KeyboardEvent<SVGGElement>, releaseId: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectRelease(releaseId);
    }
  }

  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <section className="panel-card train-card" aria-label="Multi-Service Release Train DAG">
      <div className="panel-head train-head">
        <div>
          <p className="eyebrow-tag">KAHN TOPOLOGICAL WAVE STRATIFICATION · TRANSITIVE BLOCKER CLOSURE</p>
          <h2 className="card-h">Multi-Service Release Train DAG</h2>
        </div>
        <div className="tag-row">
          <span className="gate-badge verdict-go">{plan.readyCount} GO-Ready</span>
          <span className="gate-badge verdict-hold">{plan.blockedCount} Blocked</span>
          <span className="code-tag">{plan.waves.length} Waves</span>
          <span className="code-tag">{plan.edges.length} Edges</span>
        </div>
      </div>

      <div className="train-svg-wrap">
        <svg
          className="train-svg"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label="Interactive multi-service release train dependency graph"
        >
          <defs>
            <marker
              id="arrow-clear"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--mint)" />
            </marker>
            <marker
              id="arrow-blocked"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--hold)" />
            </marker>
          </defs>

          {plan.waves.map((wave) => {
            const colX = offsetX + PAD_X + wave.waveIndex * (NODE_W + COL_GAP);
            return (
              <g key={`wave-col-${wave.waveIndex}`}>
                <rect
                  x={colX - 8}
                  y={8}
                  width={NODE_W + 16}
                  height={svgHeight - 16}
                  rx={12}
                  className="wave-column-bg"
                />
                <text x={colX + 4} y={27} className="wave-header-text">
                  {`WAVE ${wave.waveIndex}`}
                </text>
                <text
                  x={colX + NODE_W - 4}
                  y={27}
                  textAnchor="end"
                  className="wave-sub-text"
                >
                  {wave.waveIndex === 0 ? 'FOUNDATION' : wave.waveIndex === 1 ? 'CORE' : 'EDGE'}
                </text>
              </g>
            );
          })}

          {plan.edges.map((edge) => {
            const from = posById.get(edge.fromReleaseId);
            const to = posById.get(edge.toReleaseId);
            if (!from || !to) {
              return null;
            }
            const x1 = from.x + NODE_W;
            const y1 = from.y + NODE_H / 2;
            const x2 = to.x;
            const y2 = to.y + NODE_H / 2;
            const cx = Math.round((x1 + x2) / 2);
            const d = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2 - 4} ${y2}`;
            return (
              <path
                key={`${edge.fromReleaseId}->${edge.toReleaseId}`}
                d={d}
                fill="none"
                className={edge.blocked ? 'train-edge train-edge-blocked' : 'train-edge train-edge-clear'}
                markerEnd={edge.blocked ? 'url(#arrow-blocked)' : 'url(#arrow-clear)'}
              >
                <title>
                  {edge.blocked
                    ? `${edge.fromService} (HOLD) transitively blocks ${edge.toService}`
                    : `${edge.fromService} -> ${edge.toService} clear`}
                </title>
              </path>
            );
          })}

          {Array.from(posById.values()).map(({ node, x, y }) => {
            const isSelected = node.releaseId === selectedReleaseId;
            const strokeColor = verdictStroke(node.effectiveVerdict);
            const softFill = verdictSoftFill(node.effectiveVerdict);
            const dashOffset = ringCircumference * (1 - Math.max(0, Math.min(100, node.directScore)) / 100);
            const ringCx = x + 30;
            const ringCy = y + NODE_H / 2;
            const isTransitivelyBlocked =
              node.transitiveBlockers.length > 0 && node.directVerdict !== 'HOLD';

            return (
              <g
                key={node.releaseId}
                className={`train-node ${isSelected ? 'train-node-selected' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={`Select ${node.serviceName} ${node.versionTag}, verdict ${node.effectiveVerdict}, score ${node.directScore}`}
                onClick={() => onSelectRelease(node.releaseId)}
                onKeyDown={(e) => handleKeyDown(e, node.releaseId)}
              >
                <rect
                  x={x}
                  y={y}
                  width={NODE_W}
                  height={NODE_H}
                  rx={10}
                  className="train-node-rect"
                  stroke={isSelected ? 'var(--cobalt)' : strokeColor}
                  strokeWidth={isSelected ? 2.2 : 1.4}
                />

                <circle
                  cx={ringCx}
                  cy={ringCy}
                  r={ringRadius}
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth={4}
                />
                <circle
                  cx={ringCx}
                  cy={ringCy}
                  r={ringRadius}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${ringCx} ${ringCy})`}
                  className="confidence-ring-arc"
                />
                <text x={ringCx} y={ringCy + 4} textAnchor="middle" className="ring-score-text">
                  {node.directScore}
                </text>

                <text x={x + 58} y={y + 24} className="train-node-svc">
                  {node.serviceName}
                </text>
                <text x={x + 58} y={y + 41} className="train-node-ver">
                  {`${node.versionTag} · ${node.releaseId.slice(-3)}`}
                </text>

                <rect
                  x={x + 58}
                  y={y + 52}
                  width={isTransitivelyBlocked ? 142 : 76}
                  height={20}
                  rx={10}
                  fill={softFill}
                />
                <text
                  x={x + 66}
                  y={y + 66}
                  fill={strokeColor}
                  className="train-node-badge-text"
                >
                  {isTransitivelyBlocked
                    ? `BLOCKED BY ${node.transitiveBlockers[0]?.slice(0, 10).toUpperCase()}`
                    : node.effectiveVerdict}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
