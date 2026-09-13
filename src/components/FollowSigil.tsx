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
  const mercury = `sigil-mercury-${uid}`;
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
        <svg viewBox="0 0 40 40" className="follow-sigil-mark">
          <defs>
            <linearGradient id={holo} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7ee8ff" />
              <stop offset="38%" stopColor="#c9a227" />
              <stop offset="72%" stopColor="#e23e8c" />
              <stop offset="100%" stopColor="#7ee8ff" />
            </linearGradient>
            <linearGradient id={mercury} x1="10" y1="6" x2="30" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f7fbff" />
              <stop offset="35%" stopColor="#b7c0cc" />
              <stop offset="62%" stopColor="#f3efe6" />
              <stop offset="100%" stopColor="#8a8378" />
            </linearGradient>
          </defs>
          <ellipse
            className="follow-sigil-orbit follow-sigil-orbit-a"
            cx="20"
            cy="20"
            rx="12.2"
            ry="6.6"
            transform="rotate(-36 20 20)"
            fill="none"
            stroke={`url(#${linked ? mercury : holo})`}
          />
          <ellipse
            className="follow-sigil-orbit follow-sigil-orbit-b"
            cx="20"
            cy="20"
            rx="12.2"
            ry="6.6"
            transform="rotate(36 20 20)"
            fill="none"
            stroke={`url(#${linked ? mercury : holo})`}
          />
          <path
            className="follow-sigil-lock"
            d="M20 13.4 24.4 20 20 26.6 15.6 20 Z"
            fill={linked ? `url(#${mercury})` : "none"}
            stroke={`url(#${holo})`}
          />
          <g className="follow-sigil-halo">
            <circle className="follow-sigil-pip" cx="20" cy="7.2" r="1.55" fill={`url(#${holo})`} />
            <path
              d="M20 5.55 A14.45 14.45 0 0 1 34.45 20"
              fill="none"
              stroke={`url(#${holo})`}
              strokeLinecap="round"
            />
          </g>
        </svg>
      </span>
    </button>
  );
}
