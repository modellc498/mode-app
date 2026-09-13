"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { FashionImg } from "@/components/FashionImg";
import { Button } from "@/components/ui/button";
import { MagSpinner } from "@/components/Avatar";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { closetAlchemyLook, localAlchemy } from "@/lib/fashion-engine";
import { paths } from "@/lib/paths";
import type { AlchemyResult, ClosetItem, Post } from "@/lib/types";
import { cn } from "@/lib/utils";

const OCCASIONS = [
  { id: "atelier", label: "Atelier" },
  { id: "evening", label: "Evening" },
  { id: "gallery", label: "Gallery" },
  { id: "nocturne", label: "Nocturne" },
  { id: "coastal", label: "Coastal" },
  { id: "rain", label: "Rain city" },
];

export function AlchemySheet({
  postId,
  onClose,
}: {
  postId?: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { docs: posts } = useLiveCollection<Post>(paths.posts());
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const post = postId ? posts.find((p) => p.id === postId) : undefined;
  const [occasion, setOccasion] = useState("atelier");
  const [result, setResult] = useState<AlchemyResult | null>(null);
  const [busy, setBusy] = useState(true);
  const byId = new Map(closet.map((c) => [c.id, c]));
  const owned = (result?.items ?? [])
    .map((row) => byId.get(row.id))
    .filter((c): c is ClosetItem => Boolean(c));

  function applyLocal() {
    if (post) setResult(localAlchemy(post, closet));
    else setResult(closetAlchemyLook(closet, occasion));
  }

  useEffect(() => {
    applyLocal();
    setBusy(true);
    const body = post
      ? { post, closet }
      : { post: null, closet, occasion };
    void fetch("/api/gemini/alchemy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((r) => r.json())
      .then((json) => {
        if (!json.error && json.description) setResult(json);
      })
      .catch(() => undefined)
      .finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post?.id, closet, occasion]);

  const score = result?.score ?? (result ? 86 : 0);

  return (
    <div className="alchemy-studio">
      <div className="flex items-center justify-between px-4 pt-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-white/45">
            Unique feature
          </p>
          <h2 className="text-lg tracking-tight">Closet Alchemy</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2">
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="px-5 pt-2 text-sm text-white/60">
        {post
          ? "Look Thief maps their editorial onto pieces you already own."
          : "Outfit Match AI reads fabric, silhouette, occasion, and season from your rack."}
      </p>

      {!post && (
        <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-5">
          {OCCASIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setOccasion(o.id)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-[11px] uppercase tracking-[0.14em]",
                occasion === o.id
                  ? "border-[var(--accent-gold)] text-[var(--accent-gold)]"
                  : "border-white/12 text-white/55",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-[72px_1fr_72px] items-center gap-2 px-4">
        <div className="space-y-2">
          {closet.slice(0, 3).map((c) => (
            <FashionImg
              key={c.id}
              src={c.imageUrl}
              alt={c.name}
              className="aspect-square w-full rounded-xl"
            />
          ))}
        </div>
        <div className="alchemy-engine">
          <span className="alchemy-pulse" aria-hidden />
          <div className="alchemy-engine-core">
            {busy ? "Match" : "AI"}
          </div>
        </div>
        <div className="space-y-2">
          {owned.slice(0, 3).map((c) => (
            <FashionImg
              key={c.id}
              src={c.imageUrl}
              alt={c.name}
              className="aspect-square w-full rounded-xl"
            />
          ))}
        </div>
      </div>

      <div className="px-5 pt-2 text-center">
        <p className="text-[10px] uppercase tracking-[0.22em] text-white/45">Match score</p>
        <p className="alchemy-score">{score}%</p>
        <p className="text-xs text-white/55">
          {busy ? "Alchemy in progress — analyzing fabrics, silhouettes, occasion, season." : "Excellent synergy"}
        </p>
      </div>

      <div className="mt-4 space-y-3 px-5">
        {post && <FashionImg src={post.imageUrl} alt="" className="aspect-[4/5] w-full rounded-[22px]" />}
        {busy && <MagSpinner />}
        <p className="text-sm leading-relaxed text-white/80">{result?.description}</p>
        {(result?.items ?? []).map((row) => {
          const c = byId.get(row.id);
          return (
            <div key={row.id} className="flex gap-3 rounded-2xl border border-white/10 p-2">
              {c && <FashionImg src={c.imageUrl} alt="" className="h-14 w-14 rounded-xl" />}
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--accent-gold)]">
                  {row.role}
                </p>
                <p className="text-sm">{c?.name ?? row.id}</p>
                <p className="text-xs text-white/50">{row.reason}</p>
              </div>
            </div>
          );
        })}
        {(result?.gaps ?? []).length > 0 && (
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">Gaps · Lens</p>
            <div className="mt-2 space-y-2">
              {result?.gaps.map((g) => (
                <div key={g.role} className="rounded-2xl border border-white/10 p-3">
                  <p className="text-sm">{g.role}</p>
                  <p className="mt-1 text-xs text-white/50">{g.note}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => window.open(g.sourcingUrl, "_blank", "noopener,noreferrer")}
                  >
                    Simulated Lens
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        <Button className="w-full" variant="accent" onClick={() => applyLocal()}>
          Re-run alchemy
        </Button>
      </div>
    </div>
  );
}
