import { NextResponse } from "next/server";
import { updateIssueLocal } from "@/lib/db";
import {
  LOCAL_PRIORITY_ORDER,
  LOCAL_STATUS_ORDER,
  type LocalPriority,
  type LocalStatus,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      localStatus?: LocalStatus;
      localPriority?: LocalPriority;
      localNotes?: string;
      localPinned?: boolean;
      localSortOrder?: number;
    };

    if (!body.id) {
      return NextResponse.json({ error: "Issue id is required." }, { status: 400 });
    }
    if (body.localStatus && !LOCAL_STATUS_ORDER.includes(body.localStatus)) {
      return NextResponse.json({ error: "Invalid localStatus." }, { status: 400 });
    }
    if (body.localPriority && !LOCAL_PRIORITY_ORDER.includes(body.localPriority)) {
      return NextResponse.json({ error: "Invalid localPriority." }, { status: 400 });
    }

    const updated = updateIssueLocal(body.id, {
      localStatus: body.localStatus,
      localPriority: body.localPriority,
      localNotes: body.localNotes,
      localPinned: body.localPinned,
      localSortOrder: body.localSortOrder,
    });

    if (!updated) {
      return NextResponse.json({ error: "Issue not found in local store." }, { status: 404 });
    }

    return NextResponse.json({ issue: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update local fields" },
      { status: 500 }
    );
  }
}
