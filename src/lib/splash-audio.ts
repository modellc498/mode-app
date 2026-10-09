import { loadControls } from "@/lib/controls";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let playing = false;
let phase: "idle" | "playing" | "faded" = "idle";

function audioContext() {
  const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) {
    // Build 23 silence: in the iOS app, Web Audio defaulted to WebKit's "ambient" session, which the
    // Ring/Silent switch mutes. Ask for "playback" before the context exists (iOS 16.4+ Audio Session API).
    if (nativeShell()) {
      try {
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) session.type = "playback";
      } catch {
        /* older WebKit */
      }
    }
    ctx = new Ctx();
    armUnlock(ctx);
  }
  return ctx;
}

/** Resume whenever the context is not running ("suspended", or WebKit's "interrupted" after a call/Siri). */
function wake(context: AudioContext) {
  if (context.state !== "running") void context.resume().catch(() => undefined);
}

/**
 * Unlock on the first touch: resume the shared context and play one silent sample inside the gesture
 * (the classic WebKit unlock). Also re-wake on every later touch and when the app returns to the foreground.
 */
function armUnlock(context: AudioContext) {
  let primed = false;
  const onGesture = () => {
    wake(context);
    if (primed) return;
    primed = true;
    try {
      const src = context.createBufferSource();
      src.buffer = context.createBuffer(1, 1, 22050);
      src.connect(context.destination);
      src.start(0);
    } catch {
      /* ignore */
    }
  };
  for (const type of ["touchstart", "touchend", "pointerdown", "pointerup", "click", "keydown"]) {
    window.addEventListener(type, onGesture, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") wake(context);
  });
}

/** Native shells may autoplay. A normal browser waits for a gesture. */
function nativeShell() {
  try {
    const w = window as Window & {
      __MODE_NATIVE__?: boolean;
      ReactNativeWebView?: { postMessage?: (body: string) => void };
      Capacitor?: unknown;
    };
    return Boolean(w.__MODE_NATIVE__ || w.ReactNativeWebView || w.Capacitor);
  } catch {
    return false;
  }
}

export function splashCuePhase() {
  return phase;
}

/**
 * Pass 51: the approved splash ambience, "G2 heartbeat mid" (a soft galaxy hum centred ~200 Hz with a
 * slow 44 BPM lub-dub inside it). /splash-hum.wav is a 30 s seamless loop (48 kHz/16-bit, made from the
 * 96 kHz master). It plays through an AudioBufferSourceNode with loop=true, so the loop is gapless.
 * Modest level, 2.5 s fade-in, and fadeSplashHum() fades it out and stops it when he enters.
 */
const HUM_URL = "/splash-hum.wav";
const HUM_LEVEL = 0.7;
const HUM_FADE_IN = 2.5;
let humBuffer: AudioBuffer | null = null;
let humLoading: Promise<AudioBuffer | null> | null = null;
let humSource: AudioBufferSourceNode | null = null;

function loadHum(context: AudioContext) {
  if (humBuffer) return Promise.resolve(humBuffer);
  if (humLoading) return humLoading;
  humLoading = fetch(HUM_URL)
    .then((res) => res.arrayBuffer())
    .then(
      (data) =>
        new Promise<AudioBuffer>((resolve, reject) => {
          // Callback form for older WebKit; the promise form elsewhere.
          const p = context.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
          p?.then(resolve, reject);
        }),
    )
    .then((decoded) => {
      humBuffer = decoded;
      return decoded;
    })
    .catch(() => {
      humLoading = null;
      return null;
    });
  return humLoading;
}

function startHumLoop(context: AudioContext, out: GainNode, buffer: AudioBuffer) {
  if (humSource || master !== out || phase !== "playing") return;
  const src = context.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.connect(out);
  const now = context.currentTime;
  out.gain.cancelScheduledValues(now);
  out.gain.setValueAtTime(0.0001, now);
  out.gain.exponentialRampToValueAtTime(HUM_LEVEL, now + HUM_FADE_IN);
  src.start(now);
  humSource = src;
}

/** Pass 48: create the (suspended) audio graph context before the first press so the press never stalls. */
export function warmSplashAudio() {
  try {
    if (!loadControls().sound) return;
    const context = audioContext();
    if (context) void loadHum(context);
  } catch {
    /* ignore */
  }
}

/** Start the looping splash hum (idempotent). visualSeconds is kept for older callers. */
export function startSplashHum(fromGesture = false, _visualSeconds = 0) {
  try {
    if (!loadControls().sound) return;
    if (!fromGesture && !nativeShell()) return;
    const context = audioContext();
    if (!context) return;
    wake(context);
    if (playing || phase === "faded") return;
    playing = true;
    phase = "playing";
    const out = context.createGain();
    out.gain.setValueAtTime(0.0001, context.currentTime);
    out.connect(context.destination);
    master = out;
    void loadHum(context).then((buffer) => {
      try {
        if (buffer) startHumLoop(context, out, buffer);
      } catch {
        /* audio is optional */
      }
    });
  } catch {
    playing = false;
    phase = "idle";
  }
}

/**
 * Pass 52: the approved lens enter sound ("lens-enter-louder", Alexander's pick). /splash-lens-enter.wav is the
 * master trimmed to start exactly at the enter (master 1.2 s -> 0), same level (no gain change). Played at 1.0.
 */
const LENS_URL = "/splash-lens-enter.wav";
let lensBuffer: AudioBuffer | null = null;
let lensLoading: Promise<AudioBuffer | null> | null = null;

function loadLens(context: AudioContext) {
  if (lensBuffer) return Promise.resolve(lensBuffer);
  if (lensLoading) return lensLoading;
  lensLoading = fetch(LENS_URL)
    .then((res) => res.arrayBuffer())
    .then(
      (data) =>
        new Promise<AudioBuffer>((resolve, reject) => {
          const p = context.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
          p?.then(resolve, reject);
        }),
    )
    .then((decoded) => {
      lensBuffer = decoded;
      return decoded;
    })
    .catch(() => {
      lensLoading = null;
      return null;
    });
  return lensLoading;
}

/** Decode the lens enter sound ahead of time (called with the other splash warm-ups). */
export function warmLensEnter() {
  try {
    if (!loadControls().sound) return;
    const context = audioContext();
    if (context) void loadLens(context);
  } catch {
    /* ignore */
  }
}

/** Play the lens enter sound once, in sync with the enter start. A late decode skips ahead to stay in sync. */
export function playLensEnter() {
  try {
    if (!loadControls().sound) return;
    const context = audioContext();
    if (!context) return;
    wake(context);
    const asked = performance.now();
    void loadLens(context).then((buffer) => {
      try {
        if (!buffer) return;
        const late = (performance.now() - asked) / 1000;
        if (late > 1.2) return; // too late to match the picture
        const src = context.createBufferSource();
        src.buffer = buffer;
        src.connect(context.destination);
        src.start(context.currentTime, late);
      } catch {
        /* audio is optional */
      }
    });
  } catch {
    /* audio is optional */
  }
}

/** Low hit for the enter shockwave. Safe to call if the cue never started. */
export function playSplashHit() {
  try {
    if (!loadControls().sound) return;
    const context = audioContext();
    if (!context) return;
    void context.resume().catch(() => undefined);
    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    gain.connect(context.destination);
    const body = context.createOscillator();
    body.type = "sine";
    body.frequency.setValueAtTime(78, now);
    body.frequency.exponentialRampToValueAtTime(42, now + 0.32);
    body.connect(gain);
    body.start(now);
    body.stop(now + 0.44);
    const tick = context.createOscillator();
    const tickGain = context.createGain();
    tick.type = "triangle";
    tick.frequency.setValueAtTime(620, now);
    tickGain.gain.setValueAtTime(0.0001, now);
    tickGain.gain.exponentialRampToValueAtTime(0.06, now + 0.01);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    tick.connect(tickGain);
    tickGain.connect(context.destination);
    tick.start(now);
    tick.stop(now + 0.18);
  } catch {
    /* audio is optional */
  }
}

/** Kept so older callers compile. The cue has its own envelope. */
export function driveSplashHum(_fly?: number) {
  return;
}

/** Fade the hum out (about 0.8 s) and stop the loop. Called when he enters. */
export function fadeSplashHum() {
  try {
    if (phase === "faded") return;
    phase = "faded";
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    const current = Math.max(0.0001, master.gain.value || 0.0001);
    master.gain.setValueAtTime(current, now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    const src = humSource;
    humSource = null;
    try {
      src?.stop(now + 0.85);
    } catch {
      /* already stopped */
    }
  } catch {
    phase = "faded";
  }
}

export function resetSplashHum() {
  try {
    humSource?.stop();
  } catch {
    /* already stopped */
  }
  humSource = null;
  try {
    master?.disconnect();
  } catch {
    /* already gone */
  }
  master = null;
  playing = false;
  phase = "idle";
}

/** Pass 50: the shared splash AudioContext (water touch reuses it). */
export function splashAudioContext() {
  try {
    return audioContext();
  } catch {
    return null;
  }
}
