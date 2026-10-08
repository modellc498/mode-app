/**
 * Genesis privacy helpers. In the bundled iOS build (STATIC_BUILD) closet and
 * Fashion Sense photos are kept in on-device IndexedDB (`mode-media:` refs);
 * only the ref string is written to the data layer, never the photo bytes.
 */
import { dataUrlToBlob, saveMedia } from "@/lib/media-store";

export const STATIC_BUILD = process.env.NEXT_PUBLIC_MODE_STATIC === "1";

export function isDataUrlPhoto(v: unknown): v is string {
  return typeof v === "string" && v.startsWith("data:image/");
}

/**
 * Store a captured photo for a closet record. STATIC_BUILD → `mode-media:` ref
 * in IndexedDB. Web build keeps today's behaviour (data URL / existing URL).
 */
export async function storeClosetPhoto(image: string, opts: { forceLocal?: boolean } = {}): Promise<string> {
  if (!isDataUrlPhoto(image)) return image;
  if (!STATIC_BUILD && !opts.forceLocal) return image;
  return saveMedia(dataUrlToBlob(image));
}

/**
 * Guard for the cloud data layer: in STATIC_BUILD, a closet record must never
 * carry photo bytes. Any `data:image/…` field is moved to on-device storage
 * and replaced with its `mode-media:` ref before the write.
 */
export async function keepClosetPhotosLocal(docPath: string, data: Record<string, unknown>) {
  if (!STATIC_BUILD || !/\/closetItems(\/|$)/.test(docPath)) return data;
  let next: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(data)) {
    if (!isDataUrlPhoto(value)) continue;
    next = next ?? { ...data };
    next[key] = await saveMedia(dataUrlToBlob(value));
  }
  return next ?? data;
}
