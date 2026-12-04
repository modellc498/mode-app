"use client";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { ChevronLeft, ChevronRight, Compass, House, Inbox, Orbit, Plus, User, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { loadLabsPrefs, useLabsPrefs } from "@/components/LabsOrb";
import { useAppNav, type TabId } from "@/contexts/app-nav-context";
import { playShiftWhoosh, shiftHaptic, warmShiftWhoosh } from "@/lib/haptics";
import { flushSync } from "react-dom";
import { PAGE_SETTLE_MIN_MS, PAGE_TURN_MS, armLiveCurl, cancelLiveCurl, clearLiveCurl, pageTurnEase, primeNeighbours, unprimeNeighbours, writeLiveCurl } from "@/lib/page-curl";
import { cn } from "@/lib/utils";
import { SWIPE_TAB_EVENT } from "@/lib/ui-gestures";
import { WELCOME_TOUR_DIAL_EVENT } from "@/lib/welcome-tour";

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
const COMMIT_RATIO = 0.48;
/** Physics for a fluid bezel: low drag friction, inertial coast, spring snap to a seat. */
const DRAG_NOISE = 0.03;
const TAP_ANGLE = 2.4;
const TAP_VEL = 110;
const VEL_MAX = 780;
const COAST_FRICTION = 2.6;
const SPRING_K = 92;
const SPRING_DAMP = 15.5;
const SNAP_VEL = 26;
const MAX_SPIN = 36 * 8;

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
/** Build 29 dial "Gold Bezel" (option B, picked by the user): icons ride in an engraved bezel band, seats shifted 3°
 *  so the three on-screen seats sit symmetric in the visible quarter (9°, 45°, 81°). */
const ICON_K = 0.84;
const SEAT_SHIFT = -3;
const SEAT_WINDOW: [number, number] = [-2, 92];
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

/**
 * Build 31 (PC GPU diagnosis G1-G4): one clock drives both the page and the icons. `p` (0..1 of one turn) is
 * the page progress and the icon travel at the same time, so the icons always ride the circle in the
 * direction of the turn (forward or back), the gold highlight and the engraved name move at the commit notch,
 * and nothing waits for a second animation to finish.
 */
type Gesture = {
  phase: "drag" | "auto" | "coast" | "spring";
  origin: TabId;
  dest: TabId;
  /** +1 next (icons travel counterclockwise), -1 previous. 0 while a drag has not picked a side. */
  sign: number;
  steps: number;
  originSpin: number;
  /** Drag/coast: finger angle bookkeeping (degrees, signed, not clamped to one notch). */
  lastAngle: number;
  sampleAngle: number;
  raw: number;
  vel: number;
  target: number;
  t: number;
  moved: boolean;
  downLabel: string | null;
  armed: boolean;
  latched: boolean;
  didWhoosh: boolean;
  intent: "commit" | "cancel";
  p: number;
  /** Auto clock. */
  pFrom: number;
  pTo: number;
  t0: number;
  dur: number;
  ease: (t: number) => number;
};

function easeOutCubic(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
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
  /** Tab the highlight and engraved name show. Moves at the commit notch, before the tab itself changes. */
  const [litId, setLitId] = useState<TabId | null>(null);
  const litRef = useRef<TabId | null>(null);
  const [dragging, setDragging] = useState(false);
  const spinTimer = useRef(0);
  const turnsRef = useRef(0);
  const glideRaf = useRef(0);
  const gesture = useRef<Gesture | null>(null);
  const orbitRef = useRef(0);
  const spinRef = useRef(0);
  const tabRef = useRef<TabId>(tab);
  const setTabRef = useRef(setTab);
  const turnOneRef = useRef<(sign: 1 | -1) => void>(() => undefined);
  const hideChevrons = overlays.length > 0;
  // Swipe-to-switch (HoldAndSwipe) drives the same dial turn, so dial, page curl and haptic stay in sync.
  useEffect(() => {
    const onSwipe = (e: Event) => {
      const sign = (e as CustomEvent<{ sign: 1 | -1 }>).detail?.sign;
      if (sign === 1 || sign === -1) turnOneRef.current(sign);
    };
    window.addEventListener(SWIPE_TAB_EVENT, onSwipe);
    return () => window.removeEventListener(SWIPE_TAB_EVENT, onSwipe);
  }, []);
  const drag = useRef<{ x: number; origin: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const pendingSign = useRef<1 | -1 | null>(null);
  const pendingLabel = useRef<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const radius = dialRadius(viewport);
  const iconR = Math.round(radius * ICON_K);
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
  layoutRef.current = { angles, hubX: hub, hubY: hub, iconR, shift: SEAT_SHIFT, win: SEAT_WINDOW };
  const arcStartDeg = Math.min(...angles);
  const paintOrbit = gesture.current ? orbitRef.current : orbit;
  const queueSeats = TABS.map((item, index) => ({
    label: item.label,
    angle: wrapDeg(angles[index] + paintOrbit, arcStartDeg, DETENT * angles.length),
  })).sort((a, b) => (facing === "right" ? b.angle - a.angle : a.angle - b.angle));
  const queue = queueSeats.map((seat) => seat.label).join(">");

  useEffect(() => {
    setMounted(true);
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

  // diag30: open the dial only when it is switched on in Labs (to show it), not on every launch - an
  // open dial's scrim swallowed the first tap on any button of the screen behind it.
  const dialWas = useRef<boolean | null>(null);
  useEffect(() => {
    if (dialWas.current === null) dialWas.current = loadLabsPrefs().rotaryDial; // the stored value at launch
    if (rotaryDial) warmShiftWhoosh();
    if (rotaryDial && dialWas.current === false) setOpen(true);
    dialWas.current = rotaryDial;
  }, [rotaryDial]);

  useEffect(() => {
    const onTourDial = (event: Event) => {
      const open = (event as CustomEvent<{ open?: boolean }>).detail?.open;
      if (typeof open === "boolean") setOpen(open);
    };
    window.addEventListener(WELCOME_TOUR_DIAL_EVENT, onTourDial);
    return () => window.removeEventListener(WELCOME_TOUR_DIAL_EVENT, onTourDial);
  }, []);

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
  const shownId: TabId = litId ?? currentId;

  function publishOrbit(absolute: number) {
    orbitRef.current = absolute;
    const stage = stageRef.current;
    const layout = layoutRef.current;
    const start = Math.min(...layout.angles);
    const period = DETENT * layout.angles.length;
    if (stage) {
      stage.dataset.orbit = absolute.toFixed(1);
      const live = gesture.current;
      stage.dataset.turns = String(turnsRef.current);
      stage.dataset.fold = live ? live.p.toFixed(3) : "0";
      if (live) {
        stage.dataset.origin = live.origin;
        stage.dataset.commit = live.latched ? "latched" : "open";
        stage.dataset.gesture = live.phase;
        stage.dataset.span = (live.p * DETENT).toFixed(1);
      }
      const buttons = stage.querySelectorAll<HTMLElement>(".corner-tab");
      const seats: { label: string; angle: number }[] = [];
      buttons.forEach((button, index) => {
        const angle = wrapDeg(layout.angles[index] + absolute, start, period);
        const point = arcPoint(angle + layout.shift, layout.iconR, layout.hubX, layout.hubY);
        button.style.transform = `translate3d(${point.x.toFixed(2)}px, ${point.y.toFixed(2)}px, 0) translate(-50%, -50%)`;
        const vis = seatVis(angle + layout.shift, layout.win);
        button.style.opacity = vis < 1 ? vis.toFixed(3) : "";
        button.style.pointerEvents = vis < 0.5 ? "none" : "";
        button.style.setProperty("--seat-deg", `${(angle + layout.shift).toFixed(2)}deg`);
        seats.push({ label: button.getAttribute("aria-label") || "", angle });
      });
      seats.sort((a, b) => (facingRef.current === "right" ? b.angle - a.angle : a.angle - b.angle));
      stage.dataset.queue = seats.map((seat) => seat.label).join(">");
      stage.dataset.facing = facingRef.current;
      stage.dataset.backSide = facingRef.current === "right" ? "left" : "right";
    }
    if (!gesture.current) {
      setOrbit((prev) => (Math.abs(prev - absolute) < 0.04 ? prev : absolute));
    }
  }

  function light(id: TabId | null) {
    if (litRef.current === id) return;
    litRef.current = id;
    setLitId(id);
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

  function nearestDetent(raw: number) {
    return Math.round(raw / DETENT) * DETENT;
  }

  /** Keep dest, highlight, curl and icon orbit in sync with a free (unclamped) bezel angle. */
  function followRaw(g: Gesture) {
    const ticks = Math.round(g.raw / DETENT);
    const side = Math.sign(ticks !== 0 ? ticks : g.raw);
    const steps = Math.max(1, Math.abs(ticks) || Math.ceil(Math.abs(g.raw) / DETENT - 1e-6) || 1);
    if (side !== 0 && (side !== g.sign || steps !== g.steps || shiftTab(g.origin, ticks || side) !== g.dest)) {
      if (Math.abs(g.raw) > 1.1) {
        if (g.armed && (side !== g.sign || Math.abs(ticks) <= 1)) cancelLiveCurl();
        g.sign = side;
        g.steps = Math.max(1, Math.abs(ticks) || 1);
        g.dest = shiftTab(g.origin, ticks !== 0 ? ticks : side);
        if (!reduceMotion() && Math.abs(ticks) <= 1) {
          armLiveCurl(g.origin, side > 0 ? "next" : "prev", g.dest);
          g.armed = true;
        } else if (Math.abs(ticks) > 1) {
          g.armed = false;
        }
        g.latched = Math.abs(g.raw) / (g.steps * DETENT) >= COMMIT_RATIO;
      }
    }
    g.p = g.sign !== 0 && Math.sign(g.raw) === g.sign ? Math.min(1.35, Math.abs(g.raw) / (g.steps * DETENT)) : 0;
    if (g.armed) notch(g);
    else if (g.sign) light(Math.abs(ticks) >= 1 ? g.dest : g.origin);
    publishOrbit(g.originSpin - g.raw);
    if (g.armed) writeLiveCurl(Math.min(1, g.p), 1);
  }

  function settleRaw(g: Gesture) {
    const ticks = Math.round(g.raw / DETENT);
    g.raw = ticks * DETENT;
    if (ticks === 0) {
      if (g.armed) cancelLiveCurl();
      else unprimeNeighbours();
      publishOrbit(g.originSpin);
      light(null);
      stopGesture();
      return;
    }
    g.sign = Math.sign(ticks);
    g.steps = Math.abs(ticks);
    g.dest = shiftTab(g.origin, ticks);
    g.p = 1;
    g.intent = "commit";
    g.latched = true;
    if (!g.didWhoosh) {
      g.didWhoosh = true;
      playShiftWhoosh();
      shiftHaptic();
    }
    land(g);
  }

  /** Whoosh + haptic once, and the highlight/name, when the turn crosses the commit notch (either way). */
  function notch(g: Gesture) {
    const past = g.p >= COMMIT_RATIO;
    if (past && !g.latched) {
      g.latched = true;
      if (!g.didWhoosh) {
        g.didWhoosh = true;
        playShiftWhoosh();
        shiftHaptic();
      }
    } else if (!past && g.latched && g.phase === "drag") {
      g.latched = false;
    }
    light(g.latched ? g.dest : g.origin);
  }

  function ringSteps(from: TabId, to: TabId) {
    const a = ORDER.indexOf(from);
    const b = ORDER.indexOf(to);
    const forward = (b - a + ORDER.length) % ORDER.length;
    const backward = (a - b + ORDER.length) % ORDER.length;
    return forward <= backward ? { sign: 1, steps: forward } : { sign: -1, steps: backward };
  }

  function finishCommit(g: Gesture) {
    const nextFacing = g.sign > 0 ? "left" : "right";
    facingRef.current = nextFacing;
    setFacing(nextFacing);
    tabRef.current = g.dest;
    turnsRef.current += 1;
    const stage = stageRef.current;
    if (stage) stage.dataset.turns = String(turnsRef.current);
    setTabRef.current(g.dest);
    setMotion(g.sign > 0 ? "right" : "left");
    window.clearTimeout(spinTimer.current);
    spinTimer.current = window.setTimeout(() => setMotion(""), 900);
  }

  function signForLabel(label: string): 1 | -1 | null {
    const item = TABS.find((entry) => entry.label === label);
    if (!item || item.id === tabRef.current) return null;
    return ringSteps(tabRef.current, item.id).sign > 0 ? 1 : -1;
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

  /** Icons for progress p of the current gesture: one clock, along the circle, in the turn's direction. */
  function iconsAt(g: Gesture) {
    return g.originSpin - g.sign * g.steps * DETENT * g.p;
  }

  /** Land the turn: commit swaps the tab in the same task (no frame of the old page or of Create), then clears. */
  function land(g: Gesture) {
    if (g.intent === "commit") {
      g.p = 1;
      const absolute = g.originSpin - g.sign * g.steps * DETENT;
      spinRef.current = absolute;
      publishOrbit(absolute);
      writeLiveCurl(1, 1);
      flushSync(() => finishCommit(g));
      clearLiveCurl();
    } else {
      g.p = 0;
      publishOrbit(g.originSpin);
      if (g.armed) cancelLiveCurl();
      else unprimeNeighbours();
    }
    light(null);
    stopGesture();
    flushQueuedTurn();
  }

  function startAuto(g: Gesture, to: number, dur: number, ease: (t: number) => number, now: number) {
    g.phase = "auto";
    g.pFrom = g.p;
    g.pTo = to;
    g.dur = dur;
    g.ease = ease;
    g.t0 = now;
    g.intent = to >= 1 ? "commit" : "cancel";
  }

  function newGesture(origin: TabId, angle: number, label: string | null): Gesture {
    return {
      phase: "drag",
      origin,
      dest: origin,
      sign: 0,
      steps: 1,
      originSpin: spinRef.current,
      lastAngle: angle,
      sampleAngle: angle,
      raw: 0,
      vel: 0,
      t: performance.now(),
      moved: false,
      downLabel: label,
      armed: false,
      latched: false,
      didWhoosh: false,
      intent: "cancel",
      p: 0,
      pFrom: 0,
      pTo: 0,
      t0: 0,
      dur: 0,
      ease: pageTurnEase,
      target: 0,
    };
  }

  /** Icon tap (or queued turn): the page and the icons start on the very next frame (diagnosis G4). */
  function turnOne(sign: 1 | -1, jump?: TabId) {
    if (gesture.current) {
      if (pendingSign.current == null && !pendingLabel.current) pendingSign.current = sign;
      return;
    }
    const origin = tabRef.current;
    const dest = jump ?? shiftTab(origin, sign);
    const steps = jump ? Math.max(1, ringSteps(origin, jump).steps) : 1;
    const g = newGesture(origin, 0, null);
    g.sign = sign;
    g.dest = dest;
    g.steps = steps;
    g.moved = true;
    if (reduceMotion()) {
      g.intent = "commit";
      land(g);
      return;
    }
    window.cancelAnimationFrame(glideRaf.current);
    armLiveCurl(origin, sign > 0 ? "next" : "prev", dest);
    g.armed = true;
    playShiftWhoosh();
    shiftHaptic();
    g.didWhoosh = true;
    gesture.current = g;
    setGliding(true);
    stageRef.current?.classList.add("is-gliding");
    // Clock starts one frame back, so the first painted frame already shows the turn under way.
    const now = performance.now();
    startAuto(g, 1, Math.min(PAGE_TURN_MS, 420), pageTurnEase, now - 16.7);
    frame(now);
  }

  function frame(stamp?: number) {
    const g = gesture.current;
    if (!g) return;
    const now = typeof stamp === "number" ? Math.max(stamp, performance.now()) : performance.now();
    const dtSec = Math.max(0.001, Math.min(0.034, (now - g.t) / 1000));
    g.t = now;
    if (g.phase === "drag") {
      // Negate so the icons travel with the finger. A leftward drag (counterclockwise on the corner hub) is next.
      const delta = -shortestTurn(g.lastAngle, g.sampleAngle);
      g.lastAngle = g.sampleAngle;
      if (Math.abs(delta) >= DRAG_NOISE) {
        let nextRaw = g.raw + delta;
        if (nextRaw > MAX_SPIN) nextRaw = MAX_SPIN + (nextRaw - MAX_SPIN) * 0.18;
        if (nextRaw < -MAX_SPIN) nextRaw = -MAX_SPIN + (nextRaw + MAX_SPIN) * 0.18;
        const applied = nextRaw - g.raw;
        g.raw = nextRaw;
        const tracked = applied / dtSec;
        g.vel = Math.max(-VEL_MAX, Math.min(VEL_MAX, g.vel * 0.35 + tracked * 0.65));
        if (Math.abs(g.raw) > 0.8) g.moved = true;
      } else {
        g.vel *= 0.94;
      }
      followRaw(g);
    } else if (g.phase === "coast") {
      g.raw += g.vel * dtSec;
      if (g.raw > MAX_SPIN) {
        g.raw = MAX_SPIN;
        g.vel *= 0.2;
      } else if (g.raw < -MAX_SPIN) {
        g.raw = -MAX_SPIN;
        g.vel *= 0.2;
      }
      g.vel *= Math.exp(-COAST_FRICTION * dtSec);
      followRaw(g);
      if (Math.abs(g.vel) < SNAP_VEL) {
        g.phase = "spring";
        g.target = nearestDetent(g.raw);
      }
    } else if (g.phase === "spring") {
      const acc = -SPRING_K * (g.raw - g.target) - SPRING_DAMP * g.vel;
      g.vel += acc * dtSec;
      g.raw += g.vel * dtSec;
      followRaw(g);
      if (Math.abs(g.raw - g.target) < 0.14 && Math.abs(g.vel) < 10) {
        g.raw = g.target;
        settleRaw(g);
        return;
      }
    } else {
      const k = g.dur <= 0 ? 1 : Math.min(1, (now - g.t0) / g.dur);
      g.p = g.pFrom + (g.pTo - g.pFrom) * g.ease(k);
      notch(g);
      publishOrbit(iconsAt(g));
      if (g.armed) writeLiveCurl(g.p, 1);
      if (k >= 1) {
        land(g);
        return;
      }
    }
    glideRaf.current = window.requestAnimationFrame(frame);
  }

  function releaseDial() {
    const g = gesture.current;
    if (!g || g.phase !== "drag") return;
    if (Math.abs(g.raw) < TAP_ANGLE && Math.abs(g.vel) < TAP_VEL && !g.latched) {
      const item = TABS.find((tab) => tab.label === g.downLabel);
      const turning = !!item && item.id !== g.origin;
      if (g.armed) cancelLiveCurl();
      else if (!turning) unprimeNeighbours(); // a turn keeps the primed page painted until it reveals it
      publishOrbit(g.originSpin);
      light(null);
      stopGesture();
      // A tap goes straight to the tapped tab (one page turn), not one seat toward it.
      if (item && turning) turnOne(ringSteps(tabRef.current, item.id).sign > 0 ? 1 : -1, item.id);
      return;
    }
    if (reduceMotion()) {
      g.raw = nearestDetent(g.raw);
      followRaw(g);
      settleRaw(g);
      return;
    }
    // Inertia continues the bezel, then a spring snaps to the nearest seat (possibly more than one tab).
    g.phase = "coast";
    g.moved = true;
    setDragging(false);
    setGliding(true);
    stageRef.current?.classList.remove("is-dragging");
    stageRef.current?.classList.add("is-gliding");
    window.cancelAnimationFrame(glideRaf.current);
    glideRaf.current = window.requestAnimationFrame(frame);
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
    // Paint both neighbouring pages now, before anything moves, so the turn never waits on a first paint.
    primeNeighbours(tabRef.current);
    const angle = hubAngle(event.clientX, event.clientY);
    gesture.current = newGesture(tabRef.current, angle, label);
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

  turnOneRef.current = turnOne;

  const node = (
    <>
      {!open && !hideChevrons && (
        <>
          <button type="button" data-no-swipe="" className="dial-chevron" aria-label="Previous tab" style={{ left: pillLeft + PILL_W + 8, bottom: "calc(max(8px, env(safe-area-inset-bottom)) + 11px)" }} onClick={() => turnOne(-1)}>
            <ChevronLeft />
          </button>
          <button type="button" data-no-swipe="" className="dial-chevron" aria-label="Next tab" style={{ left: pillLeft + PILL_W + 44, bottom: "calc(max(8px, env(safe-area-inset-bottom)) + 11px)" }} onClick={() => turnOne(1)}>
            <ChevronRight />
          </button>
        </>
      )}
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
        data-dial="B"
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
            <DialFace trackK={ICON_K} homeDeg={HOME_SEAT + SEAT_SHIFT} activeLabel={TABS.find((t) => t.id === shownId)?.label ?? ""} />
          </div>
        )}
        {open &&
          TABS.map((item, i) => {
            const arcStartDeg = Math.min(...angles);
            const seatDeg = wrapDeg(angles[i] + paintOrbit, arcStartDeg, DETENT * angles.length) + SEAT_SHIFT;
            const p = arcPoint(seatDeg, iconR, hub, hub);
            const vis = seatVis(seatDeg, SEAT_WINDOW);
            const active = item.id === shownId;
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
                <item.Icon strokeWidth={active ? 1.25 : 1.5} />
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


/** Gold Bezel face. viewBox 0..200 maps the full dial circle; (100,100) is the MODE hub. */
function DialFace({ trackK, homeDeg, activeLabel }: { trackK: number; homeDeg: number; activeLabel: string }) {
  void trackK;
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
  const label = activeLabel.toUpperCase();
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
