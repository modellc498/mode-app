/**
 * Pass 53: continuous water swish while a finger drags on the splash.
 *
 * /splash-swish.wav is a 9 s original water texture (slosh layers + soft bubbles, numpy synthesis,
 * seamless by construction). One looping voice runs per drag, from a random point in the loop so
 * consecutive drags never start the same way. Finger speed drives the level and a lowpass:
 * still finger = silent, slow drag = soft and dark, fast drag = fuller and a little brighter
 * (never above ~2.6 kHz). Release fades out in 150 ms. No haptic here: the haptic stays on tap.
 * Sits well under the tap drop. Stopped for good when the enter starts.
 */
import { loadControls } from "@/lib/controls";
import { splashAudioContext, splashOutput } from "@/lib/splash-audio";

const SWISH_URL = "/splash-swish.wav";
/**
 * Gain at full drag speed. Build 27: full level (was 0.3). The file is -16 LUFS / -1.3 dBTP (gain only);
 * a slow drag is still quieter and darker because speed drives the level and the lowpass.
 */
const SWISH_MAX = 1.0;
const RELEASE_S = 0.15;

let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let voice: { src: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null } | null = null;
let level = 0;
let lastDrive = 0;
let halted = false;

function enabled() {
  try {
    return loadControls().sound;
  } catch {
    return false;
  }
}

/** Fetch and decode ahead of the first drag. Safe to call repeatedly. */
export function warmWaterSwish() {
  if (buffer || loading || !enabled()) return;
  const ctx = splashAudioContext();
  if (!ctx) return;
  loading = fetch(SWISH_URL)
    .then((res) => res.arrayBuffer())
    .then(
      (data) =>
        new Promise<AudioBuffer>((resolve, reject) => {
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
}

function startVoice(ctx: AudioContext, x: number) {
  if (!buffer) return null;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 500;
  tone.Q.value = 0.5;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(tone);
  tone.connect(gain);
  let pan: StereoPannerNode | null = null;
  if (typeof ctx.createStereoPanner === "function") {
    pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.3, Math.min(0.3, (x - 0.5) * 0.6));
    gain.connect(pan);
    pan.connect(splashOutput(ctx));
  } else {
    gain.connect(splashOutput(ctx));
  }
  src.start(ctx.currentTime, Math.random() * buffer.duration);
  return { src, tone, gain, pan };
}

/**
 * Drive the swish. Call every frame while the finger is down with its current speed in px/ms
 * (0 when still) and position across the screen (0..1).
 */
export function driveWaterSwish(speed: number, x = 0.5) {
  if (halted || !enabled()) return;
  try {
    const ctx = splashAudioContext();
    if (!ctx) return;
    if (!buffer) {
      warmWaterSwish();
      return;
    }
    // speed -> 0..1 (a slow drag is ~0.1-0.2 px/ms, a quick sweep ~1 px/ms and up)
    const s = Math.max(0, Math.min(1, (speed - 0.02) / 0.9));
    const target = s <= 0 ? 0 : Math.pow(s, 0.6);
    if (!voice) {
      if (target <= 0) return;
      if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
      voice = startVoice(ctx, x);
      if (!voice) return;
    }
    const now = ctx.currentTime;
    if (now - lastDrive < 0.012 && Math.abs(target - level) < 0.02) return;
    lastDrive = now;
    level = target;
    // Short time constants: follows the finger, but never clicks.
    voice.gain.gain.setTargetAtTime(SWISH_MAX * target, now, target > 0 ? 0.045 : 0.06);
    voice.tone.frequency.setTargetAtTime(420 + 2000 * s, now, 0.06);
    voice.src.playbackRate.setTargetAtTime(0.94 + 0.12 * s, now, 0.12);
    if (voice.pan) voice.pan.pan.setTargetAtTime(Math.max(-0.3, Math.min(0.3, (x - 0.5) * 0.6)), now, 0.08);
  } catch {
    /* audio is optional */
  }
}

/** Finger lifted (or the splash is leaving): fade out over 150 ms and drop the voice. */
export function releaseWaterSwish() {
  const v = voice;
  voice = null;
  level = 0;
  if (!v) return;
  try {
    const ctx = splashAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const g = v.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + RELEASE_S);
    v.src.stop(now + RELEASE_S + 0.03);
    v.src.onended = () => {
      try {
        (v.pan ?? v.gain).disconnect();
      } catch {
        /* gone */
      }
    };
  } catch {
    /* already stopped */
  }
}

/** The enter started: fade any swish and ignore further drags until the splash is shown again. */
export function haltWaterSwish() {
  halted = true;
  releaseWaterSwish();
}

/** A fresh splash mount. */
export function resetWaterSwish() {
  halted = false;
  releaseWaterSwish();
}
