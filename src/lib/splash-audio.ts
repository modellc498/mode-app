import { loadControls } from "@/lib/controls";
import { buildSplashBus, type SplashBus } from "@/lib/splash-bus";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let duck: GainNode | null = null;
let bus: AudioNode | null = null;
let busInfo: SplashBus | null = null;

/**
 * Build 31 loudness (PC diagnosis): the files keep their own level (gain stages 1.0 unless noted), and the
 * splash bus (src/lib/splash-bus.ts) does the rest: -6 dB input headroom, 90 Hz high-pass, makeup, lookahead
 * limiter at -1.5 dBFS. Replaces the build 29 soft knee, which distorted summed peaks (1.29 FS on the first tap).
 */
export const SPLASH_MASTER = 1.0;

/** The splash output bus (ambience, enter, water touch, poke, rub and swish all connect here). */
export function splashOutput(context: AudioContext): AudioNode {
  if (bus && bus.context === context) return bus;
  try {
    const frameWin = quietFrame?.contentWindow as (Window & { AudioWorkletNode?: typeof AudioWorkletNode; Blob?: typeof Blob; URL?: typeof URL }) | null;
    const ownCtor =
      frameWin && context instanceof ((frameWin as unknown as { AudioContext: typeof AudioContext }).AudioContext || Object)
        ? frameWin.AudioWorkletNode
        : undefined;
    const Ctor = ownCtor || (typeof AudioWorkletNode !== "undefined" ? AudioWorkletNode : undefined);
    busInfo = buildSplashBus(context, context.destination, Ctor ?? null);
    bus = busInfo.input;
  } catch {
    bus = context.destination;
  }
  return bus;
}

/** Diagnostics/proof: the live bus (limiter state). */
export function splashBusInfo() {
  return busInfo;
}

/** Swish32: hold the ambience at `gain` (a gentler dip than one-shots) for holdSec, then let it come back.
 *  Never raises a deeper duck already in progress. Call repeatedly while a drag continues. */
export function duckAmbienceTo(gain: number, holdSec = 0.25) {
  try {
    if (!ctx || !duck) return;
    const g = duck.gain;
    const now = ctx.currentTime;
    const cur = g.value;
    g.cancelScheduledValues(now);
    g.setValueAtTime(cur, now);
    g.setTargetAtTime(Math.min(cur, gain), now, 0.03);
    g.setTargetAtTime(1, now + holdSec, 0.2);
  } catch {
    /* audio never throws */
  }
}

/**
 * Build 31: the ambience dips under every one-shot (water34: 3 dB) (water tap, bubble poke, hold-to-enter), so a touch
 * never clashes with the bed, then comes back over ~0.6 s.
 */
/** water34: -3 dB (was -6 dB, which pumped), reached with a 35 ms linear ramp instead of a 12 ms time constant. */
export const DUCK_GAIN = 0.71;
const DUCK_ATTACK = 0.035;
export function duckAmbience(holdSec = 0.45) {
  try {
    if (!ctx || !duck) return;
    const g = duck.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    const cur = Math.min(1, g.value);
    g.setValueAtTime(cur, now);
    if (cur > DUCK_GAIN) g.linearRampToValueAtTime(DUCK_GAIN, now + DUCK_ATTACK);
    g.setTargetAtTime(1, now + holdSec, 0.2);
  } catch {
    /* audio never throws */
  }
}

let playing = false;
let phase: "idle" | "playing" | "faded" = "idle";

/**
 * Build 29: iOS "Now Playing" popup fix (build 28 showed a media player with "127.0.0.1" and a pause button
 * during the splash). WebKit publishes Now Playing info + play/pause remote commands for any running
 * AudioContext whose document's navigator.audioSession.type is "playback" or "play-and-record"
 * (AudioContext::isNowPlayingEligible, WebKit b848143). We still need the page-level "playback" type: it is
 * what makes WebKit put the app's AVAudioSession in the Playback category, so the splash plays at full level
 * from the loudspeaker with the Ring/Silent switch on silent (build 23) and after the camera (build 28).
 *
 * So the splash AudioContext lives in a hidden same-origin about:blank iframe whose permissions policy turns
 * the microphone off (allow="microphone 'none'"). DOMAudioSession::type() reports "auto" for a document
 * without the microphone feature, so that context is never Now Playing eligible, while the category override
 * set by the top document (process-wide) still applies to its output: same loudness, same speaker routing,
 * no media player, no lock-screen controls. No <audio>/<video> element is ever used for splash sounds.
 * If the iframe can't be made, we fall back to the page's own AudioContext (build 28 behaviour).
 */
type CtxCtor = typeof AudioContext;
let quietFrame: HTMLIFrameElement | null = null;

function quietContextCtor(): CtxCtor | null {
  try {
    if (!quietFrame || !quietFrame.isConnected || !quietFrame.contentWindow) {
      const frame = document.createElement("iframe");
      frame.setAttribute("allow", "microphone 'none'; camera 'none'; autoplay *");
      frame.setAttribute("aria-hidden", "true");
      frame.setAttribute("tabindex", "-1");
      frame.title = "";
      frame.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;visibility:hidden";
      (document.body || document.documentElement).appendChild(frame);
      quietFrame = frame;
    }
    const w = quietFrame.contentWindow as (Window & { AudioContext?: CtxCtor; webkitAudioContext?: CtxCtor }) | null;
    return w?.AudioContext || w?.webkitAudioContext || null;
  } catch {
    return null;
  }
}

/**
 * Build 30: the same quiet-frame AudioContext constructor for other Web Audio users (Genesis voice), so no
 * context in the app is ever iOS "Now Playing" eligible. null when unavailable (use the page's constructor).
 */
export function quietAudioContextCtor(): CtxCtor | null {
  if (typeof document === "undefined") return null;
  quietMediaSession();
  return quietContextCtor();
}

/** Keep any page-level Media Session empty so nothing in the page asks to be Now Playing. */
function quietMediaSession() {
  try {
    const ms = (navigator as Navigator & { mediaSession?: MediaSession }).mediaSession;
    if (!ms) return;
    ms.metadata = null;
    try {
      ms.playbackState = "none";
    } catch {
      /* read-only on some engines */
    }
    for (const action of ["play", "pause", "stop", "seekbackward", "seekforward", "seekto", "previoustrack", "nexttrack"] as MediaSessionAction[]) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        /* unsupported action */
      }
    }
  } catch {
    /* no Media Session API */
  }
}

function audioContext() {
  const PageCtx = window.AudioContext || (window as Window & { webkitAudioContext?: CtxCtor }).webkitAudioContext;
  if (!PageCtx) return null;
  if (!ctx) {
    // Build 23 silence: in the iOS app, Web Audio defaulted to WebKit's "ambient" session, which the
    // Ring/Silent switch mutes. Ask for "playback" before the context exists (iOS 16.4+ Audio Session API).
    // This stays on the TOP document (it sets the app-wide category); the context itself is made in the quiet frame.
    if (nativeShell()) {
      try {
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session && session.type !== "play-and-record") session.type = "playback";
      } catch {
        /* older WebKit */
      }
    }
    quietMediaSession();
    const Ctx = quietContextCtor() || PageCtx;
    // Fidelity: run at 48 kHz, the iPhone's hardware rate and the rate of every splash file (48 kHz/24-bit),
    // so nothing is resampled on decode or on output. Older WebKit ignores or rejects the option.
    try {
      ctx = new Ctx({ sampleRate: 48000, latencyHint: "interactive" });
    } catch {
      try {
        ctx = new Ctx();
      } catch {
        ctx = new PageCtx();
      }
    }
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
 * Build 29: the splash ambience is GH5-B (Alexander's pick, replacing the Pass 51 "G2 heartbeat" hum he heard
 * as a background hum): the Higgsfield GH5 galaxy ambience with the wind calmed and taken a little deeper.
 * /splash-hum.wav is a 6.98 s seamless loop, 48 kHz/24-bit, -17 LUFS / -2.1 dBTP (about 4 dB under the W2 drag
 * swish on a phone speaker, so it sits behind the touch sounds instead of on top of them). It plays through an
 * AudioBufferSourceNode with loop=true, so the loop is gapless. Build 31: 0.6 s fade-in from -10 dB (was 2.5 s
 * from silence, inaudible for ~2 s), ducked under one-shots; fadeSplashHum() fades it out and stops it when he enters.
 */
const HUM_URL = "/splash-hum.wav";
/** Build 31: +5 dB over the file, with its bass shelved down 9 dB below 220 Hz (that bass drove the peaks and a
 *  phone speaker cannot play it): ~-21 LUFS on a phone speaker, and it never pushes the limiter on its own. */
const HUM_LEVEL = 1.78;
const HUM_SHELF_HZ = 220;
const HUM_SHELF_DB = -9;
/** Build 31: audible at once. It starts at -10 dB under full and reaches full in 0.6 s (was 2.5 s from -80 dB). */
const HUM_START = 0.32;
const HUM_FADE_IN = 0.6;
let humBuffer: AudioBuffer | null = null;
let humLoading: Promise<AudioBuffer | null> | null = null;
let humSource: AudioBufferSourceNode | null = null;
/** Wind32: AudioContext time the hum loop started (position 0 of the file). */
let humStartAt = 0;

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
  out.gain.setValueAtTime(HUM_LEVEL * HUM_START, now);
  out.gain.linearRampToValueAtTime(HUM_LEVEL, now + HUM_FADE_IN);
  src.start(now);
  humSource = src;
  humStartAt = now;
}

/**
 * Wind32: where the GH5-B loop is right now (seconds into the 6.98 s file, as heard, after the output latency),
 * so the wind ripples on the water follow the surges. null when the hum is not playing (muted, not started yet,
 * suspended, or faded) - the caller then runs its own clock.
 */
export function splashHumPosition(): number | null {
  try {
    if (!ctx || !humSource || !humBuffer || phase !== "playing" || ctx.state !== "running") return null;
    const len = humBuffer.duration;
    if (!(len > 0)) return null;
    const lat = (ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0;
    const p = ctx.currentTime - humStartAt - lat;
    return ((p % len) + len) % len;
  } catch {
    return null;
  }
}

/** Pass 48: create the (suspended) audio graph context before the first press so the press never stalls. */
export function warmSplashAudio() {
  try {
    if (!loadControls().sound) return;
    const context = audioContext();
    if (context) {
      splashOutput(context); // Build 31: load the limiter worklet on the black first frames, before any touch
      void loadHum(context);
    }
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
    const dip = context.createGain();
    dip.gain.value = 1;
    const shelf = context.createBiquadFilter();
    shelf.type = "lowshelf";
    shelf.frequency.value = HUM_SHELF_HZ;
    shelf.gain.value = HUM_SHELF_DB;
    out.connect(shelf);
    shelf.connect(dip);
    dip.connect(splashOutput(context));
    master = out;
    duck = dip;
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
 * Build 29: the SG3 singularity enter sound (pokehold/sg/sg_audio.py, the hand-made track of the approved SG3
 * preview). /splash-enter.wav is SG3.wav from 1.0 s before the trigger (the SG3 hold start) to the end (5.1 s, 48 kHz/24-bit,
 * -12.7 LUFS / -1.5 dBTP): the pull building while the centre is held, the dive (rushing air, the low strain,
 * the deep drop as the last light goes), silence in the dark, then the warm low chord as the app arrives.
 * The hold to enter is 1.0 s (diag30: matched to SG3), so the file starts with the hold (startEnterSound) and the trigger lands at
 * ENTER_LEAD; a release before the trigger fades it out (cancelEnterSound). A swipe-up enter (no hold) plays
 * it from ENTER_LEAD so the dive still lines up with the picture.
 */
export const ENTER_LEAD = 1.0;
/** Build 31: +2 dB into the limited splash bus (phone-band ~-11 LUFS momentary, -15 over the whole 5 s). */
const ENTER_LEVEL = 1.26;
const ENTER_URL = "/splash-enter.wav";
let enterBuffer: AudioBuffer | null = null;
let enterLoading: Promise<AudioBuffer | null> | null = null;
let enterVoice: { src: AudioBufferSourceNode; level: GainNode } | null = null;
let enterToken = 0;

function loadEnter(context: AudioContext) {
  if (enterBuffer) return Promise.resolve(enterBuffer);
  if (enterLoading) return enterLoading;
  enterLoading = fetch(ENTER_URL)
    .then((res) => res.arrayBuffer())
    .then(
      (data) =>
        new Promise<AudioBuffer>((resolve, reject) => {
          const p = context.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
          p?.then(resolve, reject);
        }),
    )
    .then((decoded) => {
      enterBuffer = decoded;
      return decoded;
    })
    .catch(() => {
      enterLoading = null;
      return null;
    });
  return enterLoading;
}

/** Decode the enter sound ahead of time (called with the other splash warm-ups). */
export function warmEnterSound() {
  try {
    if (!loadControls().sound) return;
    const context = audioContext();
    if (context) void loadEnter(context);
  } catch {
    /* ignore */
  }
}

/** Kept for older callers (Pass 52 name). */
export const warmLensEnter = warmEnterSound;

/**
 * Start the enter sound. from = seconds into the file (0 at the start of a hold, ENTER_LEAD at the trigger).
 * Idempotent while a voice is playing. A late decode skips ahead to stay in sync with the picture.
 */
export function startEnterSound(from = 0) {
  try {
    if (!loadControls().sound) return;
    if (enterVoice) return;
    const context = audioContext();
    if (!context) return;
    wake(context);
    const asked = performance.now();
    const token = ++enterToken;
    void loadEnter(context).then((buffer) => {
      try {
        if (!buffer || token !== enterToken || enterVoice) return;
        const at = from + (performance.now() - asked) / 1000;
        if (at > ENTER_LEAD + 1.0) return; // too late to match the picture
        const src = context.createBufferSource();
        src.buffer = buffer;
        const level = context.createGain();
        level.gain.value = ENTER_LEVEL;
        src.connect(level);
        level.connect(splashOutput(context));
        const voice = { src, level };
        src.onended = () => {
          try {
            level.disconnect();
          } catch {
            /* gone */
          }
          if (enterVoice === voice) enterVoice = null;
        };
        src.start(context.currentTime, Math.max(0, at));
        enterVoice = voice;
        duckAmbience(1.2);
      } catch {
        /* audio is optional */
      }
    });
  } catch {
    /* audio is optional */
  }
}

/** The hold was released before the trigger: fade the build-up out quickly (no click). */
export function cancelEnterSound() {
  enterToken += 1;
  const v = enterVoice;
  enterVoice = null;
  if (!v || !ctx) return;
  try {
    const now = ctx.currentTime;
    v.level.gain.cancelScheduledValues(now);
    v.level.gain.setValueAtTime(v.level.gain.value, now);
    v.level.gain.linearRampToValueAtTime(0, now + 0.12);
    v.src.stop(now + 0.14);
  } catch {
    /* already stopped */
  }
}

/** The enter fired: make sure the sound is running (a swipe-up enter starts it here, already at the trigger). */
export function commitEnterSound() {
  startEnterSound(ENTER_LEAD);
}

/** Kept for older callers (Pass 52 name): the enter started without a hold. */
export function playLensEnter() {
  commitEnterSound();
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
    duck?.disconnect();
  } catch {
    /* already gone */
  }
  master = null;
  duck = null;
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
