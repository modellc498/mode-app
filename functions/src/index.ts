/**
 * MODE affiliate Cloud Functions (2nd gen). NOT DEPLOYED: requires the Blaze plan.
 * Secrets: AFFILIATE_POSTBACK_SECRET (+ provider creds, see providers/*). AFFILIATE_PROVIDER=wildfire|sovrn|mock.
 */
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { timingSafeEqual } from "node:crypto";
import { getProvider } from "./providers";
import { createClick as createClickCore, resolveClick, ingestConversion, approveDue, recomputeSummary, exportPayoutBatch } from "./core";
import { P } from "./config";
import { matchPieces, type DetectedPiece } from "./match";

initializeApp();
const db = () => getFirestore();
const opts = { region: "us-central1" } as const;

export const createClick = onCall(opts, async (req) => {
  const { postId, tagId } = (req.data ?? {}) as { postId?: string; tagId?: string };
  if (typeof postId !== "string" || typeof tagId !== "string") throw new HttpsError("invalid-argument", "postId and tagId required");
  try { return await createClickCore(db(), getProvider(), { viewerUid: req.auth?.uid ?? null, postId, tagId }); }
  catch (e) { throw new HttpsError("not-found", String((e as Error).message)); }
});

/** GET /go/:clickId -> 302 to the network deep link. Hosting rewrite: /go/** -> go. */
export const go = onRequest(opts, async (req, res) => {
  const id = req.path.split("/").filter(Boolean).pop() ?? "";
  const url = await resolveClick(db(), id);
  res.set("Cache-Control", "no-store").redirect(302, url ?? "https://mode.app/");
});

function secretOk(given: unknown) {
  const want = process.env.AFFILIATE_POSTBACK_SECRET || "";
  const g = Buffer.from(String(given ?? "")); const w = Buffer.from(want);
  return want.length >= 16 && g.length === w.length && timingSafeEqual(g, w);
}
export const postback = onRequest(opts, async (req, res) => {
  if (req.method !== "POST") { res.status(405).end(); return; }
  if (!secretOk(req.get("x-mode-postback-secret") ?? req.query.secret)) { res.status(401).end(); return; }
  const provider = getProvider(String(req.query.network || "") || undefined);
  const touched = new Set<string>(); const out = [];
  for (const c of provider.parsePostback(req.body)) {
    const r = await ingestConversion(db(), c);
    if ("posterUid" in r && r.posterUid) touched.add(r.posterUid);
    out.push(r);
  }
  for (const u of touched) await recomputeSummary(db(), u);
  res.json({ ok: true, results: out });
});

export const importReports = onSchedule({ ...opts, schedule: "every 6 hours" }, async () => {
  const stateRef = db().doc(`${P.root}/affiliateConfig/importState`);
  const since = ((await stateRef.get()).data()?.since as number) ?? Date.now() - 30 * 86_400_000;
  const started = Date.now(); const touched = new Set<string>();
  for (const c of await getProvider().fetchConversions(since)) {
    const r = await ingestConversion(db(), c);
    if ("posterUid" in r && r.posterUid) touched.add(r.posterUid);
  }
  for (const u of touched) await recomputeSummary(db(), u);
  await stateRef.set({ since: started - 3_600_000 }, { merge: true });
});

export const lockConversions = onSchedule({ ...opts, schedule: "every day 04:00", timeZone: "America/Chicago" }, async () => {
  await approveDue(db());
});

/** Admin-only (custom claim admin=true): returns a PayPal Payouts CSV and marks entries paid. */
export const exportPayouts = onCall(opts, async (req) => {
  if (req.auth?.token?.admin !== true) throw new HttpsError("permission-denied", "admin only");
  return exportPayoutBatch(db());
});

/** Genesis auto-tag: product matches for detected pieces (signed-in users only; text only, no photo). */
export const matchProducts = onCall(opts, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "sign in");
  const pieces = (req.data?.pieces ?? []) as DetectedPiece[];
  if (!Array.isArray(pieces) || pieces.length > 8) throw new HttpsError("invalid-argument", "1-8 pieces");
  const provider = getProvider(process.env.AFFILIATE_SEARCH_PROVIDER || undefined);
  return { results: await matchPieces(provider, pieces) };
});
