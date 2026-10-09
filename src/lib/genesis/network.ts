/**
 * The Genesis conversation is the only AI traffic that leaves the phone, and it
 * is text (plus live mic audio over the xAI realtime socket, after opt-in).
 * Everything here is pure so scripts/test-genesis-chat.cjs can prove it.
 */
import { colorName } from "@/lib/genesis/palette";
import type { ClosetItem } from "@/lib/types";

/**
 * Where /api/genesis/* lives. The bundled iOS build has no server, so it calls
 * the hosted MODE site; the web build uses its own origin.
 */
export function genesisApiBase(): string {
  const env = (process.env.NEXT_PUBLIC_GENESIS_API_BASE || "").trim().replace(/\/+$/, "");
  if (env) return env;
  return process.env.NEXT_PUBLIC_MODE_STATIC === "1" ? "https://mode-matching-outfit.netlify.app" : "";
}

export class PhotoPayloadError extends Error {
  constructor(where: string) {
    super(`Genesis never sends photos (${where})`);
    this.name = "PhotoPayloadError";
  }
}

const IMAGE_KEYS = /^(image|imageUrl|imageBase64|photo|photoUrl|picture|img|thumbnail|media|blob|file)$/i;
/** data: URLs, blob: URLs, mode-media refs, or long unbroken base64 runs. */
const IMAGE_TEXT = /(data:[a-z]+\/[a-z0-9.+-]+;base64,|blob:https?:|mode-media:|[A-Za-z0-9+/]{400,}={0,2})/;

/** Throws PhotoPayloadError if a value anywhere in `body` looks like image data. */
export function assertTextOnlyBody(body: unknown, where = "body"): void {
  const walk = (v: unknown, path: string, depth: number) => {
    if (depth > 8) return;
    if (typeof v === "string") {
      if (IMAGE_TEXT.test(v)) throw new PhotoPayloadError(path);
      return;
    }
    if (v && typeof v === "object") {
      if (typeof Blob !== "undefined" && v instanceof Blob) throw new PhotoPayloadError(path);
      if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) throw new PhotoPayloadError(path);
      for (const [k, child] of Object.entries(v as Record<string, unknown>)) {
        if (IMAGE_KEYS.test(k) && child) throw new PhotoPayloadError(`${path}.${k}`);
        walk(child, `${path}.${k}`, depth + 1);
      }
    }
  };
  walk(body, where, 0);
}

export type ClosetLine = { name: string; category: string; color: string; material: string };

/** Closet → text lines. Only name/category/colour/material; never image or links. */
export function closetAsText(items: readonly ClosetItem[] | null | undefined, max = 60): ClosetLine[] {
  const clean = (s: unknown, n = 60) =>
    String(s ?? "")
      .replace(/(data:|blob:|mode-media:|https?:\/\/)\S*/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, n);
  return (items ?? []).slice(0, max).map((it) => {
    let color = "";
    try {
      color = it.dominantHexCode ? colorName(it.dominantHexCode) : "";
    } catch {
      color = "";
    }
    return {
      name: clean(it.name) || clean(it.itemCategory) || "Piece",
      category: clean(it.itemCategory, 40),
      color: clean(color, 30),
      material: clean(it.materialComposition, 60),
    };
  });
}

/** One paragraph for the model. */
export function closetPrompt(lines: readonly ClosetLine[]): string {
  if (!lines.length) return "The user's closet is empty or not shared yet.";
  return (
    "The user's closet (text only): " +
    lines.map((l) => [l.name, l.color, l.material, l.category && `(${l.category})`].filter(Boolean).join(" ")).join("; ") +
    "."
  );
}
