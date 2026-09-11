"use client";

import { useEffect } from "react";
import { ModeMark } from "@/components/ModeMark";
import { ModeWordmark } from "@/components/ModeWordmark";

const PHRASE = ["MATCHING", "OUTFIT", "DESIGN", "ENGINE"] as const;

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
    if (window.__MODE_SPLASH_TIMER == null) {
      window.__MODE_SPLASH_TIMER = window.setTimeout(() => {
        markSplashDone();
      }, 5200);
    }
    return () => window.removeEventListener("mode-splash-done", finish);
  }, [onDone]);

  const letters: { ch: string; keep: boolean; id: string; i: number }[] = [];
  let i = 0;
  PHRASE.forEach((word, wi) => {
    word.split("").forEach((ch, li) => {
      letters.push({ ch, keep: li === 0, id: `${wi}-${li}`, i: i++ });
    });
    if (wi < PHRASE.length - 1) {
      letters.push({ ch: " ", keep: false, id: `sp-${wi}`, i: i++ });
    }
  });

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
        <div className="flex flex-wrap items-center justify-center gap-x-[0.12em] text-[11px] font-medium uppercase tracking-[0.34em] sm:text-[13px]">
          {letters.map((l) => (
            <span
              key={l.id}
              className={
                l.ch === " "
                  ? "inline-block w-[0.45em]"
                  : l.keep
                    ? "splash-keep inline-block"
                    : "splash-drop inline-block"
              }
              style={{ animationDelay: l.keep ? "2.8s" : `${1.05 + l.i * 0.03}s` }}
            >
              {l.ch === " " ? "" : l.ch}
            </span>
          ))}
        </div>
        <div className="splash-sub mt-8">
          <ModeWordmark size="lg" />
        </div>
        <p className="mt-3 text-[11px] uppercase tracking-[0.42em] text-white/40">
          Matching Outfit Design Engine
        </p>
        <p className="mt-10 text-[10px] uppercase tracking-[0.32em] text-white/35">
          Tap to enter
        </p>
      </div>
    </div>
  );
}
