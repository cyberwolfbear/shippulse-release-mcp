import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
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

const RELEASES_KEY = 'shippulse-mcp:v1:releases';
const META_KEY = 'shippulse-mcp:v1:meta';
const MAX_KVS_VALUE_BYTES = 240_000;
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]{1,15}-\d{1,8}$/;

interface WorkspaceMeta {
  simulated: boolean;
  initialized?: boolean;
  lastUpdatedAt: string;
}

interface JiraMyselfResponse {
  accountId?: string;
  displayName?: string;
}

function assertWithinKvsLimit(key: string, value: unknown): void {
  const bytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
  if (bytes > MAX_KVS_VALUE_BYTES) {
    throw new Error(
      `Storage payload for ${key} (${bytes} bytes) exceeds Forge KVS 240 KiB per-key limit.`
    );
  }
}

function asObj(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function parseJiraIssuesPayload(raw: unknown): LiveJiraIssueSummary[] {
  const root = asObj(raw);
  const items = Array.isArray(root.issues) ? root.issues : [];
  const parsed: LiveJiraIssueSummary[] = [];

  for (const entry of items.slice(0, 20)) {
    const issue = asObj(entry);
    const key = readString(issue.key);
    if (!key) {
      continue;
    }
    const fields = asObj(issue.fields);
    const statusObj = asObj(fields.status);
    const priorityObj = asObj(fields.priority);
    const typeObj = asObj(fields.issuetype);

    parsed.push({
      key,
      summary: readString(fields.summary, 'Untitled issue').slice(0, 140),
      status: readString(statusObj.name, 'Open'),
      priority: readString(priorityObj.name, 'Medium'),
      issueType: readString(typeObj.name, 'Task'),
      updatedAt: readString(fields.updated, new Date().toISOString())
    });
  }
  return parsed;
}

export function createForgeReleaseAdapter(): ReleasePlatformAdapter {
  const adapter: ReleasePlatformAdapter = {
    mode: 'FORGE_LIVE',

    async loadState(): Promise<ReleaseWorkspaceState> {
      const [releases, meta] = await Promise.all([
        kvs.get<ReleaseCandidate[]>(RELEASES_KEY),
        kvs.get<WorkspaceMeta>(META_KEY)
      ]);
      const safeReleases = Array.isArray(releases) ? releases : [];
      return {
        releases: safeReleases,
        simulated: meta?.simulated ?? false,
        initialized: meta?.initialized ?? safeReleases.length > 0,
        lastUpdatedAt: meta?.lastUpdatedAt ?? new Date().toISOString()
      };
    },

    async saveState(state: ReleaseWorkspaceState): Promise<void> {
      const meta: WorkspaceMeta = {
        simulated: state.simulated,
        initialized: true,
        lastUpdatedAt: state.lastUpdatedAt
      };
      assertWithinKvsLimit(RELEASES_KEY, state.releases);
      assertWithinKvsLimit(META_KEY, meta);
      await Promise.all([kvs.set(RELEASES_KEY, state.releases), kvs.set(META_KEY, meta)]);
    },

    async seedInitialState(state: ReleaseWorkspaceState): Promise<ReleaseWorkspaceState> {
      const meta: WorkspaceMeta = {
        simulated: state.simulated,
        initialized: true,
        lastUpdatedAt: state.lastUpdatedAt
      };
      assertWithinKvsLimit(RELEASES_KEY, state.releases);
      assertWithinKvsLimit(META_KEY, meta);
      try {
        await kvs.set(RELEASES_KEY, state.releases, { keyPolicy: 'FAIL_IF_EXISTS' });
      } catch {
        return adapter.loadState();
      }
      await kvs.set(META_KEY, meta, { keyPolicy: 'FAIL_IF_EXISTS' }).catch(() => undefined);
      return adapter.loadState();
    },

    async getCurrentActor(): Promise<EngineerProfile> {
      try {
        const res = await api.asUser().requestJira(route`/rest/api/3/myself`);
        if (res.ok) {
          const data = (await res.json()) as JiraMyselfResponse;
          return {
            actorId: data.accountId ?? 'forge-eng-user',
            actorName: data.displayName ?? 'Atlassian Engineer'
          };
        }
      } catch {
        return {
          actorId: 'forge-eng-user',
          actorName: 'Atlassian Engineer'
        };
      }
      return {
        actorId: 'forge-eng-user',
        actorName: 'Atlassian Engineer'
      };
    },

    async checkBitbucketStatus(): Promise<BitbucketSyncStatus> {
      return {
        connected: false,
        simulated: false,
        degradedReason:
          'Operating in Jira site-scoped mode (Forge isolates Bitbucket workspace scopes from Jira site scopes). Using Forge KVS release snapshots.',
        checkedAt: new Date().toISOString()
      };
    },

    async postJiraGateReceipt(issueKey: string, adfBody: AdfDocument): Promise<JiraReceiptResult> {
      const cleanKey = issueKey.trim().toUpperCase();
      const postedAt = new Date().toISOString();
      if (!ISSUE_KEY_RE.test(cleanKey)) {
        return {
          posted: false,
          simulated: false,
          issueKey: cleanKey || issueKey,
          error: 'Invalid Jira issue key format.',
          postedAt
        };
      }
      try {
        const res = await api.asUser().requestJira(route`/rest/api/3/issue/${cleanKey}/comment`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ body: adfBody })
        });
        if (res.ok) {
          const data = asObj(await res.json());
          const commentId = readString(data.id);
          const result: JiraReceiptResult = {
            posted: true,
            simulated: false,
            issueKey: cleanKey,
            postedAt
          };
          if (commentId) {
            result.commentId = commentId;
          }
          return result;
        }
        return {
          posted: false,
          simulated: false,
          issueKey: cleanKey,
          httpStatus: res.status,
          error: `Jira returned HTTP ${res.status} for ${cleanKey} (issue may not exist on this site). Receipt digest generated locally.`,
          postedAt
        };
      } catch (err) {
        return {
          posted: false,
          simulated: false,
          issueKey: cleanKey,
          error: err instanceof Error ? err.message : 'Failed to post Jira comment.',
          postedAt
        };
      }
    },

    async fetchLiveJiraIssues(): Promise<JiraSyncResult> {
      const syncedAt = new Date().toISOString();
      try {
        const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            jql: 'statusCategory != Done ORDER BY updated DESC',
            maxResults: 20,
            fields: ['summary', 'status', 'priority', 'issuetype', 'updated']
          })
        });
        if (!res.ok) {
          return {
            synced: false,
            simulated: false,
            issues: [],
            syncedAt,
            error: `Jira search returned HTTP ${res.status}.`
          };
        }
        const payload = (await res.json()) as unknown;
        return {
          synced: true,
          simulated: false,
          issues: parseJiraIssuesPayload(payload),
          syncedAt
        };
      } catch (err) {
        return {
          synced: false,
          simulated: false,
          issues: [],
          syncedAt,
          error: err instanceof Error ? err.message : 'Failed to query Jira issues.'
        };
      }
    }
  };
  return adapter;
}
