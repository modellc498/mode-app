import type { ModeUser } from "./types";
import { DEMO_USER_ID } from "./constants";
import { DEMO_PROFILE } from "./seed-data";

/**
 * Owner-only Investor demo. When on, the app swaps to the local demo data layer (seeded sample
 * feed, stories, creators, Fashion Sense, shop tags, earnings) and shows the owner as the demo
 * creator. Nothing in this mode touches Firestore or Cloud Functions: every read/write goes to the
 * on-device demo mirror. Only the accounts below ever see the switch.
 */
export const OWNER_EMAILS = ["modellc498@gmail.com", "awomack498@gmail.com"];
/** Optional extra uids, comma-separated, set at build time. */
const OWNER_UIDS = (process.env.NEXT_PUBLIC_MODE_OWNER_UIDS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const KEY = "mode-investor-demo";

export function isOwnerAccount(u: ModeUser | null | undefined): boolean {
  if (!u || u.uid === DEMO_USER_ID) return false;
  if (OWNER_UIDS.includes(u.uid)) return true;
  const email = u.email?.toLowerCase();
  return Boolean(email && u.emailVerified && OWNER_EMAILS.includes(email));
}

export function investorDemoOn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Persist the choice and restart the app shell so every layer re-binds cleanly. */
export function setInvestorDemo(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
    sessionStorage.setItem("mode-splash-done", "1");
  } catch {
    /* storage unavailable */
  }
  window.location.reload();
}

export function investorDemoUser(): ModeUser {
  return {
    uid: DEMO_USER_ID,
    email: null,
    displayName: DEMO_PROFILE.displayName,
    photoURL: DEMO_PROFILE.photoURL,
    emailVerified: true,
    provider: "demo",
  };
}
