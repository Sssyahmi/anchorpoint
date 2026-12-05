"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Filter,
  Kanban,
  List,
  Loader2,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_BACKGROUND,
  type BackgroundSettings,
} from "@/lib/backgrounds";
import {
  DEFAULT_WALKER,
  MAX_ACTIVE_WALKERS,
  type ActiveWalker,
  type WalkerSettings,
} from "@/lib/walkers";
import {
  detectIssueGroups,
  getRepoGroupByKey,
  groupBadgeStyle,
  setRepoGroupsConfig,
  type RepoGroupDefinition,
  type RepoGroupsMap,
} from "@/lib/repo-groups";
import {
  LOCAL_PRIORITY_META,
  LOCAL_PRIORITY_ORDER,
  type LocalPriority,
  type LocalStatus,
  type RepoSyncScope,
  type TrackedIssue,
  type TrackedRepo,
  type TrackerMeta,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { ActivityView } from "./activity-view";
import { AddRepoModal } from "./add-repo-modal";
import { BottomWalker } from "./bottom-walker";
import { CommandPalette } from "./command-palette";
import { IssueBoardView } from "./issue-board-view";
import { IssueDrawer } from "./issue-drawer";
import { IssueListView, type ListGroupBy } from "./issue-list-view";
import { NewIssueModal } from "./new-issue-modal";
import { Sidebar, type NavView } from "./sidebar";
import { PriorityIcon } from "./status-icons";

type DisplayMode = "list" | "board";
type SortBy = "updated" | "priority" | "newest" | "number";

const SORT_LABELS: Record<SortBy, string> = {
  updated: "Sort: Updated",
  priority: "Sort: Priority",
  newest: "Sort: Newest",
  number: "Sort: Issue #",
};

interface Toast {
  id: number;
  msg: string;
  tone: "ok" | "error";
}

const BG_STORAGE_KEY = "anchorpoint-bg-v2";
const WALKER_STORAGE_KEY = "anchorpoint-walker-v2";

function loadWalkerSettings(): WalkerSettings {
  if (typeof window === "undefined") return DEFAULT_WALKER;
  try {
    const raw = window.localStorage.getItem(WALKER_STORAGE_KEY);
    if (!raw) {
      // Preserve size/speed from v1 while starting with 3 default walking GIFs
      const legacy = window.localStorage.getItem("anchorpoint-walker-v1");
      if (legacy) {
        const p = JSON.parse(legacy) as { size?: number; speed?: number };
        return {
          items: DEFAULT_WALKER.items,
          size:
            typeof p.size === "number"
              ? Math.min(96, Math.max(32, p.size))
              : DEFAULT_WALKER.size,
          speed:
            typeof p.speed === "number"
              ? Math.min(120, Math.max(20, p.speed))
              : DEFAULT_WALKER.speed,
        };
      }
      return DEFAULT_WALKER;
    }
    const parsed = JSON.parse(raw) as Partial<WalkerSettings>;
    if (Array.isArray(parsed.items)) {
      const validItems = parsed.items
        .filter(
          (i): i is ActiveWalker =>
            Boolean(i) &&
            typeof i.id === "string" &&
            typeof i.walkUrl === "string"
        )
        .map((i) => ({
          id: i.id,
          label: typeof i.label === "string" ? i.label : i.id,
          walkUrl: i.walkUrl,
          idleUrl: typeof i.idleUrl === "string" ? i.idleUrl : null,
        }))
        .slice(0, MAX_ACTIVE_WALKERS);

      return {
        items: validItems,
        size:
          typeof parsed.size === "number"
            ? Math.min(96, Math.max(32, parsed.size))
            : DEFAULT_WALKER.size,
        speed:
          typeof parsed.speed === "number"
            ? Math.min(120, Math.max(20, parsed.speed))
            : DEFAULT_WALKER.speed,
      };
    }
    return DEFAULT_WALKER;
  } catch {
    return DEFAULT_WALKER;
  }
}

function loadBackgroundSettings(): BackgroundSettings {
  if (typeof window === "undefined") return DEFAULT_BACKGROUND;
  try {
    const raw = window.localStorage.getItem(BG_STORAGE_KEY);
    if (!raw) {
      // Preserve previously chosen scene from v1 while upgrading to clearer default visibility
      const legacy = window.localStorage.getItem("anchorpoint-bg-v1");
      if (legacy) {
        const p = JSON.parse(legacy) as Partial<BackgroundSettings>;
        if (typeof p.id === "string") {
          return {
            id: p.id,
            url: typeof p.url === "string" ? p.url : null,
            opacity: DEFAULT_BACKGROUND.opacity,
          };
        }
      }
      return DEFAULT_BACKGROUND;
    }
    const parsed = JSON.parse(raw) as Partial<BackgroundSettings>;
    if (typeof parsed.id === "string") {
      return {
        id: parsed.id,
        url: typeof parsed.url === "string" ? parsed.url : null,
        opacity:
          typeof parsed.opacity === "number"
            ? Math.min(1, Math.max(0.1, parsed.opacity))
            : DEFAULT_BACKGROUND.opacity,
      };
    }
    return DEFAULT_BACKGROUND;
  } catch {
    return DEFAULT_BACKGROUND;
  }
}

export function TrackerShell() {
  const [meta, setMeta] = useState<TrackerMeta | null>(null);
  const [ghError, setGhError] = useState<string | null>(null);
  const [repos, setRepos] = useState<TrackedRepo[]>([]);
  const [issues, setIssues] = useState<TrackedIssue[]>([]);
  const [repoGroups, setRepoGroups] = useState<RepoGroupsMap>({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [activeView, setActiveView] = useState<NavView>({ type: "my_issues" });
  const [displayMode, setDisplayMode] = useState<DisplayMode>("list");
  const [groupBy, setGroupBy] = useState<ListGroupBy>("status");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [background, setBackground] = useState<BackgroundSettings>(
    loadBackgroundSettings
  );
  const [walker, setWalker] = useState<WalkerSettings>(loadWalkerSettings);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--bg-layer-opacity",
      String(background.opacity)
    );
    const t = setTimeout(() => {
      try {
        window.localStorage.setItem(BG_STORAGE_KEY, JSON.stringify(background));
      } catch {
        // ignore
      }
    }, 150);
    return () => clearTimeout(t);
  }, [background]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--walker-size",
      `${walker.size}px`
    );
    const t = setTimeout(() => {
      try {
        window.localStorage.setItem(WALKER_STORAGE_KEY, JSON.stringify(walker));
      } catch {
        // ignore
      }
    }, 150);
    return () => clearTimeout(t);
  }, [walker]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterGroup, setFilterGroup] = useState<string>("all");
  const [filterCommenter, setFilterCommenter] = useState<string>("all");
  const [filterPriority, setFilterPriority] = useState<LocalPriority | "all">(
    "all"
  );
  const [filterLabel, setFilterLabel] = useState<string>("all");
  const [filterGhState, setFilterGhState] = useState<"all" | "OPEN" | "CLOSED">(
    "all"
  );
  const [sortBy, setSortBy] = useState<SortBy>("updated");

  // Modals & Drawer
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [newIssueOpen, setNewIssueOpen] = useState(false);
  const [addRepoOpen, setAddRepoOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const didAutoSync = useRef(false);
  const detailReqSeq = useRef(0);
  const lastFocusRefreshRef = useRef(0);

  const notify = useCallback((msg: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now();
    setToast({ id, msg, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4000);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("theme-light", next === "light");
        document.documentElement.classList.toggle("dark", next === "dark");
      }
      return next;
    });
  }, []);

  const syncNow = useCallback(
    async (repoOnly?: string) => {
      setSyncing(true);
      try {
        const res = await fetch("/api/sync", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(repoOnly ? { repoOnly } : {}),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Sync failed");
        setMeta(data.meta);
        setRepos(data.repos ?? []);
        setIssues(data.issues ?? []);
        setGhError(null);
        const s = data.summary;
        if (s?.errors?.length) {
          notify(`Synced ${s.totalUpserted} issues (${s.errors[0]})`, "error");
        } else {
          notify(
            repoOnly
              ? `Synced ${repoOnly} (${s.totalUpserted} issues).`
              : `Synced ${s.totalUpserted} issues from GitHub.`
          );
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Sync failed", "error");
      } finally {
        setSyncing(false);
      }
    },
    [notify]
  );

  // Initial bootstrap from SQLite, then auto-sync once if DB is empty
  useEffect(() => {
    let cancelled = false;
    fetch("/api/bootstrap", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const loadedGroups = (data.repoGroups ?? {}) as RepoGroupsMap;
        setRepoGroupsConfig(loadedGroups);
        setRepoGroups(loadedGroups);
        setMeta(data.meta ?? null);
        setRepos(data.repos ?? []);
        setIssues(data.issues ?? []);
        setGhError(data.ghError ?? null);
        setLoading(false);

        if (
          !didAutoSync.current &&
          data.meta?.ghConnected &&
          (data.repos?.length ?? 0) > 0 &&
          (data.issues?.length ?? 0) === 0
        ) {
          didAutoSync.current = true;
          syncNow();
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setGhError(err instanceof Error ? err.message : "Bootstrap failed");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [syncNow]);

  // Global keyboard shortcuts (Linear style)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }

      if (inInput || commandOpen || newIssueOpen || addRepoOpen || selectedIssueId)
        return;

      if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        setNewIssueOpen(true);
      } else if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (!syncing) syncNow();
      } else if (e.key === "1") {
        setDisplayMode("list");
      } else if (e.key === "2") {
        setDisplayMode("board");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, newIssueOpen, addRepoOpen, selectedIssueId, syncing, syncNow]);

  const replaceIssueInState = useCallback((updated: TrackedIssue) => {
    setIssues((prev) => {
      const idx = prev.findIndex((i) => i.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const refreshIssueSilently = useCallback(
    async (id: string) => {
      const seq = ++detailReqSeq.current;
      setLoadingDetail(true);
      try {
        const res = await fetch(
          `/api/issues/detail?id=${encodeURIComponent(id)}&refresh=true`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (res.ok && data.issue) {
          replaceIssueInState(data.issue);
        }
      } catch {
        // silent background refresh — keep cached copy visible on transient errors
      } finally {
        if (detailReqSeq.current === seq) {
          setLoadingDetail(false);
        }
      }
    },
    [replaceIssueInState]
  );

  const handleSelectIssue = useCallback(
    async (issue: TrackedIssue) => {
      setSelectedIssueId(issue.id);
      // Show cached issue immediately, then refresh latest body/checkboxes/PRs from GitHub
      void refreshIssueSilently(issue.id);
    },
    [refreshIssueSilently]
  );

  // When returning to this browser tab (e.g. after ticking a checkbox on GitHub),
  // automatically refresh the currently open issue in the background.
  useEffect(() => {
    if (!selectedIssueId) return;

    const triggerRefresh = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 3000) return;
      lastFocusRefreshRef.current = now;
      void refreshIssueSilently(selectedIssueId);
    };

    document.addEventListener("visibilitychange", triggerRefresh);
    window.addEventListener("focus", triggerRefresh);
    return () => {
      document.removeEventListener("visibilitychange", triggerRefresh);
      window.removeEventListener("focus", triggerRefresh);
    };
  }, [selectedIssueId, refreshIssueSilently]);

  const handleRefreshSingle = useCallback(
    async (id: string) => {
      const seq = ++detailReqSeq.current;
      setLoadingDetail(true);
      try {
        const res = await fetch(
          `/api/issues/detail?id=${encodeURIComponent(id)}&refresh=true`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Refresh failed");
        replaceIssueInState(data.issue);
        notify("Refreshed issue from GitHub.");
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Failed to refresh issue",
          "error"
        );
      } finally {
        if (detailReqSeq.current === seq) {
          setLoadingDetail(false);
        }
      }
    },
    [notify, replaceIssueInState]
  );

  const handleUpdateLocal = useCallback(
    async (
      id: string,
      patch: {
        localStatus?: LocalStatus;
        localPriority?: LocalPriority;
        localNotes?: string;
        localPinned?: boolean;
      }
    ) => {
      setIssues((prev) =>
        prev.map((i) => (i.id === id ? { ...i, ...patch } : i))
      );
      try {
        const res = await fetch("/api/issues/local", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, ...patch }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Local update failed");
        replaceIssueInState(data.issue);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Failed to save locally",
          "error"
        );
      }
    },
    [notify, replaceIssueInState]
  );

  const handleAddRepo = useCallback(
    async (
      fullName: string,
      syncScope: RepoSyncScope,
      syncState: "open" | "all",
      syncLimit: number
    ) => {
      setSyncing(true);
      try {
        const res = await fetch("/api/repos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName,
            syncScope,
            syncState,
            syncLimit,
            syncNow: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to add repository");
        setRepos(data.repos ?? []);
        setIssues(data.issues ?? []);
        setActiveView({ type: "repo", repo: fullName });
        notify(
          `Tracking ${fullName} (${data.summary?.totalUpserted ?? 0} issues synced).`
        );
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Failed to add repository",
          "error"
        );
      } finally {
        setSyncing(false);
      }
    },
    [notify]
  );

  const handleRemoveRepo = useCallback(
    async (fullName: string) => {
      const ok = window.confirm(
        `Remove ${fullName} from tracked repos and hide its cached issues?`
      );
      if (!ok) return;
      try {
        const res = await fetch(
          `/api/repos?repo=${encodeURIComponent(fullName)}&purge=true`,
          { method: "DELETE" }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to remove repo");
        setRepos(data.repos ?? []);
        setIssues(data.issues ?? []);
        if (
          (activeView.type === "repo" || activeView.type === "repo_group") &&
          activeView.repo === fullName
        ) {
          setActiveView({ type: "my_issues" });
        }
        notify(`Removed ${fullName}.`);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Failed to remove repo",
          "error"
        );
      }
    },
    [activeView, notify]
  );

  const knownRepos = useMemo(() => {
    const set = new Set<string>();
    repos.forEach((r) => set.add(r.fullName));
    issues.forEach((i) => set.add(i.repo));
    return Array.from(set).sort();
  }, [repos, issues]);

  const allGroups = useMemo(() => {
    const map = new Map<string, RepoGroupDefinition>();
    for (const issue of issues) {
      for (const grp of detectIssueGroups(issue)) {
        map.set(grp.key, grp);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [issues, repoGroups]);

  const allLabels = useMemo(() => {
    const set = new Set<string>();
    issues.forEach((i) => i.labels.forEach((l) => set.add(l.name)));
    return Array.from(set).sort();
  }, [issues]);

  const allCommenters = useMemo(() => {
    const set = new Set<string>();
    issues.forEach((i) =>
      i.comments.forEach((c) => {
        if (c.author) set.add(c.author);
      })
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [issues]);

  const visibleIssues = useMemo(() => {
    const login = meta?.ghLogin?.toLowerCase();
    const q = searchQuery.trim().toLowerCase();

    const filtered = issues.filter((issue) => {
      const groups = detectIssueGroups(issue);
      const lastCommentAuthor =
        issue.comments.length > 0
          ? issue.comments[issue.comments.length - 1].author
          : null;

      if (activeView.type === "my_issues") {
        if (issue.ghState !== "OPEN") return false;
        if (login && !issue.assignees.some((a) => a.toLowerCase() === login)) {
          return false;
        }
      } else if (activeView.type === "activity") {
        if (issue.comments.length === 0) return false;
      } else if (activeView.type === "all_open") {
        if (issue.ghState !== "OPEN") return false;
      } else if (activeView.type === "pinned") {
        if (!issue.localPinned) return false;
      } else if (activeView.type === "closed") {
        if (issue.ghState !== "CLOSED") return false;
      } else if (activeView.type === "repo") {
        if (issue.repo !== activeView.repo) return false;
      } else if (activeView.type === "repo_group") {
        if (issue.repo !== activeView.repo) return false;
        if (!groups.some((g) => g.key === activeView.groupKey)) return false;
      } else if (activeView.type === "latest_others") {
        if (issue.ghState !== "OPEN") return false;
        if (!lastCommentAuthor) return false;
        if (login && lastCommentAuthor.toLowerCase() === login) return false;
      } else if (activeView.type === "commenter") {
        if (!issue.comments.some((c) => c.author === activeView.author)) {
          return false;
        }
      }

      if (filterGroup !== "all" && !groups.some((g) => g.key === filterGroup)) {
        return false;
      }
      if (
        filterCommenter !== "all" &&
        !issue.comments.some((c) => c.author === filterCommenter)
      ) {
        return false;
      }
      if (filterGhState !== "all" && issue.ghState !== filterGhState) {
        return false;
      }
      if (filterPriority !== "all" && issue.localPriority !== filterPriority) {
        return false;
      }
      if (
        filterLabel !== "all" &&
        !issue.labels.some((l) => l.name === filterLabel)
      ) {
        return false;
      }
      if (q) {
        const groupText = groups
          .map((g) => `${g.name} ${g.shortName}`)
          .join(" ");
        const commentersText = issue.comments.map((c) => c.author).join(" ");
        const prsText = (issue.linkedPrs ?? [])
          .map((pr) => `#${pr.number} pr ${pr.title}`)
          .join(" ");
        const hay = `${issue.repo} ${groupText} #${issue.number} ${issue.title} ${issue.author} ${commentersText} ${prsText} ${issue.labels.map((l) => l.name).join(" ")} ${issue.localNotes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (a.localPinned !== b.localPinned) return a.localPinned ? -1 : 1;
      if (sortBy === "priority") {
        const diff =
          LOCAL_PRIORITY_META[b.localPriority].rank -
          LOCAL_PRIORITY_META[a.localPriority].rank;
        if (diff !== 0) return diff;
      }
      if (sortBy === "newest") {
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sortBy === "number") {
        return b.number - a.number;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [
    issues,
    repoGroups,
    meta?.ghLogin,
    activeView,
    filterGroup,
    filterCommenter,
    filterGhState,
    filterPriority,
    filterLabel,
    searchQuery,
    sortBy,
  ]);

  const selectedIssue = useMemo(
    () => issues.find((i) => i.id === selectedIssueId) ?? null,
    [issues, selectedIssueId]
  );

  const activeGroupBadge = useMemo(() => {
    if (activeView.type !== "repo_group") return null;
    return getRepoGroupByKey(activeView.repo, activeView.groupKey) ?? null;
  }, [activeView, repoGroups]);

  const viewTitle = useMemo(() => {
    switch (activeView.type) {
      case "my_issues":
        return "My Issues";
      case "activity":
        return "Activity";
      case "all_open":
        return "All Open Issues";
      case "pinned":
        return "Pinned Issues";
      case "all":
        return "All Synced Issues";
      case "closed":
        return "Closed Issues";
      case "latest_others":
        return "Latest Comment by Others";
      case "commenter":
        return `Commented by @${activeView.author}`;
      case "repo":
      case "repo_group":
        return activeView.repo;
    }
  }, [activeView]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    filterGroup !== "all" ||
    filterCommenter !== "all" ||
    filterPriority !== "all" ||
    filterLabel !== "all" ||
    filterGhState !== "all";

  const selectedGroupObj =
    filterGroup !== "all"
      ? allGroups.find((g) => g.key === filterGroup)
      : null;

  const handleSyncAll = useCallback(() => {
    void syncNow();
  }, [syncNow]);

  const handleSyncRepo = useCallback(
    (r: string) => {
      void syncNow(r);
    },
    [syncNow]
  );

  const handleOpenAddRepo = useCallback(() => setAddRepoOpen(true), []);
  const handleOpenCommand = useCallback(() => setCommandOpen(true), []);
  const handleOpenNewIssue = useCallback(() => setNewIssueOpen(true), []);
  const handleMoveStatus = useCallback(
    (id: string, localStatus: LocalStatus) => {
      void handleUpdateLocal(id, { localStatus });
    },
    [handleUpdateLocal]
  );

  return (
    <div className="relative h-screen w-screen flex overflow-hidden bg-background text-foreground">
      {/* Pixelated GIF background layer (GPU-promoted, opacity driven by CSS var) */}
      {background.url && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden [contain:strict]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={background.url}
            alt=""
            decoding="async"
            style={{
              opacity: `var(--bg-layer-opacity, ${background.opacity})` as unknown as number,
            }}
            className="w-full h-full object-cover [image-rendering:pixelated] will-change-[opacity] transform-gpu"
          />
        </div>
      )}

      <Sidebar
        meta={meta}
        repos={repos}
        issues={issues}
        repoGroups={repoGroups}
        activeView={activeView}
        syncing={syncing}
        theme={theme}
        background={background}
        walker={walker}
        onSelectView={setActiveView}
        onSyncAll={handleSyncAll}
        onSyncRepo={handleSyncRepo}
        onOpenAddRepo={handleOpenAddRepo}
        onRemoveRepo={handleRemoveRepo}
        onOpenCommand={handleOpenCommand}
        onOpenNewIssue={handleOpenNewIssue}
        onToggleTheme={toggleTheme}
        onChangeBackground={setBackground}
        onChangeWalker={setWalker}
        onNotify={notify}
      />

      <main className="relative z-10 flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Auth warning banner */}
        {ghError && (
          <div className="px-4 py-2 bg-[var(--warn-bg)] border-b border-[var(--warn-border)] text-xs text-[var(--warn-text)] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="truncate">{ghError}</span>
          </div>
        )}

        {/* Top Header */}
        <header
          className={cn(
            "px-4 py-2.5 border-b border-border flex items-center justify-between gap-3 shrink-0",
            background.url ? "bg-background/58" : "bg-background"
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm font-semibold truncate">{viewTitle}</h1>
            {activeGroupBadge && (
              <Badge
                variant="outline"
                style={groupBadgeStyle(activeGroupBadge.color)}
                className="gap-1 text-[11px] font-semibold shrink-0"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: activeGroupBadge.color }}
                />
                {activeGroupBadge.name}
              </Badge>
            )}
            <Badge variant="secondary" className="font-mono text-[11px] h-5 px-1.5">
              {visibleIssues.length}
            </Badge>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Group by Status / Group and List / Board only when not in Activity view */}
            {activeView.type !== "activity" && (
              <>
                {displayMode === "list" && (
                  <div className="flex items-center rounded-lg border border-border bg-card p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setGroupBy("status")}
                      className={cn(
                        "px-2 py-1 rounded-md cursor-pointer outline-none",
                        groupBy === "status"
                          ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      By Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupBy("group")}
                      className={cn(
                        "px-2 py-1 rounded-md cursor-pointer outline-none",
                        groupBy === "group"
                          ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {allGroups.length > 0 ? "By Group" : "By Repo"}
                    </button>
                  </div>
                )}

                <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
                  <button
                    type="button"
                    onClick={() => setDisplayMode("list")}
                    title="List view (1)"
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs cursor-pointer outline-none",
                      displayMode === "list"
                        ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <List className="h-3.5 w-3.5" />
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode("board")}
                    title="Kanban board view (2)"
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs cursor-pointer outline-none",
                      displayMode === "board"
                        ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Kanban className="h-3.5 w-3.5" />
                    Board
                  </button>
                </div>
              </>
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => setNewIssueOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              New Issue
            </Button>
          </div>
        </header>

        {/* Filter Bar (all shadcn Select & Input) */}
        <div
          className={cn(
            "px-4 py-2 border-b border-border flex flex-wrap items-center gap-2 shrink-0",
            background.url ? "bg-sidebar/52" : "bg-sidebar/50"
          )}
        >
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2 pointer-events-none" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by title, #num, PR, group, label, or notes..."
              className="h-7 pl-8 pr-7 text-xs bg-card"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />

            {allGroups.length > 0 && activeView.type !== "repo_group" && (
              <Select
                value={filterGroup}
                onValueChange={(v) => v && setFilterGroup(v)}
              >
                <SelectTrigger size="sm" className="text-xs bg-card">
                  <SelectValue>
                    {selectedGroupObj ? (
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: selectedGroupObj.color }}
                        />
                        {selectedGroupObj.name}
                      </span>
                    ) : (
                      "Group: All"
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">
                    Group: All
                  </SelectItem>
                  {allGroups.map((grp) => (
                    <SelectItem key={grp.key} value={grp.key} className="text-xs">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: grp.color }}
                      />
                      {grp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={filterGhState}
              onValueChange={(v) =>
                v && setFilterGhState(v as "all" | "OPEN" | "CLOSED")
              }
            >
              <SelectTrigger size="sm" className="text-xs bg-card">
                <SelectValue>
                  {filterGhState === "all"
                    ? "GH State: All"
                    : filterGhState === "OPEN"
                      ? "GH Open"
                      : "GH Closed"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  GH State: All
                </SelectItem>
                <SelectItem value="OPEN" className="text-xs">
                  GH Open
                </SelectItem>
                <SelectItem value="CLOSED" className="text-xs">
                  GH Closed
                </SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={filterPriority}
              onValueChange={(v) =>
                v && setFilterPriority(v as LocalPriority | "all")
              }
            >
              <SelectTrigger size="sm" className="text-xs bg-card">
                <SelectValue>
                  {filterPriority === "all" ? (
                    "Priority: All"
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <PriorityIcon priority={filterPriority} className="size-3" />
                      {LOCAL_PRIORITY_META[filterPriority].label}
                    </span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  Priority: All
                </SelectItem>
                {LOCAL_PRIORITY_ORDER.map((p) => (
                  <SelectItem key={p} value={p} className="text-xs">
                    <PriorityIcon priority={p} className="size-3" />
                    {LOCAL_PRIORITY_META[p].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={filterLabel}
              onValueChange={(v) => v && setFilterLabel(v)}
            >
              <SelectTrigger
                size="sm"
                className="text-xs bg-card max-w-[165px]"
              >
                <SelectValue>
                  {filterLabel === "all" ? "Label: All" : filterLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  Label: All
                </SelectItem>
                {allLabels.map((l) => (
                  <SelectItem key={l} value={l} className="text-xs">
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {allCommenters.length > 0 && activeView.type !== "commenter" && (
              <Select
                value={filterCommenter}
                onValueChange={(v) => v && setFilterCommenter(v)}
              >
                <SelectTrigger
                  size="sm"
                  className="text-xs bg-card max-w-[175px]"
                >
                  <SelectValue>
                    {filterCommenter === "all"
                      ? "Commented: All"
                      : `@${filterCommenter}`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">
                    Commented: All
                  </SelectItem>
                  {allCommenters.map((author) => (
                    <SelectItem
                      key={author}
                      value={author}
                      className="text-xs font-mono"
                    >
                      @{author}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={sortBy}
              onValueChange={(v) => v && setSortBy(v as SortBy)}
            >
              <SelectTrigger size="sm" className="text-xs bg-card">
                <SelectValue>{SORT_LABELS[sortBy]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated" className="text-xs">
                  Sort: Updated
                </SelectItem>
                <SelectItem value="priority" className="text-xs">
                  Sort: Priority
                </SelectItem>
                <SelectItem value="newest" className="text-xs">
                  Sort: Newest
                </SelectItem>
                <SelectItem value="number" className="text-xs">
                  Sort: Issue #
                </SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setSearchQuery("");
                  setFilterGroup("all");
                  setFilterCommenter("all");
                  setFilterPriority("all");
                  setFilterLabel("all");
                  setFilterGhState("all");
                }}
                className="text-[var(--accent-soft-text)]"
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Main Workspace Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
          {loading ? (
            <div className="h-full flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading local tracker...
            </div>
          ) : activeView.type === "activity" ? (
            <ActivityView
              issues={visibleIssues}
              currentLogin={meta?.ghLogin}
              onlyAuthor={filterCommenter !== "all" ? filterCommenter : null}
              selectedIssueId={selectedIssueId}
              onSelectIssue={handleSelectIssue}
            />
          ) : displayMode === "list" ? (
            <IssueListView
              issues={visibleIssues}
              groupBy={groupBy}
              currentLogin={meta?.ghLogin}
              selectedIssueId={selectedIssueId}
              onSelectIssue={handleSelectIssue}
              onUpdateLocal={handleUpdateLocal}
            />
          ) : (
            <IssueBoardView
              issues={visibleIssues}
              selectedIssueId={selectedIssueId}
              onSelectIssue={handleSelectIssue}
              onMoveStatus={handleMoveStatus}
            />
          )}
        </div>
      </main>

      {/* Slide-over Issue Detail Sheet */}
      {selectedIssue && (
        <IssueDrawer
          key={selectedIssue.id}
          issue={selectedIssue}
          loadingDetail={loadingDetail}
          onClose={() => setSelectedIssueId(null)}
          onRefreshFromGithub={handleRefreshSingle}
          onUpdateLocal={handleUpdateLocal}
          onIssueReplaced={replaceIssueInState}
          onNotify={notify}
        />
      )}

      {/* Command Palette (mounted only while open to avoid reconciling items on every render) */}
      {commandOpen && (
        <CommandPalette
          open={commandOpen}
          issues={issues}
          theme={theme}
          onClose={() => setCommandOpen(false)}
          onSelectIssue={handleSelectIssue}
          onSyncAll={() => syncNow()}
          onOpenNewIssue={() => setNewIssueOpen(true)}
          onOpenAddRepo={() => setAddRepoOpen(true)}
          onSwitchDisplay={setDisplayMode}
          onToggleTheme={toggleTheme}
        />
      )}

      {/* New GitHub Issue Dialog */}
      {newIssueOpen && (
        <NewIssueModal
          open={newIssueOpen}
          defaultRepo={
            activeView.type === "repo" || activeView.type === "repo_group"
              ? activeView.repo
              : knownRepos[0] || ""
          }
          knownRepos={knownRepos}
          ghLogin={meta?.ghLogin ?? null}
          onClose={() => setNewIssueOpen(false)}
          onCreated={(issue) => {
            replaceIssueInState(issue);
            setSelectedIssueId(issue.id);
          }}
          onNotify={notify}
        />
      )}

      {/* Add Repository Dialog */}
      {addRepoOpen && (
        <AddRepoModal
          open={addRepoOpen}
          trackedRepos={repos.map((r) => r.fullName)}
          onClose={() => setAddRepoOpen(false)}
          onAddRepo={handleAddRepo}
        />
      )}

      {/* Walking pixel GIFs along the bottom of the tab */}
      {walker.items.length > 0 && <BottomWalker walker={walker} />}

      {/* Toast */}
      {toast && (
        <div
          className={cn(
            "fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg text-xs font-medium shadow-lg border",
            toast.tone === "error"
              ? "bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]"
              : "bg-popover border-border text-popover-foreground"
          )}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
