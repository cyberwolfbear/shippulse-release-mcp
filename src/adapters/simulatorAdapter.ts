import type { AdfDocument } from '../domain/gateReceipt';
import type { ReleaseCandidate } from '../domain/types';
import type {
  BitbucketSyncStatus,
  EngineerProfile,
  JiraReceiptResult,
  JiraSyncResult,
  LiveJiraIssueSummary,
  ReleasePlatformAdapter,
  ReleaseWorkspaceState
} from './contracts';

export function createDemoReleases(): ReleaseCandidate[] {
  return [
    {
      id: 'REL-2026-301',
      serviceName: 'checkout-api',
      versionTag: 'v4.12.0-rc2',
      repoSlug: 'acme/checkout-api',
      environmentStatus: 'STAGING',
      stagingSoakHours: 1.5,
      dependsOn: ['billing-ledger', 'search-indexer'],
      pullRequests: [
        {
          id: 'PR-842',
          issueKey: 'ENG-301',
          title: 'Migrate OAuth2 JWT verifier to rotated JWKS cache',
          author: 'Kevin Wu',
          approvals: 1,
          requiredApprovals: 2,
          ciStatus: 'PASSED',
          touchesAuthOrInfra: true,
          mergedToStaging: true,
          repoSlug: 'acme/checkout-api'
        },
        {
          id: 'PR-845',
          issueKey: 'ENG-302',
          title: 'Enforce Stripe idempotency keys on retry capture',
          author: 'Riya Das',
          approvals: 2,
          requiredApprovals: 2,
          ciStatus: 'FAILED',
          touchesAuthOrInfra: false,
          mergedToStaging: true,
          repoSlug: 'acme/checkout-api'
        }
      ],
      stagingCommits: [
        { sha: 'a1b2c3d4', title: 'Release v4.11.0 baseline', author: 'Release Bot', committedAt: '2026-12-11T09:00:00Z' },
        { sha: 'e4f5a6b7', title: 'Migrate OAuth2 JWT verifier', author: 'Kevin Wu', prId: 'PR-842', committedAt: '2026-12-12T15:20:00Z' },
        { sha: 'c8d9e0f1', title: 'Enforce Stripe idempotency keys', author: 'Riya Das', prId: 'PR-845', committedAt: '2026-12-13T08:10:00Z' }
      ],
      productionCommits: [
        { sha: 'a1b2c3d4', title: 'Release v4.11.0 baseline', author: 'Release Bot', committedAt: '2026-12-11T09:00:00Z' },
        { sha: '99ff88ee', title: 'HOTFIX: VAT rounding guard for EU invoices', author: 'OnCall SRE', committedAt: '2026-12-13T02:45:00Z' }
      ],
      incidents: [
        {
          id: 'INC-901',
          issueKey: 'INC-901',
          title: 'Checkout 502 spike during JWKS cache key rotation',
          severity: 'P1',
          status: 'OPEN',
          serviceName: 'checkout-api',
          suspectPrIds: ['PR-842'],
          openedAt: '2026-12-13T09:30:00Z'
        }
      ],
      updatedAt: '2026-12-13T10:00:00Z'
    },
    {
      id: 'REL-2026-302',
      serviceName: 'billing-ledger',
      versionTag: 'v2.8.1-rc1',
      repoSlug: 'acme/billing-ledger',
      environmentStatus: 'STAGING',
      stagingSoakHours: 1.2,
      dependsOn: ['auth-gateway'],
      pullRequests: [
        {
          id: 'PR-610',
          issueKey: 'ENG-310',
          title: 'Add multi-currency ledger reconciliation index',
          author: 'Mei Lin',
          approvals: 1,
          requiredApprovals: 2,
          ciStatus: 'PASSED',
          touchesAuthOrInfra: false,
          mergedToStaging: true,
          repoSlug: 'acme/billing-ledger'
        },
        {
          id: 'PR-611',
          issueKey: 'ENG-311',
          title: 'Optimize invoice PDF batch streaming buffer',
          author: 'Samira Ali',
          approvals: 2,
          requiredApprovals: 2,
          ciStatus: 'PASSED',
          touchesAuthOrInfra: false,
          mergedToStaging: true,
          repoSlug: 'acme/billing-ledger'
        }
      ],
      stagingCommits: [
        { sha: '11223344', title: 'Release v2.8.0 baseline', author: 'Release Bot', committedAt: '2026-12-10T10:00:00Z' },
        { sha: '55667788', title: 'Add reconciliation index', author: 'Mei Lin', prId: 'PR-610', committedAt: '2026-12-13T07:00:00Z' }
      ],
      productionCommits: [
        { sha: '11223344', title: 'Release v2.8.0 baseline', author: 'Release Bot', committedAt: '2026-12-10T10:00:00Z' }
      ],
      incidents: [
        {
          id: 'INC-904',
          issueKey: 'INC-904',
          title: 'Delayed invoice PDF webhook delivery (>12s p95)',
          severity: 'P2',
          status: 'OPEN',
          serviceName: 'billing-ledger',
          suspectPrIds: ['PR-610'],
          openedAt: '2026-12-13T08:15:00Z'
        }
      ],
      updatedAt: '2026-12-13T09:40:00Z'
    },
    {
      id: 'REL-2026-303',
      serviceName: 'search-indexer',
      versionTag: 'v7.3.0',
      repoSlug: 'acme/search-indexer',
      environmentStatus: 'STAGING',
      stagingSoakHours: 18,
      dependsOn: [],
      pullRequests: [
        {
          id: 'PR-719',
          issueKey: 'ENG-320',
          title: 'Vector quantized shard warm-up optimization',
          author: 'Daniel Park',
          approvals: 2,
          requiredApprovals: 2,
          ciStatus: 'PASSED',
          touchesAuthOrInfra: false,
          mergedToStaging: true,
          repoSlug: 'acme/search-indexer'
        }
      ],
      stagingCommits: [
        { sha: 'aa11bb22', title: 'Release v7.2.4 baseline', author: 'Release Bot', committedAt: '2026-12-09T11:00:00Z' },
        { sha: 'cc33dd44', title: 'Vector quantized shard warm-up', author: 'Daniel Park', prId: 'PR-719', committedAt: '2026-12-12T14:00:00Z' }
      ],
      productionCommits: [
        { sha: 'aa11bb22', title: 'Release v7.2.4 baseline', author: 'Release Bot', committedAt: '2026-12-09T11:00:00Z' }
      ],
      incidents: [],
      updatedAt: '2026-12-13T08:00:00Z'
    },
    {
      id: 'REL-2026-304',
      serviceName: 'auth-gateway',
      versionTag: 'v3.4.2-rc1',
      repoSlug: 'acme/auth-gateway',
      environmentStatus: 'STAGING',
      stagingSoakHours: 6,
      dependsOn: [],
      pullRequests: [
        {
          id: 'PR-911',
          issueKey: 'ENG-330',
          title: 'Tighten SAML assertion clock-skew tolerance to 30s',
          author: 'Nadia Hassan',
          approvals: 1,
          requiredApprovals: 2,
          ciStatus: 'PASSED',
          touchesAuthOrInfra: true,
          mergedToStaging: true,
          repoSlug: 'acme/auth-gateway'
        }
      ],
      stagingCommits: [
        { sha: '22334455', title: 'Release v3.4.1 baseline', author: 'Release Bot', committedAt: '2026-12-10T16:00:00Z' },
        { sha: '66778899', title: 'Tighten SAML clock-skew tolerance', author: 'Nadia Hassan', prId: 'PR-911', committedAt: '2026-12-12T19:00:00Z' }
      ],
      productionCommits: [
        { sha: '22334455', title: 'Release v3.4.1 baseline', author: 'Release Bot', committedAt: '2026-12-10T16:00:00Z' },
        { sha: '77aa11cc', title: 'HOTFIX: Allow legacy Okta issuer URL format', author: 'SecOps', committedAt: '2026-12-12T23:10:00Z' }
      ],
      incidents: [],
      updatedAt: '2026-12-13T07:30:00Z'
    }
  ];
}

export function createSimulatorReleaseAdapter(options?: {
  simulateBitbucketUnavailable?: boolean;
  actor?: EngineerProfile;
}): ReleasePlatformAdapter {
  let state: ReleaseWorkspaceState = {
    releases: [],
    simulated: true,
    lastUpdatedAt: new Date().toISOString()
  };

  let receiptCounter = 100;

  const actor: EngineerProfile = options?.actor ?? {
    actorId: 'u-staff-eng',
    actorName: 'Jason Tan (Staff Release Engineer)'
  };

  return {
    mode: 'SIMULATOR',

    async loadState(): Promise<ReleaseWorkspaceState> {
      return structuredClone(state);
    },

    async saveState(next: ReleaseWorkspaceState): Promise<void> {
      state = structuredClone(next);
    },

    async getCurrentActor(): Promise<EngineerProfile> {
      return { ...actor };
    },

    async checkBitbucketStatus(): Promise<BitbucketSyncStatus> {
      if (options?.simulateBitbucketUnavailable) {
        return {
          connected: false,
          simulated: true,
          degradedReason:
            'Simulated unlinked Bitbucket workspace. Release gates and MCP tools remain operational using Forge KVS snapshots.',
          checkedAt: new Date().toISOString()
        };
      }
      return {
        connected: true,
        simulated: true,
        checkedAt: new Date().toISOString()
      };
    },

    async postJiraGateReceipt(issueKey: string, adfBody: AdfDocument): Promise<JiraReceiptResult> {
      receiptCounter += adfBody.version;
      return {
        posted: true,
        simulated: true,
        issueKey: issueKey.trim().toUpperCase(),
        commentId: `sim-cmt-${receiptCounter}`,
        postedAt: new Date().toISOString()
      };
    },

    async fetchLiveJiraIssues(): Promise<JiraSyncResult> {
      const now = new Date().toISOString();
      const issues: LiveJiraIssueSummary[] = [
        {
          key: 'ENG-301',
          summary: 'Migrate OAuth2 JWT verifier to rotated JWKS cache',
          status: 'In Review',
          priority: 'Highest',
          issueType: 'Story',
          updatedAt: now
        },
        {
          key: 'ENG-302',
          summary: 'Enforce Stripe idempotency keys on retry capture',
          status: 'In Progress',
          priority: 'High',
          issueType: 'Bug',
          updatedAt: now
        },
        {
          key: 'INC-901',
          summary: 'Checkout 502 spike during JWKS cache key rotation',
          status: 'Investigating',
          priority: 'Highest',
          issueType: 'Incident',
          updatedAt: now
        },
        {
          key: 'ENG-310',
          summary: 'Add multi-currency ledger reconciliation index',
          status: 'In Review',
          priority: 'Medium',
          issueType: 'Story',
          updatedAt: now
        },
        {
          key: 'ENG-330',
          summary: 'Tighten SAML assertion clock-skew tolerance to 30s',
          status: 'In Review',
          priority: 'High',
          issueType: 'Security',
          updatedAt: now
        }
      ];
      return {
        synced: true,
        simulated: true,
        issues,
        syncedAt: now
      };
    }
  };
}
