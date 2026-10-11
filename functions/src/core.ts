import { randomBytes } from "node:crypto";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { DEFAULTS, P, type AffiliateConfig } from "./config";
import type { AffiliateProvider, NetworkConversion } from "./providers/types";

export type ConvStatus = "pending" | "approved" | "reversed";
export interface ProductTag { id: string; name: string; brand?: string; price?: number; currency?: string; url: string; x: number; y: number }
export const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function loadConfig(db: Firestore): Promise<AffiliateConfig> {
  const snap = await db.doc(P.config).get();
  const c = { ...DEFAULTS, ...(snap.exists ? (snap.data() as Partial<AffiliateConfig>) : {}) };
  if (!(c.creatorSplit >= 0 && c.creatorSplit <= 1)) c.creatorSplit = DEFAULTS.creatorSplit;
  return c;
}
export function newClickId() { return "c" + randomBytes(12).toString("hex"); } // 25 chars, alnum (fits Sovrn cuid)

export function validProductUrl(u: string) {
  try { const x = new URL(u); return (x.protocol === "https:" || x.protocol === "http:") && !!x.hostname; } catch { return false; }
}

/** createClick: record the tap and return the network deep link with subId = clickId. */
export async function createClick(db: Firestore, provider: AffiliateProvider,
  input: { viewerUid: string | null; postId: string; tagId: string }, now = Date.now()) {
  const post = await db.doc(P.post(input.postId)).get();
  if (!post.exists) throw new Error("not-found: post");
  const p = post.data() as { userId: string; productTags?: ProductTag[] };
  const tag = (p.productTags ?? []).find((t) => t.id === input.tagId);
  if (!tag || !validProductUrl(tag.url)) throw new Error("not-found: tag");
  const clickId = newClickId();
  const selfClick = !!input.viewerUid && input.viewerUid === p.userId;
  let deepLink: string; let tracked = true;
  try { deepLink = await provider.deepLink(tag.url, clickId); }
  catch { deepLink = tag.url; tracked = false; } // merchant not in network / creds missing: still send the shopper on
  await db.doc(`${P.clicks}/${clickId}`).set({
    id: clickId, postId: input.postId, productId: tag.id, tagId: tag.id, posterUid: p.userId,
    viewerUid: input.viewerUid, selfClick, network: provider.name, tracked,
    productUrl: tag.url, deepLink, createdAt: now,
  });
  if (!selfClick) {
    await db.doc(P.summary(p.userId)).set({ clicks: FieldValue.increment(1), updatedAt: now }, { merge: true });
  }
  return { clickId, url: deepLink, goUrl: `/go/${clickId}`, tracked, selfClick };
}

export async function resolveClick(db: Firestore, clickId: string) {
  if (!/^c[0-9a-f]{24}$/.test(clickId)) return null;
  const s = await db.doc(`${P.clicks}/${clickId}`).get();
  return s.exists ? (s.data()!.deepLink as string) : null;
}

/** Upsert one network conversion and apply the status machine. Idempotent. */
export async function ingestConversion(db: Firestore, c: NetworkConversion, now = Date.now()) {
  const cfg = await loadConfig(db);
  const id = `${c.network}_${c.networkTxnId}`.replace(/[^\w-]/g, "_");
  const ref = db.doc(`${P.conversions}/${id}`);
  const click = await db.doc(`${P.clicks}/${c.subId}`).get();
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists) {
      if (!click.exists) {
        tx.set(ref, { id, ...c, status: "unattributed", createdAt: now, updatedAt: now });
        return { id, status: "unattributed" as const };
      }
      const k = click.data()!;
      const split = cfg.creatorSplit;
      const creatorShare = k.selfClick ? 0 : r2(c.commission * split);
      const status: ConvStatus = c.networkStatus === "reversed" ? "reversed" : "pending";
      tx.set(ref, {
        id, network: c.network, networkTxnId: c.networkTxnId, clickId: c.subId,
        postId: k.postId, productId: k.productId, posterUid: k.posterUid, viewerUid: k.viewerUid ?? null,
        selfClick: !!k.selfClick, orderAmount: c.orderAmount, commission: c.commission, currency: c.currency,
        creatorSplit: split, creatorShare, modeShare: r2(c.commission - creatorShare),
        status, networkStatus: c.networkStatus, networkLocked: c.networkStatus === "locked",
        lockUntil: now + cfg.lockDays * DAY, occurredAt: c.occurredAt, createdAt: now, updatedAt: now,
        history: [{ status, at: now }],
      });
      if (status === "pending" && creatorShare > 0) {
        tx.set(db.doc(`${P.ledger}/${id}_earn`), {
          id: `${id}_earn`, uid: k.posterUid, conversionId: id, type: "earn", amount: creatorShare,
          currency: c.currency, state: "pending", createdAt: now, updatedAt: now,
        });
      }
      return { id, status, posterUid: k.posterUid as string };
    }
    const d = cur.data()!;
    if (d.status === "unattributed") return { id, status: "unattributed" as const };
    if (c.networkStatus === "reversed" && d.status !== "reversed") {
      await reverse(db, tx, id, d, now);
      return { id, status: "reversed" as const, posterUid: d.posterUid as string };
    }
    const patch: Record<string, unknown> = { networkStatus: c.networkStatus, updatedAt: now };
    if (c.networkStatus === "locked") patch.networkLocked = true;
    if (d.status === "pending" && c.commission !== d.commission) { // adjusted amount before lock: re-snapshot with the stored split
      const share = d.selfClick ? 0 : r2(c.commission * d.creatorSplit);
      Object.assign(patch, { commission: c.commission, orderAmount: c.orderAmount, creatorShare: share, modeShare: r2(c.commission - share) });
      const ld = db.doc(`${P.ledger}/${id}_earn`);
      if (share > 0) tx.set(ld, { amount: share, updatedAt: now }, { merge: true });
    }
    tx.update(ref, patch);
    return { id, status: d.status as ConvStatus, posterUid: d.posterUid as string };
  });
}

async function reverse(db: Firestore, tx: Transaction, id: string, d: FirebaseFirestore.DocumentData, now: number) {
  const earnRef = db.doc(`${P.ledger}/${id}_earn`);
  const earn = await tx.get(earnRef);
  tx.update(db.doc(`${P.conversions}/${id}`), {
    status: "reversed", networkStatus: "reversed", updatedAt: now,
    history: FieldValue.arrayUnion({ status: "reversed", at: now }),
  });
  if (!earn.exists) return;
  const e = earn.data()!;
  if (e.state === "paid") { // clawback: negative entry nets against the next payout
    tx.set(db.doc(`${P.ledger}/${id}_reverse`), {
      id: `${id}_reverse`, uid: e.uid, conversionId: id, type: "reverse", amount: -e.amount,
      currency: e.currency, state: "approved", createdAt: now, updatedAt: now,
    });
  } else {
    tx.update(earnRef, { state: "reversed", updatedAt: now });
  }
}

/** pending -> approved once the lock window passed AND the network locked it. */
export async function approveDue(db: Firestore, now = Date.now()) {
  const due = await db.collection(P.conversions).where("status", "==", "pending").where("lockUntil", "<=", now).get();
  const touched = new Set<string>(); let n = 0;
  for (const s of due.docs) {
    const d = s.data();
    if (!d.networkLocked) continue;
    await db.runTransaction(async (tx) => {
      const earn = db.doc(`${P.ledger}/${s.id}_earn`);
      const [cur, e] = [await tx.get(s.ref), await tx.get(earn)];
      if (cur.data()?.status !== "pending") return;
      tx.update(s.ref, { status: "approved", approvedAt: now, updatedAt: now, history: FieldValue.arrayUnion({ status: "approved", at: now }) });
      if (e.exists && e.data()!.state === "pending") tx.update(earn, { state: "approved", updatedAt: now });
    });
    touched.add(d.posterUid); n++;
  }
  for (const u of touched) await recomputeSummary(db, u, now);
  return n;
}

export async function recomputeSummary(db: Firestore, uid: string, now = Date.now()) {
  const cfg = await loadConfig(db);
  const led = await db.collection(P.ledger).where("uid", "==", uid).get();
  const t = { pending: 0, approved: 0, paid: 0, reversed: 0 };
  let sales = 0;
  for (const s of led.docs) {
    const e = s.data();
    if (e.type === "earn") sales++;
    if (e.type === "payout") continue;
    if (e.state in t) t[e.state as keyof typeof t] += e.amount;
  }
  const conv = await db.collection(P.conversions).where("posterUid", "==", uid).orderBy("createdAt", "desc").limit(20).get();
  const recent = conv.docs.map((s) => { const d = s.data(); return { id: d.id, productId: d.productId, postId: d.postId, amount: d.creatorShare, status: d.status, at: d.createdAt }; });
  await db.doc(P.summary(uid)).set({
    currency: cfg.currency, creatorSplit: cfg.creatorSplit, minPayout: cfg.minPayout, sales,
    pending: r2(t.pending), approved: r2(t.approved), paid: r2(t.paid), reversed: r2(t.reversed),
    recent, updatedAt: now,
  }, { merge: true });
}

/** Admin: batch approved balances >= minPayout into payout rows; returns PayPal Payouts CSV. */
export async function exportPayoutBatch(db: Firestore, now = Date.now()) {
  const cfg = await loadConfig(db);
  const approved = await db.collection(P.ledger).where("state", "==", "approved").get();
  const byUser = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  for (const s of approved.docs) { const u = s.data().uid; byUser.set(u, [...(byUser.get(u) ?? []), s]); }
  const batchId = `b${now}`; const lines = ["Email/Phone,Amount,Currency code,Reference ID,Note to recipient,Recipient wallet"];
  const skipped: { uid: string; reason: string; amount: number }[] = [];
  for (const [uid, entries] of byUser) {
    const amount = r2(entries.reduce((a, s) => a + s.data().amount, 0));
    const ps = await db.doc(P.payoutSettings(uid)).get();
    const email = ps.data()?.paypalEmail as string | undefined;
    if (amount < cfg.minPayout) { skipped.push({ uid, reason: "below minimum", amount }); continue; }
    if (!email || ps.data()?.method !== "paypal") { skipped.push({ uid, reason: "no payout method", amount }); continue; }
    const payoutId = `${batchId}_${uid}`;
    const wb = db.batch();
    wb.set(db.doc(`${P.payouts}/${payoutId}`), { id: payoutId, uid, batchId, amount, currency: cfg.currency, method: "paypal", email, status: "exported", entryIds: entries.map((s) => s.id), createdAt: now });
    for (const s of entries) wb.update(s.ref, { state: "paid", payoutId, updatedAt: now });
    await wb.commit();
    await recomputeSummary(db, uid, now);
    lines.push([email, amount.toFixed(2), cfg.currency, payoutId, "MODE creator earnings", "PayPal"].map(csv).join(","));
  }
  return { batchId, csv: lines.join("\n") + "\n", count: lines.length - 1, skipped };
}
const csv = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
