"use client";

import { ChevronLeft } from "lucide-react";
import { FashionImg } from "@/components/FashionImg";
import { EmptyState, MagSpinner } from "@/components/Avatar";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { buildGarmentDna } from "@/lib/fashion-engine";
import { paths } from "@/lib/paths";
import type { ClosetItem, SavedOutfit } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

export function GarmentDnaScreen({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { docs: closet, ready } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const { docs: outfits } = useLiveCollection<SavedOutfit>(
    user ? paths.savedOutfits(user.uid) : null,
  );
  const item = closet.find((c) => c.id === itemId);
  if (!ready) {
    return (
      <div className="absolute inset-0 z-50 bg-[var(--bg)] pt-[var(--safe-top)]">
        <MagSpinner />
      </div>
    );
  }
  if (!item) {
    return (
      <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] pt-[var(--safe-top)]">
        <button type="button" className="p-4" onClick={onClose}>
          Close
        </button>
        <EmptyState title="Piece missing" body="This garment is no longer on the private rack." />
      </div>
    );
  }
  const dna = buildGarmentDna(item, closet, outfits);

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] pb-12 pt-[var(--safe-top)]">
      <div className="flex items-center justify-between px-4 py-3">
        <p className="text-[10px] uppercase tracking-[0.32em] text-[var(--text-muted)]">
          Garment DNA
        </p>
        <button type="button" onClick={onClose} aria-label="Close">
          <ChevronLeft />
        </button>
      </div>
      <div className="px-5">
        <FashionImg
          src={item.imageUrl}
          alt={item.name}
          className="aspect-[4/5] w-full rounded-[28px]"
        />
        <h1 className="mt-5 text-3xl tracking-tight">{item.name}</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {item.itemCategory} · dossier
        </p>

        <section className="mt-8">
          <Eyebrow>dominantHexCode timeline</Eyebrow>
          <div className="mt-3 space-y-3">
            {dna.hexTimeline.map((h) => (
              <div key={h.at + h.note} className="flex items-center gap-3">
                <span
                  className="h-12 w-12 rounded-full border border-white/15 shadow-inner"
                  style={{ background: h.hex }}
                />
                <div>
                  <p className="font-mono text-sm">{h.hex}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {h.note} · {timeAgo(h.at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-8 rounded-[24px] border border-[var(--line)] bg-[var(--glass)] p-4 backdrop-blur-xl">
          <Eyebrow>materialComposition</Eyebrow>
          <p className="mt-2 text-lg">{item.materialComposition}</p>
        </section>

        <section className="mt-8">
          <Eyebrow>Inferred wear occasions</Eyebrow>
          <div className="mt-3 flex flex-wrap gap-2">
            {dna.occasions.map((o) => (
              <span
                key={o}
                className="rounded-full border border-[var(--line)] px-3 py-1 text-[11px] uppercase tracking-[0.16em]"
              >
                {o}
              </span>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <Eyebrow>Paired well with</Eyebrow>
          {dna.pairedWith.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-muted)]">
              No saved outfit matches yet. Run Fashion Sense and file the look.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {dna.pairedWith.map((p) => (
                <div key={p.id} className="flex items-center gap-3">
                  <FashionImg src={p.imageUrl} alt="" className="h-14 w-14 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{p.name}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {p.count} filed match{p.count === 1 ? "" : "es"}
                    </p>
                  </div>
                  <span className="h-4 w-4 rounded-full" style={{ background: p.hex }} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-8 mb-6 border-t border-[var(--line)] pt-6">
          <Eyebrow>Provenance</Eyebrow>
          <p className="mt-2 text-sm">Digitized {new Date(dna.provenance.digitizedAt).toLocaleDateString()}</p>
          <p className="mt-1 break-all text-[11px] text-[var(--accent-teal)]">
            {dna.provenance.sourcingUrl}
          </p>
        </section>
      </div>
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] uppercase tracking-[0.28em] text-[var(--text-muted)]">
      {children}
    </p>
  );
}
