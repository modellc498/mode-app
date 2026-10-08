"use client";

import { apiFetch } from "@/lib/api-local";

import { useEffect, useState } from "react";
import { extractPaletteFromImage, fallbackPalette, dotPositions, uniqueHexes } from "@/lib/color-scan";
import { cn } from "@/lib/utils";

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
  const [hexes, setHexes] = useState<string[]>(() => fallbackPalette(seed, lookHex));
  const [phase, setPhase] = useState<"sweep" | "settle">("sweep");

  useEffect(() => {
    let live = true;
    setPhase("sweep");
    const t = window.setTimeout(() => {
      if (live) setPhase("settle");
    }, 1100);
    void extractPaletteFromImage(imageUrl).then((found) => {
      if (!live) return;
      const next = uniqueHexes(found);
      if (next.length >= 3) setHexes(next);
    });
    void apiFetch("/api/gemini/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl, seed, lookHex }),
    })
      .then((r) => r.json())
      .then((json) => {
        if (!live || !Array.isArray(json.hexes) || json.hexes.length < 3) return;
        const next = uniqueHexes(json.hexes);
        if (next.length >= 3) setHexes(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [imageUrl, lookHex, seed]);

  const dots = dotPositions(hexes.length);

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
      {dots.map((d, i) => (
        <span
          key={`dot-${i}-${hexes[i] ?? "x"}`}
          className={cn(
            "scan-dot absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 shadow-[0_0_12px_rgba(0,0,0,0.45)]",
            phase === "settle" ? "opacity-100" : "opacity-0",
          )}
          style={{
            left: `${d.x}%`,
            top: `${d.y}%`,
            background: hexes[i] || "#888",
            transitionDelay: `${140 + i * 70}ms`,
          }}
        />
      ))}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap gap-1.5">
        {hexes.map((h, i) => (
          <span
            key={`hex-${i}-${h}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-2 py-0.5 font-mono text-[9px] tracking-[0.08em] text-white backdrop-blur-md"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: h }} />
            {h}
          </span>
        ))}
      </div>
    </>
  );
}
