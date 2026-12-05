"use client";

import { memo, useCallback, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Tag,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  detectIssueGroups,
  getRepoGroupConfig,
  groupBadgeStyle,
} from "@/lib/repo-groups";
import {
  LOCAL_PRIORITY_META,
  LOCAL_PRIORITY_ORDER,
  LOCAL_STATUS_META,
  LOCAL_STATUS_ORDER,
  type IssueComment,
  type IssueLabel,
  type LocalPriority,
  type LocalStatus,
  type TrackedIssue,
} from "@/lib/types";
import {
  cn,
  formatRelativeTime,
  formatShortDate,
  labelBadgeStyle,
} from "@/lib/utils";
import { MarkdownView, toggleTaskCheckboxInMarkdown } from "./markdown-view";
import {
  PriorityIcon,
  PrStateIcon,
  prBadgeTone,
  prStateLabel,
  StatusIcon,
} from "./status-icons";

interface IssueDrawerProps {
  issue: TrackedIssue | null;
  loadingDetail: boolean;
  onClose: () => void;
  onRefreshFromGithub: (id: string) => Promise<void>;
  onUpdateLocal: (
    id: string,
    patch: {
      localStatus?: LocalStatus;
      localPriority?: LocalPriority;
      localNotes?: string;
      localPinned?: boolean;
    }
  ) => Promise<void>;
  onIssueReplaced: (issue: TrackedIssue) => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

const CommentsThread = memo(function CommentsThread({
  comments,
  repo,
  issueNumber,
}: {
  comments: IssueComment[];
  repo: string;
  issueNumber: number;
}) {
  if (comments.length === 0) {
    return <p className="text-xs text-muted-foreground">No comments yet.</p>;
  }
  return (
    <div className="space-y-3">
      {comments.map((c, idx) => {
        const isLatest = idx === comments.length - 1;
        return (
          <div
            key={c.id}
            className="rounded-lg border border-border bg-card overflow-hidden"
          >
            <div className="px-3.5 py-2 bg-sidebar border-b border-border flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-mono font-medium text-foreground">
                  @{c.author}
                </span>
                {isLatest && (
                  <Badge
                    variant="outline"
                    className="h-4 px-1.5 text-[10px] border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)]"
                  >
                    Latest
                  </Badge>
                )}
              </div>
              {c.url ? (
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open comment on GitHub"
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-[var(--accent-soft-text)] hover:underline"
                >
                  {formatRelativeTime(c.createdAt)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="text-muted-foreground">
                  {formatRelativeTime(c.createdAt)}
                </span>
              )}
            </div>
            <div className="p-3.5">
              <MarkdownView
                content={c.body}
                issueRef={{ repo, number: issueNumber }}
                emptyText=""
              />
            </div>
          </div>
        );
      })}
    </div>
  );
});

export function IssueDrawer({
  issue,
  loadingDetail,
  onClose,
  onRefreshFromGithub,
  onUpdateLocal,
  onIssueReplaced,
  onNotify,
}: IssueDrawerProps) {
  const [notes, setNotes] = useState(issue?.localNotes ?? "");
  const [notesDirty, setNotesDirty] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const [editingGh, setEditingGh] = useState(false);
  const [editTitle, setEditTitle] = useState(issue?.title ?? "");
  const [editBody, setEditBody] = useState(issue?.body ?? "");
  const [savingGhEdit, setSavingGhEdit] = useState(false);
  const [togglingCheckbox, setTogglingCheckbox] = useState(false);

  const handleToggleCheckbox = useCallback(
    async (taskIndex: number) => {
      if (!issue || togglingCheckbox) return;
      const nextBody = toggleTaskCheckboxInMarkdown(issue.body, taskIndex);
      if (!nextBody || nextBody === issue.body) return;

      const previousIssue = issue;
      setTogglingCheckbox(true);
      onIssueReplaced({ ...issue, body: nextBody });
      try {
        const res = await fetch("/api/issues/gh-edit", {
          method: "PATCH",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: issue.id,
            body: nextBody,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update checkbox");
        onIssueReplaced(data.issue);
        onNotify("Updated checkbox on GitHub.");
      } catch (err) {
        onIssueReplaced(previousIssue);
        onNotify(
          err instanceof Error ? err.message : "Failed to update checkbox",
          "error"
        );
      } finally {
        setTogglingCheckbox(false);
      }
    },
    [issue, togglingCheckbox, onIssueReplaced, onNotify]
  );

  const [changingState, setChangingState] = useState(false);
  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const [closeReason, setCloseReason] = useState<"completed" | "not planned">(
    "completed"
  );
  const [closeComment, setCloseComment] = useState("");

  const [labelPickerOpen, setLabelPickerOpen] = useState(false);
  const [repoLabels, setRepoLabels] = useState<IssueLabel[]>([]);
  const [loadingLabels, setLoadingLabels] = useState(false);
  const [updatingLabel, setUpdatingLabel] = useState<string | null>(null);

  if (!issue) return null;

  const issueGroups = detectIssueGroups(issue);
  const groupLabel = getRepoGroupConfig(issue.repo)?.groupLabel ?? "Group";
  const commentSummary = (() => {
    const counts = new Map<string, number>();
    for (const c of issue.comments) {
      const a = c.author || "unknown";
      counts.set(a, (counts.get(a) ?? 0) + 1);
    }
    const latestAuthor =
      issue.comments.length > 0
        ? issue.comments[issue.comments.length - 1].author
        : null;
    return {
      latestAuthor,
      participants: Array.from(counts.entries()).map(([author, count]) => ({
        author,
        count,
        isLatest: author === latestAuthor,
      })),
    };
  })();

  const handleSaveNotes = async () => {
    if (!notesDirty) return;
    setSavingNotes(true);
    try {
      await onUpdateLocal(issue.id, { localNotes: notes });
      setNotesDirty(false);
      onNotify("Saved local notes.");
    } finally {
      setSavingNotes(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      const res = await fetch("/api/issues/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: issue.id, body: commentText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to post comment");
      onIssueReplaced(data.issue);
      setCommentText("");
      onNotify("Comment posted to GitHub.");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to post comment",
        "error"
      );
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveGhEdit = async () => {
    if (!editTitle.trim()) {
      onNotify("Title cannot be empty.", "error");
      return;
    }
    setSavingGhEdit(true);
    try {
      const res = await fetch("/api/issues/gh-edit", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: issue.id,
          title: editTitle.trim(),
          body: editBody,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to edit issue");
      onIssueReplaced(data.issue);
      setEditingGh(false);
      onNotify("Updated issue on GitHub.");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to edit on GitHub",
        "error"
      );
    } finally {
      setSavingGhEdit(false);
    }
  };

  const handleChangeGhState = async (action: "close" | "reopen") => {
    setChangingState(true);
    try {
      const res = await fetch("/api/issues/gh-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: issue.id,
          action,
          reason: action === "close" ? closeReason : undefined,
          comment:
            action === "close" ? closeComment.trim() || undefined : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to change state");
      onIssueReplaced(data.issue);
      setClosePromptOpen(false);
      setCloseComment("");
      onNotify(
        action === "close"
          ? `Closed #${issue.number} on GitHub.`
          : `Reopened #${issue.number} on GitHub.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to update GitHub state",
        "error"
      );
    } finally {
      setChangingState(false);
    }
  };

  const handleLabelPopoverChange = async (next: boolean) => {
    setLabelPickerOpen(next);
    if (!next) return;
    setLoadingLabels(true);
    try {
      const res = await fetch(
        `/api/repos/labels?repo=${encodeURIComponent(issue.repo)}`
      );
      const data = await res.json();
      if (res.ok) {
        setRepoLabels(data.labels ?? []);
      }
    } finally {
      setLoadingLabels(false);
    }
  };

  const toggleGithubLabel = async (labelName: string) => {
    const hasLabel = issue.labels.some((l) => l.name === labelName);
    setUpdatingLabel(labelName);
    try {
      const res = await fetch("/api/issues/gh-edit", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: issue.id,
          addLabels: hasLabel ? [] : [labelName],
          removeLabels: hasLabel ? [labelName] : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update label");
      onIssueReplaced(data.issue);
      onNotify(
        hasLabel
          ? `Removed label "${labelName}" on GitHub.`
          : `Added label "${labelName}" on GitHub.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Label update failed",
        "error"
      );
    } finally {
      setUpdatingLabel(null);
    }
  };

  return (
    <Sheet
      open={Boolean(issue)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-4xl p-0 gap-0 bg-background border-l border-border flex flex-col"
      >
        <SheetTitle className="sr-only">
          {issue.repo}#{issue.number}: {issue.title}
        </SheetTitle>
        <SheetDescription className="sr-only">
          Issue details, private local notes, and GitHub comments.
        </SheetDescription>

        {/* Top bar */}
        <div className="px-5 py-3 border-b border-border flex items-center justify-between gap-3 bg-sidebar shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <a
              href={issue.url}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${issue.repo}#${issue.number} on GitHub`}
              className="inline-flex items-center gap-1 font-mono text-xs text-[var(--accent-soft-text)] hover:underline truncate"
            >
              {issue.repo}#{issue.number}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
            {issueGroups.map((grp) => (
              <Badge
                key={grp.key}
                variant="outline"
                style={groupBadgeStyle(grp.color)}
                className="gap-1 text-[10.5px] font-semibold"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: grp.color }}
                />
                {grp.name}
              </Badge>
            ))}
            <Badge
              variant="outline"
              className={cn(
                "text-[10.5px] font-semibold uppercase tracking-wide",
                issue.ghState === "OPEN"
                  ? "bg-[var(--open-bg)] text-[var(--open-text)] border-[var(--open-border)]"
                  : "bg-[var(--closed-bg)] text-[var(--closed-text)] border-[var(--closed-border)]"
              )}
            >
              {issue.ghState === "OPEN" ? "GitHub Open" : "GitHub Closed"}
            </Badge>
            {issue.linkedPrs?.length > 0 && (
              <a
                href={issue.linkedPrs[0].url}
                target="_blank"
                rel="noopener noreferrer"
                title={`PR #${issue.linkedPrs[0].number} (${prStateLabel(issue.linkedPrs[0])}): ${issue.linkedPrs[0].title}`}
                className={cn(
                  "inline-flex items-center gap-1 h-5 px-2 rounded-full border text-[10.5px] font-mono font-semibold hover:brightness-110 transition",
                  prBadgeTone(issue.linkedPrs[0])
                )}
              >
                <PrStateIcon pr={issue.linkedPrs[0]} className="h-3 w-3 shrink-0" />
                <span>PR #{issue.linkedPrs[0].number}</span>
                {issue.linkedPrs.length > 1 && (
                  <span className="opacity-80">
                    +{issue.linkedPrs.length - 1}
                  </span>
                )}
              </a>
            )}
            {loadingDetail && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-soft-text)]" />
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() =>
                onUpdateLocal(issue.id, { localPinned: !issue.localPinned })
              }
              title={issue.localPinned ? "Unpin issue" : "Pin issue locally"}
              className={cn(
                issue.localPinned &&
                  "bg-[var(--pin-bg)] text-[var(--pin-text)] border-[var(--pin-border)] hover:bg-[var(--pin-bg)]"
              )}
            >
              <Pin className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onRefreshFromGithub(issue.id)}
              disabled={loadingDetail}
              title="Refresh full details from GitHub via gh"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", loadingDetail && "animate-spin")}
              />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={
                <a
                  href={issue.url}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              Open on GitHub
              <ExternalLink className="h-3 w-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              title="Close (Esc)"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Two-column body */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col lg:flex-row">
          {/* Main left content */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [contain:layout_style] p-6 space-y-6">
            {/* Title + Body */}
            {editingGh ? (
              <div className="space-y-3 rounded-lg border border-[var(--accent-soft-border)] bg-card p-4">
                <div className="text-xs font-semibold text-[var(--accent-soft-text)]">
                  Editing on GitHub (writes via gh issue edit)
                </div>
                <Input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="font-medium"
                />
                <Textarea
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  rows={12}
                  className="text-xs font-mono"
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingGh(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveGhEdit}
                    disabled={savingGhEdit}
                  >
                    {savingGhEdit ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save to GitHub
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <h2 className="text-xl font-semibold leading-snug text-foreground">
                    {issue.title}
                  </h2>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      setEditTitle(issue.title);
                      setEditBody(issue.body);
                      setEditingGh(true);
                    }}
                    title="Edit title and body on GitHub"
                    className="shrink-0"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </Button>
                </div>
                <div className="rounded-lg border border-border bg-card p-4">
                  {loadingDetail && !issue.detailsLoaded ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading full issue description and comments via gh CLI...
                    </div>
                  ) : (
                    <MarkdownView
                      content={issue.body}
                      issueRef={{ repo: issue.repo, number: issue.number }}
                      onToggleCheckbox={handleToggleCheckbox}
                      checkboxDisabled={togglingCheckbox}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Local-only Private Notes */}
            <div className="rounded-lg border border-[var(--notes-border)] bg-[var(--notes-bg)] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-soft-text)]">
                  <Lock className="h-3.5 w-3.5" />
                  Private Local Notes
                  <span className="font-normal text-[11px] text-muted-foreground">
                    (stored in SQLite on this PC — never sent to GitHub)
                  </span>
                </div>
                {notesDirty && (
                  <Button
                    type="button"
                    size="xs"
                    onClick={handleSaveNotes}
                    disabled={savingNotes}
                  >
                    <Save className="h-3 w-3" />
                    {savingNotes ? "Saving..." : "Save"}
                  </Button>
                )}
              </div>
              <Textarea
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setNotesDirty(true);
                }}
                onBlur={handleSaveNotes}
                rows={4}
                placeholder="Write local scratch notes, next steps, SQL snippets, or reminders..."
                className="text-xs bg-background"
              />
            </div>

            {/* GitHub Comments */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <MessageSquare className="h-3.5 w-3.5" />
                GitHub Comments ({issue.comments.length || issue.commentsCount})
              </div>

              <CommentsThread
                comments={issue.comments}
                repo={issue.repo}
                issueNumber={issue.number}
              />

              {/* Post comment to GitHub */}
              <form
                onSubmit={handlePostComment}
                className="rounded-lg border border-border bg-card p-3 space-y-2.5"
              >
                <Textarea
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  rows={3}
                  placeholder="Write a comment to post on GitHub (Markdown supported)..."
                  className="text-xs bg-background"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">
                    Runs <code className="font-mono">gh issue comment</code> on click.
                  </span>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={postingComment || !commentText.trim()}
                  >
                    {postingComment ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Post to GitHub
                  </Button>
                </div>
              </form>
            </div>
          </div>

          {/* Right Properties Rail */}
          <aside className="w-full lg:w-72 shrink-0 min-h-0 border-t lg:border-t-0 lg:border-l border-border bg-sidebar p-4 overflow-y-auto overscroll-contain [contain:layout_style] space-y-4">
            {/* Local Status */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Local Status
              </label>
              <Select
                value={issue.localStatus}
                onValueChange={(v) =>
                  v && onUpdateLocal(issue.id, { localStatus: v as LocalStatus })
                }
              >
                <SelectTrigger className="w-full text-xs bg-card">
                  <SelectValue>
                    <span className="flex items-center gap-2">
                      <StatusIcon status={issue.localStatus} className="size-3.5" />
                      {LOCAL_STATUS_META[issue.localStatus].label}
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {LOCAL_STATUS_ORDER.map((s) => (
                    <SelectItem key={s} value={s} className="text-xs">
                      <StatusIcon status={s} className="size-3.5" />
                      {LOCAL_STATUS_META[s].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Local Priority */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Local Priority
              </label>
              <Select
                value={issue.localPriority}
                onValueChange={(v) =>
                  v &&
                  onUpdateLocal(issue.id, { localPriority: v as LocalPriority })
                }
              >
                <SelectTrigger className="w-full text-xs bg-card">
                  <SelectValue>
                    <span className="flex items-center gap-2">
                      <PriorityIcon
                        priority={issue.localPriority}
                        className="size-3.5"
                      />
                      {LOCAL_PRIORITY_META[issue.localPriority].label}
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {LOCAL_PRIORITY_ORDER.map((p) => (
                    <SelectItem key={p} value={p} className="text-xs">
                      <PriorityIcon priority={p} className="size-3.5" />
                      {LOCAL_PRIORITY_META[p].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            {/* Explicit GitHub State Control */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                GitHub Action
              </div>
              {issue.ghState === "OPEN" ? (
                !closePromptOpen ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setClosePromptOpen(true)}
                    disabled={changingState}
                    className="w-full border-[var(--closed-border)] bg-[var(--closed-bg)] text-[var(--closed-text)] hover:bg-[var(--closed-bg)] hover:opacity-90"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Close on GitHub...
                  </Button>
                ) : (
                  <div className="rounded-lg border border-[var(--closed-border)] bg-card p-3 space-y-2">
                    <div className="text-xs font-medium text-[var(--closed-text)]">
                      Confirm GitHub close
                    </div>
                    <Select
                      value={closeReason}
                      onValueChange={(v) =>
                        v && setCloseReason(v as "completed" | "not planned")
                      }
                    >
                      <SelectTrigger size="sm" className="w-full text-xs">
                        <SelectValue>
                          {closeReason === "completed"
                            ? "Completed"
                            : "Not planned"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="completed" className="text-xs">
                          Completed
                        </SelectItem>
                        <SelectItem value="not planned" className="text-xs">
                          Not planned
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <Textarea
                      value={closeComment}
                      onChange={(e) => setCloseComment(e.target.value)}
                      rows={2}
                      placeholder="Optional closing comment..."
                      className="text-xs bg-background"
                    />
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setClosePromptOpen(false)}
                        className="flex-1"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        onClick={() => handleChangeGhState("close")}
                        disabled={changingState}
                        className="flex-1 bg-purple-600 hover:bg-purple-500 text-white"
                      >
                        {changingState ? "Closing..." : "Close now"}
                      </Button>
                    </div>
                  </div>
                )
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleChangeGhState("reopen")}
                  disabled={changingState}
                  className="w-full border-[var(--open-border)] bg-[var(--open-bg)] text-[var(--open-text)] hover:bg-[var(--open-bg)] hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {changingState ? "Reopening..." : "Reopen on GitHub"}
                </Button>
              )}
            </div>

            <Separator />

            {/* Labels */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  GitHub Labels
                </span>
                <Popover
                  open={labelPickerOpen}
                  onOpenChange={handleLabelPopoverChange}
                >
                  <PopoverTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="h-5 px-1.5 text-[11px] text-[var(--accent-soft-text)]"
                      />
                    }
                  >
                    <Plus className="h-3 w-3" /> Edit
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    className="w-60 p-2 max-h-60 overflow-y-auto"
                  >
                    {loadingLabels ? (
                      <div className="text-xs text-muted-foreground py-2 flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" /> Loading repo
                        labels...
                      </div>
                    ) : repoLabels.length === 0 ? (
                      <div className="text-xs text-muted-foreground py-1">
                        No labels found.
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {repoLabels.map((lbl) => {
                          const active = issue.labels.some(
                            (l) => l.name === lbl.name
                          );
                          return (
                            <button
                              key={lbl.name}
                              type="button"
                              disabled={updatingLabel === lbl.name}
                              onClick={() => toggleGithubLabel(lbl.name)}
                              className={cn(
                                "w-full flex items-center justify-between px-2 py-1.5 rounded text-xs text-left hover:bg-accent cursor-pointer",
                                active && "bg-[var(--accent-soft-bg)]"
                              )}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <Tag
                                  className="h-3 w-3 shrink-0"
                                  style={{ color: `#${lbl.color}` }}
                                />
                                <span className="truncate">{lbl.name}</span>
                              </span>
                              {updatingLabel === lbl.name ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : active ? (
                                <span className="text-[10px] font-medium text-[var(--accent-soft-text)]">
                                  On
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>
              {issue.labels.length === 0 ? (
                <div className="text-xs text-muted-foreground">No labels</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {issue.labels.map((lbl) => (
                    <Badge
                      key={lbl.name}
                      variant="outline"
                      style={labelBadgeStyle(lbl.color)}
                      className="text-[11px] font-medium"
                    >
                      {lbl.name}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <Separator />

            {/* Linked Pull Requests */}
            {issue.linkedPrs?.length > 0 && (
              <>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Linked Pull Requests
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {issue.linkedPrs.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {issue.linkedPrs.map((pr) => (
                      <a
                        key={`${pr.repo}#${pr.number}`}
                        href={pr.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-md border border-border bg-card/70 px-2.5 py-2 hover:border-input hover:bg-[var(--accent-soft-hover)] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-foreground">
                            <PrStateIcon pr={pr} className="h-3.5 w-3.5 shrink-0" />
                            <span>#{pr.number}</span>
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center px-1.5 py-0.5 rounded border text-[9.5px] font-semibold uppercase tracking-wide",
                              prBadgeTone(pr)
                            )}
                          >
                            {prStateLabel(pr)}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-foreground/90 leading-snug line-clamp-2">
                          {pr.title}
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
                <Separator />
              </>
            )}

            {/* Metadata */}
            <div className="space-y-2 text-xs">
              {issueGroups.length > 0 && (
                <div className="flex justify-between gap-2 items-center">
                  <span className="text-muted-foreground">{groupLabel}</span>
                  <span className="flex flex-wrap justify-end gap-1">
                    {issueGroups.map((grp) => (
                      <Badge
                        key={grp.key}
                        variant="outline"
                        style={groupBadgeStyle(grp.color)}
                        className="h-5 px-1.5 text-[10.5px] font-semibold"
                      >
                        {grp.name}
                      </Badge>
                    ))}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 items-center">
                <span className="text-muted-foreground">GitHub Link</span>
                <a
                  href={issue.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--accent-soft-text)] hover:underline truncate"
                >
                  #{issue.number}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Author</span>
                <span className="font-mono text-foreground">
                  @{issue.author}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Assignees</span>
                <span className="font-mono text-right text-foreground">
                  {issue.assignees.length > 0
                    ? issue.assignees.map((a) => `@${a}`).join(", ")
                    : "Unassigned"}
                </span>
              </div>
              {commentSummary.participants.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-muted-foreground">Comments left by</div>
                  <div className="flex flex-wrap gap-1">
                    {commentSummary.participants.map((p) => (
                      <Badge
                        key={p.author}
                        variant="outline"
                        className={cn(
                          "h-5 px-1.5 font-mono text-[10.5px] gap-1",
                          p.isLatest
                            ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)]"
                            : "text-foreground"
                        )}
                      >
                        <span>@{p.author}</span>
                        <span className="opacity-70">({p.count})</span>
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {issue.milestone && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Milestone</span>
                  <span className="text-foreground truncate">
                    {issue.milestone}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Created</span>
                <span className="text-muted-foreground">
                  {formatShortDate(issue.createdAt)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Updated</span>
                <span className="text-muted-foreground">
                  {formatRelativeTime(issue.updatedAt)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Local sync</span>
                <span className="text-muted-foreground">
                  {formatRelativeTime(issue.syncedAt)}
                </span>
              </div>
            </div>
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}
