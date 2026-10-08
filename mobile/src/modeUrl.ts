import Constants from "expo-constants";

/** Next.js `npm run dev` default from the repo root. */
export const LOCAL_MODE_URL = "http://localhost:43123";

const PLACEHOLDER = /REPLACE_WITH/i;
const LOOPBACK = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?/i;

type Extra = {
  modeUrl?: string;
};

function extraModeUrl(): string {
  const extra = (Constants.expoConfig?.extra ?? {}) as Extra;
  return typeof extra.modeUrl === "string" ? extra.modeUrl.trim() : "";
}

function firstRealUrl(...candidates: Array<string | undefined>): string | null {
  for (const raw of candidates) {
    const value = raw?.trim();
    if (value && !PLACEHOLDER.test(value)) {
      return value;
    }
  }
  return null;
}

/**
 * Resolution order:
 * 1. `EXPO_PUBLIC_MODE_URL` (EAS env / `.env`)
 * 2. `expo.extra.modeUrl` in app.json
 * 3. Local Next.js fallback (`http://localhost:43123`)
 */
export function getModeUrl(): string {
  return (
    firstRealUrl(process.env.EXPO_PUBLIC_MODE_URL, extraModeUrl()) ??
    LOCAL_MODE_URL
  );
}

export function isLoopbackModeUrl(url: string): boolean {
  return LOOPBACK.test(url);
}

/**
 * Where the WebView content comes from (`EXPO_PUBLIC_MODE_SOURCE`):
 * - "bundle": only the site bundled into the binary (store builds).
 * - "remote": always the hosted URL from getModeUrl().
 * - "auto" (default): the bundle when present, else the hosted URL.
 */
export function getWebSource(): "bundle" | "remote" | "auto" {
  const raw = process.env.EXPO_PUBLIC_MODE_SOURCE?.trim().toLowerCase();
  return raw === "bundle" || raw === "remote" ? raw : "auto";
}
