/**
 * Bubble poke sound (splash sphere, visual P1).
 *
 * Build 29: approved WD4 (enter-concepts/audio/water/WD4.wav, 48 kHz/24-bit, 3.4 s incl. cave tail) plays
 * when a finger lands on the glass. Web Audio only, through splashOutput() (the splash master bus in the quiet
 * frame context - never an HTMLMediaElement, so no Now Playing), playback rate 1.0. Retriggers overlap their tails;
 * at most MAX_VOICES ring at once (the oldest fades out quickly to make room). The hold-to-enter core touch skips
 * it - that touch already plays the water touch and starts the SG3 enter sound.
 *
 * - pokeTouch(u, core): the finger lands on the sphere (u = 0..1 horizontal position, for a subtle pan).
 * - pokeDrag / pokeRelease: no sound (the tail carries the gesture).
 * - haltPokeSound(): fade everything (enter starts, splash unmounts).
 */
import { loadControls } from "@/lib/controls";
import { splashAudioContext, splashOutput } from "@/lib/splash-audio";

const URL_WD4 = "/splash-poke.wav";
const LEVEL = 1.0;
const MAX_VOICES = 3;
const PAN = 0.25;

let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
type Voice = { src: AudioBufferSourceNode; gain: GainNode; ended: boolean };
const voices: Voice[] = [];

export function warmPokeSound() {
  if (buffer || loading) return;
  try {
    if (!loadControls().sound) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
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
  if (core) return;
  try {
    if (!loadControls().sound) return;
    const ctx = splashAudioContext();
    if (!ctx) return;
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
  } catch {
    /* sound never throws */
  }
}

export function pokeDrag(depth: number, speed: number, u: number) {
  void depth;
  void speed;
  void u;
}

export function pokeRelease(depth: number) {
  void depth;
}

export function haltPokeSound() {
  try {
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
