#!/usr/bin/env node
/**
 * Genesis on Google Gemini (part of npm run test:genesis). Gemini is mocked:
 *  1. Fashion Sense routes (Scan, Digitize, Aura, Alchemy, outfit, lens) call
 *     Gemini, photos included; failures and offline fall back on-device.
 *  2. Genesis text chat streams through Gemini; errors map to notices.
 *  3. Gemini Live messages drive the conversation/face (VAD turns, barge-in).
 *  4. The xAI proxy is gone: no XAI key, no /api/genesis routes.
 */
require("./genesis-ts-hook.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const ROOT = path.resolve(__dirname, "..");
const src = (p) => path.join(ROOT, "src", p);
let fetches = 0;
globalThis.fetch = async (u) => {
  fetches++;
  throw new Error(`unexpected fetch ${u}`);
};
const setOnline = (on) => Object.defineProperty(globalThis, "navigator", { value: { onLine: on }, configurable: true });

async function run(label, fn) {
  try {
    await fn();
    console.log(`  ✓ ${label}`);
  } catch (err) {
    console.error(`  ✗ ${label}\n    ${err && err.stack ? err.stack : err}`);
    process.exitCode = 1;
  }
}
const fresh = () => {
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(ROOT, "src"))) delete require.cache[k];
};
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

(async () => {
  console.log("Fashion Sense on Gemini (mocked)");
  for (const isStatic of ["1", ""]) {
    process.env.NEXT_PUBLIC_MODE_STATIC = isStatic;
    fresh();
    setOnline(true);
    const flavour = isStatic ? "static/iOS" : "web";
    const G = require(src("lib/genesis/gemini-client.ts"));
    const { apiFetch } = require(src("lib/api-local.ts"));
    const { DEMO_CLOSET, DEMO_POSTS } = require(src("lib/seed-data.ts"));
    const post = (DEMO_POSTS || [])[0] || { id: "p", caption: "Navy tailoring", lookHex: "#1E2A44", imageUrl: PNG };
    const calls = [];
    const answers = {
      scan: { hexes: ["#112233", "#445566", "#778899", "#AABBCC"] },
      digitize: { dominantHexCode: "#1e4db7", materialComposition: "Wool flannel", itemCategory: "Blazer" },
      lens: { query: "navy wool flannel blazer" },
      aura: { score: 87, reasons: ["Navy anchors it"], complete: [{ itemId: DEMO_CLOSET[0].id, reason: "same depth" }], clash: [] },
      alchemy: { description: "Rebuilt from your rail.", items: [{ id: DEMO_CLOSET[0].id, role: "top", reason: "anchor" }], gaps: [] },
      outfit: { description: "Tonal navy.", score: 90, items: [{ id: DEMO_CLOSET[0].id, role: "Anchor", reason: "base" }], alternatives: [] },
    };
    const which = (p) => (/Color Scanner/.test(p) ? "scan" : /single garment/.test(p) ? "digitize" : /shopping lens/.test(p) ? "lens" : /Aura/.test(p) ? "aura" : /Alchemy/.test(p) ? "alchemy" : "outfit");
    G.setGeminiGenerate(async (prompt, opts = {}) => {
      calls.push({ kind: which(prompt), image: opts.image || null, prompt });
      return JSON.stringify(answers[which(prompt)]);
    });
    const routes = [
      ["/api/gemini/scan", { imageUrl: PNG, seed: ["#000000"] }, "scan"],
      ["/api/gemini/digitize", { imageBase64: PNG }, "digitize"],
      ["/api/lens", { itemCategory: "Blazer", dominantHexCode: "#1E4DB7", materialComposition: "Wool" }, "lens"],
      ["/api/gemini/aura", { post, closet: DEMO_CLOSET, viewerId: "me" }, "aura"],
      ["/api/gemini/alchemy", { post, closet: DEMO_CLOSET }, "alchemy"],
      ["/api/gemini/outfit", { items: DEMO_CLOSET, selectedId: DEMO_CLOSET[0].id, prompt: "dinner" }, "outfit"],
    ];
    await run(`[${flavour}] every Fashion Sense route calls Gemini, photos included`, async () => {
      for (const [route, body, kind] of routes) {
        calls.length = 0;
        const res = await apiFetch(route, { method: "POST", body: JSON.stringify(body) });
        const json = await res.json();
        assert.equal(res.status, 200, route);
        assert.equal(json.provider, "gemini", `${route} answered by Gemini`);
        assert.ok(!json.fallback, route);
        assert.equal(calls.length, 1, route);
        assert.equal(calls[0].kind, kind);
        if (kind === "scan" || kind === "digitize") {
          assert.ok(calls[0].image && calls[0].image.data.startsWith("iVBOR"), `${route} sends the photo to Gemini`);
          assert.equal(calls[0].image.mimeType, "image/png");
        }
      }
    });
    await run(`[${flavour}] Gemini failure falls back to the on-device answer`, async () => {
      G.setGeminiGenerate(async () => {
        throw new Error("503 unavailable");
      });
      for (const [route, body] of routes) {
        const json = await (await apiFetch(route, { method: "POST", body: JSON.stringify(body) })).json();
        assert.equal(json.fallback, true, route);
        assert.equal(json.provider, "genesis-local", route);
      }
    });
    await run(`[${flavour}] offline: no Gemini call, on-device fallback answers`, async () => {
      let n = 0;
      G.setGeminiGenerate(async () => {
        n++;
        return "{}";
      });
      setOnline(false);
      for (const [route, body] of routes) {
        const json = await (await apiFetch(route, { method: "POST", body: JSON.stringify(body) })).json();
        assert.equal(json.fallback, true, route);
      }
      assert.equal(n, 0);
      setOnline(true);
      G.setGeminiGenerate(null);
    });
  }

  console.log("Genesis chat on Gemini (mocked)");
  fresh();
  setOnline(true);
  const client = require(src("lib/genesis/client.ts"));
  const { DEMO_CLOSET } = require(src("lib/seed-data.ts"));
  const { closetAsText } = require(src("lib/genesis/network.ts"));
  await run("text chat streams Gemini deltas with Genesis' instructions and the closet", async () => {
    let seen;
    client.setChatStream(async (system, history, onDelta) => {
      seen = { system, history };
      onDelta("Navy ");
      onDelta("wool, always.");
      return "Navy wool, always.";
    });
    const out = [];
    const full = await client.streamChat([{ role: "user", content: "Tonight?" }], closetAsText(DEMO_CLOSET), (d) => out.push(d));
    assert.equal(full, "Navy wool, always.");
    assert.deepEqual(out, ["Navy ", "wool, always."]);
    assert.match(seen.system, /You are Genesis/);
    assert.match(seen.system, new RegExp(DEMO_CLOSET[0].name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });
  await run("chat errors map to notices (offline, not enabled, quota, network)", async () => {
    const fail = (msg) => client.setChatStream(async () => {
      throw new Error(msg);
    });
    const kind = async () => {
      try {
        await client.streamChat([{ role: "user", content: "hi" }], [], () => {});
      } catch (e) {
        return e.notice.kind;
      }
    };
    fail("[403] The user has not accepted the terms of service: generative-language-api");
    assert.equal(await kind(), "not-configured");
    fail("AI: api-not-enabled (AI/api-not-enabled)");
    assert.equal(await kind(), "not-configured");
    fail("[429] Resource exhausted");
    assert.equal(await kind(), "rate-limited");
    fail("TypeError: Failed to fetch");
    assert.equal(await kind(), "unreachable");
    setOnline(false);
    assert.equal(await kind(), "offline");
    setOnline(true);
    client.setChatStream(null);
  });

  console.log("Conversation state machine");
  fresh();
  const C = require(src("lib/genesis/conversation.ts"));
  const step = (s, ...as) => as.reduce(C.conversationReducer, s);
  await run("text: thinking → speaking → success → idle", async () => {
    let s = step(C.initialConversation, { type: "text/send", id: "u1", replyId: "g1", text: "hi" });
    assert.equal(s.phase, "thinking");
    assert.equal(C.faceStateFor(s.phase), "thinking");
    assert.deepEqual(s.messages.map((m) => [m.role, m.text, !!m.pending]), [["user", "hi", false], ["genesis", "", true]]);
    s = step(s, { type: "text/delta", replyId: "g1", delta: "Wear " }, { type: "text/delta", replyId: "g1", delta: "navy." });
    assert.equal(C.faceStateFor(s.phase), "speaking");
    assert.equal(s.messages[1].text, "Wear navy.");
    s = step(s, { type: "text/done", replyId: "g1" });
    assert.equal(C.faceStateFor(s.phase), "success");
    s = step(s, { type: "settle" });
    assert.equal(C.faceStateFor(s.phase), "idle");
    assert.deepEqual(C.historyForModel(s.messages), [{ role: "user", content: "hi" }, { role: "assistant", content: "Wear navy." }]);
  });
  await run("text failure drops the empty reply and shows a notice", async () => {
    const s = step(C.initialConversation, { type: "text/send", id: "u1", replyId: "g1", text: "hi" }, { type: "text/fail", replyId: "g1", notice: C.notice("offline") });
    assert.equal(s.phase, "idle");
    assert.equal(s.messages.length, 1);
    assert.equal(s.notice.kind, "offline");
  });
  console.log("Gemini Live -> conversation");
  await run("voice: listen → pause → think → speak → listen, transcripts land", async () => {
    const L = new C.LiveMapper();
    let s = step(C.initialConversation, { type: "voice/connecting" });
    assert.equal(C.faceStateFor(s.phase), "thinking");
    s = step(s, { type: "voice/open" });
    assert.equal(C.faceStateFor(s.phase), "listening");
    const msgs = [
      { type: "serverContent", inputTranscription: { text: "what goes with" } },
      { type: "serverContent", inputTranscription: { text: " olive?" } },
      { type: "serverContent", modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: "AAAA" } }] } },
      { type: "serverContent", outputTranscription: { text: "Cream " } },
      { type: "serverContent", outputTranscription: { text: "and cognac." } },
    ];
    for (const m of msgs) s = step(s, ...L.map(m));
    assert.equal(C.faceStateFor(s.phase), "speaking");
    assert.deepEqual(s.messages.map((m) => [m.role, m.text]), [["user", "what goes with olive?"], ["genesis", "Cream and cognac."]]);
    s = step(s, ...L.map({ type: "serverContent", turnComplete: true }));
    assert.equal(s.phase, "speaking", "still speaking until playback drains");
    s = step(s, { type: "voice/playback-done" });
    assert.equal(C.faceStateFor(s.phase), "listening");
    s = step(s, { type: "voice/end" });
    assert.equal(s.voice, "off");
    assert.equal(C.faceStateFor(s.phase), "success");
  });
  await run("barge-in (you talk over her / server interrupted) cuts Genesis off", async () => {
    const L = new C.LiveMapper();
    let s = step(C.initialConversation, { type: "voice/connecting" }, { type: "voice/open" });
    s = step(s, ...L.map({ type: "serverContent", outputTranscription: { text: "Let me tell you about" } }));
    s = step(s, ...L.map({ type: "serverContent", modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: "AAAA" } }] } }));
    assert.equal(s.phase, "speaking");
    s = step(s, ...L.map({ type: "serverContent", inputTranscription: { text: "wait" } }));
    assert.equal(s.phase, "listening");
    assert.equal(s.messages[0].interrupted, true);
    assert.equal(s.messages[0].pending, false);
    s = step(s, ...L.map({ type: "serverContent", interrupted: true }));
    assert.equal(s.phase, "listening");
    assert.equal(s.messages.at(-1).text, "wait");
  });
  await run("typed text inside voice, mic denial", async () => {
    let s = step(C.initialConversation, { type: "voice/connecting" }, { type: "voice/open" }, { type: "voice/user-text", id: "u9", text: "shorter please" });
    assert.equal(s.phase, "thinking");
    assert.equal(s.messages.at(-1).text, "shorter please");
    s = step(C.initialConversation, { type: "voice/connecting" }, { type: "voice/fail", notice: C.notice("mic-denied") });
    assert.equal(s.voice, "off");
    assert.equal(C.faceStateFor(s.phase), "idle");
    assert.match(s.notice.text, /Settings/);
  });

  console.log("xAI retired");
  await run("no xAI key, proxy or realtime URL anywhere in the app", async () => {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(path.join(ROOT, "src"))) {
      const t = fs.readFileSync(f, "utf8");
      assert.ok(!/XAI_API_KEY|api\.x\.ai|xai-client-secret/.test(t), f);
    }
    assert.ok(!fs.existsSync(path.join(ROOT, "src/app/api/genesis")));
    assert.ok(!fs.existsSync(path.join(ROOT, "server/genesis-proxy")));
  });

  console.log("Voice engine helpers");
  fresh();
  const { Resampler } = require(src("lib/genesis/voice.ts"));
  await run("48 kHz mic → 16 kHz PCM for Gemini Live", async () => {
    const r = new Resampler(48000, 16000);
    let n = 0;
    for (let i = 0; i < 10; i++) n += r.push(new Float32Array(4800).fill(0.5)).length;
    assert.ok(Math.abs(n - 16000) <= 2, String(n));
  });
  if (fetches) {
    console.error(`unexpected fetch calls: ${fetches}`);
    process.exitCode = 1;
  }
})();
