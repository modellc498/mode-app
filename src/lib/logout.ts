import type { AuthLayer } from "./auth-layer";

/** Keys that survive a log out: the device's theme choice. */
const KEEP = new Set(["mode-theme-preference"]);

/**
 * Log out everywhere: Firebase signOut (+ native Google signOut via the shell bridge, done inside
 * auth.signOut), then clear the local session, demo mirror and caches. The splash is marked done
 * for this session so the app lands on the login screen, not the splash.
 */
export async function logOut(auth: AuthLayer) {
  await auth.signOut().catch(() => undefined);
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && !KEEP.has(k) && k.startsWith("mode")) localStorage.removeItem(k);
    }
    sessionStorage.clear();
    sessionStorage.setItem("mode-splash-done", "1");
    (window as Window & { __MODE_SPLASH_DONE?: boolean }).__MODE_SPLASH_DONE = true;
  } catch {
    /* storage unavailable */
  }
  try {
    if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch {
    /* no Cache Storage */
  }
}

export const LOG_OUT_CONFIRM = {
  title: "Log out of MODE?",
  message: "You'll return to the sign-in screen. Your closet and posts stay saved to your account.",
  variant: "confirm" as const,
  confirmLabel: "Log out",
};
