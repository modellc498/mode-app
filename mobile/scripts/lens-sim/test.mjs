import assert from "node:assert/strict";
import React from "react";
import TR from "react-test-renderer";
import { NativeLens, lensDiag } from "./lens.bundle.mjs";
globalThis.IS_REACT_ACT_ENVIRONMENT = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idx = (log, name) => log.findIndex((e) => e[0] === name);

async function scenario(name, sim, fn) {
  globalThis.SIM = { log: [], cam: "authorized", mic: "authorized", ...sim };
  lensDiag.reset();
  const statuses = [];
  const readies = [];
  let props = { facing: "back", command: null, active: true, videoMode: false,
    onReady: (i) => readies.push(i), onCapture: (c) => statuses.push({ capture: c.mediaType }), onStatus: (s) => statuses.push(s) };
  let root;
  TR.act(() => { root = TR.create(React.createElement(NativeLens, props)); });
  const set = (p) => { props = { ...props, ...p }; root.update(React.createElement(NativeLens, props)); };
  try { await fn({ statuses, readies, set, log: globalThis.SIM.log }); console.log("PASS", name); }
  catch (e) { console.log("FAIL", name, "\n log:", JSON.stringify(globalThis.SIM.log), "\n diag:", lensDiag.summary(), "\n", e.message); process.exitCode = 1; }
  finally { root.unmount(); }
}

let cmdId = 0;
const cmd = (action) => ({ id: ++cmdId, action });

await scenario("open: preview mounts and lays out before the device is handed over; session starts; ready", {}, async ({ statuses, readies, log }) => {
  await sleep(700);
  assert.ok(idx(log, "mount") >= 0, "camera view mounted");
  const firstConfigure = idx(log, "configure");
  assert.ok(firstConfigure > idx(log, "configure-empty"), "empty session first, device only after arming");
  const stages = lensDiag.snapshot().stages.map((s) => s.name);
  assert.ok(stages.indexOf("layout") < stages.indexOf("armed"), "armed after layout");
  assert.ok(stages.includes("started") && stages.includes("preview"), "started + preview");
  assert.equal(statuses.at(-1).phase, "ready");
  assert.equal(readies.length >= 1, true);
  assert.equal(log[firstConfigure][2], false, "no mic at open");
  assert.equal(log.filter((e) => e[0] === "configure").length, 1, "exactly one device configuration at open (no reconfigure loop)");
  assert.equal(log.filter((e) => e[0] === "start-requested").length, 1, "session started once");
  assert.equal(lensDiag.snapshot().healthy, true);
});

await scenario("mic joins ~1.2 s after the preview is live", {}, async ({ log }) => {
  await sleep(2200);
  const withMic = log.filter((e) => e[0] === "configure" && e[2] === true);
  assert.equal(withMic.length, 1, "one reconfiguration with the mic");
  assert.equal(lensDiag.snapshot().fields.audio, "attached");
});

await scenario("hold before the mic joined: attach, then record with sound", {}, async ({ set, log, statuses }) => {
  await sleep(600);
  set({ command: cmd("start") });
  await sleep(400);
  const rec = log.find((e) => e[0] === "recording");
  assert.ok(rec, "recording started after the mic was attached");
  assert.equal(rec[1], true, "with audio");
  set({ command: cmd("stop") });
  await sleep(900);
  assert.ok(log.some((e) => e[0] === "stop-recording"));
  assert.ok(statuses.some((s) => s.capture === "video"), "clip delivered");
});

await scenario("tap-length hold released before the mic joined: no recording, back to ready", {}, async ({ set, log, statuses }) => {
  await sleep(600);
  set({ command: cmd("start") });
  set({ command: cmd("stop") });
  await sleep(300);
  assert.ok(!log.some((e) => e[0] === "recording"));
  assert.equal(statuses.at(-1).phase, "ready");
});

await scenario("photo works at open (no mic involved)", {}, async ({ set, statuses }) => {
  await sleep(600);
  set({ command: cmd("photo") });
  await sleep(100);
  assert.ok(statuses.some((s) => s.capture === "image"));
});

await scenario("tap while the mic is joining: photo queued, then taken", { configureMs: 400 }, async ({ set, log, statuses }) => {
  // preview live at ~1.0 s (260 arm + 400 configure + 60 start + 20 preview), mic joins 1.2 s later
  for (let i = 0; i < 40 && !log.some((e) => e[0] === "configure" && e[2] === true); i += 1) await sleep(100);
  assert.ok(log.some((e) => e[0] === "configure" && e[2] === true), "mic reconfiguration began");
  set({ command: cmd("photo") });
  await sleep(700);
  assert.ok(lensDiag.snapshot().stages.some((st) => st.name === "photo-queued"), "queued");
  assert.ok(statuses.some((st) => st.capture === "image"), "taken after the reconfiguration");
});

await scenario("video mode: mic attached from the start", {}, async ({ set, log }) => {
  set({ videoMode: true });
  await sleep(700);
  const configures = log.filter((e) => e[0] === "configure");
  assert.equal(configures[0][2], true);
});

await scenario("camera permission not determined: asked once, then starts", { cam: "not-determined" }, async ({ log, statuses }) => {
  await sleep(900);
  assert.equal(log.filter((e) => e[0] === "request" && e[1] === "cam").length, 1);
  assert.equal(statuses.at(-1).phase, "ready");
});

await scenario("no layout ever: armed by the fallback", { noLayout: true }, async ({ statuses }) => {
  await sleep(2000);
  assert.equal(statuses.at(-1).phase, "ready");
  assert.ok(lensDiag.snapshot().errors.some((e) => /never reported a layout/.test(e)));
});

await scenario("closing: isActive false keeps the view mounted", {}, async ({ set, log }) => {
  await sleep(600);
  set({ active: false });
  await sleep(50);
  assert.ok(log.some((e) => e[0] === "isActive" && e[1] === false));
});

await scenario("audio interruption with mic attached: drop the mic, keep the camera", {}, async ({ log }) => {
  await sleep(2200);
  const p = globalThis.SIM.cameraProps.current;
  TR.act(() => p.onInterruptionStarted("audio-device-in-use-by-another-client"));
  await sleep(200);
  const last = log.filter((e) => e[0] === "configure").at(-1);
  assert.equal(last[2], false, "reconfigured without the mic");
  assert.equal(lensDiag.snapshot().fields.audio, "blocked");
});

await scenario("session never starts: card after 8 s with the stages", { neverStart: true }, async ({ statuses }) => {
  await sleep(9000);
  const last = statuses.at(-1);
  assert.equal(last.phase, "error");
  assert.match(last.message, /ERR_CAMERA_START/);
  assert.match(last.message, /stages: .*armed/);
});
