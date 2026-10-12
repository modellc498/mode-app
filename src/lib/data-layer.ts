import {
  addDoc as fsAddDoc,
  collection,
  deleteDoc as fsDeleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  where,
  type QueryConstraint,
} from "firebase/firestore";
import { getFirebase, isFirebaseConfigured } from "./firebase";
import { getDemoDataLayer } from "./demo-backend";
import { keepClosetPhotosLocal } from "./genesis/privacy";
import type { Constraint, DataLayer, Doc } from "./data-types";
import {
  DEMO_CLOSET,
  DEMO_EARNINGS,
  DEMO_NOTIFICATIONS,
  DEMO_PROFILE,
  DEMO_SAVED_OUTFITS,
  SEED_CLOCKS,
  SEED_POSTS,
  SEED_RELATIONSHIPS,
  SEED_STORIES,
  SUGGESTED_CREATORS,
  demoThreadSeed,
} from "./seed-data";
import { DEMO_USER_ID } from "./constants";
import { withDemoVerification } from "./verification";
import { paths } from "./paths";
import { investorDemoOn } from "./investor-demo";

let cached: DataLayer | null = null;
let seedPromise: Promise<void> | null = null;

function toFsConstraints(list: Constraint[] = []): QueryConstraint[] {
  const out: QueryConstraint[] = [];
  for (const c of list) {
    if (c.type === "where") {
      if (c.op === "in" && Array.isArray(c.value) && c.value.length === 0) {
        continue;
      }
      out.push(where(c.field, c.op, c.value));
    } else if (c.type === "orderBy") {
      out.push(orderBy(c.field, c.dir ?? "desc"));
    } else if (c.type === "limit") {
      out.push(limit(c.n));
    }
  }
  return out;
}

async function seedFirebaseIfEmpty(layer: DataLayer) {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const fb = getFirebase();
    if (!fb) return;
    const snap = await getDocs(collection(fb.db, paths.creators()));
    if (!snap.empty) return;
    for (const c of SUGGESTED_CREATORS) {
      const house = withDemoVerification(c);
      await layer.setDoc(paths.creator(c.userId), { ...house });
      await layer.setDoc(paths.profile(c.userId), { ...house });
    }
    await layer.setDoc(paths.creator(DEMO_USER_ID), { ...withDemoVerification(DEMO_PROFILE) });
    await layer.setDoc(paths.profile(DEMO_USER_ID), { ...withDemoVerification(DEMO_PROFILE) });
    for (const p of SEED_POSTS) await layer.setDoc(paths.post(p.id), { ...p });
    for (const s of SEED_STORIES) await layer.setDoc(paths.story(s.id), { ...s });
    for (const c of SEED_CLOCKS) await layer.setDoc(paths.storyClock(c.userId), { ...c });
    for (const r of SEED_RELATIONSHIPS)
      await layer.setDoc(paths.relationship(r.id), { ...r });
    for (const item of DEMO_CLOSET)
      await layer.setDoc(paths.closetItem(DEMO_USER_ID, item.id), { ...item });
    for (const o of DEMO_SAVED_OUTFITS)
      await layer.setDoc(paths.savedOutfit(DEMO_USER_ID, o.id), { ...o });
    await layer.setDoc(paths.earnings(DEMO_USER_ID), { ...DEMO_EARNINGS });
    for (const n of DEMO_NOTIFICATIONS)
      await layer.setDoc(paths.notification(DEMO_USER_ID, n.id), { ...n });
    const threads = demoThreadSeed(DEMO_USER_ID);
    for (const t of threads.threads) {
      await layer.setDoc(paths.thread(DEMO_USER_ID, t.id), { ...t });
      await layer.setDoc(paths.thread(t.peerId, t.id), {
        ...t,
        peerId: DEMO_USER_ID,
        peerName: DEMO_PROFILE.displayName,
        peerPhoto: DEMO_PROFILE.photoURL,
        unread: 0,
      });
      for (const m of threads.messages[t.id] ?? []) {
        await layer.setDoc(paths.messageItem(DEMO_USER_ID, t.id, m.id), { ...m });
        await layer.setDoc(paths.messageItem(t.peerId, t.id, m.id), { ...m });
      }
    }
  })();
  return seedPromise;
}

function getFirebaseLayer(): DataLayer {
  const fb = getFirebase();
  if (!fb) return getDemoDataLayer();
  const { db } = fb;
  const layer: DataLayer = {
    mode: "firebase",
    subscribeCollection(collectionPath, cb, constraints) {
      const inClause = constraints?.find(
        (c) => c.type === "where" && c.op === "in",
      );
      if (
        inClause &&
        inClause.type === "where" &&
        Array.isArray(inClause.value) &&
        inClause.value.length === 0
      ) {
        cb([]);
        return () => undefined;
      }
      const q = query(
        collection(db, collectionPath),
        ...toFsConstraints(constraints),
      );
      return onSnapshot(
        q,
        (snap) => {
          const docs: Doc[] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          cb(docs);
        },
        () => cb([]),
      );
    },
    subscribeDoc(docPath, cb) {
      return onSnapshot(
        doc(db, docPath),
        (snap) => {
          cb(snap.exists() ? ({ id: snap.id, ...snap.data() } as Doc) : null);
        },
        () => cb(null),
      );
    },
    async setDoc(docPath, data, merge = true) {
      await fsSetDoc(doc(db, docPath), await keepClosetPhotosLocal(docPath, data), { merge });
    },
    async addDoc(collectionPath, data) {
      const ref = await fsAddDoc(collection(db, collectionPath), await keepClosetPhotosLocal(`${collectionPath}/`, data));
      return ref.id;
    },
    async updateDoc(docPath, data) {
      await fsUpdateDoc(doc(db, docPath), await keepClosetPhotosLocal(docPath, data));
    },
    async deleteDoc(docPath) {
      await fsDeleteDoc(doc(db, docPath));
    },
  };
  // Real backend: never seed demo creators/posts/verification into Firestore.
  if (process.env.NEXT_PUBLIC_MODE_SEED_FIREBASE === "1") void seedFirebaseIfEmpty(layer);
  return layer;
}

export function getDataLayer(): DataLayer {
  if (cached) return cached;
  // Investor demo: local sample universe only, never Firestore.
  cached = isFirebaseConfigured() && !investorDemoOn() ? getFirebaseLayer() : getDemoDataLayer();
  return cached;
}

export function dataMode(): "firebase" | "demo" {
  return isFirebaseConfigured() && !investorDemoOn() ? "firebase" : "demo";
}
