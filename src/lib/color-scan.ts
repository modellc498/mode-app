import { hexToRgb } from "./utils";

function rgbToHex(r: number, g: number, b: number) {
  return (
    "#" +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function quantize(n: number, bins = 12) {
  const step = 255 / (bins - 1);
  return Math.round(Math.round(n / step) * step);
}

/** Same-origin heuristic: sample the photograph and return 4–6 fashion hexes. */
export function extractPaletteFromImage(src: string): Promise<string[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = 48;
        const h = Math.max(32, Math.round((img.height / img.width) * w));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve([]);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;
          const l = (r + g + b) / 3;
          if (l < 14 || l > 246) continue;
          const key = `${quantize(r)}-${quantize(g)}-${quantize(b)}`;
          const cur = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
          cur.n += 1;
          cur.r += r;
          cur.g += g;
          cur.b += b;
          buckets.set(key, cur);
        }
        const ranked = [...buckets.values()]
          .sort((a, b) => b.n - a.n)
          .slice(0, 8)
          .map((c) => rgbToHex(c.r / c.n, c.g / c.n, c.b / c.n));
        const unique: string[] = [];
        for (const hex of ranked) {
          if (unique.every((u) => hexDistance(u, hex) > 28)) unique.push(hex);
          if (unique.length >= 5) break;
        }
        resolve(unique);
      } catch {
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = src;
  });
}

function hexDistance(a: string, b: string) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  if (!pa || !pb) return 999;
  return Math.hypot(pa.r - pb.r, pa.g - pb.g, pa.b - pb.b);
}

export function uniqueHexes(list: string[], max = 6) {
  const out: string[] = [];
  for (const raw of list) {
    if (!raw) continue;
    const h = raw.startsWith("#") ? raw.toUpperCase() : `#${raw.toUpperCase()}`;
    if (!out.includes(h)) out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

export function fallbackPalette(seed?: string[], lookHex?: string) {
  const base = [...(seed ?? [])];
  if (lookHex && !base.includes(lookHex)) base.unshift(lookHex);
  const extras = ["#1C1C1E", "#F4EFE6", "#C4A574", "#E8B84A", "#E23E8C"];
  for (const h of extras) {
    if (base.every((u) => hexDistance(u, h) > 24)) base.push(h);
    if (base.length >= 5) break;
  }
  return uniqueHexes(base, 5);
}

export function dotPositions(count: number) {
  const presets = [
    { x: 18, y: 22 },
    { x: 78, y: 28 },
    { x: 32, y: 62 },
    { x: 68, y: 70 },
    { x: 50, y: 44 },
  ];
  return presets.slice(0, Math.max(3, count));
}
