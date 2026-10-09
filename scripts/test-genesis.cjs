#!/usr/bin/env node
/**
 * Genesis on-device checks:   npm run test:genesis
 *  1. localApi / apiFetch never call fetch for any Fashion Sense route
 *     (static build AND web build), so photos cannot leave the device.
 *  2. Lens bodies carry no image; shop URLs are text-only.
 *  3. Palette + Digitize read real pixels (synthetic frame + bundled photos).
 */
require("./genesis-ts-hook.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

let fetchCalls = 0;
globalThis.fetch = async (...args) => {
  fetchCalls++;
  throw new Error(`fetch called during Genesis test: ${String(args[0])}`);
};

const ROOT = path.resolve(__dirname, "..");
const src = (p) => path.join(ROOT, "src", p);

function solidFrame(w, h, bg, fg, box) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = x >= box[0] * w && x < box[2] * w && y >= box[1] * h && y < box[3] * h;
      const c = inside ? fg : bg;
      const i = (y * w + x) * 4;
      // a little noise so k-means has something to chew on
      const n = ((x * 7 + y * 13) % 5) - 2;
      data[i] = c[0] + n;
      data[i + 1] = c[1] + n;
      data[i + 2] = c[2] + n;
      data[i + 3] = 255;
    }
  return { data, width: w, height: h };
}

const NAVY_ON_IVORY = solidFrame(72, 96, [244, 239, 226], [30, 42, 72], [0.25, 0.2, 0.75, 0.85]);

async function run(label, fn) {
  try {
    await fn();
    console.log(`  ✓ ${label}`);
  } catch (err) {
    console.error(`  ✗ ${label}\n    ${err && err.stack ? err.stack : err}`);
    process.exitCode = 1;
  }
}

(async () => {
  const pixels = require(src("lib/genesis/pixels.ts"));
  pixels.setPixelReaderForTests(async () => NAVY_ON_IVORY);

  console.log("Genesis privacy");
  for (const isStatic of ["1", ""]) {
    process.env.NEXT_PUBLIC_MODE_STATIC = isStatic;
    // fresh module graph per build flavour
    for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(ROOT, "src"))) delete require.cache[k];
    const px = require(src("lib/genesis/pixels.ts"));
    px.setPixelReaderForTests(async () => NAVY_ON_IVORY);
    const { localApi, apiFetch, answersOnDevice } = require(src("lib/api-local.ts"));
    const { DEMO_CLOSET, SEED_POSTS } = require(src("lib/seed-data.ts"));
    const post = { ...SEED_POSTS[0], lookHex: undefined, scanHexes: undefined };
    const flavour = isStatic ? "static/iOS" : "web";
    const calls = [
      ["/api/gemini/scan", { imageUrl: "data:image/jpeg;base64,AAAA", seed: [] }],
      ["/api/gemini/digitize", { imageBase64: "data:image/jpeg;base64,AAAA" }],
      ["/api/lens", { itemCategory: "Coat", dominantHexCode: "#1E2A48", materialComposition: "Wool gabardine" }],
      ["/api/gemini/aura", { post, closet: DEMO_CLOSET, viewerId: "me" }],
      ["/api/gemini/alchemy", { post, closet: DEMO_CLOSET }],
      ["/api/gemini/alchemy", { post: null, closet: DEMO_CLOSET, occasion: "evening", season: "autumn", selectedIds: [DEMO_CLOSET[0].id] }],
      ["/api/gemini/outfit", { items: DEMO_CLOSET, selectedIds: [DEMO_CLOSET[0].id], prompt: "Gallery" }],
    ];
    await run(`[${flavour}] localApi answers every Fashion Sense route without fetch`, async () => {
      const before = fetchCalls;
      for (const [route, body] of calls) {
        const out = await localApi(route, body);
        assert.equal(out.status, 200, `${route} → ${out.status} ${JSON.stringify(out.json)}`);
        assert.equal(out.json.provider, "genesis-local", `${route} provider`);
        assert.equal(out.json.stub, false, `${route} stub flag`);
      }
      assert.equal(fetchCalls, before, "fetch must not be called");
    });
    await run(`[${flavour}] apiFetch keeps Genesis routes in-page`, async () => {
      const before = fetchCalls;
      for (const [route, body] of calls) {
        assert.ok(answersOnDevice(route), `${route} must answer on-device`);
        const res = await apiFetch(route, { method: "POST", body: JSON.stringify(body) });
        assert.equal(res.status, 200);
      }
      assert.equal(fetchCalls, before, "fetch must not be called");
    });
    await run(`[${flavour}] aura/alchemy pull lookHex from the photo when missing`, async () => {
      const out = await localApi("/api/gemini/aura", { post, closet: DEMO_CLOSET, viewerId: "me" });
      assert.match(out.json.lookHex, /^#[0-9A-F]{6}$/);
      assert.notEqual(out.json.lookHex, "#3A3A3C");
    });
  }

  console.log("Lens (text only)");
  await run("lens request bodies in CreateHub/FashionSense carry no image", async () => {
    for (const f of ["features/create/CreateHub.tsx", "features/sense/FashionSense.tsx"]) {
      const text = fs.readFileSync(src(f), "utf8");
      const lensCalls = text.split('apiFetch("/api/lens"').slice(1).map((s) => s.slice(0, 600));
      if (f.includes("FashionSense")) assert.ok(lensCalls.length > 0, `${f} has a lens call`);
      for (const c of lensCalls) assert.ok(!/imageBase64|image:/.test(c.split("})")[0]), `${f} lens body must not include an image`);
    }
  });
  await run("shop URLs are words, not hex or image", async () => {
    const { shopSearchUrl, shopQuery } = require(src("lib/genesis/shop.ts"));
    const q = shopQuery({ category: "Coat", hex: "#1E2A48", material: "Wool gabardine" });
    assert.equal(q, "navy wool gabardine coat");
    const url = shopSearchUrl({ category: "Coat", hex: "#1E2A48", material: "Wool gabardine" });
    assert.ok(!/%23|#[0-9a-f]{6}|base64/i.test(url), url);
  });
  await run("no 'Simulated Lens' copy left in the app", async () => {
    const hits = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(e.name) && /Simulated (Google )?Lens|simulated-google-lens|Add GEMINI_API_KEY/i.test(fs.readFileSync(p, "utf8"))) hits.push(p);
      }
    };
    walk(path.join(ROOT, "src", "features"));
    walk(path.join(ROOT, "src", "components"));
    walk(path.join(ROOT, "src", "lib"));
    walk(path.join(ROOT, "src", "app", "api", "lens"));
    assert.deepEqual(hits, []);
  });

  console.log("Palette + Digitize");
  const { paletteFromPixels, dominantOf } = require(src("lib/genesis/palette.ts"));
  const { analyzeGarmentPixels } = require(src("lib/genesis/digitize.ts"));
  await run("navy garment on ivory: background ignored, colour named", async () => {
    const pal = paletteFromPixels(NAVY_ON_IVORY);
    const dom = dominantOf(pal);
    assert.equal(dom.name, "Navy");
    assert.ok(!pal.some((c) => c.name === "Ivory" && c.share > 0.2), JSON.stringify(pal));
    assert.ok(dom.x > 35 && dom.x < 65 && dom.y > 35 && dom.y < 70, `position ${dom.x},${dom.y}`);
  });
  await run("digitize reads pixels and returns confidence + alternatives", async () => {
    const r = analyzeGarmentPixels(NAVY_ON_IVORY);
    assert.equal(r.stub, false);
    assert.equal(r.colorName, "Navy");
    assert.ok(r.confidence > 0 && r.confidence <= 1);
    assert.ok(r.alternatives.itemCategory.length >= 3 && r.alternatives.materialComposition.length >= 3);
  });

  let sharp = null;
  try {
    sharp = require(path.join(ROOT, "node_modules", "sharp"));
  } catch {
    /* optional */
  }
  if (sharp) {
    const expect = {
      "closet-bag.jpg": ["Red", "Crimson", "Tangerine", "Coral"],
      "closet-tee.jpg": ["White", "Ivory", "Silver", "Dove grey"],
      "closet-trouser.jpg": ["Taupe", "Khaki", "Stone", "Olive", "Tan"],
      "closet-silk.jpg": ["Terracotta", "Rust", "Cognac", "Dusty rose"],
    };
    for (const [file, names] of Object.entries(expect)) {
      await run(`bundled photo ${file} → ${names[0]}-family`, async () => {
        const { data, info } = await sharp(path.join(ROOT, "public/looks", file))
          .resize(96, 96, { fit: "inside" })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const r = analyzeGarmentPixels({ data: new Uint8ClampedArray(data), width: info.width, height: info.height });
        assert.ok(names.includes(r.colorName), `${file}: got ${r.colorName} ${r.dominantHexCode} (${r.itemCategory}, ${r.materialComposition})`);
      });
    }
  } else {
    console.log("  - sharp not installed; skipping bundled-photo checks");
  }

  console.log("Genesis camera comment");
  await run("genesisComment reads the captured photo on-device and names its colours", async () => {
    const before = fetchCalls;
    const { genesisComment, commentFromPalette } = require(src("lib/genesis/comment.ts"));
    const c = await genesisComment("data:image/jpeg;base64,AAAA");
    assert.equal(c.source, "scan");
    assert.ok(/navy/i.test(c.line), c.line);
    assert.ok(c.line.length <= 110, `too long: ${c.line}`);
    assert.ok(c.colors.length >= 1 && c.colors[0].name === "Navy", JSON.stringify(c.colors));
    const again = await genesisComment("blob:http://127.0.0.1:43191/x");
    assert.equal(again.line, c.line, "same photo, same read (no random lines)");
    const none = commentFromPalette([]);
    assert.equal(none.source, "unreadable");
    assert.equal(fetchCalls, before, "no fetch while commenting");
  });
  await run("genesisScanComment (Scan/Digitize camera) reads the garment on-device", async () => {
    const before = fetchCalls;
    const { genesisScanComment } = require(src("lib/genesis/comment.ts"));
    const c = await genesisScanComment("data:image/jpeg;base64,AAAA");
    assert.ok(["scan", "unreadable"].includes(c.source));
    assert.ok(c.line.length > 0 && c.line.length <= 130, c.line);
    const again = await genesisScanComment("data:image/jpeg;base64,AAAA");
    assert.equal(again.line, c.line, "deterministic");
    assert.equal(fetchCalls, before, "no fetch while reading the garment");
  });

  console.log(fetchCalls === 0 ? "fetch calls: 0" : `fetch calls: ${fetchCalls}`);
  if (fetchCalls !== 0) process.exitCode = 1;
})();
