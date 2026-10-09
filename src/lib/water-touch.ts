/**
 * Pass 50: water touch for the splash's cosmic water.
 *
 * Sound: /splash-water.wav is a sprite of 4 synthesized drops (soft plop + slosh tail, 0.75 s each).
 * Each touch picks a different drop, detunes it slightly (±80 cents), pans it toward the touch and
 * varies the brightness, so repeated taps never sound identical.
 * Rapid taps: at most one drop per 45 ms, four voices at once (the oldest is faded out), and the
 * level steps down while taps are dense, so a flurry stays soft instead of stacking.
 *
 * Haptic: a light iOS impact per touch (UIImpactFeedbackGenerator .light) through the Expo shell's
 * bridge, at most one per 90 ms. Sent as kind "impact", which older app binaries ignore.
 */
import { loadControls } from "@/lib/controls";
import { splashAudioContext, splashOutput } from "@/lib/splash-audio";

const SPRITE = "/splash-water.wav";
const SEGMENT = 0.75;
const COUNT = 4;
const MIN_GAP = 0.045;
const MAX_VOICES = 4;
const HAPTIC_GAP_MS = 90;
/** Build 27: full level (was 0.62). Dense taps still step down, so a flurry does not stack. */
const TAP_LEVEL = 1.0;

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

    const rate = Math.pow(2, (Math.random() * 160 - 80) / 1200);
    const level = TAP_LEVEL * Math.max(0.2, Math.min(1, strength)) / (1 + 0.45 * density) * (0.85 + Math.random() * 0.15);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 5200 + Math.random() * 4800;
    tone.Q.value = 0.3;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, now);
    let tail: AudioNode = gain;
    if (typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.35, Math.min(0.35, (x - 0.5) * 0.7));
      gain.connect(panner);
      tail = panner;
    }
    src.connect(tone);
    tone.connect(gain);
    tail.connect(splashOutput(ctx));
    const dur = SEGMENT / rate;
    src.start(now, variant * SEGMENT, SEGMENT - 0.005);
    voices.push({ src, gain, end: now + dur });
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
