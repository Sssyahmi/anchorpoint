import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { GhState, IssueComment, IssueLabel } from "./types";
import type { UpsertIssueInput } from "./db";

const execFileAsync = promisify(execFile);

const REPO_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export function isValidRepoName(repo: string): boolean {
  const trimmed = repo.trim();
  return REPO_PATTERN.test(trimmed) && !trimmed.includes("..");
}

function assertPositiveIssueNumber(num: number): void {
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid issue number: ${num}`);
  }
}

async function runGh(args: string[], timeoutMs = 30_000): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      timeout: timeoutMs,
      maxBuffer: 25 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout;
  } catch (err: unknown) {
    const e = err as { stderr?: string; stdout?: string; message?: string };
    const detail = (e.stderr || e.stdout || e.message || "Unknown gh CLI error").trim();
    throw new Error(`gh ${args[0] ?? ""} failed: ${detail}`);
  }
}

export async function getGhCliStatus(): Promise<{
  connected: boolean;
  login: string | null;
  version: string | null;
  error?: string;
}> {
  let version: string | null = null;
  try {
    const vOut = await runGh(["--version"], 8_000);
    const match = vOut.match(/gh version ([^\s]+)/);
    version = match ? match[1] : vOut.split("\n")[0]?.trim() || null;
  } catch (err) {
    return {
      connected: false,
      login: null,
      version: null,
      error: err instanceof Error ? err.message : "gh CLI not found",
    };
  }

  try {
    const login = (await runGh(["api", "user", "--jq", ".login"], 10_000)).trim();
    return {
      connected: Boolean(login),
      login: login || null,
      version,
    };
  } catch (err) {
    return {
      connected: false,
      login: null,
      version,
      error: err instanceof Error ? err.message : "gh auth check failed",
    };
  }
}

interface RawSearchIssue {
  number: number;
  title: string;
  state: string;
  url: string;
  repository: { nameWithOwner: string };
  labels?: Array<{ name: string; color?: string; description?: string }>;
  assignees?: Array<{ login: string }>;
  author?: { login?: string };
  createdAt: string;
  updatedAt: string;
  commentsCount?: number;
}

interface RawListOrViewIssue {
  number: number;
  title: string;
  body?: string;
  state: string;
  stateReason?: string;
  url: string;
  labels?: Array<{ name: string; color?: string; description?: string }>;
  assignees?: Array<{ login: string }>;
  author?: { login?: string };
  milestone?: { title?: string } | null;
  createdAt: string;
  updatedAt: string;
  comments?: Array<{
    id?: string;
    author?: { login?: string };
    body?: string;
    createdAt?: string;
    url?: string;
  }>;
}

function normalizeState(raw: string): GhState {
  return raw.toUpperCase() === "CLOSED" ? "CLOSED" : "OPEN";
}

function normalizeLabels(
  raw?: Array<{ name: string; color?: string; description?: string }>
): IssueLabel[] {
  return (raw ?? []).map((l) => ({
    name: l.name,
    color: l.color || "6366f1",
    description: l.description || "",
  }));
}

function normalizeComments(raw?: RawListOrViewIssue["comments"]): IssueComment[] {
  return (raw ?? []).map((c, idx) => ({
    id: c.id || `comment-${idx}`,
    author: c.author?.login || "unknown",
    body: c.body || "",
    createdAt: c.createdAt || "",
    url: c.url,
  }));
}

export async function searchAssignedIssues(
  state: "open" | "closed",
  limit = 100
): Promise<UpsertIssueInput[]> {
  const out = await runGh([
    "search",
    "issues",
    "--assignee=@me",
    `--state=${state}`,
    `--limit=${limit}`,
    "--json",
    "number,title,state,url,repository,labels,assignees,createdAt,updatedAt,commentsCount,author",
  ]);
  const rows = JSON.parse(out || "[]") as RawSearchIssue[];
  return rows.map((r) => ({
    repo: r.repository.nameWithOwner,
    number: r.number,
    title: r.title,
    ghState: normalizeState(r.state),
    url: r.url,
    author: r.author?.login || "unknown",
    assignees: (r.assignees ?? []).map((a) => a.login),
    labels: normalizeLabels(r.labels),
    commentsCount: Number(r.commentsCount ?? 0),
    detailsLoaded: false,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export async function listRepoIssues(
  repo: string,
  state: "open" | "closed" | "all" = "open",
  limit = 100,
  assignee?: string
): Promise<UpsertIssueInput[]> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  const args = [
    "issue",
    "list",
    `--repo=${repo}`,
    `--state=${state}`,
    `--limit=${Math.min(500, Math.max(1, Math.trunc(limit)))}`,
  ];
  if (assignee) {
    args.push(`--assignee=${assignee}`);
  }
  args.push(
    "--json",
    "number,title,body,state,stateReason,url,labels,assignees,author,createdAt,updatedAt,comments,milestone"
  );
  const out = await runGh(args);
  const rows = JSON.parse(out || "[]") as RawListOrViewIssue[];
  return rows.map((r) => {
    const comments = normalizeComments(r.comments);
    return {
      repo,
      number: r.number,
      title: r.title,
      body: r.body || "",
      ghState: normalizeState(r.state),
      stateReason: r.stateReason || "",
      url: r.url,
      author: r.author?.login || "unknown",
      assignees: (r.assignees ?? []).map((a) => a.login),
      labels: normalizeLabels(r.labels),
      milestone: r.milestone?.title || "",
      commentsCount: comments.length,
      comments,
      detailsLoaded: true,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  });
}

export async function viewGhIssue(
  repo: string,
  number: number
): Promise<UpsertIssueInput> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  assertPositiveIssueNumber(number);
  const out = await runGh([
    "issue",
    "view",
    String(number),
    `--repo=${repo}`,
    "--json",
    "number,title,body,state,stateReason,url,labels,assignees,author,createdAt,updatedAt,comments,milestone",
  ]);
  const r = JSON.parse(out) as RawListOrViewIssue;
  const comments = normalizeComments(r.comments);
  return {
    repo,
    number: r.number,
    title: r.title,
    body: r.body || "",
    ghState: normalizeState(r.state),
    stateReason: r.stateReason || "",
    url: r.url,
    author: r.author?.login || "unknown",
    assignees: (r.assignees ?? []).map((a) => a.login),
    labels: normalizeLabels(r.labels),
    milestone: r.milestone?.title || "",
    commentsCount: comments.length,
    comments,
    detailsLoaded: true,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export interface AvailableRepo {
  nameWithOwner: string;
  description: string;
  isPrivate: boolean;
  updatedAt: string;
}

export async function listAvailableRepos(): Promise<AvailableRepo[]> {
  const results = new Map<string, AvailableRepo>();

  const parseRepos = (raw: string) => {
    const arr = JSON.parse(raw || "[]") as AvailableRepo[];
    for (const r of arr) {
      if (r.nameWithOwner) results.set(r.nameWithOwner, r);
    }
  };

  try {
    const mine = await runGh([
      "repo",
      "list",
      "--limit",
      "40",
      "--json",
      "nameWithOwner,description,isPrivate,updatedAt",
    ]);
    parseRepos(mine);
  } catch {
    // ignore personal repo list failures
  }

  try {
    const orgsRaw = await runGh(["api", "user/orgs", "--jq", ".[].login"], 10_000);
    const orgs = orgsRaw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    await Promise.all(
      orgs.slice(0, 5).map(async (org) => {
        try {
          const out = await runGh([
            "repo",
            "list",
            org,
            "--limit",
            "40",
            "--json",
            "nameWithOwner,description,isPrivate,updatedAt",
          ]);
          parseRepos(out);
        } catch {
          // skip inaccessible org
        }
      })
    );
  } catch {
    // ignore org lookup failures
  }

  return Array.from(results.values()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
}

export async function listRepoLabels(repo: string): Promise<IssueLabel[]> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  const out = await runGh([
    "label",
    "list",
    `--repo=${repo}`,
    "--limit=100",
    "--json",
    "name,color,description",
  ]);
  const rows = JSON.parse(out || "[]") as Array<{
    name: string;
    color?: string;
    description?: string;
  }>;
  return normalizeLabels(rows);
}

export async function createGhIssue(params: {
  repo: string;
  title: string;
  body: string;
  labels?: string[];
  assignees?: string[];
}): Promise<{ number: number; url: string }> {
  if (!isValidRepoName(params.repo)) {
    throw new Error(`Invalid repository name: ${params.repo}`);
  }
  const args = [
    "issue",
    "create",
    `--repo=${params.repo}`,
    `--title=${params.title}`,
    `--body=${params.body}`,
  ];
  for (const label of params.labels ?? []) {
    if (typeof label === "string" && label.trim()) {
      args.push(`--label=${label.trim()}`);
    }
  }
  for (const assignee of params.assignees ?? []) {
    if (typeof assignee === "string" && assignee.trim()) {
      args.push(`--assignee=${assignee.trim()}`);
    }
  }
  const out = (await runGh(args)).trim();
  const urlMatch = out.match(/https:\/\/github\.com\/[^\s]+\/issues\/(\d+)/);
  if (!urlMatch) {
    throw new Error(`Could not parse created issue URL from gh output: ${out}`);
  }
  return { number: Number(urlMatch[1]), url: urlMatch[0] };
}

export async function commentGhIssue(
  repo: string,
  number: number,
  body: string
): Promise<void> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  assertPositiveIssueNumber(number);
  await runGh([
    "issue",
    "comment",
    String(number),
    `--repo=${repo}`,
    `--body=${body}`,
  ]);
}

export async function closeGhIssue(
  repo: string,
  number: number,
  reason: "completed" | "not planned" = "completed",
  comment?: string
): Promise<void> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  assertPositiveIssueNumber(number);
  const args = [
    "issue",
    "close",
    String(number),
    `--repo=${repo}`,
    `--reason=${reason}`,
  ];
  if (comment && comment.trim()) {
    args.push(`--comment=${comment.trim()}`);
  }
  await runGh(args);
}

export async function reopenGhIssue(
  repo: string,
  number: number,
  comment?: string
): Promise<void> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  assertPositiveIssueNumber(number);
  const args = ["issue", "reopen", String(number), `--repo=${repo}`];
  if (comment && comment.trim()) {
    args.push(`--comment=${comment.trim()}`);
  }
  await runGh(args);
}

export async function editGhIssue(
  repo: string,
  number: number,
  updates: {
    title?: string;
    body?: string;
    addLabels?: string[];
    removeLabels?: string[];
  }
): Promise<void> {
  if (!isValidRepoName(repo)) {
    throw new Error(`Invalid repository name: ${repo}`);
  }
  assertPositiveIssueNumber(number);
  const args = ["issue", "edit", String(number), `--repo=${repo}`];
  if (typeof updates.title === "string") {
    args.push(`--title=${updates.title}`);
  }
  if (typeof updates.body === "string") {
    args.push(`--body=${updates.body}`);
  }
  for (const l of updates.addLabels ?? []) {
    if (typeof l === "string" && l.trim()) args.push(`--add-label=${l.trim()}`);
  }
  for (const l of updates.removeLabels ?? []) {
    if (typeof l === "string" && l.trim()) args.push(`--remove-label=${l.trim()}`);
  }
  await runGh(args);
}
