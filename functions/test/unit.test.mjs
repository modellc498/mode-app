import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { SovrnProvider, WildfireProvider } = require("../lib/providers/index.js");
const { mapStatus } = require("../lib/providers/normalize.js");
test("status mapping", () => {
  for (const [i, o] of [["Pending", "pending"], ["LOCKED", "locked"], ["READY", "locked"], ["Paid", "locked"], ["reversed", "reversed"], ["returned", "reversed"], ["Disqualified", "reversed"]]) assert.equal(mapStatus(i), o);
});
test("sovrn deep link carries cuid", async () => {
  const u = await new SovrnProvider({ SOVRN_API_KEY: "k" }).deepLink("https://shop.example/a?b=1", "cabc123");
  const q = new URL(u).searchParams; assert.equal(q.get("cuid"), "cabc123"); assert.equal(q.get("u"), "https://shop.example/a?b=1");
});
test("wildfire refuses without credentials and sends TrackingCode", async () => {
  await assert.rejects(new WildfireProvider({}).deepLink("https://x.co", "c1"), /credentials/);
  let sent;
  const p = new WildfireProvider({ WILDFIRE_APP_ID: "1", WILDFIRE_APP_KEY: "k", WILDFIRE_DEVICE_TOKEN: "d" },
    async (url, init) => { sent = { url, body: JSON.parse(init.body), auth: init.headers.Authorization }; return { ok: true, json: async () => ({ VanityURL: "https://wild.link/x/abc" }) }; });
  assert.equal(await p.deepLink("https://x.co/p", "cid1"), "https://wild.link/x/abc");
  assert.equal(sent.body.TrackingCode, "cid1"); assert.match(sent.auth, /^WFAV1 1:[0-9a-f]{64}:d:$/);
});
test("matchPieces: top 3 eligible only, exact only on brand match", async () => {
  const { matchPieces } = require("../lib/match.js");
  const { MockProvider } = require("../lib/providers/mock.js");
  const [a, b] = await matchPieces(new MockProvider(), [
    { id: "p1", category: "bag", query: "black leather shoulder bag", brandText: "Atelier North" },
    { id: "p2", category: "pants", query: "wide leg cargo pants" },
  ]);
  assert.equal(a.matches.length, 3); assert.ok(a.matches.every((m) => m.brand !== "Off-Network Co"));
  assert.equal(a.matches[0].match, "exact"); assert.equal(a.matches[0].brand, "Atelier North");
  assert.ok(a.matches.slice(1).every((m) => m.match === "similar"));
  assert.ok(b.matches.every((m) => m.match === "similar"));
});
test("matchPieces: provider without search -> no matches, searchAvailable=false", async () => {
  const { matchPieces } = require("../lib/match.js");
  const { WildfireProvider } = require("../lib/providers/wildfire.js");
  const [r] = await matchPieces(new WildfireProvider({}), [{ id: "p", category: "top", query: "white tee" }]);
  assert.equal(r.searchAvailable, false); assert.equal(r.matches.length, 0); assert.equal(r.query, "white tee");
});
