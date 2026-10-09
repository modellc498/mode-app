/**
 * Genesis camera commentary: one short, fashion-focused line about a photo the
 * user just captured. Fully on-device: the photo is read in the page through
 * Fashion Sense Scan (canvas pixels, see ./pixels.ts) and the line is built from
 * the real palette (CIE Lab relationships, shares, value/chroma), so the same
 * photo always gets the same read. Nothing is fetched or uploaded.
 */
import { scanImageColors, type ScanColor } from "../color-scan";
import { hexDeltaE, hexToLab, isNeutralLab, lch } from "./color";
import { genesisDigitize } from "./digitize";
import { relate, type Relation } from "./explain";

export type GenesisComment = {
  /** The line Genesis says, under ~110 characters. */
  line: string;
  /** Short tag for the read, e.g. "Tonal", "Complementary", "Neutral". */
  tag: string;
  /** Up to 4 colours she read, largest first. */
  colors: ScanColor[];
  /** 0–100 harmony of the two lead colours (absent when unreadable). */
  harmony?: number;
  /** "scan" = read from the photo's pixels; "unreadable" = no pixels could be read. */
  source: "scan" | "unreadable";
};

const low = (s: string) => s.toLowerCase();
const pct = (share: number) => `${Math.round(share * 100)}%`;

function neutral(hex: string) {
  const lab = hexToLab(hex);
  return lab ? isNeutralLab(lab) : false;
}

function chroma(hex: string) {
  const lab = hexToLab(hex);
  return lab ? lch(lab).C : 0;
}

function lightness(hex: string) {
  const lab = hexToLab(hex);
  return lab ? lab.L : 50;
}

const TAGS: Record<Relation, string> = {
  tonal: "Tonal",
  neutral: "Grounded",
  analogous: "Analogous",
  complementary: "Complementary",
  triadic: "Triad",
  contrast: "Contrast",
  restless: "Restless",
};

/**
 * A colour worn against neutrals: name the strongest colour (chroma weighted by how much of
 * the frame it holds) and the largest neutral, then let value, dose and chroma pick the line.
 */
function groundedLine(read: ScanColor[]): string {
  const colours = read.filter((c) => !neutral(c.hex));
  const neutrals = read.filter((c) => neutral(c.hex));
  const pop = colours.reduce((best, c) =>
    chroma(c.hex) * Math.sqrt(c.share || 0.1) > chroma(best.hex) * Math.sqrt(best.share || 0.1) ? c : best,
  );
  const ground = neutrals[0] ?? read.find((c) => c !== pop) ?? read[0];
  const C = pop.name;
  const g = low(ground.name);
  const groundL = lightness(ground.hex);
  if (chroma(pop.hex) > 55 && (pop.share || 0) < 0.2) return `${C} is the hit, ${g} the frame. A small dose with maximum pull.`;
  if (groundL < 25) return `${C} glows against ${g}. Night-ready contrast; keep the metal minimal.`;
  if (groundL > 75) return `${C} on ${g} reads fresh and airy. Let the accessories stay quiet.`;
  if ((pop.share || 0) >= 0.3) return `${C} carries the look and ${g} keeps it grown-up.`;
  return `${C} leads and ${g} grounds it. Clean, confident balance.`;
}

/** Pure: build the comment from a palette (exported for tests). */
export function commentFromPalette(colors: ScanColor[]): GenesisComment {
  const read = colors.filter((c) => c && c.hex).slice(0, 4);
  if (!read.length) {
    return {
      line: "Too little light for me to read the colour. Find a window and shoot again.",
      tag: "No read",
      colors: [],
      source: "unreadable",
    };
  }
  const lead = read[0];
  const second = read.slice(1).find((c) => hexDeltaE(c.hex, lead.hex) > 12);
  const A = lead.name;
  if (!second) {
    const L = lightness(lead.hex);
    const line = neutral(lead.hex)
      ? `All ${low(A)}, head to toe. A monochrome read; let texture and fit carry it.`
      : chroma(lead.hex) > 45
        ? `${A} owns ${pct(lead.share || 1)} of the frame. One loud colour, worn with conviction.`
        : L < 30
          ? `Deep ${low(A)} column. Moody and long; a sliver of skin or metal would lift it.`
          : `${A} on ${low(A)}: one tonal column, so texture does the talking.`;
    return { line, tag: neutral(lead.hex) ? "Monochrome" : "Tonal", colors: read, harmony: 72, source: "scan" };
  }

  const r = relate(lead.hex, second.hex);
  const B = low(second.name);
  const harmony = Math.round(r.harmony * 100);
  const allNeutral = read.every((c) => neutral(c.hex));
  let line: string;
  if (allNeutral) {
    line =
      Math.abs(lightness(lead.hex) - lightness(second.hex)) > 40
        ? `${A} against ${B}: pure value contrast, no colour needed. Graphic and sharp.`
        : `${A} and ${B}, all neutrals. Quiet and expensive; one metal accent would land it.`;
  } else {
    switch (r.kind) {
      case "tonal":
        line = `${A} into ${B}: one tonal column, so texture does the talking.`;
        break;
      case "neutral": {
        line = groundedLine(read);
        break;
      }
      case "analogous":
        line = `${A} and ${B} are neighbours on the wheel. Easy harmony; keep the shoes quiet.`;
        break;
      case "complementary":
        line = `${A} against ${B} is a true opposite. Strong, as long as one stays the accent.`;
        break;
      case "triadic":
        line = `${A} and ${B} form a triad. Bold; it holds if one of them stays small.`;
        break;
      case "contrast":
        line = `${A} on ${B} trades on light against dark more than hue. Crisp frame.`;
        break;
      default:
        line = `${A} and ${B} pull against each other. Swap one for a neutral and it settles.`;
    }
  }
  return { line, tag: allNeutral ? "Neutral" : TAGS[r.kind], colors: read, harmony, source: "scan" };
}

/**
 * Read a captured photo (data:, blob:, same-origin or mode-media: URL) and return
 * Genesis's one-line comment. Never throws; never touches the network.
 */
export async function genesisComment(imageUrl: string): Promise<GenesisComment> {
  let colors: ScanColor[] = [];
  try {
    colors = await scanImageColors(imageUrl, 5);
  } catch {
    colors = [];
  }
  return commentFromPalette(colors);
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/**
 * Scan / Digitize context: Genesis names the garment she reads (on-device
 * Fashion Sense Digitize: category, material, colour) instead of judging an
 * outfit. Falls back to the palette comment when the garment read is weak.
 * Never throws; never touches the network.
 */
export async function genesisScanComment(imageUrl: string): Promise<GenesisComment> {
  try {
    const read = await genesisDigitize(imageUrl);
    if (!read.palette.length || read.confidence < 0.3) return await genesisComment(imageUrl);
    const colors = read.palette.slice(0, 4);
    const category = low(read.itemCategory);
    const material = low(read.materialComposition);
    const colour = read.colorName || colors[0]?.name || "this colour";
    const sure = read.confidence >= 0.6;
    const line = sure
      ? `${colour} ${category}, reads as ${material}.`
      : `Looks like ${article(colour)} ${low(colour)} ${category}, maybe ${material}. Check it before you save.`;
    return { line, tag: read.itemCategory, colors, harmony: Math.round(read.confidence * 100), source: "scan" };
  } catch {
    return genesisComment(imageUrl);
  }
}
