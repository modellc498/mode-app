/** One place for the UI-concept gesture timings. */
/** Alexander asked for a 1 second hold to hide / show the floating M orb. */
export const HOLD_TO_REVEAL_MS = 1000;
/** Finger must stay within this many px for the hold to count. */
export const HOLD_SLOP_PX = 10;
/** Show the gold ring only after this, so normal taps never flash it. */
export const HOLD_RING_DELAY_MS = 150;
/** Horizontal swipe to change tab. */
export const SWIPE_MIN_PX = 64;
export const SWIPE_MAX_MS = 650;
export const SWIPE_RATIO = 1.6;
export const SWIPE_TAB_EVENT = "mode-swipe-tab";
export const HIDDEN_MENU_EVENT = "mode-hidden-menu";

/** Elements a swipe must leave alone: horizontal scrollers, drawer, dial, camera, inputs. */
export function blocksSwipe(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.matches("[data-no-swipe],input,textarea,select,[contenteditable=true]")) return true;
    const st = getComputedStyle(el);
    if ((st.overflowX === "auto" || st.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 2) return true;
    el = el.parentElement;
  }
  return false;
}
