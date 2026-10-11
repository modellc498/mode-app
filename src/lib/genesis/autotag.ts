/**
 * Genesis auto-tagging: Gemini (Firebase AI Logic, same path as Fashion Sense) finds each worn piece in a post
 * photo, then the server's provider adapter returns affiliate-eligible product matches. The photo goes to
 * Gemini only; the product search sends text (query/brand) only.
 */
import { geminiGenerate, type GeminiGenerate } from "@/lib/genesis/gemini-client";
import { imageForGemini, parseJsonLoose } from "@/lib/genesis/fashion-gemini";

export const AUTOTAG_CATEGORIES = ["top", "outerwear", "dress", "pants", "skirt", "shorts", "shoes", "bag", "hat", "eyewear", "jewelry", "watch", "belt", "scarf", "accessory"] as const;
export type Piece = {
  id: string; category: string; label: string; color: string; material: string; style: string;
  brandText: string; box: [number, number, number, number]; x: number; y: number; query: string; confidence: number;
};
export type Match = { id: string; name: string; brand: string; merchant: string; price: number; currency: string; url: string; imageUrl?: string; match: "exact" | "similar" };
export type PieceResult = { pieceId: string; query: string; matches: Match[]; searchAvailable: boolean };

export const AUTOTAG_PROMPT = `You are Genesis, MODE's fashion vision model. Find every clothing item and accessory the person is wearing or carrying in this photo (tops, outerwear, pants, skirts, dresses, shoes, bags, hats, eyewear, jewelry, watches, belts, scarves). Ignore background objects.
For each piece return:
- category: one of ${AUTOTAG_CATEGORIES.join(", ")}
- label: short plain name (e.g. "black leather moto jacket")
- color, material, style: short words
- brandText: any brand name, logo or label text you can actually READ on the item (OCR). Empty string if none is legible. Never guess a brand.
- box: [ymin, xmin, ymax, xmax] normalized 0-1000
- query: a concise shopping search query (brand first only if brandText is non-empty)
- confidence: 0-1
Return STRICT JSON: {"items":[{...}]} with at most 8 items, most prominent first.`;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const str = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Validate + normalize Gemini output. Pins sit at the box center, in % of the photo. */
export function parsePieces(text: string): Piece[] {
  const raw = parseJsonLoose<{ items?: unknown[] }>(text).items ?? [];
  const out: Piece[] = [];
  for (const r of raw) {
    const o = r as Record<string, unknown>;
    const b = Array.isArray(o.box) ? (o.box as unknown[]).map(Number) : [];
    if (b.length !== 4 || b.some((n) => !Number.isFinite(n))) continue;
    const [y0, x0, y1, x1] = b.map((n) => clamp(n, 0, 1000));
    if (y1 <= y0 || x1 <= x0) continue;
    const cat = str(o.category, 20).toLowerCase();
    const category = (AUTOTAG_CATEGORIES as readonly string[]).includes(cat) ? cat : "accessory";
    const label = str(o.label) || category;
    const brandText = str(o.brandText, 40);
    const conf = Number(o.confidence);
    if (Number.isFinite(conf) && conf < 0.35) continue;
    out.push({
      id: `g${out.length}`, category, label, color: str(o.color, 30), material: str(o.material, 30), style: str(o.style, 30), brandText,
      box: [y0, x0, y1, x1], x: Math.round((x0 + x1) / 20), y: Math.round((y0 + y1) / 20),
      query: str(o.query, 120) || [brandText, label].filter(Boolean).join(" "),
      confidence: Number.isFinite(conf) ? clamp(conf, 0, 1) : 0.6,
    });
    if (out.length === 8) break;
  }
  return out;
}

export async function detectPieces(image: string, gen: GeminiGenerate = geminiGenerate): Promise<Piece[]> {
  const text = await gen(AUTOTAG_PROMPT, { image: await imageForGemini(image), json: true });
  return parsePieces(text);
}

/** Fallback when no product search is available: a web search for the Gemini-built query, so the user can paste a link. */
export function searchLinkFor(p: Piece): string {
  return `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(p.query)}`;
}

export type MatchFn = (pieces: Pick<Piece, "id" | "category" | "query" | "brandText" | "color" | "material">[]) => Promise<PieceResult[]>;

/** Server product match (callable `matchProducts`). No server -> every piece falls back to search + paste. */
export const callableMatch: MatchFn = async (pieces) => {
  const { getFirebase } = await import("@/lib/firebase");
  const fb = getFirebase();
  if (!fb) return pieces.map((p) => ({ pieceId: p.id, query: p.query, matches: [], searchAvailable: false }));
  try {
    const { getFunctions, httpsCallable } = await import("firebase/functions");
    const fn = httpsCallable<{ pieces: typeof pieces }, { results: PieceResult[] }>(getFunctions(fb.app, "us-central1"), "matchProducts");
    return (await fn({ pieces })).data.results;
  } catch {
    return pieces.map((p) => ({ pieceId: p.id, query: p.query, matches: [], searchAvailable: false }));
  }
};

export async function autoTag(image: string, deps: { gen?: GeminiGenerate; match?: MatchFn } = {}) {
  const pieces = await detectPieces(image, deps.gen);
  const results = pieces.length
    ? await (deps.match ?? callableMatch)(pieces.map(({ id, category, query, brandText, color, material }) => ({ id, category, query, brandText, color, material })))
    : [];
  const byId = new Map(results.map((r) => [r.pieceId, r]));
  return pieces.map((p) => ({ piece: p, result: byId.get(p.id) ?? { pieceId: p.id, query: p.query, matches: [], searchAvailable: false } }));
}
