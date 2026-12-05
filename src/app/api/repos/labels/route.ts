import { NextResponse } from "next/server";
import { isValidRepoName, listRepoLabels } from "@/lib/gh";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const repo = (searchParams.get("repo") ?? "").trim();
    if (!isValidRepoName(repo)) {
      return NextResponse.json({ error: "Invalid repository name." }, { status: 400 });
    }
    const labels = await listRepoLabels(repo);
    return NextResponse.json({ labels });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load labels" },
      { status: 500 }
    );
  }
}
