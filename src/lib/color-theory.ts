import { GENESIS_NAME } from "./genesis/persona";
import { relate, explainRelation } from "./genesis/explain";
import { hexToLab } from "./genesis/color";
import type { ClosetItem, OutfitMatchResult } from "./types";

/**
 * Pair harmony for two garments. Colour comes from Genesis' Lab/LCh reading
 * (tonal, neutral, analogous, complementary, triadic, value contrast,
 * restless); fabric pairings add a little on top. Typical range 0.2–1.25.
 */
export function scorePair(a: ClosetItem, b: ClosetItem): number {
  const la = hexToLab(a.dominantHexCode);
  const lb = hexToLab(b.dominantHexCode);
  if (!la || !lb) return 0.2;
  const r = relate(a.dominantHexCode, b.dominantHexCode);
  let score = r.harmony * 0.95;
  if (Math.abs(la.L - lb.L) > 28) score += 0.12; // value contrast reads intentional
  if (r.kind === "tonal" && Math.abs(la.L - lb.L) < 6) score -= 0.08; // identical blocks go flat
  const mats = `${a.materialComposition} ${b.materialComposition}`.toLowerCase();
  if (/silk|satin/.test(mats) && /wool|cashmere|merino/.test(mats)) score += 0.2;
  if (/leather/.test(mats) && /denim|cotton|wool/.test(mats)) score += 0.15;
  if (/linen/.test(mats) && /cotton|silk/.test(mats)) score += 0.12;
  return score;
}

export function localOutfitMatch(
  items: ClosetItem[],
  selected: ClosetItem,
  prompt: string,
): OutfitMatchResult {
  const others = items.filter((i) => i.id !== selected.id);
  const ranked = others
    .map((item) => ({ item, score: scorePair(selected, item) }))
    .sort((a, b) => b.score - a.score);
  const picked = ranked.slice(0, 3).map((r) => r.item);
  const look = prompt.trim() || "editorial everyday";
  return {
    description: `${GENESIS_NAME} builds this ${look.toLowerCase()} around the ${selected.name.toLowerCase()} (${selected.materialComposition.toLowerCase()}). ${picked.map((p) => p.name.toLowerCase()).join(" and ") || "Clean neutrals from the rest of the closet"} keep hue, contrast and hand-feel in conversation — let the ${selected.itemCategory.toLowerCase()} lead.`,
    items: [selected, ...picked].map((item, idx) => ({
      id: item.id,
      role: idx === 0 ? "Anchor" : idx === 1 ? "Support" : "Accent",
      reason:
        idx === 0
          ? `Hero piece for “${look}”.`
          : explainRelation(item.dominantHexCode, selected.dominantHexCode),
    })),
  };
}
