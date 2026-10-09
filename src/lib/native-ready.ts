/**
 * Launch hand-off to the native shell (mobile/App.tsx).
 * The native app keeps a plain dark launch screen up until the web layer reports that its first
 * complete frame is on screen, then crossfades. Call this once that frame has been painted.
 */
type RNWindow = Window & { ReactNativeWebView?: { postMessage: (data: string) => void }; __modeSplashReady?: boolean };

export function signalNativeReady(reason: string) {
  if (typeof window === "undefined") return;
  const w = window as RNWindow;
  if (w.__modeSplashReady) return;
  w.__modeSplashReady = true;
  document.documentElement.dataset.splashReady = reason;
  try {
    w.ReactNativeWebView?.postMessage(JSON.stringify({ source: "mode", kind: "splash-ready", reason }));
  } catch {
    /* not inside the native shell */
  }
  window.dispatchEvent(new Event("mode-splash-ready"));
}

/** Wait for two animation frames (the frame we just drew has been composited), then signal. */
export function signalNativeReadyAfterPaint(reason: string) {
  if (typeof window === "undefined") return;
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => signalNativeReady(reason)));
}
