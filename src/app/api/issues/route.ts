import { NextResponse } from "next/server";
import { listIssues, upsertSyncedIssue } from "@/lib/db";
import { createGhIssue, isValidRepoName, viewGhIssue } from "@/lib/gh";
import type { LocalPriority, LocalStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ issues: listIssues() });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      repo?: string;
      title?: string;
      body?: string;
      labels?: string[];
      assignees?: string[];
      localStatus?: LocalStatus;
      localPriority?: LocalPriority;
    };

    const repo = (body.repo ?? "").trim();
    const title = (body.title ?? "").trim();
    if (!isValidRepoName(repo)) {
      return NextResponse.json({ error: "Choose a valid repository (owner/repo)." }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: "Issue title is required." }, { status: 400 });
    }

    const created = await createGhIssue({
      repo,
      title,
      body: body.body ?? "",
      labels: body.labels,
      assignees: body.assignees,
    });

    const fresh = await viewGhIssue(repo, created.number);
    const saved = upsertSyncedIssue({
      ...fresh,
      initialLocalStatus: body.localStatus ?? "todo",
      initialLocalPriority: body.localPriority ?? "none",
    });

    return NextResponse.json({ issue: saved }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create GitHub issue" },
      { status: 500 }
    );
  }
}
