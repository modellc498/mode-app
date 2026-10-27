"use client";
import type { ProductTag } from "@/lib/types";

/** Gold pins over a post photo. Parent must be `relative`. */
export function TagPins({ tags, onPin, showLabels = true }: { tags: ProductTag[]; onPin?: (t: ProductTag) => void; showLabels?: boolean }) {
  return (
    <>
      {tags.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={(e) => { e.stopPropagation(); onPin?.(t); }}
          className="absolute z-[3] flex -translate-y-1/2 items-center gap-2"
          style={{ left: `${t.x}%`, top: `${t.y}%` }}
          aria-label={`Shop ${t.name}`}
        >
          <span className="h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[color:var(--mode-gold)] shadow-[0_0_12px_var(--mode-gold)]" />
          {showLabels && (
            <span className="max-w-[150px] truncate rounded-full border border-[color:color-mix(in_srgb,_var(--mode-gold)_70%,_transparent)] bg-black/75 px-2.5 py-1 text-[11px] text-[#f4ead2] backdrop-blur-md">
              {t.name}
            </span>
          )}
        </button>
      ))}
    </>
  );
}

/** Required FTC disclosure chip, shown on every post that has product tags. Not removable by the poster. */
export function CommissionChip({ className = "" }: { className?: string }) {
  return (
    <span className={`rounded-full border border-[color:var(--mode-gold)] bg-black/60 px-2.5 py-1 text-[10px] font-medium tracking-wide text-[color:var(--mode-gold)] backdrop-blur-md ${className}`}>
      Earns commission
    </span>
  );
}
