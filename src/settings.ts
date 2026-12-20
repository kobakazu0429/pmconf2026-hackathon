// Small settings that survive a reload, in localStorage. Photos are in IndexedDB (library.ts).

const KEY = "pmconf2026.settings";

export interface Settings {
  /** The session new shots go to; null until the first shot or お手本 */
  sessionId: string | null;
  /** お手本 overlay on the viewfinder */
  overlayVisible: boolean;
  /** 0.2–1 in steps of 0.2 (OPACITY_STEPS) */
  overlayOpacity: number;
  /** Rule-of-thirds lines on the viewfinder (⋯ menu) */
  gridVisible: boolean;
}

/** The お手本 can be 20, 40, 60, 80 or 100% strong; 0% would be the same as OFF */
export const OPACITY_STEPS = [0.2, 0.4, 0.6, 0.8, 1] as const;

// Saved with the density since the 20% steps; a density saved before them (the old 50% default,
// or any point on the old smooth slider) is dropped once, so it starts at the default 40%
const OPACITY_VERSION = 2;

/** The nearest step */
export function snapOpacity(value: number): number {
  return OPACITY_STEPS.reduce((best, step) =>
    Math.abs(step - value) < Math.abs(best - value) - 1e-9 ? step : best,
  );
}

export const DEFAULT_SETTINGS: Settings = {
  sessionId: null,
  overlayVisible: true,
  overlayOpacity: 0.4,
  gridVisible: true,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : null,
      overlayVisible:
        typeof parsed.overlayVisible === "boolean"
          ? parsed.overlayVisible
          : DEFAULT_SETTINGS.overlayVisible,
      overlayOpacity:
        (parsed as { opacityVersion?: number }).opacityVersion === OPACITY_VERSION &&
        typeof parsed.overlayOpacity === "number" &&
        parsed.overlayOpacity >= 0 &&
        parsed.overlayOpacity <= 1
          ? snapOpacity(parsed.overlayOpacity)
          : DEFAULT_SETTINGS.overlayOpacity,
      gridVisible:
        typeof parsed.gridVisible === "boolean" ? parsed.gridVisible : DEFAULT_SETTINGS.gridVisible,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(patch: Partial<Settings>): void {
  try {
    const next = { ...loadSettings(), ...patch, opacityVersion: OPACITY_VERSION };
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode or full storage: the settings just do not survive a reload
  }
}
