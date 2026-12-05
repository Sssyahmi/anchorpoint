import { NextResponse } from "next/server";
import { getIssueById } from "@/lib/db";
import { refreshSingleIssue } from "@/lib/sync";
import { parseIssueId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id") ?? "";
    const refresh = searchParams.get("refresh") === "true";

    const parsed = parseIssueId(id);
    if (!parsed) {
      return NextResponse.json({ error: "Invalid issue id." }, { status: 400 });
    }

    const existing = getIssueById(id);
    if (existing && existing.detailsLoaded && !refresh) {
      return NextResponse.json(
        { issue: existing },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const fresh = await refreshSingleIssue(parsed.repo, parsed.number);
    return NextResponse.json(
      { issue: fresh },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load issue details" },
      { status: 500 }
    );
  }
}
