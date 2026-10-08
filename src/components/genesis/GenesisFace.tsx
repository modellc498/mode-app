"use client";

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

type Visage = { cx: number; cy: number; rx: number; ry: number };

const DEFAULT_VISAGE: Visage = { cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.38 };

type Rgb = { r: number; g: number; b: number };

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function measureVisage(image: ImageData): Visage {
  const { data, width, height } = image;
  const boxes: Visage[] = [];
  for (const lumCut of [128, 96, 72]) {
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let n = 0;
    const x0 = Math.floor(width * 0.18);
    const x1 = Math.floor(width * 0.82);
    const y0 = Math.floor(height * 0.06);
    const y1 = Math.floor(height * 0.94);
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * width + x) * 4;
        const lum = data[i] * 0.25 + data[i + 1] * 0.5 + data[i + 2] * 0.25;
        if (lum < lumCut) continue;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        n++;
      }
    }
    if (n < 40) continue;
    const rx = (maxX - minX) / 2 / width;
    const ry = (maxY - minY) / 2 / height;
    if (rx < 0.08 || ry < 0.12 || rx > 0.42 || ry > 0.49) continue;
    boxes.push({
      cx: (minX + maxX) / 2 / width,
      cy: (minY + maxY) / 2 / height,
      rx: rx * 0.96,
      ry: ry * 0.96,
    });
    break;
  }
  return boxes[0] ?? DEFAULT_VISAGE;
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
  out: ImageData;
  visage: Visage;
  time: number;
  amp: number;
  glow: number;
  bloom: number;
  leanX: number;
  leanY: number;
  state: GenesisFaceState;
};

const baseRgb: Rgb = { r: 0, g: 0, b: 0 };
const lensRgb: Rgb = { r: 0, g: 0, b: 0 };
const fringeRgb: Rgb = { r: 0, g: 0, b: 0 };

function paintFrame(frame: PaintState) {
  const { src, out, visage, time: t, amp, glow, bloom, leanX, leanY, state } = frame;
  const data = src.data;
  const w = src.width;
  const h = src.height;
  const dst = out.data;
  const { cx, cy, rx, ry } = visage;
  const turn = Math.sin(t * 0.22) * 0.018 * (0.65 + amp * 0.4) + leanX * 0.02;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const panU = Math.sin(t * 0.17) * 0.006 + leanX * 0.012;
  const panV = Math.cos(t * 0.14) * 0.005 + leanY * 0.01;
  const speed = PROFILES[state].speed;
  const eyeY = cy - ry * 0.08;
  const eyeSpread = rx * 0.34;
  const eyeRx = rx * 0.2;
  const eyeRy = ry * 0.11;
  const mouthY = cy + ry * 0.36;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const du = u - cx;
      const dv = v - cy;
      const ru = du * cos - dv * sin + cx + panU;
      const rv = du * sin + dv * cos + cy + panV;
      sampleInto(data, w, h, ru * w, rv * h, baseRgb);

      const nx = du / rx;
      const ny = dv / ry;
      const r = Math.hypot(nx, ny);
      let rr = baseRgb.r;
      let gg = baseRgb.g;
      let bb = baseRgb.b;

      if (r < 1.35) {
        const inside = smoothstep(1.22, 0.28, r);
        const eyeL = Math.hypot((u - (cx - eyeSpread)) / eyeRx, (v - eyeY) / eyeRy);
        const eyeR = Math.hypot((u - (cx + eyeSpread)) / eyeRx, (v - eyeY) / eyeRy);
        const eyeKeep = Math.max(smoothstep(1.15, 0.2, eyeL), smoothstep(1.15, 0.2, eyeR));
        const mouth = Math.hypot((u - cx) / (rx * 0.42), (v - mouthY) / (ry * 0.16));
        const glass = inside * (1 - Math.min(0.94, eyeKeep * 0.92));
        const flow = t * speed;
        const bend = Math.sin(v * 22 + flow * 1.7) * 0.16 * amp + Math.sin(u * 18 - flow * 1.15) * 0.07 * amp;
        const shear = (u - cx) * Math.sin(flow * 0.65) * (0.35 + amp * 0.4);
        let gu = flow * 0.08 + shear + bend * 0.45 + (0.5 - u) * 0.2;
        gu -= Math.floor(gu);
        let gv = 0.08 + (v + bend) * 0.84;
        gv -= Math.floor(gv);
        const nebulaU = (Math.sin(flow * 0.55 + v * 6) > 0 ? gu * 0.28 : 1 - gu * 0.28) * w;
        const nebulaV = gv * h;
        sampleInto(data, w, h, nebulaU + 2.2, nebulaV, fringeRgb);
        sampleInto(data, w, h, nebulaU, nebulaV + Math.sin(u * 30 + flow * 2) * 6, lensRgb);
        const warpedX = (ru + Math.sin(rv * 14 + flow) * 0.012 * amp * glass) * w;
        const warpedY = (rv + Math.cos(ru * 16 - flow * 0.8) * 0.01 * amp * glass) * h;
        sampleInto(data, w, h, warpedX, warpedY, baseRgb);
        rr = baseRgb.r;
        gg = baseRgb.g;
        bb = baseRgb.b;
        const streaks = Math.pow(0.5 + 0.5 * Math.sin(u * 30 + v * 14 + flow * 1.35), state === "thinking" ? 0.42 : 0.85);
        const speak = state === "speaking" ? 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(mouth * 7 - flow * 2.4)) : 1;
        const strength =
          state === "thinking" ? 0.92 : state === "speaking" ? 0.74 : state === "listening" ? 0.58 : state === "success" ? 0.28 : 0.4;
        const through = glass * streaks * strength * speak * (0.75 + 0.25 * Math.min(1, amp));
        const screenR = 255 - ((255 - rr) * (255 - fringeRgb.r)) / 255;
        const screenG = 255 - ((255 - gg) * (255 - lensRgb.g)) / 255;
        const screenB = 255 - ((255 - bb) * (255 - lensRgb.b)) / 255;
        rr = rr * (1 - through) + screenR * through;
        gg = gg * (1 - through) + screenG * through;
        bb = bb * (1 - through) + screenB * through;
      }

      const warm = rr > gg && rr > 90 ? (rr - gg) / 255 : 0;
      const vein = warm * (0.35 + glow) * 28 * (state === "thinking" ? 1.35 : 1);
      const star = Math.exp(
        -Math.hypot((u - cx) / (rx * 0.07), (v - (cy - ry * 0.46)) / (ry * 0.055)) * 1.4,
      );
      const twinkle = 0.55 + 0.45 * Math.sin(t * (state === "thinking" ? 5.5 : 2.1));
      const starGlow = star * twinkle * (0.45 + glow) * 70;
      const lift = bloom * (1 - Math.min(1, r)) * 46;
      const o = (y * w + x) * 4;
      dst[o] = Math.min(255, rr + vein + starGlow * 0.7 + lift * 1.05);
      dst[o + 1] = Math.min(255, gg + vein * 0.35 + starGlow * 0.45 + lift * 0.75);
      dst[o + 2] = Math.min(255, bb + vein * 0.15 + starGlow + lift * 0.9);
      dst[o + 3] = 255;
    }
  }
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

export function GenesisFace({
  state = "idle",
  size = "stage",
  className,
}: {
  state?: GenesisFaceState;
  size?: "stage" | "badge";
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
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
    let src: ImageData | null = null;
    let out: ImageData | null = null;
    let ctx: CanvasRenderingContext2D | null = null;
    let visage = DEFAULT_VISAGE;
    let amp = PROFILES.idle.amp;
    let glow = PROFILES.idle.glow;
    let bloom = 0;
    let lastState: GenesisFaceState = stateRef.current;
    let time = 0;
    let last = performance.now();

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
      amp += (profile.amp - amp) * follow;
      glow += (profile.glow - glow) * follow;
      bloom = next === "success" ? Math.max(0.28, bloom - dt * 0.42) : Math.max(0, bloom - dt * 0.9);

      const sway = reduced.matches ? 0 : Math.sin(time * 0.38) * 0.32;
      const leanGain = next === "listening" ? 1.4 : 1;
      lean.x += (lean.tx * leanGain - lean.x) * Math.min(1, dt * 6);
      lean.y += (lean.ty * leanGain - lean.y) * Math.min(1, dt * 6);
      const visualX = lean.x * 0.8 + sway * (1 - Math.min(1, Math.abs(lean.x)));
      const speak = next === "speaking" ? 0.84 + 0.16 * Math.sin(time * 7.2) : 1;

      if (!reduced.matches || out.data[3] === 0) {
        paintFrame({
          src,
          out,
          visage,
          time,
          amp: reduced.matches ? 0 : amp,
          glow,
          bloom,
          leanX: reduced.matches ? 0 : visualX,
          leanY: reduced.matches ? 0 : lean.y,
          state: next,
        });
        ctx.putImageData(out, 0, 0);
      }

      el.style.setProperty("--lean-x", visualX.toFixed(3));
      el.style.setProperty("--lean-y", lean.y.toFixed(3));
      el.style.setProperty("--glow", String(Math.min(1.15, glow * speak + bloom * 0.4)));

      if (!reduced.matches && !document.hidden) raf = requestAnimationFrame(tick);
    };

    const resume = () => {
      if (dead || !src || reduced.matches || document.hidden) return;
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const load = async () => {
      try {
        const img = new Image();
        img.src = GENESIS_FACE_SRC;
        await new Promise<void>((resolve, reject) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("face"));
        });
        if (dead) return;
        const sw = 320;
        const sh = Math.max(1, Math.round(sw * (img.naturalHeight / img.naturalWidth)));
        const off = document.createElement("canvas");
        off.width = sw;
        off.height = sh;
        const offCtx = off.getContext("2d", { willReadFrequently: true });
        const view = canvas.getContext("2d", { alpha: false, desynchronized: true });
        if (!offCtx || !view) throw new Error("context");
        offCtx.drawImage(img, 0, 0, sw, sh);
        src = offCtx.getImageData(0, 0, sw, sh);
        visage = measureVisage(src);
        canvas.width = sw;
        canvas.height = sh;
        ctx = view;
        out = view.createImageData(sw, sh);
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
      el.removeEventListener("pointermove", onPointer);
      el.removeEventListener("pointerdown", onPointer);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointercancel", onLeave);
      el.removeEventListener("pointerup", onLeave);
      document.removeEventListener("visibilitychange", resume);
      reduced.removeEventListener("change", resume);
    };
  }, []);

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
