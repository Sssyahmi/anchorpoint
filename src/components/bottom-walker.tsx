"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { ActiveWalker, WalkerSettings } from "@/lib/walkers";
import { cn } from "@/lib/utils";

interface BottomWalkerProps {
  walker: WalkerSettings;
}

interface WalkerMotion {
  x: number;
  y: number;
  dir: 1 | -1;
  speedFactor: number;
  mode: "walk" | "idle" | "drag";
  nextSwitchAt: number;
  dragging: boolean;
  dragOffsetX: number;
  dragStartClientX: number;
  dragStartClientY: number;
  lastClientX: number;
  movedDuringDrag: boolean;
}

interface WalkerVisual {
  mode: "walk" | "idle" | "drag";
  facing: 1 | -1;
}

const EDGE_MARGIN = 8;

function hashSeed(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export const BottomWalker = memo(function BottomWalker({
  walker,
}: BottomWalkerProps) {
  const { items, size, speed } = walker;

  const trackRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const spriteRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const spriteWidthsRef = useRef<Map<string, number>>(new Map());
  const viewWidthRef = useRef<number>(
    typeof window !== "undefined" ? window.innerWidth : 1280
  );
  const motionsRef = useRef<Map<string, WalkerMotion>>(new Map());
  const speedRef = useRef(speed);
  const sizeRef = useRef(size);

  const [visuals, setVisuals] = useState<Record<string, WalkerVisual>>({});

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    sizeRef.current = size;
    // Refresh cached sprite widths whenever committed size changes
    for (const [id, node] of spriteRefs.current.entries()) {
      if (node.offsetWidth > 0) {
        spriteWidthsRef.current.set(id, node.offsetWidth);
      }
    }
  }, [size]);

  useEffect(() => {
    if (items.length === 0) return;

    const nowInit = performance.now();
    const activeIds = new Set(items.map((i) => i.id));
    const motions = motionsRef.current;

    // Remove stale motion entries for walkers that were turned off
    for (const key of Array.from(motions.keys())) {
      if (!activeIds.has(key)) {
        motions.delete(key);
      }
    }

    // Initialize newly added walkers spread nicely across the bottom
    const viewW = window.innerWidth;
    items.forEach((item, idx) => {
      if (motions.has(item.id)) return;
      const seed = hashSeed(item.id);
      const frac = (idx + 1) / (items.length + 1);
      const jitter = ((seed % 100) - 50) * 1.4;
      const maxX = Math.max(EDGE_MARGIN, viewW - sizeRef.current - EDGE_MARGIN);
      const startX = Math.min(maxX, Math.max(EDGE_MARGIN, Math.round(viewW * frac + jitter)));
      const dir: 1 | -1 = (seed + idx) % 2 === 0 ? 1 : -1;
      const speedFactor = 0.8 + ((seed % 41) / 100); // 0.80x to 1.20x

      const m: WalkerMotion = {
        x: startX,
        y: 0,
        dir,
        speedFactor,
        mode: "walk",
        nextSwitchAt: nowInit + 3500 + ((seed * 137) % 8500),
        dragging: false,
        dragOffsetX: 0,
        dragStartClientX: 0,
        dragStartClientY: 0,
        lastClientX: 0,
        movedDuringDrag: false,
      };
      motions.set(item.id, m);

      const el = trackRefs.current.get(item.id);
      if (el) {
        el.style.transform = `translate3d(${m.x.toFixed(1)}px, 0px, 0)`;
      }
    });

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let lastTs = performance.now();
    viewWidthRef.current = window.innerWidth;

    const measureWidths = () => {
      for (const item of items) {
        const w = spriteRefs.current.get(item.id)?.offsetWidth;
        if (w && w > 0) spriteWidthsRef.current.set(item.id, w);
      }
    };
    measureWidths();

    const getMaxX = (id: string) => {
      const spriteW = spriteWidthsRef.current.get(id) || sizeRef.current;
      return Math.max(EDGE_MARGIN, viewWidthRef.current - spriteW - EDGE_MARGIN);
    };

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      if (!document.hidden) {
        let changedVisuals: Record<string, WalkerVisual> | null = null;

        for (const item of items) {
          const m = motions.get(item.id);
          const el = trackRefs.current.get(item.id);
          if (!m || !el || m.dragging) continue;

          const maxX = getMaxX(item.id);

          // Gentle gravity settle after a drag lift
          if (m.y < 0) {
            m.y = Math.min(0, m.y + 420 * dt);
          }

          let visualChanged = false;
          if (!reducedMotion) {
            if (m.nextSwitchAt === 0) {
              m.nextSwitchAt = now + 5500 + Math.random() * 6500;
            } else if (now >= m.nextSwitchAt) {
              if (m.mode === "walk") {
                m.mode = "idle";
                m.nextSwitchAt = now + 1800 + Math.random() * 2800;
                visualChanged = true;
              } else {
                m.mode = "walk";
                if (Math.random() < 0.38) {
                  m.dir = m.dir === 1 ? -1 : 1;
                }
                m.nextSwitchAt = now + 5500 + Math.random() * 8000;
                visualChanged = true;
              }
            }

            if (m.mode === "walk") {
              m.x += m.dir * speedRef.current * m.speedFactor * dt;
              if (m.x <= EDGE_MARGIN) {
                m.x = EDGE_MARGIN;
                if (m.dir !== 1) {
                  m.dir = 1;
                  visualChanged = true;
                }
              } else if (m.x >= maxX) {
                m.x = maxX;
                if (m.dir !== -1) {
                  m.dir = -1;
                  visualChanged = true;
                }
              }
            } else {
              m.x = Math.min(maxX, Math.max(EDGE_MARGIN, m.x));
            }
          }

          el.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;

          if (visualChanged) {
            if (!changedVisuals) changedVisuals = {};
            changedVisuals[item.id] = { mode: m.mode, facing: m.dir };
          }
        }

        if (changedVisuals) {
          const patch = changedVisuals;
          setVisuals((prev) => ({ ...prev, ...patch }));
        }
      }

      rafId = requestAnimationFrame(step);
    };

    const onResize = () => {
      viewWidthRef.current = window.innerWidth;
      measureWidths();
      for (const item of items) {
        const m = motions.get(item.id);
        const el = trackRefs.current.get(item.id);
        if (!m || !el) continue;
        const maxX = getMaxX(item.id);
        m.x = Math.min(maxX, Math.max(EDGE_MARGIN, m.x));
        el.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;
      }
    };

    window.addEventListener("resize", onResize);
    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [items]);

  if (items.length === 0) return null;

  const handlePointerDown = (
    item: ActiveWalker,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const m = motionsRef.current.get(item.id);
    if (!m) return;

    m.dragging = true;
    m.mode = "drag";
    m.dragOffsetX = e.clientX - m.x;
    m.dragStartClientX = e.clientX;
    m.dragStartClientY = e.clientY;
    m.lastClientX = e.clientX;
    m.movedDuringDrag = false;
    setVisuals((prev) => ({
      ...prev,
      [item.id]: { mode: "drag", facing: m.dir },
    }));
  };

  const handlePointerMove = (
    item: ActiveWalker,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const m = motionsRef.current.get(item.id);
    const trackEl = trackRefs.current.get(item.id);
    if (!m || !m.dragging || !trackEl) return;

    const spriteW = spriteRefs.current.get(item.id)?.offsetWidth || size;
    const maxX = Math.max(EDGE_MARGIN, window.innerWidth - spriteW - EDGE_MARGIN);

    const totalDx = Math.abs(e.clientX - m.dragStartClientX);
    const totalDy = Math.abs(e.clientY - m.dragStartClientY);
    if (totalDx > 4 || totalDy > 4) {
      m.movedDuringDrag = true;
    }

    const deltaX = e.clientX - m.lastClientX;
    let dirChanged = false;
    if (deltaX > 2 && m.dir !== 1) {
      m.dir = 1;
      dirChanged = true;
    } else if (deltaX < -2 && m.dir !== -1) {
      m.dir = -1;
      dirChanged = true;
    }
    m.lastClientX = e.clientX;

    m.x = Math.min(maxX, Math.max(EDGE_MARGIN, e.clientX - m.dragOffsetX));
    const liftY = e.clientY - m.dragStartClientY;
    m.y = Math.min(0, Math.max(-140, liftY - 6));

    trackEl.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;

    if (dirChanged) {
      setVisuals((prev) => ({
        ...prev,
        [item.id]: { mode: "drag", facing: m.dir },
      }));
    }
  };

  const finishDrag = (
    item: ActiveWalker,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const m = motionsRef.current.get(item.id);
    if (!m || !m.dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    m.dragging = false;
    if (!m.movedDuringDrag) {
      m.dir = m.dir === 1 ? -1 : 1;
    }
    m.mode = "walk";
    m.nextSwitchAt = 0;
    setVisuals((prev) => ({
      ...prev,
      [item.id]: { mode: "walk", facing: m.dir },
    }));
  };

  return (
    <div
      className="fixed inset-x-0 bottom-1 z-20 pointer-events-none select-none h-0"
      aria-hidden="true"
    >
      {items.map((item, idx) => {
        const defaultFacing: 1 | -1 = (hashSeed(item.id) + idx) % 2 === 0 ? 1 : -1;
        const vis = visuals[item.id] ?? { mode: "walk", facing: defaultFacing };
        const spriteSrc =
          vis.mode === "walk" ? item.walkUrl : (item.idleUrl ?? item.walkUrl);

        return (
          <div
            key={item.id}
            ref={(node) => {
              if (node) trackRefs.current.set(item.id, node);
              else trackRefs.current.delete(item.id);
            }}
            className="absolute bottom-0 left-0 will-change-transform"
          >
            <div
              ref={(node) => {
                if (node) spriteRefs.current.set(item.id, node);
                else spriteRefs.current.delete(item.id);
              }}
              onPointerDown={(e) => handlePointerDown(item, e)}
              onPointerMove={(e) => handlePointerMove(item, e)}
              onPointerUp={(e) => finishDrag(item, e)}
              onPointerCancel={(e) => finishDrag(item, e)}
              title={`${item.label} — drag to move, click to turn around`}
              className={cn(
                "pointer-events-auto touch-none inline-flex items-end",
                vis.mode === "drag" ? "cursor-grabbing" : "cursor-grab"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={spriteSrc}
                alt=""
                draggable={false}
                decoding="async"
                onLoad={(e) => {
                  const w = e.currentTarget.offsetWidth;
                  if (w > 0) spriteWidthsRef.current.set(item.id, w);
                }}
                style={{
                  height: `var(--walker-size, ${size}px)`,
                  transform: vis.facing === -1 ? "scaleX(-1)" : undefined,
                }}
                className="w-auto object-contain [image-rendering:pixelated]"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
});
