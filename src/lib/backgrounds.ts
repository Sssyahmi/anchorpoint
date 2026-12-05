export interface BackgroundPreset {
  id: string;
  label: string;
  url: string;
}

/**
 * Drop any GIF, WebP, PNG, or JPG into `public/backgrounds/` or upload via the
 * Scene picker (`data/custom-backgrounds/`) — `/api/backgrounds` discovers both
 * automatically.
 */
export const BUILTIN_BACKGROUNDS: BackgroundPreset[] = [];

export interface BackgroundSettings {
  id: string; // "none", "local:<file>", or "custom:<file>"
  url: string | null;
  opacity: number; // 0.1 to 1.0
}

export const DEFAULT_BACKGROUND: BackgroundSettings = {
  id: "none",
  url: null,
  opacity: 0.62,
};
