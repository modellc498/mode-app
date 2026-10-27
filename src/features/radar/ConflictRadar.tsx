"use client";

import { Button } from "@/components/ui/button";
import type { ClosetItem, ConflictRadarResult } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ConflictRadarOverlay({
  radar,
  onClose,
  onSoften,
  onProceed,
  proceedLabel = "Publish anyway",
}: {
  radar: ConflictRadarResult;
  onClose: () => void;
  onSoften?: () => void;
  onProceed: () => void;
  proceedLabel?: string;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center pb-24">
      <button
        type="button"
        className="absolute inset-0 bg-black/45 backdrop-blur-md"
        onClick={onClose}
        aria-label="Dismiss radar"
      />
      <div className="relative z-10 mb-4 w-[min(100%,400px)] rounded-[28px] border border-white/15 bg-[var(--glass-strong)] p-5 shadow-2xl backdrop-blur-2xl">
        <p className="text-[10px] uppercase tracking-[0.32em] text-[var(--text-muted)]">
          Conflict Radar
        </p>
        <div className="mt-3 flex items-end justify-between">
          <h3 className="text-xl tracking-tight">Harmony {radar.score}</h3>
          <div className="flex gap-1.5">
            {radar.findings.length === 0 ? (
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-teal)]" />
            ) : (
              radar.findings.map((f) => (
                <span
                  key={f.id}
                  className={cn(
                    "h-2.5 w-2.5 rounded-full",
                    f.severity === "hard" && "bg-[var(--accent-magenta)]",
                    f.severity === "mid" && "bg-[var(--accent-orange)]",
                    f.severity === "soft" && "bg-[var(--accent-gold-base,var(--mode-gold))]",
                  )}
                />
              ))
            )}
          </div>
        </div>
        {radar.findings.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            Clean interval. Color, pattern scale, and formality agree.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {radar.findings.map((f) => (
              <div key={f.id} className="rounded-2xl border border-[var(--line)] p-3">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--accent-gold)]">
                  {f.kind} · {f.severity}
                </p>
                <p className="mt-1 text-sm">{f.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  {f.detail}
                </p>
                <p className="mt-2 text-xs text-[var(--accent-teal)]">{f.soften}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 flex gap-2">
          {onSoften && radar.findings.length > 0 && (
            <Button className="flex-1" variant="accent" onClick={onSoften}>
              Auto-soften
            </Button>
          )}
          <Button className="flex-1" variant="outline" onClick={onProceed}>
            {proceedLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function RadarMini({ items, caption }: { items: ClosetItem[]; caption?: string }) {
  void items;
  void caption;
  return null;
}
