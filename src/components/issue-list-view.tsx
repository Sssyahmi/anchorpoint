"use client";

import { memo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  MessageSquare,
  Pin,
  StickyNote,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  detectIssueGroups,
  getPrimaryIssueGroup,
  groupBadgeStyle,
  hasRepoGroups,
  isHiddenGroupLabel,
} from "@/lib/repo-groups";
import {
  LOCAL_PRIORITY_META,
  LOCAL_PRIORITY_ORDER,
  LOCAL_STATUS_META,
  LOCAL_STATUS_ORDER,
  type LocalPriority,
  type LocalStatus,
  type TrackedIssue,
} from "@/lib/types";
import { cn, formatRelativeTime, labelBadgeStyle } from "@/lib/utils";
import {
  PriorityIcon,
  PrStateIcon,
  prBadgeTone,
  prStateLabel,
  StatusIcon,
} from "./status-icons";

export type ListGroupBy = "status" | "group";

interface IssueListViewProps {
  issues: TrackedIssue[];
  groupBy: ListGroupBy;
  currentLogin?: string | null;
  selectedIssueId: string | null;
  onSelectIssue: (issue: TrackedIssue) => void;
  onUpdateLocal: (
    id: string,
    patch: {
      localStatus?: LocalStatus;
      localPriority?: LocalPriority;
      localPinned?: boolean;
    }
  ) => void;
}

interface IssueGroup {
  key: string;
  label: string;
  status?: LocalStatus;
  color?: string;
  items: TrackedIssue[];
}

export const IssueListView = memo(function IssueListView({
  issues,
  groupBy,
  currentLogin,
  selectedIssueId,
  onSelectIssue,
  onUpdateLocal,
}: IssueListViewProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const groups: IssueGroup[] =
    groupBy === "status"
      ? LOCAL_STATUS_ORDER.map((status) => ({
          key: `status:${status}`,
          label: LOCAL_STATUS_META[status].label,
          status,
          items: issues.filter((i) => i.localStatus === status),
        })).filter((g) => g.items.length > 0)
      : (() => {
          const map = new Map<string, IssueGroup>();
          for (const issue of issues) {
            const grp = getPrimaryIssueGroup(issue);
            if (grp) {
              const key = `group:${issue.repo}:${grp.key}`;
              const existing = map.get(key) ?? {
                key,
                label: grp.name,
                color: grp.color,
                items: [],
              };
              existing.items.push(issue);
              map.set(key, existing);
            } else {
              const shortRepo = issue.repo.split("/")[1] || issue.repo;
              const key = `repo:${issue.repo}`;
              const existing = map.get(key) ?? {
                key,
                label: shortRepo,
                color: "#539bf5",
                items: [],
              };
              existing.items.push(issue);
              map.set(key, existing);
            }
          }
          return Array.from(map.values()).sort(
            (a, b) =>
              b.items.length - a.items.length || a.label.localeCompare(b.label)
          );
        })();

  if (issues.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center px-6">
        <p className="text-sm font-medium text-[var(--text-secondary)]">
          No issues match your current view or filters.
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          Click Sync GitHub or clear filters to load issues.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border pb-16">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsed[group.key]);
        return (
          <section key={group.key}>
            <button
              type="button"
              onClick={() => toggleGroup(group.key)}
              className="w-full sticky top-0 z-10 flex items-center gap-2 px-4 py-2 bg-sidebar/68 border-b border-border text-xs font-medium text-[var(--text-secondary)] hover:text-foreground cursor-pointer outline-none"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              )}
              {group.status ? (
                <StatusIcon status={group.status} className="h-3.5 w-3.5" />
              ) : (
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: group.color }}
                />
              )}
              <span>{group.label}</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {group.items.length}
              </span>
            </button>

            {!isCollapsed && (
              <div className="divide-y divide-border">
                {group.items.map((issue) => {
                  const selected = issue.id === selectedIssueId;
                  const shortRepo = issue.repo.split("/")[1] || issue.repo;
                  const issueGroups = detectIssueGroups(issue);
                  const primaryGroup = issueGroups[0] ?? null;
                  const extraGroupCount = Math.max(0, issueGroups.length - 1);
                  const allGroupNames = issueGroups.map((g) => g.name).join(", ");
                  const nonGroupLabels = hasRepoGroups(issue.repo)
                    ? issue.labels.filter(
                        (l) => !isHiddenGroupLabel(issue.repo, l.name)
                      )
                    : issue.labels;

                  return (
                    <div
                      key={issue.id}
                      onClick={() => onSelectIssue(issue)}
                      className={cn(
                        "group flex items-center gap-2.5 px-4 py-2.5 text-sm cursor-pointer [content-visibility:auto] [contain-intrinsic-size:auto_48px]",
                        selected
                          ? "bg-[var(--accent-soft-bg)]"
                          : "bg-background/35 hover:bg-accent/65"
                      )}
                    >
                      {/* Fixed col 1: Priority dropdown picker */}
                      <div
                        className="w-6 flex items-center justify-center shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            title={`Priority: ${LOCAL_PRIORITY_META[issue.localPriority].label}`}
                            className="p-1 rounded hover:bg-card cursor-pointer flex items-center justify-center outline-none"
                          >
                            <PriorityIcon priority={issue.localPriority} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-36">
                            {LOCAL_PRIORITY_ORDER.map((p) => (
                              <DropdownMenuItem
                                key={p}
                                onClick={() =>
                                  onUpdateLocal(issue.id, { localPriority: p })
                                }
                                className="text-xs justify-between"
                              >
                                <span className="flex items-center gap-2">
                                  <PriorityIcon priority={p} />
                                  {LOCAL_PRIORITY_META[p].label}
                                </span>
                                {issue.localPriority === p && (
                                  <Check className="h-3.5 w-3.5 text-[var(--accent-soft-text)]" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Fixed col 2: Status tick dropdown picker (always vertically aligned) */}
                      <div
                        className="w-6 flex items-center justify-center shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            title={`Local status: ${LOCAL_STATUS_META[issue.localStatus].label}`}
                            className="p-0.5 rounded hover:bg-card cursor-pointer flex items-center justify-center outline-none"
                          >
                            <StatusIcon status={issue.localStatus} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-40">
                            {LOCAL_STATUS_ORDER.map((s) => (
                              <DropdownMenuItem
                                key={s}
                                onClick={() =>
                                  onUpdateLocal(issue.id, { localStatus: s })
                                }
                                className="text-xs justify-between"
                              >
                                <span className="flex items-center gap-2">
                                  <StatusIcon status={s} className="size-3.5" />
                                  {LOCAL_STATUS_META[s].label}
                                </span>
                                {issue.localStatus === s && (
                                  <Check className="h-3.5 w-3.5 text-[var(--accent-soft-text)]" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Fixed col 3: Repo + Issue number */}
                      <span className="font-mono text-[11px] text-muted-foreground shrink-0 w-[136px] truncate">
                        {shortRepo}#{issue.number}
                      </span>

                      {/* Fixed col 4: BU pill slot (strict fixed width so titles align cleanly) */}
                      <div
                        className="w-[144px] shrink-0 flex items-center gap-1 overflow-hidden"
                        title={
                          allGroupNames
                            ? `Group: ${allGroupNames}`
                            : shortRepo
                        }
                      >
                        {primaryGroup ? (
                          <>
                            <Badge
                              variant="outline"
                              style={groupBadgeStyle(primaryGroup.color)}
                              className="h-5 px-1.5 gap-1 text-[10.5px] font-semibold whitespace-nowrap max-w-[114px] truncate"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: primaryGroup.color }}
                              />
                              <span className="truncate">{primaryGroup.name}</span>
                            </Badge>
                            {extraGroupCount > 0 && (
                              <Badge
                                variant="secondary"
                                title={allGroupNames}
                                className="h-5 px-1.5 text-[10px] font-mono shrink-0"
                              >
                                +{extraGroupCount}
                              </Badge>
                            )}
                          </>
                        ) : (
                          <Badge
                            variant="outline"
                            className="h-5 px-1.5 text-[10.5px] font-medium border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] whitespace-nowrap"
                          >
                            {shortRepo}
                          </Badge>
                        )}
                      </div>

                      {/* Flex col 5: Title + Linked PR pill */}
                      <div className="flex-1 min-w-0 flex items-center gap-2">
                        <span className="truncate font-medium text-[13.5px] text-foreground">
                          {issue.title}
                        </span>
                        {issue.linkedPrs?.length > 0 && (() => {
                          const primaryPr = issue.linkedPrs[0];
                          const extraPrs = issue.linkedPrs.length - 1;
                          return (
                            <a
                              href={primaryPr.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title={`PR #${primaryPr.number} (${prStateLabel(primaryPr)}): ${primaryPr.title}${
                                extraPrs > 0
                                  ? `\n+${extraPrs} more linked PR${extraPrs > 1 ? "s" : ""}`
                                  : ""
                              }`}
                              className={cn(
                                "inline-flex items-center gap-1 h-5 px-1.5 rounded-full border text-[10px] font-mono font-semibold shrink-0 hover:brightness-110 transition",
                                prBadgeTone(primaryPr)
                              )}
                            >
                              <PrStateIcon pr={primaryPr} className="h-2.5 w-2.5 shrink-0" />
                              <span>#{primaryPr.number}</span>
                              {extraPrs > 0 && (
                                <span className="opacity-80">+{extraPrs}</span>
                              )}
                            </a>
                          );
                        })()}
                        {issue.localPinned && (
                          <Pin className="h-3 w-3 text-[var(--pin-text)] shrink-0" />
                        )}
                        {issue.localNotes.trim() && (
                          <span title="Has local notes">
                            <StickyNote className="h-3 w-3 text-[var(--accent-soft-text)] shrink-0" />
                          </span>
                        )}
                      </div>

                      {/* Fixed col 6: Non-group labels (right-aligned inside fixed slot) */}
                      <div className="hidden xl:flex items-center justify-end gap-1.5 w-[210px] shrink-0 overflow-hidden">
                        {nonGroupLabels.slice(0, 2).map((lbl) => (
                          <Badge
                            key={lbl.name}
                            variant="outline"
                            style={labelBadgeStyle(lbl.color)}
                            className="h-5 px-1.5 text-[10.5px] font-medium truncate max-w-[95px]"
                          >
                            {lbl.name}
                          </Badge>
                        ))}
                        {nonGroupLabels.length > 2 && (
                          <span className="text-[10.5px] text-muted-foreground shrink-0">
                            +{nonGroupLabels.length - 2}
                          </span>
                        )}
                      </div>

                      {/* Fixed col 7: GitHub state badge (identical width for GH OPEN and GH CLOSED) */}
                      <Badge
                        variant="outline"
                        className={cn(
                          "hidden sm:inline-flex justify-center h-5 w-[80px] px-0 text-[10px] font-medium uppercase tracking-wide shrink-0",
                          issue.ghState === "OPEN"
                            ? "bg-[var(--open-bg)] text-[var(--open-text)] border-[var(--open-border)]"
                            : "bg-[var(--closed-bg)] text-[var(--closed-text)] border-[var(--closed-border)]"
                        )}
                      >
                        {issue.ghState === "OPEN" ? "GH Open" : "GH Closed"}
                      </Badge>

                      {/* Fixed col 8: Comments + latest commenter */}
                      {(() => {
                        const lastComment =
                          issue.comments[issue.comments.length - 1];
                        const count =
                          issue.comments.length || issue.commentsCount;
                        if (count === 0) {
                          return (
                            <span className="hidden md:inline-block w-[132px] shrink-0" />
                          );
                        }
                        const uniqueAuthors = Array.from(
                          new Set(issue.comments.map((c) => c.author))
                        );
                        const lastAuthor = lastComment?.author;
                        const isFromOther =
                          Boolean(lastAuthor) &&
                          (!currentLogin ||
                            lastAuthor.toLowerCase() !==
                              currentLogin.toLowerCase());
                        return (
                          <span
                            title={
                              uniqueAuthors.length > 0
                                ? `Latest comment by @${lastAuthor}\nAll commenters: ${uniqueAuthors.map((a) => `@${a}`).join(", ")}`
                                : `${count} comment(s)`
                            }
                            className={cn(
                              "hidden md:flex items-center gap-1 text-[11px] w-[132px] justify-end shrink-0 truncate",
                              isFromOther
                                ? "text-[var(--accent-soft-text)] font-medium"
                                : "text-muted-foreground"
                            )}
                          >
                            <MessageSquare className="h-3 w-3 shrink-0" />
                            <span className="shrink-0">{count}</span>
                            {lastAuthor && (
                              <span className="font-mono text-[10.5px] truncate">
                                · @{lastAuthor}
                              </span>
                            )}
                          </span>
                        );
                      })()}

                      {/* Fixed col 9: Updated */}
                      <span className="text-[11px] text-muted-foreground w-[56px] text-right shrink-0">
                        {formatRelativeTime(issue.updatedAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
});
