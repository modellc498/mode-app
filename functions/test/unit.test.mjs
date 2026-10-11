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
