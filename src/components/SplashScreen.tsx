"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { splashHaptic } from "@/lib/haptics";
import { createSplashWind } from "@/lib/splash-wind";
import { driveWindLap, playRippleSound, stopWaterRipple, warmWaterRipple } from "@/lib/water-ripple";
import { cancelEnterSound, commitEnterSound, fadeSplashHum, resetSplashHum, splashCuePhase, startEnterSound, startSplashHum, warmEnterSound, warmSplashAudio } from "@/lib/splash-audio";
import { mountGlass, type GlassField, type SingularityInput } from "@/components/splash-glass";
import { signalNativeReadyAfterPaint } from "@/lib/native-ready";
import { playWaterTouch, warmWaterTouch, waterHaptic } from "@/lib/water-touch";
import { haltPokeSound, pokeDrag, pokeMove, pokeRelease, pokeTouch, warmPokeSound } from "@/lib/bubble-poke-sound";
import { driveWaterSwish, haltWaterSwish, releaseWaterSwish, resetWaterSwish, stopWaterSwish, warmWaterSwish } from "@/lib/water-swish";

declare global {
  interface Window {
    __MODE_SPLASH_DONE?: boolean;
    __SPLASH_PROOF?: boolean;
    __splash?: SplashHandle;
  }
}

type SplashHandle = {
  pause: () => void;
  resume: () => void;
  seek: (ms: number) => void;
  step: (dt: number) => void;
  pointer: (type: "down" | "move" | "up", x: number, y: number) => void;
  read: () => SplashRead;
  benchmark: () => number;
};

type SplashRead = {
  phase: string;
  sim: number;
  portal: number;
  charge: number;
  heats: number[];
  rings: number[];
  press: number;
  poke: number[];
  webgl: boolean;
  frameMs: number;
  fps: number;
};

const INTRO_END = 2900;
const LOCKS = [1100, 1360, 1620];
const FAST = [128, -104, 76];
const SLOW = [0, 0, 0]; // Pass 44: very slow drift // Pass 32: equal drift keeps the three arcs 120deg apart
const TILT = [0, 0, 0]; // Pass 43: flat HUD arcs around the sphere (reference)
const AXIS0 = [0, 0, 0];
const PREC = [0, 0, 0];
const SPINV = [6, -8, -6.75]; // Pass 49: 2.5x faster // Pass 47: continuous slow rotation - outer ring clockwise, inner arcs counter-clockwise
const SUCK_MS = 1050; // Pass 49: suck-in length; the iris opens at 86% -> ~1.7 s total to the login
const LETTERS = ["M", "O", "D", "E"] as const;
// Build 29: approved hold-to-enter SG3 "singularity" (enter-concepts/videos/SG3-hold.mp4, pokehold/sg/sg.py) replaces
// the Pass 52 E2 lens. Seconds after the trigger: the hole swallows the screen by SG_BLK, black until SG_L0, the app
// comes through by SG_L1 (hand-off).
const SG_BLK = 1.62;
const SG_L0 = 2.12;
const SG_L1 = 3.0;
// Bubble poke P1 (enter-concepts/videos/P1-poke.mp4, pokehold/poke.py): dent depth in sphere radii and its springs
const POKE_DMAX = 0.11;
const TAU = Math.PI * 2;
// Build 28: the gold ring system always stays on screen. Its farthest point (arc ends, brackets, node glows)
// is 1.007 medallion half-widths from the centre (REF_ARCS), the same at every rotation; 1.02 covers the
// soft node glow. The rigs also breathe (x1.024) and sway with tilt (up to 22 px x 0.48).
const RING_EXTENT = 1.02;
const RING_BREATHE = 1.024;
const RING_SWAY = 11;
const RING_MARGIN = 19; // Rings even: was 16; the evenly spaced outer ring reaches its full radius at every angle, so 3 px more keeps >= 22 px on 440 pt

type Spring1 = { x: number; v: number };
/** damped spring toward target (semi-implicit Euler, sub-stepped so long frames stay stable) */
function springStep(s: Spring1, target: number, freq: number, zeta: number, dt: number) {
  const w = TAU * freq;
  const n = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / n;
  for (let i = 0; i < n; i += 1) {
    s.v += (w * w * (target - s.x) - 2 * zeta * w * s.v) * h;
    s.x += s.v * h;
  }
  return s.x;
}

export function markSplashDone() {
  if (typeof window === "undefined") return;
  if (window.__MODE_SPLASH_DONE) return;
  window.__MODE_SPLASH_DONE = true;
  try {
    sessionStorage.setItem("mode-splash-done", "1");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("mode-splash-done"));
}

export function splashAlreadyDone() {
  if (typeof window === "undefined") return false;
  if (window.__MODE_SPLASH_DONE) return true;
  try {
    return sessionStorage.getItem("mode-splash-done") === "1";
  } catch {
    return false;
  }
}

/** Kept so older callers still compile. The splash is drawn in code, not a video. */
export function splashObjectFit(): "contain" {
  return "contain";
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function smooth(t: number) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/** smoothstep ramp of x over [a, b] (E2 timeline helper) */
function smr(x: number, a: number, b: number) {
  return smooth((x - a) / (b - a));
}

/** cubic ease in-out, clamped */
function eio(t: number) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** x^p, clamped (sg.py ei) */
function ei(t: number, p = 2) {
  return Math.pow(clamp(t, 0, 1), p);
}

/**
 * SG3 singularity parameters (pokehold/sg/sg.py params(), variant SG3), lengths in glass radii.
 * c = hold charge 0..1 (before the trigger), u = seconds since the trigger (< 0 while holding).
 */
function sgParams(c: number, u: number): SingularityInput {
  const ce = eio(c);
  if (u < 0) {
    // Build 29 feedback: the galaxy stays calm while the finger holds - the hole forms, the pull is gentle; the dive waits for the trigger
    const hold: [number, number, number] = [0.08 * Math.pow(ce, 1.3), 0.65, 0.04 * ce * ce];
    return { Z: 1 + 0.012 * ce, rh: 0.06 * Math.pow(ce, 1.4), zb: 0, dark: 0.12 * ce, gal: hold, fg: [...hold], blk: 0 };
  }
  // dive: a strong radial zoom toward the hole; the frame's edges streak out past the camera while
  // everything near the hole is spaghettified into it
  const a = ei(u / 1.6, 2);
  const Z = 1.04 * Math.exp(Math.log(3) * a);
  const g = 0.2 + 0.72 * smooth(u / 0.8);
  const Lf = (0.65 + 1.9 * smooth(u / 1.0)) * Z;
  return {
    Z,
    zb: 0.1 * smooth(u / 0.5) * (1 - 0.3 * a),
    rh: (0.06 + 0.37 * ei(u / 1.5, 1.6)) * Z + 1.6 * ei((u - 0.9) / 0.7, 2.4),
    dark: 0.12 + 0.4 * a,
    gal: [g, Lf, 0.1 + 0.5 * smooth(u / 1.0)],
    fg: [0.2 + 0.42 * smooth(u / 0.8), Lf * 1.45, 0],
    blk: smr(u, SG_BLK - 0.12, SG_BLK),
  };
}

/**
 * SG3 draws the gold arcs into the singularity with the galaxy, so once the enter fires they are drawn here
 * (same geometry as RingGraphic, from REF_ARCS, viewBox 40.7 82.7 530.6 530.6) into a canvas the shader warps.
 */
function drawRingCanvas(ctx: CanvasRenderingContext2D, id: number) {
  const A = REF_ARCS[id];
  const span = (A.a1 - A.a0 + 360) % 360;
  const P = (deg: number, r: number) => { const t = (deg * Math.PI) / 180; return [A.cx + Math.cos(t) * r, A.cy + Math.sin(t) * r] as const; };
  const arc = (d0: number, d1: number, r: number) => { ctx.beginPath(); ctx.arc(A.cx, A.cy, r, (d0 * Math.PI) / 180, (d1 * Math.PI) / 180, false); };
  const a0 = A.a0, a1 = A.a0 + span, rIn = A.r - 9;
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(236,208,150,0.95)"; ctx.lineWidth = 1.3; arc(a0, a1, A.r); ctx.stroke();
  ctx.setLineDash([0.9, 2.6]); ctx.strokeStyle = "rgba(232,204,146,0.62)"; ctx.lineWidth = 0.9; arc(a0 + 2.2, a1 - 2.2, rIn); ctx.stroke();
  ctx.setLineDash([]); ctx.lineCap = "butt";
  for (const [d, dir] of [[a0, 1], [a1, -1]] as const) {
    const [x0, y0] = P(d, A.r); const [x1, y1] = P(d, rIn - 1.5); const [x2, y2] = P(d + dir * 3.2, rIn - 1.5);
    ctx.strokeStyle = "rgba(232,204,146,0.85)"; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  for (const f of [0.22, 0.5, 0.76]) {
    const d = a0 + span * f; const [x0, y0] = P(d, A.r + 0.5); const [x1, y1] = P(d, rIn + 0.5);
    ctx.strokeStyle = "rgba(232,204,146,0.7)"; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  for (const [x, y, big] of A.nodes) {
    const r = big ? 13 : 6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,236,180,0.95)"); g.addColorStop(0.35, "rgba(255,214,130,0.45)"); g.addColorStop(1, "rgba(255,200,110,0)");
    ctx.globalAlpha *= big ? 1 : 0.7; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha /= big ? 1 : 0.7;
    ctx.fillStyle = "rgba(255,246,220,1)"; ctx.beginPath(); ctx.arc(x, y, big ? 3.2 : 1.9, 0, Math.PI * 2); ctx.fill();
  }
}

function orbitAngle(index: number, sim: number) {
  // Pass 45: rest at exact reference angles; tiny +/-1.5deg oscillation after lock instead of drift
  if (sim > LOCKS[index]) return 0; // Pass 47: no sway; continuous rotation via SPINV
  return rawOrbit(index, sim) - rawOrbit(index, LOCKS[index]) * Math.min(1, Math.max(0, sim) / LOCKS[index]);
}
function rawOrbit(index: number, sim: number) {
  const lock = LOCKS[index];
  const fast = FAST[index];
  const slow = SLOW[index];
  const fastEnd = lock - 280;
  let angle = 0;
  const fastTime = Math.min(Math.max(sim, 0), Math.max(0, fastEnd));
  angle += fast * (fastTime / 1000);
  if (sim > fastEnd) {
    const dur = (Math.min(sim, lock) - fastEnd) / 1000;
    angle += ((fast + slow) / 2) * dur;
  }
  if (sim > lock) angle += slow * ((sim - lock) / 1000);
  return angle;
}

function flyIn(index: number, sim: number) {
  const start = 400 + index * 90;
  const end = LOCKS[index];
  const u = smooth((sim - start) / (end - start));
  const sign = index % 2 === 0 ? 1 : -1;
  return {
    rx: 70 * (1 - u),
    ry: sign * 26 * (1 - u),
    scale: mix(1.6, 1, u),
    blur: 9 * (1 - u),
    opacity: clamp((sim - start) / 180, 0, 1),
  };
}

function letterIntro(index: number, sim: number) {
  if (sim < 1600) return { lit: 0, hot: 0 };
  if (sim > 2500) return { lit: 1, hot: 0 };
  const t = clamp((sim - 1600) / 760, 0, 1);
  const at = (index + 0.5) / 4;
  const d = t - at;
  const fade = sim > 2280 ? 1 - clamp((sim - 2280) / 220, 0, 1) : 1;
  if (d < -0.04) return { lit: 0, hot: 0 };
  const hot = (d < 0.12 ? smooth(d / 0.12) : Math.max(0, 1 - (d - 0.12) / 0.34)) * fade;
  return { lit: clamp(d / 0.06, 0, 1), hot };
}

function safeVibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* vibration is blocked in some browsers */
  }
}

function safeSplash(moment: "lock" | "enter") {
  try {
    splashHaptic(moment);
  } catch {
    /* the bridge can be missing */
  }
}

// Pass 44: arcs traced from the reference (fbeb3830) in reference pixels; sphere centre (306,348), medallion = 530.6 px
// Rings even: the three traced arcs had their own centres (up to 20 px off) and radii 224/231/248, so on screen
// they all sat within ~15 px of each other (solid tracks ~241/248/251 from the sphere centre). Now they share the
// sphere centre and are evenly spaced: each ring is a band (dotted track r-9 .. solid track r) and every gap -
// glass edge (171 = 166 x 1.03 shader rim) -> inner ring, and ring -> ring - is 18 ref px. Outer extent (node glow)
// stays <= 1.007 medallion half-widths, so the build-28 on-screen fit is unchanged. Spans/nodes keep their angles.
const REF_ARCS: { cx: number; cy: number; r: number; a0: number; a1: number; nodes: number[][] }[] = [{"cx": 306, "cy": 348, "r": 252, "a0": 179.714, "a1": 322.705, "nodes": [[427.1, 125.15, 1], [505.95, 195.71, 1], [165.88, 139.03, 0]]}, {"cx": 306, "cy": 348, "r": 198, "a0": 354.775, "a1": 64.774, "nodes": [[469.9, 455.79, 1], [501.48, 343.15, 0]]}, {"cx": 306, "cy": 348, "r": 225, "a0": 85.333, "a1": 163.291, "nodes": [[92.46, 412.1, 1], [324.47, 565.98, 0], [324.48, 574.42, 0]]}];
const RING_R = REF_ARCS.map((a) => a.r - 4.5); // hit test: middle of each ring band
function RingGraphic({ radius }: { radius: number; ticks?: boolean; numerals?: boolean }) {
  const id = radius === 97 ? 0 : radius === 91 ? 1 : 2;
  const A = REF_ARCS[id];
  const span = (A.a1 - A.a0 + 360) % 360;
  const P = (deg: number, r: number) => { const t = (deg * Math.PI) / 180; return [A.cx + Math.cos(t) * r, A.cy + Math.sin(t) * r] as const; };
  const arc = (d0: number, d1: number, r: number) => { const [x0, y0] = P(d0, r); const [x1, y1] = P(d1, r); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
  const a0 = A.a0, a1 = A.a0 + span, rIn = A.r - 9;
  const el: ReactNode[] = [];
  el.push(<path key="solid" d={arc(a0, a1, A.r)} fill="none" stroke="rgba(236,208,150,0.95)" strokeWidth={1.3} strokeLinecap="round" />);
  el.push(<path key="dots" d={arc(a0 + 2.2, a1 - 2.2, rIn)} fill="none" stroke="rgba(232,204,146,0.62)" strokeWidth={0.9} strokeDasharray="0.9 2.6" strokeLinecap="round" />);
  // end brackets: radial bar joining the two tracks + short foot along the dotted track
  for (const [d, dir] of [[a0, 1], [a1, -1]] as const) {
    const [x0, y0] = P(d, A.r); const [x1, y1] = P(d, rIn - 1.5); const [x2, y2] = P(d + dir * 3.2, rIn - 1.5);
    el.push(<path key={`b${d}`} d={`M${x0.toFixed(2)} ${y0.toFixed(2)} L${x1.toFixed(2)} ${y1.toFixed(2)} L${x2.toFixed(2)} ${y2.toFixed(2)}`} fill="none" stroke="rgba(232,204,146,0.85)" strokeWidth={0.9} />);
  }
  // small ticks crossing between the tracks
  for (const f of [0.22, 0.5, 0.76]) {
    const d = a0 + span * f; const [x0, y0] = P(d, A.r + 0.5); const [x1, y1] = P(d, rIn + 0.5);
    el.push(<line key={`t${f}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="rgba(232,204,146,0.7)" strokeWidth={0.8} />);
  }
  A.nodes.forEach(([x, y, big], i) => {
    el.push(
      <circle key={`ng${i}`} cx={x} cy={y} r={big ? 13 : 6} fill={`url(#nodeGlow)`} opacity={big ? 1 : 0.7} />,
      <circle key={`nc${i}`} cx={x} cy={y} r={big ? 3.2 : 1.9} fill="rgba(255,246,220,1)" />,
    );
  });
  return (
    <svg className="ring-svg" viewBox="40.7 82.7 530.6 530.6" aria-hidden>
      <defs>
        <radialGradient id="nodeGlow">
          <stop offset="0" stopColor="rgba(255,236,180,0.95)" />
          <stop offset="0.35" stopColor="rgba(255,214,130,0.45)" />
          <stop offset="1" stopColor="rgba(255,200,110,0)" />
        </radialGradient>
      </defs>
      {el}
    </svg>
  );
}

export function SplashScreen({
  onDone,
  onHandoff,
  lab = false,
  release = true,
}: {
  onDone: () => void;
  onHandoff?: () => void;
  lab?: boolean;
  /** False until the real login or app frame is painted. */
  release?: boolean;
  /** Older callers passed this. The living splash waits for a deliberate enter. */
  startAtInvite?: boolean;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLCanvasElement>(null);
  const ignitionRef = useRef<HTMLDivElement>(null);
  const slitRef = useRef<HTMLDivElement>(null);
  const medalRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const spinRef = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const flashRef = useRef<Array<HTMLElement | null>>([null, null, null]);
  const touchRef = useRef<HTMLDivElement>(null);
  const godRef = useRef<HTMLDivElement>(null);
  const shockRef = useRef<HTMLDivElement>(null);
  const sphereRef = useRef<HTMLDivElement>(null);
  const specRef = useRef<HTMLDivElement>(null);
  const sweepRef = useRef<HTMLDivElement>(null);
  const ringPose = useRef([0, 1, 2].map((i) => ({ axis: AXIS0[i], tilt: TILT[i] })));
  const causticRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const letterRef = useRef<Array<HTMLSpanElement | null>>([null, null, null, null]);
  const hintRef = useRef<HTMLDivElement>(null);
  const irisRef = useRef<HTMLDivElement>(null);
  const modeWordRef = useRef<HTMLDivElement>(null);
  const rippleLayerRef = useRef<HTMLDivElement>(null);
  const lensBlurRef = useRef<HTMLDivElement>(null);
  const releaseRef = useRef(release);
  const onDoneRef = useRef(onDone);
  const onHandoffRef = useRef(onHandoff);
  releaseRef.current = release;
  onDoneRef.current = onDone;
  onHandoffRef.current = onHandoff;

  useEffect(() => {
    const frame = frameRef.current;
    const canvas = skyRef.current;
    if (!frame || !canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) frame.dataset.reduced = "1";
    const glass: GlassField = mountGlass(canvas);
    const spinAt = [-1, -1, -1];
    let lensAt = -1; let lensDone = false; // Build 29: SG3 enter clock (real time since the trigger) and its completion
    let holdSound = false; // the enter sound started with the hold (cancelled if he lets go before the trigger)
    const ringAng = [0, 0, 0]; // current arc rotations (deg), for the SG3 arcs layer
    let fgCanvas: HTMLCanvasElement | null = null;
    let fgCtx: CanvasRenderingContext2D | null = null;
    const spinT = (i: number) => {
      if (sim < LOCKS[i]) return 0;
      if (spinAt[i] < 0) spinAt[i] = performance.now();
      return (performance.now() - spinAt[i]) / 1000; // SG3: the arcs keep their normal spin while they are pulled in
    };
    const suckSpin = [0, 0, 0];
    const suckAt: number = -1; let triggered = false; let warmed = false; // Pass 52: the Pass 49 suck-in is retired (suckAt stays -1); the lens enter replaces it
    const XS = Number(/[?&]slow=(\d+(\.\d+)?)/.exec(location.search)?.[1] || 1); // review only: stretch the enter sequence
    const tiltS = { x: 0, y: 0 };
    let gyroSeen = false;
    const ptrV = { x: 0, y: 0, lx: -1, ly: -1, lt: 0, px: 0, py: 0, active: false };
    frame.dataset.webgl = glass.webgl ? "1" : "0";

    let alive = true;
    let raf = 0;
    let paused = Boolean(window.__SPLASH_PROOF);
    let lastNow = 0;
    let sim = reduced ? INTRO_END : 0;
    let portal = 0;
    let entered = false;
    let handed = false;
    let charge = 0;
    let holding = false;
    let holdStartReal = 0;
    let lastCharge = 0;
    let pressUntil = 0;
    let shockStart = -1;
    let introShock = false;
    const userAng = [0, 0, 0];
    const userVel = [0, 0, 0];
    const buckets = [0, 0, 0];
    const lockSent = [false, false, false];
    const heats = [0, 0, 0, 0];
    const heatTarget = [0, 0, 0, 0];
    const trail = new Float32Array(24);
    let rippleAmp = 0;
    const splashWind = createSplashWind(); // Wind32
    let pointerOn = 0;
    let dragSpeed = 0; // Pass 53: px/ms (wall clock), drives the water swish while a finger drags
    const swish = { x: 0, y: 0, t: 0 };
    resetWaterSwish();
    // Bubble poke P1: finger on the glass -> soft elastic dent that follows a drag and springs back with a wobble
    const poke = { down: false, tx: 0, ty: 0, px: { x: 0, v: 0 }, py: { x: 0, v: 0 }, d: { x: 0, v: 0 }, w: { x: 0, v: 0 } };
    const pokeVec: [number, number, number, number] = [0, 0, 0, 0];
    const spherePoint = (x: number, y: number) => {
      const sph = sphereRef.current;
      if (!sph) return null;
      const sb = sph.getBoundingClientRect();
      const fb = frame.getBoundingClientRect();
      const half = Math.min(sb.width, sb.height) / 2;
      if (half < 2) return null;
      let nx = (x - (sb.left - fb.left + sb.width / 2)) / half;
      let ny = -(y - (sb.top - fb.top + sb.height / 2)) / half;
      const r = Math.hypot(nx, ny);
      if (r > 0.97) { nx *= 0.97 / r; ny *= 0.97 / r; }
      return { nx, ny };
    };
    const pokeLift = () => {
      if (!poke.down) return;
      poke.down = false;
      try { pokeRelease(poke.d.x / POKE_DMAX); } catch { /* sound never throws */ }
    };
    let px = 0;
    let py = 0;
    const gyro = { x: 0, y: 0 };
    let frameMs = 0;
    let medPx = 0;
    let bgScale = 1; // medallion size / painted (height-fitted) size: the glass pulls the nebula in by this
    let ringFit = 9; // largest rig scale that still keeps every arc on screen
    const ripples: Array<{ el: HTMLElement; born: number }> = [];
    const pointer = {
      x: 0,
      y: 0,
      u: 0.5,
      v: 0.5,
      down: false,
      zone: "bg" as "bg" | "ring" | "sphere",
      core: false,
      ring: -1,
      startX: 0,
      startY: 0,
      startSim: 0,
      lastX: 0,
      lastY: 0,
      lastSim: 0,
      moved: 0,
      spun: false,
      lastAng: 0,
    };

    const finish = () => {
      if (!alive || handed || !(entered || lensDone) || !releaseRef.current) return;
      handed = true;
      if (!lab) markSplashDone();
      onDoneRef.current();
    };

    const beginPortal = () => { // Pass 49: hold the centre (or swipe up) -> sucked into the sphere, then dark into the login
      if (entered || triggered) return;
      triggered = true; holding = false;
      haltWaterSwish(); stopWaterRipple();
      pokeLift(); haltPokeSound(); // Pass 53: the drag swish stops when the enter starts
      if (reduced) { startIris(); return; }
      // Build 29: approved enter SG3 "singularity" replaces the Pass 52 lens. Sound + ambience fade + hand-off
      // start now; the login mounts under the splash while everything is pulled into the hole.
      lensAt = performance.now();
      frame.dataset.phase = "sg";
      try {
        commitEnterSound(); // already running if it started with the hold; a swipe-up enter starts it here
        holdSound = false;
        fadeSplashHum();
      } catch {
        /* audio never throws */
      }
      safeSplash("enter");
      safeVibrate([12, 40, 18]);
      onHandoffRef.current?.();
    };
    const startIris = () => {
      if (entered) return;
      entered = true;
      holding = false;
      haltWaterSwish(); stopWaterRipple();
      pokeLift(); haltPokeSound();
      frame.dataset.phase = "portal";
      shockStart = sim;
      try {
        fadeSplashHum();
        if (reduced) commitEnterSound();
      } catch {
        /* audio never throws out of the splash */
      }
      safeSplash("enter");
      if (reduced) safeVibrate([12, 40, 18]);
      onHandoffRef.current?.();
    };

    const localPoint = (clientX: number, clientY: number) => {
      const box = frame.getBoundingClientRect();
      return {
        x: clientX - box.left,
        y: clientY - box.top,
        u: box.width ? (clientX - box.left) / box.width : 0.5,
        v: box.height ? (clientY - box.top) / box.height : 0.5,
      };
    };

    const hit = (x: number, y: number) => {
      const medal = medalRef.current;
      if (!medal) return { zone: "bg" as const, ring: -1, cx: 0, cy: 0, dist: 0 };
      const box = medal.getBoundingClientRect();
      const frameBox = frame.getBoundingClientRect();
      const cx = box.left - frameBox.left + box.width / 2;
      const cy = box.top - frameBox.top + box.height / 2;
      const half = box.width / 2;
      const dist = Math.hypot(x - cx, y - cy);
      // Bubble poke: the hold-to-enter core is the inner 45% of the glass (sphere radius = 0.6258 half), so a long
      // poke on the rest of the bubble dents it without entering (was half * 0.42 = 67% of the glass).
      if (dist < half * 0.62) return { zone: "sphere" as const, ring: -1, cx, cy, dist, core: dist < half * 0.6258 * 0.45 };
      const radii = [half * (RING_R[0] / 265.3), half * (RING_R[1] / 265.3), half * (RING_R[2] / 265.3)];
      let best = -1;
      let bestGap = 22;
      radii.forEach((radius, index) => {
        // Pass 33: project the touch into each tilted ring's plane
        const g = ringPose.current[index];
        const a = (-g.axis * Math.PI) / 180;
        const lx = (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a);
        const ly = ((x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)) / Math.max(0.25, Math.cos((g.tilt * Math.PI) / 180));
        const gap = Math.abs(Math.hypot(lx, ly) - radius);
        if (gap < bestGap) {
          best = index;
          bestGap = gap;
        }
      });
      if (best >= 0 && bestGap < 14) return { zone: "ring" as const, ring: best, cx, cy, dist };
      return { zone: "bg" as const, ring: -1, cx, cy, dist };
    };

    const spawnRipple = (x: number, y: number, sound = 1) => {
      const layer = rippleLayerRef.current;
      if (!layer) return;
      if (sound > 0 && !reduced) { try { playRippleSound(x / Math.max(1, frame.clientWidth), sound); } catch { /* sound never throws */ } } // Oct 11: ripple wash
      const el = document.createElement("i");
      el.className = "splash-ripple";
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      layer.appendChild(el);
      ripples.push({ el, born: sim });
    };

    const updateHeats = (x: number, y: number) => {
      letterRef.current.forEach((letter, index) => {
        if (!letter) return;
        const box = letter.getBoundingClientRect();
        const frameBox = frame.getBoundingClientRect();
        const cx = box.left - frameBox.left + box.width / 2;
        const cy = box.top - frameBox.top + box.height / 2;
        const d = Math.hypot(x - cx, y - cy);
        heatTarget[index] = clamp(1 - d / 72, 0, 1);
      });
    };

    const onTilt = (event: DeviceOrientationEvent) => {
      if (event.gamma == null && event.beta == null) return;
      gyroSeen = true;
      gyro.x = clamp((event.gamma ?? 0) / 28, -1, 1);
      gyro.y = clamp(((event.beta ?? 0) - 40) / 36, -1, 1);
    };

    // diag30: no motion prompt from the splash. iOS asks for Motion & Orientation via
    // DeviceOrientationEvent.requestPermission(), and a system dialog popping on the first touch of the
    // bubble is not an explicit ask. Tilt parallax only runs where the browser needs no permission (below).
    const onDown = (event: PointerEvent | ReactPointerEvent) => {
      ptrV.active = true;
      if (entered || lensAt > 0) return;
      event.preventDefault?.();
      try {
        startSplashHum(true, sim / 1000);
      } catch {
        /* ignore */
      }
      frame.dataset.cue = splashCuePhase();
      const point = localPoint(event.clientX, event.clientY);
      const where = hit(point.x, point.y);
      pointer.down = true;
      pointer.x = point.x;
      pointer.y = point.y;
      pointer.u = point.u;
      pointer.v = point.v;
      pointer.zone = where.zone;
      pointer.ring = where.ring;
      pointer.startX = point.x;
      pointer.startY = point.y;
      pointer.startSim = sim;
      pointer.lastX = point.x;
      pointer.lastY = point.y;
      pointer.lastSim = sim;
      pointer.moved = 0;
      pointer.spun = false;
      pointerOn = 1;
      dragSpeed = 0;
      swish.x = point.x;
      swish.y = point.y;
      swish.t = performance.now();
      rippleAmp = 1;
      pointer.core = where.zone === "sphere" && "core" in where && !!where.core;
      if (where.zone === "sphere" && !reduced) { // Bubble poke P1: any touch on the glass dents it (the centre still holds to enter)
        const sp = spherePoint(point.x, point.y);
        if (sp) {
          if (!poke.down) { poke.px.x = sp.nx; poke.py.x = sp.ny; poke.px.v = 0; poke.py.v = 0; }
          poke.tx = sp.nx; poke.ty = sp.ny; poke.down = true;
          try { pokeTouch(point.u, pointer.core); } catch { /* sound never throws */ }
        }
      }
      if (where.zone === "sphere" && pointer.core) { // Pass 49: only the centre of the bubble pulls you in
        holding = true;
        holdStartReal = performance.now();
        lastCharge = 0;
        pressUntil = sim + 320; // Build 29: no ring on the hold - SG3 is the only hold visual
        waterHaptic(); // Build 31: haptic only - the water tap no longer stacks on the SG3 enter sound
        if (!reduced && !triggered) { // Build 29: the SG3 sound starts with the hold (its first 1.0 s is the pull building)
          try { startEnterSound(0); holdSound = true; } catch { /* sound never throws */ }
        }
      } else if (where.zone === "ring") {
        holding = false;
        pointer.lastAng = Math.atan2(point.y - where.cy, point.x - where.cx);
        buckets[where.ring] = Math.floor((orbitAngle(where.ring, sim) + userAng[where.ring]) / 12);
      } else if (where.zone === "sphere") {
        // Build 31 (PC diagnosis): a bubble touch off the centre used to fall through to the water branch and
        // play the W3 water tap under every WD4 poke. The poke sound above is the bubble's only sound.
        holding = false;
        waterHaptic();
      } else {
        holding = false;
        spawnRipple(point.x, point.y);
        playWaterTouch(point.u, 1); // Pass 50: water touch + soft haptic
      }
      try {
        frame.setPointerCapture?.(event.pointerId);
      } catch {
        /* capture can fail on a synthetic event */
      }
    };

    const onMove = (event: PointerEvent | ReactPointerEvent) => {
      const point = localPoint(event.clientX, event.clientY);
      const du = point.x - pointer.x;
      const dv = point.y - pointer.y;
      const dt = Math.max(8, sim - pointer.lastSim);
      pointer.x = point.x;
      pointer.y = point.y;
      pointer.u = point.u;
      pointer.v = point.v;
      pointerOn = 1;
      const speed = Math.hypot(du, dv) / dt;
      if (speed > 0.35) {
        for (let i = 21; i >= 3; i -= 1) trail[i] = trail[i - 3];
        trail[0] = point.u;
        trail[1] = point.v;
        trail[2] = clamp(speed * 0.9, 0, 1);
      }
      rippleAmp = Math.max(rippleAmp, clamp(speed, 0, 1));
      updateHeats(point.x, point.y);
      if (!pointer.down || entered) return;
      if (lensAt < 0 && !triggered) {
        // Pass 53: swish follows the finger. Wall-clock speed, so slow frames never skew it.
        const tn = performance.now();
        const inst = Math.hypot(point.x - swish.x, point.y - swish.y) / Math.max(4, tn - swish.t);
        dragSpeed = dragSpeed * 0.5 + inst * 0.5;
        swish.x = point.x;
        swish.y = point.y;
        swish.t = tn;
      }
      if (poke.down) { const sp = spherePoint(point.x, point.y); if (sp) { poke.tx = sp.nx; poke.ty = sp.ny; } try { pokeMove(point.x, point.y); } catch { /* sound never throws */ } }
      pointer.moved = Math.max(pointer.moved, Math.hypot(point.x - pointer.startX, point.y - pointer.startY));
      if (pointer.moved > 16) holding = false;
      if (pointer.zone === "ring" && pointer.ring >= 0) {
        const where = hit(point.x, point.y);
        const a1 = Math.atan2(point.y - where.cy, point.x - where.cx);
        let da = a1 - pointer.lastAng;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        pointer.lastAng = a1;
        const deg = (da * 180) / Math.PI;
        userAng[pointer.ring] += deg;
        userVel[pointer.ring] = (deg / dt) * 1000;
        if (Math.abs(userAng[pointer.ring]) > 8) pointer.spun = true;
        const total = orbitAngle(pointer.ring, sim) + userAng[pointer.ring];
        const bucket = Math.floor(total / 12);
        if (bucket !== buckets[pointer.ring]) {
          buckets[pointer.ring] = bucket;
          safeVibrate(7);
        }
      }
      pointer.lastX = point.x;
      pointer.lastY = point.y;
      pointer.lastSim = sim;
    };

    const onUp = (event: PointerEvent | ReactPointerEvent) => {
      if (!pointer.down) return;
      const point = localPoint(event.clientX, event.clientY);
      const dx = point.x - pointer.startX;
      const dy = pointer.startY - point.y;
      const dt = sim - pointer.startSim;
      pointer.down = false;
      holding = false;
      dragSpeed = 0;
      pokeLift();
      releaseWaterSwish(); // Pass 53: 150 ms fade on release
      const swipe = dy > 74 && Math.abs(dx) < 90 && dt < 700 && !pointer.spun;
      if (swipe) {
        beginPortal();
        return;
      }
      if (pointer.moved < 16 && dt < 340 && !entered) {
        if (pointer.zone !== "sphere") spawnRipple(point.x, point.y, 0.55); // Oct 11: the release ring laps softer
        safeVibrate(8);
      }
    };

    const apply = (dt: number) => {
      sim += dt;
      if (entered) portal = clamp(portal + dt / (reduced ? 420 : 820 * (typeof XS === "number" ? XS : 1)), 0, 1);

      if (!reduced) {
        for (let i = 0; i < 3; i += 1) {
          if (!(pointer.down && pointer.zone === "ring" && pointer.ring === i)) {
            userAng[i] += (userVel[i] * dt) / 1000;
            userVel[i] *= Math.pow(0.985, dt / 16);
          }
          if (!lockSent[i] && sim >= LOCKS[i] && sim - dt < LOCKS[i]) {
            lockSent[i] = true;
            safeSplash("lock");
            safeVibrate(12);
          }
        }
      }

      if (!introShock && sim >= 2400) {
        introShock = true;
        shockStart = sim;
      }

      if (triggered && !entered && suckAt > 0 && performance.now() - suckAt > SUCK_MS * 0.86 * XS) startIris();
      if (holding && !entered && !triggered && pointer.zone === "sphere" && pointer.core) {
        // Real wall-clock time: slow frames (heavy HUD, low-end phones) never stretch the hold.
        charge = clamp((performance.now() - holdStartReal) / 1000, 0, 1); // diag30: 1.0 s hold, the approved SG3 timing
        if (charge >= 0.33 && lastCharge < 0.33) safeVibrate(10);
        if (charge >= 0.66 && lastCharge < 0.66) safeVibrate(16);
        lastCharge = charge;
        if (charge >= 1) beginPortal();
      } else if (!entered) {
        charge = Math.max(0, charge - dt / 160);
      }

      { // Bubble poke P1 springs (pokehold/poke.py): press 2.5 Hz / zeta 0.62, release 1.7 Hz / zeta 0.2 (slow wobbly spring-back)
        const ds = dt / 1000;
        if (ds > 0 && (poke.down || Math.abs(poke.d.x) > 1e-5 || Math.abs(poke.d.v) > 1e-4 || Math.abs(poke.w.x) > 1e-5 || Math.abs(poke.w.v) > 1e-4)) {
          springStep(poke.px, poke.tx, 7, 0.85, ds);
          springStep(poke.py, poke.ty, 7, 0.85, ds);
          springStep(poke.d, poke.down ? POKE_DMAX : 0, poke.down ? 2.5 : 1.7, poke.down ? 0.62 : 0.2, ds);
          springStep(poke.w, poke.down ? (0.03 * poke.d.x) / POKE_DMAX : 0, 2.1, 0.14, ds);
          if (poke.down) { try { pokeDrag(poke.d.x / POKE_DMAX, Math.hypot(poke.px.v, poke.py.v), pointer.u); } catch { /* sound never throws */ } }
        } else { poke.d.x = 0; poke.d.v = 0; poke.w.x = 0; poke.w.v = 0; }
        pokeVec[0] = poke.px.x; pokeVec[1] = poke.py.x; pokeVec[2] = poke.d.x; pokeVec[3] = poke.w.x;
      }
      if (pointer.down && !entered && !triggered && lensAt < 0) {
        // Build 29: a finger on the bubble is the RB1 rub (bubble-poke-sound), not the W2 water swish.
        // Pass 53: no move events while the finger is still, so the level decays to silence here
        // (held for 50 ms between move events, then gone within ~150 ms).
        const idle = performance.now() - swish.t;
        // water34: the move sound starts only after ~8 px of travel, so a tap never fires it.
        driveWaterSwish(poke.down || pointer.moved < 8 ? 0 : idle < 50 ? dragSpeed : dragSpeed * Math.exp(-(idle - 50) / 45), pointer.u);
      }
      for (let i = 2; i < 24; i += 3) trail[i] *= Math.pow(0.9, dt / 16);
      rippleAmp *= Math.pow(0.9, dt / 16);
      if (!pointer.down) pointerOn *= Math.pow(0.96, dt / 16);

      for (let i = 0; i < 4; i += 1) {
        const k = 1 - Math.pow(0.001, dt / 16);
        heats[i] += (heatTarget[i] - heats[i]) * (pointerOn > 0.05 ? k : k);
        if (pointerOn < 0.04) heatTarget[i] *= Math.pow(0.9, dt / 16);
      }

      const intro = reduced ? 1 : clamp(sim / 1100, 0, 1);
      const motionTime = performance.now() / 1000; // always real time: galaxy never freezes (even with reduced motion)

      const aimX = clamp((pointer.u - 0.5) * 2, -1, 1);
      const aimY = clamp((pointer.v - 0.5) * 2, -1, 1);
      // Pass 35: tilt always on; no sensor / denied -> touch-pointer parallax fallback
      // Build 29: the galaxy stays calm on touch - a finger never pans it (no pointer-parallax fallback).
      const srcX = gyroSeen ? gyro.x : 0;
      const srcY = gyroSeen ? gyro.y : 0;
      void aimX; void aimY;
      tiltS.x += (clamp(srcX, -0.8, 0.8) - tiltS.x) * Math.min(1, dt / 220);
      tiltS.y += (clamp(srcY, -0.8, 0.8) - tiltS.y) * Math.min(1, dt / 220);
      px += (tiltS.x * 0.6 - px) * Math.min(1, dt / 80);
      py += (tiltS.y * 0.6 - py) * Math.min(1, dt / 80);
      if (!warmed && sim > 40) { warmed = true; /* Pass 48: compile on the black first frames, never mid-animation */ try { warmSplashAudio(); warmWaterTouch(); warmWaterSwish(); warmWaterRipple(); warmEnterSound(); warmPokeSound(); glass.warm?.(); } catch { /* ignore */ } }
      // Pass 49: suck-in timeline (real time): dolly zoom accelerates into the sphere, radial stretch peaks mid-way, fades to dark
      const su = suckAt > 0 ? clamp((performance.now() - suckAt) / (SUCK_MS * XS), 0, 1) : 0;
      const suE = Math.pow(su, 1.9);
      const suZoom = Math.pow(7.5, suE);
      const suBlur = 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, su * 1.1)), 1.2);
      const suDark = smooth(clamp((su - 0.7) / 0.27, 0, 1));
      if (holdSound && !holding && !triggered) { holdSound = false; try { cancelEnterSound(); } catch { /* sound never throws */ } }
      // Build 29: SG3 singularity timeline (seconds since the trigger), ported from pokehold/sg/sg.py
      const lu = lensAt > 0 ? (performance.now() - lensAt) / 1000 / XS : -1;
      const lensOn = lu >= 0;
      const lW = lensOn ? smr(lu, SG_L0, SG_L1) : 0; // the app comes through
      if (lensOn && lu >= SG_L1 && !lensDone) lensDone = true;
      const sgOn = lensOn || (!reduced && !entered && charge > 0.002);
      let sgIn: SingularityInput | undefined;
      if (sgOn) {
        sgIn = sgParams(lensOn ? 1 : charge, lensOn ? lu : -1);
        if (lensOn && lu < SG_BLK + 0.1) sgIn.fgCanvas = drawFg();
      }
      // Oct 11: wind ripples get a faint lap that follows the same gust envelope
      const windNow = reduced ? undefined : splashWind.step(performance.now());
      if (windNow && !entered && !triggered) { try { driveWindLap((windNow[0] + windNow[1] + windNow[2] + windNow[3]) / 4); } catch { /* sound never throws */ } }
      if (!(lensOn && lW >= 0.999)) glass.draw({ // the galaxy is fully dissolved into the app - stop drawing it
        time: motionTime,
        intro: reduced ? 1 : intro,
        pointerU: pointer.u,
        pointerV: pointer.v,
        pointerOn: pointer.down && pointer.zone !== "sphere" ? 1 : 0, // ripples only on real touch/press, never on hover; Build 29: none on the bubble (the P1 dent is its feedback, the galaxy stays calm)
        parallaxX: px,
        parallaxY: py,
        trail,
        ripple: rippleAmp,
        pulse: 0,
        shardCanvas: null,
        suck: [suZoom, suBlur, suDark],
        clean: 0,
        poke: pokeVec,
        bgScale: bgScale,
        sg: sgIn,
        wind: reduced ? undefined : windNow, // Wind32: gusts across the water with the GH5-B wind
      });
      if (modeWordRef.current) { // Pass 49: MODE gently expands and fades as we pass through the glass (enter only)
        const m = smooth(clamp((su - 0.22) / 0.45, 0, 1));
        modeWordRef.current.style.opacity = su > 0 ? String(1 - m) : "";
        modeWordRef.current.style.scale = su > 0 ? String(1 + 0.45 * m) : "";
        modeWordRef.current.style.filter = su > 0.05 ? `blur(${(m * 3).toFixed(2)}px)` : "";
      }
      // SG3: once the enter fires, the arcs + MODE are drawn into the singularity (WebGL), so the DOM medallion hides
      if (medalRef.current) medalRef.current.style.visibility = (entered && portal > 0.2) || lensOn ? "hidden" : "";
      { // Pass 44 sized the medallion from the frame height only, so on tall phones (e.g. 430x932) the rings ran
        // past the screen edges. Build 28: also fit the width - the whole ring system (any rotation, breathing,
        // tilt sway) keeps RING_MARGIN px from both edges. The sphere and MODE scale with it (same look).
        const fh = frame.clientHeight, fw = frame.clientWidth;
        const key = `${fw}x${fh}`;
        if (fh && fw && frame.dataset.fh !== key) {
          frame.dataset.fh = key;
          const room = fw - 2 * (RING_MARGIN + RING_SWAY);
          medPx = Math.min(fh * 0.5625 * 0.86, Math.max(120, room / (RING_EXTENT * RING_BREATHE)));
          ringFit = room / (RING_EXTENT * medPx);
          bgScale = medPx / (fh * 0.5625 * 0.86);
          frame.style.setProperty("--med", `${medPx.toFixed(2)}px`);
        }
      }
      frame.style.setProperty("--px", px.toFixed(3));
      frame.style.setProperty("--py", py.toFixed(3));

      const idleX = 0;
      const idleY = 0;
      if (medalRef.current) {
        medalRef.current.style.transform = `perspective(1100px) rotateX(${(idleX + py * 1.4).toFixed(2)}deg) rotateY(${(idleY + px * 1.6).toFixed(2)}deg)${su > 0 ? ` scale(${suZoom.toFixed(4)})` : ""}`; // Pass 49: camera dolly into the sphere
      }

      if (ignitionRef.current && slitRef.current) {
        const point = sim < 80 ? 0 : sim < 220 ? (sim - 80) / 140 : sim < 620 ? 1 - (sim - 420) / 200 : 0;
        ignitionRef.current.style.opacity = reduced ? "0" : String(clamp(point, 0, 1));
        const slit = smooth(clamp((sim - 90) / 380, 0, 1)) * (sim < 760 ? 1 : clamp(1 - (sim - 760) / 220, 0, 1));
        slitRef.current.style.opacity = reduced ? "0" : String(slit);
        slitRef.current.style.width = reduced ? "0px" : `${slit * 100}%`;
      }

      const breathe = reduced ? 1 : 1 + 0.024 * (0.5 - 0.5 * Math.cos((performance.now() / 1000) * 2 * Math.PI / 16)); // Pass 47: same push-in as the galaxy (MODE itself never scales)
      const portalScale = reduced && entered ? 1 + smooth(portal) * 3.1 : 1;
      const ringIn = 1 - 0.75 * smooth(clamp(su / 0.7, 0, 1)); // Pass 49: rings accelerate inward while spinning up
      const ringFade = 1 - smooth(clamp((su - 0.4) / 0.32, 0, 1));
      for (let i = 0; i < 3; i += 1) {
        if (su > 0) suckSpin[i] += Math.sign(SPINV[i]) * (60 + 900 * su * su) * (dt / 1000);
        const rig = rigRef.current[i];
        const spin = spinRef.current[i];
        const flash = flashRef.current[i];
        const fly = reduced ? { rx: 0, ry: 0, scale: 1, blur: 0, opacity: 1 } : flyIn(i, sim);
        const depth = 8 + (2 - i) * 7;
        if (rig) {
          rig.style.opacity = String(fly.opacity);
          if (su > 0) rig.style.opacity = String(fly.opacity * ringFade);
          rig.style.visibility = su > 0.74 ? "hidden" : "";
          rig.style.filter = fly.blur > 0.35 ? `blur(${fly.blur.toFixed(2)}px)` : "none";
          rig.style.transform = `translate3d(${(px * depth).toFixed(2)}px, ${(py * depth).toFixed(2)}px, 0) perspective(900px) rotateX(${fly.rx.toFixed(2)}deg) rotateY(${fly.ry.toFixed(2)}deg) scale(${(Math.min(fly.scale * breathe, ringFit) * (entered ? portalScale : 1) * (su > 0 ? ringIn / suZoom : 1) ).toFixed(4)})`; // Build 28: the intro fly-in never pushes the arcs off screen
        }
        if (spin) {
          // Pass 33: gyroscope orbits - own tilt axis (precessing), own spin speed/direction
          const T = performance.now() / 1000;
          const pose = ringPose.current[i];
          pose.axis = AXIS0[i] + PREC[i] * T;
          pose.tilt = TILT[i];
          spin.style.transform = `rotateZ(${pose.axis.toFixed(3)}deg) rotateX(${pose.tilt.toFixed(3)}deg)`;
          const svg = spin.firstElementChild as HTMLElement | null;
          ringAng[i] = orbitAngle(i, reduced ? LOCKS[i] : sim) + (reduced ? 0 : SPINV[i] * spinT(i)) + suckSpin[i] + userAng[i];
          if (svg) svg.style.transform = `rotate(${ringAng[i].toFixed(3)}deg)`;
        }
        if (flash) {
          const since = sim - LOCKS[i];
          const lockGlow = !reduced && since > 0 && since < 160 ? 1 - since / 160 : 0;
          const touch = pointer.down && pointer.ring === i ? 0.85 : 0;
          flash.style.opacity = String(Math.max(lockGlow, touch));
        }
      }
      if (touchRef.current) {
        const show = pointer.down && pointer.zone === "ring";
        const where = hit(pointer.x, pointer.y);
        const ang = (Math.atan2(pointer.y - where.cy, pointer.x - where.cx) * 180) / Math.PI;
        touchRef.current.style.opacity = show ? "1" : "0";
        touchRef.current.style.transform = `rotate(${ang.toFixed(2)}deg)`;
        const mark = touchRef.current.firstElementChild as HTMLElement | null;
        if (mark) mark.style.transform = `translate(-50%, -50%) translateY(${(-where.dist).toFixed(1)}px)`;
      }

      const material = reduced ? 1 : smooth(clamp((sim - 1000) / 900, 0, 1));
      const press = 1;
      const sphereScale = press * mix(0.82, 1, material) * (entered ? 1 + portal * 0.95 : 1);
      const sphereOpacity = material * (entered ? 1 - smooth(clamp((portal - 0.28) / 0.62, 0, 1)) : 1);
      if (sphereRef.current) {
        const tiltX = 0;
        const tiltY = 0;
        sphereRef.current.style.opacity = String(sphereOpacity);
        sphereRef.current.style.transform = `rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) scale(${sphereScale.toFixed(4)})`;
        sphereRef.current.classList.toggle("is-press", sim < pressUntil);
      }
      if (specRef.current) {
        const breathe = reduced ? 0 : Math.sin(sim * 0.0014) * 5;
        const slide = reduced ? 0 : Math.cos(sim * 0.0011) * 4;
        const sx = 50 + px * -10 + 0 + slide;
        const sy = 20 + py * -8 + 0 + breathe;
        specRef.current.style.left = `${clamp(sx, 16, 84)}%`;
        specRef.current.style.top = `${clamp(sy, 8, 70)}%`;
        specRef.current.style.opacity = String(0.35 + material * 0.65);
      }
      if (sweepRef.current) {
        const sweepT = clamp((sim - 1500) / 700, 0, 1);
        const show = false; // vertical gold shine removed
        sweepRef.current.style.opacity = show ? String(Math.sin(sweepT * Math.PI) * 0.85) : "0";
        sweepRef.current.style.transform = `translateX(${mix(-170, 240, sweepT)}%) rotate(16deg)`;
      }
      if (causticRef.current) {
        const c = !reduced && sim > 980 && sim < 1700 ? Math.sin(clamp((sim - 980) / 720, 0, 1) * Math.PI) : 0;
        causticRef.current.style.opacity = String(c);
      }
      if (scanRef.current) {
        const scan = !reduced && sim >= 1580 && sim <= 2460;
        scanRef.current.style.opacity = scan ? "1" : "0";
        scanRef.current.style.left = `${clamp((sim - 1600) / 800, 0, 1) * 100}%`;
      }

      letterRef.current.forEach((letter, index) => {
        if (!letter) return;
        const introLetter = reduced ? { lit: 1, hot: 0 } : letterIntro(index, sim);
        const hot = introLetter.hot; // touch heat removed: MODE never reacts to touch
        const gold = [236, 220, 186]; // white-gold like the reference
        const hotC = [255, 232, 176];
        const r = Math.round(mix(gold[0], hotC[0], hot));
        const g = Math.round(mix(gold[1], hotC[1], hot));
        const b = Math.round(mix(gold[2], hotC[2], hot));
        letter.style.opacity = String(introLetter.lit);
        letter.style.color = `rgb(${r}, ${g}, ${b})`;
        letter.style.textShadow = hot > 0.04 ? `0 0 ${6 + hot * 12}px rgba(255, 220, 160, ${hot.toFixed(3)})` : "none";
        letter.style.transform = `translate3d(0, ${(-hot * 5).toFixed(2)}px, 0) scale(${(1 + hot * 0.055).toFixed(4)})`;
        letter.dataset.heat = hot.toFixed(3);
      });


      if (godRef.current) {
        const shockAge = shockStart >= 0 ? sim - shockStart : 9999;
        const flare = shockAge >= 0 && shockAge < 520 ? Math.sin(clamp(shockAge / 520, 0, 1) * Math.PI) : 0;
        const idle = reduced ? 0 : sim > INTRO_END ? 0.14 : 0;
        godRef.current.style.opacity = String(Math.max(idle, flare * 0.8));
        godRef.current.style.transform = `translate(-50%, -52%) rotate(${(reduced ? 0 : sim * 0.004).toFixed(2)}deg)`;
      }
      if (shockRef.current) {
        const age = shockStart >= 0 ? sim - shockStart : -1;
        const show = age >= 0 && age < 640;
        shockRef.current.style.opacity = show ? String(1 - age / 640) : "0";
        shockRef.current.style.transform = `translate(-50%, -50%) scale(${show ? mix(0.35, 8.5, smooth(age / 640)) : 0.2})`;
      }

      const phase = entered ? "portal" : lensOn ? "sg" : triggered ? "suck" : charge > 0.04 ? "charge" : sim < INTRO_END ? "intro" : "idle";
      frame.dataset.phase = phase;
      frame.dataset.ms = String(Math.round(sim));
      frame.dataset.portal = portal.toFixed(3);

      if (hintRef.current) {
        const show = phase === "idle" && !triggered && charge < 0.02 && sim > INTRO_END + 2500;
        const pulse = 0.38 + 0.62 * (0.5 + 0.5 * Math.sin(sim * 0.0032));
        hintRef.current.style.opacity = show ? String(pulse) : "0";
      }

      if (medalRef.current && reduced && entered) {
        medalRef.current.style.opacity = String(1 - smooth(portal));
      }

      if (veilRef.current && irisRef.current) {
        if (reduced && entered) {
          veilRef.current.style.opacity = String(1 - smooth(portal));
          irisRef.current.style.opacity = "0";
        } else if (entered) {
          const box = frame.getBoundingClientRect();
          const cover = Math.hypot(box.width, box.height) * 0.5 + 36;
          const hole = mix(box.width * 0.16, cover, smooth(portal));
          const mask = `radial-gradient(circle at 50% 50%, transparent ${hole - 10}px, rgba(0,0,0,0.72) ${hole}px, #000 ${hole + 14}px)`;
          veilRef.current.style.maskImage = mask;
          veilRef.current.style.setProperty("-webkit-mask-image", mask);
          irisRef.current.style.width = `${hole * 2}px`;
          irisRef.current.style.height = `${hole * 2}px`;
          irisRef.current.style.opacity = String(Math.sin(clamp(portal, 0, 1) * Math.PI) * 0.95);
        } else {
          veilRef.current.style.maskImage = "none";
          veilRef.current.style.setProperty("-webkit-mask-image", "none");
          irisRef.current.style.opacity = "0";
        }
      }

      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const age = sim - ripples[i].born;
        if (age > 480) {
          ripples[i].el.remove();
          ripples.splice(i, 1);
          continue;
        }
        const t = age / 480;
        const grow = 1 - (1 - t) * (1 - t);
        ripples[i].el.style.opacity = String(Math.pow(1 - t, 1.7));
        ripples[i].el.style.transform = `translate(-50%, -50%) scale(${mix(0.45, 18, grow)})`;
      }

      if (lensOn) {
        // Pass 52: the splash dissolves into the (already mounted) dark login; it is slightly out of focus and sharpens.
        if (veilRef.current) {
          veilRef.current.style.opacity = String(1 - lW);
          veilRef.current.style.visibility = lW >= 0.999 ? "hidden" : "";
        }
        if (lensBlurRef.current) { // SG3: the app arrives slightly out of focus and sharpens (7 px at 540 wide)
          const fw = frame.clientWidth || 390;
          const b = (7 / 540) * fw * (1 - smr(lu, SG_L0, SG_L1 + 0.2));
          const f = lW > 0.001 && b > 1.2 ? `blur(${b.toFixed(2)}px)` : "none"; // below ~1 px the blur is invisible but still costs a full-screen pass
          lensBlurRef.current.style.backdropFilter = f;
          lensBlurRef.current.style.setProperty("-webkit-backdrop-filter", f);
        }
      }

      if (entered && portal >= 1) finish();
      if (lensDone) finish();
    };

    // Build 29 SG3: the arcs + MODE layer for the singularity pass, drawn from the live DOM layout (positions, sizes,
    // rotations, opacities) into a canvas the size of the galaxy canvas. The DOM medallion is hidden meanwhile.
    function drawFg(): HTMLCanvasElement | null {
      try {
        const sky = skyRef.current;
        if (!sky || sky.width < 2) return null;
        if (!fgCanvas) { fgCanvas = document.createElement("canvas"); fgCtx = null; }
        if (fgCanvas.width !== sky.width || fgCanvas.height !== sky.height) { fgCanvas.width = sky.width; fgCanvas.height = sky.height; fgCtx = null; }
        if (!fgCtx) fgCtx = fgCanvas.getContext("2d");
        const ctx = fgCtx;
        if (!ctx) return null;
        const cb = sky.getBoundingClientRect();
        const k = sky.width / Math.max(1, cb.width);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, fgCanvas.width, fgCanvas.height);
        for (let i = 0; i < 3; i += 1) {
          const rig = rigRef.current[i];
          if (!rig) continue;
          const op = parseFloat(rig.style.opacity || "1");
          if (!(op > 0.001)) continue;
          const rb = rig.getBoundingClientRect();
          ctx.save();
          ctx.globalAlpha = Math.min(1, op);
          ctx.translate((rb.left - cb.left + rb.width / 2) * k, (rb.top - cb.top + rb.height / 2) * k);
          ctx.rotate((ringAng[i] * Math.PI) / 180);
          ctx.scale((rb.width * k) / 530.6, (rb.height * k) / 530.6);
          ctx.translate(-(40.7 + 265.3), -(82.7 + 265.3));
          drawRingCanvas(ctx, i);
          ctx.restore();
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        for (const letter of letterRef.current) {
          if (!letter) continue;
          const op = parseFloat(letter.style.opacity || "1");
          if (!(op > 0.001)) continue;
          const lb = letter.getBoundingClientRect();
          const cs = getComputedStyle(letter);
          const size = parseFloat(cs.fontSize) || 16;
          ctx.font = `${cs.fontWeight} ${size * k}px ${cs.fontFamily}`;
          const m = ctx.measureText(letter.textContent || "");
          const asc = m.fontBoundingBoxAscent || size * k * 0.8, desc = m.fontBoundingBoxDescent || size * k * 0.2;
          const top = (lb.top - cb.top) * k, h = lb.height * k;
          ctx.globalAlpha = Math.min(1, op);
          ctx.fillStyle = cs.color || "rgb(226, 206, 166)";
          ctx.fillText(letter.textContent || "", (lb.left - cb.left + lb.width / 2) * k, top + (h - (asc + desc)) / 2 + asc);
        }
        ctx.globalAlpha = 1;
        return fgCanvas;
      } catch {
        return null;
      }
    }

    const loop = (now: number) => {
      if (!alive || paused || document.hidden) return;
      const dt = lastNow ? clamp(now - lastNow, 0, 100) : 16.7; // real time; long frames no longer slow the intro
      lastNow = now;
      apply(dt);
      raf = window.requestAnimationFrame(loop);
    };

    const onVis = () => {
      if (!alive || paused) return;
      window.cancelAnimationFrame(raf);
      if (document.hidden) { stopWaterSwish(); stopWaterRipple(); } // quick stop, no ring-out tail in the background
      if (!document.hidden) {
        lastNow = 0;
        raf = window.requestAnimationFrame(loop);
      }
    };

    frame.addEventListener("pointerdown", onDown as EventListener, { passive: false });
    frame.addEventListener("pointermove", onMove as EventListener, { passive: false });
    frame.addEventListener("pointerup", onUp as EventListener);
    frame.addEventListener("pointercancel", onUp as EventListener);
    document.addEventListener("visibilitychange", onVis);
    if (window.DeviceOrientationEvent && !("requestPermission" in window.DeviceOrientationEvent)) {
      window.addEventListener("deviceorientation", onTilt);
    }

    const api: SplashHandle = {
      pause() {
        paused = true;
        window.cancelAnimationFrame(raf);
      },
      resume() {
        paused = false;
        lastNow = 0;
        raf = window.requestAnimationFrame(loop);
      },
      seek(ms: number) {
        sim = ms;
        portal = 0;
        entered = false;
        charge = 0;
        holding = false;
        introShock = ms >= 2400;
        shockStart = -1;
        apply(0);
      },
      step(dt: number) {
        apply(dt);
      },
      pointer(type, x, y) {
        const event = { clientX: x, clientY: y, pointerId: 1, preventDefault() {} } as PointerEvent;
        if (type === "down") onDown(event);
        else if (type === "move") onMove(event);
        else onUp(event);
      },
      read() {
        return {
          phase: frame.dataset.phase ?? "intro",
          sim,
          portal,
          charge,
          heats: [...heats],
          rings: [0, 1, 2].map((i) => orbitAngle(i, sim) + userAng[i]),
          press: sim < pressUntil ? 1 : 0,
          poke: [...pokeVec],
          webgl: glass.webgl,
          frameMs,
          fps: frameMs > 0 ? 1000 / frameMs : 0,
        };
      },
      benchmark() {
        glass.resize();
        apply(0);
        const n = 40;
        const t0 = performance.now();
        for (let i = 0; i < n; i += 1) {
          apply(0);
          glass.sync?.();
        }
        frameMs = (performance.now() - t0) / n;
        frame.dataset.frameMs = frameMs.toFixed(2);
        frame.dataset.fps = frameMs > 0 ? (1000 / frameMs).toFixed(1) : "0";
        sim = reduced ? INTRO_END : 0;
        portal = 0;
        entered = false;
        charge = 0;
        userAng[0] = userAng[1] = userAng[2] = 0;
        userVel[0] = userVel[1] = userVel[2] = 0;
        introShock = false;
        shockStart = -1;
        apply(0);
        return frameMs;
      },
    };
    window.__splash = api;

    const boot = () => {
      if (!alive) return;
      glass.resize();
      // Launch fix: run the first frame twice. apply() draws the glass before it sets the sphere's intro
      // opacity, so a single first pass painted the (now preloaded) glass sphere at full opacity for a frame.
      apply(0);
      apply(0);
      try {
        startSplashHum(false, 0);
      } catch {
        /* native autoplay can fail */
      }
      frame.dataset.cue = splashCuePhase();
      // Launch fix: the medallion stays hidden until this first fully-set frame (no default-styled ring flash).
      delete frame.dataset.boot;
      signalNativeReadyAfterPaint("splash");
      if (!paused) {
        lastNow = 0;
        raf = window.requestAnimationFrame(loop);
      }
    };
    // Launch fix: don't start the intro until the MODE face is loaded and every splash image is decoded
    // and uploaded, so nothing swaps or pops in mid-intro. Safety cap so a failed asset can't hold the launch.
    const splashFont = (() => {
      try {
        const letter = letterRef.current[0];
        const family = letter ? getComputedStyle(letter).fontFamily : "";
        return family && document.fonts?.load ? document.fonts.load(`300 64px ${family}`, "MODE").then(() => undefined) : Promise.resolve();
      } catch {
        return Promise.resolve();
      }
    })();
    const assets = Promise.all([
      splashFont.catch(() => undefined),
      (glass.ready ?? Promise.resolve()).catch(() => undefined),
    ]).then(() => document.fonts?.ready ?? Promise.resolve());
    const cap = new Promise((resolve) => window.setTimeout(resolve, 3500));
    void Promise.race([assets, cap]).then(() => {
      if (!alive) return;
      raf = window.requestAnimationFrame(boot);
    });

    return () => {
      alive = false;
      paused = true;
      window.cancelAnimationFrame(raf);
      frame.removeEventListener("pointerdown", onDown as EventListener);
      frame.removeEventListener("pointermove", onMove as EventListener);
      frame.removeEventListener("pointerup", onUp as EventListener);
      frame.removeEventListener("pointercancel", onUp as EventListener);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("deviceorientation", onTilt);
      if (window.__splash === api) delete window.__splash;
      glass.dispose();
      haltWaterSwish(); stopWaterRipple();
      haltPokeSound();
      resetSplashHum();
    };
  }, [lab]);

  useEffect(() => {
    releaseRef.current = release;
  }, [release]);

  return (
    <div
      ref={frameRef}
      className="splash-frame"
      data-splash="medallion"
      data-lab={lab ? "1" : "0"}
      data-phase="intro"
      data-boot="pending"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div ref={lensBlurRef} aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
      <div ref={veilRef} className="splash-veil">
        <canvas ref={skyRef} className="splash-sky" aria-hidden />
      </div>
      <div ref={ignitionRef} className="ignition" aria-hidden />
      <div ref={slitRef} className="slit" aria-hidden />
      <div ref={godRef} className="godrays" aria-hidden />
      <div ref={medalRef} className="medallion">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="ring-rig"
            ref={(node) => {
              rigRef.current[index] = node;
            }}
          >
            <div
              className="ring-spin"
              ref={(node) => {
                spinRef.current[index] = node;
              }}
            >
              <RingGraphic radius={index === 0 ? 97 : index === 1 ? 91 : 94} ticks={index === 0} numerals={index === 1} />
            </div>
            <i
              className="ring-flash"
              ref={(node) => {
                flashRef.current[index] = node;
              }}
              aria-hidden
            />
          </div>
        ))}
        <div ref={touchRef} className="ring-touch" aria-hidden>
          <i />
        </div>
        <div ref={shockRef} className="shock" aria-hidden />
        <div ref={sphereRef} className="sphere">
          <div className="sphere-glass">
            <div ref={causticRef} className="caustic" />
            <div ref={specRef} className="spec" />
            <div ref={sweepRef} className="sweep" />
            <div ref={scanRef} className="scan" />
          </div>
          <i className="sphere-rim" aria-hidden />
          <div ref={modeWordRef} className="mode-word" aria-label="MODE">
            {LETTERS.map((letter, index) => (
              <span
                key={letter}
                className="mode-letter"
                ref={(node) => {
                  letterRef.current[index] = node;
                }}
              >
                {letter}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div ref={irisRef} className="iris" aria-hidden />
      <p ref={hintRef} className="enter-hint">
        HOLD TO ENTER
      </p>
      <div ref={rippleLayerRef} className="ripple-layer" aria-hidden />
    </div>
  );
}
