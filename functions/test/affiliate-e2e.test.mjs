// Emulator E2E: tag -> click -> mock postback -> pending -> approve -> ledger at 85% -> return reversal (+ clawback + payout CSV).
// Run from repo root: npx firebase emulators:exec --project demo-mode --only firestore "node --test functions/test/affiliate-e2e.test.mjs"
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
process.env.AFFILIATE_PROVIDER = "mock";
process.env.AFFILIATE_POSTBACK_SECRET = "test-secret-0123456789";
process.env.GCLOUD_PROJECT ||= "demo-mode";
const fns = require("../lib/index.js");
const core = require("../lib/core.js");
const { P } = require("../lib/config.js");
const { getFirestore } = require("firebase-admin/firestore");
const db = getFirestore();
const DAY = 86_400_000;

async function clear() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`, { method: "DELETE" });
}
function call(handler, { method = "POST", body, headers = {}, query = {}, path = "/" }) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, headers: {}, status(c) { this.statusCode = c; return this; }, set(k, v) { this.headers[k] = v; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); }, end() { resolve({ status: this.statusCode }); },
      redirect(c, u) { resolve({ status: c, location: u }); }, send(b) { resolve({ status: this.statusCode, body: b }); },
      setHeader() {}, getHeader() {}, on() {} };
    const req = { method, body, query, path, url: path, headers, get: (h) => headers[h.toLowerCase()] };
    handler(req, res);
  });
}
const postback = (rows, secret = process.env.AFFILIATE_POSTBACK_SECRET) =>
  call(fns.postback, { body: { conversions: rows }, headers: { "x-mode-postback-secret": secret } });
const summary = async (u) => (await db.doc(P.summary(u)).get()).data();

before(clear);

test("full lifecycle at 85/15", async () => {
  const now = Date.now();
  // 1. Poster tags a product on her post
  await db.doc(P.post("p1")).set({ id: "p1", userId: "ava", imageUrl: "x", caption: "fit", likes: [], comments: [], createdAt: now,
    productTags: [{ id: "t1", name: "Moto Jacket", brand: "Brand Co", price: 248, currency: "USD", url: "https://brand.example/moto", x: 40, y: 30 }] });
  // 2. Ben taps Shop -> click recorded, deep link carries subId=clickId, /go redirects there
  const { MockProvider } = require("../lib/providers/mock.js");
  const prov = new MockProvider();
  const c = await core.createClick(db, prov, { viewerUid: "ben", postId: "p1", tagId: "t1" });
  assert.match(c.clickId, /^c[0-9a-f]{24}$/);
  assert.ok(c.url.includes(`sub=${c.clickId}`)); assert.equal(c.selfClick, false); assert.equal(c.tracked, true);
  const click = (await db.doc(`${P.clicks}/${c.clickId}`).get()).data();
  assert.deepEqual([click.posterUid, click.postId, click.productId, click.viewerUid], ["ava", "p1", "t1", "ben"]);
  const go = await call(fns.go, { method: "GET", path: `/go/${c.clickId}` });
  assert.equal(go.status, 302); assert.equal(go.location, c.url);
  assert.equal((await summary("ava")).clicks, 1);
  // self-click is flagged and not counted
  const self = await core.createClick(db, prov, { viewerUid: "ava", postId: "p1", tagId: "t1" });
  assert.equal(self.selfClick, true); assert.equal((await summary("ava")).clicks, 1);

  // 3. Bad secret rejected
  assert.equal((await postback([{ id: "T1", subId: c.clickId, amount: 248, commission: 20, status: "pending" }], "wrong-secret-xxxxxxxx")).status, 401);
  // 4. Mock network postback -> pending, attributed to poster, split snapshot stored
  const r = await postback([{ id: "T1", subId: c.clickId, amount: 248, commission: 20, status: "pending" }]);
  assert.equal(r.status, 200);
  const convRef = db.doc(`${P.conversions}/mock_T1`);
  let conv = (await convRef.get()).data();
  assert.equal(conv.status, "pending"); assert.equal(conv.posterUid, "ava"); assert.equal(conv.creatorSplit, 0.85);
  assert.equal(conv.creatorShare, 17); assert.equal(conv.modeShare, 3);
  let s = await summary("ava"); assert.equal(s.pending, 17); assert.equal(s.approved, 0);
  // duplicate postback is idempotent
  await postback([{ id: "T1", subId: c.clickId, amount: 248, commission: 20, status: "pending" }]);
  assert.equal((await db.collection(P.ledger).where("uid", "==", "ava").get()).size, 1);

  // 5. Network locks it; approval waits for MODE's lock window
  await postback([{ id: "T1", subId: c.clickId, amount: 248, commission: 20, status: "locked" }]);
  assert.equal(await core.approveDue(db, now + 10 * DAY), 0);
  assert.equal(await core.approveDue(db, now + 61 * DAY), 1);
  conv = (await convRef.get()).data(); assert.equal(conv.status, "approved");
  const earn = (await db.doc(`${P.ledger}/mock_T1_earn`).get()).data();
  assert.equal(earn.state, "approved"); assert.equal(earn.amount, 17); // 85% of $20
  s = await summary("ava"); assert.equal(s.approved, 17); assert.equal(s.pending, 0);

  // 6. Second sale returned while pending -> reversed, no earnings
  const c2 = await core.createClick(db, prov, { viewerUid: "cy", postId: "p1", tagId: "t1" });
  await postback([{ id: "T2", subId: c2.clickId, amount: 100, commission: 10, status: "pending" }]);
  assert.equal((await summary("ava")).pending, 8.5);
  await postback([{ id: "T2", subId: c2.clickId, amount: 100, commission: 10, status: "returned" }]);
  assert.equal((await db.doc(`${P.conversions}/mock_T2`).get()).data().status, "reversed");
  s = await summary("ava"); assert.equal(s.pending, 0); assert.equal(s.reversed, 8.5);

  // 7. Payout batch (PayPal CSV) for approved >= $25 min: $17 is below min -> skipped
  await db.doc(P.payoutSettings("ava")).set({ method: "paypal", paypalEmail: "ava@example.com" });
  let b = await core.exportPayoutBatch(db, now + 62 * DAY);
  assert.equal(b.count, 0); assert.equal(b.skipped[0].reason, "below minimum");
  await db.doc(P.config).set({ minPayout: 10 });
  b = await core.exportPayoutBatch(db, now + 62 * DAY);
  assert.equal(b.count, 1); assert.match(b.csv, /ava@example\.com,17\.00,USD,/);
  s = await summary("ava"); assert.equal(s.paid, 17); assert.equal(s.approved, 0);

  // 8. Return after payout -> clawback entry nets against next payout
  await postback([{ id: "T1", subId: c.clickId, amount: 248, commission: 20, status: "reversed" }]);
  assert.equal((await convRef.get()).data().status, "reversed");
  const claw = (await db.doc(`${P.ledger}/mock_T1_reverse`).get()).data();
  assert.equal(claw.amount, -17); assert.equal(claw.state, "approved");
  assert.equal((await summary("ava")).approved, -17);
});

test("self-purchase earns nothing; unknown subId is parked unattributed", async () => {
  const { MockProvider } = require("../lib/providers/mock.js");
  const self = await core.createClick(db, new MockProvider(), { viewerUid: "ava", postId: "p1", tagId: "t1" });
  await postback([{ id: "S1", subId: self.clickId, amount: 50, commission: 5, status: "pending" }]);
  const conv = (await db.doc(`${P.conversions}/mock_S1`).get()).data();
  assert.equal(conv.selfClick, true); assert.equal(conv.creatorShare, 0); assert.equal(conv.modeShare, 5);
  assert.equal((await db.doc(`${P.ledger}/mock_S1_earn`).get()).exists, false);
  await postback([{ id: "U1", subId: "cdeadbeefdeadbeefdeadbeef", amount: 50, commission: 5 }]);
  assert.equal((await db.doc(`${P.conversions}/mock_U1`).get()).data().status, "unattributed");
});

test("split is configurable and snapshotted per conversion", async () => {
  await db.doc(P.config).set({ creatorSplit: 0.7 }, { merge: true });
  const { MockProvider } = require("../lib/providers/mock.js");
  const k = await core.createClick(db, new MockProvider(), { viewerUid: "dee", postId: "p1", tagId: "t1" });
  await postback([{ id: "X1", subId: k.clickId, amount: 100, commission: 10 }]);
  assert.equal((await db.doc(`${P.conversions}/mock_X1`).get()).data().creatorShare, 7);
  assert.equal((await db.doc(`${P.conversions}/mock_T1`).get()).data().creatorSplit, 0.85);
  await db.doc(P.config).set({ creatorSplit: 0.85 }, { merge: true });
});
