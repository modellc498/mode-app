/**
 * Bubble poke sound (splash sphere, visual P1).
 *
 * Build 29: approved WD4 (enter-concepts/audio/water/WD4.wav, 48 kHz/24-bit, 3.4 s incl. cave tail) plays
 * when a finger lands on the glass. Web Audio only, through splashOutput() (the splash master bus in the quiet
 * frame context - never an HTMLMediaElement, so no Now Playing), playback rate 1.0. Retriggers overlap their tails;
 * at most MAX_VOICES ring at once (the oldest fades out quickly to make room). The hold-to-enter core touch skips
 * it - that touch starts the SG3 enter sound. Build 31: a bubble touch no longer also plays the water tap
 * (diagnosis: every poke stacked the old W3 drop on WD4), and the ambience ducks ~6 dB under each poke.
 *
 * Rub (approved RB1, enter-concepts/audio/rub/README.md): while a finger is on the bubble two 5 s seamless loops
 * (RB1-soft: sparse slow drag, RB1-loop: dense fast rub) run from touch-down at gain 0 - never restarted per move.
 * Finger speed v (CSS px/s, ~80 ms one-pole) -> s = clamp((v-20)/880); master = s^0.7; soft = master*cos(s*pi/2),
 * loop = master*sin(s*pi/2); one lowpass on the sum at 900 + 2600*s Hz (Q 0.7); setTargetAtTime tau 0.04 s up /
 * 0.25 s down; no playbackRate changes. Release: tau 0.35 s to silence, sources stopped after 1.5 s. The rub ducks
 * ~4 dB for 400 ms whenever WD4 fires. Separate from the W2 water swish (off-bubble drags only).
 *
 * - pokeTouch(u, core): the finger lands on the sphere (u = 0..1 horizontal position, for a subtle pan).
 * - pokeMove(x, y): every pointer move while the finger is on the bubble (CSS px).
 * - pokeDrag(...): every frame while pressed - turns the moves since the last frame into the rub level.
 * - pokeRelease(): the finger lifts - the rub breathes out.
 * - haltPokeSound(): fade everything (enter starts, splash unmounts).
 */
import { loadControls } from "@/lib/controls";
import { duckAmbience, splashAudioContext, splashOutput } from "@/lib/splash-audio";

const URL_WD4 = "/splash-poke.wav";
/** Build 31: +1 dB into the limited splash bus (phone-band momentary ~-12.3 LUFS). */
const LEVEL = 1.12;
const MAX_VOICES = 3;
const PAN = 0.25;

let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
const RUB_URLS = ["/splash-rub-soft.wav", "/splash-rub-loop.wav"] as const;
let rubBuffers: [AudioBuffer, AudioBuffer] | null = null;
let rubLoading: Promise<void> | null = null;
type Rub = { srcs: AudioBufferSourceNode[]; soft: GainNode; dense: GainNode; duck: GainNode; filter: BiquadFilterNode; out: AudioNode };
let rub: Rub | null = null;
let rubStopTimer: ReturnType<typeof setTimeout> | null = null;
const rubMove = { x: 0, y: 0, has: false, dist: 0, t: 0, v: 0 };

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

function warmRub(ctx: AudioContext) {
  if (rubBuffers || rubLoading) return;
  rubLoading = Promise.all([decode(ctx, RUB_URLS[0]), decode(ctx, RUB_URLS[1])])
    .then(([soft, dense]) => {
      rubBuffers = [soft, dense];
    })
    .catch(() => {
      rubLoading = null;
    });
}

function rubStop(r: Rub, at: number) {
  for (const src of r.srcs) {
    try {
      src.stop(at);
    } catch {
      /* already stopped */
    }
  }
}

function startRub(ctx: AudioContext, u: number) {
  if (!rubBuffers) {
    warmRub(ctx);
    return;
  }
  if (rubStopTimer) {
    clearTimeout(rubStopTimer);
    rubStopTimer = null;
  }
  if (rub) {
    // still breathing out from the last touch: hand it a fresh start (old sources end quietly)
    const old = rub;
    rub = null;
    old.soft.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    old.dense.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    rubStop(old, ctx.currentTime + 0.3);
  }
  const soft = ctx.createGain();
  const dense = ctx.createGain();
  soft.gain.value = 0;
  dense.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  filter.Q.value = 0.7;
  const duck = ctx.createGain();
  duck.gain.value = 1;
  soft.connect(filter);
  dense.connect(filter);
  filter.connect(duck);
  let out: AudioNode = duck;
  if (typeof ctx.createStereoPanner === "function") {
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, (u - 0.5) * 2)) * PAN;
    duck.connect(pan);
    out = pan;
  }
  out.connect(splashOutput(ctx));
  const srcs = [soft, dense].map((g, i) => {
    const src = ctx.createBufferSource();
    src.buffer = rubBuffers![i];
    src.loop = true;
    src.connect(g);
    return src;
  });
  // both loops start together at a random point of the 5 s cycle so repeat touches never sound identical
  const offset = Math.random() * rubBuffers[0].duration;
  const t = ctx.currentTime + 0.005;
  for (const src of srcs) src.start(t, offset);
  rub = { srcs, soft, dense, duck, filter, out };
  rubMove.has = false;
  rubMove.dist = 0;
  rubMove.v = 0;
  rubMove.t = performance.now();
}

function releaseRub() {
  const ctx = splashAudioContext();
  const r = rub;
  rub = null;
  rubMove.has = false;
  if (!ctx || !r) return;
  const t = ctx.currentTime;
  r.soft.gain.cancelScheduledValues(t);
  r.dense.gain.cancelScheduledValues(t);
  r.soft.gain.setTargetAtTime(0, t, 0.35);
  r.dense.gain.setTargetAtTime(0, t, 0.35);
  rubStop(r, t + 1.5);
  const node = r.out;
  rubStopTimer = setTimeout(() => {
    rubStopTimer = null;
    try {
      node.disconnect();
    } catch {
      /* ignore */
    }
  }, 1700);
}

function duckRub(ctx: AudioContext) {
  if (!rub) return;
  const g = rub.duck.gain;
  const t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0.63, t + 0.02); // -4 dB
  g.setValueAtTime(0.63, t + 0.4);
  g.linearRampToValueAtTime(1, t + 0.55);
}
type Voice = { src: AudioBufferSourceNode; gain: GainNode; ended: boolean };
const voices: Voice[] = [];

export function warmPokeSound() {
  if (buffer || loading) return;
  try {
    if (!loadControls().sound) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
    warmRub(ctx);
    loading = fetch(URL_WD4)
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
  } catch {
    loading = null;
  }
}

function fadeVoice(v: Voice, ctx: BaseAudioContext, seconds: number) {
  if (v.ended) return;
  v.ended = true;
  try {
    const t = ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + seconds);
    v.src.stop(t + seconds + 0.02);
  } catch {
    /* already stopped */
  }
}

export function pokeTouch(u: number, core = false) {
  try {
    if (!loadControls().sound) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    startRub(ctx, u);
    if (core) return;
    duckRub(ctx);
    if (!buffer) {
      warmPokeSound();
      return;
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    for (let i = voices.length - 1; i >= 0; i -= 1) if (voices[i].ended) voices.splice(i, 1);
    while (voices.length >= MAX_VOICES) {
      const old = voices.shift();
      if (old) fadeVoice(old, ctx, 0.08);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = LEVEL;
    src.connect(gain);
    let out: AudioNode = gain;
    if (typeof ctx.createStereoPanner === "function") {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, (u - 0.5) * 2)) * PAN;
      gain.connect(pan);
      out = pan;
    }
    out.connect(splashOutput(ctx));
    const voice: Voice = { src, gain, ended: false };
    src.onended = () => {
      voice.ended = true;
      const i = voices.indexOf(voice);
      if (i >= 0) voices.splice(i, 1);
      try {
        out.disconnect();
      } catch {
        /* ignore */
      }
    };
    voices.push(voice);
    src.start();
    duckAmbience(0.5);
  } catch {
    /* sound never throws */
  }
}

export function pokeMove(x: number, y: number) {
  if (!rub) return;
  if (rubMove.has) rubMove.dist += Math.hypot(x - rubMove.x, y - rubMove.y);
  rubMove.x = x;
  rubMove.y = y;
  rubMove.has = true;
}

export function pokeDrag(depth: number, speed: number, u: number) {
  void depth;
  void speed;
  void u;
  try {
    const r = rub;
    if (!r) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
    const now = performance.now();
    const dt = Math.max(1, now - rubMove.t) / 1000;
    rubMove.t = now;
    const inst = rubMove.dist / dt;
    rubMove.dist = 0;
    rubMove.v += (inst - rubMove.v) * (1 - Math.exp(-dt / 0.08));
    const s = Math.max(0, Math.min(1, (rubMove.v - 20) / 880));
    const master = Math.pow(s, 0.7);
    const softTarget = master * Math.cos((s * Math.PI) / 2);
    const denseTarget = master * Math.sin((s * Math.PI) / 2);
    const t = ctx.currentTime;
    r.soft.gain.setTargetAtTime(softTarget, t, softTarget > r.soft.gain.value ? 0.04 : 0.25);
    r.dense.gain.setTargetAtTime(denseTarget, t, denseTarget > r.dense.gain.value ? 0.04 : 0.25);
    r.filter.frequency.setTargetAtTime(900 + 2600 * s, t, 0.06);
  } catch {
    /* sound never throws */
  }
}

export function pokeRelease(depth: number) {
  void depth;
  try {
    releaseRub();
  } catch {
    /* ignore */
  }
}

export function haltPokeSound() {
  try {
    releaseRub();
    const ctx = splashAudioContext();
    if (!ctx) return;
    while (voices.length) {
      const v = voices.shift();
      if (v) fadeVoice(v, ctx, 0.25);
    }
  } catch {
    /* ignore */
  }
}
