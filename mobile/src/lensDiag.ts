/**
 * Build 32: a tiny store for the camera's open sequence, so a stall shows on screen exactly where it stopped.
 *
 * NativeLens and App.tsx write stages into it (no React state, so writing never re-renders the camera); the
 * LensDiagOverlay subscribes and draws it above the WebView. Times are milliseconds since the web asked to open.
 */

export type LensStage = { name: string; at: number; detail?: string };

export type LensDiagSnapshot = {
  openedAt: number;
  stages: LensStage[];
  fields: Record<string, string>;
  errors: string[];
  /** Live preview frames reached the screen and the session reports running. */
  healthy: boolean;
  /** The last time anything changed (for "stuck for N s"). */
  changedAt: number;
};

const MAX_STAGES = 40;

let state: LensDiagSnapshot = fresh();
const listeners = new Set<() => void>();

function fresh(): LensDiagSnapshot {
  const now = Date.now();
  return { openedAt: now, stages: [], fields: {}, errors: [], healthy: false, changedAt: now };
}

function emit() {
  state = { ...state, changedAt: Date.now() };
  for (const fn of Array.from(listeners)) {
    try {
      fn();
    } catch {
      // a broken listener must never break the camera
    }
  }
}

export const lensDiag = {
  /** A new camera open: forget the previous run. */
  reset() {
    state = fresh();
    emit();
  },
  /** A step in the open sequence (repeated names are kept, so a loop is visible as a run of the same stage). */
  stage(name: string, detail?: string) {
    const stages = state.stages.length >= MAX_STAGES ? state.stages.slice(-(MAX_STAGES - 1)) : state.stages;
    state = { ...state, stages: [...stages, { name, at: Date.now() - state.openedAt, detail }] };
    emit();
  },
  set(key: string, value: string) {
    if (state.fields[key] === value) return;
    state = { ...state, fields: { ...state.fields, [key]: value } };
    emit();
  },
  error(message: string) {
    state = { ...state, errors: [...state.errors.slice(-3), `${Date.now() - state.openedAt}ms ${message}`] };
    emit();
  },
  healthy(on: boolean) {
    if (state.healthy === on) return;
    state = { ...state, healthy: on };
    emit();
  },
  snapshot(): LensDiagSnapshot {
    return state;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  /** One line for the web "Camera paused" card: the stages it got through, with times. */
  summary(): string {
    const s = state;
    const steps = s.stages.slice(-12).map((st) => `${st.name}${st.detail ? `(${st.detail})` : ""}@${st.at}`);
    return `[stages: ${steps.join(" > ") || "none"}]`;
  },
};
