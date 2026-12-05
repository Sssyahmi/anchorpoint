import type { TrackedIssue } from "./types";

export interface RepoGroupDefinition {
  key: string;
  name: string;
  shortName: string;
  color: string;
  labels: string[];
  titleKeywords: string[];
  isPrimary: boolean;
}

export interface RepoGroupConfig {
  /** Display name for this grouping in UI labels (defaults to "Group") */
  groupLabel?: string;
  /** Extra label names to hide from compact issue label lists (e.g. monorepo umbrella labels) */
  hiddenLabels?: string[];
  /** Optional fallback group when an issue in this repo matches no rule (defaults to "Shared / Other") */
  fallbackGroup?: RepoGroupDefinition | null;
  groups: RepoGroupDefinition[];
}

export type RepoGroupsMap = Record<string, RepoGroupConfig>;

export const DEFAULT_FALLBACK_GROUP: RepoGroupDefinition = {
  key: "other",
  name: "Shared / Other",
  shortName: "OTHER",
  color: "#71717a",
  labels: [],
  titleKeywords: [],
  isPrimary: false,
};

let activeConfig: RepoGroupsMap = {};

export function setRepoGroupsConfig(config: RepoGroupsMap): void {
  activeConfig = config ?? {};
}

export function getRepoGroupsConfig(): RepoGroupsMap {
  return activeConfig;
}

export function getRepoGroupConfig(repo: string): RepoGroupConfig | undefined {
  return activeConfig[repo];
}

export function hasRepoGroups(repo: string): boolean {
  const cfg = activeConfig[repo];
  return Boolean(cfg && cfg.groups.length > 0);
}

export function getRepoGroupByKey(
  repo: string,
  key: string
): RepoGroupDefinition | undefined {
  const cfg = activeConfig[repo];
  if (!cfg) return undefined;
  const fallback =
    cfg.fallbackGroup === undefined ? DEFAULT_FALLBACK_GROUP : cfg.fallbackGroup;
  const found = cfg.groups.find((g) => g.key === key);
  if (found) return found;
  if (fallback && fallback.key === key) return fallback;
  return undefined;
}

export function isHiddenGroupLabel(repo: string, labelName: string): boolean {
  const cfg = activeConfig[repo];
  if (!cfg) return false;
  const target = labelName.toLowerCase();
  if (cfg.hiddenLabels?.some((l) => l.toLowerCase() === target)) {
    return true;
  }
  return cfg.groups.some((g) =>
    g.labels.some((l) => l.toLowerCase() === target)
  );
}

/**
 * Detects which configured sub-group(s) an issue belongs to, based on labels
 * and title keywords defined in local `data/repo-groups.json`.
 * Returns [] for repositories without a configured group mapping.
 */
export function detectIssueGroups(issue: TrackedIssue): RepoGroupDefinition[] {
  const cfg = activeConfig[issue.repo];
  if (!cfg || cfg.groups.length === 0) return [];

  const labelNames = new Set(issue.labels.map((l) => l.name.toLowerCase()));
  const matchedByLabel = cfg.groups.filter((g) =>
    g.labels.some((l) => labelNames.has(l.toLowerCase()))
  );

  if (matchedByLabel.length > 0) {
    const primaries = matchedByLabel.filter((g) => g.isPrimary);
    const secondaries = matchedByLabel.filter(
      (g) => !g.isPrimary && !(primaries.length > 0 && g.key === "portal")
    );
    return [...primaries, ...secondaries];
  }

  // Fallback for unlabeled issues: check title prefix before ":" first, then full title
  const titleLower = issue.title.toLowerCase();
  const colonIdx = titleLower.indexOf(":");
  const prefix = colonIdx > 0 ? titleLower.slice(0, colonIdx) : titleLower;

  const matchedPrefix = cfg.groups.filter((g) =>
    g.titleKeywords.some((kw) => prefix.includes(kw.toLowerCase()))
  );
  if (matchedPrefix.length > 0) {
    return matchedPrefix;
  }

  const matchedTitle = cfg.groups.filter((g) =>
    g.titleKeywords.some((kw) => titleLower.includes(kw.toLowerCase()))
  );
  if (matchedTitle.length > 0) {
    return matchedTitle;
  }

  const fallback =
    cfg.fallbackGroup === undefined ? DEFAULT_FALLBACK_GROUP : cfg.fallbackGroup;
  return fallback ? [fallback] : [];
}

export function getPrimaryIssueGroup(
  issue: TrackedIssue
): RepoGroupDefinition | null {
  const groups = detectIssueGroups(issue);
  return groups[0] ?? null;
}

export function groupBadgeStyle(hex: string): {
  backgroundColor: string;
  borderColor: string;
  color: string;
} {
  const clean = hex.replace(/^#/, "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return {
    backgroundColor: `rgba(${r}, ${g}, ${b}, 0.14)`,
    borderColor: `rgba(${r}, ${g}, ${b}, 0.38)`,
    color: `color-mix(in srgb, #${clean} 68%, var(--text-primary) var(--badge-mix))`,
  };
}
