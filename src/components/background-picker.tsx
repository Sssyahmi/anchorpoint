"use client";

import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  Footprints,
  Image as ImageIcon,
  Loader2,
  Shuffle,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  BUILTIN_BACKGROUNDS,
  type BackgroundPreset,
  type BackgroundSettings,
} from "@/lib/backgrounds";
import {
  BUILTIN_WALKERS,
  MAX_ACTIVE_WALKERS,
  presetToActiveWalker,
  type WalkerPreset,
  type WalkerSettings,
} from "@/lib/walkers";
import { cn } from "@/lib/utils";

interface BackgroundPickerProps {
  value: BackgroundSettings;
  walker: WalkerSettings;
  onChange: (next: BackgroundSettings) => void;
  onChangeWalker: (next: WalkerSettings) => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

export function BackgroundPicker({
  value,
  walker,
  onChange,
  onChangeWalker,
  onNotify,
}: BackgroundPickerProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"background" | "walker">("background");

  const [customPresets, setCustomPresets] = useState<BackgroundPreset[]>([]);
  const [customWalkers, setCustomWalkers] = useState<WalkerPreset[]>([]);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadingWalker, setUploadingWalker] = useState(false);

  // Local draft slider states so dragging sliders never re-renders the entire workspace
  const [draftOpacity, setDraftOpacity] = useState(value.opacity);
  const [draftSize, setDraftSize] = useState(walker.size);
  const [draftSpeed, setDraftSpeed] = useState(walker.speed);

  useEffect(() => {
    setDraftOpacity(value.opacity);
  }, [value.opacity]);

  useEffect(() => {
    setDraftSize(walker.size);
  }, [walker.size]);

  useEffect(() => {
    setDraftSpeed(walker.speed);
  }, [walker.speed]);

  const commitOpacity = (next: number) => {
    if (Math.abs(next - value.opacity) > 0.001) {
      onChange({ ...value, opacity: next });
    }
  };

  const commitSize = (next: number) => {
    if (next !== walker.size) {
      onChangeWalker({ ...walker, size: next });
    }
  };

  const commitSpeed = (next: number) => {
    if (next !== walker.speed) {
      onChangeWalker({ ...walker, speed: next });
    }
  };

  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const walkerFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    fetch("/api/backgrounds")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && Array.isArray(d.custom)) {
          setCustomPresets(d.custom);
        }
      })
      .catch(() => {
        // ignore
      });

    fetch("/api/walkers")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && Array.isArray(d.custom)) {
          setCustomWalkers(d.custom);
        }
      })
      .catch(() => {
        // ignore
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingBg(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/backgrounds", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      const preset = data.preset as BackgroundPreset;
      setCustomPresets((prev) => [preset, ...prev]);
      onChange({
        id: preset.id,
        url: preset.url,
        opacity: value.opacity || 0.62,
      });
      onNotify(`Applied custom background "${preset.label}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to upload background",
        "error"
      );
    } finally {
      setUploadingBg(false);
    }
  };

  const handleUploadWalker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingWalker(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/walkers", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      const preset = data.preset as WalkerPreset;
      setCustomWalkers((prev) => [preset, ...prev]);
      const nextItems = [
        ...walker.items.filter((i) => i.id !== preset.id),
        presetToActiveWalker(preset),
      ].slice(-MAX_ACTIVE_WALKERS);
      onChangeWalker({
        ...walker,
        items: nextItems,
      });
      onNotify(`Added walking GIF "${preset.label}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to upload walking GIF",
        "error"
      );
    } finally {
      setUploadingWalker(false);
    }
  };

  const allBgPresets = [...customPresets, ...BUILTIN_BACKGROUNDS];
  const allWalkerPresets = [...customWalkers, ...BUILTIN_WALKERS];
  const activeWalkerIds = new Set(walker.items.map((i) => i.id));

  const toggleWalkerPreset = (preset: WalkerPreset) => {
    if (activeWalkerIds.has(preset.id)) {
      onChangeWalker({
        ...walker,
        items: walker.items.filter((i) => i.id !== preset.id),
      });
      return;
    }
    if (walker.items.length >= MAX_ACTIVE_WALKERS) {
      onNotify(`Maximum ${MAX_ACTIVE_WALKERS} walking GIFs active at once.`, "error");
      return;
    }
    onChangeWalker({
      ...walker,
      items: [...walker.items, presetToActiveWalker(preset)],
    });
  };

  const pickRandomWalkers = (count: number) => {
    const pool = [...allWalkerPresets];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen = pool.slice(0, Math.min(count, MAX_ACTIVE_WALKERS));
    onChangeWalker({
      ...walker,
      items: chosen.map(presetToActiveWalker),
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title="Change pixel background and walking bottom GIFs"
            className={cn(
              "flex items-center gap-1 h-6 px-1.5 rounded text-[11px] hover:text-foreground hover:bg-[var(--accent-soft-hover)] transition-colors cursor-pointer outline-none",
              value.url || walker.items.length > 0
                ? "text-[var(--accent-soft-text)]"
                : "text-muted-foreground"
            )}
          />
        }
      >
        <ImageIcon className="h-3.5 w-3.5" />
        <span>Scene</span>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80 p-3 space-y-3">
        {/* Tabs: Background vs Bottom GIFs */}
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-card p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setTab("background")}
            className={cn(
              "flex items-center justify-center gap-1.5 py-1 rounded-md cursor-pointer outline-none",
              tab === "background"
                ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <ImageIcon className="h-3 w-3" />
            Background
          </button>
          <button
            type="button"
            onClick={() => setTab("walker")}
            className={cn(
              "flex items-center justify-center gap-1.5 py-1 rounded-md cursor-pointer outline-none",
              tab === "walker"
                ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Footprints className="h-3 w-3" />
            <span>Bottom GIFs</span>
            {walker.items.length > 0 && (
              <span className="font-mono text-[10px] px-1 rounded bg-primary/20 text-[var(--accent-soft-text)]">
                {walker.items.length}
              </span>
            )}
          </button>
        </div>

        {tab === "background" ? (
          <>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-foreground">
                  Pixel Anime Background
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Crisp pixel rendering · stored locally
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={uploadingBg}
                onClick={() => bgFileInputRef.current?.click()}
              >
                {uploadingBg ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                Upload GIF
              </Button>
              <input
                ref={bgFileInputRef}
                type="file"
                accept="image/gif,image/webp,image/png,image/jpeg"
                onChange={handleUploadBg}
                className="hidden"
              />
            </div>

            {/* Opacity slider (live CSS var update — zero parent re-renders while dragging) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Visibility</span>
                <span className="font-mono">
                  {Math.round(draftOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                disabled={!value.url}
                value={Math.round(draftOpacity * 100)}
                onChange={(e) => {
                  const next = Number(e.target.value) / 100;
                  setDraftOpacity(next);
                  document.documentElement.style.setProperty(
                    "--bg-layer-opacity",
                    String(next)
                  );
                }}
                onPointerUp={() => commitOpacity(draftOpacity)}
                onKeyUp={() => commitOpacity(draftOpacity)}
                onBlur={() => commitOpacity(draftOpacity)}
                className="w-full accent-[var(--primary)] cursor-pointer disabled:opacity-40"
              />
            </div>

            {/* Background preset grid */}
            <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5 [contain:layout_paint]">
              <button
                type="button"
                onClick={() => onChange({ ...value, id: "none", url: null })}
                className={cn(
                  "h-16 rounded-lg border flex flex-col items-center justify-center gap-1 text-[11px] cursor-pointer outline-none",
                  !value.url
                    ? "border-primary bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] font-medium"
                    : "border-border bg-card text-muted-foreground hover:border-input hover:text-foreground"
                )}
              >
                <Ban className="h-4 w-4" />
                <span>None (Solid)</span>
              </button>

              {allBgPresets.map((preset) => {
                const active = value.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        id: preset.id,
                        url: preset.url,
                        opacity: value.opacity || 0.62,
                      })
                    }
                    className={cn(
                      "group relative h-16 rounded-lg border overflow-hidden cursor-pointer outline-none text-left",
                      active
                        ? "border-primary ring-1 ring-primary"
                        : "border-border hover:border-input"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={preset.url}
                      alt={preset.label}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover [image-rendering:pixelated]"
                    />
                    <div className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/65 text-[10px] font-medium text-white truncate">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground">
                  Moving Bottom GIFs ({walker.items.length}/{MAX_ACTIVE_WALKERS})
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Click any GIF to toggle on or off
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={uploadingWalker}
                onClick={() => walkerFileInputRef.current?.click()}
              >
                {uploadingWalker ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                Upload GIF
              </Button>
              <input
                ref={walkerFileInputRef}
                type="file"
                accept="image/gif,image/webp,image/png"
                onChange={handleUploadWalker}
                className="hidden"
              />
            </div>

            {/* Quick squad controls */}
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => pickRandomWalkers(3)}
                className="flex-1 text-[11px]"
              >
                <Shuffle className="h-3 w-3" />
                Random 3
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => pickRandomWalkers(6)}
                className="flex-1 text-[11px]"
              >
                <Shuffle className="h-3 w-3" />
                Random 6
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={walker.items.length === 0}
                onClick={() => onChangeWalker({ ...walker, items: [] })}
                className="text-[11px] text-muted-foreground hover:text-foreground"
              >
                Clear
              </Button>
            </div>

            {/* Size & Speed sliders (live CSS var + commit on release) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Size</span>
                  <span className="font-mono">{draftSize}px</span>
                </div>
                <input
                  type="range"
                  min={32}
                  max={96}
                  step={2}
                  disabled={walker.items.length === 0}
                  value={draftSize}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setDraftSize(next);
                    document.documentElement.style.setProperty(
                      "--walker-size",
                      `${next}px`
                    );
                  }}
                  onPointerUp={() => commitSize(draftSize)}
                  onKeyUp={() => commitSize(draftSize)}
                  onBlur={() => commitSize(draftSize)}
                  className="w-full accent-[var(--primary)] cursor-pointer disabled:opacity-40"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Speed</span>
                  <span className="font-mono">{draftSpeed}</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={120}
                  step={4}
                  disabled={walker.items.length === 0}
                  value={draftSpeed}
                  onChange={(e) => setDraftSpeed(Number(e.target.value))}
                  onPointerUp={() => commitSpeed(draftSpeed)}
                  onKeyUp={() => commitSpeed(draftSpeed)}
                  onBlur={() => commitSpeed(draftSpeed)}
                  className="w-full accent-[var(--primary)] cursor-pointer disabled:opacity-40"
                />
              </div>
            </div>

            {/* Multi-select walker preset grid */}
            <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5 [contain:layout_paint]">
              {allWalkerPresets.map((preset) => {
                const active = activeWalkerIds.has(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => toggleWalkerPreset(preset)}
                    className={cn(
                      "group relative h-16 rounded-lg border overflow-hidden cursor-pointer outline-none flex items-center justify-center bg-sidebar/80 pb-4 pt-1",
                      active
                        ? "border-primary ring-1 ring-primary bg-[var(--accent-soft-bg)]"
                        : "border-border hover:border-input"
                    )}
                  >
                    {active && (
                      <span className="absolute top-1 left-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={preset.walkUrl}
                      alt={preset.label}
                      loading="lazy"
                      decoding="async"
                      className="h-9 w-auto object-contain [image-rendering:pixelated]"
                    />
                    {preset.tag === "original" && (
                      <span className="absolute top-1 right-1 px-1 py-px rounded bg-primary/85 text-[8.5px] font-semibold uppercase tracking-wide text-primary-foreground">
                        New
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/65 text-[10px] font-medium text-white truncate text-left">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
