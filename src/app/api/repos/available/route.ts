import { NextResponse } from "next/server";
import { listAvailableRepos } from "@/lib/gh";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const repos = await listAvailableRepos();
    return NextResponse.json({ repos });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list repos from gh" },
      { status: 500 }
    );
  }
}
