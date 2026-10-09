/**
 * Pass 53: continuous water swish while a finger drags on the splash.
 *
 * Build 28: /splash-swish.wav is HQ-W2 "galaxy water", Alexander's pick for rubbing a hand through the water
 * (thick deep slosh): its body flattened and crossfaded into a 2.15 s seamless loop, 48 kHz/24-bit TPDF,
 * about -13 LUFS short-term while looping, no limiter. (Was S2 "cosmic".)
 * One looping voice runs per drag, from a random point in the loop so consecutive drags never start
 * the same way. Finger speed drives the level and a lowpass: still finger = silent, slow drag = soft and
 * dark, fast drag = fuller and a little brighter (never above ~2.6 kHz). Playback stays at rate 1.0 (a
 * non-unity playbackRate is resampled with linear interpolation). No haptic here: the haptic stays on tap.
 *
 * Release: lifting the finger no longer cuts the water off. The loop fades
 * with an 80 ms time constant (gone in ~0.3 s) while one of four 2.4 s release tails
 * (/splash-swish-tails.wav, a sprite cut from HQ-W2's own natural ring-out, so the release resonates)
 * starts at the drag's recent level, through the same lowpass and pan,
 * so the water keeps moving and rings out for 1-2 s. When the enter starts, haltWaterSwish() still stops
 * quickly with no tail.
 *
 * water34: the off-bubble water movement now matches the WT-C tap: two seamless 4.0 s loops of soft WT-C-style
 * droplets/bubbles plus a slow water swirl in the WT-C cave (scripts/water34/move.py), "soft" (sparse, 7 drops/s)
 * and "dense" (26 drops/s, more swirl), equal-power crossfaded by finger speed; release tails are WT-C-style
 * cave ring-outs. 180 Hz HPF / 3.2 kHz LPF in the files, no hiss. Offline chain sim (hum + bus + 300 Hz phone
 * HPF): normal drag -14.5 phone LUFS move-only / -14.3 mix, GR 0 dB; fast -13.4, GR 0.8 dB; slow -19.8.
 * It starts only after the finger has moved MOVE_GATE_PX (SplashScreen), so a tap never fires it.
 */
import { loadControls } from "@/lib/controls";
import { duckAmbienceTo, splashAudioContext, splashOutput } from "@/lib/splash-audio";

const SOFT_URL = "/splash-move-soft.wav";
const DENSE_URL = "/splash-move-dense.wav";
const TAILS_URL = "/splash-move-tails.wav";
const TAIL_SEG = 2.4;
const TAIL_COUNT = 4;
/** Tail level relative to the drag level at release (the tail files start at the loop's full-speed level). */
const TAIL_LEVEL = 1.0;
/** Below this recent drag level a release is silent (a finger that was resting makes no wave). */
const TAIL_MIN = 0.05;
/** Loop fade on release (time constant, s). */
const LOOP_RELEASE_TAU = 0.08;
/**
 * Gain at full drag speed. Build 27: full level (was 0.3). The file is -16 LUFS / -1.3 dBTP (gain only);
 * a slow drag is still quieter and darker because speed drives the level and the lowpass.
 */
const SWISH_MAX = 1.06; // water34 (tuned by scripts/water34/move.py)
/**
 * Swish32 ("rubbing in the water is way too low"). Offline render of the real chain (scripts/splash-swish-sim.py,
 * hum + swish -> splash bus, phone sim = 300 Hz HPF): a normal circling drag (0.2-0.5 px/ms) was -22.4 LUFS
 * short-term swish-only (-19.7 with the hum) - the fix31 -15.6 was a full-speed drag. Why:
 *  1. HQ-W2 itself has ~0% energy above 1.4 kHz and 36% below 300 Hz (inaudible on a phone), so a phone heard
 *     only its 300-700 Hz band;
 *  2. the build 30 sweep lowpass (380 + 1000*s Hz) then cut into that band (~700 Hz at a normal drag);
 *  3. speed mapping (speed - 0.02) / 0.9 left a normal drag at -5 dB and a slow one at -12 dB, 45 ms attack;
 *  4. the hum was not ducked under the drag.
 * Fix: the files now carry presence (scripts/splash-swish-presence.py: 220 Hz high-pass, the slosh's own
 * harmonics 0.9-3.2 kHz at -6 dB following its envelope, gentle peak leveling, 4.5 kHz top, -1.5 dBTP), the
 * sweep opens 1.8 -> 3.2 kHz, faster attack, lower threshold, the hum dips ~4 dB while dragging.
 * Result: normal drag -14.5 phone LUFS swish-only / -14.3 mix, summed TP -1.32 dBTP, no clipping;
 * slow drag -18.4 (was -31.1); half level reached in ~10 ms (was 30).
 */
const SPEED_THRESHOLD = 0.005; // px/ms (was 0.02)
const SPEED_SPAN = 0.4; // px/ms to full level (was 0.9)
const SPEED_CURVE = 0.4; // (was 0.6) - slow drags come up sooner
const ATTACK_TAU = 0.015; // s (was 0.045)
const SWEEP_LO = 1400; // Hz lowpass at the slowest drag (was 380)
const SWEEP_SPAN = 1400; // -> 2.8 kHz (water34) at full speed (was +1000 -> 1.38 kHz)
/** Hum level while dragging (-4 dB), so the water sits on top instead of fighting the bed. */
const DRAG_DUCK = 0.71; // water34: -3 dB
/** Quick stop when the enter starts (no tail). */
const RELEASE_S = 0.15;

let buffer: AudioBuffer | null = null;
let denseBuf: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let tails: AudioBuffer | null = null;
let tailsLoading: Promise<void> | null = null;
let lastTail = -1;
/** Recent drag level (peak hold with a 0.3 s decay), so a release right after a fast stroke still rings. */
let recentPeak = 0;
let recentAt = 0;
let voice: { src: AudioBufferSourceNode; dense: AudioBufferSourceNode; softG: GainNode; denseG: GainNode; tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null } | null = null;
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

function decode(ctx: AudioContext, url: string) {
  return fetch(url)
    .then((res) => res.arrayBuffer())
    .then(
      (data) =>
        new Promise<AudioBuffer>((resolve, reject) => {
          const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
          p?.then(resolve, reject);
        }),
    );
}

/** Fetch and decode ahead of the first drag. Safe to call repeatedly. */
export function warmWaterSwish() {
  if (!enabled()) return;
  const ctx = splashAudioContext();
  if (!ctx) return;
  if (!tails && !tailsLoading) {
    tailsLoading = decode(ctx, TAILS_URL)
      .then((decoded) => {
        tails = decoded;
      })
      .catch(() => {
        tailsLoading = null;
      });
  }
  if (buffer || loading) return;
  loading = Promise.all([decode(ctx, SOFT_URL), decode(ctx, DENSE_URL)])
    .then(([soft, dense]) => {
      buffer = soft;
      denseBuf = dense;
    })
    .catch(() => {
      loading = null;
    });
}

function startVoice(ctx: AudioContext, x: number) {
  if (!buffer || !denseBuf) return null;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const dense = ctx.createBufferSource();
  dense.buffer = denseBuf;
  dense.loop = true;
  const softG = ctx.createGain();
  const denseG = ctx.createGain();
  softG.gain.value = 1;
  denseG.gain.value = 0;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = SWEEP_LO;
  tone.Q.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(softG);
  dense.connect(denseG);
  softG.connect(tone);
  denseG.connect(tone);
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
  dense.start(ctx.currentTime, Math.random() * denseBuf.duration);
  return { src, dense, softG, denseG, tone, gain, pan };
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
    const s = Math.max(0, Math.min(1, (speed - SPEED_THRESHOLD) / SPEED_SPAN));
    const target = s <= 0 ? 0 : Math.pow(s, SPEED_CURVE);
    if (!voice) {
      if (target <= 0) return;
      if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
      voice = startVoice(ctx, x);
      if (!voice) return;
    }
    const now = ctx.currentTime;
    recentPeak = Math.max(target, recentPeak * Math.exp(-Math.max(0, now - recentAt) / 0.3));
    recentAt = now;
    if (now - lastDrive < 0.012 && Math.abs(target - level) < 0.02) return;
    lastDrive = now;
    const prev = level;
    level = target;
    // Short time constants: follows the finger, but never clicks.
    voice.gain.gain.setTargetAtTime(SWISH_MAX * target, now, target > prev ? ATTACK_TAU : 0.06);
    if (target > 0.15) duckAmbienceTo(DRAG_DUCK, 0.25);
    // Swish32: the sweep opens 1.8 -> 3.2 kHz again. Build 29 darkened it because the old file had nothing up there
    // but noise (read as hiss); the presence files now carry the slosh's own harmonics there and stop at 4.5 kHz.
    voice.tone.frequency.setTargetAtTime(SWEEP_LO + SWEEP_SPAN * s, now, 0.06);
    // water34: soft -> dense droplet texture with speed (equal power)
    voice.softG.gain.setTargetAtTime(Math.cos((s * Math.PI) / 2), now, 0.06);
    voice.denseG.gain.setTargetAtTime(Math.sin((s * Math.PI) / 2), now, 0.06);
    if (voice.pan) voice.pan.pan.setTargetAtTime(Math.max(-0.3, Math.min(0.3, (x - 0.5) * 0.6)), now, 0.08);
  } catch {
    /* audio is optional */
  }
}

/** One release tail from the sprite, starting at `from` (0..1 of full drag level), through the voice's tone and pan. */
function playTail(ctx: AudioContext, from: number, toneHz: number, panValue: number) {
  if (!tails || from < TAIL_MIN) return;
  const now = ctx.currentTime;
  let variant = Math.floor(Math.random() * TAIL_COUNT);
  if (variant === lastTail) variant = (variant + 1) % TAIL_COUNT;
  lastTail = variant;
  const src = ctx.createBufferSource();
  src.buffer = tails;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = Math.max(SWEEP_LO, Math.min(SWEEP_LO + SWEEP_SPAN, toneHz));
  tone.Q.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(TAIL_LEVEL * from, now + 0.025);
  src.connect(tone);
  tone.connect(gain);
  let tail: AudioNode = gain;
  if (typeof ctx.createStereoPanner === "function") {
    const pan = ctx.createStereoPanner();
    pan.pan.value = panValue;
    gain.connect(pan);
    tail = pan;
  }
  tail.connect(splashOutput(ctx));
  src.start(now, variant * TAIL_SEG, TAIL_SEG - 0.005);
  src.onended = () => {
    try {
      tail.disconnect();
    } catch {
      /* gone */
    }
  };
}

/** Stop the loop voice: with a ring-out tail (finger lifted) or quickly (the enter started). */
function stopVoice(withTail: boolean) {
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
    let stopAt = now + RELEASE_S + 0.03;
    if (withTail) {
      const from = recentPeak * Math.exp(-Math.max(0, now - recentAt) / 0.3);
      g.setTargetAtTime(0, now, LOOP_RELEASE_TAU);
      stopAt = now + LOOP_RELEASE_TAU * 6;
      playTail(ctx, from, v.tone.frequency.value, v.pan ? v.pan.pan.value : 0);
    } else {
      g.linearRampToValueAtTime(0, now + RELEASE_S);
    }
    recentPeak = 0;
    v.src.stop(stopAt);
    v.dense.stop(stopAt);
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

/** Finger lifted: the loop fades and the water rings out (1-2 s tail). */
export function releaseWaterSwish() {
  stopVoice(true);
}

/** The app went to the background: stop quickly with no tail (drags still work when it comes back). */
export function stopWaterSwish() {
  stopVoice(false);
}

/** The enter started: stop any swish quickly (no tail) and ignore further drags until the splash is shown again. */
export function haltWaterSwish() {
  halted = true;
  stopVoice(false);
}

/** A fresh splash mount. */
export function resetWaterSwish() {
  halted = false;
  stopVoice(false);
}
