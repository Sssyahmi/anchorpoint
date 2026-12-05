import { NextResponse } from "next/server";
import { getLastSyncSummary, getMeta, listIssues, listTrackedRepos } from "@/lib/db";
import { getGhCliStatus } from "@/lib/gh";
import { syncAllFromGithub } from "@/lib/sync";
import type { TrackerMeta } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    let body: { repoOnly?: string } = {};
    try {
      body = (await req.json()) as typeof body;
    } catch {
      // empty body is valid
    }

    const summary = await syncAllFromGithub({
      repoOnly: body.repoOnly,
    });

    const gh = await getGhCliStatus();
    const meta: TrackerMeta = {
      ghLogin: gh.login ?? getMeta("gh_login"),
      ghConnected: gh.connected,
      ghVersion: gh.version,
      lastSyncAt: getMeta("last_sync_at"),
      lastSyncSummary: getLastSyncSummary(),
    };

    return NextResponse.json(
      {
        summary,
        meta,
        repos: listTrackedRepos(),
        issues: listIssues(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
