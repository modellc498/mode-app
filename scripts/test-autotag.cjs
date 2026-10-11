#!/usr/bin/env node
/** Genesis auto-tag with a mocked Gemini response:  node scripts/test-autotag.cjs */
require("./genesis-ts-hook.cjs");
const assert = require("node:assert/strict");
globalThis.fetch = async (u) => { throw new Error(`no network in test: ${u}`); };
const { autoTag, parsePieces, detectPieces, searchLinkFor, AUTOTAG_PROMPT } = require("../src/lib/genesis/autotag.ts");
const { rowsToTags } = require("../src/features/affiliate/AutoTagPanel.tsx");

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const GEMINI = "```json\n" + JSON.stringify({ items: [
  { category: "outerwear", label: "navy wool blazer", color: "navy", material: "wool", style: "tailored", brandText: "", box: [180, 300, 560, 700], query: "navy wool slim blazer", confidence: 0.92 },
  { category: "pants", label: "navy suit trousers", color: "navy", material: "wool", style: "slim", brandText: "", box: [520, 360, 900, 640], query: "navy slim suit trousers", confidence: 0.88 },
  { category: "shoes", label: "brown leather loafers", color: "brown", material: "leather", style: "classic", brandText: "Atelier North", box: [900, 380, 990, 620], query: "Atelier North brown leather loafers", confidence: 0.8 },
  { category: "belt", label: "brown leather belt", color: "brown", material: "leather", style: "", brandText: "", box: [500, 420, 530, 580], query: "brown leather belt", confidence: 0.7 },
  { category: "UFO", label: "", box: [1, 2, 3], confidence: 0.9 },            // bad box -> dropped
  { category: "hat", label: "maybe a hat", box: [0, 0, 50, 50], confidence: 0.1 }, // low confidence -> dropped
]}) + "\n```";

(async () => {
  let n = 0; const run = async (name, fn) => { await fn(); n++; console.log("PASS", name); };
  await run("parsePieces validates, normalizes boxes to center pins, drops junk", () => {
    const p = parsePieces(GEMINI);
    assert.equal(p.length, 4);
    assert.deepEqual([p[0].x, p[0].y], [50, 37]);
    assert.equal(p[2].brandText, "Atelier North"); assert.equal(p[1].brandText, "");
    assert.ok(p.every((x) => x.x >= 0 && x.x <= 100 && x.y >= 0 && x.y <= 100));
  });
  await run("detectPieces sends the photo + OCR/brand instructions to Gemini as JSON", async () => {
    let seen;
    await detectPieces(PNG, async (prompt, opts) => { seen = { prompt, opts }; return GEMINI; });
    assert.equal(seen.opts.json, true); assert.equal(seen.opts.image.mimeType, "image/png");
    assert.match(seen.prompt, /brandText/); assert.match(seen.prompt, /Never guess a brand/); assert.equal(seen.prompt, AUTOTAG_PROMPT);
  });
  const matchCalls = [];
  const mockMatch = async (pieces) => { matchCalls.push(pieces); return pieces.map((p) => ({
    pieceId: p.id, query: p.query, searchAvailable: p.category !== "belt",
    matches: p.category === "belt" ? [] : [0, 1, 2].map((k) => ({ id: `${p.id}-${k}`, name: `${p.query} ${k}`, brand: k === 0 && p.brandText ? p.brandText : `Brand ${k}`,
      merchant: "m", price: 50 + k, currency: "USD", url: `https://shop.example/${p.id}/${k}`, imageUrl: `https://img.example/${p.id}${k}.jpg`, match: k === 0 && p.brandText ? "exact" : "similar" })),
  })); };
  let found;
  await run("autoTag: 4 pieces, top-3 matches each, product search gets text only (no photo)", async () => {
    found = await autoTag(PNG, { gen: async () => GEMINI, match: mockMatch });
    assert.equal(found.length, 4);
    assert.deepEqual(found.map((f) => f.result.matches.length), [3, 3, 3, 0]);
    assert.ok(!JSON.stringify(matchCalls).includes("base64"));
    assert.deepEqual(Object.keys(matchCalls[0][0]).sort(), ["brandText", "category", "color", "id", "material", "query"]);
    assert.equal(found[2].result.matches[0].match, "exact"); assert.equal(found[0].result.matches[0].match, "similar");
  });
  await run("confirm / swap / remove -> tags; unmatched piece needs a pasted link", () => {
    const rows = found.map((f) => ({ ...f, pick: 0, removed: false, link: "", price: "" }));
    rows[0].pick = 2;           // swap
    rows[1].removed = true;     // remove
    let tags = rowsToTags(rows);
    assert.equal(tags.length, 2); // belt has no match and no link yet
    assert.equal(tags[0].url, "https://shop.example/g0/2"); assert.equal(tags[0].match, "similar"); assert.equal(tags[0].source, "genesis");
    assert.equal(tags[1].match, "exact"); assert.deepEqual([tags[0].x, tags[0].y], [found[0].piece.x, found[0].piece.y]);
    rows[3].link = "shop.example/belt"; rows[3].price = "$39";
    tags = rowsToTags(rows);
    assert.equal(tags.length, 3); assert.equal(tags[2].url, "https://shop.example/belt"); assert.equal(tags[2].source, "manual"); assert.equal(tags[2].match, undefined);
  });
  await run("fallback search link uses the Gemini query", () => {
    assert.match(searchLinkFor(found[3].piece), /q=brown%20leather%20belt/);
  });
  await run("Gemini failure propagates (UI falls back to manual tagging)", async () => {
    await assert.rejects(autoTag(PNG, { gen: async () => { throw new Error("503"); }, match: mockMatch }));
    assert.equal((await autoTag(PNG, { gen: async () => '{"items":[]}', match: mockMatch })).length, 0);
  });
  console.log(`autotag: ${n} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
