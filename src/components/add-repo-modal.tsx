"use client";

import { useEffect, useMemo, useState } from "react";
import { FolderGit2, Loader2, Lock, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RepoSyncScope } from "@/lib/types";

interface AvailableRepo {
  nameWithOwner: string;
  description: string;
  isPrivate: boolean;
  updatedAt: string;
}

interface AddRepoModalProps {
  open: boolean;
  trackedRepos: string[];
  onClose: () => void;
  onAddRepo: (
    fullName: string,
    syncScope: RepoSyncScope,
    syncState: "open" | "all",
    syncLimit: number
  ) => Promise<void>;
}

export function AddRepoModal({
  open,
  trackedRepos,
  onClose,
  onAddRepo,
}: AddRepoModalProps) {
  const [manualRepo, setManualRepo] = useState("");
  const [syncScope, setSyncScope] = useState<RepoSyncScope>("assigned");
  const [syncState, setSyncState] = useState<"open" | "all">("all");
  const [syncLimit, setSyncLimit] = useState(100);
  const [available, setAvailable] = useState<AvailableRepo[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingRepo, setAddingRepo] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/repos/available")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setAvailable(d.repos ?? []);
      })
      .catch(() => {
        if (!cancelled) setAvailable([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trackedSet = useMemo(() => new Set(trackedRepos), [trackedRepos]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return available.filter(
      (r) =>
        !q ||
        r.nameWithOwner.toLowerCase().includes(q) ||
        (r.description || "").toLowerCase().includes(q)
    );
  }, [available, query]);

  const submitRepo = async (fullName: string) => {
    setAddingRepo(fullName);
    try {
      await onAddRepo(fullName, syncScope, syncState, syncLimit);
      onClose();
    } finally {
      setAddingRepo(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[84vh] flex flex-col gap-0 p-0 overflow-hidden border border-border">
        <DialogHeader className="px-5 py-4 border-b border-border">
          <DialogTitle className="text-sm font-semibold">
            Track a GitHub Repository
          </DialogTitle>
          <DialogDescription className="text-xs">
            Pulls repository issues into your local SQLite cache using{" "}
            <code className="font-mono">gh issue list</code>.
          </DialogDescription>
        </DialogHeader>

        <div className="p-4 space-y-3 border-b border-border">
          {/* Manual entry */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualRepo.trim()) submitRepo(manualRepo.trim());
            }}
            className="flex gap-2"
          >
            <Input
              type="text"
              value={manualRepo}
              onChange={(e) => setManualRepo(e.target.value)}
              placeholder="owner/repo (e.g. vercel/next.js)"
              className="flex-1 font-mono text-xs h-8"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!manualRepo.includes("/") || Boolean(addingRepo)}
            >
              {addingRepo === manualRepo.trim() ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Track
            </Button>
          </form>

          {/* Sync scope controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Select
              value={syncScope}
              onValueChange={(v) => v && setSyncScope(v as RepoSyncScope)}
            >
              <SelectTrigger size="sm" className="text-xs">
                <SelectValue>
                  {syncScope === "assigned" ? "Scope: Assigned" : "Scope: All repo"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="assigned">Assigned to me</SelectItem>
                <SelectItem value="all_repo">All repo issues</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={syncState}
              onValueChange={(v) => v && setSyncState(v as "open" | "all")}
            >
              <SelectTrigger size="sm" className="text-xs">
                <SelectValue>
                  {syncState === "all" ? "Fetch: Open + Closed" : "Fetch: Open only"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Open + Closed</SelectItem>
                <SelectItem value="open">Open only</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={String(syncLimit)}
              onValueChange={(v) => v && setSyncLimit(Number(v))}
            >
              <SelectTrigger size="sm" className="text-xs">
                <SelectValue>{`Limit: ${syncLimit}`}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
                <SelectItem value="200">200</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Filter suggestions */}
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5 pointer-events-none" />
            <Input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter your personal and org repositories..."
              className="pl-8 text-xs h-8"
            />
          </div>
        </div>

        {/* Suggestions list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 min-h-[160px]">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading repositories from gh CLI...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No matching repositories. Type <code className="font-mono">owner/repo</code> above to add any repo you can access.
            </div>
          ) : (
            filtered.map((r) => {
              const already = trackedSet.has(r.nameWithOwner);
              const busy = addingRepo === r.nameWithOwner;
              return (
                <div
                  key={r.nameWithOwner}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-accent transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-mono font-medium text-foreground truncate">
                      <FolderGit2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{r.nameWithOwner}</span>
                      {r.isPrivate && (
                        <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
                      )}
                    </div>
                    {r.description && (
                      <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {r.description}
                      </div>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant={already ? "secondary" : "outline"}
                    disabled={already || Boolean(addingRepo)}
                    onClick={() => submitRepo(r.nameWithOwner)}
                  >
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : already ? (
                      "Tracked"
                    ) : (
                      "Track"
                    )}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
