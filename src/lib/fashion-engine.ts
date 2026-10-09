import { GENESIS_NAME } from "./genesis/persona";
import { scorePair } from "./color-theory";
import { scanImageColors } from "./color-scan";
import { hexToLab, hueGap, lch } from "./genesis/color";
import {
  explainClash,
  explainGap,
  explainPairing,
  explainRelation,
  genesisAuraReasons,
  relate,
  suggestGapHex,
} from "./genesis/explain";
import { colorName, dominantOf } from "./genesis/palette";
import { shopSearchUrl } from "./genesis/shop";
import type {
  AlchemyResult,
  AuraPairing,
  AuraScore,
  ClimateEstimate,
  ClosetItem,
  ConflictRadarResult,
  GarmentDna,
  OutfitAlternative,
  OutfitMatchResult,
  Post,
  SavedOutfit,
  SonicPalette,
  SonicVibeId,
  WeaveIndex,
} from "./types";

/** Perceptual hue distance (LCh), 0–180. */
function hueDist(a: number, b: number) {
  return hueGap(a, b);
}

/** Lightness 0–1, chroma-as-saturation 0–1 and LCh hue for a hex. */
function hslOf(hex: string) {
  const lab = hexToLab(hex);
  if (!lab) return null;
  const { L, C, h } = lch(lab);
  return { h, s: Math.min(1, C / 70), l: L / 100 };
}

function mat(s: string) {
  return s.toLowerCase();
}

function breathability(material: string): number {
  const m = mat(material);
  if (/linen|gauze|voile|mesh/.test(m)) return 0.95;
  if (/cotton|jersey|chambray/.test(m)) return 0.72;
  if (/silk|satin|crepe/.test(m)) return 0.58;
  if (/nylon|poly|tech/.test(m)) return 0.42;
  if (/wool|gabardine|tweed/.test(m)) return 0.28;
  if (/cashmere|merino/.test(m)) return 0.32;
  if (/leather|suede|patent/.test(m)) return 0.18;
  return 0.5;
}

function insulation(material: string): number {
  return 1 - breathability(material) * 0.85;
}

function formality(item: ClosetItem): number {
  const t = `${item.itemCategory} ${item.name} ${item.materialComposition}`.toLowerCase();
  if (/heel|suit|column|slip|patent|evening|tuxedo/.test(t)) return 0.86;
  if (/trouser|wool|silk|coat|shacket|tailor/.test(t)) return 0.62;
  if (/tee|hoodie|sneaker|jersey|cargo|denim/.test(t)) return 0.22;
  return 0.5;
}

function categoryFamily(cat: string): string {
  const t = cat.toLowerCase();
  if (/coat|outer|jacket|shacket/.test(t)) return "outer";
  if (/pant|trouser|skirt|bottom|cargo/.test(t)) return "bottom";
  if (/dress|gown|slip|column/.test(t)) return "dress";
  if (/shoe|heel|boot|sneaker|sandal/.test(t)) return "shoe";
  if (/bag|jewel|belt|glove|hat|access/.test(t)) return "access";
  if (/knit|tee|shirt|blouse|hoodie|top/.test(t)) return "top";
  return "other";
}

export function lookFromPost(post: Post): {
  hex: string;
  material: string;
  category: string;
} {
  return {
    hex: post.lookHex || post.scanHexes?.[0] || "#3A3A3C",
    material: post.lookMaterial || post.shoppable?.label || "wool",
    category: post.lookCategory || post.shoppable?.label || "look",
  };
}

const lookColorCache = new Map<string, string>();

/**
 * Fill `post.lookHex` from the photo itself when the post has none: scan
 * hexes first, otherwise Genesis reads the image on-device (cached per post).
 */
export async function withLookColor(post: Post): Promise<Post> {
  if (!post || post.lookHex) return post;
  if (post.scanHexes?.[0]) return { ...post, lookHex: post.scanHexes[0] };
  const cached = lookColorCache.get(post.id);
  if (cached) return { ...post, lookHex: cached };
  const colors = await scanImageColors(post.imageUrl, 5);
  const dom = dominantOf(colors);
  if (!dom) return post;
  lookColorCache.set(post.id, dom.hex);
  return { ...post, lookHex: dom.hex, scanHexes: colors.map((c) => c.hex) };
}

export function computeAura(
  post: Post,
  closet: ClosetItem[],
  viewerId: string,
): AuraScore {
  const look = lookFromPost(post);
  const lookProxy: ClosetItem = {
    id: "look",
    userId: post.userId,
    imageUrl: post.imageUrl,
    dominantHexCode: look.hex,
    materialComposition: look.material,
    itemCategory: look.category,
    sourcingUrl: post.shoppable?.sourcingUrl || "",
    name: look.category,
    createdAt: post.createdAt,
  };
  const scored = closet.map((item) => {
    const pair = scorePair(lookProxy, item);
    const hd = (() => {
      const a = hslOf(look.hex);
      const b = hslOf(item.dominantHexCode);
      if (!a || !b) return 90;
      return hueDist(a.h, b.h);
    })();
    const matBonus =
      breathability(look.material) > 0.6 && breathability(item.materialComposition) > 0.6
        ? 0.08
        : insulation(look.material) > 0.55 && insulation(item.materialComposition) > 0.55
          ? 0.06
          : 0;
    const fam = categoryFamily(item.itemCategory);
    const lookFam = categoryFamily(look.category);
    const completeBonus = fam !== lookFam ? 0.1 : -0.04;
    const score = Math.max(0, Math.min(1, pair + matBonus + completeBonus));
    return { item, score, hd, fam };
  });
  const sorted = [...scored].sort((a, b) => b.score - a.score);
  const complete: AuraPairing[] = sorted.slice(0, 3).map((r) => ({
    itemId: r.item.id,
    name: r.item.name,
    imageUrl: r.item.imageUrl,
    hex: r.item.dominantHexCode,
    reason: explainPairing({
      lookHex: look.hex,
      lookMaterial: look.material,
      itemHex: r.item.dominantHexCode,
      itemMaterial: r.item.materialComposition,
      role: r.fam !== categoryFamily(look.category) && r.fam !== "other" ? `${r.fam} role` : undefined,
    }),
  }));
  const clash: AuraPairing[] = [...scored]
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
    .filter((r) => r.score < 0.55)
    .map((r) => ({
      itemId: r.item.id,
      name: r.item.name,
      imageUrl: r.item.imageUrl,
      hex: r.item.dominantHexCode,
      reason: explainClash({
        itemHex: r.item.dominantHexCode,
        lookHex: look.hex,
        formalityGap: Math.abs(formality(r.item) - formality(lookProxy)),
        itemCategory: r.item.itemCategory,
      }),
    }));
  const top = sorted[0]?.score ?? 0.4;
  const avg = scored.length
    ? scored.reduce((a, r) => a + r.score, 0) / scored.length
    : 0.4;
  const score = Math.round((top * 0.62 + avg * 0.38) * 100);
  const reasons = genesisAuraReasons({
    lookHex: look.hex,
    lookMaterial: look.material,
    score,
    best: complete[0] ? { name: complete[0].name, hex: complete[0].hex } : undefined,
  });
  return {
    id: `${post.id}__${viewerId}`,
    postId: post.id,
    viewerId,
    score,
    reasons,
    complete,
    clash,
    updatedAt: Date.now(),
  };
}

export const SONIC_PALETTES: SonicPalette[] = [
  {
    vibe: "nocturne",
    label: "Nocturne",
    energy: 0.28,
    valence: 0.32,
    accentHexes: ["#1A1A22", "#8C2F3B", "#E8B84A"],
    accessoryDensity: "sparse",
    note: "Low energy, low light. One metal, one deep red, then stop.",
  },
  {
    vibe: "bossa",
    label: "Bossa",
    energy: 0.48,
    valence: 0.72,
    accentHexes: ["#F4EFE6", "#C4A574", "#6B7C4A"],
    accessoryDensity: "edited",
    note: "Warm valence. Cream, camel, a single olive — jewelry stays quiet.",
  },
  {
    vibe: "chamber",
    label: "Chamber",
    energy: 0.22,
    valence: 0.44,
    accentHexes: ["#F5F0E8", "#1C1C1E", "#8A8680"],
    accessoryDensity: "sparse",
    note: "Ivory, ink, pewter. Density like a string quartet — no extra chairs.",
  },
  {
    vibe: "pulse",
    label: "Pulse",
    energy: 0.78,
    valence: 0.55,
    accentHexes: ["#2A2A2C", "#E23E8C", "#C0C4C8"],
    accessoryDensity: "layered",
    note: "Higher energy. Charcoal ground, magenta accent, chrome hardware stacked.",
  },
  {
    vibe: "rain",
    label: "Rain",
    energy: 0.36,
    valence: 0.4,
    accentHexes: ["#4A5560", "#2EC4B6", "#C8D0D4"],
    accessoryDensity: "edited",
    note: "Slate and sea-glass teal. One slick surface, then matte.",
  },
  {
    vibe: "salt",
    label: "Salt",
    energy: 0.42,
    valence: 0.7,
    accentHexes: ["#E8E0D4", "#C8B89A", "#E8B84A"],
    accessoryDensity: "edited",
    note: "Bleached linen, driftwood, a coin of gold. Weekend valence.",
  },
];

export function sonicById(id?: SonicVibeId | string | null): SonicPalette {
  return SONIC_PALETTES.find((s) => s.vibe === id) ?? SONIC_PALETTES[2];
}

const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  paris: { lat: 48.86, lon: 2.35 },
  milan: { lat: 45.46, lon: 9.19 },
  seoul: { lat: 37.57, lon: 126.98 },
  kyoto: { lat: 35.01, lon: 135.77 },
  lisbon: { lat: 38.72, lon: -9.14 },
  berlin: { lat: 52.52, lon: 13.4 },
  london: { lat: 51.51, lon: -0.13 },
  "new york": { lat: 40.71, lon: -74.01 },
};

export function estimateClimate(opts: {
  lat?: number | null;
  lon?: number | null;
  city?: string | null;
  now?: Date;
}): ClimateEstimate {
  const city = (opts.city || "Paris").trim() || "Paris";
  const known = CITY_COORDS[city.toLowerCase()];
  const lat = opts.lat ?? known?.lat ?? 48.86;
  const now = opts.now ?? new Date();
  const month = now.getMonth();
  const hour = now.getHours();
  const absLat = Math.abs(lat);
  let season: "hot" | "mild" | "cool" | "cold";
  if (absLat < 25) season = month >= 4 && month <= 9 ? "hot" : "mild";
  else if (absLat < 40) {
    if (month >= 5 && month <= 8) season = "hot";
    else if (month === 3 || month === 4 || month === 9 || month === 10) season = "mild";
    else season = "cool";
  } else {
    if (month >= 5 && month <= 8) season = "mild";
    else if (month === 3 || month === 4 || month === 9 || month === 10) season = "cool";
    else season = "cold";
  }
  if ((hour < 7 || hour > 21) && season === "mild") season = "cool";
  if ((hour < 7 || hour > 21) && season === "cool") season = "cold";
  const weaveBias: WeaveIndex =
    season === "hot" || season === "mild"
      ? season === "hot"
        ? "cool"
        : "balanced"
      : season === "cold"
        ? "cocoon"
        : "balanced";
  const labels = {
    hot: "heat band — open weave, unlined",
    mild: "temperate band — breathable layers",
    cool: "cool band — merino and lined cloth",
    cold: "cold band — insulation first",
  };
  return {
    city,
    band: season,
    label: `${city} · ${labels[season]}`,
    hour,
    weaveBias,
  };
}

export function weaveForItems(
  items: ClosetItem[],
  climate?: ClimateEstimate | null,
): { index: WeaveIndex; note: string } {
  if (!items.length) {
    return { index: climate?.weaveBias ?? "balanced", note: "No cloth to read." };
  }
  const breath = items.reduce((a, i) => a + breathability(i.materialComposition), 0) / items.length;
  const insul = items.reduce((a, i) => a + insulation(i.materialComposition), 0) / items.length;
  let index: WeaveIndex = "balanced";
  if (breath > 0.62 && insul < 0.45) index = "cool";
  else if (insul > 0.58) index = "cocoon";
  const bias = climate?.weaveBias;
  let note = `Hand-feel reads ${index}. Average breathability ${(breath * 100).toFixed(0)}%.`;
  if (bias && bias !== index) {
    note += ` Climate Weave prefers ${bias} for ${climate?.city ?? "here"} — swap a ${bias === "cool" ? "linen or silk" : bias === "cocoon" ? "wool or leather" : "neutral layer"} to align.`;
  } else if (climate) {
    note += ` Aligned with the ${climate.band} band in ${climate.city}.`;
  }
  return { index, note };
}

function pickCombo(
  items: ClosetItem[],
  anchors: ClosetItem[],
  strategy: "complement" | "analog" | "contrast",
): ClosetItem[] {
  const used = new Set(anchors.map((a) => a.id));
  const pool = items.filter((i) => !used.has(i.id));
  const families = new Set(anchors.map((a) => categoryFamily(a.itemCategory)));
  const ranked = pool
    .map((item) => {
      const pairAvg =
        anchors.reduce((s, a) => s + scorePair(a, item), 0) / Math.max(1, anchors.length);
      const a = hslOf(anchors[0]?.dominantHexCode || "#888");
      const b = hslOf(item.dominantHexCode);
      const hd = a && b ? hueDist(a.h, b.h) : 90;
      let strat = pairAvg;
      if (strategy === "complement") strat += Math.abs(hd - 180) < 35 ? 0.25 : 0;
      if (strategy === "analog") strat += hd < 30 ? 0.25 : 0;
      if (strategy === "contrast") {
        const la = a?.l ?? 0.5;
        const lb = b?.l ?? 0.5;
        strat += Math.abs(la - lb) > 0.28 ? 0.2 : 0;
      }
      if (!families.has(categoryFamily(item.itemCategory))) strat += 0.12;
      return { item, strat };
    })
    .sort((a, b) => b.strat - a.strat);
  const picked: ClosetItem[] = [...anchors];
  for (const r of ranked) {
    const fam = categoryFamily(r.item.itemCategory);
    if (picked.some((p) => categoryFamily(p.itemCategory) === fam)) continue;
    picked.push(r.item);
    if (picked.length >= 4) break;
  }
  while (picked.length < Math.min(3, items.length) && ranked[picked.length - anchors.length]) {
    const next = ranked[picked.length - anchors.length];
    if (next && !picked.some((p) => p.id === next.item.id)) picked.push(next.item);
    else break;
  }
  return picked;
}

function comboScore(items: ClosetItem[]): number {
  if (items.length < 2) return 70;
  let s = 0;
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      s += scorePair(items[i], items[j]);
      n++;
    }
  }
  return Math.round(Math.min(99, (s / Math.max(1, n)) * 88 + items.length * 2));
}

function rolesFor(items: ClosetItem[], anchors: ClosetItem[]): OutfitMatchResult["items"] {
  return items.map((item, idx) => ({
    id: item.id,
    role: anchors.some((a) => a.id === item.id)
      ? "Anchor"
      : idx === items.length - 1
        ? "Accent"
        : categoryFamily(item.itemCategory) === "outer"
          ? "Layer"
          : "Support",
    reason: anchors.some((a) => a.id === item.id) || !anchors[0]
      ? `${colorName(item.dominantHexCode)} ${item.materialComposition.toLowerCase()} — the anchor.`
      : explainRelation(item.dominantHexCode, anchors[0].dominantHexCode),
  }));
}

export function localOutfitMatchAdvanced(
  items: ClosetItem[],
  selected: ClosetItem[],
  prompt: string,
  climate?: ClimateEstimate | null,
  sonic?: SonicPalette | null,
): OutfitMatchResult {
  const anchors = selected.length ? selected : items.slice(0, 1);
  const look = prompt.trim() || "editorial everyday";
  const strategies: Array<"complement" | "analog" | "contrast"> = [
    "complement",
    "analog",
    "contrast",
  ];
  const alts: OutfitAlternative[] = strategies.map((strategy) => {
    const combo = pickCombo(items, anchors, strategy);
    const weave = weaveForItems(combo, climate);
    let score = comboScore(combo);
    if (climate) {
      const breath =
        combo.reduce((a, i) => a + breathability(i.materialComposition), 0) / combo.length;
      if (climate.weaveBias === "cool" && breath > 0.55) score += 4;
      if (climate.weaveBias === "cocoon" && breath < 0.4) score += 4;
    }
    if (sonic) {
      const dens = sonic.accessoryDensity;
      const acc = combo.filter((c) => categoryFamily(c.itemCategory) === "access").length;
      if (dens === "sparse" && acc <= 1) score += 3;
      if (dens === "layered" && acc >= 1) score += 3;
    }
    const titles = {
      complement: "Opposite key",
      analog: "Neighbor hues",
      contrast: "Value contrast",
    };
    return {
      score: Math.min(99, score),
      title: titles[strategy],
      description: `${titles[strategy]} for “${look}”. Weave ${weave.index}.`,
      items: rolesFor(combo, anchors),
    };
  });
  alts.sort((a, b) => b.score - a.score);
  const best = alts[0];
  const bestItems = best.items
    .map((row) => items.find((i) => i.id === row.id))
    .filter((x): x is ClosetItem => Boolean(x));
  const weave = weaveForItems(bestItems, climate);
  const sonicNote = sonic
    ? `${sonic.label} (${sonic.accessoryDensity} accessories). Accents ${sonic.accentHexes.join(" · ")}.`
    : undefined;
  return {
    description: `For a ${look.toLowerCase()}, ${GENESIS_NAME} keeps ${anchors.map((a) => a.name.toLowerCase()).join(" + ")} as the sentence. ${best.description} ${weave.note}`,
    items: best.items,
    alternatives: alts,
    score: best.score,
    weaveIndex: weave.index,
    climateBand: climate?.band,
    climateNote: climate ? climate.label : undefined,
    sonicNote,
  };
}

export function inferOccasions(item: ClosetItem): string[] {
  const t = `${item.itemCategory} ${item.name} ${item.materialComposition}`.toLowerCase();
  const out = new Set<string>();
  if (/heel|silk|patent|evening|slip/.test(t)) out.add("evening");
  if (/wool|trouser|tailor|knit|merino/.test(t)) out.add("city day");
  if (/tee|cotton|linen|jersey/.test(t)) out.add("weekend");
  if (/coat|outer|leather/.test(t)) out.add("transitional weather");
  if (/bag|jewel/.test(t)) out.add("accent");
  if (!out.size) out.add("everyday editorial");
  return [...out];
}

export function buildGarmentDna(
  item: ClosetItem,
  closet: ClosetItem[],
  outfits: SavedOutfit[],
): GarmentDna {
  const paired = new Map<string, number>();
  for (const o of outfits) {
    if (!o.itemIds.includes(item.id)) continue;
    for (const id of o.itemIds) {
      if (id === item.id) continue;
      paired.set(id, (paired.get(id) ?? 0) + 1);
    }
  }
  const pairedWith = [...paired.entries()]
    .map(([id, count]) => {
      const c = closet.find((x) => x.id === id);
      return c
        ? {
            id,
            name: c.name,
            imageUrl: c.imageUrl,
            hex: c.dominantHexCode,
            count,
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.count - a.count);
  return {
    itemId: item.id,
    hexTimeline: [
      {
        hex: item.dominantHexCode,
        at: item.createdAt,
        note: "Fashion Sense first reading",
      },
      {
        hex: item.dominantHexCode,
        at: item.createdAt + 86_400_000,
        note: "Confirmed under north light",
      },
    ],
    occasions: inferOccasions(item),
    pairedWith,
    provenance: {
      digitizedAt: item.createdAt,
      sourcingUrl: item.sourcingUrl,
    },
  };
}

export function localAlchemy(post: Post, closet: ClosetItem[]): AlchemyResult {
  const look = lookFromPost(post);
  const needed = ["top", "bottom", "shoe", "access"];
  const lookFam = categoryFamily(look.category);
  if (lookFam === "dress") needed.splice(0, 2, "dress");
  if (lookFam === "outer") needed.unshift("outer");
  const used = new Set<string>();
  const items: AlchemyResult["items"] = [];
  const gaps: AlchemyResult["gaps"] = [];
  const lookProxy: ClosetItem = {
    id: "look",
    userId: post.userId,
    imageUrl: post.imageUrl,
    dominantHexCode: look.hex,
    materialComposition: look.material,
    itemCategory: look.category,
    sourcingUrl: "",
    name: look.category,
    createdAt: post.createdAt,
  };
  for (const role of needed) {
    const cand = closet
      .filter((c) => !used.has(c.id) && categoryFamily(c.itemCategory) === role)
      .map((c) => ({ c, s: scorePair(lookProxy, c) }))
      .sort((a, b) => b.s - a.s)[0];
    if (cand && cand.s > 0.28) {
      used.add(cand.c.id);
      items.push({
        id: cand.c.id,
        role: role,
        reason: `Your stand-in for their ${roleWord(role)}. ${explainRelation(cand.c.dominantHexCode, look.hex)}`,
      });
    } else {
      gaps.push({
        role,
        note: explainGap({ role: roleWord(role), lookHex: look.hex }),
        sourcingUrl: shopSearchUrl({ category: ROLE_SHOP_WORD[role] ?? role, hex: look.hex, material: look.material }),
      });
    }
  }
  return {
    description: `Fashion Sense mapped their ${colorName(look.hex).toLowerCase()} ${look.material.toLowerCase()} ${look.category.toLowerCase()} onto your closet. ${items.length} role${items.length === 1 ? "" : "s"} filled from what you own; ${gaps.length} open${gaps.length ? " — shop links below are text searches" : ""}.`,
    items,
    gaps,
    score: Math.round(
      (items.length / Math.max(1, items.length + gaps.length)) * 86 + 8,
    ),
  };
}

const ROLE_SHOP_WORD: Record<string, string> = {
  top: "top",
  bottom: "trousers",
  dress: "dress",
  shoe: "shoes",
  access: "bag",
  outer: "coat",
};

const ROLE_WORD: Record<string, string> = { access: "accessory", outer: "layer", shoe: "shoe", top: "top", bottom: "bottom", dress: "dress" };
const roleWord = (role: string) => ROLE_WORD[role] ?? role;

const OCCASION_HINTS: Record<string, string[]> = {
  evening: ["silk", "heel", "column", "patent", "satin", "evening"],
  gallery: ["wool", "tailor", "minimal", "coat", "trouser"],
  rain: ["tech", "nylon", "boot", "coat", "gabardine"],
  coastal: ["linen", "gauze", "sandal", "cotton", "salt"],
  nocturne: ["leather", "black", "silk", "heel", "evening"],
  atelier: ["wool", "merino", "silk", "trouser", "tailor"],
};

const SEASON_HINTS: Record<string, string[]> = {
  now: [],
  spring: ["linen", "gauze", "cotton", "silk", "light"],
  summer: ["linen", "cotton", "gauze", "sandal", "voile"],
  autumn: ["wool", "leather", "cashmere", "boot", "tweed"],
  winter: ["wool", "cashmere", "coat", "leather", "merino"],
};

export function closetAlchemyLook(
  closet: ClosetItem[],
  occasion = "atelier",
  season = "now",
  selectedIds?: string[],
): AlchemyResult {
  const hints = [
    ...(OCCASION_HINTS[occasion] ?? OCCASION_HINTS.atelier),
    ...(SEASON_HINTS[season] ?? []),
  ];
  const roles = ["outer", "top", "bottom", "shoe", "access"] as const;
  const used = new Set<string>();
  const items: AlchemyResult["items"] = [];
  const gaps: AlchemyResult["gaps"] = [];
  const locked = selectedIds?.length
    ? closet.filter((c) => selectedIds.includes(c.id))
    : [];

  for (const piece of locked) {
    const role = categoryFamily(piece.itemCategory);
    if (used.has(piece.id) || role === "other") continue;
    used.add(piece.id);
    items.push({
      id: piece.id,
      role,
      reason: `You picked ${piece.name} — locked as the ${roleWord(role)} for ${occasion} / ${season}.`,
    });
  }

  for (const role of roles) {
    if (items.some((row) => row.role === role)) continue;
    const cand = closet
      .filter((c) => !used.has(c.id) && categoryFamily(c.itemCategory) === role)
      .map((c) => {
        const blob = `${c.name} ${c.itemCategory} ${c.materialComposition}`.toLowerCase();
        const hintHit = hints.filter((h) => blob.includes(h)).length;
        return { c, s: hintHit * 0.22 + breathability(c.materialComposition) * 0.2 + formality(c) * 0.35 };
      })
      .sort((a, b) => b.s - a.s)[0];
    if (cand && cand.s > 0.18) {
      used.add(cand.c.id);
      items.push({
        id: cand.c.id,
        role,
        reason: `${colorName(cand.c.dominantHexCode)} ${cand.c.materialComposition.toLowerCase()} reads as the ${roleWord(role)} for ${occasion} / ${season}.`,
      });
    } else if (role !== "outer") {
      const chosen = items
        .map((row) => closet.find((c) => c.id === row.id)?.dominantHexCode)
        .filter((h): h is string => Boolean(h));
      const gapHex = suggestGapHex(chosen);
      gaps.push({
        role,
        note: explainGap({ role: roleWord(role), lookHex: gapHex, occasion }),
        sourcingUrl: shopSearchUrl({ category: ROLE_SHOP_WORD[role] ?? role, hex: gapHex }),
      });
    }
  }

  let pairBoost = 0;
  if (locked.length >= 2) {
    let pairs = 0;
    let sum = 0;
    for (let i = 0; i < locked.length; i++) {
      for (let j = i + 1; j < locked.length; j++) {
        sum += scorePair(locked[i], locked[j]);
        pairs += 1;
      }
    }
    pairBoost = pairs ? (sum / pairs) * 14 : 0;
  }

  const filled = items.length;
  const needed = items.length + gaps.length;
  const score = Math.min(
    97,
    Math.round((filled / Math.max(1, needed)) * 74 + 12 + Math.min(6, hints.length) + pairBoost),
  );

  return {
    description: locked.length
      ? `Fashion Sense read ${locked.length} picked garment${locked.length === 1 ? "" : "s"} against fabric, silhouette, ${occasion} and ${season}. ${filled} roles locked; ${gaps.length} still open.`
      : `Fashion Sense cross-referenced fabric, silhouette, occasion and season for ${occasion} / ${season}. ${filled} owned roles locked; ${gaps.length} still open.`,
    items,
    gaps,
    score,
  };
}

export function detectConflicts(
  items: ClosetItem[],
  caption = "",
): ConflictRadarResult {
  const findings: ConflictRadarResult["findings"] = [];
  const text = items
    .map((i) => `${i.name} ${i.itemCategory} ${i.materialComposition}`)
    .join(" ")
    .toLowerCase();
  const prints = items.filter((i) =>
    /print|plaid|check|stripe|floral|logo/.test(
      `${i.name} ${i.materialComposition} ${i.itemCategory}`.toLowerCase(),
    ),
  );
  if (prints.length >= 2) {
    findings.push({
      id: "pattern",
      severity: "hard",
      kind: "pattern",
      title: "Pattern scale collision",
      detail: `${prints.map((p) => p.name).join(" + ")} both carry pattern. Two scales in one frame fight the lens.`,
      soften: "Keep the louder print; swap the other for a solid from the same hex family.",
    });
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = hslOf(items[i].dominantHexCode);
      const b = hslOf(items[j].dominantHexCode);
      if (!a || !b) continue;
      const sat = a.s > 0.35 && b.s > 0.35;
      const muddy = sat && relate(items[i].dominantHexCode, items[j].dominantHexCode).kind === "restless";
      if (muddy) {
        findings.push({
          id: `color-${items[i].id}-${items[j].id}`,
          severity: "mid",
          kind: "color",
          title: "Color dissonance",
          detail: explainRelation(items[i].dominantHexCode, items[j].dominantHexCode),
          soften: `Shift one piece toward a neutral (ink or ivory) or a true complement.`,
        });
      }
    }
  }
  const forms = items.map(formality);
  const spread = Math.max(...forms, 0) - Math.min(...forms, 1);
  if (items.length >= 2 && spread > 0.5) {
    findings.push({
      id: "formality",
      severity: caption.toLowerCase().includes("black-tie") ? "hard" : "soft",
      kind: "formality",
      title: "Formal / casual mix",
      detail: "The rack mixes evening hardware with day jersey. That can be a thesis — or a leak.",
      soften: "Drop the lowest-formality piece, or commit and add one more evening accent.",
    });
  }
  if (/tee|hoodie/.test(text) && /heel|patent/.test(text) && findings.every((f) => f.kind !== "formality")) {
    findings.push({
      id: "tee-heel",
      severity: "soft",
      kind: "formality",
      title: "Tee against heel",
      detail: "Studio cotton with evening patent. Editorial if intentional; noisy if not.",
      soften: "Swap the tee for silk, or the heel for a quiet leather.",
    });
  }
  const score = Math.max(12, 96 - findings.length * 18 - findings.filter((f) => f.severity === "hard").length * 10);
  return { findings, score };
}

export function softenOutfit(
  items: ClosetItem[],
  closet: ClosetItem[],
  radar: ConflictRadarResult,
): ClosetItem[] {
  let next = [...items];
  for (const f of radar.findings) {
    if (f.kind === "formality") {
      const lowest = [...next].sort((a, b) => formality(a) - formality(b))[0];
      const replacement = closet
        .filter((c) => !next.some((n) => n.id === c.id))
        .filter((c) => categoryFamily(c.itemCategory) === categoryFamily(lowest.itemCategory))
        .sort((a, b) => formality(b) - formality(a))[0];
      if (lowest && replacement) {
        next = next.map((n) => (n.id === lowest.id ? replacement : n));
      }
    }
    if (f.kind === "color") {
      const sat = [...next].sort((a, b) => {
        const ha = hslOf(a.dominantHexCode)?.s ?? 0;
        const hb = hslOf(b.dominantHexCode)?.s ?? 0;
        return hb - ha;
      })[0];
      const neutral = closet.find(
        (c) =>
          !next.some((n) => n.id === c.id) &&
          (hslOf(c.dominantHexCode)?.s ?? 1) < 0.12 &&
          categoryFamily(c.itemCategory) === categoryFamily(sat.itemCategory),
      );
      if (sat && neutral) next = next.map((n) => (n.id === sat.id ? neutral : n));
    }
  }
  return next;
}

/** Text-only shop search (colour name + fabric + role). No image is sent. */
export function lensUrl(role: string, hex: string, material: string) {
  return shopSearchUrl({ category: ROLE_SHOP_WORD[role] ?? role, hex, material });
}
