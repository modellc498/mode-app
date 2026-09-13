"use client";

import { useEffect, useState } from "react";
import { ModeMark } from "@/components/ModeMark";
import { ModeIris } from "@/components/ModeWordmark";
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

export function SplashScreen({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<"phrase" | "compress" | "mark">("phrase");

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
      setPhase("mark");
      return;
    }
    const compress = window.setTimeout(() => setPhase("compress"), 1600);
    const mark = window.setTimeout(() => setPhase("mark"), 2700);
    return () => {
      window.clearTimeout(compress);
      window.clearTimeout(mark);
    };
  }, []);

  useEffect(() => {
    if (splashAlreadyDone() || phase !== "mark") return;
    if (window.__MODE_SPLASH_TIMER != null) return;
    window.__MODE_SPLASH_TIMER = window.setTimeout(() => {
      markSplashDone();
    }, 3200);
  }, [phase]);

  return (
    <div
      className="relative flex h-full min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#0B0B0C] text-white"
      onClick={() => markSplashDone()}
      onKeyDown={(e) => e.key === "Enter" && markSplashDone()}
      role="button"
      tabIndex={0}
    >
      <div className="velvet-shift pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 opacity-40 mix-blend-screen">
        <div className="absolute left-[-20%] top-[-10%] h-[50%] w-[70%] rounded-full bg-[radial-gradient(circle,rgba(30,77,183,0.45),transparent_62%)] blur-2xl" />
        <div className="absolute bottom-[-10%] right-[-10%] h-[55%] w-[60%] rounded-full bg-[radial-gradient(circle,rgba(226,62,140,0.35),transparent_60%)] blur-2xl" />
        <div className="absolute left-[20%] bottom-[10%] h-[40%] w-[50%] rounded-full bg-[radial-gradient(circle,rgba(232,184,74,0.18),transparent_60%)] blur-2xl" />
      </div>

      <ModeMark
        size={168}
        className="splash-logo relative z-10 mb-10 h-40 w-40 drop-shadow-[0_20px_50px_rgba(0,0,0,0.35)]"
      />

      <div className="relative z-10 px-6 text-center">
        <div
          className={cn("splash-lockup", phase === "mark" && "mode-sheen")}
          data-phase={phase}
          aria-label={phase === "mark" ? "MODE" : "Matching Outfit Design Engine"}
        >
          {PHRASE.map((word, wi) => (
            <span key={word} className="splash-word">
              {word.split("").map((ch, li) => {
                const keep = li === 0;
                const letter = KEEP[wi];
                const marked = phase === "mark" && keep;
                return (
                  <span
                    key={`${word}-${li}`}
                    className={
                      keep
                        ? cn(
                            "splash-keep",
                            `splash-keep-${letter.toLowerCase()}`,
                            marked && letter !== "O" && `mode-letter mode-${letter.toLowerCase()}`,
                            marked && letter === "O" && "mode-letter mode-o",
                          )
                        : "splash-drop"
                    }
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
        <p className="mt-8 text-[11px] uppercase tracking-[0.42em] text-white/40">
          Atelier OS · Twenty Thirty
        </p>
        <p className="mt-10 text-[10px] uppercase tracking-[0.32em] text-white/35">
          Tap to enter
        </p>
      </div>
    </div>
  );
}
