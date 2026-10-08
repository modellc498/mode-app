/**
 * Genesis Fashion Sense — on-device Digitize.
 *
 * Reads the actual photo pixels for the garment colour (real), then makes a
 * heuristic guess at category and fabric from shape, texture and sheen. The
 * guesses come with ranked alternatives so the UI can offer tap-to-fix chips.
 * Nothing is uploaded.
 */
import type { DigitizeResult } from "@/lib/types";
import { deltaE76, hexToLab, lch, rgbToLab } from "./color";
import { colorName, dominantOf, paletteFromPixels, segmentForeground, type PaletteColor, type Pixels, type Segmentation } from "./palette";
import { readImagePixels } from "./pixels";
import { GENESIS_PROVIDER } from "./persona";

export type GenesisDigitizeResult = DigitizeResult & {
  colorName: string;
  /** 0–1 overall; per-field below. */
  confidence: number;
  fieldConfidence: { color: number; category: number; material: number };
  alternatives: { itemCategory: string[]; materialComposition: string[]; dominantHexCode: string[] };
  palette: PaletteColor[];
  provider: typeof GENESIS_PROVIDER;
  onDevice: true;
  stub: false;
};

export type GarmentSignals = {
  aspect: number;
  fill: number;
  boxArea: number;
  boxFill: number;
  legGap: number;
  flare: number;
  texture: number;
  sheen: number;
  segmented: boolean;
};

/**
 * Shape / surface measurements over the foreground mask. Texture and sheen
 * are measured only on pixels close to the garment's dominant colour, so a
 * print, a hand or a hanger does not read as fabric.
 */
export function garmentSignals(px: Pixels, seg: Segmentation, dominantHex = "#808080"): GarmentSignals {
  const { data, width, height } = px;
  const { mask, box } = seg;
  const bx0 = Math.floor(box.x0 * width);
  const bx1 = Math.ceil(box.x1 * width);
  const by0 = Math.floor(box.y0 * height);
  const by1 = Math.ceil(box.y1 * height);
  const bw = Math.max(1, bx1 - bx0);
  const bh = Math.max(1, by1 - by0);
  let fgInBox = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) fgInBox += mask[y * width + x];

  // Leg gap: lower 35% of the box, centre 16% of columns — trousers show backdrop there.
  let gapBg = 0;
  let gapN = 0;
  const cx0 = Math.floor(bx0 + bw * 0.42);
  const cx1 = Math.ceil(bx0 + bw * 0.58);
  for (let y = Math.floor(by0 + bh * 0.65); y < by1; y++) {
    for (let x = cx0; x < cx1; x++) {
      gapN++;
      if (!mask[y * width + x]) gapBg++;
    }
  }
  // Flare: foreground width in the lower third vs the middle third
  // (hangers, heads and hands live in the top third).
  const rowWidth = (y: number) => {
    let n = 0;
    for (let x = bx0; x < bx1; x++) n += mask[y * width + x];
    return n;
  };
  let upper = 0;
  let lower = 0;
  const third = Math.max(1, Math.floor(bh / 3));
  for (let y = by0 + third; y < by0 + 2 * third; y++) upper += rowWidth(y);
  for (let y = by1 - third; y < by1; y++) lower += rowWidth(y);

  // Texture: mean luminance step between neighbouring foreground pixels.
  // Sheen: share of bright, low-chroma specular pixels above the body colour.
  const dom = hexToLab(dominantHex) ?? { L: 50, a: 0, b: 0 };
  const domC = Math.hypot(dom.a, dom.b);
  let steps = 0;
  let stepN = 0;
  let Ln = 0;
  let spec = 0;
  const Ls = new Float32Array(width * height);
  const body = new Uint8Array(width * height);
  const cand = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p++) {
    if (!mask[p]) continue;
    const i = p * 4;
    const lab = rgbToLab(data[i], data[i + 1], data[i + 2]);
    Ls[p] = lab.L;
    const C = Math.hypot(lab.a, lab.b);
    // Garment body: same colour family as the dominant (shading allowed).
    const nearHue = Math.hypot(lab.a - dom.a, lab.b - dom.b) < 18;
    if (nearHue && Math.abs(lab.L - dom.L) < 30) body[p] = 1;
    if (body[p]) Ln++;
    // Specular candidate: much brighter than the body and washed out.
    if (lab.L > dom.L + 18 && C < domC * 0.7 + 8 && deltaE76(lab, dom) < 50) cand[p] = 1;
  }
  // A highlight sits ON the garment: it must touch body pixels on 2+ sides.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!cand[p]) continue;
      const n = body[p - 1] + body[p + 1] + body[p - width] + body[p + width];
      if (n >= 2) spec++;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width - 1; x++) {
      const p = y * width + x;
      if (body[p] && body[p + 1]) {
        steps += Math.abs(Ls[p] - Ls[p + 1]);
        stepN++;
      }
      if (y < height - 1 && body[p] && body[p + width]) {
        steps += Math.abs(Ls[p] - Ls[p + width]);
        stepN++;
      }
    }
  }
  return {
    aspect: (bh * 1) / bw,
    fill: seg.fill,
    boxArea: (bw * bh) / (width * height),
    boxFill: fgInBox / (bw * bh),
    legGap: gapN ? gapBg / gapN : 0,
    flare: upper ? lower / upper : 1,
    texture: stepN ? steps / stepN : 0,
    sheen: Ln ? spec / Ln : 0,
    segmented: !seg.fallback,
  };
}

type Ranked = Array<{ label: string; score: number }>;

function rank(scores: Record<string, number>): Ranked {
  return Object.entries(scores)
    .map(([label, score]) => ({ label, score }))
    .sort((a, b) => b.score - a.score);
}

export function guessCategory(s: GarmentSignals): Ranked {
  const sc: Record<string, number> = {
    Top: 0.3,
    Shirt: 0.18,
    Knitwear: 0.16,
    "Tailored jacket": 0.14,
    Coat: 0.12,
    Dress: 0.14,
    Trousers: 0.14,
    Skirt: 0.1,
    Shoes: 0.08,
    Bag: 0.08,
    Accessory: 0.06,
  };
  if (!s.segmented) {
    // Busy frame (worn look, cluttered room): only a soft prior.
    sc.Top += 0.1;
    sc.Dress += 0.05;
    return rank(sc);
  }
  const small = s.boxArea < 0.3 || s.fill < 0.24;
  if (small) {
    if (s.aspect < 0.75) sc.Shoes += 0.55;
    else if (s.aspect < 1.25) sc.Bag += 0.5;
    else sc.Accessory += 0.35;
    sc.Accessory += 0.15;
  }
  if (s.aspect > 1.6) {
    if (s.legGap > 0.45 || (s.legGap > 0.3 && s.flare < 0.8)) sc.Trousers += 0.6;
    else if (s.flare > 1.25) sc.Dress += 0.5;
    else {
      sc.Dress += 0.3;
      sc.Coat += 0.3;
    }
    sc.Top -= 0.15;
  } else if (s.aspect > 1.15) {
    if (s.legGap > 0.5) sc.Trousers += 0.4;
    else if (s.legGap > 0.3) sc.Trousers += 0.2;
    if (s.flare < 0.75 && s.legGap > 0.22) sc.Trousers += 0.35; // legs taper toward the ankle
    if (s.flare > 1.35) {
      sc.Skirt += 0.25;
      sc.Dress += 0.25;
    }
    sc.Coat += 0.15;
    sc["Tailored jacket"] += 0.15;
    sc.Shirt += 0.1;
  } else if (!small) {
    // wide or square: flat-lay tops and jackets
    sc.Top += 0.25;
    sc.Shirt += 0.15;
    sc.Knitwear += 0.12;
    sc["Tailored jacket"] += 0.1;
    if (s.flare > 1.4 && s.aspect > 0.8) sc.Skirt += 0.25;
  }
  // Surface cues nudge the top family.
  if (s.texture > 6.5) {
    sc.Knitwear += 0.25;
    sc.Coat += 0.08;
  }
  if (s.texture < 3 && s.sheen < 0.04) sc["Tailored jacket"] += 0.08;
  return rank(sc);
}

export function guessMaterial(s: GarmentSignals, dominantHex: string, category: string): Ranked {
  const lab = hexToLab(dominantHex) ?? { L: 50, a: 0, b: 0 };
  const { L, C, h } = lch(lab);
  const blue = h > 220 && h < 300;
  const brown = h > 30 && h < 85 && C > 12 && L < 55;
  const tex = s.texture;
  const sheen = s.sheen;
  const sc: Record<string, number> = {
    "Cotton jersey": 0.25,
    "Cotton twill": 0.2,
    "Cotton denim": 0.08,
    "Silk-satin": 0.08,
    "Merino wool": 0.12,
    "Chunky wool knit": 0.06,
    "Wool gabardine": 0.1,
    Linen: 0.08,
    Leather: 0.06,
    Suede: 0.04,
    "Technical nylon": 0.05,
  };
  if (blue && C > 8 && C < 40 && L > 22 && L < 62) sc["Cotton denim"] += 0.45 + (tex > 3.5 ? 0.1 : 0);
  if (sheen > 0.12 && tex < 3.5) {
    sc["Silk-satin"] += 0.35;
    sc.Leather += L < 40 || brown ? 0.35 : 0.1;
    sc["Technical nylon"] += C > 30 ? 0.2 : 0.05;
  } else if (sheen > 0.07 && tex < 3.5) {
    sc["Silk-satin"] += 0.1;
    sc.Leather += L < 40 || brown ? 0.15 : 0.05;
    sc["Technical nylon"] += 0.1;
  }
  if (sheen < 0.02 && brown && tex > 2.5 && tex < 6) sc.Suede += 0.25;
  if (tex > 7) sc["Chunky wool knit"] += 0.45;
  else if (tex > 4.5) {
    sc["Merino wool"] += 0.2;
    sc.Linen += L > 60 && C < 25 ? 0.25 : 0;
  }
  if (tex < 3 && sheen < 0.05) {
    sc["Wool gabardine"] += 0.15;
    sc["Cotton twill"] += 0.12;
  }
  const cat = category.toLowerCase();
  if (/shoe|bag|accessory/.test(cat)) {
    sc.Leather += 0.35;
    sc.Suede += 0.12;
    sc["Cotton jersey"] -= 0.2;
  }
  if (/knit/.test(cat)) {
    sc["Merino wool"] += 0.3;
    sc["Chunky wool knit"] += 0.15;
  }
  if (/coat|jacket/.test(cat)) {
    sc["Wool gabardine"] += 0.2;
    sc["Cotton twill"] += 0.1;
    sc["Cotton jersey"] -= 0.15;
  }
  if (/trouser/.test(cat)) {
    sc["Cotton twill"] += 0.15;
    sc["Wool gabardine"] += 0.1;
    sc["Cotton jersey"] -= 0.15;
  }
  if (/dress|skirt/.test(cat)) sc["Silk-satin"] += 0.08;
  if (/top|shirt/.test(cat)) sc["Cotton jersey"] += 0.1;
  return rank(sc);
}

function confidenceFrom(r: Ranked): number {
  if (!r.length) return 0.2;
  const top = r[0].score;
  const next = r[1]?.score ?? 0;
  const total = r.reduce((a, x) => a + Math.max(0, x.score), 0) || 1;
  // margin over the runner-up + share of total mass
  const v = 0.25 + (top - next) * 0.9 + (top / total) * 0.6;
  return Math.max(0.2, Math.min(0.75, v));
}

/** Pure analysis — exported for tests. */
export function analyzeGarmentPixels(px: Pixels): GenesisDigitizeResult {
  const seg = segmentForeground(px);
  const palette = paletteFromPixels(px, { seg, max: 5 });
  const dom = dominantOf(palette);
  const hex = dom?.hex ?? "#3A3A3C";
  const signals = garmentSignals(px, seg, hex);
  const cats = guessCategory(signals);
  const category = cats[0].label;
  const mats = guessMaterial(signals, hex, category);
  const colorConf = Math.max(
    0.35,
    Math.min(0.95, (dom?.share ?? 0.3) * 0.9 + (signals.segmented ? 0.35 : 0.1)),
  );
  const catConf = confidenceFrom(cats) * (signals.segmented ? 1 : 0.6);
  const matConf = confidenceFrom(mats) * 0.85;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    dominantHexCode: hex,
    colorName: colorName(hex),
    itemCategory: category,
    materialComposition: mats[0].label,
    confidence: round(colorConf * 0.4 + catConf * 0.3 + matConf * 0.3),
    fieldConfidence: { color: round(colorConf), category: round(catConf), material: round(matConf) },
    alternatives: {
      itemCategory: cats.slice(0, 5).map((c) => c.label),
      materialComposition: mats.slice(0, 5).map((m) => m.label),
      dominantHexCode: palette.map((p) => p.hex),
    },
    palette,
    provider: GENESIS_PROVIDER,
    onDevice: true,
    stub: false,
  };
}

/** Low-confidence answer when the photo cannot be decoded in this runtime. */
function unreadable(): GenesisDigitizeResult {
  return {
    dominantHexCode: "#3A3A3C",
    colorName: colorName("#3A3A3C"),
    itemCategory: "Top",
    materialComposition: "Cotton jersey",
    confidence: 0.15,
    fieldConfidence: { color: 0.1, category: 0.2, material: 0.2 },
    alternatives: {
      itemCategory: ["Top", "Shirt", "Knitwear", "Tailored jacket", "Dress", "Trousers"],
      materialComposition: ["Cotton jersey", "Cotton twill", "Merino wool", "Silk-satin", "Cotton denim", "Leather"],
      dominantHexCode: [],
    },
    palette: [],
    provider: GENESIS_PROVIDER,
    onDevice: true,
    stub: false,
  };
}

/** Digitize a garment photo on-device. `imageBase64` may be a data URL. */
export async function genesisDigitize(imageBase64: string): Promise<GenesisDigitizeResult> {
  const px = await readImagePixels(imageBase64, 96);
  if (!px) return unreadable();
  return analyzeGarmentPixels(px);
}

/** Full tap-to-fix vocab (Genesis' ranked guesses are shown first). */
export const GENESIS_CATEGORIES = ["Top", "Shirt", "Knitwear", "Tailored jacket", "Coat", "Dress", "Trousers", "Skirt", "Shoes", "Bag", "Accessory"];
export const GENESIS_MATERIALS = ["Cotton jersey", "Cotton twill", "Cotton denim", "Merino wool", "Chunky wool knit", "Wool gabardine", "Silk-satin", "Linen", "Leather", "Suede", "Technical nylon"];
