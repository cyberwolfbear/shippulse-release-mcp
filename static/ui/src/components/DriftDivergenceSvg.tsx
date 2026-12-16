import type { CommitEntry, DriftReport, ReleaseCandidate } from '../types';

interface DriftDivergenceSvgProps {
  release: ReleaseCandidate;
  drift: DriftReport;
}

function normalizeSha(sha: string): string {
  return sha.trim().toLowerCase();
}

export function DriftDivergenceSvg({ release, drift }: DriftDivergenceSvgProps) {
  const prodSet = new Set(release.productionCommits.map((c) => normalizeSha(c.sha)));
  const sharedCommits: CommitEntry[] = release.stagingCommits.filter((c) =>
    prodSet.has(normalizeSha(c.sha))
  );
  const pendingStaging = drift.pendingInStaging;
  const prodHotfixes = drift.hotfixOnlyInProd;

  const sharedCount = Math.max(1, sharedCommits.length);
  const rightCount = Math.max(1, pendingStaging.length, prodHotfixes.length);
  const totalSlots = sharedCount + rightCount;

  const leftPad = 92;
  const rightPad = 28;
  const slotGap = 96;
  const svgW = Math.max(460, leftPad + totalSlots * slotGap + rightPad);
  const stagingY = 44;
  const prodY = 108;
  const svgH = 148;

  const anchorX = leftPad + (sharedCommits.length > 0 ? (sharedCommits.length - 1) * slotGap : 0);
  const stagingEndX =
    pendingStaging.length > 0 ? anchorX + pendingStaging.length * slotGap : anchorX + 36;
  const prodEndX =
    prodHotfixes.length > 0 ? anchorX + prodHotfixes.length * slotGap : anchorX + 36;

  return (
    <div className="drift-svg-box">
      <svg
        className="drift-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label={`Git commit divergence graph for ${release.serviceName}: ${sharedCommits.length} shared, ${pendingStaging.length} staging pending, ${prodHotfixes.length} production-only hotfixes`}
      >
        <text x={10} y={stagingY + 4} className="rail-svg-label rail-svg-staging">
          STAGING
        </text>
        <text x={10} y={prodY + 4} className="rail-svg-label rail-svg-prod">
          PROD
        </text>

        <line
          x1={leftPad - 12}
          y1={stagingY}
          x2={stagingEndX}
          y2={stagingY}
          className="git-rail git-rail-staging"
        />
        <line
          x1={leftPad - 12}
          y1={prodY}
          x2={prodEndX}
          y2={prodY}
          className={
            prodHotfixes.length > 0 ? 'git-rail git-rail-prod-hotfix' : 'git-rail git-rail-prod'
          }
        />

        {sharedCommits.map((commit, idx) => {
          const cx = leftPad + idx * slotGap;
          return (
            <g key={`shared-${commit.sha}`}>
              <line
                x1={cx}
                y1={stagingY}
                x2={cx}
                y2={prodY}
                className="git-sync-bridge"
              />
              <circle cx={cx} cy={stagingY} r={7} className="git-node-shared">
                <title>{`Shared baseline ${commit.sha.slice(0, 7)}: ${commit.title}`}</title>
              </circle>
              <circle cx={cx} cy={prodY} r={7} className="git-node-shared">
                <title>{`Shared baseline ${commit.sha.slice(0, 7)}: ${commit.title}`}</title>
              </circle>
              <text x={cx} y={stagingY - 14} textAnchor="middle" className="git-sha-lbl">
                {commit.sha.slice(0, 7)}
              </text>
              <text x={cx} y={prodY + 23} textAnchor="middle" className="git-sha-sub">
                BASE
              </text>
            </g>
          );
        })}

        {pendingStaging.map((commit, idx) => {
          const cx = anchorX + (idx + 1) * slotGap;
          return (
            <g key={`stage-${commit.sha}`}>
              <circle cx={cx} cy={stagingY} r={8} className="git-node-staging">
                <title>{`Pending in staging ${commit.sha.slice(0, 7)}: ${commit.title}`}</title>
              </circle>
              <text x={cx} y={stagingY - 14} textAnchor="middle" className="git-sha-lbl">
                {commit.sha.slice(0, 7)}
              </text>
              <text x={cx} y={stagingY + 22} textAnchor="middle" className="git-sha-sub">
                {commit.prId ?? 'STG'}
              </text>
            </g>
          );
        })}

        {prodHotfixes.map((commit, idx) => {
          const cx = anchorX + (idx + 1) * slotGap;
          const d = `M ${cx} ${prodY - 10} L ${cx + 10} ${prodY} L ${cx} ${prodY + 10} L ${cx - 10} ${prodY} Z`;
          const curve = `M ${anchorX} ${stagingY + 7} C ${anchorX + 34} ${stagingY + 42}, ${cx - 34} ${prodY - 24}, ${cx - 10} ${prodY}`;
          return (
            <g key={`hotfix-${commit.sha}`}>
              <path d={curve} fill="none" className="git-hotfix-curve" />
              <path d={d} className="git-node-hotfix">
                <title>{`UNBACKPORTED PROD HOTFIX ${commit.sha.slice(0, 7)}: ${commit.title}`}</title>
              </path>
              <text x={cx} y={prodY + 24} textAnchor="middle" className="git-sha-hotfix">
                {`${commit.sha.slice(0, 7)} HOTFIX`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
