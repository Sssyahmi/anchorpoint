import { NextResponse } from "next/server";
import { closeGhIssue, reopenGhIssue } from "@/lib/gh";
import { refreshSingleIssue } from "@/lib/sync";
import { parseIssueId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      action?: "close" | "reopen";
      reason?: "completed" | "not planned";
      comment?: string;
    };

    const parsed = parseIssueId(body.id ?? "");
    if (!parsed) {
      return NextResponse.json({ error: "Invalid issue id." }, { status: 400 });
    }
    if (body.action !== "close" && body.action !== "reopen") {
      return NextResponse.json({ error: "Action must be close or reopen." }, { status: 400 });
    }

    if (body.action === "close") {
      await closeGhIssue(
        parsed.repo,
        parsed.number,
        body.reason === "not planned" ? "not planned" : "completed",
        body.comment
      );
    } else {
      await reopenGhIssue(parsed.repo, parsed.number, body.comment);
    }

    const issue = await refreshSingleIssue(parsed.repo, parsed.number);
    return NextResponse.json({ issue });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to change GitHub issue state" },
      { status: 500 }
    );
  }
}
