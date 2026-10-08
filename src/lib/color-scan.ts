/**
 * Fashion Sense Scan — on-device colour reading for a look or garment photo.
 * Backed by Genesis (src/lib/genesis): Lab k-means, frame-edge background
 * removal, friendly colour names and per-colour positions. Pixels are read
 * in the page; nothing is uploaded.
 */
import { hexDeltaE, normalizeHex } from "./genesis/color";
import { colorName, paletteFromPixels, type PaletteColor } from "./genesis/palette";
import { readImagePixels } from "./genesis/pixels";

export type ScanColor = PaletteColor;

/** Full reading: hex, friendly name, share and where it sits in the frame. */
export async function scanImageColors(src: string, max = 5): Promise<ScanColor[]> {
  if (!src) return [];
  try {
    const px = await readImagePixels(src, 96);
    if (!px) return [];
    return paletteFromPixels(px, { max });
  } catch {
    return [];
  }
}

/** Back-compat: just the hexes (4–6 fashion colours, background ignored). */
export async function extractPaletteFromImage(src: string): Promise<string[]> {
  const colors = await scanImageColors(src, 5);
  return colors.map((c) => c.hex);
}

export function uniqueHexes(list: string[], max = 6) {
  const out: string[] = [];
  for (const raw of list) {
    if (!raw) continue;
    const h = normalizeHex(raw);
    if (!h) continue;
    if (out.every((u) => hexDeltaE(u, h) > 4)) out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Seed-only palette for when the photo cannot be read (remote image without
 * CORS, decode failure). Never shown over a real reading.
 */
export function fallbackPalette(seed?: string[], lookHex?: string) {
  const base = [...(seed ?? [])];
  if (lookHex && !base.includes(lookHex)) base.unshift(lookHex);
  const extras = ["#1C1C1E", "#F4EFE6", "#C4A574", "#E8B84A", "#E23E8C"];
  for (const h of extras) {
    if (base.every((u) => hexDeltaE(u, h) > 10)) base.push(h);
    if (base.length >= 5) break;
  }
  return uniqueHexes(base, 5);
}

export function fallbackColors(seed?: string[], lookHex?: string): ScanColor[] {
  const hexes = fallbackPalette(seed, lookHex);
  const pos = dotPositions(hexes.length);
  return hexes.map((hex, i) => ({ hex, name: colorName(hex), share: 0, x: pos[i]?.x ?? 50, y: pos[i]?.y ?? 50 }));
}

export function dotPositions(count: number) {
  const presets = [
    { x: 18, y: 22 },
    { x: 78, y: 28 },
    { x: 32, y: 62 },
    { x: 68, y: 70 },
    { x: 50, y: 44 },
    { x: 50, y: 82 },
  ];
  return presets.slice(0, Math.max(3, count));
}
