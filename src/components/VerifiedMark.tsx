import type { AtelierBadge } from "@/lib/types";
import { cn } from "@/lib/utils";

const LABEL: Record<AtelierBadge, string> = {
  user: "Verified human",
  company: "Verified company",
  ai: "Verified AI",
};

export function VerifiedMark({
  badge,
  size = "sm",
}: {
  badge?: AtelierBadge | null;
  size?: "sm" | "lg";
}) {
  if (!badge) return null;
  return (
    <span
      className={cn("verified-mark", `is-${badge}`, size === "lg" && "is-lg")}
      role="img"
      aria-label={LABEL[badge]}
    >
      <svg viewBox="0 0 16 16" aria-hidden>
        <path
          d="M3.5 8.2 6.6 11.3 12.6 4.7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
