/**
 * Genesis Fashion Sense — on-device palette reading.
 *
 * Works on raw RGBA pixels (from a canvas in the page). Nothing leaves the
 * device. Steps: estimate the background from the frame edge, mask it out,
 * weight the centre, k-means in CIE Lab, merge near-duplicates, then name
 * each colour and report where it sits in the frame.
 */
import { deltaE2000, deltaE76, hexToLab, labToHex, lch, rgbToLab, type Lab } from "./color";

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };

export type PaletteColor = {
  hex: string;
  name: string;
  /** Share of the garment/foreground (0–1). */
  share: number;
  /** Centroid of the colour in the frame, percent from top-left. */
  x: number;
  y: number;
};

const NAMED: Array<[string, string]> = [
  ["Black", "#0E0E10"],
  ["Ink", "#1C1C24"],
  ["Charcoal", "#36383C"],
  ["Graphite", "#4A4C50"],
  ["Slate", "#5A6670"],
  ["Pewter", "#8A8680"],
  ["Dove grey", "#B4B2AE"],
  ["Silver", "#C8CACC"],
  ["White", "#F7F7F5"],
  ["Ivory", "#F4EFE2"],
  ["Cream", "#EFE4CC"],
  ["Ecru", "#DCD2BC"],
  ["Oatmeal", "#CDBFA6"],
  ["Sand", "#D2B98E"],
  ["Stone", "#A89F90"],
  ["Taupe", "#8B7D70"],
  ["Camel", "#C19A6B"],
  ["Tan", "#B58A5A"],
  ["Cognac", "#9A4E22"],
  ["Chocolate", "#5A3622"],
  ["Espresso", "#3A2620"],
  ["Rust", "#A4482A"],
  ["Terracotta", "#C2623F"],
  ["Burnt orange", "#D0602A"],
  ["Tangerine", "#F26A3A"],
  ["Coral", "#F2836B"],
  ["Peach", "#F4B89A"],
  ["Blush", "#EBC4C0"],
  ["Dusty rose", "#C48A8C"],
  ["Pink", "#EE8FB4"],
  ["Fuchsia", "#E23E8C"],
  ["Raspberry", "#B3245A"],
  ["Red", "#D02A2A"],
  ["Crimson", "#A8162A"],
  ["Oxblood", "#5E1A22"],
  ["Burgundy", "#741F34"],
  ["Plum", "#5E2A4E"],
  ["Aubergine", "#3C2236"],
  ["Lilac", "#C4A8D4"],
  ["Lavender", "#A99AD8"],
  ["Violet", "#6A3FA0"],
  ["Navy", "#1E2A48"],
  ["Midnight", "#141C30"],
  ["Cobalt", "#1E4DB7"],
  ["Royal blue", "#2848A8"],
  ["Denim", "#4A6488"],
  ["Chambray", "#7E96B6"],
  ["Sky blue", "#8CB8E0"],
  ["Powder blue", "#B8CCE0"],
  ["Teal", "#1F7A7A"],
  ["Turquoise", "#2EC4B6"],
  ["Sea glass", "#9CCCC0"],
  ["Mint", "#B4E0C8"],
  ["Sage", "#9AAA88"],
  ["Olive", "#6B7040"],
  ["Khaki", "#A89A68"],
  ["Forest green", "#2A4A32"],
  ["Bottle green", "#1E3A2C"],
  ["Emerald", "#1F8A5A"],
  ["Kelly green", "#3AA048"],
  ["Chartreuse", "#C4D040"],
  ["Mustard", "#C89A2A"],
  ["Gold", "#E8B84A"],
  ["Butter", "#F2DE96"],
  ["Lemon", "#F2E040"],
];

const NAMED_LAB: Array<[string, Lab]> = NAMED.map(([n, h]) => [n, hexToLab(h) as Lab]);

/** Friendly fashion name for a colour, e.g. "#1E2A48" → "Navy". */
export function colorName(hexOrLab: string | Lab): string {
  const lab = typeof hexOrLab === "string" ? hexToLab(hexOrLab) : hexOrLab;
  if (!lab) return "Colour";
  let best = NAMED_LAB[0][0];
  let bestD = Infinity;
  for (const [name, ref] of NAMED_LAB) {
    const d = deltaE2000(lab, ref);
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

type Sample = { lab: Lab; x: number; y: number; w: number };

/** Pixels on the outer ring of the frame (where background usually lives), tagged by side. */
function borderSamples(px: Pixels, ring: number): Array<{ lab: Lab; side: number }> {
  const { data, width, height } = px;
  const out: Array<{ lab: Lab; side: number }> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= ring && x < width - ring && y >= ring && y < height - ring) continue;
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      // 0 top, 1 right, 2 bottom, 3 left (corners go to top/bottom)
      const side = y < ring ? 0 : y >= height - ring ? 2 : x < ring ? 3 : 1;
      out.push({ lab: rgbToLab(data[i], data[i + 1], data[i + 2]), side });
    }
  }
  return out;
}

/** Weighted k-means in Lab with deterministic farthest-point seeding. */
export function kmeansLab(samples: Sample[], k: number, iters = 12): Array<{ lab: Lab; w: number; x: number; y: number }> {
  if (!samples.length) return [];
  k = Math.max(1, Math.min(k, samples.length));
  const total = samples.reduce((a, s) => a + s.w, 0) || 1;
  const mean: Lab = { L: 0, a: 0, b: 0 };
  for (const s of samples) {
    mean.L += (s.lab.L * s.w) / total;
    mean.a += (s.lab.a * s.w) / total;
    mean.b += (s.lab.b * s.w) / total;
  }
  // Seed: the sample nearest the weighted mean, then repeatedly the sample
  // with the largest weighted distance to its nearest centre.
  const centers: Lab[] = [];
  let first = samples[0];
  let fd = Infinity;
  for (const s of samples) {
    const d = deltaE76(s.lab, mean);
    if (d < fd) {
      fd = d;
      first = s;
    }
  }
  centers.push({ ...first.lab });
  const nearest = samples.map((s) => deltaE76(s.lab, centers[0]));
  while (centers.length < k) {
    let pick = -1;
    let score = -1;
    for (let i = 0; i < samples.length; i++) {
      const v = nearest[i] * Math.sqrt(samples[i].w);
      if (v > score) {
        score = v;
        pick = i;
      }
    }
    if (pick < 0 || nearest[pick] < 2) break;
    centers.push({ ...samples[pick].lab });
    for (let i = 0; i < samples.length; i++) {
      nearest[i] = Math.min(nearest[i], deltaE76(samples[i].lab, centers[centers.length - 1]));
    }
  }
  const assign = new Int32Array(samples.length);
  for (let it = 0; it < iters; it++) {
    let moved = 0;
    for (let i = 0; i < samples.length; i++) {
      let bi = 0;
      let bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = deltaE76(samples[i].lab, centers[c]);
        if (d < bd) {
          bd = d;
          bi = c;
        }
      }
      if (assign[i] !== bi) moved++;
      assign[i] = bi;
    }
    const acc = centers.map(() => ({ L: 0, a: 0, b: 0, w: 0 }));
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const a = acc[assign[i]];
      a.L += s.lab.L * s.w;
      a.a += s.lab.a * s.w;
      a.b += s.lab.b * s.w;
      a.w += s.w;
    }
    for (let c = 0; c < centers.length; c++) {
      if (acc[c].w > 0) centers[c] = { L: acc[c].L / acc[c].w, a: acc[c].a / acc[c].w, b: acc[c].b / acc[c].w };
    }
    if (it > 0 && moved === 0) break;
  }
  const out = centers.map((lab) => ({ lab, w: 0, x: 0, y: 0 }));
  for (let i = 0; i < samples.length; i++) {
    const o = out[assign[i]];
    const s = samples[i];
    o.w += s.w;
    o.x += s.x * s.w;
    o.y += s.y * s.w;
  }
  for (const o of out) {
    if (o.w > 0) {
      o.x /= o.w;
      o.y /= o.w;
    }
    o.w /= total;
  }
  return out.filter((o) => o.w > 0).sort((p, q) => q.w - p.w);
}

export type Segmentation = {
  /** Lab of each background cluster found on the frame edge. */
  background: Lab[];
  /** 1 = garment/foreground, 0 = background, per pixel (row-major). */
  mask: Uint8Array;
  /** Foreground fraction of the frame (0–1). */
  fill: number;
  /** Foreground bounding box, 0–1 of the frame. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** True when the mask was unreliable and the whole frame is used. */
  fallback: boolean;
};

/** Separate garment from backdrop using the frame edge as the background model. */
export function segmentForeground(px: Pixels): Segmentation {
  const { data, width, height } = px;
  const n = width * height;
  const ring = Math.max(2, Math.round(Math.min(width, height) * 0.07));
  const edgeRaw = borderSamples(px, ring);
  const edge = edgeRaw.map((e) => ({ lab: e.lab, x: 0, y: 0, w: 1 }));
  const clusters = kmeansLab(edge, 3, 8).filter((c) => c.w >= 0.12);
  // A backdrop wraps the frame (wall, floor, bed sheet): it shows on at least
  // three sides. A garment that touches the edge (dress hem, sleeve) usually
  // shows on one or two, so it is not mistaken for background.
  const sideCount = [0, 0, 0, 0];
  for (const e of edgeRaw) sideCount[e.side]++;
  const background = clusters
    .filter((c) => {
      const hits = [0, 0, 0, 0];
      for (const e of edgeRaw) if (deltaE76(e.lab, c.lab) < 13) hits[e.side]++;
      const sides = hits.filter((h, i) => sideCount[i] > 0 && h / sideCount[i] >= 0.25).length;
      return sides >= 3;
    })
    .map((c) => c.lab);
  const mask = new Uint8Array(n);
  let fg = 0;
  let x0 = width;
  let y0 = height;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      if (data[i + 3] < 128) continue;
      const lab = rgbToLab(data[i], data[i + 1], data[i + 2]);
      let isBg = false;
      for (const b of background) {
        if (deltaE76(lab, b) < 13) {
          isBg = true;
          break;
        }
      }
      if (isBg) continue;
      mask[p] = 1;
      fg++;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  const fill = fg / Math.max(1, n);
  // If the backdrop model ate the garment (same colour as wall) or found
  // nothing, read the whole frame instead.
  if (fill < 0.06 || fill > 0.97) {
    mask.fill(1);
    return { background, mask, fill: 1, box: { x0: 0, y0: 0, x1: 1, y1: 1 }, fallback: true };
  }
  return {
    background,
    mask,
    fill,
    box: { x0: x0 / width, y0: y0 / height, x1: (x1 + 1) / width, y1: (y1 + 1) / height },
    fallback: false,
  };
}

/** Read a 3–6 colour palette from pixels. Background and frame edge ignored. */
export function paletteFromPixels(px: Pixels, opts: { max?: number; seg?: Segmentation } = {}): PaletteColor[] {
  const max = opts.max ?? 5;
  const { data, width, height } = px;
  if (!width || !height) return [];
  const seg = opts.seg ?? segmentForeground(px);
  const samples: Sample[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!seg.mask[p]) continue;
      const i = p * 4;
      if (data[i + 3] < 128) continue;
      const nx = x / width - 0.5;
      const ny = y / height - 0.5;
      // Centre weighting: subjects sit in the middle; corners matter less.
      const w = 1 - Math.min(0.7, (nx * nx + ny * ny) * 1.6);
      samples.push({ lab: rgbToLab(data[i], data[i + 1], data[i + 2]), x: (x + 0.5) / width, y: (y + 0.5) / height, w });
    }
  }
  const clusters = kmeansLab(samples, 7);
  // Merge clusters that read as the same colour to the eye.
  const merged: typeof clusters = [];
  for (const c of clusters) {
    const twin = merged.find((m) => deltaE2000(m.lab, c.lab) < 9);
    if (twin) {
      const w = twin.w + c.w;
      twin.lab = {
        L: (twin.lab.L * twin.w + c.lab.L * c.w) / w,
        a: (twin.lab.a * twin.w + c.lab.a * c.w) / w,
        b: (twin.lab.b * twin.w + c.lab.b * c.w) / w,
      };
      twin.x = (twin.x * twin.w + c.x * c.w) / w;
      twin.y = (twin.y * twin.w + c.y * c.w) / w;
      twin.w = w;
    } else merged.push({ ...c, lab: { ...c.lab } });
  }
  merged.sort((p, q) => q.w - p.w);
  const kept = merged.filter((c, i) => i < 3 || c.w >= 0.035).slice(0, max);
  return kept.map((c) => ({
    hex: labToHex(c.lab),
    name: colorName(c.lab),
    share: Math.round(c.w * 1000) / 1000,
    x: Math.round(c.x * 1000) / 10,
    y: Math.round(c.y * 1000) / 10,
  }));
}

/**
 * Pick the garment's colour: a big share, near the middle of the frame, with
 * a nudge toward colour over grey (backdrops are usually neutral), and a
 * penalty for blown highlights / deep shadow slivers.
 */
export function dominantOf(palette: PaletteColor[]): PaletteColor | null {
  if (!palette.length) return null;
  let best = palette[0];
  let bestScore = -1;
  for (const c of palette) {
    const lab = hexToLab(c.hex);
    if (!lab) continue;
    const { L, C } = lch(lab);
    const extreme = L > 95 || L < 5 ? 0.8 : 1;
    const central = 1 - Math.min(0.6, Math.hypot(c.x / 100 - 0.5, c.y / 100 - 0.5) * 0.9);
    const chroma = 1 + 0.45 * Math.min(1, C / 40);
    const s = c.share * extreme * central * chroma;
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return best;
}
