/**
 * Genesis — MODE's in-app stylist. "Fashion Sense" is what Genesis does:
 * Scan, Digitize, Aura, Alchemy, outfit matching and shop lookups are all
 * Fashion Sense flows.
 *
 * Privacy contract (approved build, Oct 2026): Genesis runs ON DEVICE.
 * Photos are read in the page (canvas pixels) and never posted anywhere.
 * There is no hosted model behind these features; flipping that on is a
 * separate, explicit opt-in that does not exist yet.
 */

export const GENESIS_NAME = "Genesis";
export const FASHION_SENSE = "Fashion Sense";
/** Header lockup, e.g. above Digitize / Scan. */
export const GENESIS_LOCKUP = `${GENESIS_NAME} · ${FASHION_SENSE}`;
export const GENESIS_PRIVACY_LINE = "On-device · photos stay on your phone";
export const GENESIS_GUESS_LINE = "Genesis guess — tap to fix";

/** Provider tag returned by every on-device answer. */
export const GENESIS_PROVIDER = "genesis-local" as const;

/**
 * Genesis is on-device only. When true, every Fashion Sense `/api/*` call is
 * answered in the page by `localApi` — on the web build as well as the
 * bundled iOS build — so no photo or closet data reaches a server for AI.
 */
export const GENESIS_ON_DEVICE = true;

/** `/api/*` routes that are Genesis (Fashion Sense) work. */
export function isGenesisRoute(path: string): boolean {
  const route = path.split("?")[0].replace(/\/+$/, "");
  return route.startsWith("/api/gemini/") || route === "/api/lens";
}
