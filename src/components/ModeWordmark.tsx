import { useId } from "react";
import { cn } from "@/lib/utils";

export function ModeIris() {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 36 36" className="mode-iris" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-ring`} x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#e8e2d6" />
          <stop offset="42%" stopColor="#c9a227" />
          <stop offset="100%" stopColor="#8a8070" />
        </linearGradient>
        <linearGradient id={`${uid}-prism`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e4db7" />
          <stop offset="22%" stopColor="#2ec4b6" />
          <stop offset="44%" stopColor="#c9a227" />
          <stop offset="66%" stopColor="#f26a3a" />
          <stop offset="88%" stopColor="#e23e8c" />
          <stop offset="100%" stopColor="#1e4db7" />
        </linearGradient>
        <radialGradient id={`${uid}-glass`} cx="34%" cy="30%" r="70%">
          <stop offset="0%" stopColor="rgba(246,243,238,0.4)" />
          <stop offset="55%" stopColor="rgba(30,77,183,0.14)" />
          <stop offset="100%" stopColor="rgba(12,12,14,0.48)" />
        </radialGradient>
      </defs>
      <circle cx="18" cy="18" r="13.05" fill={`url(#${uid}-glass)`} />
      <g className="mode-iris-leaves">
        {Array.from({ length: 10 }, (_, i) => (
          <path
            key={i}
            className="mode-iris-blade"
            d="M18 18 L17.35 4.55 Q21.8 5.05 26.2 8.4 Q23.4 13.6 18 18 Z"
            transform={`rotate(${i * 36} 18 18)`}
          />
        ))}
      </g>
      <path
        className="mode-iris-wave"
        d="M28.4 9.2 C31.6 13.1 32.4 18.6 29.8 23.4"
        fill="none"
        stroke={`url(#${uid}-prism)`}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle
        className="mode-iris-ring"
        cx="18"
        cy="18"
        r="15.55"
        fill="none"
        stroke={`url(#${uid}-ring)`}
        strokeWidth="2.2"
      />
      <circle
        className="mode-iris-prism"
        cx="18"
        cy="18"
        r="15.55"
        fill="none"
        stroke={`url(#${uid}-prism)`}
        strokeWidth="2.35"
      />
      <circle className="mode-iris-flash" cx="18" cy="18" r="15.2" />
      <circle className="mode-iris-spark" cx="18" cy="18" r="1.1" />
    </svg>
  );
}

export function ModeWordmark({
  size = "md",
  className,
  sheen = true,
}: {
  size?: "sm" | "md" | "lg" | "hero";
  className?: string;
  sheen?: boolean;
}) {
  const scale = {
    sm: "text-[15px]",
    md: "text-[22px]",
    lg: "text-[34px]",
    hero: "text-[48px] sm:text-[56px]",
  }[size];

  return (
    <span
      className={cn(
        "mode-wordmark relative inline-flex items-center select-none",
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
    </span>
  );
}
