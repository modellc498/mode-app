import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import type { TabId } from "@/contexts/app-nav-context";

export type CurlDir = "next" | "prev";

/** Back of the curling page. Change this one value to gunmetal or nebula. `?pageBack=` overrides it. */
export const PAGE_BACK: PageBack = "obsidian";

/**
 * Dial notch spring only. The page turn does not use this.
 * Lower is slower. 6.2 is the gear-shifter rate.
 */
export const PAGE_TURN_EASE = 6.2;

/** Full auto-complete of a page turn, tap or release. One place to retune it. */
export const PAGE_TURN_MS = 1900;

function bezierCoord(u: number, c1: number, c2: number) {
  const o = 1 - u;
  return 3 * o * o * u * c1 + 3 * o * u * u * c2 + u * u * u;
}

/**
 * Cubic bezier (0.15, 0.28, 0.7, 0.85). The corner is already moving by ~60ms,
 * and the page is still traveling past 1.7s. A cosine ease sat still at both ends.
 */
export function pageTurnEase(t: number) {
  const x = Math.max(0, Math.min(1, t));
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (bezierCoord(mid, 0.15, 0.7) < x) lo = mid;
    else hi = mid;
  }
  return bezierCoord((lo + hi) / 2, 0.28, 0.85);
}

export type PosterItem =
  | { kind: "img"; src: string; x: number; y: number; w: number; h: number; radius: string }
  | {
      kind: "text";
      text: string;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      size: string;
      family: string;
      weight: string;
      align: string;
    };

export type PagePoster = { w: number; h: number; bg: string; items: PosterItem[] };

export type PageBack = "obsidian" | "gunmetal" | "nebula";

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

let presentCurl: (() => void) | null = null;

/** PaperTurn registers this so the sheet can cover the old page before the destination is revealed. */
export function onCurlPresent(fn: (() => void) | null) {
  presentCurl = fn;
}

export const liveCurl = {
  active: false,
  serial: 0,
  dir: "next" as CurlDir,
  fold: 1,
  peel: 0,
  progress: 0,
  /** Kept so older call sites still compile. The curl no longer samples a texture. */
  shot: null as HTMLCanvasElement | null,
  shotPromise: null as Promise<HTMLCanvasElement | null> | null,
  /** Frozen outgoing page, captured before the destination mounts. */
  poster: null as PagePoster | null,
  /** Live outgoing face. The curl clips this node instead of swapping in a poster. */
  sheetEl: null as HTMLElement | null,
};

export function capturePagePoster(): PagePoster | null {
  const shell = document.querySelector<HTMLElement>(".mode-shell");
  if (!shell) return null;
  const rect = shell.getBoundingClientRect();
  const items: PosterItem[] = [];
  shell.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    if (img.closest(".corner-nav, .mode-turn")) return;
    if (img.closest("[data-panel]:not(.is-on)")) return;
    const box = img.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) return;
    if (box.bottom < rect.top - 2 || box.top > rect.bottom + 2) return;
    items.push({
      kind: "img",
      src: img.currentSrc || img.src,
      x: box.left - rect.left,
      y: box.top - rect.top,
      w: box.width,
      h: box.height,
      radius: getComputedStyle(img).borderRadius || "0",
    });
  });
  const walker = document.createTreeWalker(shell, NodeFilter.SHOW_TEXT);
  let textCount = 0;
  let node = walker.nextNode();
  while (node && textCount < 40) {
    const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const parent = node.parentElement;
    node = walker.nextNode();
    if (!parent || text.length < 1 || text.length > 64) continue;
    if (parent.closest(".corner-nav, .mode-turn")) continue;
    if (parent.closest("[data-panel]:not(.is-on)")) continue;
    if (parent.childElementCount > 0) continue;
    const box = parent.getBoundingClientRect();
    if (box.width < 4 || box.height < 4 || box.height > 80) continue;
    if (box.bottom < rect.top || box.top > rect.bottom) continue;
    const style = getComputedStyle(parent);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) continue;
    items.push({
      kind: "text",
      text,
      x: box.left - rect.left,
      y: box.top - rect.top,
      w: box.width,
      h: box.height,
      color: style.color,
      size: style.fontSize,
      family: style.fontFamily,
      weight: style.fontWeight,
      align: style.textAlign,
    });
    textCount += 1;
  }
  return {
    w: rect.width,
    h: rect.height,
    bg: getComputedStyle(shell).backgroundColor || "#0b0b0c",
    items,
  };
}

export function readPageBack(): PageBack {
  if (typeof window === "undefined") return PAGE_BACK;
  const query = new URLSearchParams(window.location.search).get("pageBack");
  const stored = query || window.localStorage.getItem("mode-page-back");
  if (stored === "obsidian" || stored === "gunmetal" || stored === "nebula") return stored;
  return PAGE_BACK;
}

export function foldFor(shown: number, detent: number) {
  const dir: CurlDir = shown >= 0 ? "next" : "prev";
  const p = Math.min(1, Math.abs(shown) / detent);
  const fold = dir === "next" ? 1 - p * 0.92 : 0.02 + p * 0.92;
  const peel = Math.min(1, p * 2.6);
  return { dir, fold, peel, p };
}

export function writeLiveCurl(shown: number, detent: number) {
  const p = Math.min(1, Math.abs(shown) / Math.max(1, detent));
  liveCurl.active = true;
  // Direction is locked in armLiveCurl. A 0 sample used to take the >= 0
  // branch and flip an armed previous peel into a next peel.
  liveCurl.fold = liveCurl.dir === "next" ? 1 - p * 0.92 : 0.02 + p * 0.92;
  liveCurl.peel = Math.min(1, p * 2.6);
  liveCurl.progress = p;
  emitCurl();
}

export function applyLiveCurl(el: HTMLElement) {
  el.classList.toggle("is-next", liveCurl.dir === "next");
  el.classList.toggle("is-prev", liveCurl.dir === "prev");
  el.style.setProperty("--fold", liveCurl.fold.toFixed(4));
  el.style.setProperty("--peel", liveCurl.peel.toFixed(3));
  el.dataset.pageTurn = liveCurl.dir;
  el.dataset.fold = liveCurl.fold.toFixed(3);
}

function markShell(active: boolean, from?: string) {
  const shell = document.querySelector<HTMLElement>(".mode-shell");
  if (!shell) return;
  shell.classList.toggle("is-curling", active);
  if (active && from) shell.dataset.curlFrom = from;
  if (!active) delete shell.dataset.curlFrom;
  document.documentElement.classList.toggle("is-curling", active);
}

const FACE_ORDER: TabId[] = (["feed", "explore", "create", "inbox", "genesis", "profile"] as TabId[]).filter((t) => GENESIS_UI_ENABLED || t !== "genesis");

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

function releaseSheetElement(sheet: HTMLElement | null) {
  if (!sheet) return;
  sheet.classList.remove("is-sheet");
  sheet.style.clipPath = "";
  sheet.style.removeProperty("-webkit-clip-path");
  sheet.style.transform = "";
  sheet.style.transformOrigin = "";
}

export function armLiveCurl(from: TabId, dir: CurlDir = "next") {
  releaseSheetElement(liveCurl.sheetEl);
  const outgoing = document.querySelector<HTMLElement>(".mode-face.is-on");
  liveCurl.sheetEl = outgoing;
  outgoing?.classList.add("is-sheet");
  const step = dir === "next" ? 1 : -1;
  const dest = FACE_ORDER[(FACE_ORDER.indexOf(from) + step + FACE_ORDER.length) % FACE_ORDER.length];
  liveCurl.serial += 1;
  liveCurl.active = true;
  liveCurl.dir = dir;
  liveCurl.fold = dir === "next" ? 1 : 0.02;
  liveCurl.peel = 0;
  liveCurl.progress = 0;
  // Reveal first so the live sheet still covers it, then clone that face for the peeled window.
  revealCurlFace(dest);
  presentCurl?.();
  markShell(true, from);
  window.dispatchEvent(
    new CustomEvent("mode-page-drag", { detail: { phase: "start", from, dir, serial: liveCurl.serial } }),
  );
  emitCurl();
}

export function clearLiveCurl() {
  if (!liveCurl.active && !liveCurl.sheetEl) return;
  liveCurl.active = false;
  liveCurl.poster = null;
  releaseSheetElement(liveCurl.sheetEl);
  liveCurl.sheetEl = null;
  markShell(false);
  document.querySelectorAll<HTMLElement>(".mode-turn").forEach((sheet) => {
    sheet.hidden = true;
    sheet.style.display = "none";
    sheet.style.visibility = "hidden";
    sheet.style.opacity = "0";
  });
  window.dispatchEvent(new CustomEvent("mode-page-drag", { detail: { phase: "clear" } }));
  emitCurl();
}

/** The curl no longer takes a picture of the page. These stay so the dial can call them. */
export function warmPageShot() {}
export function startPageShot() {}
export function releasePageShot() {
  liveCurl.shotPromise = null;
}
