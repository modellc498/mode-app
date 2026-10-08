const DB_NAME = "mode-media";
const STORE = "blobs";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function isMediaRef(url: string | null | undefined): url is string {
  return typeof url === "string" && url.startsWith("mode-media:");
}

export async function saveMedia(blob: Blob): Promise<string> {
  const id = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return `mode-media:${id}`;
}

const urls = new Map<string, string>();

export async function resolveMediaUrl(url: string): Promise<string> {
  if (!isMediaRef(url)) return url;
  const cached = urls.get(url);
  if (cached) return cached;
  const id = url.slice("mode-media:".length);
  const db = await openDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!blob) return url;
  const objectUrl = URL.createObjectURL(blob);
  urls.set(url, objectUrl);
  return objectUrl;
}

export async function deleteMedia(url: string) {
  if (!isMediaRef(url)) return;
  const id = url.slice("mode-media:".length);
  const cached = urls.get(url);
  if (cached) {
    URL.revokeObjectURL(cached);
    urls.delete(url);
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function spillLargeDataUrls(data: Record<string, unknown>) {
  const next: Record<string, unknown> = { ...data };
  for (const [key, value] of Object.entries(next)) {
    if (typeof value !== "string" || !value.startsWith("data:") || value.length < 350_000) continue;
    next[key] = await saveMedia(dataUrlToBlob(value));
  }
  return next;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(",");
  const mime = /data:(.*?);/.exec(head)?.[1] || "application/octet-stream";
  const binary = atob(body || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
