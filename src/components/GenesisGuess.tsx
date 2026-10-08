"use client";

import { GENESIS_GUESS_LINE, GENESIS_LOCKUP, GENESIS_PRIVACY_LINE } from "@/lib/genesis/persona";
import { colorName } from "@/lib/genesis/palette";
import { cn } from "@/lib/utils";

/** "Genesis · Fashion Sense" lockup with the on-device privacy line. */
export function GenesisBadge({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]",
        className,
      )}
    >
      <span className="text-[var(--accent-gold)]">{GENESIS_LOCKUP}</span>
      {!compact && <span aria-hidden>·</span>}
      {!compact && <span>{GENESIS_PRIVACY_LINE}</span>}
    </p>
  );
}

/** Heading for a Genesis guess with its confidence. */
export function GenesisGuessHeader({ confidence }: { confidence?: number }) {
  const pct = typeof confidence === "number" ? Math.round(confidence * 100) : null;
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-[10px] uppercase tracking-[0.24em] text-[var(--accent-gold)]">{GENESIS_GUESS_LINE}</p>
      {pct != null && (
        <p className="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
          {pct >= 60 ? "Fairly sure" : pct >= 40 ? "Best guess" : "Low confidence"} · {pct}%
        </p>
      )}
    </div>
  );
}

/** Tap-to-fix chip row. Swatch mode renders colour chips with friendly names. */
export function GenesisChips({
  label,
  options,
  value,
  onPick,
  swatch = false,
}: {
  label: string;
  options: string[];
  value: string;
  onPick: (v: string) => void;
  swatch?: boolean;
}) {
  // Keep Genesis' ranking stable when a chip is tapped; add a custom value up front.
  const ranked = [...new Set(options.filter(Boolean))];
  const list = value && !ranked.some((o) => o.toUpperCase() === value.toUpperCase()) ? [value, ...ranked] : ranked;
  if (!list.length) return null;
  return (
    <div>
      <p className="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">{label}</p>
      <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
        {list.map((opt) => {
          const on = opt.toUpperCase() === value.toUpperCase();
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(opt)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] tracking-[0.04em]",
                on
                  ? "border-[var(--accent-gold)] text-[var(--accent-gold)]"
                  : "border-[var(--line)] text-[var(--text-muted)]",
              )}
            >
              {swatch && (
                <span className="h-3 w-3 rounded-full border border-white/25" style={{ background: opt }} />
              )}
              {swatch ? colorName(opt) : opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}
