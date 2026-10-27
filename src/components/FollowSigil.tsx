"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";

export function FollowSigil({
  linked,
  onToggle,
  size = "md",
  className,
}: {
  linked: boolean;
  onToggle: () => void | Promise<void>;
  size?: "sm" | "md";
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const holo = `sigil-holo-${uid}`;
  const core = `sigil-core-${uid}`;
  const gold = `sigil-gold-${uid}`;
  const bloom = `sigil-bloom-${uid}`;

  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      className={cn("follow-sigil", `follow-sigil--${size}`, linked ? "is-linked" : "is-open", className)}
      aria-label={linked ? "Unfollow" : "Follow"}
      aria-pressed={linked}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        void Promise.resolve(onToggle()).finally(() => setBusy(false));
      }}
    >
      <span className="follow-sigil-well" aria-hidden>
        <svg viewBox="0 0 64 64" className="follow-sigil-mark">
          <defs>
            <radialGradient id={bloom} cx="50%" cy="52%" r="50%">
              <stop offset="0%" stopColor="#7ee8ff" stopOpacity="0.55" />
              <stop offset="42%" stopColor="#e23e8c" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#07070a" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={holo} x1="18" y1="16" x2="48" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9af6ff" />
              <stop offset="40%" style={{ stopColor: "var(--mode-gold-hi)" }} />
              <stop offset="74%" stopColor="#ff6eb4" />
              <stop offset="100%" stopColor="#7ee8ff" />
            </linearGradient>
            <linearGradient id={core} x1="20" y1="18" x2="46" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f7fbff" />
              <stop offset="30%" stopColor="#8eebff" />
              <stop offset="58%" style={{ stopColor: "var(--mode-gold-hi)" }} />
              <stop offset="82%" stopColor="#ff8ac4" />
              <stop offset="100%" stopColor="#d5dbe6" />
            </linearGradient>
            <linearGradient id={gold} x1="8" y1="32" x2="56" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" style={{ stopColor: "var(--mode-gold-lo)" }} stopOpacity="0.35" />
              <stop offset="48%" stopColor="#ffe7a8" />
              <stop offset="100%" style={{ stopColor: "var(--mode-gold-hi)" }} stopOpacity="0.4" />
            </linearGradient>
          </defs>
          <circle className="follow-sigil-bloom" cx="32" cy="33" r="20" fill={`url(#${bloom})`} />
          <ellipse
            className="follow-sigil-seal"
            cx="32"
            cy="34"
            rx="23"
            ry="7.4"
            fill="none"
            stroke={`url(#${gold})`}
          />
          <g className="follow-sigil-spin follow-sigil-spin-a">
            <ellipse
              className="follow-sigil-orbit follow-sigil-orbit-a"
              cx="32"
              cy="32"
              rx="17.5"
              ry="7"
              transform="rotate(-30 32 32)"
              fill="none"
              stroke="#7ee8ff"
            />
          </g>
          <g className="follow-sigil-spin follow-sigil-spin-b">
            <ellipse
              className="follow-sigil-orbit follow-sigil-orbit-b"
              cx="32"
              cy="32"
              rx="16"
              ry="6.4"
              transform="rotate(36 32 32)"
              fill="none"
              stroke="#ff6eb4"
            />
          </g>
          <path
            className="follow-sigil-core-fill"
            d="M32 19.5 43.2 32 32 44.5 20.8 32 Z"
            fill={`url(#${core})`}
          />
          <path
            className="follow-sigil-core-line"
            d="M32 19.5 43.2 32 32 44.5 20.8 32 Z"
            fill="none"
            stroke={`url(#${holo})`}
          />
          <path className="follow-sigil-facet" d="M32 24.2 38.2 32 32 39.8 25.8 32 Z" fill="#f7fbff" />
        </svg>
      </span>
    </button>
  );
}
