import { NextResponse } from "next/server";
import { editGhIssue } from "@/lib/gh";
import { refreshSingleIssue } from "@/lib/sync";
import { parseIssueId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      title?: string;
      body?: string;
      addLabels?: string[];
      removeLabels?: string[];
    };

    const parsed = parseIssueId(body.id ?? "");
    if (!parsed) {
      return NextResponse.json({ error: "Invalid issue id." }, { status: 400 });
    }

    await editGhIssue(parsed.repo, parsed.number, {
      title: body.title,
      body: body.body,
      addLabels: body.addLabels,
      removeLabels: body.removeLabels,
    });

    const issue = await refreshSingleIssue(parsed.repo, parsed.number);
    return NextResponse.json({ issue });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to edit GitHub issue" },
      { status: 500 }
    );
  }
}
