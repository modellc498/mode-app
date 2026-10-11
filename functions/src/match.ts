import type { AffiliateProvider, ProductCandidate } from "./providers/types";

export interface DetectedPiece { id: string; category: string; query: string; brandText?: string; color?: string; material?: string }
export interface ProductMatch extends Omit<ProductCandidate, "eligible"> { match: "exact" | "similar" }
export interface PieceMatches { pieceId: string; query: string; matches: ProductMatch[]; searchAvailable: boolean }

const norm = (s = "") => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/**
 * "exact" only when the brand/logo text Genesis read on the photo matches the product brand. Everything else
 * is labeled "similar" - MODE never claims an exact match it can't support.
 */
export function labelMatch(p: ProductCandidate, piece: DetectedPiece): "exact" | "similar" {
  const b = norm(piece.brandText);
  return b.length >= 3 && (norm(p.brand) === b || norm(p.brand).includes(b) || b.includes(norm(p.brand) || "\u0000")) ? "exact" : "similar";
}

/** Top 3 affiliate-eligible products per piece. Non-eligible merchants are dropped (they can't be tracked). */
export async function matchPieces(provider: AffiliateProvider, pieces: DetectedPiece[], limit = 3): Promise<PieceMatches[]> {
  const out: PieceMatches[] = [];
  for (const piece of pieces.slice(0, 8)) {
    const query = String(piece.query || piece.category).slice(0, 120);
    if (!provider.searchProducts) { out.push({ pieceId: piece.id, query, matches: [], searchAvailable: false }); continue; }
    let cands: ProductCandidate[] = [];
    try { cands = await provider.searchProducts(query, { brand: piece.brandText, limit: 10 }); } catch { cands = []; }
    const matches = cands
      .filter((c) => c.eligible && /^https:\/\//.test(c.url))
      .map(({ eligible: _e, ...c }) => ({ ...c, match: labelMatch({ ...c, eligible: true }, piece) }))
      .sort((a, b) => (a.match === b.match ? 0 : a.match === "exact" ? -1 : 1))
      .slice(0, limit);
    out.push({ pieceId: piece.id, query, matches, searchAvailable: true });
  }
  return out;
}
