"use client";

import { useEffect, useRef, useState } from "react";

const SPLASH_FALLBACK_MS = 10_200;

declare global {
  interface Window {
    __MODE_SPLASH_DONE?: boolean;
    __MODE_SPLASH_TIMER?: number;
  }
}

export function markSplashDone() {
  if (typeof window === "undefined") return;
  if (window.__MODE_SPLASH_DONE) return;
  window.__MODE_SPLASH_DONE = true;
  try {
    sessionStorage.setItem("mode-splash-done", "1");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("mode-splash-done"));
}

export function splashAlreadyDone() {
  if (typeof window === "undefined") return false;
  if (window.__MODE_SPLASH_DONE) return true;
  try {
    return sessionStorage.getItem("mode-splash-done") === "1";
  } catch {
    return false;
  }
}

/** Cover only when it keeps the full MODE lockup on screen. */
export function splashObjectFit(
  videoW: number,
  videoH: number,
  boxW: number,
  boxH: number,
): "cover" | "contain" {
  if (videoW <= 0 || videoH <= 0 || boxW <= 0 || boxH <= 0) return "contain";
  const videoRatio = videoW / videoH;
  const boxRatio = boxW / boxH;
  if (boxRatio < videoRatio) {
    const visibleWidth = boxRatio / videoRatio;
    return visibleWidth >= 0.92 ? "cover" : "contain";
  }
  const visibleHeight = videoRatio / boxRatio;
  return visibleHeight >= 0.55 ? "cover" : "contain";
}

export function SplashScreen({ onDone }: { onDone: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [fit, setFit] = useState<"cover" | "contain">("contain");

  useEffect(() => {
    const finish = () => {
      markSplashDone();
      onDone();
    };
    if (splashAlreadyDone()) {
      finish();
      return;
    }
    window.addEventListener("mode-splash-done", finish);
    return () => window.removeEventListener("mode-splash-done", finish);
  }, [onDone]);

  useEffect(() => {
    const video = videoRef.current;
    const stage = stageRef.current;
    if (!video || !stage) return;

    const applyFit = () => {
      setFit(
        splashObjectFit(
          video.videoWidth,
          video.videoHeight,
          stage.clientWidth,
          stage.clientHeight,
        ),
      );
    };

    applyFit();
    video.addEventListener("loadedmetadata", applyFit);
    const ro = new ResizeObserver(applyFit);
    ro.observe(stage);
    window.addEventListener("orientationchange", applyFit);
    return () => {
      video.removeEventListener("loadedmetadata", applyFit);
      ro.disconnect();
      window.removeEventListener("orientationchange", applyFit);
    };
  }, []);

  useEffect(() => {
    if (splashAlreadyDone()) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const done = window.setTimeout(() => markSplashDone(), 350);
      return () => window.clearTimeout(done);
    }

    const video = videoRef.current;
    const proceed = () => markSplashDone();
    video?.addEventListener("ended", proceed);
    video?.addEventListener("error", proceed);
    video?.play()?.catch(() => proceed());

    const fallback = window.setTimeout(proceed, SPLASH_FALLBACK_MS);
    return () => {
      video?.removeEventListener("ended", proceed);
      video?.removeEventListener("error", proceed);
      window.clearTimeout(fallback);
    };
  }, []);

  function skip() {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(() => markSplashDone(), 220);
  }

  return (
    <div className="splash-frame">
      <div
        ref={stageRef}
        className={leaving ? "splash-stage is-leaving" : "splash-stage"}
        data-fit={fit}
        onClick={skip}
        onKeyDown={(e) => e.key === "Enter" && skip()}
        role="button"
        tabIndex={0}
        aria-label="MODE splash. Tap to enter."
      >
        <video
          ref={videoRef}
          className="splash-video"
          src="/splash.mp4"
          muted
          autoPlay
          playsInline
          preload="auto"
          aria-hidden
        />
      </div>
    </div>
  );
}
