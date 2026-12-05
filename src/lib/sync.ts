import {
  listTrackedRepos,
  pruneUntrackedIssues,
  setMeta,
  touchRepoSynced,
  upsertSyncedIssue,
} from "./db";
import { getGhCliStatus, listRepoIssues, viewGhIssue } from "./gh";
import type { SyncSummary, TrackedIssue } from "./types";

export async function syncAllFromGithub(options?: {
  repoOnly?: string;
}): Promise<SyncSummary> {
  const syncedAt = new Date().toISOString();
  const errors: string[] = [];
  let assignedFetched = 0;
  let repoIssuesFetched = 0;
  let totalUpserted = 0;
  const reposSynced: string[] = [];

  const status = await getGhCliStatus();
  if (!status.connected) {
    throw new Error(
      status.error || "GitHub CLI is not authenticated. Run `gh auth login` first."
    );
  }
  if (status.login) {
    setMeta("gh_login", status.login);
  }

  // Only sync repositories present in tracked_repos
  const trackedRepos = listTrackedRepos().filter((r) =>
    options?.repoOnly ? r.fullName === options.repoOnly : true
  );

  for (const repo of trackedRepos) {
    try {
      if (repo.syncScope === "assigned") {
        // Fetch open assigned issues (full body + comments)
        const openAssigned = await listRepoIssues(
          repo.fullName,
          "open",
          repo.syncLimit,
          "@me"
        );
        for (const issue of openAssigned) {
          upsertSyncedIssue(issue);
          assignedFetched++;
          totalUpserted++;
        }

        // Also fetch recent closed assigned issues when syncState === 'all'
        if (repo.syncState === "all") {
          const closedAssigned = await listRepoIssues(
            repo.fullName,
            "closed",
            Math.min(30, repo.syncLimit),
            "@me"
          );
          for (const issue of closedAssigned) {
            upsertSyncedIssue(issue);
            assignedFetched++;
            totalUpserted++;
          }
        }
      } else {
        const repoIssues = await listRepoIssues(
          repo.fullName,
          repo.syncState,
          repo.syncLimit
        );
        for (const issue of repoIssues) {
          upsertSyncedIssue(issue);
          repoIssuesFetched++;
          totalUpserted++;
        }
      }

      touchRepoSynced(repo.fullName, syncedAt);
      reposSynced.push(repo.fullName);
    } catch (err) {
      errors.push(
        `${repo.fullName}: ${err instanceof Error ? err.message : "sync failed"}`
      );
    }
  }

  // Ensure no issues from untracked/excluded repos remain in SQLite
  pruneUntrackedIssues();

  const summary: SyncSummary = {
    syncedAt,
    assignedFetched,
    repoIssuesFetched,
    totalUpserted,
    reposSynced,
    errors,
  };

  setMeta("last_sync_at", syncedAt);
  setMeta("last_sync_summary", JSON.stringify(summary));

  return summary;
}

export async function refreshSingleIssue(
  repo: string,
  number: number
): Promise<TrackedIssue> {
  const fresh = await viewGhIssue(repo, number);
  return upsertSyncedIssue(fresh);
}
