export type LocalStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "in_review"
  | "done"
  | "canceled";

export type LocalPriority = "urgent" | "high" | "medium" | "low" | "none";

export type GhState = "OPEN" | "CLOSED";

export type PrState = "OPEN" | "MERGED" | "CLOSED";

export interface LinkedPullRequest {
  number: number;
  title: string;
  state: PrState;
  isDraft: boolean;
  url: string;
  repo: string;
  mergedAt: string | null;
}

export interface IssueLabel {
  name: string;
  color: string;
  description?: string;
}

export interface IssueComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  url?: string;
}

export interface TrackedIssue {
  id: string; // owner/repo#123
  repo: string; // owner/repo
  number: number;
  title: string;
  body: string;
  ghState: GhState;
  stateReason: string;
  url: string;
  author: string;
  assignees: string[];
  labels: IssueLabel[];
  milestone: string;
  commentsCount: number;
  comments: IssueComment[];
  linkedPrs: LinkedPullRequest[];
  detailsLoaded: boolean;
  createdAt: string;
  updatedAt: string;
  syncedAt: string;
  localStatus: LocalStatus;
  localPriority: LocalPriority;
  localNotes: string;
  localPinned: boolean;
  localSortOrder: number;
  localUpdatedAt: string | null;
}

export type RepoSyncScope = "assigned" | "all_repo";

export interface TrackedRepo {
  fullName: string;
  color: string;
  syncScope: RepoSyncScope;
  syncState: "open" | "all";
  syncLimit: number;
  addedAt: string;
  lastSyncedAt: string | null;
  openCount?: number;
  totalCount?: number;
}

export interface SyncSummary {
  syncedAt: string;
  assignedFetched: number;
  repoIssuesFetched: number;
  totalUpserted: number;
  reposSynced: string[];
  errors: string[];
}

export interface TrackerMeta {
  ghLogin: string | null;
  ghConnected: boolean;
  ghVersion: string | null;
  lastSyncAt: string | null;
  lastSyncSummary: SyncSummary | null;
}

export const LOCAL_STATUS_META: Record<
  LocalStatus,
  { label: string; shortLabel: string; color: string; dotClass: string }
> = {
  backlog: {
    label: "Backlog",
    shortLabel: "Backlog",
    color: "#71717a",
    dotClass: "text-zinc-400",
  },
  todo: {
    label: "Todo",
    shortLabel: "Todo",
    color: "#a1a1aa",
    dotClass: "text-zinc-300",
  },
  in_progress: {
    label: "In Progress",
    shortLabel: "In Progress",
    color: "#f59e0b",
    dotClass: "text-amber-400",
  },
  in_review: {
    label: "In Review",
    shortLabel: "In Review",
    color: "#6366f1",
    dotClass: "text-indigo-400",
  },
  done: {
    label: "Done",
    shortLabel: "Done",
    color: "#10b981",
    dotClass: "text-emerald-400",
  },
  canceled: {
    label: "Canceled",
    shortLabel: "Canceled",
    color: "#ef4444",
    dotClass: "text-rose-400",
  },
};

export const LOCAL_STATUS_ORDER: LocalStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "canceled",
];

export const LOCAL_PRIORITY_META: Record<
  LocalPriority,
  { label: string; rank: number; colorClass: string }
> = {
  urgent: { label: "Urgent", rank: 4, colorClass: "text-rose-400" },
  high: { label: "High", rank: 3, colorClass: "text-orange-400" },
  medium: { label: "Medium", rank: 2, colorClass: "text-amber-400" },
  low: { label: "Low", rank: 1, colorClass: "text-sky-400" },
  none: { label: "No priority", rank: 0, colorClass: "text-zinc-500" },
};

export const LOCAL_PRIORITY_ORDER: LocalPriority[] = [
  "urgent",
  "high",
  "medium",
  "low",
  "none",
];

const REPO_PALETTE = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#8b5cf6",
  "#f97316",
  "#14b8a6",
];

export function pickRepoColor(fullName: string): string {
  let hash = 0;
  for (let i = 0; i < fullName.length; i++) {
    hash = (hash * 31 + fullName.charCodeAt(i)) | 0;
  }
  return REPO_PALETTE[Math.abs(hash) % REPO_PALETTE.length];
}

export function makeIssueId(repo: string, number: number): string {
  return `${repo}#${number}`;
}

export function parseIssueId(id: string): { repo: string; number: number } | null {
  const hashIdx = id.lastIndexOf("#");
  if (hashIdx <= 0) return null;
  const repo = id.slice(0, hashIdx);
  const num = Number(id.slice(hashIdx + 1));
  if (!repo.includes("/") || !Number.isInteger(num) || num <= 0) return null;
  return { repo, number: num };
}
