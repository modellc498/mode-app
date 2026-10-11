/**
 * Oct 11: sound for the splash water ripples (Alexander: "the ripples need sound").
 *
 * Tap ripples: every visual ripple ring (SplashScreen spawnRipple: 480 ms life, scale ease-out 0.45 -> 18,
 * opacity (1 - t)^1.7) gets a soft, deep lapping/wavelet wash that starts RIPPLE_DELAY after the splash, follows
 * the ring's expansion (a low-pass that opens 700 Hz -> 1.6 kHz while the ring grows, then closes to 500 Hz as it
 * fades) and pans with the ring's x. /splash-ripple.wav: 4 x 0.8 s washes cut from the public-domain real water
 * recordings (scripts/hw4/SOURCES.md) with a touch of the R2 cosmic loop, same short dark room (-23 dB). At most
 * RIPPLE_VOICES at once (the oldest fades out). Sits ~10 dB under the water tap.
 *
 * Wind ripples: a faint looping lap (/splash-lap-loop.wav, 2.4 s seamless) whose level follows the Wind32 gust
 * envelope that drives the shader's wind ripples.
 */
import { loadControls } from "@/lib/controls";
import { splashAudioContext, splashOutput } from "@/lib/splash-audio";

const SPRITE = "/splash-ripple.wav";
const LAP = "/splash-lap-loop.wav";
const SEG = 0.8;
const COUNT = 4;
const RIPPLE_VOICES = 4;
/** Seconds after the splash the ripple wash starts (the ring is visible from ~80-150 ms). */
const RIPPLE_DELAY = 0.11;
/** The visual ring's life (SplashScreen: 480 ms) plus the wash's own soft tail. */
const RIPPLE_LIFE = 0.48;
export const RIPPLE_LEVEL = 1.0; // ripple-only ~-23 phone LUFS (taps ~-12), offline chain sim
export const WIND_LAP_MAX = 1.0; // ~-35 phone LUFS over a gust cycle: faint

let sprite: AudioBuffer | null = null;
let lap: AudioBuffer | null = null;
let loading = false;
let lastVariant = -1;
const voices: Array<{ src: AudioBufferSourceNode; gain: GainNode; end: number }> = [];
let windVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
let windLevel = 0;

function enabled() {
  try {
    return loadControls().sound;
  } catch {
    return false;
  }
}

function decode(ctx: AudioContext, url: string) {
  return fetch(url)
    .then((r) => r.arrayBuffer())
    .then(
      (data) =>
        new Promise<AudioBuffer>((resolve, reject) => {
          const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
          p?.then(resolve, reject);
        }),
    );
}

export function warmWaterRipple() {
  if (loading || !enabled()) return;
  const ctx = splashAudioContext();
  if (!ctx) return;
  loading = true;
  decode(ctx, SPRITE).then((b) => (sprite = b)).catch(() => (loading = false));
  decode(ctx, LAP).then((b) => (lap = b)).catch(() => undefined);
}

/** One ripple ring. x = ring centre across the screen (0..1), strength 0..1 (ring amplitude). */
export function playRippleSound(x = 0.5, strength = 1) {
  try {
    if (!enabled()) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
    if (!sprite) {
      warmWaterRipple();
      return;
    }
    const now = ctx.currentTime;
    const t0 = now + RIPPLE_DELAY;
    for (let i = voices.length - 1; i >= 0; i -= 1) if (voices[i].end <= now) voices.splice(i, 1);
    if (voices.length >= RIPPLE_VOICES) {
      const old = voices.shift();
      if (old) {
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setTargetAtTime(0, now, 0.03);
        try {
          old.src.stop(now + 0.15);
        } catch {
          /* stopped */
        }
      }
    }
    let v = Math.floor(Math.random() * COUNT);
    if (v === lastVariant) v = (v + 1) % COUNT;
    lastVariant = v;
    const src = ctx.createBufferSource();
    src.buffer = sprite;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.Q.value = 0.5;
    // follows the ring: opens while it grows (ease-out), closes as it fades
    tone.frequency.setValueAtTime(700, t0);
    tone.frequency.linearRampToValueAtTime(1600, t0 + RIPPLE_LIFE * 0.35);
    tone.frequency.exponentialRampToValueAtTime(500, t0 + RIPPLE_LIFE + 0.25);
    const gain = ctx.createGain();
    const level = RIPPLE_LEVEL * Math.max(0.2, Math.min(1, strength));
    gain.gain.setValueAtTime(level, t0);
    src.connect(tone);
    tone.connect(gain);
    let tail: AudioNode = gain;
    if (typeof ctx.createStereoPanner === "function") {
      const pan = ctx.createStereoPanner();
      const p = Math.max(-0.4, Math.min(0.4, (x - 0.5) * 0.8));
      pan.pan.setValueAtTime(p, t0);
      // the ring widens as it spreads: drift toward the centre
      pan.pan.linearRampToValueAtTime(p * 0.4, t0 + RIPPLE_LIFE);
      gain.connect(pan);
      tail = pan;
    }
    tail.connect(splashOutput(ctx));
    src.start(t0, v * SEG, SEG - 0.005);
    voices.push({ src, gain, end: t0 + SEG });
    src.onended = () => {
      try {
        tail.disconnect();
      } catch {
        /* gone */
      }
    };
  } catch {
    /* audio is optional */
  }
}

/** Wind ripples: call every frame with the gust envelope (0..~1, the mean of the Wind32 vector). */
export function driveWindLap(env: number) {
  try {
    if (!enabled()) return;
    const ctx = splashAudioContext();
    if (!ctx || !lap) {
      if (ctx && !lap) warmWaterRipple();
      return;
    }
    const target = WIND_LAP_MAX * Math.max(0, Math.min(1, env));
    if (!windVoice) {
      if (target < 0.005 || ctx.state !== "running") return;
      const src = ctx.createBufferSource();
      src.buffer = lap;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(splashOutput(ctx));
      src.start(ctx.currentTime, Math.random() * lap.duration);
      windVoice = { src, gain };
    }
    if (Math.abs(target - windLevel) < 0.003) return;
    windLevel = target;
    windVoice.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
  } catch {
    /* audio is optional */
  }
}

/** Splash left / app hidden: stop everything quickly. */
export function stopWaterRipple() {
  const ctx = splashAudioContext();
  const now = ctx ? ctx.currentTime : 0;
  for (const v of voices.splice(0)) {
    try {
      v.gain.gain.setTargetAtTime(0, now, 0.03);
      v.src.stop(now + 0.15);
    } catch {
      /* stopped */
    }
  }
  if (windVoice) {
    try {
      windVoice.gain.gain.setTargetAtTime(0, now, 0.05);
      windVoice.src.stop(now + 0.3);
    } catch {
      /* stopped */
    }
    windVoice = null;
    windLevel = 0;
  }
}
