/**
 * Genesis voice for Fashion Sense reasons. Deterministic, on-device text built
 * from real colour relationships (CIE Lab / LCh), so every line is grounded
 * in the garments' actual hexes rather than canned copy.
 */
import { GENESIS_NAME } from "./persona";
import { deltaE2000, hexToLab, hueGap, isNeutralLab, lch } from "./color";
import { colorName } from "./palette";

export type Relation =
  | "tonal"
  | "neutral"
  | "analogous"
  | "complementary"
  | "triadic"
  | "contrast"
  | "restless";

export type RelationReading = {
  kind: Relation;
  /** 0–1 harmony from colour alone. */
  harmony: number;
  deltaE: number;
  hueGap: number;
};

export function relate(hexA: string, hexB: string): RelationReading {
  const a = hexToLab(hexA);
  const b = hexToLab(hexB);
  if (!a || !b) return { kind: "restless", harmony: 0.3, deltaE: 50, hueGap: 90 };
  const dE = deltaE2000(a, b);
  const la = lch(a);
  const lb = lch(b);
  const gap = hueGap(la.h, lb.h);
  const valueGap = Math.abs(la.L - lb.L);
  if (dE < 12) return { kind: "tonal", harmony: 0.72, deltaE: dE, hueGap: gap };
  if (isNeutralLab(a) || isNeutralLab(b)) {
    return { kind: "neutral", harmony: 0.8 + Math.min(0.1, valueGap / 400), deltaE: dE, hueGap: gap };
  }
  if (gap < 35) return { kind: "analogous", harmony: 0.74, deltaE: dE, hueGap: gap };
  if (gap > 150) return { kind: "complementary", harmony: 0.82, deltaE: dE, hueGap: gap };
  if (gap > 100 && gap < 140) return { kind: "triadic", harmony: 0.66, deltaE: dE, hueGap: gap };
  if (valueGap > 35) return { kind: "contrast", harmony: 0.6, deltaE: dE, hueGap: gap };
  return { kind: "restless", harmony: 0.28, deltaE: dE, hueGap: gap };
}

const lower = (s: string) => s.toLowerCase();

/** One Genesis line on why two colours work (or don't). */
export function explainRelation(hexA: string, hexB: string): string {
  const r = relate(hexA, hexB);
  const A = colorName(hexA);
  const B = lower(colorName(hexB));
  switch (r.kind) {
    case "tonal":
      return `${A} into ${B} — one tonal column, so texture does the talking.`;
    case "neutral":
      return `${A} with ${B}: the neutral grounds it, the colour gets to lead.`;
    case "analogous":
      return `${A} and ${B} sit side by side on the wheel — easy, warm harmony.`;
    case "complementary":
      return `${A} against ${B} is a true opposite — keep one as the accent.`;
    case "triadic":
      return `${A} and ${B} form a triad — bold, balanced if one stays small.`;
    case "contrast":
      return `${A} and ${B} trade on light against dark more than hue.`;
    default:
      return `${A} and ${B} sit in a restless interval — neither neighbours nor opposites.`;
  }
}

export function explainPairing(opts: {
  lookHex: string;
  lookMaterial?: string;
  itemHex: string;
  itemMaterial: string;
  role?: string;
}): string {
  const base = explainRelation(opts.itemHex, opts.lookHex);
  const mat = lower(opts.itemMaterial || "");
  const lookMat = lower(opts.lookMaterial || "");
  let texture = "";
  if (/silk|satin/.test(mat) && /wool|knit|merino|cashmere/.test(lookMat)) texture = " Silk against wool keeps the hand-feel interesting.";
  else if (/leather/.test(mat) && /denim|cotton|wool/.test(lookMat)) texture = " Leather sharpens the softer cloth.";
  else if (/linen/.test(mat) && /cotton|silk/.test(lookMat)) texture = " Linen keeps it breathable.";
  const role = opts.role ? ` Fills the ${lower(opts.role)}.` : "";
  return `${base}${texture}${role}`.trim();
}

export function explainClash(opts: { itemHex: string; lookHex: string; formalityGap?: number; itemCategory?: string }): string {
  if ((opts.formalityGap ?? 0) > 0.4) {
    return `Formality gap — the ${lower(opts.itemCategory || "piece")} reads a different hour of the day than their look.`;
  }
  return explainRelation(opts.itemHex, opts.lookHex);
}

export function explainGap(opts: { role: string; lookHex?: string; occasion?: string }): string {
  const tone = opts.lookHex ? lower(colorName(opts.lookHex)) : "";
  if (opts.occasion) {
    return `No ${opts.role} on your rack fits ${opts.occasion}${tone ? ` next to ${tone}` : ""} yet — here's a text search to fill it.`;
  }
  return `No ${opts.role} on your rack maps onto their ${tone || "look"} yet — here's a text search to fill it.`;
}

/** Colour a missing piece should be, relative to what is already chosen. */
export function suggestGapHex(chosenHexes: string[]): string {
  const valid = chosenHexes.map((h) => ({ h, lab: hexToLab(h) })).filter((x) => x.lab);
  if (!valid.length) return "#1C1C1E";
  const colourful = valid.find((x) => x.lab && !isNeutralLab(x.lab));
  // A neutral that contrasts the anchor's value: dark on light, light on dark.
  const anchor = colourful ?? valid[0];
  const L = anchor.lab ? anchor.lab.L : 50;
  return L > 55 ? "#2A2A2C" : "#EFE4CC";
}

export function genesisAuraReasons(opts: { lookHex: string; lookMaterial: string; score: number; best?: { name: string; hex: string } }): string[] {
  const lines = [`${GENESIS_NAME} reads their look as ${lower(colorName(opts.lookHex))} ${lower(opts.lookMaterial)}.`];
  if (opts.best) {
    lines.push(`Your ${lower(opts.best.name)} is the strongest harmony (${opts.score}). ${explainRelation(opts.best.hex, opts.lookHex)}`);
  } else {
    lines.push("Digitize a few pieces so Fashion Sense can match against your closet.");
  }
  return lines;
}
