"use client";

import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";

const PHRASE = ["MATCHING", "OUTFIT", "DESIGN", "ENGINE"] as const;
const KEEP = new Set(["M", "O", "D", "E"]);

export function SplashScreen({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<"full" | "fade" | "mode" | "out">("full");

  const letters = useMemo(() => {
    const out: { ch: string; keep: boolean; id: string }[] = [];
    PHRASE.forEach((word, wi) => {
      word.split("").forEach((ch, i) => {
        out.push({ ch, keep: i === 0 && KEEP.has(ch), id: `${wi}-${i}` });
      });
      if (wi < PHRASE.length - 1) {
        out.push({ ch: " ", keep: false, id: `sp-${wi}` });
      }
    });
    return out;
  }, []);

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase("fade"), 1100);
    const t2 = window.setTimeout(() => setPhase("mode"), 2800);
    const t3 = window.setTimeout(() => setPhase("out"), 4300);
    const t4 = window.setTimeout(() => onDone(), 5000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [onDone]);

  return (
    <div
      className="relative flex h-full min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#0B0B0C] text-white"
      onClick={onDone}
      onKeyDown={(e) => e.key === "Enter" && onDone()}
      role="button"
      tabIndex={0}
    >
      <div className="velvet-shift pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 opacity-40 mix-blend-screen">
        <div className="absolute left-[-20%] top-[-10%] h-[50%] w-[70%] rounded-full bg-[radial-gradient(circle,rgba(30,77,183,0.45),transparent_62%)] blur-2xl" />
        <div className="absolute bottom-[-10%] right-[-10%] h-[55%] w-[60%] rounded-full bg-[radial-gradient(circle,rgba(226,62,140,0.35),transparent_60%)] blur-2xl" />
        <div className="absolute left-[20%] bottom-[10%] h-[40%] w-[50%] rounded-full bg-[radial-gradient(circle,rgba(232,184,74,0.18),transparent_60%)] blur-2xl" />
      </div>

      <motion.img
        src="/mode-logo.png"
        alt="MODE"
        width={168}
        height={168}
        className="relative z-10 mb-10 h-40 w-40 object-contain drop-shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
        initial={{ opacity: 0, scale: 0.9, filter: "blur(8px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
      />

      <div className="relative z-10 px-6 text-center">
        <div
          className="flex flex-wrap items-center justify-center gap-x-[0.12em] text-[11px] font-medium uppercase tracking-[0.34em] sm:text-[13px]"
          style={{ fontFamily: "var(--font-sans), system-ui, sans-serif" }}
        >
          {letters.map((l, i) => {
            const hide = phase !== "full" && !l.keep;
            const gather = phase === "mode" || phase === "out";
            return (
              <motion.span
                key={l.id}
                className={l.ch === " " ? "inline-block w-[0.45em]" : "inline-block"}
                initial={{ opacity: 1, y: 0, scale: 1 }}
                animate={
                  hide
                    ? { opacity: 0, y: 6, scale: 0.96, filter: "blur(6px)" }
                    : gather && l.keep
                      ? { opacity: 1, y: 0, scale: 1.15, letterSpacing: "0.42em" }
                      : { opacity: 1 }
                }
                transition={{
                  duration: 0.85,
                  delay: hide ? 0.03 * i : gather ? 0.04 * i : 0,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                {l.ch === " " ? "" : l.ch}
              </motion.span>
            );
          })}
        </div>

        <motion.p
          className="mt-8 text-[11px] uppercase tracking-[0.42em] text-white/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: phase === "mode" || phase === "out" ? 1 : 0 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        >
          Matching Outfit Design Engine
        </motion.p>
        <p className="mt-10 text-[10px] uppercase tracking-[0.32em] text-white/35">
          Tap to enter
        </p>
      </div>

      <motion.div
        className="pointer-events-none absolute inset-0 z-20 bg-[#0B0B0C]"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase === "out" ? 1 : 0 }}
        transition={{ duration: 0.6 }}
      />
    </div>
  );
}
