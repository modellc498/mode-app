import { hexToRgb, rgbToHsl } from "./utils";
import type { ClosetItem, OutfitMatchResult } from "./types";

function hueDist(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function scorePair(a: ClosetItem, b: ClosetItem): number {
  const ca = hexToRgb(a.dominantHexCode);
  const cb = hexToRgb(b.dominantHexCode);
  if (!ca || !cb) return 0.2;
  const ha = rgbToHsl(ca.r, ca.g, ca.b);
  const hb = rgbToHsl(cb.r, cb.g, cb.b);
  const hd = hueDist(ha.h, hb.h);
  let score = 0;
  if (hd < 25) score += 0.55; // analogous
  else if (Math.abs(hd - 180) < 25) score += 0.7; // complementary
  else if (Math.abs(hd - 120) < 25) score += 0.6; // triadic
  else score += 0.15;
  if (ha.s < 0.12 || hb.s < 0.12) score += 0.35; // neutrals play well
  if (Math.abs(ha.l - hb.l) > 0.28) score += 0.15; // contrast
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
    description: `For a ${look.toLowerCase()}, start with the ${selected.name.toLowerCase()} (${selected.dominantHexCode}, ${selected.materialComposition.toLowerCase()}). Pair it with ${picked.map((p) => p.name.toLowerCase()).join(" and ") || "clean neutrals from the rest of the closet"} so hue, contrast, and hand-feel stay in conversation — not in competition. Keep jewelry quiet; let the ${selected.itemCategory.toLowerCase()} lead.`,
    items: [selected, ...picked].map((item, idx) => ({
      id: item.id,
      role: idx === 0 ? "Anchor" : idx === 1 ? "Support" : "Accent",
      reason:
        idx === 0
          ? `Hero piece for “${look}”. Dominant ${item.dominantHexCode} in ${item.materialComposition}.`
          : `Color-theory pairing with the anchor (${item.dominantHexCode} · ${item.materialComposition}).`,
    })),
  };
}
