export type AccentId = "gold" | "ivory" | "rose" | "cyan";
export type GridDensity = "tight" | "regular" | "airy";

export type ModeControls = {
  accent: AccentId;
  motion: number;
  sound: boolean;
  haptics: boolean;
  grid: GridDensity;
};

export const ACCENTS: Record<AccentId, string> = {
  gold: "#e1b05b",
  ivory: "#f4efe4",
  rose: "#e7a0b4",
  cyan: "#8fd8d2",
};

const LS = "mode-controls";

export const CONTROL_DEFAULTS: ModeControls = {
  accent: "gold",
  motion: 1,
  sound: true,
  haptics: true,
  grid: "regular",
};

const GRID_SCALE: Record<GridDensity, number> = {
  tight: 0.5,
  regular: 1,
  airy: 1.75,
};

export function loadControls(): ModeControls {
  if (typeof window === "undefined") return CONTROL_DEFAULTS;
  try {
    const raw = localStorage.getItem(LS);
    if (!raw) return CONTROL_DEFAULTS;
    return { ...CONTROL_DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return CONTROL_DEFAULTS;
  }
}

export function saveControls(partial: Partial<ModeControls>) {
  const next = { ...loadControls(), ...partial };
  localStorage.setItem(LS, JSON.stringify(next));
  applyControls(next);
  window.dispatchEvent(new Event("mode-controls"));
  return next;
}

export function applyControls(controls: ModeControls = loadControls()) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.accent = controls.accent;
  root.dataset.grid = controls.grid;
  root.dataset.sound = controls.sound ? "1" : "0";
  root.dataset.haptics = controls.haptics ? "1" : "0";
  root.style.setProperty("--accent-gold-base", ACCENTS[controls.accent]);
  root.style.removeProperty("--accent-gold");
  root.style.setProperty("--motion", String(controls.motion));
  root.style.setProperty("--grid-scale", String(GRID_SCALE[controls.grid]));
}
