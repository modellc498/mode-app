/** First-time welcome and tips, shown once after onboarding (or account creation). */

export const WELCOME_TOUR_EVENT = "mode-welcome-tour";
export const WELCOME_TOUR_DIAL_EVENT = "mode-welcome-tour-dial";

const KEY = "mode.welcomeTour.v1";

export function welcomeTourKey(uid?: string | null): string {
  return uid ? `${KEY}:${uid}` : KEY;
}

export function hasCompletedWelcomeTour(uid?: string | null): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    if (uid && localStorage.getItem(welcomeTourKey(uid)) === "done") return true;
    // Older device-only flag, if any, should not hide a different user's tour.
    return !uid && localStorage.getItem(KEY) === "done";
  } catch {
    return false;
  }
}

export function markWelcomeTourDone(uid?: string | null) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(welcomeTourKey(uid), "done");
  } catch {
    /* private mode: lasts for this session only */
  }
}

/** Re-open the welcome from Settings. */
export function replayWelcomeTour() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WELCOME_TOUR_EVENT));
}

/** Ask the rotary dial to open or close without changing Labs prefs. */
export function requestWelcomeTourDial(open: boolean) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(WELCOME_TOUR_DIAL_EVENT, { detail: { open } }));
}
