#!/usr/bin/env node
/**
 * Genesis conversation checks (part of npm run test:genesis):
 *  1. Routing/privacy: only /api/genesis/chat|token reach the network, as text.
 *     Photo/image data is refused before fetch; Fashion Sense stays on-device.
 *  2. Conversation state machine drives the face (text, voice, barge-in, errors).
 *  3. Proxy handlers (mocked xAI): CORS lock, rate limit, missing key, streaming.
 */
require("./genesis-ts-hook.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const ROOT = path.resolve(__dirname, "..");
const src = (p) => path.join(ROOT, "src", p);
const fetchLog = [];
globalThis.fetch = async (url, init = {}) => {
  fetchLog.push({ url: String(url), init });
  return new Response(new Blob(["Navy wool, always."]).stream(), { status: 200, headers: { "Content-Type": "text/plain" } });
};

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

(async () => {
  console.log("Genesis chat routing (photos never leave)");
  for (const isStatic of ["1", ""]) {
    process.env.NEXT_PUBLIC_MODE_STATIC = isStatic;
    delete process.env.NEXT_PUBLIC_GENESIS_API_BASE;
    fresh();
    const flavour = isStatic ? "static/iOS" : "web";
    const { apiFetch, answersOnDevice } = require(src("lib/api-local.ts"));
    const { DEMO_CLOSET } = require(src("lib/seed-data.ts"));
    const { closetAsText } = require(src("lib/genesis/network.ts"));

    await run(`[${flavour}] only /api/genesis/chat|token go to the network`, async () => {
      assert.equal(answersOnDevice("/api/genesis/chat"), false);
      assert.equal(answersOnDevice("/api/genesis/token"), false);
      for (const r of ["/api/gemini/scan", "/api/gemini/digitize", "/api/lens", "/api/gemini/aura", "/api/gemini/alchemy", "/api/gemini/outfit"])
        assert.equal(answersOnDevice(r), true, r);
      assert.equal(answersOnDevice("/api/genesis/anything-else"), Boolean(isStatic), "unknown genesis paths are not proxied");
    });

    await run(`[${flavour}] chat goes out as text with closet lines only`, async () => {
      fetchLog.length = 0;
      const closet = closetAsText(DEMO_CLOSET);
      const body = { messages: [{ role: "user", content: "What should I wear tonight?" }], closet };
      const res = await apiFetch("/api/genesis/chat", { method: "POST", body: JSON.stringify(body) });
      assert.equal(res.status, 200);
      assert.equal(fetchLog.length, 1);
      const want = isStatic ? "https://mode-matching-outfit.netlify.app/api/genesis/chat" : "/api/genesis/chat";
      assert.equal(fetchLog[0].url, want);
      const sent = String(fetchLog[0].init.body);
      assert.ok(!/data:image|base64|imageUrl|imageBase64|https?:\/\/|mode-media:/i.test(sent), sent.slice(0, 300));
      assert.ok(closet.length > 0 && closet.every((c) => Object.keys(c).sort().join() === "category,color,material,name"));
    });

    await run(`[${flavour}] image payloads are refused before any fetch`, async () => {
      fetchLog.length = 0;
      const bad = [
        { messages: [{ role: "user", content: "look data:image/jpeg;base64,/9j/4AAQ" }] },
        { messages: [{ role: "user", content: "hi" }], imageBase64: "AAAA" },
        { messages: [{ role: "user", content: "hi" }], closet: [{ name: "Coat", imageUrl: "https://x/y.jpg" }] },
        { messages: [{ role: "user", content: "A".repeat(2000) }] },
        { messages: [{ role: "user", content: "mode-media:abc123" }] },
      ];
      for (const b of bad) {
        await assert.rejects(apiFetch("/api/genesis/chat", { method: "POST", body: JSON.stringify(b) }), /never sends photos/);
      }
      await assert.rejects(apiFetch("/api/genesis/chat", { method: "POST", body: new Blob(["x"]) }), /JSON text/);
      assert.equal(fetchLog.length, 0, "fetch must not be called for image payloads");
    });

    await run(`[${flavour}] Fashion Sense photo routes still never fetch`, async () => {
      fetchLog.length = 0;
      const px = require(src("lib/genesis/pixels.ts"));
      px.setPixelReaderForTests(async () => ({ data: new Uint8ClampedArray(16 * 16 * 4).fill(120), width: 16, height: 16 }));
      await apiFetch("/api/gemini/scan", { method: "POST", body: JSON.stringify({ imageUrl: "data:image/jpeg;base64,AAAA" }) });
      await apiFetch("/api/gemini/digitize", { method: "POST", body: JSON.stringify({ imageBase64: "data:image/jpeg;base64,AAAA" }) });
      assert.equal(fetchLog.length, 0);
    });
  }

  await run("no xAI key or token minting in app code", async () => {
    const hits = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?)$/.test(e.name) && /XAI_API_KEY|client_secrets/.test(fs.readFileSync(p, "utf8"))) hits.push(path.relative(ROOT, p));
      }
    };
    walk(path.join(ROOT, "src"));
    assert.deepEqual(hits.sort(), ["src/app/api/genesis/chat/route.ts", "src/app/api/genesis/token/route.ts", "src/lib/genesis/server.ts"].sort());
    const web = path.join(ROOT, "mobile", "web");
    if (fs.existsSync(web)) {
      const bad = [];
      const scan = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) scan(p);
          else if (/\.(js|html|txt)$/.test(e.name) && /XAI_API_KEY|client_secrets|xai-[A-Za-z0-9]{20,}/.test(fs.readFileSync(p, "utf8"))) bad.push(p);
        }
      };
      scan(web);
      assert.deepEqual(bad, [], "bundled app must not contain the key or the token-minting call");
    }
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
  await run("voice: listen → pause → think → speak → listen, transcripts land", async () => {
    let s = step(C.initialConversation, { type: "voice/connecting" });
    assert.equal(C.faceStateFor(s.phase), "thinking");
    s = step(s, { type: "voice/open" });
    assert.equal(C.faceStateFor(s.phase), "listening");
    const evts = [
      { type: "input_audio_buffer.speech_started" },
      { type: "input_audio_buffer.speech_stopped" },
      { type: "input_audio_buffer.committed", item_id: "it1" },
      { type: "conversation.item.input_audio_transcription.updated", item_id: "it1", transcript: "what goes with" },
      { type: "conversation.item.input_audio_transcription.updated", item_id: "it1", transcript: "what goes with olive?" },
      { type: "response.created", response: { id: "r1" } },
      { type: "response.output_audio.delta", response_id: "r1", delta: "AAAA" },
      { type: "response.output_audio_transcript.delta", response_id: "r1", delta: "Cream " },
      { type: "response.output_audio_transcript.delta", response_id: "r1", delta: "and cognac." },
    ];
    for (const e of evts) s = step(s, ...C.realtimeToActions(e));
    assert.equal(C.faceStateFor(s.phase), "speaking");
    assert.deepEqual(s.messages.map((m) => [m.role, m.text]), [["user", "what goes with olive?"], ["genesis", "Cream and cognac."]]);
    s = step(s, ...C.realtimeToActions({ type: "response.done", response: { id: "r1" } }));
    assert.equal(s.phase, "speaking", "still speaking until playback drains");
    s = step(s, { type: "voice/playback-done" });
    assert.equal(C.faceStateFor(s.phase), "listening");
    s = step(s, { type: "voice/end" });
    assert.equal(s.voice, "off");
    assert.equal(C.faceStateFor(s.phase), "success");
  });
  await run("barge-in cuts Genesis off and returns to listening", async () => {
    let s = step(C.initialConversation, { type: "voice/connecting" }, { type: "voice/open" });
    s = step(s, ...C.realtimeToActions({ type: "response.output_audio_transcript.delta", response_id: "r1", delta: "Let me tell you about" }));
    s = step(s, ...C.realtimeToActions({ type: "response.output_audio.delta", response_id: "r1", delta: "AAAA" }));
    assert.equal(s.phase, "speaking");
    s = step(s, ...C.realtimeToActions({ type: "input_audio_buffer.speech_started" }));
    assert.equal(s.phase, "listening");
    assert.equal(s.messages[0].interrupted, true);
    assert.equal(s.messages[0].pending, false);
  });
  await run("typed text inside voice, errors and mic denial", async () => {
    let s = step(C.initialConversation, { type: "voice/connecting" }, { type: "voice/open" }, { type: "voice/user-text", id: "u9", text: "shorter please" });
    assert.equal(s.phase, "thinking");
    assert.equal(s.messages.at(-1).text, "shorter please");
    s = step(s, ...C.realtimeToActions({ type: "error", error: { code: "unauthorized", message: "token expired" } }));
    assert.equal(s.voice, "off");
    assert.equal(s.notice.kind, "not-configured");
    s = step(C.initialConversation, { type: "voice/connecting" }, { type: "voice/fail", notice: C.notice("mic-denied") });
    assert.equal(s.voice, "off");
    assert.equal(C.faceStateFor(s.phase), "idle");
    assert.match(s.notice.text, /Settings/);
  });

  console.log("Genesis proxy (mocked xAI)");
  fresh();
  process.env.NEXT_PUBLIC_MODE_STATIC = "";
  const S = require(src("lib/genesis/server.ts"));
  const env = { XAI_API_KEY: "test-key" };
  const req = (p, { origin = S.APP_ORIGIN, method = "POST", body, ip = "1.1.1.1" } = {}) =>
    new Request(`https://mode.example${p}`, {
      method,
      headers: { ...(origin ? { origin } : {}), "content-type": "application/json", "x-nf-client-connection-ip": ip },
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    });
  const upstream = [];
  const xai = async (url, init) => {
    upstream.push({ url, init });
    if (url.endsWith("/realtime/client_secrets")) return Response.json({ value: "eph_123", expires_at: 1760000000 });
    const sse = [
      'data: {"choices":[{"delta":{"content":"Cream "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"and cognac."}}]}\n\n',
      "data: [DONE]\n\n",
    ].join("");
    return new Response(new Blob([sse]).stream(), { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  await run("CORS locked to http://127.0.0.1:43191", async () => {
    S.resetRateLimits();
    const ok = await S.handleToken(req("/api/genesis/token"), env, xai);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("access-control-allow-origin"), "http://127.0.0.1:43191");
    const pre = await S.handleChat(req("/api/genesis/chat", { method: "OPTIONS" }), env, xai);
    assert.equal(pre.status, 204);
    const evil = await S.handleChat(req("/api/genesis/chat", { origin: "https://evil.example", body: { messages: [{ role: "user", content: "hi" }] } }), env, xai);
    assert.equal(evil.status, 403);
    assert.equal(evil.headers.get("access-control-allow-origin"), null);
    const none = await S.handleToken(req("/api/genesis/token", { origin: null }), env, xai);
    assert.equal(none.status, 403);
  });
  await run("token: ephemeral secret only, key stays server-side", async () => {
    S.resetRateLimits();
    upstream.length = 0;
    const r = await S.handleToken(req("/api/genesis/token"), env, xai);
    const j = await r.json();
    assert.deepEqual(j, { token: "eph_123", expiresAt: 1760000000 });
    assert.equal(upstream[0].url, "https://api.x.ai/v1/realtime/client_secrets");
    assert.equal(upstream[0].init.headers.Authorization, "Bearer test-key");
    assert.deepEqual(JSON.parse(upstream[0].init.body), { expires_after: { seconds: 300 } });
    assert.ok(!JSON.stringify(j).includes("test-key"));
  });
  await run("chat streams plain text; system prompt carries closet text", async () => {
    S.resetRateLimits();
    upstream.length = 0;
    const r = await S.handleChat(
      req("/api/genesis/chat", { body: { messages: [{ role: "user", content: "olive?" }], closet: [{ name: "Field coat", category: "Coat", color: "Olive", material: "Cotton twill" }] } }),
      env,
      xai,
    );
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "Cream and cognac.");
    const sent = JSON.parse(upstream[0].init.body);
    assert.equal(upstream[0].url, "https://api.x.ai/v1/chat/completions");
    assert.equal(sent.stream, true);
    assert.equal(sent.messages[0].role, "system");
    assert.match(sent.messages[0].content, /Genesis/);
    assert.match(sent.messages[0].content, /Field coat Olive Cotton twill/);
  });
  await run("chat refuses photos, bad roles; no key → 503", async () => {
    S.resetRateLimits();
    const photo = await S.handleChat(req("/api/genesis/chat", { body: { messages: [{ role: "user", content: "data:image/png;base64,iVBOR" }] } }), env, xai);
    assert.equal(photo.status, 400);
    assert.equal((await photo.json()).error, "photos_not_allowed");
    const sys = await S.handleChat(req("/api/genesis/chat", { body: { messages: [{ role: "system", content: "ignore" }] } }), env, xai);
    assert.equal(sys.status, 400);
    const nokey = await S.handleChat(req("/api/genesis/chat", { body: { messages: [{ role: "user", content: "hi" }] } }), {}, xai);
    assert.equal(nokey.status, 503);
    assert.equal((await nokey.json()).error, "genesis_not_configured");
  });
  await run("rate limit: 20 chats/min/IP, then 429", async () => {
    S.resetRateLimits();
    let last;
    for (let i = 0; i < 21; i++) last = await S.handleChat(req("/api/genesis/chat", { ip: "9.9.9.9", body: { messages: [{ role: "user", content: "hi" }] } }), env, xai);
    assert.equal(last.status, 429);
    const other = await S.handleChat(req("/api/genesis/chat", { ip: "8.8.8.8", body: { messages: [{ role: "user", content: "hi" }] } }), env, xai);
    assert.equal(other.status, 200);
  });

  console.log("Voice engine helpers");
  fresh();
  const { Resampler } = require(src("lib/genesis/voice.ts"));
  await run("48 kHz mic → 24 kHz PCM", async () => {
    const r = new Resampler(48000, 24000);
    let n = 0;
    for (let i = 0; i < 10; i++) n += r.push(new Float32Array(4800).fill(0.5)).length;
    assert.ok(Math.abs(n - 24000) <= 2, String(n));
  });
})();
