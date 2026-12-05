"use client";

import { memo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { MessageSquare, Pin, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  detectIssueGroups,
  groupBadgeStyle,
  hasRepoGroups,
  isHiddenGroupLabel,
} from "@/lib/repo-groups";
import {
  LOCAL_STATUS_META,
  LOCAL_STATUS_ORDER,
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

interface IssueBoardViewProps {
  issues: TrackedIssue[];
  selectedIssueId: string | null;
  onSelectIssue: (issue: TrackedIssue) => void;
  onMoveStatus: (issueId: string, nextStatus: LocalStatus) => void;
}

function BoardCard({
  issue,
  selected,
  onClick,
  isOverlay = false,
}: {
  issue: TrackedIssue;
  selected?: boolean;
  onClick?: () => void;
  isOverlay?: boolean;
}) {
  const shortRepo = issue.repo.split("/")[1] || issue.repo;
  const groups = detectIssueGroups(issue);
  const primaryGroup = groups[0] ?? null;
  const visibleLabels = hasRepoGroups(issue.repo)
    ? issue.labels.filter((l) => !isHiddenGroupLabel(issue.repo, l.name))
    : issue.labels;

  return (
    <div
      onClick={onClick}
      style={
        primaryGroup
          ? { borderLeftWidth: "3px", borderLeftColor: primaryGroup.color }
          : undefined
      }
      className={cn(
        "rounded-lg border p-3 transition select-none",
        "bg-card/76 border-border",
        isOverlay
          ? "shadow-xl bg-card border-primary ring-2 ring-[var(--accent-soft-bg)] cursor-grabbing"
          : "hover:border-input hover:bg-card/90 cursor-pointer",
        selected && !isOverlay && "border-primary bg-[var(--accent-soft-bg)]"
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-mono text-[11px] text-muted-foreground truncate">
          {shortRepo}#{issue.number}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {issue.localPinned && (
            <Pin className="h-3 w-3 text-[var(--pin-text)]" />
          )}
          {issue.localNotes.trim() && (
            <StickyNote className="h-3 w-3 text-[var(--accent-soft-text)]" />
          )}
          <PriorityIcon priority={issue.localPriority} />
        </div>
      </div>

      {groups.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-1.5">
          {groups.map((grp) => (
            <Badge
              key={grp.key}
              variant="outline"
              style={groupBadgeStyle(grp.color)}
              className="h-4 px-1.5 gap-1 text-[10px] font-semibold"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: grp.color }}
              />
              {grp.name}
            </Badge>
          ))}
        </div>
      )}

      <div className="text-[13px] font-medium leading-snug text-foreground line-clamp-2 mb-2.5">
        {issue.title}
      </div>

      {visibleLabels.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2.5">
          {visibleLabels.slice(0, 3).map((lbl) => (
            <Badge
              key={lbl.name}
              variant="outline"
              style={labelBadgeStyle(lbl.color)}
              className="h-4 px-1.5 text-[10px] font-medium truncate max-w-[110px]"
            >
              {lbl.name}
            </Badge>
          ))}
        </div>
      )}

      {issue.linkedPrs?.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {issue.linkedPrs.slice(0, 2).map((pr) => (
            <a
              key={`${pr.repo}#${pr.number}`}
              href={pr.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title={`PR #${pr.number} (${prStateLabel(pr)}): ${pr.title}`}
              className={cn(
                "inline-flex items-center gap-1 h-4 px-1.5 rounded-full border text-[10px] font-mono font-semibold hover:brightness-110 transition",
                prBadgeTone(pr)
              )}
            >
              <PrStateIcon pr={pr} className="h-2.5 w-2.5 shrink-0" />
              <span>#{pr.number}</span>
            </a>
          ))}
          {issue.linkedPrs.length > 2 && (
            <span className="text-[10px] font-mono text-muted-foreground self-center">
              +{issue.linkedPrs.length - 2}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1.5 border-t border-border">
        <span
          className={cn(
            "text-[10px] font-semibold uppercase",
            issue.ghState === "OPEN"
              ? "text-[var(--open-text)]"
              : "text-[var(--closed-text)]"
          )}
        >
          {issue.ghState === "OPEN" ? "GH Open" : "GH Closed"}
        </span>
        <div className="flex items-center gap-2 min-w-0">
          {(issue.comments.length > 0 || issue.commentsCount > 0) && (
            <span
              title={
                issue.comments.length > 0
                  ? `Latest comment by @${issue.comments[issue.comments.length - 1].author}`
                  : undefined
              }
              className="flex items-center gap-1 truncate max-w-[120px]"
            >
              <MessageSquare className="h-3 w-3 shrink-0" />
              <span>{issue.comments.length || issue.commentsCount}</span>
              {issue.comments.length > 0 && (
                <span className="font-mono text-[10px] truncate">
                  @{issue.comments[issue.comments.length - 1].author}
                </span>
              )}
            </span>
          )}
          <span className="shrink-0">{formatRelativeTime(issue.updatedAt)}</span>
        </div>
      </div>
    </div>
  );
}

function DraggableBoardCard({
  issue,
  selected,
  onSelect,
}: {
  issue: TrackedIssue;
  selected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: issue.id,
      data: { issue },
    });

  const style = transform
    ? {
        transform: CSS.Translate.toString(transform),
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={cn(isDragging && "opacity-30")}
    >
      <BoardCard issue={issue} selected={selected} onClick={onSelect} />
    </div>
  );
}

function DroppableColumn({
  status,
  items,
  selectedIssueId,
  onSelectIssue,
}: {
  status: LocalStatus;
  items: TrackedIssue[];
  selectedIssueId: string | null;
  onSelectIssue: (issue: TrackedIssue) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: status });
  const meta = LOCAL_STATUS_META[status];

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "w-72 shrink-0 flex flex-col rounded-xl border transition-colors h-full max-h-full",
        isOver
          ? "bg-[var(--accent-soft-bg)] border-primary"
          : "bg-sidebar/42 border-border/80"
      )}
    >
      <div className="px-3 py-2.5 flex items-center justify-between border-b border-border">
        <div className="flex items-center gap-2">
          <StatusIcon status={status} />
          <span className="text-xs font-semibold text-foreground">
            {meta.label}
          </span>
        </div>
        <Badge variant="secondary" className="font-mono text-[11px] h-5 px-1.5">
          {items.length}
        </Badge>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-2 min-h-[120px]">
        {items.length === 0 ? (
          <div className="h-20 rounded-lg border border-dashed border-border flex items-center justify-center text-[11px] text-muted-foreground">
            Drop issue here
          </div>
        ) : (
          items.map((issue) => (
            <DraggableBoardCard
              key={issue.id}
              issue={issue}
              selected={issue.id === selectedIssueId}
              onSelect={() => onSelectIssue(issue)}
            />
          ))
        )}
      </div>
    </div>
  );
}

export const IssueBoardView = memo(function IssueBoardView({
  issues,
  selectedIssueId,
  onSelectIssue,
  onMoveStatus,
}: IssueBoardViewProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const activeIssue = activeId
    ? issues.find((i) => i.id === activeId) ?? null
    : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const issueId = String(active.id);
    const targetStatus = String(over.id) as LocalStatus;
    if (!LOCAL_STATUS_ORDER.includes(targetStatus)) return;

    const issue = issues.find((i) => i.id === issueId);
    if (issue && issue.localStatus !== targetStatus) {
      onMoveStatus(issueId, targetStatus);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex-1 overflow-x-auto overflow-y-hidden p-4">
          <div className="flex gap-3 h-full min-w-max">
            {LOCAL_STATUS_ORDER.map((status) => (
              <DroppableColumn
                key={status}
                status={status}
                items={issues.filter((i) => i.localStatus === status)}
                selectedIssueId={selectedIssueId}
                onSelectIssue={onSelectIssue}
              />
            ))}
          </div>
        </div>

        <DragOverlay>
          {activeIssue ? <BoardCard issue={activeIssue} isOverlay /> : null}
        </DragOverlay>
      </DndContext>

      <div className="px-4 py-1.5 border-t border-border text-[11px] text-muted-foreground bg-sidebar/52">
        Dragging a card updates your local workflow only. Open an issue to close or reopen it on GitHub.
      </div>
    </div>
  );
});
