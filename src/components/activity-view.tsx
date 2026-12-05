"use client";

import { memo, useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  MessageSquare,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { detectIssueGroups, groupBadgeStyle } from "@/lib/repo-groups";
import type { IssueComment, TrackedIssue } from "@/lib/types";
import { cn, formatRelativeTime, formatShortDate } from "@/lib/utils";
import { MarkdownView } from "./markdown-view";
import { StatusIcon } from "./status-icons";

type ActivityScope = "all" | "others" | "mine";

interface ActivityEntry {
  key: string;
  issue: TrackedIssue;
  comment: IssueComment;
  isMine: boolean;
  isLatestOnIssue: boolean;
}

interface ActivityViewProps {
  issues: TrackedIssue[];
  currentLogin?: string | null;
  onlyAuthor?: string | null;
  selectedIssueId: string | null;
  onSelectIssue: (issue: TrackedIssue) => void;
}

const AVATAR_COLORS = [
  "#539bf5",
  "#57ab5a",
  "#daaa3f",
  "#b083f0",
  "#f47067",
  "#39c5cf",
  "#e0823d",
  "#e275ad",
];

function authorColor(handle: string): string {
  let h = 0;
  for (let i = 0; i < handle.length; i++) {
    h = (h * 31 + handle.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function getDayBucket(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Earlier";

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfWeek = startOfToday - 6 * 86_400_000;
  const ts = date.getTime();

  if (ts >= startOfToday) return "Today";
  if (ts >= startOfYesterday) return "Yesterday";
  if (ts >= startOfWeek) return "Last 7 Days";
  return "Earlier";
}

function isLongComment(body: string): boolean {
  const lines = body.split(/\r?\n/).length;
  return body.length > 360 || lines > 6;
}

export const ActivityView = memo(function ActivityView({
  issues,
  currentLogin,
  onlyAuthor,
  selectedIssueId,
  onSelectIssue,
}: ActivityViewProps) {
  const [scope, setScope] = useState<ActivityScope>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const loginLower = currentLogin?.toLowerCase() ?? null;

  const toggleExpand = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const allEntries = useMemo<ActivityEntry[]>(() => {
    const items: ActivityEntry[] = [];
    for (const issue of issues) {
      const len = issue.comments.length;
      for (let idx = 0; idx < len; idx++) {
        const comment = issue.comments[idx];
        if (onlyAuthor && comment.author !== onlyAuthor) continue;
        const isMine = Boolean(
          loginLower && comment.author.toLowerCase() === loginLower
        );
        items.push({
          key: `${issue.id}::${comment.id}::${idx}`,
          issue,
          comment,
          isMine,
          isLatestOnIssue: idx === len - 1,
        });
      }
    }
    items.sort((a, b) => b.comment.createdAt.localeCompare(a.comment.createdAt));
    return items;
  }, [issues, loginLower, onlyAuthor]);

  const counts = useMemo(() => {
    let others = 0;
    let mine = 0;
    for (const e of allEntries) {
      if (e.isMine) mine++;
      else others++;
    }
    return { all: allEntries.length, others, mine };
  }, [allEntries]);

  const filtered = useMemo(() => {
    if (scope === "others") return allEntries.filter((e) => !e.isMine);
    if (scope === "mine") return allEntries.filter((e) => e.isMine);
    return allEntries;
  }, [allEntries, scope]);

  const buckets = useMemo(() => {
    const order = ["Today", "Yesterday", "Last 7 Days", "Earlier"];
    const map = new Map<string, ActivityEntry[]>();
    for (const item of filtered) {
      const b = getDayBucket(item.comment.createdAt);
      const arr = map.get(b) ?? [];
      arr.push(item);
      map.set(b, arr);
    }
    return order
      .map((label) => ({ label, items: map.get(label) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  return (
    <div className="min-h-full">
      {/* Top scope bar */}
      <div className="sticky top-0 z-10 px-6 py-3 bg-sidebar/68 border-b border-border flex items-center justify-between gap-4">
        <div className="flex items-center rounded-lg border border-border bg-card p-1 text-xs gap-1">
          {(
            [
              { id: "all", label: "All comments", count: counts.all },
              { id: "others", label: "From others", count: counts.others },
              { id: "mine", label: "My comments", count: counts.mine },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id)}
              className={cn(
                "px-3 py-1.5 rounded-md cursor-pointer flex items-center gap-2 outline-none",
                scope === tab.id
                  ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
              )}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[11px] opacity-80">
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <span className="text-xs text-muted-foreground hidden md:inline">
          Showing {filtered.length}{" "}
          {filtered.length === 1 ? "comment" : "comments"} · newest first
        </span>
      </div>

      {/* Centered, spacious timeline */}
      <div className="max-w-4xl mx-auto px-6 py-7 space-y-10 pb-20">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center rounded-xl border border-dashed border-border bg-card/40">
            <MessageSquare className="h-7 w-7 text-muted-foreground mb-3" />
            <p className="text-sm font-medium text-foreground">
              No comment activity matches your current filters.
            </p>
            <p className="text-xs text-muted-foreground mt-1.5">
              Switch tabs above or clear the filter bar.
            </p>
          </div>
        ) : (
          buckets.map((bucket) => (
            <section key={bucket.label} className="space-y-4">
              {/* Day heading */}
              <div className="flex items-center gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {bucket.label}
                </h2>
                <div className="h-px flex-1 bg-border" />
                <Badge
                  variant="secondary"
                  className="font-mono text-[11px] h-5 px-2"
                >
                  {bucket.items.length}
                </Badge>
              </div>

              {/* Cards stack */}
              <div className="space-y-5">
                {bucket.items.map((entry) => {
                  const { issue, comment, isMine, isLatestOnIssue } = entry;
                  const selected = issue.id === selectedIssueId;
                  const shortRepo = issue.repo.split("/")[1] || issue.repo;
                  const groups = detectIssueGroups(issue);
                  const avatarBg = authorColor(comment.author);
                  const initial = (comment.author[0] || "?").toUpperCase();
                  const long = isLongComment(comment.body);
                  const isOpen = Boolean(expanded[entry.key]);

                  return (
                    <article
                      key={entry.key}
                      className={cn(
                        "rounded-xl border bg-card/76 overflow-hidden shadow-xs [content-visibility:auto] [contain-intrinsic-size:auto_220px]",
                        selected
                          ? "border-primary ring-1 ring-[var(--accent-soft-border)]"
                          : "border-border hover:border-input"
                      )}
                    >
                      {/* Card Header: author, time, issue open button */}
                      <div className="px-5 py-3.5 bg-sidebar/60 border-b border-border flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            style={{ backgroundColor: avatarBg }}
                            className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                          >
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={cn(
                                  "font-mono text-sm font-semibold",
                                  isMine
                                    ? "text-foreground"
                                    : "text-[var(--accent-soft-text)]"
                                )}
                              >
                                @{comment.author}
                              </span>
                              {isMine && (
                                <span className="text-[11px] text-muted-foreground">
                                  (you)
                                </span>
                              )}
                              {isLatestOnIssue && (
                                <Badge
                                  variant="outline"
                                  className="h-5 px-2 text-[10.5px] border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)]"
                                >
                                  Latest comment
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {formatRelativeTime(comment.createdAt)} ·{" "}
                              {formatShortDate(comment.createdAt)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Badge
                            variant="outline"
                            className={cn(
                              "h-6 px-2 text-[10.5px] font-medium uppercase",
                              issue.ghState === "OPEN"
                                ? "bg-[var(--open-bg)] text-[var(--open-text)] border-[var(--open-border)]"
                                : "bg-[var(--closed-bg)] text-[var(--closed-text)] border-[var(--closed-border)]"
                            )}
                          >
                            {issue.ghState === "OPEN" ? "GH Open" : "GH Closed"}
                          </Badge>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onSelectIssue(issue)}
                            className="text-xs"
                          >
                            Open issue
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Issue Context Bar */}
                      <button
                        type="button"
                        onClick={() => onSelectIssue(issue)}
                        className="w-full px-5 py-2.5 bg-background/40 border-b border-border flex items-center gap-2.5 text-left hover:bg-accent/40 cursor-pointer outline-none"
                      >
                        <StatusIcon
                          status={issue.localStatus}
                          className="h-4 w-4 shrink-0"
                        />
                        <span className="font-mono text-xs text-muted-foreground shrink-0">
                          {shortRepo}#{issue.number}
                        </span>
                        {groups.length > 0 ? (
                          groups.slice(0, 2).map((grp) => (
                            <Badge
                              key={grp.key}
                              variant="outline"
                              style={groupBadgeStyle(grp.color)}
                              className="h-5 px-2 gap-1 text-[10.5px] font-semibold shrink-0"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: grp.color }}
                              />
                              {grp.name}
                            </Badge>
                          ))
                        ) : (
                          <Badge
                            variant="outline"
                            className="h-5 px-2 text-[10.5px] font-medium border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] shrink-0"
                          >
                            {shortRepo}
                          </Badge>
                        )}
                        <span className="text-[13.5px] font-medium text-foreground truncate flex-1">
                          {issue.title}
                        </span>
                      </button>

                      {/* Rendered Markdown Comment Body */}
                      <div className="px-5 py-4">
                        <div
                          className={cn(
                            "relative",
                            long && !isOpen && "max-h-52 overflow-hidden"
                          )}
                        >
                          <MarkdownView
                            content={comment.body}
                            issueRef={{ repo: issue.repo, number: issue.number }}
                            emptyText="(empty comment)"
                          />
                          {long && !isOpen && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card via-card/85 to-transparent" />
                          )}
                        </div>

                        {long && (
                          <div className="mt-3 pt-2 border-t border-border/60 flex items-center justify-between">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => toggleExpand(entry.key)}
                              className="text-xs text-[var(--accent-soft-text)]"
                            >
                              {isOpen ? (
                                <>
                                  <ChevronUp className="h-3.5 w-3.5" />
                                  Show less
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-3.5 w-3.5" />
                                  Show full comment
                                </>
                              )}
                            </Button>
                            <button
                              type="button"
                              onClick={() => onSelectIssue(issue)}
                              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer outline-none"
                            >
                              Reply in issue drawer →
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
});
