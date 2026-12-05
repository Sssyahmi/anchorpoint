import fs from "node:fs";
import path from "node:path";
import type { RepoGroupsMap } from "./repo-groups";

const REPO_GROUPS_PATH = path.join(process.cwd(), "data", "repo-groups.json");

/**
 * Loads optional local monorepo sub-group definitions from `data/repo-groups.json`.
 * Returns `{}` when the file does not exist or cannot be parsed.
 */
export function loadRepoGroupsConfig(): RepoGroupsMap {
  try {
    if (!fs.existsSync(REPO_GROUPS_PATH)) return {};
    const raw = fs.readFileSync(REPO_GROUPS_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as RepoGroupsMap;
  } catch {
    return {};
  }
}
