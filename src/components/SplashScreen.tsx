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

export function SplashScreen({ onDone }: { onDone: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [leaving, setLeaving] = useState(false);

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
    const onEnded = () => proceed();
    const onError = () => proceed();

    video?.addEventListener("ended", onEnded);
    video?.addEventListener("error", onError);
    const play = video?.play();
    play?.catch(() => proceed());

    const fallback = window.setTimeout(proceed, SPLASH_FALLBACK_MS);
    return () => {
      video?.removeEventListener("ended", onEnded);
      video?.removeEventListener("error", onError);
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
        className={leaving ? "splash-stage is-leaving" : "splash-stage"}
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
