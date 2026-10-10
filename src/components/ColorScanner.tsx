"use client";

import { apiFetch } from "@/lib/api-local";

import { useEffect, useRef, useState } from "react";
import { fallbackColors, scanImageColors, type ScanColor } from "@/lib/color-scan";
import { resolveMediaUrl } from "@/lib/media-store";
import { cn } from "@/lib/utils";

/**
 * Fashion Sense Scan overlay. Gemini reads the photo's colours (on-device read shows first and is the offline fallback)
 * (Lab k-means, backdrop ignored) and pins each one where it sits. The seed
 * palette is only a placeholder and never overwrites a real reading.
 */
export function ColorScanner({
  imageUrl,
  seed,
  lookHex,
  enabled = true,
}: {
  imageUrl: string;
  seed?: string[];
  lookHex?: string;
  enabled?: boolean;
}) {
  const [colors, setColors] = useState<ScanColor[]>(() => fallbackColors(seed, lookHex));
  const [phase, setPhase] = useState<"sweep" | "settle">("sweep");
  const real = useRef(false);
  const seedKey = (seed ?? []).join(",");

  useEffect(() => {
    let live = true;
    real.current = false;
    setColors(fallbackColors(seed, lookHex));
    setPhase("sweep");
    const t = window.setTimeout(() => {
      if (live) setPhase("settle");
    }, 1100);
    void (async () => {
      const src = await resolveMediaUrl(imageUrl).catch(() => imageUrl);
      // On-device read first so the sweep lands fast; Gemini's read replaces it.
      const found = await scanImageColors(src, 5).catch(() => []);
      if (!live) return;
      if (found.length >= 3) {
        real.current = true;
        setColors(found);
      }
      const json = await apiFetch("/api/gemini/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: src, seed, lookHex }),
      })
        .then((r) => r.json())
        .catch(() => null);
      if (!live || !json) return;
      if (json.provider === "gemini" && Array.isArray(json.hexes) && json.hexes.length >= 3) {
        real.current = true;
        setColors(fallbackColors(json.hexes as string[]));
        return;
      }
      if (real.current) return;
      if (Array.isArray(json.colors) && json.colors.length >= 3) {
        real.current = true;
        setColors(json.colors as ScanColor[]);
      } else if (Array.isArray(json.hexes) && json.hexes.length >= 3) {
        setColors(fallbackColors(json.hexes as string[]));
      }
    })();
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // seedKey stands in for the seed array identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl, lookHex, seedKey]);

  if (!enabled) return null;

  return (
    <>
      <div
        className={cn(
          "pointer-events-none absolute inset-0 overflow-hidden",
          phase === "sweep" ? "opacity-100" : "opacity-0 transition-opacity duration-500",
        )}
      >
        <div className="scan-sweep" />
      </div>
      {colors.map((c, i) => (
        <span
          key={`dot-${i}-${c.hex}`}
          title={c.name}
          className={cn(
            "scan-dot absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 shadow-[0_0_12px_rgba(0,0,0,0.45)]",
            phase === "settle" ? "opacity-100" : "opacity-0",
          )}
          style={{
            left: `${c.x}%`,
            top: `${c.y}%`,
            background: c.hex,
            transitionDelay: `${140 + i * 70}ms`,
          }}
        />
      ))}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap gap-1.5">
        {colors.map((c, i) => (
          <span
            key={`hex-${i}-${c.hex}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-2 py-0.5 text-[9px] tracking-[0.08em] text-white backdrop-blur-md"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: c.hex }} />
            {c.name}
            <span className="font-mono opacity-60">{c.hex}</span>
          </span>
        ))}
      </div>
    </>
  );
}
