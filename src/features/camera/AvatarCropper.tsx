"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Circular avatar cropper: drag to pan, pinch or slider to zoom (1x–4x), double-tap to reset.
 * The image always covers the circle (no gaps). Output: square JPEG of the circle's area,
 * 512px max (avatars live as data URLs in Firestore; kept well under the 1 MB doc limit).
 */
const MIN = 1;
const MAX = 4;
export const AVATAR_OUT = 512;
const MAX_BYTES = 180_000;

type View = { z: number; x: number; y: number };

export function AvatarCropper({
  src,
  onSave,
  onCancel,
}: {
  src: string;
  onSave: (dataUrl: string) => void;
  onCancel: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [D, setD] = useState(280);
  const [v, setV] = useState<View>({ z: 1, x: 0, y: 0 });
  const vRef = useRef(v);
  vRef.current = v;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; z: number; mid: { x: number; y: number }; vx: number; vy: number } | null>(null);
  const lastTap = useRef(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);

  useEffect(() => {
    const fit = () => setD(Math.round(Math.min(window.innerWidth - 56, window.innerHeight * 0.5, 360)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // Base scale: image's short side fills the circle at z=1.
  const base = img ? D / Math.min(img.naturalWidth, img.naturalHeight) : 1;

  const clamp = useCallback(
    (n: View): View => {
      if (!img) return n;
      const z = Math.min(MAX, Math.max(MIN, n.z));
      const w = img.naturalWidth * base * z;
      const h = img.naturalHeight * base * z;
      const mx = Math.max(0, (w - D) / 2);
      const my = Math.max(0, (h - D) / 2);
      return { z, x: Math.min(mx, Math.max(-mx, n.x)), y: Math.min(my, Math.max(-my, n.y)) };
    },
    [img, base, D],
  );

  const set = (n: View) => setV(clamp(n));

  function onDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = Date.now();
    if (pointers.current.size === 1) {
      if (now - lastTap.current < 300) {
        set({ z: 1, x: 0, y: 0 });
        lastTap.current = 0;
      } else lastTap.current = now;
    }
    startGesture();
  }
  function startGesture() {
    const pts = [...pointers.current.values()];
    const cur = vRef.current;
    if (pts.length >= 2) {
      const [a, b] = pts;
      gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), z: cur.z, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, vx: cur.x, vy: cur.y };
    } else if (pts.length === 1) {
      gesture.current = { dist: 0, z: cur.z, mid: { ...pts[0] }, vx: cur.x, vy: cur.y };
    } else gesture.current = null;
  }
  function onMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const g = gesture.current;
    if (pts.length >= 2 && g.dist > 0) {
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = Math.min(MAX, Math.max(MIN, (g.z * dist) / g.dist));
      const k = z / g.z;
      set({ z, x: g.vx * k + (mid.x - g.mid.x), y: g.vy * k + (mid.y - g.mid.y) });
    } else if (pts.length === 1) {
      set({ z: g.z, x: g.vx + (pts[0].x - g.mid.x), y: g.vy + (pts[0].y - g.mid.y) });
    }
  }
  function onUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    startGesture();
  }
  function onWheel(e: React.WheelEvent) {
    const cur = vRef.current;
    const z = cur.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08);
    const k = Math.min(MAX, Math.max(MIN, z)) / cur.z;
    set({ z, x: cur.x * k, y: cur.y * k });
  }
  function onSlider(z: number) {
    const cur = vRef.current;
    const k = z / cur.z;
    set({ z, x: cur.x * k, y: cur.y * k });
  }

  async function save() {
    if (!img) return;
    setBusy(true);
    const s = base * v.z; // screen px per source px
    const side = D / s; // source px inside the circle
    const sx = img.naturalWidth / 2 - v.x / s - side / 2;
    const sy = img.naturalHeight / 2 - v.y / s - side / 2;
    const out = Math.max(64, Math.min(AVATAR_OUT, Math.round(side)));
    const c = document.createElement("canvas");
    c.width = out;
    c.height = out;
    const ctx = c.getContext("2d");
    if (!ctx) return onCancel();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    let q = 0.86;
    let url = c.toDataURL("image/jpeg", q);
    while (url.length * 0.75 > MAX_BYTES && q > 0.4) {
      q -= 0.08;
      url = c.toDataURL("image/jpeg", q);
    }
    setBusy(false);
    onSave(url);
  }

  const w = img ? img.naturalWidth * base * v.z : D;
  const h = img ? img.naturalHeight * base * v.z : D;

  return (
    <div className="avatar-cropper fixed inset-0 z-[90] flex overflow-hidden flex-col items-center justify-center bg-[#07060a]" data-avatar-cropper="">
      <p className="mb-2 text-[10px] uppercase tracking-[0.4em] text-[color:var(--mode-gold)]">Portrait</p>
      <h2 className="mb-1 font-serif text-2xl text-[#f3ead2]">Frame your bubble</h2>
      <p className="mb-6 text-[12px] text-[#a79f8c]">Drag to move · pinch to zoom · double-tap to reset</p>
      <div
        className="relative touch-none select-none overflow-hidden rounded-[28px]"
        style={{ width: D + 80, height: D + 80 }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        data-crop-stage=""
      >
        {img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{ width: w, height: h, transform: `translate(calc(-50% + ${v.x}px), calc(-50% + ${v.y}px))` }}
          />
        )}
        {/* darkened outside + circular window */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: `radial-gradient(circle at center, transparent ${D / 2}px, rgba(7,6,10,0.78) ${D / 2 + 1}px)` }}
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full"
          style={{
            width: D,
            height: D,
            transform: "translate(-50%,-50%)",
            boxShadow: "0 0 0 2px var(--mode-gold), 0 0 24px 2px color-mix(in srgb, var(--mode-gold) 35%, transparent), inset 0 0 18px color-mix(in srgb, var(--mode-gold) 18%, transparent)",
          }}
        />
      </div>
      <div className="mt-6 flex w-[78%] max-w-[340px] items-center gap-3">
        <span className="text-[11px] text-[#a79f8c]">1×</span>
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={0.01}
          value={v.z}
          onChange={(e) => onSlider(Number(e.target.value))}
          aria-label="Zoom"
          className="flex-1 accent-[var(--mode-gold)]"
          data-crop-zoom=""
        />
        <span className="text-[11px] text-[#a79f8c]">4×</span>
      </div>
      <div className="mt-8 flex w-[78%] max-w-[340px] gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-full border border-[#3a3326] py-3 text-[11px] uppercase tracking-[0.28em] text-[#d8cfb8]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!img || busy}
          onClick={() => void save()}
          className="flex-1 rounded-full bg-[color:var(--mode-gold)] py-3 text-[11px] uppercase tracking-[0.28em] text-[#0b0a0e] disabled:opacity-50"
        >
          Save
        </button>
      </div>
    </div>
  );
}
