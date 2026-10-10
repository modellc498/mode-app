/**
 * Fashion Sense `/api/*` routes (Scan, Digitize, Aura, Alchemy, outfit
 * matching, lens). They are answered by Google Gemini through Firebase AI
 * Logic (src/lib/genesis/fashion-gemini.ts); photos are sent to Gemini.
 * `localApi` is the on-device fallback used when the phone is offline or
 * Gemini fails. It must not call `fetch` (scripts/test-genesis.mjs asserts this).
 */
import { fallbackPalette, scanImageColors } from "@/lib/color-scan";
import {
  closetAlchemyLook,
  computeAura,
  localAlchemy,
  localOutfitMatchAdvanced,
  sonicById,
  withLookColor,
} from "@/lib/fashion-engine";
import { genesisDigitize } from "@/lib/genesis/digitize";
import { geminiFashion } from "@/lib/genesis/fashion-gemini";
import { geminiAvailable } from "@/lib/genesis/gemini-client";
import { GENESIS_NAME, GENESIS_PROVIDER, isGenesisRoute } from "@/lib/genesis/persona";
import { STATIC_BUILD } from "@/lib/genesis/privacy";
import { shopSearchUrl } from "@/lib/genesis/shop";
import type { ClimateEstimate, ClosetItem, Post, SonicVibeId } from "@/lib/types";

/** True in the bundled (static export) build used by the native app. */
export { STATIC_BUILD };

/** Text-only retailer search for a garment (no image). */
export function lensSearchUrl(category: string, hex: string, material: string): string {
  return shopSearchUrl({ category, hex, material });
}

type Out = { status: number; json: unknown };
type Body = Record<string, unknown>;

const tag = { provider: GENESIS_PROVIDER, onDevice: true, stub: false } as const;

/** Route-for-route on-device answers. Unknown paths get a 404 JSON body. */
export async function localApi(path: string, body: Body): Promise<Out> {
  const route = path.split("?")[0].replace(/\/+$/, "");
  try {
    switch (route) {
      case "/api/gemini/scan": {
        const b = body as { imageUrl?: string; seed?: string[]; lookHex?: string };
        const colors = b.imageUrl ? await scanImageColors(b.imageUrl, 5) : [];
        if (colors.length >= 3) {
          return { status: 200, json: { hexes: colors.map((c) => c.hex), colors, ...tag } };
        }
        // Photo unreadable here: seed palette, clearly flagged as a fallback.
        return { status: 200, json: { hexes: fallbackPalette(b.seed, b.lookHex), ...tag, fallback: true } };
      }
      case "/api/gemini/digitize": {
        const b = body as { imageBase64?: string };
        if (!b.imageBase64) return { status: 400, json: { error: "imageBase64 required" } };
        return { status: 200, json: await genesisDigitize(b.imageBase64) };
      }
      case "/api/lens": {
        const b = body as { itemCategory?: string; dominantHexCode?: string; materialComposition?: string };
        return {
          status: 200,
          json: {
            sourcingUrl: lensSearchUrl(b.itemCategory || "", b.dominantHexCode || "", b.materialComposition || ""),
            textOnly: true,
            ...tag,
          },
        };
      }
      case "/api/gemini/aura": {
        const b = body as { post: Post; closet?: ClosetItem[]; viewerId: string };
        const post = await withLookColor(b.post);
        return { status: 200, json: { ...computeAura(post, b.closet ?? [], b.viewerId), lookHex: post.lookHex, ...tag } };
      }
      case "/api/gemini/alchemy": {
        const b = body as { post?: Post | null; closet?: ClosetItem[]; occasion?: string; season?: string; selectedIds?: string[] };
        const out = b.post
          ? localAlchemy(await withLookColor(b.post), b.closet ?? [])
          : closetAlchemyLook(b.closet ?? [], b.occasion || "atelier", b.season || "now", b.selectedIds);
        return { status: 200, json: { ...out, ...tag } };
      }
      case "/api/gemini/outfit": {
        const b = body as {
          items?: ClosetItem[];
          selectedId?: string;
          selectedIds?: string[];
          prompt?: string;
          climate?: ClimateEstimate | null;
          sonicVibe?: SonicVibeId | string | null;
        };
        const items = b.items ?? [];
        const ids = b.selectedIds?.length ? b.selectedIds : b.selectedId ? [b.selectedId] : [];
        const selected = ids.map((id) => items.find((i) => i.id === id)).filter((x): x is ClosetItem => Boolean(x));
        const anchors = selected.length ? selected : items[0] ? [items[0]] : [];
        if (!anchors.length) return { status: 400, json: { error: "No closet items" } };
        const sonic = b.sonicVibe ? sonicById(b.sonicVibe) : null;
        return {
          status: 200,
          json: { ...localOutfitMatchAdvanced(items, anchors, b.prompt || "Casual look", b.climate, sonic), ...tag },
        };
      }
      default:
        return { status: 404, json: { error: `No on-device handler for ${route}` } };
    }
  } catch (err) {
    return { status: 500, json: { error: err instanceof Error ? err.message : `${GENESIS_NAME} could not finish on-device` } };
  }
}

/** True when this path is answered by the app itself (Gemini, or the on-device fallback), not a server route. */
export function answersOnDevice(path: string): boolean {
  return STATIC_BUILD || isGenesisRoute(path);
}

function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * Fashion Sense answer: Gemini first; on-device fallback (flagged
 * `fallback: true`) when offline, not configured, or Gemini fails.
 */
export async function fashionSense(path: string, body: Body): Promise<Out> {
  const route = path.split("?")[0].replace(/\/+$/, "");
  if (isGenesisRoute(route) && !offline() && geminiAvailable()) {
    try {
      return { status: 200, json: await geminiFashion(route, body) };
    } catch (err) {
      const out = await localApi(route, body);
      return out.status === 200 && out.json && typeof out.json === "object"
        ? { status: 200, json: { ...(out.json as object), fallback: true, geminiError: err instanceof Error ? err.message : "failed" } }
        : out;
    }
  }
  const out = await localApi(route, body);
  return out.status === 200 && out.json && typeof out.json === "object" && isGenesisRoute(route)
    ? { status: 200, json: { ...(out.json as object), fallback: true } }
    : out;
}

/**
 * `fetch` for `/api/*`. Fashion Sense routes go to Gemini (Firebase AI Logic)
 * with the on-device fallback; in the bundled app build every route is
 * answered here (there is no server).
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!answersOnDevice(path)) return fetch(path, init);
  let body: Body = {};
  try {
    body = typeof init.body === "string" ? (JSON.parse(init.body) as Body) : {};
  } catch {
    body = {};
  }
  const out = await fashionSense(path, body);
  return new Response(JSON.stringify(out.json), {
    status: out.status,
    headers: { "Content-Type": "application/json" },
  });
}
