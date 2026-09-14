"use client";

import { useEffect, useState } from "react";
import { ModeIris, ModeWordmark } from "@/components/ModeWordmark";
import { cn } from "@/lib/utils";

const PHRASE = ["MATCHING", "OUTFIT", "DESIGN", "ENGINE"] as const;
const KEEP = ["M", "O", "D", "E"] as const;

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

type Phase = "phrase" | "compress" | "shutter" | "burst" | "fly";

export function SplashScreen({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>("phrase");
  const showHero = phase === "shutter" || phase === "burst" || phase === "fly";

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
      setPhase("shutter");
      const done = window.setTimeout(() => markSplashDone(), 700);
      return () => window.clearTimeout(done);
    }
    const timers = [
      window.setTimeout(() => setPhase("compress"), 1800),
      window.setTimeout(() => setPhase("shutter"), 2900),
      window.setTimeout(() => setPhase("burst"), 4600),
      window.setTimeout(() => setPhase("fly"), 5600),
      window.setTimeout(() => markSplashDone(), 6400),
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  return (
    <div
      className="splash-stage"
      data-phase={phase}
      onClick={() => markSplashDone()}
      onKeyDown={(e) => e.key === "Enter" && markSplashDone()}
      role="button"
      tabIndex={0}
      aria-label="MODE splash. Tap to enter."
    >
      <video
        className="splash-video"
        src="/splash.mp4"
        muted
        autoPlay
        playsInline
        loop
        preload="auto"
        aria-hidden
      />
      <div className="splash-void" aria-hidden />
      <div className="splash-grain" aria-hidden />

      <div className="splash-center">
        {!showHero ? (
          <div
            className="splash-lockup"
            data-phase={phase}
            aria-label="Matching Outfit Design Engine"
          >
            {PHRASE.map((word, wi) => (
              <span key={word} className="splash-word">
                {word.split("").map((ch, li) => {
                  const keep = li === 0;
                  const letter = KEEP[wi];
                  return (
                    <span
                      key={`${word}-${li}`}
                      className={keep ? cn("splash-keep", `splash-keep-${letter.toLowerCase()}`) : "splash-drop"}
                    >
                      {keep && letter === "O" ? (
                        <>
                          <span className="splash-o-glyph">O</span>
                          <span className="splash-o-iris" aria-hidden>
                            <ModeIris />
                          </span>
                        </>
                      ) : (
                        ch
                      )}
                    </span>
                  );
                })}
              </span>
            ))}
          </div>
        ) : (
          <div className="splash-hero">
            <ModeWordmark size="hero" className="splash-mode" />
            <div className="splash-burst" aria-hidden>
              <i />
              <i />
              <i />
              <i />
              <i />
              <b />
              <b />
              <b />
              <b />
              <b />
              <b />
              <b />
              <b />
            </div>
          </div>
        )}
      </div>

      {phase !== "fly" ? (
        <p className="splash-sub">{phase === "phrase" ? "Vol. I · The House" : "Tap to enter"}</p>
      ) : null}
    </div>
  );
}
