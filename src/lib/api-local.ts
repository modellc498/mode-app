/**
 * On-device versions of the /api routes.
 *
 * The iOS app ships a static export of this site inside the app bundle, so
 * there is no Next.js server to answer `/api/*`. These are the same
 * fallbacks the routes return when no GEMINI_API_KEY is configured
 * (`stub: true`), computed in the page instead.
 */
import { fallbackPalette } from "@/lib/color-scan";
import {
  closetAlchemyLook,
  computeAura,
  localAlchemy,
  localOutfitMatchAdvanced,
  sonicById,
} from "@/lib/fashion-engine";
import type { ClimateEstimate, ClosetItem, DigitizeResult, Post, SonicVibeId } from "@/lib/types";

/** True in the bundled (static export) build used by the native app. */
export const STATIC_BUILD = process.env.NEXT_PUBLIC_MODE_STATIC === "1";

function slug(s: string) {
  return encodeURIComponent(s.replace(/\s+/g, " ").trim());
}

export function lensStubUrl(category: string, hex: string, material: string): string {
  const q = `${category} ${material} ${hex}`.trim();
  const partners = [
    `https://www.net-a-porter.com/en-us/shop/search?q=${slug(q)}`,
    `https://www.farfetch.com/shopping/search/items.aspx?q=${slug(q)}`,
    `https://www.ssense.com/en-us/search?q=${slug(q)}`,
    `https://www.matchesfashion.com/us/search?q=${slug(q)}`,
    `https://www.shopbop.com/search?q=${slug(q)}`,
    `https://rstyle.me/+MODE?q=${slug(q)}`,
  ];
  const i = Math.abs(q.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % partners.length;
  return partners[i];
}

const DIGITIZE_PALETTES: DigitizeResult[] = [
  { dominantHexCode: "#1E4DB7", materialComposition: "Compact cotton twill", itemCategory: "Tailored jacket" },
  { dominantHexCode: "#2EC4B6", materialComposition: "Silk-satin", itemCategory: "Blouse" },
  { dominantHexCode: "#E8B84A", materialComposition: "Brushed wool", itemCategory: "Coat" },
  { dominantHexCode: "#F26A3A", materialComposition: "Nappa leather", itemCategory: "Accessory" },
  { dominantHexCode: "#E23E8C", materialComposition: "Crepe de chine", itemCategory: "Dress" },
  { dominantHexCode: "#2A2A2C", materialComposition: "Merino wool", itemCategory: "Knitwear" },
];

export function stubDigitize(): DigitizeResult {
  return DIGITIZE_PALETTES[Math.floor(Math.random() * DIGITIZE_PALETTES.length)];
}

type Out = { status: number; json: unknown };
type Body = Record<string, unknown>;

/** Route-for-route local answers. Unknown paths get a 404 JSON body. */
export function localApi(path: string, body: Body): Out {
  const route = path.split("?")[0].replace(/\/+$/, "");
  try {
    switch (route) {
      case "/api/gemini/scan": {
        const b = body as { seed?: string[]; lookHex?: string };
        return { status: 200, json: { hexes: fallbackPalette(b.seed, b.lookHex), stub: true } };
      }
      case "/api/gemini/digitize": {
        if (!body.imageBase64) return { status: 400, json: { error: "imageBase64 required" } };
        return { status: 200, json: { ...stubDigitize(), stub: true } };
      }
      case "/api/lens": {
        const b = body as { itemCategory?: string; dominantHexCode?: string; materialComposition?: string };
        return {
          status: 200,
          json: {
            sourcingUrl: lensStubUrl(b.itemCategory || "fashion item", b.dominantHexCode || "#111111", b.materialComposition || "unknown"),
            provider: "simulated-google-lens",
            stub: true,
          },
        };
      }
      case "/api/gemini/aura": {
        const b = body as { post: Post; closet?: ClosetItem[]; viewerId: string };
        return { status: 200, json: { ...computeAura(b.post, b.closet ?? [], b.viewerId), stub: true } };
      }
      case "/api/gemini/alchemy": {
        const b = body as { post?: Post | null; closet?: ClosetItem[]; occasion?: string; season?: string; selectedIds?: string[] };
        const out = b.post
          ? localAlchemy(b.post, b.closet ?? [])
          : closetAlchemyLook(b.closet ?? [], b.occasion || "atelier", b.season || "now", b.selectedIds);
        return { status: 200, json: { ...out, stub: true } };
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
          json: { ...localOutfitMatchAdvanced(items, anchors, b.prompt || "Casual look", b.climate, sonic), stub: true },
        };
      }
      default:
        return { status: 404, json: { error: `No on-device handler for ${route}` } };
    }
  } catch (err) {
    return { status: 500, json: { error: err instanceof Error ? err.message : "Local engine failed" } };
  }
}

/**
 * `fetch` for `/api/*`. On the web it hits the Next.js route; in the bundled
 * app build it answers on-device with the same JSON shape.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!STATIC_BUILD) return fetch(path, init);
  let body: Body = {};
  try {
    body = typeof init.body === "string" ? (JSON.parse(init.body) as Body) : {};
  } catch {
    body = {};
  }
  const out = localApi(path, body);
  return new Response(JSON.stringify(out.json), {
    status: out.status,
    headers: { "Content-Type": "application/json" },
  });
}
