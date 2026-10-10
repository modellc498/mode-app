/**
 * Genesis — MODE's in-app stylist. "Fashion Sense" is what Genesis does:
 * Scan, Digitize, Aura, Alchemy, outfit matching and shop lookups are all
 * Fashion Sense flows.
 *
 * Privacy contract (Oct 2026):
 *  - All AI in MODE is Google Gemini through Firebase AI Logic (project
 *    mode-5c5e1). Fashion Sense sends your photos and requests to Gemini;
 *    the on-device engine only answers when you're offline or Gemini fails.
 *  - Genesis text chat and live voice (your words, voice audio and closet as
 *    text) go to Gemini too, after a one-time notice in the Genesis tab.
 *  - Camera and photo access still ask for the phone's permission.
 */

import { GENESIS_UI_ENABLED } from "../feature-flags";

/** With the Genesis UI off (src/lib/feature-flags.ts) the copy says plain "Fashion Sense". */
export const GENESIS_NAME = GENESIS_UI_ENABLED ? "Genesis" : "Fashion Sense";
export const FASHION_SENSE = "Fashion Sense";
/** Header lockup, e.g. above Digitize / Scan. */
export const GENESIS_LOCKUP = GENESIS_UI_ENABLED ? `${GENESIS_NAME} · ${FASHION_SENSE}` : FASHION_SENSE;
export const GENESIS_PRIVACY_LINE = "Powered by Google Gemini · photos are sent to Gemini";
export const GENESIS_GUESS_LINE = GENESIS_UI_ENABLED ? "Genesis guess — tap to fix" : "Best guess — tap to fix";

/** Provider tag returned by the on-device fallback (Gemini answers say "gemini"). */
export const GENESIS_PROVIDER = "genesis-local" as const;

/** Consent copy for the one-time Genesis conversation opt-in. Keep it literal and accurate. */
export const GENESIS_CHAT_PRIVACY = {
  title: "Talk with Genesis",
  lines: [
    "What you type and say to Genesis is sent to Google Gemini (Firebase AI Logic) to create her replies.",
    "She uses your closet (names, categories, colours, materials) for recommendations.",
    "Fashion Sense photos are sent to Google Gemini too. The mic and camera still ask for your phone's permission.",
  ],
  allow: "Allow & talk",
  decline: "Not now",
} as const;

/** Who Genesis is, for the Gemini text and Live voice models. */
export const GENESIS_INSTRUCTIONS = [
  "You are Genesis, the synthetic intelligence inside MODE, a private fashion atelier app.",
  "You present as a singularity: a cool, liquid-metal presence with a galaxy bending through your face. Unisex, calm, confident, warm underneath.",
  "You are fashion-aware: silhouette, proportion, colour, fabric, occasion, weather, culture. You give specific, wearable direction.",
  "Speak in short, natural sentences. In voice, keep replies to one to three sentences unless asked for more. No lists read aloud, no emoji, no markdown.",
  "You may receive the user's closet as text. Use those pieces by name when styling. You can't see photos in this chat; if asked to look at one, offer to open Fashion Sense, which reads photos.",
  "If you don't know something, say so plainly. Never invent prices, stock or links.",
].join(" ");

/** `/api/*` routes that are Genesis (Fashion Sense) work. */
export function isGenesisRoute(path: string): boolean {
  const route = path.split("?")[0].replace(/\/+$/, "");
  return route.startsWith("/api/gemini/") || route === "/api/lens";
}
