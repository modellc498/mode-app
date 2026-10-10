"use client";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { useEffect, useRef, useState } from "react";
import { GENESIS_FACE_SRC } from "@/components/genesis/lockup";
import { GENESIS_NAME } from "@/lib/genesis/persona";
import { cn } from "@/lib/utils";

export type GenesisFaceState = "idle" | "listening" | "thinking" | "speaking" | "success";

const STATES: readonly GenesisFaceState[] = ["idle", "listening", "thinking", "speaking", "success"];

const LABELS: Record<GenesisFaceState, string> = {
  idle: "Genesis is present",
  listening: "Genesis is listening",
  thinking: "Genesis is reading with Fashion Sense",
  speaking: "Genesis is responding",
  success: "Genesis finished the reading",
};

/** Warp intensity. Thinking pulls the galaxy through the visage hardest. */
const PROFILES: Record<GenesisFaceState, { amp: number; speed: number; glow: number }> = {
  idle: { amp: 0.46, speed: 0.34, glow: 0.42 },
  listening: { amp: 0.74, speed: 0.58, glow: 0.64 },
  thinking: { amp: 1.28, speed: 1.12, glow: 1 },
  speaking: { amp: 0.96, speed: 0.88, glow: 0.8 },
  success: { amp: 0.4, speed: 0.24, glow: 0.95 },
};

/** How much galaxy shows through the glass. Kept well under 1 so the face always reads. */
const THROUGH: Record<GenesisFaceState, number> = {
  idle: 0.24,
  listening: 0.32,
  thinking: 0.5,
  speaking: 0.4,
  success: 0.16,
};

/**
 * Landmarks of the Genesis plate (purple/teal liquid-metal head, gold circuitry,
 * Oct 9 2026; 1024x572 source), normalised to the plate. Measured by hand.
 */
const PLATE = {
  cx: 0.5,
  cy: 0.446,
  rx: 0.168,
  ry: 0.41,
  eyeY: 0.434,
  eyeL: 0.418,
  eyeR: 0.581,
  noseY: 0.603,
  mouthY: 0.708,
  sparkX: 0.5,
  sparkY: 0.215,
} as const;
/**
 * The plate source is 1024x572, shipped Lanczos-upscaled 2x (2048x1144) with a light
 * unsharp mask. The view canvas never exceeds this many pixels per shipped-plate pixel
 * (3x the original): beyond that is only blur, so CSS scales the last bit.
 */
const MAX_UPSCALE = 1.5;

/** Face height as a share of the frame height (stage/viewfinder vs round badge). */
const FILL = { stage: 0.66, badge: 0.86 } as const;
/**
 * The galaxy warp is a JS pixel loop, so its grid stops at 1600px on the long
 * edge — still at or above the locked 1280×720 plate, never a ~320px bitmap.
 * The on-screen canvas is separate and goes up to 4K; when it is larger than
 * the warp grid it receives one high-quality blit (smoothing on that blit only).
 */
const PAINT_MAX_EDGE = 1600;
const VIEW_MAX_EDGE = 3840;
const MOBILE_VIEW_MAX_EDGE = 2400;
const PAINT_INTERVAL_MS = 1000 / 30;

type Rgb = { r: number; g: number; b: number };

/** Face landmarks in canvas pixels for the current crop. */
type Layout = {
  fx: number;
  fy: number;
  frx: number;
  fry: number;
  eyeY: number;
  eyeLX: number;
  eyeRX: number;
  eyeRx: number;
  eyeRy: number;
  noseY: number;
  mouthY: number;
  sparkX: number;
  sparkY: number;
};

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleInto(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, out: Rgb) {
  if (x < 0) x = 0;
  else if (x > w - 1) x = w - 1;
  if (y < 0) y = 0;
  else if (y > h - 1) y = h - 1;
  const x0 = x | 0;
  const y0 = y | 0;
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const tx = x - x0;
  const ty = y - y0;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;
  out.r = data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
  out.g = data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
  out.b = data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
}

type PaintState = {
  src: ImageData;
  nebula: ImageData;
  out: ImageData;
  layout: Layout;
  time: number;
  amp: number;
  glow: number;
  bloom: number;
  state: GenesisFaceState;
};

const warpRgb: Rgb = { r: 0, g: 0, b: 0 };
const lensRgb: Rgb = { r: 0, g: 0, b: 0 };
const fringeRgb: Rgb = { r: 0, g: 0, b: 0 };

/**
 * Paints one frame at the canvas' own aspect (no CSS stretch). Pixels outside the face
 * are copied 1:1 from the plate; inside the face the galaxy is lensed through the glass
 * with the eyes, nose and mouth held so the visage always reads as the locked plate.
 * Head sway / lean is done with a CSS 3D transform, not by resampling the whole frame.
 */
function paintFrame(frame: PaintState) {
  const { src, nebula, out, layout: L, time: t, amp, glow, bloom, state } = frame;
  const data = src.data;
  const w = src.width;
  const h = src.height;
  const nd = nebula.data;
  const nw = nebula.width;
  const nh = nebula.height;
  const dst = out.data;
  const speed = PROFILES[state].speed;
  const flow = t * speed;
  const disp = amp * L.frx * 0.02; // gold circuitry smears past ~0.02
  const strength = THROUGH[state];
  const streakPow = state === "thinking" ? 0.8 : 1.15;
  const veinGain = (0.3 + glow) * 18 * (state === "thinking" ? 1.25 : 1);
  const twinkle = 0.55 + 0.45 * Math.sin(t * (state === "thinking" ? 5.5 : 2.1));
  const sparkGain = twinkle * (0.45 + glow) * 70;
  const sparkRx = L.frx * 0.09;
  const sparkRy = L.fry * 0.06;
  const sparkBoxX = sparkRx * 5;
  const sparkBoxY = sparkRy * 5;
  const shearK = Math.sin(flow * 0.65) * (0.35 + amp * 0.4) * 0.12;
  const speakingNow = state === "speaking";
  const yTop = Math.max(0, Math.floor(L.fy - L.fry * 1.12));
  const yBot = Math.min(h, Math.ceil(L.fy + L.fry * 1.12));
  const xLeft = Math.max(0, Math.floor(L.fx - L.frx * 1.12));
  const xRight = Math.min(w, Math.ceil(L.fx + L.frx * 1.12));

  // Outside the glass the locked plate is copied 1:1 — no resample, no melt.
  dst.set(data);

  for (let y = yTop; y < yBot; y++) {
    const dy = (y - L.fy) / L.fry;
    const nearSparkY = Math.abs(y - L.sparkY) < sparkBoxY;
    for (let x = xLeft; x < xRight; x++) {
      const o = (y * w + x) * 4;
      let rr = data[o];
      let gg = data[o + 1];
      let bb = data[o + 2];
      let r = 2;

      {
        const dx = (x - L.fx) / L.frx;
        r = Math.sqrt(dx * dx + dy * dy);
        if (r < 1.1) {
          const inside = smoothstep(1.06, 0.62, r);
          const eL = Math.hypot((x - L.eyeLX) / L.eyeRx, (y - L.eyeY) / L.eyeRy);
          const eR = Math.hypot((x - L.eyeRX) / L.eyeRx, (y - L.eyeY) / L.eyeRy);
          const nose = Math.hypot(dx / 0.2, (y - L.noseY) / (L.fry * 0.16));
          const mouth = Math.hypot(dx / 0.42, (y - L.mouthY) / (L.fry * 0.09));
          const keep = Math.max(
            smoothstep(1.5, 0.6, Math.min(eL, eR)),
            smoothstep(1.4, 0.5, nose),
            smoothstep(1.4, 0.5, mouth) * (speakingNow ? 0.7 : 1),
          );
          const glass = inside * (1 - keep * 0.92);

          if (glass > 0.01) {
            // Liquid glass: a gentle, face-scaled ripple - never a melt.
            const wx = x + Math.sin(dy * 4.2 + flow) * disp * glass;
            const wy = y + Math.cos(dx * 4.8 - flow * 0.8) * disp * 0.75 * glass;
            sampleInto(data, w, h, wx, wy, warpRgb);
            rr = warpRgb.r;
            gg = warpRgb.g;
            bb = warpRgb.b;

            // Galaxy bending through the visage, pulled from the plate's own nebula strips.
            const bend = Math.sin(dy * 3.4 + flow * 1.7) * 0.16 * amp + Math.sin(dx * 2.8 - flow * 1.15) * 0.07 * amp;
            let gu = flow * 0.08 + dx * shearK + bend * 0.45 - dx * 0.06;
            gu -= Math.floor(gu);
            let gv = 0.08 + ((dy + 1) * 0.5 + bend) * 0.84;
            gv -= Math.floor(gv);
            const nu = (Math.sin(flow * 0.55 + dy * 2.2) > 0 ? gu * 0.26 : 1 - gu * 0.26) * (nw - 1);
            const nv = gv * (nh - 1);
            sampleInto(nd, nw, nh, nu + 1.2, nv, fringeRgb);
            sampleInto(nd, nw, nh, nu, nv + Math.sin(dx * 9 + flow * 2) * 2.4, lensRgb);
            const streaks = Math.pow(0.5 + 0.5 * Math.sin(dx * 5.2 + dy * 2.6 + flow * 1.35), streakPow);
            const speak = speakingNow ? 0.75 + 0.25 * (0.5 + 0.5 * Math.sin(dy * 6 - flow * 2.4)) : 1;
            const through = glass * streaks * strength * speak * (0.75 + 0.25 * Math.min(1, amp));
            const sR = 255 - ((255 - rr) * (255 - fringeRgb.r)) / 255;
            const sG = 255 - ((255 - gg) * (255 - lensRgb.g)) / 255;
            const sB = 255 - ((255 - bb) * (255 - lensRgb.b)) / 255;
            rr += (sR - rr) * through;
            gg += (sG - gg) * through;
            bb += (sB - bb) * through;
          }
        }
      }

      // Gold circuitry warms up with Genesis' glow (warm pixels only: purple metal stays purple).
      if (rr > gg && gg > bb && rr > 90) {
        const vein = ((rr - gg) / 255) * veinGain;
        rr += vein;
        gg += vein * 0.35;
        bb += vein * 0.15;
      }

      // Forehead singularity spark.
      if (nearSparkY && Math.abs(x - L.sparkX) < sparkBoxX) {
        const s = Math.exp(-Math.hypot((x - L.sparkX) / sparkRx, (y - L.sparkY) / sparkRy) * 1.4) * sparkGain;
        rr += s * 0.7;
        gg += s * 0.45;
        bb += s;
      }

      if (bloom > 0 && r < 1) {
        const lift = bloom * (1 - r) * 46;
        rr += lift * 1.05;
        gg += lift * 0.75;
        bb += lift * 0.9;
      }

      dst[o] = rr > 255 ? 255 : rr;
      dst[o + 1] = gg > 255 ? 255 : gg;
      dst[o + 2] = bb > 255 ? 255 : bb;
      dst[o + 3] = 255;
    }
  }
}

/** Cover-crop the plate around the face so it fits a frame of the given aspect, unstretched. */
function cropFor(imgW: number, imgH: number, aspect: number, fill: number) {
  const faceH = PLATE.ry * 2 * imgH;
  let ch = faceH / fill;
  let cw = ch * aspect;
  if (cw > imgW) {
    cw = imgW;
    ch = cw / aspect;
  }
  if (ch > imgH) {
    ch = imgH;
    cw = ch * aspect;
  }
  const sx = Math.min(Math.max(0, PLATE.cx * imgW - cw / 2), imgW - cw);
  const sy = Math.min(Math.max(0, PLATE.cy * imgH - ch / 2), imgH - ch);
  return { sx, sy, sw: cw, sh: ch };
}

/**
 * View canvas is the bitmap the screen shows (retina, up to 4K on a large frame).
 * Paint grid is what the warp loops over: at least the locked-plate crop, so the
 * JPEG is never thrown away and stretched, and at most PAINT_MAX_EDGE so the
 * face stays interactive. A larger view is one crisp blit, not a CSS upscale
 * of a tiny canvas.
 */
function resolveBuffers(cssW: number, cssH: number, cropW: number, cropH: number) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const cssLong = Math.max(cssW, cssH);
  let density = Math.min(4, dpr);
  // Stage-sized frames (the Fashion Sense viewfinder) paint at 3–4× so a ~430px
  // phone column is a 4K-class bitmap downscaled, not a 1× JPEG blown up.
  // Badges stay at devicePixelRatio. Large frames keep climbing to the 4K cap.
  if (cssLong >= 240) density = Math.max(density, 3);
  if (cssLong >= 480) density = Math.max(density, 4);
  // Phones (WKWebView): cap density and edge so a full-screen stage is not a
  // ~6M-pixel canvas re-blitted 30×/s (WebContent memory / jetsam risk).
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const maxEdge = coarse ? MOBILE_VIEW_MAX_EDGE : VIEW_MAX_EDGE;
  if (coarse) density = Math.min(density, 3);
  let viewW = Math.max(2, Math.round(cssW * density));
  let viewH = Math.max(2, Math.round(cssH * density));
  const viewLong = Math.max(viewW, viewH);
  if (viewLong > maxEdge) {
    const fit = maxEdge / viewLong;
    viewW = Math.max(2, Math.round(viewW * fit));
    viewH = Math.max(2, Math.round(viewH * fit));
  }
  const upscale = Math.max(viewW / cropW, viewH / cropH);
  if (upscale > MAX_UPSCALE) {
    const fit = MAX_UPSCALE / upscale;
    viewW = Math.max(2, Math.round(viewW * fit));
    viewH = Math.max(2, Math.round(viewH * fit));
  }
  let paintW = Math.max(viewW, Math.round(cropW));
  let paintH = Math.max(viewH, Math.round(cropH));
  const paintLong = Math.max(paintW, paintH);
  if (paintLong > PAINT_MAX_EDGE) {
    const fit = PAINT_MAX_EDGE / paintLong;
    paintW = Math.max(2, Math.round(paintW * fit));
    paintH = Math.max(2, Math.round(paintH * fit));
  }
  return { viewW, viewH, paintW, paintH };
}

function layoutFor(crop: { sx: number; sy: number; sw: number; sh: number }, imgW: number, imgH: number, cw: number, ch: number): Layout {
  const k = cw / crop.sw; // crop shares the canvas aspect, so ch / crop.sh matches within rounding
  const ky = ch / crop.sh;
  const px = (u: number) => (u * imgW - crop.sx) * k;
  const py = (v: number) => (v * imgH - crop.sy) * ky;
  const frx = PLATE.rx * imgW * k;
  const fry = PLATE.ry * imgH * k;
  return {
    fx: px(PLATE.cx),
    fy: py(PLATE.cy),
    frx,
    fry,
    eyeY: py(PLATE.eyeY),
    eyeLX: px(PLATE.eyeL),
    eyeRX: px(PLATE.eyeR),
    eyeRx: frx * 0.26,
    eyeRy: fry * 0.085,
    noseY: py(PLATE.noseY),
    mouthY: py(PLATE.mouthY),
    sparkX: px(PLATE.sparkX),
    sparkY: py(PLATE.sparkY),
  };
}

export function useGenesisQueryOverride(): GenesisFaceState | null {
  const [override, setOverride] = useState<GenesisFaceState | null>(null);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("genesis");
    if (value && (STATES as readonly string[]).includes(value)) {
      setOverride(value as GenesisFaceState);
    }
  }, []);
  return override;
}

/** Genesis UI off (src/lib/feature-flags.ts): no face anywhere. */
export function GenesisFace(props: Parameters<typeof GenesisFaceLive>[0]) {
  return GENESIS_UI_ENABLED ? <GenesisFaceLive {...props} /> : null;
}

function GenesisFaceLive({
  state = "idle",
  size = "stage",
  className,
  level,
}: {
  state?: GenesisFaceState;
  size?: "stage" | "badge";
  className?: string;
  /** Live voice level 0..1 (her output while speaking, your mic while listening). Read every frame. */
  level?: { current: number };
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const levelRef = useRef(level);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = rootRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    let dead = false;
    let raf = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };
    let img: HTMLImageElement | null = null;
    let nebula: ImageData | null = null;
    let src: ImageData | null = null;
    let out: ImageData | null = null;
    let layout: Layout | null = null;
    let ctx: CanvasRenderingContext2D | null = null;
    let paintCanvas: HTMLCanvasElement | null = null;
    let paintCtx: CanvasRenderingContext2D | null = null;
    let amp = PROFILES.idle.amp;
    let glow = PROFILES.idle.glow;
    let bloom = 0;
    let lastState: GenesisFaceState = stateRef.current;
    let time = 0;
    let last = performance.now();
    let lastPaint = -Infinity;
    let boxW = 0;
    let boxH = 0;

    const onPointer = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      lean.tx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
      lean.ty = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
    };
    const onLeave = () => {
      lean.tx = 0;
      lean.ty = 0;
    };

    el.addEventListener("pointermove", onPointer);
    el.addEventListener("pointerdown", onPointer);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointercancel", onLeave);
    el.addEventListener("pointerup", onLeave);

    const paint = () => {
      if (!src || !out || !ctx || !layout || !nebula || !paintCtx || !paintCanvas) return;
      paintFrame({
        src,
        nebula,
        out,
        layout,
        time,
        amp: reduced.matches ? 0 : amp,
        glow,
        bloom,
        state: lastState,
      });
      if (canvas.width === paintCanvas.width && canvas.height === paintCanvas.height) {
        ctx.putImageData(out, 0, 0);
        return;
      }
      paintCtx.putImageData(out, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(paintCanvas, 0, 0, canvas.width, canvas.height);
    };

    /** (Re)build the plate crop at the frame's real aspect and pixel density. */
    const setup = () => {
      if (dead || !img) return;
      const rect = el.getBoundingClientRect();
      const cssW = rect.width || el.clientWidth;
      const cssH = rect.height || el.clientHeight;
      if (cssW < 2 || cssH < 2) return;
      if (Math.abs(cssW - boxW) < 0.5 && Math.abs(cssH - boxH) < 0.5 && src) return;
      boxW = cssW;
      boxH = cssH;
      const crop = cropFor(img.naturalWidth, img.naturalHeight, cssW / cssH, FILL[size]);
      const buffers = resolveBuffers(cssW, cssH, crop.sw, crop.sh);
      const off = document.createElement("canvas");
      off.width = buffers.paintW;
      off.height = buffers.paintH;
      const offCtx = off.getContext("2d", { willReadFrequently: true });
      const view = canvas.getContext("2d", { alpha: false });
      if (!offCtx || !view) throw new Error("context");
      // One high-quality scale from the locked plate into the paint grid. The
      // warp then samples that grid 1:1; smoothing stays off until a final blit.
      offCtx.imageSmoothingEnabled = true;
      offCtx.imageSmoothingQuality = "high";
      offCtx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, buffers.paintW, buffers.paintH);
      src = offCtx.getImageData(0, 0, buffers.paintW, buffers.paintH);
      layout = layoutFor(crop, img.naturalWidth, img.naturalHeight, buffers.paintW, buffers.paintH);
      paintCanvas = off;
      paintCtx = offCtx;
      canvas.width = buffers.viewW;
      canvas.height = buffers.viewH;
      ctx = view;
      out = offCtx.createImageData(buffers.paintW, buffers.paintH);
      paint();
    };

    const tick = (now: number) => {
      if (dead || !src || !out || !ctx) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!reduced.matches) time += dt;

      const next = stateRef.current;
      if (next !== lastState) {
        if (next === "success") bloom = 1;
        lastState = next;
      }
      const profile = PROFILES[next];
      const follow = Math.min(1, dt * 3.2);
      const voiceLevel = Math.max(0, Math.min(1, levelRef.current?.current ?? 0));
      const voiceAmp = next === "speaking" ? voiceLevel * 0.55 : next === "listening" ? voiceLevel * 0.3 : 0;
      amp += (profile.amp + voiceAmp - amp) * Math.min(1, follow * (voiceAmp ? 3 : 1));
      glow += (profile.glow - glow) * follow;
      bloom = next === "success" ? Math.max(0.28, bloom - dt * 0.42) : Math.max(0, bloom - dt * 0.9);

      const sway = reduced.matches ? 0 : Math.sin(time * 0.38) * 0.32;
      const leanGain = next === "listening" ? 1.4 : 1;
      lean.x += (lean.tx * leanGain - lean.x) * Math.min(1, dt * 6);
      lean.y += (lean.ty * leanGain - lean.y) * Math.min(1, dt * 6);
      const visualX = lean.x * 0.8 + sway * (1 - Math.min(1, Math.abs(lean.x)));
      const speak =
        next === "speaking"
          ? voiceLevel > 0.02
            ? 0.8 + 0.5 * voiceLevel
            : 0.84 + 0.16 * Math.sin(time * 7.2)
          : 1 + (next === "listening" ? voiceLevel * 0.25 : 0);

      if (now - lastPaint >= PAINT_INTERVAL_MS) {
        lastPaint = now;
        paint();
      }

      el.style.setProperty("--lean-x", (reduced.matches ? 0 : visualX).toFixed(3));
      el.style.setProperty("--lean-y", (reduced.matches ? 0 : lean.y).toFixed(3));
      el.style.setProperty("--glow", String(Math.min(1.15, glow * speak + bloom * 0.4)));

      if (!reduced.matches && !document.hidden) raf = requestAnimationFrame(tick);
    };

    const resume = () => {
      if (dead || !src) return;
      if (reduced.matches || document.hidden) {
        paint();
        return;
      }
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(() => {
      try {
        setup();
      } catch {
        if (!dead) setFailed(true);
      }
    });

    const load = async () => {
      try {
        const image = new Image();
        image.decoding = "async";
        image.src = GENESIS_FACE_SRC;
        await new Promise<void>((resolve, reject) => {
          if (image.complete && image.naturalWidth > 0) {
            resolve();
            return;
          }
          image.onload = () => resolve();
          image.onerror = () => reject(new Error("face"));
        });
        if (dead) return;
        img = image;
        // Full-plate galaxy sample so the bend through the glass is not a 256px smear.
        const nw = image.naturalWidth;
        const nh = image.naturalHeight;
        const nebCanvas = document.createElement("canvas");
        nebCanvas.width = nw;
        nebCanvas.height = nh;
        const nebCtx = nebCanvas.getContext("2d", { willReadFrequently: true });
        if (!nebCtx) throw new Error("context");
        nebCtx.drawImage(image, 0, 0, nw, nh);
        nebula = nebCtx.getImageData(0, 0, nw, nh);
        setup();
        resize.observe(el);
        setReady(true);
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } catch {
        if (!dead) setFailed(true);
      }
    };

    document.addEventListener("visibilitychange", resume);
    reduced.addEventListener("change", resume);
    void load();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      resize.disconnect();
      el.removeEventListener("pointermove", onPointer);
      el.removeEventListener("pointerdown", onPointer);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointercancel", onLeave);
      el.removeEventListener("pointerup", onLeave);
      document.removeEventListener("visibilitychange", resume);
      reduced.removeEventListener("change", resume);
    };
  }, [size]);

  return (
    <div
      ref={rootRef}
      className={cn("genesis-face", `is-${state}`, size === "badge" && "is-badge", ready && "is-ready", className)}
      data-state={state}
      role="img"
      aria-label={LABELS[state]}
    >
      <canvas ref={canvasRef} aria-hidden />
      <span className="genesis-face-veil" aria-hidden />
      {failed && <span className="genesis-face-fallback">{GENESIS_NAME}</span>}
    </div>
  );
}
