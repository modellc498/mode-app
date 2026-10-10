/**
 * Genesis camera commentary: one short, fashion-focused line about a photo the
 * user just captured. Genesis analyzes photos with Google Gemini (Firebase AI
 * Logic, the same path as Fashion Sense in ./fashion-gemini.ts). If Gemini is not
 * configured, times out or fails, the on-device read is used: Fashion Sense Scan
 * (canvas pixels) and a line built from the real palette (CIE Lab relationships).
 */
import { scanImageColors, type ScanColor } from "../color-scan";
import { hexDeltaE, hexToLab, isNeutralLab, lch } from "./color";
import { genesisDigitize } from "./digitize";
import { relate, type Relation } from "./explain";
import { geminiAvailable, geminiGenerate } from "./gemini-client";
import { imageForGemini, parseJsonLoose } from "./fashion-gemini";

const GEMINI_TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>, ms = GEMINI_TIMEOUT_MS): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("Gemini timeout")), ms))]);
}

/** Ask Gemini for one line about the photo; throws on any failure so callers fall back on-device. */
async function geminiLine(imageUrl: string, kind: "outfit" | "garment"): Promise<{ line: string; tag: string }> {
  if (!geminiAvailable()) throw new Error("Gemini unavailable");
  const image = await imageForGemini(imageUrl);
  const ask =
    kind === "outfit"
      ? "You are Genesis, MODE's fashion stylist. Give ONE short, specific, fashion-focused line (under 110 characters) about the outfit in this photo: colour relationships, balance, one styling tip. No emojis."
      : "You are Genesis, MODE's fashion stylist. Name the single garment in this photo: colour, category and likely material, in ONE line under 110 characters. If unsure, say so briefly.";
  const text = await withTimeout(geminiGenerate(`${ask}\nReturn STRICT JSON: {"line":"...","tag":"one or two words"}`, { image, json: true }));
  const out = parseJsonLoose<{ line?: unknown; tag?: unknown }>(text);
  const line = typeof out.line === "string" ? out.line.trim().slice(0, 140) : "";
  if (!line) throw new Error("Gemini returned no line");
  return { line, tag: typeof out.tag === "string" && out.tag.trim() ? out.tag.trim().slice(0, 24) : "Genesis" };
}

export type GenesisComment = {
  /** The line Genesis says, under ~110 characters. */
  line: string;
  /** Short tag for the read, e.g. "Tonal", "Complementary", "Neutral". */
  tag: string;
  /** Up to 4 colours she read, largest first. */
  colors: ScanColor[];
  /** 0–100 harmony of the two lead colours (absent when unreadable). */
  harmony?: number;
  /** "gemini" = line from Google Gemini; "scan" = on-device pixel read; "unreadable" = no pixels could be read. */
  source: "gemini" | "scan" | "unreadable";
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
 * Genesis's one-line comment: Gemini first, on-device palette read as the fallback. Never throws.
 */
export async function genesisComment(imageUrl: string): Promise<GenesisComment> {
  const local = genesisCommentOnDevice(imageUrl);
  try {
    const g = await geminiLine(imageUrl, "outfit");
    const base = await local;
    return { ...base, line: g.line, tag: g.tag, source: "gemini" };
  } catch {
    return local;
  }
}

/** Fully on-device comment (no network). */
export async function genesisCommentOnDevice(imageUrl: string): Promise<GenesisComment> {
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
 * Gemini first; on-device Digitize is the fallback. Never throws.
 */
export async function genesisScanComment(imageUrl: string): Promise<GenesisComment> {
  try {
    const g = await geminiLine(imageUrl, "garment");
    const base = await genesisCommentOnDevice(imageUrl);
    return { ...base, line: g.line, tag: g.tag, source: "gemini" };
  } catch {
    /* fall through to on-device */
  }
  try {
    const read = await genesisDigitize(imageUrl);
    if (!read.palette.length || read.confidence < 0.3) return await genesisCommentOnDevice(imageUrl);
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
    return genesisCommentOnDevice(imageUrl);
  }
}
