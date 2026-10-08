import { defaultPageBlocks } from "./atelier";
import { demoVerificationGrant, withDemoVerification } from "./verification";
import {
  DEMO_CLOSET,
  DEMO_EARNINGS,
  DEMO_NOTIFICATIONS,
  DEMO_PROFILE,
  DEMO_SAVED_OUTFITS,
  HEADER_REELS,
  SEED_CLOCKS,
  SEED_POSTS,
  SEED_RELATIONSHIPS,
  SEED_STORIES,
  SUGGESTED_CREATORS,
  demoThreadSeed,
} from "./seed-data";
import { DEMO_USER_ID } from "./constants";
import { paths } from "./paths";
import { uid } from "./utils";
import type { Constraint, DataLayer, Doc, Unsub } from "./data-types";
import { spillLargeDataUrls } from "./media-store";

const LS_KEY = "mode-demo-db-v9";

type Store = Record<string, Record<string, unknown>>;

function load(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* ignore */
    }
  }
  return {};
}

function save(store: Store) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(store));
  } catch {
    /* quota */
  }
}

function parentCol(docPath: string): string {
  const parts = docPath.split("/").filter(Boolean);
  return parts.slice(0, -1).join("/");
}

function applyConstraints(docs: Doc[], constraints: Constraint[] = []): Doc[] {
  let out = docs;
  const orders: Extract<Constraint, { type: "orderBy" }>[] = [];
  let limitN: number | undefined;
  for (const c of constraints) {
    if (c.type === "where") {
      out = out.filter((d) => {
        const v = d[c.field];
        if (c.op === "==") return v === c.value;
        if (c.op === "!=") return v !== c.value;
        if (c.op === "in") return Array.isArray(c.value) && (c.value as unknown[]).includes(v);
        if (c.op === "array-contains")
          return Array.isArray(v) && v.includes(c.value);
        return true;
      });
    } else if (c.type === "orderBy") orders.push(c);
    else if (c.type === "limit") limitN = c.n;
  }
  if (orders.length) {
    out = [...out].sort((a, b) => {
      for (const o of orders) {
        const av = a[o.field] as number | string;
        const bv = b[o.field] as number | string;
        if (av === bv) continue;
        const cmp = av > bv ? 1 : -1;
        return o.dir === "asc" ? cmp : -cmp;
      }
      return 0;
    });
  }
  if (limitN != null) out = out.slice(0, limitN);
  return out;
}

let store: Store = {};
const colListeners = new Map<string, Set<(docs: Doc[]) => void>>();
const docListeners = new Map<string, Set<(doc: Doc | null) => void>>();
let seeded = false;

function docsIn(col: string): Doc[] {
  const prefix = col.endsWith("/") ? col : col + "/";
  const depth = col.split("/").filter(Boolean).length + 1;
  const out: Doc[] = [];
  for (const [path, data] of Object.entries(store)) {
    if (!path.startsWith(prefix)) continue;
    const segs = path.split("/").filter(Boolean);
    if (segs.length !== depth) continue;
    out.push({ id: segs[segs.length - 1], ...data });
  }
  return out;
}

function emitDoc(path: string) {
  const data = store[path];
  const id = path.split("/").filter(Boolean).pop() ?? "";
  const doc = data ? ({ id, ...data } as Doc) : null;
  docListeners.get(path)?.forEach((cb) => cb(doc));
  const col = parentCol(path);
  const list = docsIn(col);
  colListeners.get(col)?.forEach((cb) => cb(list));
}

function write(path: string, data: Record<string, unknown>, merge = true, persist = true) {
  store[path] = merge ? { ...(store[path] ?? {}), ...data } : { ...data };
  if (persist) save(store);
  emitDoc(path);
}

function remove(path: string) {
  delete store[path];
  save(store);
  emitDoc(path);
}

function seedIfNeeded() {
  if (typeof window === "undefined") return;
  if (seeded) return;
  seeded = true;
  store = load();
  if (store.__seeded) {
    hydrateHeaderReels();
    return;
  }
  for (const c of SUGGESTED_CREATORS) {
    const house = withDemoVerification({
      ...c,
      pageBlocks: c.pageBlocks ?? defaultPageBlocks(c.modestName),
    });
    write(paths.creator(c.userId), { ...house }, true, false);
    write(paths.profile(c.userId), { ...house }, true, false);
  }
  write(paths.creator(DEMO_USER_ID), { ...withDemoVerification(DEMO_PROFILE) });
  write(paths.profile(DEMO_USER_ID), { ...withDemoVerification(DEMO_PROFILE) });
  for (const p of SEED_POSTS) write(paths.post(p.id), { ...p });
  for (const s of SEED_STORIES) write(paths.story(s.id), { ...s });
  for (const c of SEED_CLOCKS) write(paths.storyClock(c.userId), { ...c }, true, false);
  for (const r of SEED_RELATIONSHIPS) write(paths.relationship(r.id), { ...r });
  for (const item of DEMO_CLOSET) write(paths.closetItem(DEMO_USER_ID, item.id), { ...item });
  for (const o of DEMO_SAVED_OUTFITS)
    write(paths.savedOutfit(DEMO_USER_ID, o.id), { ...o });
  write(paths.earnings(DEMO_USER_ID), { ...DEMO_EARNINGS });
  for (const n of DEMO_NOTIFICATIONS)
    write(paths.notification(DEMO_USER_ID, n.id), { ...n });
  const threads = demoThreadSeed(DEMO_USER_ID);
  for (const t of threads.threads) {
    write(paths.thread(DEMO_USER_ID, t.id), { ...t });
    const peer = t.peerId;
    write(paths.thread(peer, t.id), {
      ...t,
      peerId: DEMO_USER_ID,
      peerName: DEMO_PROFILE.displayName,
      peerPhoto: DEMO_PROFILE.photoURL,
      unread: 0,
    });
    for (const m of threads.messages[t.id] ?? []) {
      write(paths.messageItem(DEMO_USER_ID, t.id, m.id), { ...m });
      write(paths.messageItem(peer, t.id, m.id), { ...m });
    }
  }
  write("__seeded", { ok: true });
}

function hydrateAtelierFields() {
  const houses = [...SUGGESTED_CREATORS, DEMO_PROFILE];
  for (const house of houses) {
    const patch = {
      modestName: house.modestName,
      title: house.title,
      badge: house.badge,
      ...(house.badge ? demoVerificationGrant(house.badge) : {}),
      online: house.online,
      pageAccent: house.pageAccent,
      pageLayout: house.pageLayout,
      bannerStyle: house.bannerStyle,
      pageBlocks: house.pageBlocks?.length
        ? house.pageBlocks
        : defaultPageBlocks(house.modestName),
    };
    for (const path of [paths.creator(house.userId), paths.profile(house.userId)]) {
      if (!store[path]) continue;
      const cur = store[path] as Record<string, unknown>;
      const next: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(patch)) {
        if (cur[key] == null && value != null) next[key] = value;
      }
      if (Object.keys(next).length) write(path, next, true, false);
    }
  }
}

function hydrateHeaderReels() {
  hydrateAtelierFields();
  for (const [uid, url] of Object.entries(HEADER_REELS)) {
    const profilePath = paths.profile(uid);
    const creatorPath = paths.creator(uid);
    if (store[profilePath] && !store[profilePath].headerMediaUrl) {
      write(profilePath, { headerMediaUrl: url, headerMediaType: "video" }, true, false);
    }
    if (store[creatorPath] && !store[creatorPath].headerMediaUrl) {
      write(creatorPath, { headerMediaUrl: url, headerMediaType: "video" }, true, false);
    }
  }
  // Expired stories stay expired. The clock director deletes them; do not grant a new 24h.
  for (const c of SEED_CLOCKS) {
    if (!store[paths.storyClock(c.userId)]) {
      write(paths.storyClock(c.userId), { ...c, epoch: Date.now() - 800 }, true, false);
    }
  }
  save(store);
}

export function resetDemoDatabase() {
  store = {};
  seeded = false;
  localStorage.removeItem(LS_KEY);
  seedIfNeeded();
  for (const [col, set] of colListeners) {
    const list = docsIn(col);
    set.forEach((cb) => cb(list));
  }
  for (const [path, set] of docListeners) {
    const data = store[path];
    const id = path.split("/").filter(Boolean).pop() ?? "";
    set.forEach((cb) => cb(data ? ({ id, ...data } as Doc) : null));
  }
}

export function getDemoDataLayer(): DataLayer {
  seedIfNeeded();
  return {
    mode: "demo",
    subscribeCollection(collectionPath, cb, constraints) {
      seedIfNeeded();
      const wrapped = (docs: Doc[]) => cb(applyConstraints(docs, constraints));
      let set = colListeners.get(collectionPath);
      if (!set) {
        set = new Set();
        colListeners.set(collectionPath, set);
      }
      set.add(wrapped);
      wrapped(docsIn(collectionPath));
      return () => {
        set?.delete(wrapped);
      };
    },
    subscribeDoc(docPath, cb) {
      seedIfNeeded();
      let set = docListeners.get(docPath);
      if (!set) {
        set = new Set();
        docListeners.set(docPath, set);
      }
      set.add(cb);
      const data = store[docPath];
      const id = docPath.split("/").filter(Boolean).pop() ?? "";
      cb(data ? ({ id, ...data } as Doc) : null);
      return () => {
        set?.delete(cb);
      };
    },
    async setDoc(docPath, data, merge = true) {
      seedIfNeeded();
      write(docPath, await spillLargeDataUrls(data), merge);
    },
    async addDoc(collectionPath, data) {
      seedIfNeeded();
      const id = uid("doc");
      write(`${collectionPath}/${id}`, await spillLargeDataUrls(data), false);
      return id;
    },
    async updateDoc(docPath, data) {
      seedIfNeeded();
      write(docPath, await spillLargeDataUrls(data), true);
    },
    async deleteDoc(docPath) {
      seedIfNeeded();
      remove(docPath);
    },
  };
}

export const demoUnsub: Unsub = () => undefined;
