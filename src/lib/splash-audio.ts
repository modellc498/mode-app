import { loadControls } from "@/lib/controls";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let playing = false;
let phase: "idle" | "playing" | "faded" = "idle";

function audioContext() {
  const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) ctx = new Ctx();
  return ctx;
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

function envGain(context: AudioContext, when: number, attack: number, hold: number, release: number, peak: number) {
  const gain = context.createGain();
  const now = Math.max(when, context.currentTime);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), now + attack);
  gain.gain.setValueAtTime(Math.max(0.0001, peak), now + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + attack + hold + release);
  return { gain, done: now + attack + hold + release };
}

/**
 * Short intro cue, synthesized. Nothing loops and nothing throws.
 * visualSeconds lets a late gesture skip tones that already passed.
 */
/** Pass 48: create the (suspended) audio graph context before the first press so the press never stalls. */
export function warmSplashAudio() { try { if (loadControls().sound) audioContext(); } catch { /* ignore */ } }

export function startSplashHum(fromGesture = false, visualSeconds = 0) {
  try {
    if (!loadControls().sound) return;
    if (!fromGesture && !nativeShell()) return;
    const context = audioContext();
    if (!context) return;
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    if (playing) {
      void context.resume().catch(() => undefined);
      return;
    }
    playing = true;
    phase = "playing";
    master = context.createGain();
    master.gain.setValueAtTime(0.0001, context.currentTime);
    master.connect(context.destination);
    const origin = context.currentTime - Math.max(0, visualSeconds);
    const at = (seconds: number) => Math.max(context.currentTime + 0.01, origin + seconds);

    const bed = envGain(context, at(0.02), 0.35, 1.7, 0.9, 0.16);
    bed.gain.connect(master);
    master.gain.setValueAtTime(0.9, context.currentTime);
    const tones: Array<{ f: number; type: OscillatorType; g: number }> = [
      { f: 98, type: "sine", g: 0.4 },
      { f: 196, type: "sine", g: 0.16 },
    ];
    for (const tone of tones) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = tone.type;
      osc.frequency.setValueAtTime(tone.f, at(0));
      gain.gain.setValueAtTime(tone.g, at(0));
      osc.connect(gain);
      gain.connect(bed.gain);
      osc.start(at(0));
      osc.stop(bed.done + 0.05);
    }

    if (visualSeconds < 0.5) {
      const length = Math.floor(context.sampleRate * 0.42);
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(2800, at(0.05));
      filter.frequency.exponentialRampToValueAtTime(900, at(0.42));
      filter.Q.value = 0.6;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.09, at(0.05));
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      noise.start(at(0.04));
      noise.stop(at(0.5));
    }

    for (const when of [1.1, 1.36, 1.62]) {
      if (visualSeconds > when + 0.05) continue;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1760, at(when));
      gain.gain.setValueAtTime(0.0001, at(when));
      gain.gain.exponentialRampToValueAtTime(0.07, at(when) + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at(when) + 0.09);
      osc.connect(gain);
      gain.connect(master);
      osc.start(at(when));
      osc.stop(at(when) + 0.1);
    }

    void context.resume().catch(() => undefined);
  } catch {
    playing = false;
    phase = "idle";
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

/** Fade whatever is still sounding. About half a second. */
export function fadeSplashHum() {
  try {
    if (!ctx || !master || phase === "faded") return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    const current = Math.max(0.0001, master.gain.value || 0.0001);
    master.gain.setValueAtTime(current, now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    phase = "faded";
  } catch {
    phase = "faded";
  }
}

export function resetSplashHum() {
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
