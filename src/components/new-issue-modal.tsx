"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Textarea } from "@/components/ui/textarea";
import {
  LOCAL_PRIORITY_META,
  LOCAL_PRIORITY_ORDER,
  LOCAL_STATUS_META,
  LOCAL_STATUS_ORDER,
  type IssueLabel,
  type LocalPriority,
  type LocalStatus,
  type TrackedIssue,
} from "@/lib/types";
import { cn, labelBadgeStyle } from "@/lib/utils";
import { PriorityIcon, StatusIcon } from "./status-icons";

interface NewIssueModalProps {
  open: boolean;
  defaultRepo: string;
  knownRepos: string[];
  ghLogin: string | null;
  onClose: () => void;
  onCreated: (issue: TrackedIssue) => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

export function NewIssueModal({
  open,
  defaultRepo,
  knownRepos,
  ghLogin,
  onClose,
  onCreated,
  onNotify,
}: NewIssueModalProps) {
  const [repo, setRepo] = useState(defaultRepo || knownRepos[0] || "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [assignMe, setAssignMe] = useState(true);
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [loadedForRepo, setLoadedForRepo] = useState<string>("");
  const [availableLabels, setAvailableLabels] = useState<IssueLabel[]>([]);
  const [localStatus, setLocalStatus] = useState<LocalStatus>("todo");
  const [localPriority, setLocalPriority] = useState<LocalPriority>("none");
  const [submitting, setSubmitting] = useState(false);

  const trimmedRepo = repo.trim();
  const validRepo = trimmedRepo.includes("/");
  const loadingLabels = validRepo && loadedForRepo !== trimmedRepo;
  const visibleLabels =
    validRepo && loadedForRepo === trimmedRepo ? availableLabels : [];

  useEffect(() => {
    if (!open || !validRepo) return;
    let cancelled = false;
    fetch(`/api/repos/labels?repo=${encodeURIComponent(trimmedRepo)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setAvailableLabels(d.labels ?? []);
          setLoadedForRepo(trimmedRepo);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailableLabels([]);
          setLoadedForRepo(trimmedRepo);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, trimmedRepo, validRepo]);

  const toggleLabel = (name: string) => {
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repo.trim() || !title.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repo: repo.trim(),
          title: title.trim(),
          body,
          labels: selectedLabels,
          assignees: assignMe && ghLogin ? [ghLogin] : [],
          localStatus,
          localPriority,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create issue");
      onCreated(data.issue);
      onNotify(`Created ${data.issue.repo}#${data.issue.number} on GitHub.`);
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to create issue",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl border border-border">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            New GitHub Issue
          </DialogTitle>
          <DialogDescription className="text-xs">
            Creates a real issue using{" "}
            <code className="font-mono">gh issue create</code>.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Repo selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Repository
            </label>
            {knownRepos.length > 0 ? (
              <Select
                value={repo}
                onValueChange={(v) => v && setRepo(v)}
              >
                <SelectTrigger className="w-full font-mono text-xs">
                  <SelectValue>{repo || "Choose repository..."}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {knownRepos.map((r) => (
                    <SelectItem key={r} value={r} className="font-mono text-xs">
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                type="text"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="owner/repo (e.g. vercel/next.js)"
                required
                className="font-mono text-xs"
              />
            )}
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Title
            </label>
            <Input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Issue title"
              required
              autoFocus
            />
          </div>

          {/* Body */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Description (Markdown)
            </label>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={6}
              placeholder="Add description, checklist, or steps..."
              className="font-mono text-xs"
            />
          </div>

          {/* Labels */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">
                Labels
              </label>
              {loadingLabels && (
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Loading labels...
                </span>
              )}
            </div>
            {visibleLabels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 rounded-md border border-border bg-background">
                {visibleLabels.map((lbl) => {
                  const active = selectedLabels.includes(lbl.name);
                  return (
                    <button
                      key={lbl.name}
                      type="button"
                      onClick={() => toggleLabel(lbl.name)}
                      style={active ? labelBadgeStyle(lbl.color) : undefined}
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[11px] border transition cursor-pointer",
                        active
                          ? "font-medium"
                          : "border-border text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {lbl.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                {validRepo
                  ? "No repository labels loaded."
                  : "Select a repository to load its labels."}
              </p>
            )}
          </div>

          {/* Local workflow */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Local Status
              </label>
              <Select
                value={localStatus}
                onValueChange={(v) => v && setLocalStatus(v as LocalStatus)}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue>
                    <span className="flex items-center gap-1.5">
                      <StatusIcon status={localStatus} className="size-3.5" />
                      {LOCAL_STATUS_META[localStatus].label}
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
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Local Priority
              </label>
              <Select
                value={localPriority}
                onValueChange={(v) => v && setLocalPriority(v as LocalPriority)}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue>
                    <span className="flex items-center gap-1.5">
                      <PriorityIcon priority={localPriority} className="size-3.5" />
                      {LOCAL_PRIORITY_META[localPriority].label}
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
          </div>

          {ghLogin && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <Checkbox
                checked={assignMe}
                onCheckedChange={(checked) => setAssignMe(Boolean(checked))}
              />
              <span>
                Assign to <span className="font-mono text-foreground">@{ghLogin}</span>
              </span>
            </label>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting || !repo.trim() || !title.trim()}
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Create on GitHub
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
