import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import type { TabId } from "@/contexts/app-nav-context";

/**
 * Build 31 page turn (PC GPU diagnosis + Alexander: "the page turns are too slow", "it rolls up, I don't like
 * that", "you should be able to see [the page you're turning] until the page fully turns").
 *
 * A stiff magazine page hinged at the spine. The outgoing page itself (the live DOM node, so every image, video
 * and line of text stays on it the whole way) rotates in 3D around the spine edge: next turns around the left
 * edge and swings off to the left, previous mirrors it around the right edge. No clip-path wipe, no roll, no
 * cylinder. The corner the finger grabs (bottom, where the dial is) leads by a few degrees. Past 90 degrees the
 * opaque gold back of the page shows as it leaves. Under it the destination page (painted ahead of time by
 * primeNeighbours on the finger-down) is already in place, with a soft shadow that follows the turning edge.
 * Everything is two transforms and three opacities per frame on composited layers, so it stays at 60 fps on an
 * iPhone GPU.
 */

export type CurlDir = "next" | "prev";

/** Kept for callers that read it. The back is the approved opaque gold. */
export const PAGE_BACK: PageBack = "obsidian";
export type PageBack = "obsidian" | "gunmetal" | "nebula";

/** Dial notch spring for anything not tied to the page clock (unused by the turn itself). */
export const PAGE_TURN_EASE = 6.2;

/** Full auto turn (tap, or release past the commit notch from rest). Was 1900 ms. */
export const PAGE_TURN_MS = 600;
/** Shortest settle after a drag release (commit or cancel), so a finished peel never sits. */
export const PAGE_SETTLE_MIN_MS = 140;

/** Angle at progress 1. The page is edge-on at 90 degrees and fully off screen a few degrees later. */
const END_DEG = 104;
/** Perspective distance in CSS px (in the transform itself, so no ancestor gets a perspective property). */
const PERSPECTIVE = 1700;
/** Bottom-corner lead (degrees of rotateX at mid-turn). */
const CORNER_LIFT = 3.2;

/**
 * Ease for the auto turn: a quick start (the corner is moving on the first frame), fast through the middle and
 * a short settle. easeInOutSine skewed early: cubic-bezier(0.32, 0.0, 0.25, 1).
 */
function bezierCoord(u: number, c1: number, c2: number) {
  const o = 1 - u;
  return 3 * o * o * u * c1 + 3 * o * u * u * c2 + u * u * u;
}
export function pageTurnEase(t: number) {
  const x = Math.max(0, Math.min(1, t));
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (bezierCoord(mid, 0.32, 0.25) < x) lo = mid;
    else hi = mid;
  }
  return bezierCoord((lo + hi) / 2, 0.0, 1.0);
}

type CurlListener = () => void;
const listeners = new Set<CurlListener>();
export function subscribeCurl(listener: CurlListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function emitCurl() {
  listeners.forEach((listener) => listener());
}
/** Kept so PaperTurn compiles; the turn no longer needs a separate presenter. */
export function onCurlPresent(fn: (() => void) | null) {
  void fn;
}

type Rig = {
  leaf: HTMLElement;
  host: HTMLElement;
  shade: HTMLElement;
  back: HTMLElement;
  shadow: HTMLElement;
  width: number;
  height: number;
  fromCreate: boolean;
  prevFace: string | null;
  origin: TabId;
  dest: TabId;
};

export const liveCurl = {
  active: false,
  serial: 0,
  dir: "next" as CurlDir,
  progress: 0,
  rig: null as Rig | null,
  /** Kept for older readers. */
  fold: 1,
  peel: 0,
  sheetEl: null as HTMLElement | null,
};

export function readPageBack(): PageBack {
  return PAGE_BACK;
}

const FACE_ORDER: TabId[] = (["feed", "explore", "create", "inbox", "genesis", "profile"] as TabId[]).filter(
  (t) => GENESIS_UI_ENABLED || t !== "genesis",
);
export function neighbourTab(from: TabId, dir: CurlDir) {
  const step = dir === "next" ? 1 : -1;
  return FACE_ORDER[(FACE_ORDER.indexOf(from) + step + FACE_ORDER.length) % FACE_ORDER.length];
}

export function revealCurlFace(tab: TabId) {
  const main = document.querySelector<HTMLElement>(".mode-scroll");
  if (!main) return;
  main.dataset.face = tab;
  main.querySelectorAll<HTMLElement>("[data-panel]").forEach((panel) => {
    const on = panel.dataset.panel === tab;
    panel.classList.toggle("is-on", on);
    panel.toggleAttribute("inert", !on);
    if (on) panel.removeAttribute("aria-hidden");
    else panel.setAttribute("aria-hidden", "true");
  });
}

/**
 * Paint the pages on both sides of `from` under the current one (visibility on, below it), and decode their
 * images, so revealing one at the start of a turn costs no paint or decode (the 50-83 ms hitch in the
 * diagnosis). Called on the finger-down on the dial, before anything moves; unprimeNeighbours() undoes it.
 */
export function primeNeighbours(from: TabId) {
  const main = document.querySelector<HTMLElement>(".mode-scroll");
  if (!main) return;
  const want = new Set([neighbourTab(from, "next"), neighbourTab(from, "prev")]);
  main.querySelectorAll<HTMLElement>("[data-panel]").forEach((panel) => {
    const on = want.has(panel.dataset.panel as TabId) && !panel.classList.contains("is-on");
    panel.classList.toggle("is-underlay", on);
    if (on) {
      panel.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
        if (img.complete && img.naturalWidth > 0) void img.decode?.().catch(() => undefined);
      });
    }
  });
}
export function unprimeNeighbours() {
  document.querySelectorAll<HTMLElement>(".mode-face.is-underlay").forEach((panel) => panel.classList.remove("is-underlay"));
}

function markShell(active: boolean, from?: string) {
  const shell = document.querySelector<HTMLElement>(".mode-shell");
  if (shell) {
    shell.classList.toggle("is-curling", active);
    if (active && from) shell.dataset.curlFrom = from;
    if (!active) delete shell.dataset.curlFrom;
  }
  document.documentElement.classList.toggle("is-curling", active);
}

function el(cls: string) {
  const node = document.createElement("div");
  node.className = cls;
  node.setAttribute("aria-hidden", "true");
  return node;
}

function teardown(rig: Rig | null) {
  if (!rig) return;
  const { leaf } = rig;
  leaf.classList.remove("is-sheet", "is-leaf");
  leaf.style.transform = "";
  leaf.style.transformOrigin = "";
  leaf.style.willChange = "";
  rig.shade.remove();
  rig.back.remove();
  rig.shadow.remove();
}

/**
 * Start a turn from `from` toward its neighbour in `dir`. The destination is revealed under the leaf right away
 * (already painted by primeNeighbours); the leaf is the live outgoing page.
 */
export function armLiveCurl(from: TabId, dir: CurlDir = "next", to?: TabId) {
  teardown(liveCurl.rig);
  liveCurl.rig = null;
  const main = document.querySelector<HTMLElement>(".mode-scroll");
  const shell = document.querySelector<HTMLElement>(".mode-shell");
  const createStage = from === "create" ? shell?.querySelector<HTMLElement>(":scope > .create-stage") ?? null : null;
  const leaf = createStage ?? main?.querySelector<HTMLElement>(".mode-face.is-on") ?? null;
  const host = leaf?.parentElement ?? null;
  const dest = to ?? neighbourTab(from, dir);
  liveCurl.serial += 1;
  liveCurl.active = true;
  liveCurl.dir = dir;
  liveCurl.progress = 0;
  if (!leaf || !host || !main) {
    revealCurlFace(dest);
    emitCurl();
    return;
  }
  const box = leaf.getBoundingClientRect();
  const prevFace = main.dataset.face ?? null;
  const shade = el("turn-leaf-shade");
  const back = el("turn-leaf-back");
  const shadow = el("turn-cast");
  for (const node of [shade, back, shadow]) {
    node.style.left = `${leaf.offsetLeft}px`;
    node.style.top = `${leaf.offsetTop}px`;
    node.style.width = `${box.width}px`;
    node.style.height = `${box.height}px`;
  }
  const next = dir === "next";
  shade.classList.toggle("is-prev", !next);
  back.classList.toggle("is-prev", !next);
  shadow.classList.toggle("is-prev", !next);
  leaf.classList.add("is-sheet", "is-leaf");
  leaf.style.transformOrigin = next ? "0% 50%" : "100% 50%";
  leaf.style.willChange = "transform";
  shade.style.transformOrigin = leaf.style.transformOrigin;
  back.style.transformOrigin = leaf.style.transformOrigin;
  // Under the leaf: the destination face, then the cast shadow; over it: shade and back (same transform).
  if (createStage) {
    shadow.style.zIndex = "59";
    shade.style.zIndex = "61";
    back.style.zIndex = "61";
  }
  host.insertBefore(shadow, leaf);
  leaf.after(shade, back);
  liveCurl.sheetEl = leaf;
  liveCurl.rig = { leaf, host, shade, back, shadow, width: box.width, height: box.height, fromCreate: !!createStage, prevFace, origin: from, dest };
  revealCurlFace(dest);
  unprimeNeighbours();
  markShell(true, from);
  paint(0);
  window.dispatchEvent(new CustomEvent("mode-page-drag", { detail: { phase: "start", from, dir, serial: liveCurl.serial } }));
  emitCurl();
}

function paint(progress: number) {
  const rig = liveCurl.rig;
  if (!rig) return;
  const p = Math.max(0, Math.min(1, progress));
  const next = liveCurl.dir === "next";
  const deg = END_DEG * p;
  const lift = CORNER_LIFT * Math.sin(Math.PI * Math.min(1, p * 1.25));
  const rot = next ? -deg : deg;
  const t = `perspective(${PERSPECTIVE}px) rotateY(${rot.toFixed(3)}deg) rotateX(${lift.toFixed(3)}deg)`;
  rig.leaf.style.transform = p <= 0 ? "" : t;
  rig.shade.style.transform = t;
  rig.back.style.transform = t;
  const rad = (deg * Math.PI) / 180;
  const front = deg < 90;
  // Lighting: the lifted page darkens a little toward its free edge as it turns away from the light.
  rig.shade.style.opacity = front && p > 0 ? Math.min(1, 1.3 * Math.sin(rad)).toFixed(3) : "0";
  rig.back.style.opacity = !front ? "1" : "0";
  // Past 90 degrees the leaf faces away (backface hidden); the back plate shows instead.
  // Cast shadow on the page underneath: starts at the projected free edge and fades out over ~70 px past it.
  const W = rig.width;
  const xr = W * Math.cos(rad);
  const zr = W * Math.sin(rad);
  const edge = Math.max(0, (xr * PERSPECTIVE) / Math.max(1, PERSPECTIVE - zr));
  const strength = p <= 0 ? 0 : Math.min(1, Math.sin(rad) * 1.6) * (1 - Math.max(0, (deg - 80) / (END_DEG - 80)));
  // next: the leaf covers [0, edge] and the shadow starts at edge; prev mirrors it from the right.
  rig.shadow.style.transform = `translate3d(${(next ? edge : -edge).toFixed(1)}px,0,0)`;
  rig.shadow.style.opacity = Math.max(0, strength).toFixed(3);
}

/** Move the turn to `shown` of one `detent` (sign ignored; direction is locked at arm). */
export function writeLiveCurl(shown: number, detent: number) {
  const p = Math.min(1, Math.abs(shown) / Math.max(1, detent));
  liveCurl.active = true;
  liveCurl.progress = p;
  paint(p);
  emitCurl();
}

/**
 * A drag released before the commit notch: put the original page back on top (diagnosis G3: the destination
 * used to stay revealed while the dial still showed the old tab).
 */
export function cancelLiveCurl() {
  const rig = liveCurl.rig;
  if (rig) {
    if (rig.fromCreate) revealCurlFace((rig.prevFace as TabId) ?? rig.origin);
    else revealCurlFace(rig.origin);
  }
  clearLiveCurl();
}

export function clearLiveCurl() {
  if (!liveCurl.active && !liveCurl.rig) return;
  liveCurl.active = false;
  teardown(liveCurl.rig);
  liveCurl.rig = null;
  liveCurl.sheetEl = null;
  liveCurl.progress = 0;
  markShell(false);
  window.dispatchEvent(new CustomEvent("mode-page-drag", { detail: { phase: "clear" } }));
  emitCurl();
}

/** The turn no longer takes a picture of the page. These stay so the dial can call them. */
export function warmPageShot() {}
export function startPageShot() {}
export function releasePageShot() {}
