import { NextResponse } from "next/server";
import { commentGhIssue } from "@/lib/gh";
import { refreshSingleIssue } from "@/lib/sync";
import { parseIssueId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { id?: string; body?: string };
    const parsed = parseIssueId(body.id ?? "");
    const text = (body.body ?? "").trim();

    if (!parsed) {
      return NextResponse.json({ error: "Invalid issue id." }, { status: 400 });
    }
    if (!text) {
      return NextResponse.json({ error: "Comment body cannot be empty." }, { status: 400 });
    }

    await commentGhIssue(parsed.repo, parsed.number, text);
    const issue = await refreshSingleIssue(parsed.repo, parsed.number);
    return NextResponse.json({ issue });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to post comment to GitHub" },
      { status: 500 }
    );
  }
}
