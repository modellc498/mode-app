"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppNav } from "@/contexts/app-nav-context";
import { shiftHaptic } from "@/lib/haptics";
import {
  HIDDEN_MENU_EVENT,
  HOLD_RING_DELAY_MS,
  HOLD_SLOP_PX,
  HOLD_TO_REVEAL_MS,
  SWIPE_MAX_MS,
  SWIPE_MIN_PX,
  SWIPE_RATIO,
  SWIPE_TAB_EVENT,
  blocksSwipe,
} from "@/lib/ui-gestures";

type Press = { x: number; y: number; t: number; target: EventTarget | null; id: number };

/**
 * Global gestures layered over the app, no new listeners on individual screens:
 *  - Swipe left/right anywhere to turn one tab (fires the dial's own turn, so dial, page curl and
 *    haptic stay in sync). Skips horizontal scrollers, the post drawer, the dial, inputs, and any
 *    open overlay (camera, story, sheets).
 *  - Hold still for HOLD_TO_REVEAL_MS to hide the floating M menu orb (gold ring fills under the
 *    finger); hold again to bring it back. `revealed` = orb visible.
 */
export function HoldAndSwipe({ revealed, onToggle, swipeTabs = true, holdEnabled = true, overlaysBlock = true }: { revealed: boolean; onToggle: (next: boolean) => void; swipeTabs?: boolean; holdEnabled?: boolean; overlaysBlock?: boolean }) {
  const { overlays } = useAppNav();
  const [ring, setRing] = useState<{ x: number; y: number; key: number } | null>(null);
  const press = useRef<Press | null>(null);
  const holdTimer = useRef(0);
  const ringTimer = useRef(0);
  const swallowClick = useRef(false);
  const live = useRef({ revealed, overlays: overlays.length, onToggle, swipeTabs, holdEnabled, overlaysBlock });
  live.current = { revealed, overlays: overlays.length, onToggle, swipeTabs, holdEnabled, overlaysBlock };
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let seq = 0;
    const clear = () => {
      window.clearTimeout(holdTimer.current);
      window.clearTimeout(ringTimer.current);
      setRing(null);
    };
    const begin = (x: number, y: number, target: EventTarget | null) => {
      const id = ++seq;
      press.current = { x, y, t: performance.now(), target, id };
      clear();
      if (!live.current.holdEnabled) return;
      if (target instanceof Element && target.closest("input,textarea,select,[contenteditable=true],[data-no-hold],[data-no-swipe],.corner-nav,.corner-scrim,.labs-orb,.labs-panel,.labs-fan")) return;
      ringTimer.current = window.setTimeout(() => setRing({ x, y, key: id }), HOLD_RING_DELAY_MS);
      holdTimer.current = window.setTimeout(() => {
        if (press.current?.id !== id) return;
        press.current = null;
        setRing(null);
        swallowClick.current = true;
        shiftHaptic();
        live.current.onToggle(!live.current.revealed);
      }, HOLD_TO_REVEAL_MS);
    };
    const moveTo = (x: number, y: number) => {
      const p = press.current;
      if (!p) return;
      if (Math.hypot(x - p.x, y - p.y) > HOLD_SLOP_PX) clear();
    };
    const end = (x: number, y: number) => {
      const p = press.current;
      press.current = null;
      clear();
      if (!p) return;
      const dx = x - p.x;
      const dy = y - p.y;
      const dt = performance.now() - p.t;
      if (dt > SWIPE_MAX_MS || Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return;
      if (!live.current.swipeTabs || (live.current.overlaysBlock && live.current.overlays > 0) || blocksSwipe(p.target)) return;
      // Finger moves left = next page (like turning a page forward).
      window.dispatchEvent(new CustomEvent(SWIPE_TAB_EVENT, { detail: { sign: dx < 0 ? 1 : -1 } }));
    };
    const ts = (e: TouchEvent) => {
      if (e.touches.length !== 1) return clear();
      const t = e.touches[0];
      begin(t.clientX, t.clientY, e.target);
    };
    const tm = (e: TouchEvent) => moveTo(e.touches[0].clientX, e.touches[0].clientY);
    const te = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      end(t.clientX, t.clientY);
    };
    const pd = (e: PointerEvent) => e.pointerType === "mouse" && e.button === 0 && begin(e.clientX, e.clientY, e.target);
    const pm = (e: PointerEvent) => e.pointerType === "mouse" && moveTo(e.clientX, e.clientY);
    const pu = (e: PointerEvent) => e.pointerType === "mouse" && end(e.clientX, e.clientY);
    const click = (e: MouseEvent) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const ctx = (e: Event) => press.current && e.preventDefault();
    const opts = { capture: true, passive: true } as const;
    window.addEventListener("touchstart", ts, opts);
    window.addEventListener("touchmove", tm, opts);
    window.addEventListener("touchend", te, opts);
    window.addEventListener("touchcancel", clear, opts);
    window.addEventListener("pointerdown", pd, opts);
    window.addEventListener("pointermove", pm, opts);
    window.addEventListener("pointerup", pu, opts);
    window.addEventListener("click", click, true);
    window.addEventListener("contextmenu", ctx, true);
    const ext = () => live.current.onToggle(!live.current.revealed);
    window.addEventListener(HIDDEN_MENU_EVENT, ext);
    return () => {
      clear();
      window.removeEventListener("touchstart", ts, true);
      window.removeEventListener("touchmove", tm, true);
      window.removeEventListener("touchend", te, true);
      window.removeEventListener("touchcancel", clear, true);
      window.removeEventListener("pointerdown", pd, true);
      window.removeEventListener("pointermove", pm, true);
      window.removeEventListener("pointerup", pu, true);
      window.removeEventListener("click", click, true);
      window.removeEventListener("contextmenu", ctx, true);
      window.removeEventListener(HIDDEN_MENU_EVENT, ext);
    };
  }, []);

  if (!mounted) return null;
  const remaining = HOLD_TO_REVEAL_MS - HOLD_RING_DELAY_MS;
  return createPortal(
    <>
      {ring && (
        <div key={ring.key} className="hold-ring" style={{ left: ring.x, top: ring.y }} aria-hidden>
          <span className="hold-swirl" />
          <span className="hold-ripple" />
          <span className="hold-ripple" />
          <svg viewBox="0 0 132 132">
            <circle className="track" cx="66" cy="66" r="54" fill="none" strokeWidth="3" />
            <circle className="fill" cx="66" cy="66" r="54" fill="none" strokeWidth="3" strokeLinecap="round" style={{ animationDuration: `${remaining}ms` }} />
          </svg>
          <span className="hold-text">{revealed ? "Hold to hide menu" : "Hold to reveal menu"}</span>
        </div>
      )}
    </>,
    document.body,
  );
}
