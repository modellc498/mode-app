import { loadControls } from "@/lib/controls";
import { splashAudioContext } from "@/lib/splash-audio";

type NativeBridge = {
  postMessage: (message: string) => void;
};

function bridge(): NativeBridge | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & { ReactNativeWebView?: NativeBridge };
  return host.ReactNativeWebView ?? null;
}

// Build 29: share the splash AudioContext (made in a quiet iframe, see splash-audio.ts) so the page-turn whoosh
// never registers the app as iOS "Now Playing" (a page-level context does, once audioSession.type is "playback").
function context() {
  if (typeof window === "undefined") return null;
  const audio = splashAudioContext();
  if (!audio) return null;
  if (audio.state === "suspended") void audio.resume();
  return audio;
}

/** Build the audio graph before a turn so the first whoosh does not hitch the peel. */
export function warmShiftWhoosh() {
  if (!loadControls().sound) return;
  const ctx = context();
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, 1, 22050);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  try {
    src.start();
  } catch {
    /* already started */
  }
}

/** Soft low-to-mid whoosh. Silent when the Labs sound control is off. */
export function playShiftWhoosh() {
  if (!loadControls().sound) return;
  const ctx = context();
  if (!ctx) return;
  const now = ctx.currentTime;
  const duration = 0.22;
  const osc = ctx.createOscillator();
  const body = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  filter.type = "lowpass";
  filter.Q.value = 0.45;
  filter.frequency.setValueAtTime(240, now);
  filter.frequency.exponentialRampToValueAtTime(720, now + 0.08);
  filter.frequency.exponentialRampToValueAtTime(260, now + duration);
  osc.type = "sine";
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(460, now + 0.1);
  osc.frequency.exponentialRampToValueAtTime(190, now + duration);
  body.type = "sine";
  body.frequency.setValueAtTime(90, now);
  body.frequency.exponentialRampToValueAtTime(180, now + 0.12);
  const bodyGain = ctx.createGain();
  bodyGain.gain.value = 0.45;
  osc.connect(filter);
  body.connect(bodyGain);
  bodyGain.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.05, now + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.start(now);
  body.start(now);
  osc.stop(now + duration + 0.02);
  body.stop(now + duration + 0.02);
}

/**
 * Web vibration plus a message the Expo shell can turn into native Haptics.
 * A device binary that predates this message needs a rebuild to feel the native tap.
 */
export function shiftHaptic() {
  if (!loadControls().haptics) return;
  try {
    navigator.vibrate?.(10);
  } catch {
    /* some browsers throw if vibration is blocked */
  }
  bridge()?.postMessage(JSON.stringify({ source: "mode", kind: "haptic", style: "medium" }));
}

export function seatShift() {
  shiftHaptic();
}

/** Pulse when the gold MODE locks, and again when the splash is entered. */
export function splashHaptic(moment: "lock" | "enter") {
  if (!loadControls().haptics) return;
  try {
    if (moment === "lock") navigator.vibrate?.([0, 14, 42, 22]);
    else navigator.vibrate?.(16);
  } catch {
    /* vibration can throw when the browser blocks it */
  }
  bridge()?.postMessage(
    JSON.stringify({
      source: "mode",
      kind: "haptic",
      style: moment === "lock" ? "heavy" : "medium",
    }),
  );
}
