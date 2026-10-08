"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const LETTERS = ["M", "O", "D", "E"] as const;
const STEP_MS = 420;
const HOLD_MS = 380;
const KEY = "mode-feed-aurora-done";

function feedAuroraDone() {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function markFeedAuroraDone() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    /* private mode */
  }
}

/**
 * Plain black modern MODE text for the feed.
 * First session only: aurora illuminates M → O → D → E, then settles to black.
 */
export function FeedModeTitle({ className }: { className?: string }) {
  const [lit, setLit] = useState<-1 | 0 | 1 | 2 | 3 | 4>(-1);
  const [premiere, setPremiere] = useState(false);

  useEffect(() => {
    if (feedAuroraDone()) {
      setLit(4);
      setPremiere(false);
      return;
    }
    setPremiere(true);
    setLit(-1);
    const timers: number[] = [];
    LETTERS.forEach((_, i) => {
      timers.push(
        window.setTimeout(() => setLit(i as 0 | 1 | 2 | 3), 180 + i * STEP_MS),
      );
    });
    timers.push(
      window.setTimeout(() => {
        setLit(4);
        setPremiere(false);
        markFeedAuroraDone();
      }, 180 + LETTERS.length * STEP_MS + HOLD_MS),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  return (
    <span
      className={cn("feed-mode-title", premiere && "is-premiere", className)}
      aria-label="MODE"
    >
      {LETTERS.map((ch, i) => (
        <span
          key={ch}
          className={cn(
            "feed-mode-letter",
            lit === i && "is-lit",
            lit === 4 && "is-rest",
            lit > i && lit < 4 && "is-dim",
          )}
          data-i={i}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}
