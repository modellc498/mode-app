/**
 * Read an image into a small RGBA pixel grid, in the page, with a canvas.
 * This is the only place Genesis touches photo bytes. No network: data: and
 * blob: URLs decode locally; mode-media: refs resolve from IndexedDB.
 */
import type { Pixels } from "./palette";

type Reader = (src: string, max: number) => Promise<Pixels | null>;

let override: Reader | null = null;

/** Tests (Node, no canvas) inject a decoder here. */
export function setPixelReaderForTests(reader: Reader | null) {
  override = reader;
}

async function resolveSrc(src: string): Promise<string> {
  if (src.startsWith("mode-media:")) {
    const { resolveMediaUrl } = await import("@/lib/media-store");
    return resolveMediaUrl(src);
  }
  return src;
}

/** Accepts a data URL, bare base64 JPEG, blob:/same-origin URL, or mode-media: ref. */
export async function readImagePixels(input: string, max = 96): Promise<Pixels | null> {
  if (!input) return null;
  if (override) return override(input, max);
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  let src = input;
  if (!/^(data:|blob:|https?:|\/|mode-media:)/.test(src)) src = `data:image/jpeg;base64,${src}`;
  src = await resolveSrc(src);
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:/.test(src) && !src.startsWith(location.origin)) img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const scale = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
        const w = Math.max(8, Math.round((img.naturalWidth || img.width) * scale));
        const h = Math.max(8, Math.round((img.naturalHeight || img.height) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        resolve({ data, width: w, height: h });
      } catch {
        // tainted canvas (remote image without CORS) — no reading possible
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
