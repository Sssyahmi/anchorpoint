export interface WalkerPreset {
  id: string;
  label: string;
  walkUrl: string;
  idleUrl: string | null;
  tag?: "original" | "local" | "upload";
}

export const BUILTIN_WALKERS: WalkerPreset[] = [
  // Original pixel-art GIFs created for AnchorPoint
  {
    id: "sakura-slime",
    label: "Sakura Slime",
    walkUrl: "/walkers/sakura-slime-walk.gif",
    idleUrl: "/walkers/sakura-slime-idle.gif",
    tag: "original",
  },
  {
    id: "black-neko",
    label: "Black Neko",
    walkUrl: "/walkers/neko-walk.gif",
    idleUrl: "/walkers/neko-idle.gif",
    tag: "original",
  },
  {
    id: "anchor-spirit",
    label: "Anchor Spirit",
    walkUrl: "/walkers/spirit-walk.gif",
    idleUrl: "/walkers/spirit-idle.gif",
    tag: "original",
  },
  {
    id: "onigiri",
    label: "Onigiri",
    walkUrl: "/walkers/onigiri-walk.gif",
    idleUrl: "/walkers/onigiri-idle.gif",
    tag: "original",
  },
  {
    id: "coffee-buddy",
    label: "Coffee Buddy",
    walkUrl: "/walkers/coffee-walk.gif",
    idleUrl: "/walkers/coffee-idle.gif",
    tag: "original",
  },
  {
    id: "mini-ufo",
    label: "Mini UFO",
    walkUrl: "/walkers/ufo-walk.gif",
    idleUrl: "/walkers/ufo-idle.gif",
    tag: "original",
  },
];

export interface ActiveWalker {
  id: string; // preset id, "local:<base>", or "custom:<file>"
  label: string;
  walkUrl: string;
  idleUrl: string | null;
}

export interface WalkerSettings {
  items: ActiveWalker[]; // multiple GIFs walking along the bottom at once
  size: number; // height in px (32 to 96)
  speed: number; // base px per second (20 to 120)
}

export const MAX_ACTIVE_WALKERS = 12;

export function presetToActiveWalker(p: WalkerPreset): ActiveWalker {
  return {
    id: p.id,
    label: p.label,
    walkUrl: p.walkUrl,
    idleUrl: p.idleUrl ?? null,
  };
}

export const DEFAULT_WALKER: WalkerSettings = {
  items: [
    presetToActiveWalker(BUILTIN_WALKERS[0]), // Sakura Slime
    presetToActiveWalker(BUILTIN_WALKERS[1]), // Black Neko
    presetToActiveWalker(BUILTIN_WALKERS[2]), // Anchor Spirit
  ],
  size: 52,
  speed: 48,
};
