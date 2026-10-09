"use client";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { Compass, House, Inbox, Orbit, Plus, User, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useLabsPrefs } from "@/components/LabsOrb";
import { useAppNav, type TabId } from "@/contexts/app-nav-context";
import { playShiftWhoosh, shiftHaptic, warmShiftWhoosh } from "@/lib/haptics";
import { PAGE_TURN_EASE, PAGE_TURN_MS, armLiveCurl, clearLiveCurl, liveCurl, pageTurnEase, startPageShot, writeLiveCurl } from "@/lib/page-curl";
import { cn } from "@/lib/utils";

const ALL_TABS: { id: TabId; label: string; Icon: LucideIcon }[] = [
  { id: "feed", label: "Feed", Icon: House },
  { id: "explore", label: "Explore", Icon: Compass },
  { id: "create", label: "Create", Icon: Plus },
  { id: "inbox", label: "Inbox", Icon: Inbox },
  { id: "genesis", label: "Genesis", Icon: Orbit },
  { id: "profile", label: "Profile", Icon: User },
];

// Genesis UI off (src/lib/feature-flags.ts): the previous five-slot dial, no empty seat.
const TABS = GENESIS_UI_ENABLED ? ALL_TABS : ALL_TABS.filter((t) => t.id !== "genesis");
const ORDER: TabId[] = TABS.map((t) => t.id);
const DETENT = 36;
/** Same notch for the whoosh, the haptic, and the commit. Below this, the page springs home. */
const COMMIT_RATIO = 0.52;

/** One gear per slot, so a detent lands the next icon on the previous notch.
 *  0° is straight up from the corner hub; positive runs clockwise. About three
 *  seats sit in the on-screen quarter. The others are past the left and bottom edges. */
const ARC = GENESIS_UI_ENABLED ? [12, 48, 84, 120, 156, -24] : [12, 48, 84, 120, -24];
/** Resting seat for the current tab: the middle of the three on-screen seats (12°, 48°, 84°),
 *  so the tabs on both sides of it are always visible and one tap away. */
const HOME_SEAT = 48;
/** Spin that puts tab `index` on HOME_SEAT, nearest to `from`. Seat i sits at 12° + i·DETENT. */
function homeSpin(index: number, from: number, count: number) {
  const period = DETENT * count;
  const want = HOME_SEAT - (12 + DETENT * index);
  const d = (((want - from) % period) + period) % period;
  return from + (d > period / 2 ? d - period : d);
}
/** MOCK (dial-mock branch only): ?dial=A|B|C picks a design option for side-by-side review.
 *  Same hub, same rim radius, same gestures. Only the paint and the icon seats change. */
type DialVariant = "" | "A" | "B" | "C";
const VARIANT_LAYOUT: Record<DialVariant, { iconK: number; shift: number; window: [number, number] | null }> = {
  "": { iconK: 0.64, shift: 0, window: null },
  // Seats shifted 3° so the three on-screen seats sit symmetric in the visible quarter: 9°, 45°, 81°.
  A: { iconK: 0.68, shift: -3, window: [-2, 92] },
  B: { iconK: 0.84, shift: -3, window: [-2, 92] },
  C: { iconK: 0.7, shift: -3, window: [-2, 92] },
};
/** 1 inside the on-screen window, fading to 0 within 14° outside it, so no half-clipped icon peeks. */
function seatVis(deg: number, win: [number, number] | null) {
  if (!win) return 1;
  const out = deg < win[0] ? win[0] - deg : deg > win[1] ? deg - win[1] : 0;
  return Math.max(0, Math.min(1, 1 - out / 14));
}
const HUB_SIZE = 52;
const HUB_EDGE = 8;
const PILL_W = HUB_SIZE;

function dialRadius(viewport: number) {
  return Math.round(Math.min(188, Math.max(136, viewport * 0.4)));
}

function arcPoint(deg: number, radius: number, hubX: number, hubY: number) {
  const t = (deg * Math.PI) / 180;
  return {
    x: hubX + Math.sin(t) * radius,
    y: hubY - Math.cos(t) * radius,
  };
}

function wrapDeg(deg: number, start: number, period: number) {
  let x = deg - start;
  x = ((x % period) + period) % period;
  return start + x;
}

function shortestTurn(from: number, to: number) {
  let delta = to - from;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

function shiftTab(origin: TabId, steps: number) {
  const index = ORDER.indexOf(origin);
  return ORDER[(index + steps + ORDER.length * 4) % ORDER.length];
}

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Gesture = {
  phase: "drag" | "spring";
  lastAngle: number;
  sampleAngle: number;
  t: number;
  raw: number;
  shown: number;
  /** Degrees per second. */
  vel: number;
  origin: TabId;
  moved: boolean;
  intent: "commit" | "cancel";
  target: number;
  sign: number;
  latched: boolean;
  originSpin: number;
  didWhoosh: boolean;
  downLabel: string | null;
  /** Direction switch: icons stay in the circle and the active end flips. */
  reverse: boolean;
  /** Icon tap: land on this tab, however many seats away it is. */
  jump?: TabId;
  curl: number;
  curlVel: number;
  curlFrom: number;
  curlTo: number;
  curlT0: number;
  curlDur: number;
};

function armCurlClock(g: Gesture, from: number, to: number) {
  g.curlFrom = from;
  g.curlTo = to;
  g.curl = from;
  g.curlT0 = performance.now();
  const dist = Math.min(1, Math.abs(to - from) / DETENT);
  // A finger that already finished the peel should not sit through another full second.
  // A tap, or a release with the page still on screen, always uses the full duration.
  g.curlDur = g.intent === "commit" ? (dist < 0.04 ? 0 : PAGE_TURN_MS) : Math.max(320, PAGE_TURN_MS * dist);
}

function curlNow(g: Gesture, now: number) {
  if (g.curlDur <= 0) return g.curl;
  return g.curlFrom + (g.curlTo - g.curlFrom) * pageTurnEase((now - g.curlT0) / g.curlDur);
}

function curlSettled(g: Gesture, now: number) {
  // curlT0 stays 0 until the clock is armed. A frame in that gap must not commit.
  if (!g.curlT0) return false;
  return g.curlDur <= 0 || now - g.curlT0 >= g.curlDur;
}

function clampPill(x: number) {
  if (typeof window === "undefined") return x;
  const max = Math.max(8, window.innerWidth - PILL_W - 8);
  return Math.min(max, Math.max(8, x));
}

export function BottomNav({ unread = 0 }: { unread?: number }) {
  const { tab, setTab, overlays } = useAppNav();
  const { rotaryDial } = useLabsPrefs();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [motion, setMotion] = useState<"" | "left" | "right">("");
  const [pillLeft, setPillLeft] = useState(HUB_EDGE);
  const [viewport, setViewport] = useState(390);
  const [orbit, setOrbit] = useState(0);
  const [facing, setFacing] = useState<"left" | "right">("left");
  const facingRef = useRef<"left" | "right">("left");
  const [gliding, setGliding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const spinTimer = useRef(0);
  const turnsRef = useRef(0);
  const glideRaf = useRef(0);
  const gesture = useRef<Gesture | null>(null);
  const orbitRef = useRef(0);
  const spinRef = useRef(0);
  const tabRef = useRef<TabId>(tab);
  const setTabRef = useRef(setTab);
  const drag = useRef<{ x: number; origin: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const pendingSign = useRef<1 | -1 | null>(null);
  const pendingLabel = useRef<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [variant, setVariant] = useState<DialVariant>("");
  const vlay = VARIANT_LAYOUT[variant];
  const radius = dialRadius(viewport);
  const iconR = Math.round(radius * vlay.iconK);
  const hub = radius;
  const layoutRef = useRef({ angles: ARC, hubX: hub, hubY: hub, iconR, shift: 0, win: null as [number, number] | null });
  setTabRef.current = setTab;
  const spaceRight = viewport - (pillLeft + PILL_W);
  const side: "right" | "left" = spaceRight >= pillLeft ? "right" : "left";
  const angles = ARC;
  const stageLeft = HUB_EDGE + HUB_SIZE / 2 - radius;
  const createOpen = overlays.some((o) => o.type === "create");
  const storyFull = overlays.some((o) => o.type === "story" && o.mode !== "banner");
  const fullscreen =
    storyFull ||
    overlays.some(
      (o) =>
        o.type === "chat" ||
        o.type === "fashionSense" ||
        o.type === "postTheater" ||
        o.type === "studio" ||
        o.type === "alchemy" ||
        o.type === "editProfile" ||
        o.type === "verification",
    );
  const currentId: TabId = createOpen ? "create" : tab;
  tabRef.current = currentId;
  layoutRef.current = { angles, hubX: hub, hubY: hub, iconR, shift: vlay.shift, win: vlay.window };
  const arcStartDeg = Math.min(...angles);
  const paintOrbit = gesture.current ? orbitRef.current : orbit;
  const queueSeats = TABS.map((item, index) => ({
    label: item.label,
    angle: wrapDeg(angles[index] + paintOrbit, arcStartDeg, DETENT * angles.length),
  })).sort((a, b) => (facing === "right" ? b.angle - a.angle : a.angle - b.angle));
  const queue = queueSeats.map((seat) => seat.label).join(">");

  useEffect(() => {
    setMounted(true);
    const v = (new URLSearchParams(window.location.search).get("dial") || "").toUpperCase();
    if (v === "A" || v === "B" || v === "C") setVariant(v);
    const onResize = () => {
      setPillLeft((value) => clampPill(value));
      setViewport(window.innerWidth);
    };
    setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(spinTimer.current);
      window.cancelAnimationFrame(glideRaf.current);
      window.removeEventListener("resize", onResize);
      gesture.current = null;
      clearLiveCurl();
    };
  }, []);

  useEffect(() => {
    if (rotaryDial) {
      setOpen(true);
      warmShiftWhoosh();
    }
  }, [rotaryDial]);

  // Whatever changed the tab (dial, tap, deep link, push), rest it on the middle seat so it and
  // both neighbours stay on screen. Drags/turns in flight are left alone; this runs after they settle.
  useEffect(() => {
    if (gesture.current) return;
    const index = ORDER.indexOf(currentId);
    if (index < 0) return;
    const spin = homeSpin(index, spinRef.current, ORDER.length);
    if (Math.abs(spin - spinRef.current) < 0.01) return;
    spinRef.current = spin;
    orbitRef.current = spin;
    setOrbit(spin);
  }, [currentId, open]);

  if (fullscreen) return null;

  function publishOrbit(absolute: number, curlDelta: number | null) {
    orbitRef.current = absolute;
    const stage = stageRef.current;
    const layout = layoutRef.current;
    const start = Math.min(...layout.angles);
    const period = DETENT * layout.angles.length;
    if (stage) {
      stage.dataset.orbit = absolute.toFixed(1);
      const fold = curlDelta == null ? 0 : Math.min(1, Math.abs(curlDelta) / DETENT);
      stage.dataset.fold = fold.toFixed(3);
      const live = gesture.current;
      stage.dataset.turns = String(turnsRef.current);
      if (live) {
        stage.dataset.origin = live.origin;
        stage.dataset.commit = live.latched ? "latched" : "open";
        stage.dataset.gesture = live.phase;
        stage.dataset.span = Math.abs(live.shown).toFixed(1);
        stage.dataset.capped = Math.abs(live.raw) >= DETENT - 0.4 ? "1" : "0";
      }
      const buttons = stage.querySelectorAll<HTMLElement>(".corner-tab");
      const seats: { label: string; angle: number }[] = [];
      buttons.forEach((button, index) => {
        const angle = wrapDeg(layout.angles[index] + absolute, start, period);
        const point = arcPoint(angle + layout.shift, layout.iconR, layout.hubX, layout.hubY);
        button.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`;
        const vis = seatVis(angle + layout.shift, layout.win);
        button.style.opacity = vis < 1 ? vis.toFixed(3) : "";
        button.style.pointerEvents = vis < 0.5 ? "none" : "";
        button.style.setProperty("--seat-deg", `${(angle + layout.shift).toFixed(2)}deg`);
        seats.push({ label: button.getAttribute("aria-label") || "", angle });
      });
      // Front → back. Left/next keeps the back on the right. Right/prev mirrors
      // that, so the back is the left end of the same circle.
      seats.sort((a, b) => (facingRef.current === "right" ? b.angle - a.angle : a.angle - b.angle));
      stage.dataset.queue = seats.map((seat) => seat.label).join(">");
      stage.dataset.facing = facingRef.current;
      stage.dataset.backSide = facingRef.current === "right" ? "left" : "right";
    }
    if (!gesture.current) {
      setOrbit((prev) => (Math.abs(prev - absolute) < 0.04 ? prev : absolute));
    }
    if (curlDelta != null && !reduceMotion()) writeLiveCurl(curlDelta, DETENT);
  }

  function stopGesture() {
    gesture.current = null;
    window.cancelAnimationFrame(glideRaf.current);
    setDragging(false);
    setGliding(false);
    const stage = stageRef.current;
    stage?.classList.remove("is-dragging", "is-gliding");
    setOrbit(orbitRef.current);
    if (stage) {
      delete stage.dataset.gesture;
      stage.dataset.fold = "0";
      stage.dataset.commit = "idle";
    }
  }

  function hubAngle(clientX: number, clientY: number) {
    const stage = stageRef.current;
    if (!stage) return 0;
    const rect = stage.getBoundingClientRect();
    const dx = clientX - (rect.left + layoutRef.current.hubX);
    const dy = clientY - (rect.top + layoutRef.current.hubY);
    return (Math.atan2(dx, -dy) * 180) / Math.PI;
  }

  function clampNotch(value: number) {
    return Math.max(-DETENT, Math.min(DETENT, value));
  }

  /** One-notch ease. It approaches the stop and does not cross it or ring. */
  function easeNotch(current: number, target: number, dtSec: number) {
    const next = current + (target - current) * (1 - Math.exp(-PAGE_TURN_EASE * dtSec));
    if ((target - current) * (target - next) <= 0) return target;
    return clampNotch(next);
  }

  function notch(g: Gesture) {
    if (g.latched && Math.sign(g.shown || g.sign) !== g.sign && Math.abs(g.shown) > 4) {
      g.latched = false;
      g.didWhoosh = false;
    }
    if (!g.latched && Math.abs(g.shown) / DETENT >= COMMIT_RATIO) {
      g.latched = true;
      g.sign = Math.sign(g.shown) || 1;
      if (!g.didWhoosh) {
        g.didWhoosh = true;
        playShiftWhoosh();
        shiftHaptic();
      }
    }
  }

  function iconPlan(sign: number) {
    const nextFacing = sign > 0 ? "left" : "right";
    const reverse = facingRef.current !== nextFacing;
    return { reverse, shown: reverse ? 0 : sign * DETENT };
  }

  function finishCommit(g: Gesture) {
    const nextFacing = g.sign > 0 ? "left" : "right";
    facingRef.current = nextFacing;
    setFacing(nextFacing);
    const next = g.jump ?? shiftTab(g.origin, g.sign);
    tabRef.current = next;
    turnsRef.current += 1;
    const stage = stageRef.current;
    if (stage) stage.dataset.turns = String(turnsRef.current);
    setTabRef.current(next);
    setMotion(g.sign > 0 ? "right" : "left");
    window.clearTimeout(spinTimer.current);
    spinTimer.current = window.setTimeout(() => setMotion(""), 900);
  }

  function signForLabel(label: string): 1 | -1 | null {
    const item = TABS.find((entry) => entry.label === label);
    if (!item || item.id === tabRef.current) return null;
    const from = ORDER.indexOf(tabRef.current);
    const to = ORDER.indexOf(item.id);
    const forward = (to - from + ORDER.length) % ORDER.length;
    const backward = (from - to + ORDER.length) % ORDER.length;
    return forward <= backward ? 1 : -1;
  }

  function flushQueuedTurn() {
    const label = pendingLabel.current;
    const sign = pendingSign.current;
    pendingLabel.current = null;
    pendingSign.current = null;
    if (label) {
      const next = signForLabel(label);
      const target = TABS.find((entry) => entry.label === label)?.id;
      if (next) turnOne(next, target);
      return;
    }
    if (sign) turnOne(sign);
  }

  /** Paint the settled curl, then change the tab on the next frame so the sheet cannot rewind. */
  function releaseSettled(g: Gesture, commit: boolean) {
    glideRaf.current = window.requestAnimationFrame(() => {
      if (commit) finishCommit(g);
      publishOrbit(spinRef.current, null);
      clearLiveCurl();
      stopGesture();
      flushQueuedTurn();
    });
  }

  /** Icon tap and drag share this: shot, curl, snap, then the tab changes. One notch only. */
  function turnOne(sign: 1 | -1, jump?: TabId) {
    if (gesture.current) {
      if (pendingSign.current == null && !pendingLabel.current) pendingSign.current = sign;
      return;
    }
    const origin = tabRef.current;
    const plan = iconPlan(sign);
    if (reduceMotion()) {
      if (!plan.reverse) spinRef.current -= sign * DETENT;
      finishCommit({
        phase: "spring",
        lastAngle: 0,
        sampleAngle: 0,
        t: 0,
        raw: 0,
        shown: 0,
        vel: 0,
        origin,
        moved: true,
        intent: "commit",
        target: plan.shown,
        sign,
        latched: true,
        originSpin: spinRef.current,
        didWhoosh: true,
        downLabel: null,
        reverse: plan.reverse,
        jump,
        curl: 0,
        curlVel: 0,
        curlFrom: 0,
        curlTo: 0,
        curlT0: 0,
        curlDur: 0,
      });
      publishOrbit(spinRef.current, null);
      return;
    }
    stopGesture();
    startPageShot();
    armLiveCurl(origin, sign > 0 ? "next" : "prev");
    playShiftWhoosh();
    shiftHaptic();
    gesture.current = {
      phase: "spring",
      lastAngle: 0,
      sampleAngle: 0,
      t: performance.now(),
      raw: 0,
      shown: 0,
      vel: 0,
      origin,
      moved: true,
      intent: "commit",
      target: plan.shown,
      sign,
      latched: true,
      originSpin: spinRef.current,
      didWhoosh: true,
      downLabel: null,
      reverse: plan.reverse,
      jump,
      curl: 0,
      curlVel: 0,
      curlFrom: 0,
      curlTo: 0,
      curlT0: 0,
      curlDur: 0,
    };
    setGliding(true);
    stageRef.current?.classList.add("is-gliding");
    // The sheet is cloned inside armLiveCurl. Give it a frame to rasterize
    // before the clock starts, or the first painted frame skips ahead.
    const kick = () => {
      const g = gesture.current;
      if (!g) return;
      armCurlClock(g, 0, sign * DETENT);
      glideRaf.current = window.requestAnimationFrame(frame);
    };
    glideRaf.current = window.requestAnimationFrame(() => {
      glideRaf.current = window.requestAnimationFrame(kick);
    });
  }

  function frame() {
    const g = gesture.current;
    if (!g) return;
    const now = performance.now();
    const dtSec = Math.max(0.001, Math.min(0.034, (now - g.t) / 1000));
    g.t = now;

    if (g.phase === "drag") {
      // Negate so the icons travel with the finger. A leftward drag (counterclockwise
      // on the corner hub) is the existing next direction.
      const delta = -shortestTurn(g.lastAngle, g.sampleAngle);
      g.lastAngle = g.sampleAngle;
      if (Math.abs(delta) > 0.15) {
        const next = clampNotch(g.raw + delta);
        const applied = next - g.raw;
        g.raw = next;
        // Overflow past one detent is discarded. Velocity cannot bank a second notch.
        g.vel = Math.max(-120, Math.min(120, applied / dtSec));
        if (Math.abs(g.raw) > 3) g.moved = true;
      } else {
        g.vel *= 0.5;
      }
      // Finger position, 1:1. No spring and no acceleration while the pointer is down.
      g.shown = g.raw;
      g.curl = g.shown;
      notch(g);
      if (!reduceMotion() && !liveCurl.active && Math.abs(g.raw) > 1.5) {
        startPageShot();
        armLiveCurl(g.origin, g.raw >= 0 ? "next" : "prev");
      }
      publishOrbit(g.originSpin - g.shown, liveCurl.active ? g.shown : null);
    } else if (g.reverse && g.intent === "commit") {
      g.shown = easeNotch(g.shown, 0, dtSec);
      g.curl = curlNow(g, now);
      g.vel = 0;
      g.curlVel = 0;
      publishOrbit(g.originSpin - g.shown, g.curl);
      const iconsHome = Math.abs(g.shown) < 0.35;
      if (iconsHome && curlSettled(g, now)) {
        g.shown = 0;
        g.curl = g.curlTo;
        spinRef.current = g.originSpin;
        publishOrbit(g.originSpin, g.curl);
        releaseSettled(g, true);
        return;
      }
    } else {
      g.shown = easeNotch(g.shown, g.target, dtSec);
      g.vel = 0;
      if (g.curlDur > 0) g.curl = curlNow(g, now);
      const curlDelta = liveCurl.active ? (g.curlDur > 0 ? g.curl : g.shown) : null;
      publishOrbit(g.originSpin - g.shown, curlDelta);
      const iconsSettled = Math.abs(g.target - g.shown) < 0.35;
      const curlDone = !liveCurl.active || curlSettled(g, now);
      if (iconsSettled && curlDone) {
        g.shown = g.target;
        if (g.intent === "commit") {
          g.curl = g.curlTo;
          const absolute = g.originSpin - g.target;
          spinRef.current = absolute;
          publishOrbit(absolute, liveCurl.active ? g.curl : null);
        } else if (liveCurl.active) {
          g.curl = 0;
          publishOrbit(g.originSpin, 0);
        } else {
          publishOrbit(g.originSpin, null);
        }
        releaseSettled(g, g.intent === "commit");
        return;
      }
    }
    glideRaf.current = window.requestAnimationFrame(frame);
  }

  function releaseDial() {
    const g = gesture.current;
    if (!g || g.phase !== "drag") return;
    if (Math.abs(g.raw) < 6 && !g.latched) {
      const label = g.downLabel;
      clearLiveCurl();
      stopGesture();
      const item = TABS.find((tab) => tab.label === label);
      if (item && item.id !== tabRef.current) {
        const from = ORDER.indexOf(tabRef.current);
        const to = ORDER.indexOf(item.id);
        const forward = (to - from + ORDER.length) % ORDER.length;
        const backward = (from - to + ORDER.length) % ORDER.length;
        // A tap goes straight to the tapped tab (one page turn), not one seat toward it.
        turnOne(forward <= backward ? 1 : -1, item.id);
      }
      return;
    }
    g.phase = "spring";
    // A flick can finish the one open notch. It cannot add another.
    const flick = Math.max(-DETENT * 0.34, Math.min(DETENT * 0.34, g.vel * 0.05));
    const projected = clampNotch(g.shown + flick);
    g.vel = 0;
    g.curlVel = 0;
    if (!g.latched && Math.abs(projected) / DETENT >= COMMIT_RATIO) {
      g.latched = true;
      g.sign = Math.sign(projected) || 1;
      if (!g.didWhoosh) {
        g.didWhoosh = true;
        playShiftWhoosh();
        shiftHaptic();
      }
    }
    if (g.latched) {
      g.intent = "commit";
      const plan = iconPlan(g.sign);
      g.reverse = plan.reverse;
      g.target = plan.shown;
      g.curlVel = 0;
      armCurlClock(g, g.shown, g.sign * DETENT);
    } else {
      g.intent = "cancel";
      g.reverse = false;
      g.target = 0;
      g.curlVel = 0;
      armCurlClock(g, g.shown, 0);
    }
    setDragging(false);
    setGliding(true);
    stageRef.current?.classList.remove("is-dragging");
    stageRef.current?.classList.add("is-gliding");
  }

  function onDialDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest(".corner-pill")) return;
    if (event.button !== 0) return;
    warmShiftWhoosh();
    const label = (event.target as HTMLElement).closest(".corner-tab")?.getAttribute("aria-label") ?? null;
    const live = gesture.current;
    if (live && live.phase !== "drag") {
      if (!pendingLabel.current && pendingSign.current == null) {
        if (label) pendingLabel.current = label;
        else pendingSign.current = live.sign >= 0 ? 1 : -1;
      }
      return;
    }
    const angle = hubAngle(event.clientX, event.clientY);
    gesture.current = {
      phase: "drag",
      lastAngle: angle,
      sampleAngle: angle,
      t: performance.now(),
      raw: 0,
      shown: 0,
      vel: 0,
      origin: tabRef.current,
      moved: false,
      intent: "cancel",
      target: 0,
      sign: 1,
      latched: false,
      originSpin: spinRef.current,
      didWhoosh: false,
      downLabel: label,
      reverse: false,
      curl: 0,
      curlVel: 0,
      curlFrom: 0,
      curlTo: 0,
      curlT0: 0,
      curlDur: 0,
    };
    setDragging(true);
    setGliding(false);
    stageRef.current?.classList.add("is-dragging");
    stageRef.current?.classList.remove("is-gliding");
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
    window.cancelAnimationFrame(glideRaf.current);
    glideRaf.current = window.requestAnimationFrame(frame);
  }

  function onDialMove(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.phase !== "drag") return;
    g.sampleAngle = hubAngle(event.clientX, event.clientY);
    if (event.cancelable) event.preventDefault();
  }

  function onPillPointerDown(event: PointerEvent<HTMLButtonElement>) {
    event.stopPropagation();
    drag.current = { x: event.clientX, origin: pillLeft, moved: false };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer already released */
    }
  }

  function onPillPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x;
    if (Math.abs(dx) > 5) current.moved = true;
    setPillLeft(clampPill(current.origin + dx));
  }

  function onPillPointerUp() {
    const current = drag.current;
    drag.current = null;
    if (current?.moved) skipClick.current = true;
  }

  function onPillClick(event: MouseEvent<HTMLButtonElement>) {
    if (skipClick.current) {
      skipClick.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    setOpen((value) => !value);
  }

  const node = (
    <>
      {open && (
        <button type="button" className="corner-scrim" aria-label="Close rotary dial" onClick={() => setOpen(false)} />
      )}
      <div
        ref={stageRef}
        className={cn(
          "corner-nav",
          open && "is-open",
          side === "left" && "is-face-left",
          motion && `is-slide-${motion}`,
          dragging && "is-dragging",
          gliding && "is-gliding",
        )}
        data-rotary={open ? "open" : "closed"}
        data-side={side}
        data-tab={currentId}
        data-spin={motion || "idle"}
        data-orbit={paintOrbit.toFixed(1)}
        data-queue={queue}
        data-facing={facing}
        data-back-side={facing === "right" ? "left" : "right"}
        data-dial={variant || undefined}
        style={{
          left: open ? stageLeft : pillLeft,
          ...(open
            ? {
                width: radius * 2,
                height: radius * 2,
                bottom: `calc(max(8px, env(safe-area-inset-bottom)) + ${HUB_SIZE / 2}px - ${radius}px)`,
              }
            : null),
        }}
        onPointerDown={open ? onDialDown : undefined}
        onPointerMove={open ? onDialMove : undefined}
        onPointerUp={open ? releaseDial : undefined}
        onPointerCancel={open ? releaseDial : undefined}
      >
        {open && (
          <div className="dial-glass" aria-hidden>
            {variant ? (
              <DialFace variant={variant} trackK={vlay.iconK} homeDeg={HOME_SEAT + vlay.shift} activeLabel={TABS.find((t) => t.id === currentId)?.label ?? ""} />
            ) : (
              <svg className="dial-arc" viewBox="0 0 200 200">
                <circle cx="100" cy="100" r="99.2" fill="none" stroke="rgba(230,197,106,0.92)" strokeWidth="0.7" />
              </svg>
            )}
          </div>
        )}
        {open &&
          TABS.map((item, i) => {
            const arcStartDeg = Math.min(...angles);
            const seatDeg = wrapDeg(angles[i] + paintOrbit, arcStartDeg, DETENT * angles.length) + vlay.shift;
            const p = arcPoint(seatDeg, iconR, hub, hub);
            const vis = seatVis(seatDeg, vlay.window);
            const active = item.id === currentId;
            return (
              <button
                key={item.id}
                type="button"
                className={cn("corner-tab", active && "is-on")}
                style={{
                  transform: `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%)`,
                  opacity: vis < 1 ? vis : undefined,
                  pointerEvents: vis < 0.5 ? "none" : undefined,
                  ["--seat-deg" as string]: `${seatDeg.toFixed(2)}deg`,
                }}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                onClick={(event) => {
                  if (gesture.current || skipClick.current) {
                    skipClick.current = false;
                    event.preventDefault();
                    event.stopPropagation();
                  }
                }}
              >
                <item.Icon strokeWidth={1.25} />
                <span>{item.label}</span>
                {item.id === "inbox" && unread > 0 && <i className="corner-unread" />}
              </button>
            );
          })}
        <button
          type="button"
          className="corner-pill"
          aria-label={open ? "Close dial" : "Open rotary dial"}
          aria-expanded={open}
          onPointerDown={onPillPointerDown}
          onPointerMove={onPillPointerMove}
          onPointerUp={onPillPointerUp}
          onClick={onPillClick}
        >
          MODE
        </button>
      </div>
    </>
  );

  if (!mounted || typeof document === "undefined") return node;
  return createPortal(node, document.body);
}


/** MOCK faces. viewBox 0..200 maps the full dial circle; (100,100) is the MODE hub. */
function DialFace({ variant, trackK, homeDeg, activeLabel }: { variant: DialVariant; trackK: number; homeDeg: number; activeLabel: string }) {
  const tr = 100 * trackK;
  const pt = (deg: number, r: number) => {
    const t = (deg * Math.PI) / 180;
    return [100 + Math.sin(t) * r, 100 - Math.cos(t) * r] as const;
  };
  const arc = (a0: number, a1: number, r: number) => {
    const [x0, y0] = pt(a0, r);
    const [x1, y1] = pt(a1, r);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const ticks = (step: number, r0: number, r1: number, majorEvery: number, r0Major: number) =>
    Array.from({ length: Math.round(360 / step) }, (_, i) => {
      const d = i * step;
      const major = i % majorEvery === 0;
      const [x0, y0] = pt(d, major ? r0Major : r0);
      const [x1, y1] = pt(d, r1);
      return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? "dial-tick is-major" : "dial-tick"} />;
    });
  const stars = [
    [62, 22, 0.5], [78, 40, 0.35], [118, 18, 0.4], [140, 30, 0.6], [30, 60, 0.4], [150, 70, 0.35], [126, 52, 0.3],
    [44, 34, 0.3], [170, 52, 0.45], [96, 30, 0.3], [160, 92, 0.35], [20, 88, 0.3], [108, 66, 0.25], [70, 74, 0.3],
    [176, 112, 0.4], [136, 86, 0.3], [56, 50, 0.25], [150, 44, 0.25], [88, 12, 0.35], [184, 80, 0.3],
  ];
  const label = activeLabel.toUpperCase();
  if (variant === "A") {
    // Obsidian halo: fine bezel ticks, a gold track the icons ride on, the home seat lit on the track.
    return (
      <svg className="dial-face" viewBox="0 0 200 200">
        <defs>
          <radialGradient id="dA-glow" cx="100" cy="100" r="100" gradientUnits="userSpaceOnUse">
            <stop offset="0.55" stopColor="rgba(230,197,106,0)" />
            <stop offset="0.93" stopColor="rgba(230,197,106,0.10)" />
            <stop offset="1" stopColor="rgba(230,197,106,0.22)" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="100" fill="url(#dA-glow)" />
        <g>{ticks(3, 94.5, 97.5, 5, 92.5)}</g>
        <circle cx="100" cy="100" r="99.3" className="dial-rim" />
        <circle cx="100" cy="100" r="90" className="dial-hair" />
        <circle cx="100" cy="100" r={tr} className="dial-track" />
        <path d={arc(homeDeg - 24, homeDeg + 24, tr)} className="dial-track-lit" />
        <circle cx="100" cy="100" r={tr - 13} className="dial-hair" />
      </svg>
    );
  }
  if (variant === "B") {
    // Gold bezel: icons ride inside an engraved bezel band; a fixed pointer marks the selected window.
    const [px, py] = pt(homeDeg, 100);
    const [qx, qy] = pt(homeDeg, 91.5);
    const lr = 56;
    return (
      <svg className="dial-face" viewBox="0 0 200 200">
        <defs>
          <radialGradient id="dB-band" cx="100" cy="100" r="100" gradientUnits="userSpaceOnUse">
            <stop offset="0.7" stopColor="rgba(0,0,0,0)" />
            <stop offset="0.71" stopColor="rgba(22,17,10,0.92)" />
            <stop offset="0.97" stopColor="rgba(10,8,5,0.96)" />
            <stop offset="1" stopColor="rgba(60,46,20,0.9)" />
          </radialGradient>
          <path id="dB-label" d={arc(homeDeg - 40, homeDeg + 40, lr)} />
        </defs>
        <circle cx="100" cy="100" r="100" fill="url(#dB-band)" />
        <g>{ticks(6, 96, 98.6, 5, 94.5)}</g>
        <circle cx="100" cy="100" r="99.3" className="dial-rim is-thick" />
        <circle cx="100" cy="100" r="71" className="dial-rim" />
        <circle cx="100" cy="100" r="68" className="dial-hair" />
        <path d={arc(homeDeg - 16, homeDeg + 16, 71)} className="dial-track-lit" />
        <path d={`M ${px} ${py} L ${qx} ${qy}`} className="dial-pointer" />
        <text className="dial-caption">
          <textPath href="#dB-label" startOffset="50%" textAnchor="middle">{label}</textPath>
        </text>
      </svg>
    );
  }
  // C. Galaxy orbit: a faint nebula and stars inside, two orbits, the icons as planets on the outer one.
  return (
    <svg className="dial-face" viewBox="0 0 200 200">
      <defs>
        <radialGradient id="dC-neb1" cx="128" cy="58" r="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="rgba(120,90,220,0.30)" />
          <stop offset="1" stopColor="rgba(120,90,220,0)" />
        </radialGradient>
        <radialGradient id="dC-neb2" cx="150" cy="96" r="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="rgba(60,120,220,0.22)" />
          <stop offset="1" stopColor="rgba(60,120,220,0)" />
        </radialGradient>
        <radialGradient id="dC-neb3" cx="70" cy="40" r="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="rgba(230,197,106,0.16)" />
          <stop offset="1" stopColor="rgba(230,197,106,0)" />
        </radialGradient>
        <linearGradient id="dC-comet" gradientUnits="userSpaceOnUse" x1={pt(homeDeg - 34, tr)[0]} y1={pt(homeDeg - 34, tr)[1]} x2={pt(homeDeg, tr)[0]} y2={pt(homeDeg, tr)[1]}>
          <stop offset="0" stopColor="rgba(246,220,150,0)" />
          <stop offset="1" stopColor="rgba(246,220,150,0.95)" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="100" fill="url(#dC-neb1)" />
      <circle cx="100" cy="100" r="100" fill="url(#dC-neb2)" />
      <circle cx="100" cy="100" r="100" fill="url(#dC-neb3)" />
      <g className="dial-stars">
        {stars.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} />
        ))}
      </g>
      <circle cx="100" cy="100" r="99.3" className="dial-rim" />
      <circle cx="100" cy="100" r={tr} className="dial-track is-orbit" />
      <circle cx="100" cy="100" r={tr - 24} className="dial-track is-inner" />
      <path d={arc(homeDeg - 34, homeDeg, tr)} stroke="url(#dC-comet)" className="dial-comet" />
    </svg>
  );
}
