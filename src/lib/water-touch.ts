/**
 * Pass 50: water touch for the splash's cosmic water.
 *
 * Sound (build 31): /splash-water-wt5.wav is a sprite of 4 synthesized drops, 1.6 s each: "WT5", the WD4 poke
 * family retuned for a phone speaker (enter-concepts/audio/water/wt5/wt5.py). A round deep "bloop" at 255-325 Hz
 * gliding up ~1.38x, soft 2nd/3rd partials and a dark contact up to ~3 kHz, a short cave tail; -1.5 dBTP, gain
 * only, 48 kHz/24-bit TPDF. Replaces W3 "abyss" (95% of its energy under 300 Hz, peak at 47-60 Hz: on a phone it
 * was only a thump plus knee distortion). The four drops are already detuned against each other in the render, so playback
 * stays at rate 1.0: a non-unity playbackRate makes the browser resample with linear interpolation.
 * Each touch picks a different drop (never the same twice in a row) and pans it toward the touch.
 * Rapid taps: at most one drop per 45 ms, four voices at once (the oldest is faded out), and the
 * level steps down while taps are dense, so a flurry stays soft instead of stacking.
 *
 * Haptic: a light iOS impact per touch (UIImpactFeedbackGenerator .light) through the Expo shell's
 * bridge, at most one per 90 ms. Sent as kind "impact", which older app binaries ignore.
 */
import { loadControls } from "@/lib/controls";
import { duckAmbience, splashAudioContext, splashOutput } from "@/lib/splash-audio";

/** Oct 11 R2: real splash + modelled plop/bubble ring-down + real bubbles, half HW4 cosmic (scripts/hw4/real.py,
 *  sources in scripts/hw4/SOURCES.md); phone-sim -11.2..-12.6 LUFS per tap, limiter GR <= 1.2 dB. Before R2 - HW4 (Alexander's pick): 4 hits cut from a Higgsfield Kling 3.0 "churning nebula water" render, cleaned
 *  (60 Hz HPF, de-noise, +3 dB @320 / +2 dB @700, 4.5 kHz top), short dark room (1.0 s, -23 dB wet, 20 ms pre-delay,
 *  3 kHz cut). Phone-sim -11.8..-12.8 LUFS per tap through the bus, limiter GR <= 0.75 dB (WT5 hit ~4 dB). */
const SPRITE = "/splash-water-hw4.wav";
const SEGMENT = 1.6;
const COUNT = 4;
const MIN_GAP = 0.045;
const MAX_VOICES = 4;
const HAPTIC_GAP_MS = 90;
/** Build 31: +3 dB over the file into the limited splash bus (phone-band momentary ~-13.6 LUFS). Dense taps still
 *  step down, so a flurry does not stack. */
const TAP_LEVEL = 1.4;

let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let lastAt = -1;
let lastVariant = -1;
let lastHaptic = 0;
const recent: number[] = [];
const voices: Array<{ src: AudioBufferSourceNode; gain: GainNode; end: number }> = [];

/** Fetch and decode the sprite ahead of the first touch. Safe to call repeatedly. */
export function warmWaterTouch() {
  if (buffer || loading) return;
  try {
    if (!loadControls().sound) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
    loading = fetch(SPRITE)
      .then((res) => res.arrayBuffer())
      .then(
        (data) =>
          new Promise<AudioBuffer>((resolve, reject) => {
            // Callback form for older WebKit; the promise form elsewhere.
            const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
            p?.then(resolve, reject);
          }),
      )
      .then((decoded) => {
        buffer = decoded;
      })
      .catch(() => {
        loading = null;
      });
  } catch {
    loading = null;
  }
}

/**
 * One water touch. `x` is the touch position across the screen (0..1) for a subtle pan,
 * `strength` scales the level (0..1).
 */
export function playWaterTouch(x = 0.5, strength = 1) {
  waterHaptic();
  try {
    if (!loadControls().sound) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    if (!buffer) {
      warmWaterTouch();
      return;
    }
    const now = ctx.currentTime;
    if (lastAt >= 0 && now - lastAt < MIN_GAP) return;
    lastAt = now;
    while (recent.length && now - recent[0] > 0.5) recent.shift();
    recent.push(now);
    const density = recent.length - 1; // taps in the last half second before this one

    let variant = Math.floor(Math.random() * COUNT);
    if (variant === lastVariant) variant = (variant + 1 + Math.floor(Math.random() * (COUNT - 1))) % COUNT;
    lastVariant = variant;

    // Voice cap: fade the oldest out quickly instead of cutting it.
    for (let i = voices.length - 1; i >= 0; i -= 1) if (voices[i].end <= now) voices.splice(i, 1);
    if (voices.length >= MAX_VOICES) {
      const old = voices.shift();
      if (old) {
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setTargetAtTime(0, now, 0.02);
        try {
          old.src.stop(now + 0.1);
        } catch {
          /* already stopped */
        }
      }
    }

    const level = TAP_LEVEL * Math.max(0.2, Math.min(1, strength)) / (1 + 0.45 * density) * (0.85 + Math.random() * 0.15);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, now);
    let tail: AudioNode = gain;
    if (typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.35, Math.min(0.35, (x - 0.5) * 0.7));
      gain.connect(panner);
      tail = panner;
    }
    src.connect(gain);
    tail.connect(splashOutput(ctx));
    const dur = SEGMENT;
    src.start(now, variant * SEGMENT, SEGMENT - 0.005);
    voices.push({ src, gain, end: now + dur });
    duckAmbience(0.45);
    src.onended = () => {
      try {
        tail.disconnect();
      } catch {
        /* ignore */
      }
    };
  } catch {
    /* audio is optional */
  }
}

/** Soft impact per touch (throttled). Older app binaries ignore kind "impact". */
export function waterHaptic() {
  try {
    if (!loadControls().haptics) return;
    const t = performance.now();
    if (t - lastHaptic < HAPTIC_GAP_MS) return;
    lastHaptic = t;
    try {
      navigator.vibrate?.(6);
    } catch {
      /* blocked */
    }
    const rn = (window as Window & { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
    rn?.postMessage(JSON.stringify({ source: "mode", kind: "impact", style: "light", intensity: 0.55 }));
  } catch {
    /* the bridge can be missing */
  }
}
