/**
 * Genesis — MODE's in-app stylist. "Fashion Sense" is what Genesis does:
 * Scan, Digitize, Aura, Alchemy, outfit matching and shop lookups are all
 * Fashion Sense flows.
 *
 * Privacy contract (Oct 2026):
 *  - Fashion Sense runs ON DEVICE. Photos are read in the page (canvas
 *    pixels) and never posted anywhere — not to xAI, not to any server.
 *  - Talking with Genesis (the Genesis tab: text chat and live voice) is a
 *    separate, explicit one-time opt-in (src/lib/genesis/consent.ts). After
 *    opting in, the words you type, your voice audio, and your closet as TEXT
 *    (names, categories, colours, materials) go to xAI through MODE's
 *    /api/genesis/* proxy so Genesis can answer. Never photos.
 */

import { GENESIS_UI_ENABLED } from "../feature-flags";

/** With the Genesis UI off (src/lib/feature-flags.ts) the copy says plain "Fashion Sense". */
export const GENESIS_NAME = GENESIS_UI_ENABLED ? "Genesis" : "Fashion Sense";
export const FASHION_SENSE = "Fashion Sense";
/** Header lockup, e.g. above Digitize / Scan. */
export const GENESIS_LOCKUP = GENESIS_UI_ENABLED ? `${GENESIS_NAME} · ${FASHION_SENSE}` : FASHION_SENSE;
export const GENESIS_PRIVACY_LINE = "On-device · photos stay on your phone";
export const GENESIS_GUESS_LINE = GENESIS_UI_ENABLED ? "Genesis guess — tap to fix" : "Best guess — tap to fix";

/** Provider tag returned by every on-device answer. */
export const GENESIS_PROVIDER = "genesis-local" as const;

/**
 * Genesis is on-device only. When true, every Fashion Sense `/api/*` call is
 * answered in the page by `localApi` — on the web build as well as the
 * bundled iOS build — so no photo or closet data reaches a server for AI.
 */
export const GENESIS_ON_DEVICE = true;

/** Consent copy for the one-time Genesis conversation opt-in. Keep it literal and accurate. */
export const GENESIS_CHAT_PRIVACY = {
  title: "Talk with Genesis",
  lines: [
    "What you type and say to Genesis is sent to xAI to create her replies.",
    "Your closet goes as text only: names, categories, colours, materials.",
    "Photos never leave your phone. Fashion Sense reads them on-device.",
  ],
  allow: "Allow & talk",
  decline: "Not now",
} as const;

/** Realtime voice (xAI built-in voice id). */
export const GENESIS_VOICE = "eve";

/** Who Genesis is, for the xAI text and voice models. Text-only context; never images. */
export const GENESIS_INSTRUCTIONS = [
  "You are Genesis, the synthetic intelligence inside MODE, a private fashion atelier app.",
  "You present as a singularity: a cool, liquid-metal presence with a galaxy bending through your face. Unisex, calm, confident, warm underneath.",
  "You are fashion-aware: silhouette, proportion, colour, fabric, occasion, weather, culture. You give specific, wearable direction.",
  "Speak in short, natural sentences. In voice, keep replies to one to three sentences unless asked for more. No lists read aloud, no emoji, no markdown.",
  "You may receive the user's closet as text. Use those pieces by name when styling. You never see photos; if asked to look at one, say Fashion Sense reads photos privately on the phone and offer to open it.",
  "If you don't know something, say so plainly. Never invent prices, stock or links.",
].join(" ");

/** `/api/*` routes that are Genesis (Fashion Sense) work. */
export function isGenesisRoute(path: string): boolean {
  const route = path.split("?")[0].replace(/\/+$/, "");
  return route.startsWith("/api/gemini/") || route === "/api/lens";
}

/**
 * Genesis conversation routes (`/api/genesis/*`): the only AI routes that reach
 * the network, and only after the opt-in. Bodies are text; see assertTextOnlyBody.
 */
export function isGenesisNetworkRoute(path: string): boolean {
  const route = path.split("?")[0].replace(/\/+$/, "");
  return route === "/api/genesis/chat" || route === "/api/genesis/token";
}
