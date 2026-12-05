import { NextResponse } from "next/server";
import {
  getLastSyncSummary,
  getMeta,
  listIssues,
  listTrackedRepos,
  setMeta,
} from "@/lib/db";
import { getGhCliStatus } from "@/lib/gh";
import { loadRepoGroupsConfig } from "@/lib/repo-groups-server";
import type { TrackerMeta } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const gh = await getGhCliStatus();
    if (gh.login) {
      setMeta("gh_login", gh.login);
    }

    const meta: TrackerMeta = {
      ghLogin: gh.login ?? getMeta("gh_login"),
      ghConnected: gh.connected,
      ghVersion: gh.version,
      lastSyncAt: getMeta("last_sync_at"),
      lastSyncSummary: getLastSyncSummary(),
    };

    const repos = listTrackedRepos();
    const issues = listIssues();
    const repoGroups = loadRepoGroupsConfig();

    return NextResponse.json(
      {
        meta,
        repos,
        issues,
        repoGroups,
        ghError: gh.error ?? null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bootstrap failed" },
      { status: 500 }
    );
  }
}
