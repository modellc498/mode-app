/**
 * Product switches for what ships.
 *
 * GENESIS_UI_ENABLED: the Genesis persona UI (Genesis tab in the dial, the live Genesis face in
 * Fashion Sense / Digitize, and "Genesis" naming in copy). Off for the current TestFlight build:
 * Alexander asked to wait on Genesis. Fashion Sense itself (on-device Scan, Digitize, Aura,
 * Alchemy, matching) keeps working and is named plain "Fashion Sense". Flip to true to bring
 * Genesis back exactly as Oracle built it.
 */
export const GENESIS_UI_ENABLED = true;

/**
 * TILE_HOME_ENABLED: "concept D" home. The app opens on three giant full-width tiles per page
 * (Feed, Explore, Genesis AI / Create, Inbox, Profile) that ARE the tabs, with a gold back button
 * on every opened screen. The left dial / bottom nav is not rendered in this mode.
 * Revert: set NEXT_PUBLIC_TILE_HOME=0 at build time, flip the default below to false, or just
 * don't merge the `tile-home` branch. Everything else (dial, swipe tabs) is untouched when off.
 */
export const TILE_HOME_ENABLED = process.env.NEXT_PUBLIC_TILE_HOME !== "0";
