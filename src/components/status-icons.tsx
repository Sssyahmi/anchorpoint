"use client";

import {
  AlertOctagon,
  CheckCircle2,
  Circle,
  CircleDashed,
  CircleDot,
  Clock,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Minus,
  SignalHigh,
  SignalLow,
  SignalMedium,
  XCircle,
} from "lucide-react";
import type {
  LinkedPullRequest,
  LocalPriority,
  LocalStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export function StatusIcon({
  status,
  className,
}: {
  status: LocalStatus;
  className?: string;
}) {
  switch (status) {
    case "backlog":
      return <CircleDashed className={cn("h-4 w-4 text-[var(--text-muted)]", className)} />;
    case "todo":
      return <Circle className={cn("h-4 w-4 text-[var(--text-secondary)]", className)} />;
    case "in_progress":
      return <Clock className={cn("h-4 w-4 text-amber-500", className)} />;
    case "in_review":
      return <CircleDot className={cn("h-4 w-4 text-[var(--accent-soft-text)]", className)} />;
    case "done":
      return <CheckCircle2 className={cn("h-4 w-4 text-[var(--open-text)]", className)} />;
    case "canceled":
      return <XCircle className={cn("h-4 w-4 text-[var(--warn-text)]", className)} />;
  }
}

export function PriorityIcon({
  priority,
  className,
}: {
  priority: LocalPriority;
  className?: string;
}) {
  switch (priority) {
    case "urgent":
      return <AlertOctagon className={cn("h-3.5 w-3.5 text-[var(--warn-text)]", className)} />;
    case "high":
      return <SignalHigh className={cn("h-3.5 w-3.5 text-orange-500", className)} />;
    case "medium":
      return <SignalMedium className={cn("h-3.5 w-3.5 text-amber-500", className)} />;
    case "low":
      return <SignalLow className={cn("h-3.5 w-3.5 text-sky-500", className)} />;
    case "none":
      return <Minus className={cn("h-3.5 w-3.5 text-[var(--text-muted)]", className)} />;
  }
}

export function PrStateIcon({
  pr,
  className,
}: {
  pr: Pick<LinkedPullRequest, "state" | "isDraft">;
  className?: string;
}) {
  if (pr.state === "MERGED") {
    return (
      <GitMerge className={cn("h-3 w-3 text-[var(--closed-text)]", className)} />
    );
  }
  if (pr.state === "CLOSED") {
    return (
      <GitPullRequestClosed
        className={cn("h-3 w-3 text-[var(--warn-text)]", className)}
      />
    );
  }
  if (pr.isDraft) {
    return (
      <GitPullRequestDraft
        className={cn("h-3 w-3 text-muted-foreground", className)}
      />
    );
  }
  return (
    <GitPullRequest className={cn("h-3 w-3 text-[var(--open-text)]", className)} />
  );
}

export function prBadgeTone(
  pr: Pick<LinkedPullRequest, "state" | "isDraft">
): string {
  if (pr.state === "MERGED") {
    return "bg-[var(--closed-bg)] text-[var(--closed-text)] border-[var(--closed-border)]";
  }
  if (pr.state === "CLOSED") {
    return "bg-[var(--warn-bg)] text-[var(--warn-text)] border-[var(--warn-border)]";
  }
  if (pr.isDraft) {
    return "bg-muted/60 text-muted-foreground border-border";
  }
  return "bg-[var(--open-bg)] text-[var(--open-text)] border-[var(--open-border)]";
}

export function prStateLabel(
  pr: Pick<LinkedPullRequest, "state" | "isDraft">
): string {
  if (pr.state === "MERGED") return "Merged";
  if (pr.state === "CLOSED") return "Closed";
  return pr.isDraft ? "Draft" : "Open";
}
