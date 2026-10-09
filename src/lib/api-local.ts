/**
 * On-device answers for every Fashion Sense `/api/*` route — Genesis.
 *
 * The iOS app ships a static export with no server, and Genesis is approved
 * as on-device only, so these run in the page on every build: photos are
 * decoded with a canvas here and never posted anywhere. `localApi` must not
 * call `fetch` (scripts/test-genesis.mjs asserts this).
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
import { assertTextOnlyBody, genesisApiBase } from "@/lib/genesis/network";
import { GENESIS_NAME, GENESIS_ON_DEVICE, GENESIS_PROVIDER, isGenesisNetworkRoute, isGenesisRoute } from "@/lib/genesis/persona";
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

/** True when this path must be answered in the page (never over the network). */
export function answersOnDevice(path: string): boolean {
  if (isGenesisNetworkRoute(path)) return false;
  return STATIC_BUILD || (GENESIS_ON_DEVICE && isGenesisRoute(path));
}

/**
 * `fetch` for `/api/*`. Fashion Sense routes are always answered on-device; in
 * the bundled app build everything is, except the opt-in Genesis conversation
 * (`/api/genesis/chat`, `/api/genesis/token`), which goes to the hosted proxy
 * as text after assertTextOnlyBody. Only those and non-AI web routes hit the network.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (isGenesisNetworkRoute(path)) {
    // The Genesis conversation (opt-in): text only, to the hosted proxy. Never photos.
    if (init.body != null && typeof init.body !== "string") throw new Error("Genesis requests must be JSON text");
    let parsed: unknown = {};
    try {
      parsed = init.body ? JSON.parse(init.body as string) : {};
    } catch {
      throw new Error("Genesis requests must be JSON text");
    }
    assertTextOnlyBody(parsed, path);
    return fetch(genesisApiBase() + path, {
      ...init,
      method: init.method || "POST",
      headers: { "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) },
    });
  }
  if (!answersOnDevice(path)) return fetch(path, init);
  let body: Body = {};
  try {
    body = typeof init.body === "string" ? (JSON.parse(init.body) as Body) : {};
  } catch {
    body = {};
  }
  const out = await localApi(path, body);
  return new Response(JSON.stringify(out.json), {
    status: out.status,
    headers: { "Content-Type": "application/json" },
  });
}
