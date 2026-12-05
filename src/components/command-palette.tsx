"use client";

import {
  FolderPlus,
  Kanban,
  List,
  Moon,
  Plus,
  RefreshCw,
  Sun,
} from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Badge } from "@/components/ui/badge";
import { detectIssueGroups, groupBadgeStyle } from "@/lib/repo-groups";
import type { TrackedIssue } from "@/lib/types";
import { StatusIcon } from "./status-icons";

interface CommandPaletteProps {
  open: boolean;
  issues: TrackedIssue[];
  theme: "dark" | "light";
  onClose: () => void;
  onSelectIssue: (issue: TrackedIssue) => void;
  onSyncAll: () => void;
  onOpenNewIssue: () => void;
  onOpenAddRepo: () => void;
  onSwitchDisplay: (mode: "list" | "board") => void;
  onToggleTheme: () => void;
}

export function CommandPalette({
  open,
  issues,
  theme,
  onClose,
  onSelectIssue,
  onSyncAll,
  onOpenNewIssue,
  onOpenAddRepo,
  onSwitchDisplay,
  onToggleTheme,
}: CommandPaletteProps) {
  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      className="sm:max-w-xl border border-border"
    >
      <Command>
        <CommandInput placeholder="Search issues by #number, BU, title, repo, or run a command..." />
        <CommandList className="max-h-80">
          <CommandEmpty>No matching issues or actions.</CommandEmpty>

          <CommandGroup heading="Actions">
            <CommandItem
              onSelect={() => {
                onClose();
                onSyncAll();
              }}
            >
              <RefreshCw className="text-[var(--accent-soft-text)]" />
              <span>Sync issues from GitHub via gh CLI</span>
              <CommandShortcut>R</CommandShortcut>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onClose();
                onOpenNewIssue();
              }}
            >
              <Plus className="text-[var(--open-text)]" />
              <span>Create new GitHub issue</span>
              <CommandShortcut>C</CommandShortcut>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onClose();
                onOpenAddRepo();
              }}
            >
              <FolderPlus className="text-[var(--pin-text)]" />
              <span>Track another GitHub repository</span>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onClose();
                onSwitchDisplay("list");
              }}
            >
              <List className="text-muted-foreground" />
              <span>Switch to List view</span>
              <CommandShortcut>1</CommandShortcut>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onClose();
                onSwitchDisplay("board");
              }}
            >
              <Kanban className="text-muted-foreground" />
              <span>Switch to Kanban Board view</span>
              <CommandShortcut>2</CommandShortcut>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                onClose();
                onToggleTheme();
              }}
            >
              {theme === "dark" ? (
                <Sun className="text-muted-foreground" />
              ) : (
                <Moon className="text-muted-foreground" />
              )}
              <span>
                {theme === "dark"
                  ? "Switch to Light theme"
                  : "Switch to GitHub Dimmed theme"}
              </span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading={`Issues (${issues.length})`}>
            {issues.slice(0, 60).map((issue) => {
              const shortRepo = issue.repo.split("/")[1] || issue.repo;
              const groups = detectIssueGroups(issue);
              const groupText = groups
                .map((g) => `${g.name} ${g.shortName}`)
                .join(" ");
              return (
                <CommandItem
                  key={issue.id}
                  value={`${issue.repo} ${groupText} #${issue.number} ${issue.title} ${issue.labels.map((l) => l.name).join(" ")}`}
                  onSelect={() => {
                    onClose();
                    onSelectIssue(issue);
                  }}
                >
                  <StatusIcon status={issue.localStatus} className="size-3.5 shrink-0" />
                  <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                    {shortRepo}#{issue.number}
                  </span>
                  {groups[0] && (
                    <Badge
                      variant="outline"
                      style={groupBadgeStyle(groups[0].color)}
                      className="h-4 px-1.5 text-[10px] font-semibold shrink-0"
                    >
                      {groups[0].shortName}
                    </Badge>
                  )}
                  <span className="truncate flex-1">{issue.title}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
