/**
 * Keep a muted preview/header <video> playing in a loop, including inside iOS WKWebView
 * and after a tab or visibility change. Seeking on a timer is avoided: that often freezes
 * the first frame on iOS.
 */
export type LoopVideoHandle = {
  play: () => void;
  disconnect: () => void;
};

export function attachLoopingVideo(
  node: HTMLVideoElement,
  opts?: { root?: Element | null },
): LoopVideoHandle {
  node.muted = true;
  node.defaultMuted = true;
  node.volume = 0;
  node.loop = true;
  node.playsInline = true;
  node.setAttribute("playsinline", "true");
  node.setAttribute("webkit-playsinline", "true");
  node.preload = "auto";

  const play = () => {
    node.muted = true;
    node.defaultMuted = true;
    node.loop = true;
    if (node.paused || node.ended) void node.play().catch(() => undefined);
  };

  const onEnded = () => {
    try {
      node.currentTime = 0;
    } catch {
      /* iOS can throw if the source is not ready */
    }
    void node.play().catch(() => undefined);
  };

  const onPause = () => {
    if (document.visibilityState !== "visible") return;
    window.setTimeout(play, 40);
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") play();
  };

  const onPageShow = () => play();

  node.addEventListener("ended", onEnded);
  node.addEventListener("pause", onPause);
  node.addEventListener("loadedmetadata", play);
  node.addEventListener("canplay", play);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pageshow", onPageShow);

  const panel = (opts?.root ?? node).closest?.(".mode-face, [data-panel]") ?? null;
  const mo = panel
    ? new MutationObserver(() => {
        if (!panel.classList.contains("is-on") && panel.getAttribute("inert") != null) return;
        if (panel.classList.contains("is-on") || !panel.classList.contains("mode-face")) play();
      })
    : null;
  mo?.observe(panel as Element, { attributes: true, attributeFilter: ["class", "inert"] });

  const eyes = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio > 0)) play();
  });
  eyes.observe(opts?.root ?? node);

  play();

  return {
    play,
    disconnect() {
      node.removeEventListener("ended", onEnded);
      node.removeEventListener("pause", onPause);
      node.removeEventListener("loadedmetadata", play);
      node.removeEventListener("canplay", play);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      mo?.disconnect();
      eyes.disconnect();
    },
  };
}
