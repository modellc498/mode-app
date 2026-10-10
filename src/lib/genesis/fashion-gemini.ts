/**
 * Fashion Sense on Google Gemini (Firebase AI Logic). Same prompts and result
 * shapes as the web /api/gemini/* routes, run from the app. Photos are sent to
 * Gemini. Any failure throws; apiFetch then falls back to the on-device answer.
 */
import { fallbackPalette } from "@/lib/color-scan";
import { computeAura, closetAlchemyLook, localAlchemy, localOutfitMatchAdvanced, sonicById, withLookColor } from "@/lib/fashion-engine";
import { geminiGenerate, type GeminiImage } from "@/lib/genesis/gemini-client";
import { isMediaRef, resolveMediaUrl } from "@/lib/media-store";
import { shopSearchUrl } from "@/lib/genesis/shop";
import type { AlchemyResult, AuraScore, ClimateEstimate, ClosetItem, DigitizeResult, OutfitMatchResult, Post, SonicVibeId } from "@/lib/types";

export const GEMINI_PROVIDER = "gemini" as const;
const tag = { provider: GEMINI_PROVIDER, onDevice: false, stub: false } as const;
type Body = Record<string, unknown>;

export function parseJsonLoose<T>(text: string): T {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return JSON.parse(fence ? fence[1] : trimmed) as T;
}

/** data: URL, blob:, mode-media: or same-origin URL -> base64 image for Gemini. */
export async function imageForGemini(src: string): Promise<GeminiImage> {
  const m = src.match(/^data:([^;]+);base64,(.*)$/);
  if (m) return { mimeType: m[1], data: m[2] };
  let url = src;
  if (isMediaRef(src)) url = await resolveMediaUrl(src);
  const blob = await (await fetch(url)).blob();
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { mimeType: blob.type || "image/jpeg", data: btoa(s) };
}

const closetJson = (closet: ClosetItem[]) =>
  JSON.stringify(closet.map((c) => ({ id: c.id, name: c.name, hex: c.dominantHexCode, material: c.materialComposition, category: c.itemCategory })));
const isHex = (h: unknown): h is string => typeof h === "string" && /^#?[0-9a-fA-F]{6}$/.test(h);
const hex = (h: string) => (h.startsWith("#") ? h : `#${h}`).toUpperCase();

export async function geminiFashion(route: string, body: Body): Promise<unknown> {
  switch (route) {
    case "/api/gemini/scan": {
      const b = body as { imageUrl?: string; seed?: string[]; lookHex?: string };
      if (!b.imageUrl) throw new Error("imageUrl required");
      const image = await imageForGemini(b.imageUrl);
      const text = await geminiGenerate(
        `You are MODE Color Scanner. Given this fashion photo, return 4 to 6 dominant/accent hex codes as worn cloth — not background.
Known seed: ${JSON.stringify(fallbackPalette(b.seed, b.lookHex))}
Return STRICT JSON: {"hexes":["#RRGGBB",...]}`,
        { image, json: true },
      );
      const hexes = (parseJsonLoose<{ hexes?: unknown[] }>(text).hexes ?? []).filter(isHex).map(hex);
      if (hexes.length < 3) throw new Error("Gemini scan returned too few colours");
      return { hexes, colors: hexes.map((h) => ({ hex: h })), ...tag };
    }
    case "/api/gemini/digitize": {
      const b = body as { imageBase64?: string; mimeType?: string };
      if (!b.imageBase64) throw new Error("imageBase64 required");
      const raw = b.imageBase64.replace(/^data:([^;]+);base64,/, "");
      const mimeType = b.imageBase64.match(/^data:([^;]+);/)?.[1] || b.mimeType || "image/jpeg";
      const text = await geminiGenerate(
        `Analyze this single garment photo. Ignore background, body, and props. Return STRICT JSON only with this exact shape:
{"dominantHexCode":"#RRGGBB","materialComposition":"short material description","itemCategory":"garment category"}
dominantHexCode must be a valid 6-digit hex. Be specific about fiber/finish in materialComposition.`,
        { image: { data: raw, mimeType }, json: true },
      );
      const p = parseJsonLoose<Partial<DigitizeResult>>(text);
      if (!isHex(p.dominantHexCode) || !p.itemCategory) throw new Error("Gemini digitize returned no garment");
      return { ...p, dominantHexCode: hex(p.dominantHexCode), ...tag };
    }
    case "/api/lens": {
      const b = body as { itemCategory?: string; dominantHexCode?: string; materialComposition?: string };
      const text = await geminiGenerate(
        `You are MODE's shopping lens. Write one short retail search query (max 8 words, colour name not hex) for a similar piece.
Garment: ${JSON.stringify({ category: b.itemCategory, hex: b.dominantHexCode, material: b.materialComposition })}
Return STRICT JSON: {"query":"..."}`,
        { json: true },
      );
      const q = String(parseJsonLoose<{ query?: string }>(text).query || "").trim().slice(0, 120);
      if (!q) throw new Error("Gemini lens returned no query");
      return {
        sourcingUrl: shopSearchUrl({ category: q, hex: b.dominantHexCode, material: "" }),
        query: q,
        textOnly: true,
        ...tag,
      };
    }
    case "/api/gemini/aura": {
      const b = body as { post: Post; closet?: ClosetItem[]; viewerId: string };
      const post = await withLookColor(b.post);
      const closet = b.closet ?? [];
      const fallback = computeAura(post, closet, b.viewerId);
      const text = await geminiGenerate(
        `You are MODE Aura Match. Score 0-100 how the VIEWER's closet would complete THIS post's look using color theory and material affinity.
Post: ${JSON.stringify({ caption: post.caption, lookHex: post.lookHex, lookMaterial: post.lookMaterial, lookCategory: post.lookCategory, shoppable: post.shoppable })}
Closet: ${closetJson(closet)}
Heuristic score is ${fallback.score}. Refine it. Return STRICT JSON:
{"score":0-100,"reasons":["...","..."],"complete":[{"itemId":"...","reason":"..."}],"clash":[{"itemId":"...","reason":"..."}]}
Use only closet ids.`,
        { json: true },
      );
      const p = parseJsonLoose<{ score?: number; reasons?: string[]; complete?: { itemId?: string; reason?: string }[]; clash?: { itemId?: string; reason?: string }[] }>(text);
      const byId = new Map(closet.map((c) => [c.id, c]));
      const pairs = (rows: { itemId?: string; reason?: string }[] | undefined, fb: AuraScore["complete"]) =>
        !rows?.length
          ? fb
          : rows
              .map((r) => {
                const it = byId.get(r.itemId || "");
                return it ? { itemId: it.id, name: it.name, imageUrl: it.imageUrl, hex: it.dominantHexCode, reason: r.reason || "" } : null;
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x));
      return {
        ...fallback,
        score: typeof p.score === "number" ? Math.max(0, Math.min(100, Math.round(p.score))) : fallback.score,
        reasons: p.reasons?.length ? p.reasons : fallback.reasons,
        complete: pairs(p.complete, fallback.complete),
        clash: pairs(p.clash, fallback.clash),
        lookHex: post.lookHex,
        ...tag,
      };
    }
    case "/api/gemini/alchemy": {
      const b = body as { post?: Post | null; closet?: ClosetItem[]; occasion?: string; season?: string; selectedIds?: string[] };
      const closet = b.closet ?? [];
      const post = b.post ? await withLookColor(b.post) : null;
      const fallback = post ? localAlchemy(post, closet) : closetAlchemyLook(closet, b.occasion || "atelier", b.season || "now", b.selectedIds);
      const text = await geminiGenerate(
        `You are MODE Closet Alchemy. Recreate the seen look using ONLY owned closet pieces. List gaps with sourcing search queries.
Look: ${JSON.stringify(post ? { caption: post.caption, lookHex: post.lookHex, lookMaterial: post.lookMaterial, lookCategory: post.lookCategory } : { occasion: b.occasion || "atelier", season: b.season || "now", selectedIds: b.selectedIds ?? [] })}
Closet: ${closetJson(closet)}
Return STRICT JSON:
{"description":"...","items":[{"id":"closet id","role":"top|bottom|shoe|access|outer|dress","reason":"..."}],"gaps":[{"role":"...","note":"...","sourcingUrl":"https://www.net-a-porter.com/en-us/shop/search?q=..."}]}
Only owned ids in items.`,
        { json: true },
      );
      const p = parseJsonLoose<AlchemyResult>(text);
      if (!p.description || !Array.isArray(p.items)) throw new Error("Gemini alchemy returned no look");
      const owned = new Set(closet.map((c) => c.id));
      return { ...fallback, ...p, items: p.items.filter((i) => owned.has((i as { id: string }).id)), ...tag };
    }
    case "/api/gemini/outfit": {
      const b = body as { items?: ClosetItem[]; selectedId?: string; selectedIds?: string[]; prompt?: string; climate?: ClimateEstimate | null; sonicVibe?: SonicVibeId | string | null };
      const items = b.items ?? [];
      const ids = b.selectedIds?.length ? b.selectedIds : b.selectedId ? [b.selectedId] : [];
      const selected = ids.map((id) => items.find((i) => i.id === id)).filter((x): x is ClosetItem => Boolean(x));
      const anchors = selected.length ? selected : items[0] ? [items[0]] : [];
      if (!anchors.length) throw new Error("No closet items");
      const sonic = b.sonicVibe ? sonicById(b.sonicVibe) : null;
      const fallback = localOutfitMatchAdvanced(items, anchors, b.prompt || "Casual look", b.climate, sonic);
      const catalog = items.map((i) => ({ id: i.id, name: i.name, dominantHexCode: i.dominantHexCode, materialComposition: i.materialComposition, itemCategory: i.itemCategory }));
      const text = await geminiGenerate(
        `You are MODE, a luxury fashion stylist. Using color theory and material pairing, build scored outfit alternatives.
User prompt: ${JSON.stringify(b.prompt || "Casual look")}
Anchor item ids: ${JSON.stringify(anchors.map((a) => a.id))}
Climate: ${JSON.stringify(b.climate ?? null)}
Sonic palette: ${JSON.stringify(sonic)}
Closet JSON: ${JSON.stringify(catalog)}
Return STRICT JSON only:
{"description":"2-4 sentence editorial styling note","score":0-100,"weaveIndex":"cool|balanced|cocoon","climateBand":"hot|mild|cool|cold","climateNote":"one line","sonicNote":"one line or omit","items":[{"id":"closet item id","role":"Anchor|Support|Accent|Layer","reason":"one sentence"}],"alternatives":[{"score":0-100,"title":"short","description":"one line","items":[{"id":"id","role":"role","reason":"reason"}]}]}
Only use ids from the closet. Include the anchors. 3 alternatives with different color strategies. 3 to 5 items each.`,
        { json: true },
      );
      const p = parseJsonLoose<OutfitMatchResult>(text);
      if (!p.description || !Array.isArray(p.items)) throw new Error("Gemini outfit returned no look");
      return { ...fallback, ...p, alternatives: p.alternatives?.length ? p.alternatives : fallback.alternatives, ...tag };
    }
    default:
      throw new Error(`No Gemini handler for ${route}`);
  }
}
