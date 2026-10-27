import { useId } from "react";
import { cn } from "@/lib/utils";

export function ModeIris() {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 36 36" className="mode-iris" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-ring`} x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#f2eee6" />
          <stop offset="38%" style={{ stopColor: "var(--mode-gold-lo)" }} />
          <stop offset="72%" stopColor="#8a8070" />
          <stop offset="100%" stopColor="#d8d2c6" />
        </linearGradient>
        <linearGradient id={`${uid}-prism`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#3d7eff" />
          <stop offset="20%" stopColor="#2ef0d8" />
          <stop offset="42%" stopColor="#ffd400" />
          <stop offset="64%" stopColor="#ff5c1a" />
          <stop offset="82%" stopColor="#ff2d95" />
          <stop offset="100%" stopColor="#a855ff" />
        </linearGradient>
        <radialGradient id={`${uid}-glass`} cx="34%" cy="28%" r="70%">
          <stop offset="0%" stopColor="rgba(246,243,238,0.38)" />
          <stop offset="52%" stopColor="rgba(18,18,22,0.2)" />
          <stop offset="100%" stopColor="rgba(8,8,10,0.72)" />
        </radialGradient>
      </defs>
      <circle cx="18" cy="18" r="16.4" fill="#161618" />
      <circle
        cx="18"
        cy="18"
        r="15.7"
        fill="none"
        stroke={`url(#${uid}-ring)`}
        strokeWidth="1.85"
        className="mode-iris-ring"
      />
      {Array.from({ length: 28 }, (_, i) => (
        <rect
          key={i}
          x="17.72"
          y="1.35"
          width="0.56"
          height="1.35"
          rx="0.2"
          fill="#d8d2c6"
          opacity="0.55"
          transform={`rotate(${(i * 360) / 28} 18 18)`}
        />
      ))}
      <circle cx="18" cy="18" r="13.15" fill={`url(#${uid}-glass)`} />
      <g className="mode-iris-leaves">
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            className="mode-iris-blade"
            d="M18 18 L17.2 4.2 Q21.6 4.7 26.6 8.05 Q23.2 13.4 18 18 Z"
            transform={`rotate(${i * 30} 18 18)`}
          />
        ))}
      </g>
      <circle
        className="mode-iris-prism"
        cx="18"
        cy="18"
        r="15.7"
        fill="none"
        stroke={`url(#${uid}-prism)`}
        strokeWidth="2.1"
      />
      <circle className="mode-iris-flash" cx="18" cy="18" r="15.2" />
      <circle className="mode-iris-spark" cx="18" cy="18" r="1.05" />
    </svg>
  );
}

export function ModeWordmark({
  size = "md",
  className,
  sheen = true,
  variant = "metal",
}: {
  size?: "sm" | "md" | "lg" | "hero";
  className?: string;
  sheen?: boolean;
  variant?: "metal" | "desk" | "prism" | "type";
}) {
  const scale = {
    sm: "text-[15px]",
    md: "text-[28px]",
    lg: "text-[40px]",
    hero: "text-[52px] sm:text-[60px]",
  }[size];

  if (variant === "type") {
    return (
      <span className={cn("mode-type", scale, className)} aria-label="MODE">
        MODE
      </span>
    );
  }

  return (
    <span
      className={cn(
        "mode-wordmark relative inline-flex items-center select-none",
        variant === "desk" && "is-desk",
        variant === "prism" && "is-prism",
        scale,
        sheen && "mode-sheen",
        className,
      )}
      aria-label="MODE"
    >
      <span className="mode-letter mode-m">M</span>
      <span className="mode-letter mode-o">
        <ModeIris />
      </span>
      <span className="mode-letter mode-d">D</span>
      <span className="mode-letter mode-e">E</span>
      <span className="mode-aurora" aria-hidden />
    </span>
  );
}
