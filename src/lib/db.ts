import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  type GhState,
  type IssueComment,
  type IssueLabel,
  type LinkedPullRequest,
  type LocalPriority,
  type LocalStatus,
  type RepoSyncScope,
  type SyncSummary,
  type TrackedIssue,
  type TrackedRepo,
  makeIssueId,
  pickRepoColor,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "tracker.db");

declare global {
  var __ghTrackerDb: DatabaseSync | undefined;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracked_repos (
      full_name TEXT PRIMARY KEY,
      color TEXT NOT NULL,
      sync_scope TEXT NOT NULL DEFAULT 'assigned',
      sync_state TEXT NOT NULL DEFAULT 'all',
      sync_limit INTEGER NOT NULL DEFAULT 100,
      added_at TEXT NOT NULL,
      last_synced_at TEXT
    );

    CREATE TABLE IF NOT EXISTS issues (
      id TEXT PRIMARY KEY,
      repo TEXT NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      gh_state TEXT NOT NULL,
      state_reason TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      assignees_json TEXT NOT NULL DEFAULT '[]',
      labels_json TEXT NOT NULL DEFAULT '[]',
      milestone TEXT NOT NULL DEFAULT '',
      comments_count INTEGER NOT NULL DEFAULT 0,
      comments_json TEXT NOT NULL DEFAULT '[]',
      linked_prs_json TEXT NOT NULL DEFAULT '[]',
      details_loaded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      local_status TEXT NOT NULL DEFAULT 'todo',
      local_priority TEXT NOT NULL DEFAULT 'none',
      local_notes TEXT NOT NULL DEFAULT '',
      local_pinned INTEGER NOT NULL DEFAULT 0,
      local_sort_order INTEGER NOT NULL DEFAULT 0,
      local_updated_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_issues_repo ON issues(repo);
    CREATE INDEX IF NOT EXISTS idx_issues_gh_state ON issues(gh_state);
    CREATE INDEX IF NOT EXISTS idx_issues_local_status ON issues(local_status);
    CREATE INDEX IF NOT EXISTS idx_issues_updated_at ON issues(updated_at DESC);
  `);

  // Add sync_scope column to existing databases if missing
  const cols = db.prepare("PRAGMA table_info(tracked_repos)").all();
  const hasSyncScope = cols.some((c) => String(c.name) === "sync_scope");
  if (!hasSyncScope) {
    db.exec(
      "ALTER TABLE tracked_repos ADD COLUMN sync_scope TEXT NOT NULL DEFAULT 'assigned'"
    );
  }

  // Add linked_prs_json column to existing databases if missing
  const issueCols = db.prepare("PRAGMA table_info(issues)").all();
  const hasLinkedPrs = issueCols.some(
    (c) => String(c.name) === "linked_prs_json"
  );
  if (!hasLinkedPrs) {
    db.exec(
      "ALTER TABLE issues ADD COLUMN linked_prs_json TEXT NOT NULL DEFAULT '[]'"
    );
  }
}

export function getDb(): DatabaseSync {
  if (!globalThis.__ghTrackerDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    initSchema(db);
    globalThis.__ghTrackerDb = db;
  }
  return globalThis.__ghTrackerDb;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToIssue(row: Record<string, unknown>): TrackedIssue {
  return {
    id: String(row.id),
    repo: String(row.repo),
    number: Number(row.number),
    title: String(row.title),
    body: String(row.body ?? ""),
    ghState: String(row.gh_state).toUpperCase() === "CLOSED" ? "CLOSED" : "OPEN",
    stateReason: String(row.state_reason ?? ""),
    url: String(row.url),
    author: String(row.author ?? ""),
    assignees: safeJsonParse<string[]>(row.assignees_json, []),
    labels: safeJsonParse<IssueLabel[]>(row.labels_json, []),
    milestone: String(row.milestone ?? ""),
    commentsCount: Number(row.comments_count ?? 0),
    comments: safeJsonParse<IssueComment[]>(row.comments_json, []),
    linkedPrs: safeJsonParse<LinkedPullRequest[]>(row.linked_prs_json, []),
    detailsLoaded: Boolean(row.details_loaded),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    syncedAt: String(row.synced_at),
    localStatus: (row.local_status as LocalStatus) || "todo",
    localPriority: (row.local_priority as LocalPriority) || "none",
    localNotes: String(row.local_notes ?? ""),
    localPinned: Boolean(row.local_pinned),
    localSortOrder: Number(row.local_sort_order ?? 0),
    localUpdatedAt: row.local_updated_at ? String(row.local_updated_at) : null,
  };
}

export function getMeta(key: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
  return row ? String(row.value) : null;
}

export function setMeta(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

export function getLastSyncSummary(): SyncSummary | null {
  const raw = getMeta("last_sync_summary");
  return raw ? safeJsonParse<SyncSummary | null>(raw, null) : null;
}

export function listTrackedRepos(): TrackedRepo[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*,
        (SELECT COUNT(*) FROM issues i WHERE i.repo = r.full_name AND i.gh_state = 'OPEN') AS open_count,
        (SELECT COUNT(*) FROM issues i WHERE i.repo = r.full_name) AS total_count
       FROM tracked_repos r
       ORDER BY r.full_name ASC`
    )
    .all();
  return rows.map((r) => ({
    fullName: String(r.full_name),
    color: String(r.color),
    syncScope: r.sync_scope === "all_repo" ? "all_repo" : "assigned",
    syncState: r.sync_state === "all" ? "all" : "open",
    syncLimit: Number(r.sync_limit ?? 100),
    addedAt: String(r.added_at),
    lastSyncedAt: r.last_synced_at ? String(r.last_synced_at) : null,
    openCount: Number(r.open_count ?? 0),
    totalCount: Number(r.total_count ?? 0),
  }));
}

export function addTrackedRepo(
  fullName: string,
  syncScope: RepoSyncScope = "assigned",
  syncState: "open" | "all" = "all",
  syncLimit = 100
): TrackedRepo {
  const db = getDb();
  const normalized = fullName.trim();
  const now = new Date().toISOString();
  const color = pickRepoColor(normalized);
  db.prepare(
    `INSERT INTO tracked_repos (full_name, color, sync_scope, sync_state, sync_limit, added_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(full_name) DO UPDATE SET
       sync_scope = excluded.sync_scope,
       sync_state = excluded.sync_state,
       sync_limit = excluded.sync_limit`
  ).run(normalized, color, syncScope, syncState, syncLimit, now);

  const repos = listTrackedRepos();
  return repos.find((r) => r.fullName === normalized)!;
}

export function removeTrackedRepo(fullName: string, purgeIssues = true): void {
  const db = getDb();
  db.prepare("DELETE FROM tracked_repos WHERE full_name = ?").run(fullName);
  if (purgeIssues) {
    db.prepare("DELETE FROM issues WHERE repo = ?").run(fullName);
  }
}

export function pruneUntrackedIssues(): number {
  const db = getDb();
  const res = db
    .prepare(
      "DELETE FROM issues WHERE repo NOT IN (SELECT full_name FROM tracked_repos)"
    )
    .run();
  return Number(res.changes ?? 0);
}

export function touchRepoSynced(fullName: string, iso: string): void {
  const db = getDb();
  db.prepare("UPDATE tracked_repos SET last_synced_at = ? WHERE full_name = ?").run(
    iso,
    fullName
  );
}

export function listIssues(): TrackedIssue[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM issues
       WHERE repo IN (SELECT full_name FROM tracked_repos)
       ORDER BY local_pinned DESC, updated_at DESC`
    )
    .all();
  return rows.map(rowToIssue);
}

export function getIssueById(id: string): TrackedIssue | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM issues WHERE id = ?").get(id);
  return row ? rowToIssue(row) : null;
}

export interface UpsertIssueInput {
  repo: string;
  number: number;
  title: string;
  body?: string;
  ghState: GhState;
  stateReason?: string;
  url: string;
  author: string;
  assignees: string[];
  labels: IssueLabel[];
  milestone?: string;
  commentsCount: number;
  comments?: IssueComment[];
  linkedPrs?: LinkedPullRequest[];
  detailsLoaded: boolean;
  createdAt: string;
  updatedAt: string;
  initialLocalStatus?: LocalStatus;
  initialLocalPriority?: LocalPriority;
}

export function upsertSyncedIssue(input: UpsertIssueInput): TrackedIssue {
  const db = getDb();
  const id = makeIssueId(input.repo, input.number);
  const now = new Date().toISOString();
  const existing = getIssueById(id);

  if (!existing) {
    const localStatus: LocalStatus =
      input.initialLocalStatus ?? (input.ghState === "CLOSED" ? "done" : "todo");
    const localPriority: LocalPriority = input.initialLocalPriority ?? "none";

    db.prepare(
      `INSERT INTO issues (
        id, repo, number, title, body, gh_state, state_reason, url, author,
        assignees_json, labels_json, milestone, comments_count, comments_json,
        linked_prs_json, details_loaded, created_at, updated_at, synced_at,
        local_status, local_priority, local_notes, local_pinned, local_sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, 0)`
    ).run(
      id,
      input.repo,
      input.number,
      input.title,
      input.body ?? "",
      input.ghState,
      input.stateReason ?? "",
      input.url,
      input.author,
      JSON.stringify(input.assignees),
      JSON.stringify(input.labels),
      input.milestone ?? "",
      input.commentsCount,
      JSON.stringify(input.comments ?? []),
      JSON.stringify(input.linkedPrs ?? []),
      input.detailsLoaded ? 1 : 0,
      input.createdAt,
      input.updatedAt,
      now,
      localStatus,
      localPriority
    );
    return getIssueById(id)!;
  }

  // Preserve user's local status unless GitHub's OPEN/CLOSED state changed
  let nextLocalStatus = existing.localStatus;
  if (existing.ghState !== input.ghState) {
    if (input.ghState === "CLOSED" && existing.localStatus !== "canceled") {
      nextLocalStatus =
        input.stateReason?.toUpperCase() === "NOT_PLANNED" ? "canceled" : "done";
    } else if (
      input.ghState === "OPEN" &&
      (existing.localStatus === "done" || existing.localStatus === "canceled")
    ) {
      nextLocalStatus = "todo";
    }
  }

  const ghUpdatedChanged = existing.updatedAt !== input.updatedAt;
  const nextDetailsLoaded = input.detailsLoaded
    ? 1
    : existing.detailsLoaded && !ghUpdatedChanged
      ? 1
      : 0;
  const nextBody = input.detailsLoaded ? (input.body ?? "") : existing.body;
  const nextComments = input.detailsLoaded
    ? JSON.stringify(input.comments ?? [])
    : JSON.stringify(existing.comments);
  const nextLinkedPrs =
    input.linkedPrs !== undefined
      ? JSON.stringify(input.linkedPrs)
      : JSON.stringify(existing.linkedPrs);
  const nextMilestone = input.detailsLoaded
    ? (input.milestone ?? "")
    : existing.milestone;
  const nextStateReason = input.detailsLoaded
    ? (input.stateReason ?? "")
    : existing.stateReason;

  db.prepare(
    `UPDATE issues SET
      title = ?,
      body = ?,
      gh_state = ?,
      state_reason = ?,
      url = ?,
      author = ?,
      assignees_json = ?,
      labels_json = ?,
      milestone = ?,
      comments_count = ?,
      comments_json = ?,
      linked_prs_json = ?,
      details_loaded = ?,
      created_at = ?,
      updated_at = ?,
      synced_at = ?,
      local_status = ?
     WHERE id = ?`
  ).run(
    input.title,
    nextBody,
    input.ghState,
    nextStateReason,
    input.url,
    input.author,
    JSON.stringify(input.assignees),
    JSON.stringify(input.labels),
    nextMilestone,
    input.commentsCount,
    nextComments,
    nextLinkedPrs,
    nextDetailsLoaded,
    input.createdAt,
    input.updatedAt,
    now,
    nextLocalStatus,
    id
  );

  return getIssueById(id)!;
}

export function updateIssueLinkedPrs(
  id: string,
  linkedPrs: LinkedPullRequest[]
): void {
  const db = getDb();
  db.prepare("UPDATE issues SET linked_prs_json = ? WHERE id = ?").run(
    JSON.stringify(linkedPrs),
    id
  );
}

export interface LocalIssuePatch {
  localStatus?: LocalStatus;
  localPriority?: LocalPriority;
  localNotes?: string;
  localPinned?: boolean;
  localSortOrder?: number;
}

export function updateIssueLocal(id: string, patch: LocalIssuePatch): TrackedIssue | null {
  const existing = getIssueById(id);
  if (!existing) return null;
  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE issues SET
      local_status = ?,
      local_priority = ?,
      local_notes = ?,
      local_pinned = ?,
      local_sort_order = ?,
      local_updated_at = ?
     WHERE id = ?`
  ).run(
    patch.localStatus ?? existing.localStatus,
    patch.localPriority ?? existing.localPriority,
    patch.localNotes !== undefined ? patch.localNotes : existing.localNotes,
    patch.localPinned !== undefined
      ? patch.localPinned
        ? 1
        : 0
      : existing.localPinned
        ? 1
        : 0,
    patch.localSortOrder !== undefined ? patch.localSortOrder : existing.localSortOrder,
    now,
    id
  );

  return getIssueById(id);
}
