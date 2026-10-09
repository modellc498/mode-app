"use client";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { apiFetch } from "@/lib/api-local";

import { Check, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FashionImg } from "@/components/FashionImg";
import { Button } from "@/components/ui/button";
import { MagSpinner } from "@/components/Avatar";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { closetAlchemyLook, localAlchemy } from "@/lib/fashion-engine";
import { GENESIS_LOCKUP, GENESIS_NAME, GENESIS_PRIVACY_LINE } from "@/lib/genesis/persona";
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

const SEASONS = [
  { id: "now", label: "Now" },
  { id: "spring", label: "Spring" },
  { id: "summer", label: "Summer" },
  { id: "autumn", label: "Autumn" },
  { id: "winter", label: "Winter" },
];

const ANALYZE_STEPS = [
  "Analyzing fabrics",
  "Analyzing silhouettes",
  "Analyzing occasion",
  "Analyzing season",
] as const;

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
  const [season, setSeason] = useState("now");
  const [picked, setPicked] = useState<string[]>([]);
  const [result, setResult] = useState<AlchemyResult | null>(null);
  const [phase, setPhase] = useState<"pick" | "running" | "result">(
    postId ? "running" : "pick",
  );
  const [step, setStep] = useState(0);
  const byId = new Map(closet.map((c) => [c.id, c]));
  const selected = closet.filter((c) => picked.includes(c.id));
  const suggested = (result?.items ?? [])
    .map((row) => byId.get(row.id))
    .filter((c): c is ClosetItem => Boolean(c));

  const statusLine = useMemo(() => {
    if (phase === "running") {
      return `Fashion Sense is ${ANALYZE_STEPS[step].toLowerCase()}…`;
    }
    if (result) {
      const score = result.score ?? 0;
      if (score >= 90) return "Excellent synergy";
      if (score >= 75) return "Strong editorial lock";
      return "Workable — refine the rack";
    }
    return "Pick garments, then let Fashion Sense match them.";
  }, [phase, step, result]);

  function toggle(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setResult(null);
    setPhase("pick");
  }

  function applyLocal() {
    if (post) setResult(localAlchemy(post, closet));
    else setResult(closetAlchemyLook(closet, occasion, season, picked));
  }

  async function runEngine() {
    if (!post && picked.length === 0) return;
    setPhase("running");
    setStep(0);
    setResult(null);
    applyLocal();
    const body = post
      ? { post, closet }
      : { post: null, closet, occasion, season, selectedIds: picked };
    try {
      const res = await apiFetch("/api/gemini/alchemy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.error && json.description) setResult(json);
    } catch {
      /* local result already applied */
    } finally {
      setPhase("result");
    }
  }

  useEffect(() => {
    if (phase !== "running") return;
    const tick = window.setInterval(() => {
      setStep((s) => (s + 1) % ANALYZE_STEPS.length);
    }, 520);
    return () => window.clearInterval(tick);
  }, [phase]);

  useEffect(() => {
    if (post) void runEngine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post?.id, closet.length]);

  const score = result?.score ?? (result ? 86 : 0);
  const showEngine = phase !== "pick" || Boolean(post);

  return (
    <div className="alchemy-studio">
      <div className="flex items-center justify-between px-4 pt-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-[var(--accent-gold)]">
            {GENESIS_LOCKUP}
          </p>
          <h2 className="text-lg tracking-tight">Closet Alchemy</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2">
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="px-5 pt-2 text-sm text-white/60">
        {post
          ? `${GENESIS_NAME} maps their look onto pieces you already own.`
          : `Pick garments — ${GENESIS_NAME} reads fabric, silhouette, occasion and season to build the look.`}
      </p>
      <p className="px-5 pt-1 text-[10px] uppercase tracking-[0.2em] text-white/40">{GENESIS_PRIVACY_LINE}</p>

      {!post && (
        <>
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
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-5">
            {SEASONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSeason(s.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-[11px] uppercase tracking-[0.14em]",
                  season === s.id
                    ? "border-[var(--accent-gold)] text-[var(--accent-gold)]"
                    : "border-white/12 text-white/55",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </>
      )}

      {!post && (
        <section className="px-5 pt-5">
          <p className="text-[10px] uppercase tracking-[0.22em] text-white/45">
            Pick garments · {picked.length} selected
          </p>
          {closet.length === 0 ? (
            <p className="mt-3 text-sm text-white/50">
              Digitize a piece from Create so Fashion Sense has something to match.
            </p>
          ) : (
            <div className="alchemy-rack">
              {closet.map((c) => {
                const on = picked.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggle(c.id)}
                    className={cn("alchemy-garment", on && "is-on")}
                    aria-pressed={on}
                    aria-label={`${on ? "Deselect" : "Select"} ${c.name}`}
                  >
                    <FashionImg src={c.imageUrl} alt="" className="aspect-square w-full" />
                    {on && (
                      <span className="alchemy-garment-tick" aria-hidden>
                        <Check strokeWidth={2.4} />
                      </span>
                    )}
                    <span className="alchemy-garment-name">{c.name}</span>
                    <span className="alchemy-garment-meta">
                      {c.itemCategory} · {c.materialComposition}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <Button
            className="mt-4 w-full"
            variant="accent"
            disabled={picked.length === 0 || phase === "running"}
            onClick={() => void runEngine()}
          >
            Run Fashion Sense
          </Button>
        </section>
      )}

      {showEngine && (
        <>
          <div className="mt-5 grid grid-cols-[72px_1fr_72px] items-center gap-2 px-4">
            <div className="space-y-2">
              {(selected.length ? selected : closet).slice(0, 3).map((c) => (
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
                {phase === "running" ? "Match" : GENESIS_UI_ENABLED ? "Genesis" : "Build"}
              </div>
              <p className="alchemy-engine-label">Fashion Sense</p>
            </div>
            <div className="space-y-2">
              {suggested.slice(0, 3).map((c) => (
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
            <p className="text-xs text-white/55">{statusLine}</p>
            {phase === "running" && (
              <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-[var(--accent-gold)]">
                {ANALYZE_STEPS[step]}
              </p>
            )}
          </div>
        </>
      )}

      <div className="mt-4 space-y-3 px-5">
        {post && <FashionImg src={post.imageUrl} alt="" className="aspect-[4/5] w-full rounded-[22px]" />}
        {phase === "running" && <MagSpinner />}
        {result && (
          <>
            <p className="text-[10px] uppercase tracking-[0.22em] text-white/45">
              Suggested outfit
            </p>
            <p className="text-sm leading-relaxed text-white/80">{result.description}</p>
            {result.items.map((row) => {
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
            {result.gaps.length > 0 && (
              <div>
                <p className="text-[11px] uppercase tracking-[0.22em] text-white/45">Gaps · shop similar</p>
                <div className="mt-2 space-y-2">
                  {result.gaps.map((g) => (
                    <div key={g.role} className="rounded-2xl border border-white/10 p-3">
                      <p className="text-sm">{g.role}</p>
                      <p className="mt-1 text-xs text-white/50">{g.note}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={() => window.open(g.sourcingUrl, "_blank", "noopener,noreferrer")}
                      >
                        Shop similar (text search)
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <Button
              className="w-full"
              variant="accent"
              onClick={() => {
                if (post) void runEngine();
                else setPhase("pick");
              }}
            >
              {post ? "Re-run alchemy" : "Pick different garments"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
