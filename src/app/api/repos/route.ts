import { NextResponse } from "next/server";
import {
  addTrackedRepo,
  listIssues,
  listTrackedRepos,
  removeTrackedRepo,
} from "@/lib/db";
import { isValidRepoName } from "@/lib/gh";
import { syncAllFromGithub } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ repos: listTrackedRepos() });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      fullName?: string;
      syncScope?: "assigned" | "all_repo";
      syncState?: "open" | "all";
      syncLimit?: number;
      syncNow?: boolean;
    };

    const fullName = (body.fullName ?? "").trim();
    if (!isValidRepoName(fullName)) {
      return NextResponse.json(
        { error: "Repository must use owner/repo format (for example vercel/next.js)." },
        { status: 400 }
      );
    }

    const syncScope = body.syncScope === "all_repo" ? "all_repo" : "assigned";
    const syncState = body.syncState === "all" ? "all" : "open";
    const syncLimit = Math.min(200, Math.max(10, Number(body.syncLimit ?? 100)));
    const repo = addTrackedRepo(fullName, syncScope, syncState, syncLimit);

    let summary = null;
    if (body.syncNow !== false) {
      summary = await syncAllFromGithub({ repoOnly: fullName });
    }

    return NextResponse.json({
      repo,
      summary,
      repos: listTrackedRepos(),
      issues: listIssues(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add repository" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const repo = (searchParams.get("repo") ?? "").trim();
    const purge = searchParams.get("purge") !== "false";

    if (!isValidRepoName(repo)) {
      return NextResponse.json({ error: "Invalid repository name." }, { status: 400 });
    }

    removeTrackedRepo(repo, purge);
    return NextResponse.json({
      repos: listTrackedRepos(),
      issues: listIssues(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove repository" },
      { status: 500 }
    );
  }
}
