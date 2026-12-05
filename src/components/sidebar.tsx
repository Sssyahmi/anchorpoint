"use client";

import { memo, useEffect, useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Activity,
  Anchor,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Inbox,
  Layers,
  MessageSquare,
  MessageSquareDot,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  detectIssueGroups,
  hasRepoGroups,
  type RepoGroupDefinition,
  type RepoGroupsMap,
} from "@/lib/repo-groups";
import type { BackgroundSettings } from "@/lib/backgrounds";
import type { WalkerSettings } from "@/lib/walkers";
import type { TrackedIssue, TrackedRepo, TrackerMeta } from "@/lib/types";
import { cn, formatRelativeTime } from "@/lib/utils";
import { BackgroundPicker } from "./background-picker";

export type PrimaryViewKey =
  | "my_issues"
  | "activity"
  | "all_open"
  | "pinned"
  | "all"
  | "closed";

export type NavView =
  | { type: PrimaryViewKey }
  | { type: "repo"; repo: string }
  | { type: "repo_group"; repo: string; groupKey: string }
  | { type: "latest_others" }
  | { type: "commenter"; author: string };

const DEFAULT_VIEW_ORDER: PrimaryViewKey[] = [
  "my_issues",
  "activity",
  "all_open",
  "pinned",
  "all",
  "closed",
];

const VIEW_ORDER_STORAGE_KEY = "anchorpoint-view-order-v1";
const REPO_ORDER_STORAGE_KEY = "anchorpoint-repo-order-v1";
const GROUP_ORDER_STORAGE_KEY = "anchorpoint-group-order-v1";

function readStoredOrder(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function mergeOrder<T extends string>(stored: string[], current: T[]): T[] {
  const currentSet = new Set<string>(current);
  const kept = stored.filter((k): k is T => currentSet.has(k));
  const missing = current.filter((k) => !kept.includes(k));
  return [...kept, ...missing];
}

interface SidebarProps {
  meta: TrackerMeta | null;
  repos: TrackedRepo[];
  issues: TrackedIssue[];
  repoGroups: RepoGroupsMap;
  activeView: NavView;
  syncing: boolean;
  theme: "dark" | "light";
  background: BackgroundSettings;
  walker: WalkerSettings;
  onSelectView: (view: NavView) => void;
  onSyncAll: () => void;
  onSyncRepo: (repo: string) => void;
  onOpenAddRepo: () => void;
  onRemoveRepo: (repo: string) => void;
  onOpenCommand: () => void;
  onOpenNewIssue: () => void;
  onToggleTheme: () => void;
  onChangeBackground: (next: BackgroundSettings) => void;
  onChangeWalker: (next: WalkerSettings) => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

function SortableViewRow({
  id,
  label,
  icon,
  count,
  active,
  onSelect,
}: {
  id: PrimaryViewKey;
  label: string;
  icon: React.ReactNode;
  count: number;
  active: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: isDragging ? undefined : transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative flex items-center rounded-md h-8 transition-colors",
        isDragging &&
          "z-20 opacity-90 bg-[var(--accent-soft-bg)] backdrop-blur-sm shadow-md ring-1 ring-[var(--accent-soft-border)]",
        !isDragging &&
          (active
            ? "bg-[var(--accent-soft-bg)] text-foreground"
            : "text-[var(--text-secondary)] hover:bg-[var(--accent-soft-hover)] hover:text-foreground")
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="w-5 h-full flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-70 hover:!opacity-100 cursor-grab active:cursor-grabbing shrink-0 outline-none"
      >
        <GripVertical className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        className="flex-1 h-full flex items-center justify-between pr-2.5 text-[13px] font-medium cursor-pointer outline-none focus:outline-none min-w-0"
      >
        <span className="flex items-center gap-2 truncate">
          <span
            className={
              active ? "text-[var(--accent-soft-text)]" : "text-muted-foreground"
            }
          >
            {icon}
          </span>
          <span className="truncate">{label}</span>
        </span>
        <span className="text-[11px] font-mono font-normal text-muted-foreground min-w-[1.25rem] text-right shrink-0 ml-2">
          {count}
        </span>
      </button>
    </div>
  );
}

function SortableGroupRow({
  group,
  openCount,
  totalCount,
  active,
  onSelect,
}: {
  group: RepoGroupDefinition;
  openCount: number;
  totalCount: number;
  active: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: group.key });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: isDragging ? undefined : transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative flex items-center rounded-md h-7 transition-colors",
        isDragging &&
          "z-20 opacity-90 bg-[var(--accent-soft-bg)] backdrop-blur-sm shadow-md ring-1 ring-[var(--accent-soft-border)]",
        !isDragging &&
          (active
            ? "bg-[var(--accent-soft-bg)] text-foreground"
            : "text-[var(--text-secondary)] hover:bg-[var(--accent-soft-hover)] hover:text-foreground")
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="w-4 h-full flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-70 hover:!opacity-100 cursor-grab active:cursor-grabbing shrink-0 outline-none"
      >
        <GripVertical className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        title={`${group.name}: ${openCount} open, ${totalCount} total`}
        className="flex-1 h-full flex items-center justify-between pr-2.5 text-xs font-medium cursor-pointer outline-none min-w-0"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 rounded-full shrink-0"
            style={{ backgroundColor: group.color }}
          />
          <span className="truncate">{group.name}</span>
        </span>
        <span className="text-[11px] font-mono font-normal text-muted-foreground min-w-[1.25rem] text-right shrink-0">
          {openCount}
        </span>
      </button>
    </div>
  );
}

function SortableRepoBlock({
  repo,
  active,
  syncing,
  hasSubGroups,
  groupTreeOpen,
  onToggleGroupTree,
  onSelectRepo,
  onSyncRepo,
  onRemoveRepo,
  children,
}: {
  repo: TrackedRepo;
  active: boolean;
  syncing: boolean;
  hasSubGroups: boolean;
  groupTreeOpen: boolean;
  onToggleGroupTree: () => void;
  onSelectRepo: () => void;
  onSyncRepo: () => void;
  onRemoveRepo: () => void;
  children?: React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: repo.fullName });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: isDragging ? undefined : transition,
  };

  const shortName = repo.fullName.split("/")[1] || repo.fullName;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "space-y-0.5",
        isDragging &&
          "z-20 opacity-90 bg-[var(--accent-soft-bg)] backdrop-blur-sm rounded-md shadow-md ring-1 ring-[var(--accent-soft-border)]"
      )}
    >
      <div
        className={cn(
          "group h-8 flex items-center justify-between rounded-md pr-2.5 text-[13px] font-medium transition-colors",
          active
            ? "bg-[var(--accent-soft-bg)] text-foreground"
            : "text-[var(--text-secondary)] hover:bg-[var(--accent-soft-hover)] hover:text-foreground"
        )}
      >
        <div className="flex items-center min-w-0 flex-1 h-full">
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="w-4 h-full flex items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-70 hover:!opacity-100 cursor-grab active:cursor-grabbing shrink-0 outline-none"
          >
            <GripVertical className="h-3 w-3" />
          </button>
          <div className="w-4 h-4 flex items-center justify-center shrink-0">
            {hasSubGroups && (
              <button
                type="button"
                onClick={onToggleGroupTree}
                title={groupTreeOpen ? "Collapse groups" : "Expand groups"}
                className="p-0.5 rounded hover:bg-[var(--accent-soft-bg)] text-muted-foreground cursor-pointer outline-none"
              >
                {groupTreeOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onSelectRepo}
            title={`${repo.fullName} (${repo.syncScope === "assigned" ? "Assigned to me" : "All repo issues"})`}
            className="flex items-center gap-2 min-w-0 flex-1 h-full pl-1 text-left cursor-pointer outline-none"
          >
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: repo.color }}
            />
            <span className="truncate">{shortName}</span>
          </button>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onSyncRepo}
            disabled={syncing}
            title={`Sync ${repo.fullName}`}
            className="invisible group-hover:visible p-0.5 rounded hover:bg-[var(--accent-soft-bg)] text-muted-foreground hover:text-foreground cursor-pointer outline-none"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onRemoveRepo}
            title={`Remove ${repo.fullName}`}
            className="invisible group-hover:visible p-0.5 rounded hover:bg-[var(--accent-soft-bg)] text-muted-foreground hover:text-[var(--warn-text)] cursor-pointer outline-none"
          >
            <Trash2 className="h-3 w-3" />
          </button>
          <span className="text-[11px] font-mono font-normal text-muted-foreground min-w-[1.25rem] text-right">
            {repo.openCount ?? 0}
          </span>
        </div>
      </div>
      {children}
    </div>
  );
}

export const Sidebar = memo(function Sidebar({
  meta,
  repos,
  issues,
  repoGroups,
  activeView,
  syncing,
  theme,
  background,
  walker,
  onSelectView,
  onSyncAll,
  onSyncRepo,
  onOpenAddRepo,
  onRemoveRepo,
  onOpenCommand,
  onOpenNewIssue,
  onToggleTheme,
  onChangeBackground,
  onChangeWalker,
  onNotify,
}: SidebarProps) {
  const [closedRepoTrees, setClosedRepoTrees] = useState<
    Record<string, boolean>
  >({});
  const [commentersOpen, setCommentersOpen] = useState(false);

  const [viewOrder, setViewOrder] = useState<PrimaryViewKey[]>(() =>
    mergeOrder(readStoredOrder(VIEW_ORDER_STORAGE_KEY), DEFAULT_VIEW_ORDER)
  );
  const [savedRepoOrder, setSavedRepoOrder] = useState<string[]>(() =>
    readStoredOrder(REPO_ORDER_STORAGE_KEY)
  );
  const [savedGroupOrder, setSavedGroupOrder] = useState<string[]>(() =>
    readStoredOrder(GROUP_ORDER_STORAGE_KEY)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        VIEW_ORDER_STORAGE_KEY,
        JSON.stringify(viewOrder)
      );
    } catch {
      // ignore storage errors
    }
  }, [viewOrder]);

  useEffect(() => {
    if (savedRepoOrder.length === 0) return;
    try {
      window.localStorage.setItem(
        REPO_ORDER_STORAGE_KEY,
        JSON.stringify(savedRepoOrder)
      );
    } catch {
      // ignore storage errors
    }
  }, [savedRepoOrder]);

  useEffect(() => {
    if (savedGroupOrder.length === 0) return;
    try {
      window.localStorage.setItem(
        GROUP_ORDER_STORAGE_KEY,
        JSON.stringify(savedGroupOrder)
      );
    } catch {
      // ignore storage errors
    }
  }, [savedGroupOrder]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    })
  );

  const handleViewDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setViewOrder((prev) => {
      const oldIndex = prev.indexOf(active.id as PrimaryViewKey);
      const newIndex = prev.indexOf(over.id as PrimaryViewKey);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  const login = meta?.ghLogin?.toLowerCase();

  const myOpenCount = issues.filter(
    (i) =>
      i.ghState === "OPEN" &&
      (login ? i.assignees.some((a) => a.toLowerCase() === login) : true)
  ).length;
  const allOpenCount = issues.filter((i) => i.ghState === "OPEN").length;
  const pinnedCount = issues.filter((i) => i.localPinned).length;
  const closedCount = issues.filter((i) => i.ghState === "CLOSED").length;
  const totalCommentsCount = issues.reduce(
    (sum, i) => sum + i.comments.length,
    0
  );

  const viewDefs: Record<
    PrimaryViewKey,
    { label: string; icon: React.ReactNode; count: number }
  > = useMemo(
    () => ({
      my_issues: {
        label: "My Issues",
        icon: <User className="h-4 w-4" />,
        count: myOpenCount,
      },
      activity: {
        label: "Activity",
        icon: <Activity className="h-4 w-4" />,
        count: totalCommentsCount,
      },
      all_open: {
        label: "All Open",
        icon: <Inbox className="h-4 w-4" />,
        count: allOpenCount,
      },
      pinned: {
        label: "Pinned",
        icon: <Pin className="h-4 w-4" />,
        count: pinnedCount,
      },
      all: {
        label: "All Synced",
        icon: <Layers className="h-4 w-4" />,
        count: issues.length,
      },
      closed: {
        label: "Closed",
        icon: <CheckCircle2 className="h-4 w-4" />,
        count: closedCount,
      },
    }),
    [
      myOpenCount,
      totalCommentsCount,
      allOpenCount,
      pinnedCount,
      issues.length,
      closedCount,
    ]
  );

  const orderedRepos = useMemo(() => {
    const names = repos.map((r) => r.fullName);
    const merged = mergeOrder(savedRepoOrder, names);
    const byName = new Map(repos.map((r) => [r.fullName, r]));
    return merged.map((n) => byName.get(n)!).filter(Boolean);
  }, [repos, savedRepoOrder]);

  const handleRepoDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const names = orderedRepos.map((r) => r.fullName);
    const oldIndex = names.indexOf(String(active.id));
    const newIndex = names.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    setSavedRepoOrder(arrayMove(names, oldIndex, newIndex));
  };

  const groupsByRepo = useMemo(() => {
    const byRepo = new Map<
      string,
      Array<{ group: RepoGroupDefinition; openCount: number; totalCount: number }>
    >();
    const repoIssueMaps = new Map<
      string,
      Map<
        string,
        { group: RepoGroupDefinition; openCount: number; totalCount: number }
      >
    >();

    for (const issue of issues) {
      if (!hasRepoGroups(issue.repo)) continue;
      let map = repoIssueMaps.get(issue.repo);
      if (!map) {
        map = new Map();
        repoIssueMaps.set(issue.repo, map);
      }
      for (const group of detectIssueGroups(issue)) {
        const entry = map.get(group.key) ?? {
          group,
          openCount: 0,
          totalCount: 0,
        };
        entry.totalCount += 1;
        if (issue.ghState === "OPEN") entry.openCount += 1;
        map.set(group.key, entry);
      }
    }

    for (const [repoName, map] of repoIssueMaps.entries()) {
      const defaultSorted = Array.from(map.values()).sort((a, b) => {
        if (b.openCount !== a.openCount) return b.openCount - a.openCount;
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        return a.group.name.localeCompare(b.group.name);
      });
      const keys = defaultSorted.map((x) => x.group.key);
      const merged = mergeOrder(savedGroupOrder, keys);
      const byKey = new Map(defaultSorted.map((x) => [x.group.key, x]));
      byRepo.set(
        repoName,
        merged.map((k) => byKey.get(k)!).filter(Boolean)
      );
    }

    return byRepo;
  }, [issues, savedGroupOrder, repoGroups]);

  const handleGroupDragEnd = (repoName: string, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const repoList = groupsByRepo.get(repoName) ?? [];
    const keys = repoList.map((x) => x.group.key);
    const oldIndex = keys.indexOf(String(active.id));
    const newIndex = keys.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    setSavedGroupOrder(arrayMove(keys, oldIndex, newIndex));
  };

  const { commenters, latestByOthersCount } = (() => {
    const map = new Map<
      string,
      {
        author: string;
        openIssues: number;
        totalIssues: number;
        totalComments: number;
        latestOpenCount: number;
      }
    >();
    let othersLatest = 0;

    for (const issue of issues) {
      if (issue.comments.length === 0) continue;
      const seen = new Set<string>();
      for (const c of issue.comments) {
        const author = c.author || "unknown";
        const entry = map.get(author) ?? {
          author,
          openIssues: 0,
          totalIssues: 0,
          totalComments: 0,
          latestOpenCount: 0,
        };
        entry.totalComments += 1;
        if (!seen.has(author)) {
          seen.add(author);
          entry.totalIssues += 1;
          if (issue.ghState === "OPEN") entry.openIssues += 1;
        }
        map.set(author, entry);
      }

      const lastAuthor = issue.comments[issue.comments.length - 1]?.author;
      if (lastAuthor && issue.ghState === "OPEN") {
        const entry = map.get(lastAuthor);
        if (entry) entry.latestOpenCount += 1;
        if (!login || lastAuthor.toLowerCase() !== login) {
          othersLatest += 1;
        }
      }
    }

    const list = Array.from(map.values()).sort((a, b) => {
      const aIsMe = login && a.author.toLowerCase() === login ? 1 : 0;
      const bIsMe = login && b.author.toLowerCase() === login ? 1 : 0;
      if (aIsMe !== bIsMe) return aIsMe - bIsMe;
      if (b.openIssues !== a.openIssues) return b.openIssues - a.openIssues;
      if (b.totalIssues !== a.totalIssues) return b.totalIssues - a.totalIssues;
      return b.totalComments - a.totalComments;
    });

    return { commenters: list, latestByOthersCount: othersLatest };
  })();

  const rowBase =
    "w-full flex items-center justify-between rounded-md cursor-pointer outline-none focus:outline-none focus-visible:outline-none";

  return (
    <aside
      className={cn(
        "relative z-10 w-64 shrink-0 h-full border-r border-sidebar-border flex flex-col select-none [contain:layout_paint]",
        background.url ? "bg-sidebar/66" : "bg-sidebar"
      )}
    >
      {/* Header */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-7 w-7 rounded-md bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] flex items-center justify-center shrink-0">
            <Anchor className="h-4 w-4 text-[var(--accent-soft-text)]" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight truncate">
              AnchorPoint
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span
                className={cn(
                  "inline-block h-1.5 w-1.5 rounded-full",
                  meta?.ghConnected ? "bg-emerald-500" : "bg-rose-500"
                )}
              />
              <span className="truncate">
                {meta?.ghLogin ? `@${meta.ghLogin}` : "gh disconnected"}
              </span>
            </div>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={onOpenNewIssue}
          title="New issue on GitHub (C)"
          className="focus-visible:ring-0"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Quick command search trigger */}
      <div className="px-3 pb-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenCommand}
          className="w-full justify-between text-xs text-muted-foreground font-normal bg-card focus-visible:ring-0"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" />
            Search or jump...
          </span>
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sidebar border border-border">
            Ctrl K
          </kbd>
        </Button>
      </div>

      {/* Scrollable Nav */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 space-y-5 pb-3">
        {/* Draggable Views */}
        <div>
          <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Views
          </div>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleViewDragEnd}
          >
            <SortableContext
              items={viewOrder}
              strategy={verticalListSortingStrategy}
            >
              <nav className="space-y-0.5">
                {viewOrder.map((key) => {
                  const item = viewDefs[key];
                  return (
                    <SortableViewRow
                      key={key}
                      id={key}
                      label={item.label}
                      icon={item.icon}
                      count={item.count}
                      active={activeView.type === key}
                      onSelect={() => onSelectView({ type: key })}
                    />
                  );
                })}
              </nav>
            </SortableContext>
          </DndContext>
        </div>

        {/* Draggable Tracked Repos (+ optional sub-groups per monorepo) */}
        <div>
          <div className="px-2 pb-1 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Tracked Repos
            </span>
            <button
              type="button"
              onClick={onOpenAddRepo}
              title="Track a GitHub repository"
              className="h-5 px-1.5 rounded text-[11px] font-medium text-[var(--accent-soft-text)] hover:bg-[var(--accent-soft-hover)] transition-colors flex items-center gap-0.5 cursor-pointer outline-none"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>

          {orderedRepos.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-muted-foreground leading-relaxed">
              No repositories tracked. Click{" "}
              <button
                type="button"
                onClick={onOpenAddRepo}
                className="text-[var(--accent-soft-text)] hover:underline cursor-pointer"
              >
                + Add
              </button>{" "}
              to track a repo.
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleRepoDragEnd}
            >
              <SortableContext
                items={orderedRepos.map((r) => r.fullName)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-0.5">
                  {orderedRepos.map((r) => {
                    const active =
                      activeView.type === "repo" &&
                      activeView.repo === r.fullName;
                    const repoSubGroups = groupsByRepo.get(r.fullName) ?? [];
                    const hasSubGroups = repoSubGroups.length > 0;
                    const groupTreeOpen = !closedRepoTrees[r.fullName];
                    return (
                      <SortableRepoBlock
                        key={r.fullName}
                        repo={r}
                        active={active}
                        syncing={syncing}
                        hasSubGroups={hasSubGroups}
                        groupTreeOpen={groupTreeOpen}
                        onToggleGroupTree={() =>
                          setClosedRepoTrees((prev) => ({
                            ...prev,
                            [r.fullName]: !prev[r.fullName],
                          }))
                        }
                        onSelectRepo={() =>
                          onSelectView({ type: "repo", repo: r.fullName })
                        }
                        onSyncRepo={() => onSyncRepo(r.fullName)}
                        onRemoveRepo={() => onRemoveRepo(r.fullName)}
                      >
                        {hasSubGroups && groupTreeOpen && (
                          <div className="ml-5 pl-2 border-l border-border space-y-0.5 py-0.5">
                            <DndContext
                              sensors={sensors}
                              collisionDetection={closestCenter}
                              onDragEnd={(event) =>
                                handleGroupDragEnd(r.fullName, event)
                              }
                            >
                              <SortableContext
                                items={repoSubGroups.map((x) => x.group.key)}
                                strategy={verticalListSortingStrategy}
                              >
                                {repoSubGroups.map(
                                  ({ group, openCount, totalCount }) => (
                                    <SortableGroupRow
                                      key={group.key}
                                      group={group}
                                      openCount={openCount}
                                      totalCount={totalCount}
                                      active={
                                        activeView.type === "repo_group" &&
                                        activeView.repo === r.fullName &&
                                        activeView.groupKey === group.key
                                      }
                                      onSelect={() =>
                                        onSelectView({
                                          type: "repo_group",
                                          repo: r.fullName,
                                          groupKey: group.key,
                                        })
                                      }
                                    />
                                  )
                                )}
                              </SortableContext>
                            </DndContext>
                          </div>
                        )}
                      </SortableRepoBlock>
                    );
                  })}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Commented By section */}
        {commenters.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setCommentersOpen((v) => !v)}
              className="w-full pl-2 pr-2.5 pb-1 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground cursor-pointer outline-none"
            >
              <span className="flex items-center gap-1">
                {commentersOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                Commented By
              </span>
              <span className="font-mono text-[11px] min-w-[1.25rem] text-right">
                {commenters.length}
              </span>
            </button>

            {commentersOpen && (
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => onSelectView({ type: "latest_others" })}
                  title="Open issues where the latest comment was left by someone else"
                  className={cn(
                    rowBase,
                    "h-7 px-2.5 text-xs font-medium transition-colors",
                    activeView.type === "latest_others"
                      ? "bg-[var(--accent-soft-bg)] text-foreground"
                      : "text-[var(--text-secondary)] hover:bg-[var(--accent-soft-hover)] hover:text-foreground"
                  )}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <MessageSquareDot className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">Latest by others</span>
                  </span>
                  <span className="text-[11px] font-mono font-normal text-muted-foreground min-w-[1.25rem] text-right">
                    {latestByOthersCount}
                  </span>
                </button>

                {commenters.map((c) => {
                  const active =
                    activeView.type === "commenter" &&
                    activeView.author === c.author;
                  const isMe = Boolean(
                    login && c.author.toLowerCase() === login
                  );
                  return (
                    <button
                      key={c.author}
                      type="button"
                      onClick={() =>
                        onSelectView({ type: "commenter", author: c.author })
                      }
                      title={`@${c.author}: ${c.openIssues} open, ${c.totalIssues} total issues (${c.totalComments} comments)`}
                      className={cn(
                        rowBase,
                        "h-7 px-2.5 text-xs font-medium transition-colors",
                        active
                          ? "bg-[var(--accent-soft-bg)] text-foreground"
                          : "text-[var(--text-secondary)] hover:bg-[var(--accent-soft-hover)] hover:text-foreground"
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <MessageSquare
                          className={cn(
                            "h-3 w-3 shrink-0",
                            c.latestOpenCount > 0 && !isMe
                              ? "text-[var(--accent-soft-text)]"
                              : "text-muted-foreground"
                          )}
                        />
                        <span className="truncate font-mono text-[11.5px]">
                          @{c.author}
                        </span>
                        {isMe && (
                          <span className="text-[9.5px] font-normal text-muted-foreground">
                            (you)
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-mono font-normal text-muted-foreground min-w-[1.25rem] text-right shrink-0">
                        {c.openIssues}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <Separator />

      {/* Footer: Sync & Theme */}
      <div className="p-3 space-y-2">
        <Button
          type="button"
          size="sm"
          onClick={onSyncAll}
          disabled={syncing}
          className="w-full focus-visible:ring-0"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
          {syncing ? "Syncing with gh..." : "Sync GitHub"}
        </Button>

        <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground px-0.5">
          <span className="truncate" title={meta?.lastSyncAt ?? ""}>
            {formatRelativeTime(meta?.lastSyncAt)}
          </span>
          <div className="flex items-center gap-0.5 shrink-0">
            <BackgroundPicker
              value={background}
              walker={walker}
              onChange={onChangeBackground}
              onChangeWalker={onChangeWalker}
              onNotify={onNotify}
            />
            <button
              type="button"
              onClick={onToggleTheme}
              title={
                theme === "dark"
                  ? "Switch to Light mode"
                  : "Switch to GitHub Dimmed dark mode"
              }
              className="flex items-center gap-1 h-6 px-1.5 rounded text-[11px] text-muted-foreground hover:text-foreground hover:bg-[var(--accent-soft-hover)] transition-colors cursor-pointer outline-none"
            >
              {theme === "dark" ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Dimmed</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
});
