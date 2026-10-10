import { splashCuePhase, splashHumPosition } from "@/lib/splash-audio";

/**
 * Wind32: the wind envelope of the splash ambience (GH5-B, /splash-hum.wav, 6.98 s seamless loop), so wind gusts
 * ripple across the splash water exactly when the rushing air swells.
 * Table: smoothed RMS of the 300 Hz - 4 kHz band (the rushing air; the thunder and the deep hum sit below it),
 * zero-phase smoothed (~80 ms), in dB mapped 5th..97th percentile -> 0..1 with a 1.3 curve, 40 values per second,
 * circular (the loop seam is continuous). Made by scripts/splash-wind-envelope.py. Quiet gap ~3.1-3.9 s, surges peak
 * near 0.6 s and 6.4 s (strongest), 1.7 / 5.3 s (strong) and 2.6 / 4.4 s (light).
 * Clock: the hum's real playback position when it is playing (splashHumPosition); otherwise a free-running clock,
 * so the water still moves with sound off or before the first touch starts the audio.
 */
const LOOP = 6.97925;
const ENV_B64 = "pqersLe+xcvQ1Njc4OTn6u3w9Pf5/P3+/v7+/fz6+ff08e3o4tzW0MrGwsC+vr6/wMLDxMXExMPBv7y5trW2ub/HztXa3NvX0Me9sqmhmpONhX10a2JbVlJQT05OUFNZYWt2gYuSl5qbmZWPh31xZFdMQjo1MjAvLCgiHBUPCgYEAgEAAAAAAAAAAAAAAAAAAAAAAAABAgQGCg8VHCIoLC8wMjU6QkxXZHF9h4+VmZqal5KKgXZrYVlTUE5OT1BSVltia3R9hY2TmqGpsr3H0Nfb3NrVz8fAura1trm8v8HDxMXFxMPCwL++vr/Aw8bK0Nbc4ujt8fT3+fr8/f7+//79/Pr39PHu6ufk4N3Z1dDLxb63saun";
/** Wind strength: 1 = strong (wind-preview.mp4, default), 0.5 = soft (wind-preview-soft.mp4). The one switch. */
const WIND_STRENGTH = 1;
/** Seconds the downwind edge lags the upwind edge (the gust sweeps across the screen). Centred on the playback
 *  position (the table is known ahead), so the middle of the screen is exactly in time with the sound. */
const SWEEP = 0.4;

let table: Float32Array | null = null;
function env(): Float32Array {
  if (table) return table;
  const raw = typeof atob === "function" ? atob(ENV_B64) : "";
  const t = new Float32Array(raw.length || 1);
  for (let i = 0; i < raw.length; i += 1) t[i] = raw.charCodeAt(i) / 255;
  table = t;
  return t;
}

/** Envelope (0..1) at a position in the loop (seconds, any value: wrapped), linearly interpolated. */
export function windEnvelopeAt(pos: number) {
  const t = env();
  const n = t.length;
  const x = ((((pos % LOOP) + LOOP) % LOOP) / LOOP) * n;
  const i = Math.floor(x) % n;
  const f = x - Math.floor(x);
  return t[i] + (t[(i + 1) % n] - t[i]) * f;
}

export type WindVec = [number, number, number, number];

/** One per splash mount. step(nowMs) -> the envelope at +0.2 / +0.07 / -0.07 / -0.2 s around the playback position
 *  (upwind edge -> downwind edge), scaled by the strength. */
export function createSplashWind() {
  const out: WindVec = [0, 0, 0, 0];
  let last = -1;
  let gain = 1;
  let source: "audio" | "clock" | "" = "";
  let switchedAt = -9;
  let clockBase = 0; // keeps the free clock continuous with the last audio position
  let lastPos = 0;
  return {
    step(nowMs: number): WindVec {
      const now = nowMs / 1000;
      const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, now - last));
      last = now;
      const heard = splashHumPosition();
      const src = heard === null ? "clock" : "audio";
      if (src !== source) {
        if (source) switchedAt = now;
        if (src === "clock") clockBase = lastPos - now;
        source = src;
      }
      const pos = heard === null ? now + clockBase : heard;
      lastPos = pos;
      const ov = typeof window !== "undefined" ? (window as Window & { __MODE_WIND__?: number }).__MODE_WIND__ : undefined;
      const strength = typeof ov === "number" && Number.isFinite(ov) ? Math.max(0, Math.min(2, ov)) : WIND_STRENGTH;
      if (typeof ov === "number") (window as Window & { __MODE_WIND_POS__?: number }).__MODE_WIND_POS__ = pos; // preview harness only
      // the enter fades the hum: the wind dies with it
      const want = splashCuePhase() === "faded" ? 0 : 1;
      gain += (want - gain) * (dt > 0 ? 1 - Math.exp(-dt / 0.35) : 1);
      // a clock switch (audio starts on the first touch) eases over ~0.5 s instead of jumping
      const tau = now - switchedAt < 1 ? 0.5 : 0.04;
      const k = dt > 0 ? 1 - Math.exp(-dt / tau) : 1;
      for (let i = 0; i < 4; i += 1) {
        const target = windEnvelopeAt(pos + SWEEP / 2 - (SWEEP / 3) * i) * strength * gain;
        out[i] = dt > 0 ? out[i] + (target - out[i]) * k : target;
      }
      return out;
    },
  };
}
