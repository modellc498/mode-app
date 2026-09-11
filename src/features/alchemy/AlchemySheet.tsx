"use client";

import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { FashionImg } from "@/components/FashionImg";
import { Button } from "@/components/ui/button";
import { MagSpinner } from "@/components/Avatar";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { localAlchemy } from "@/lib/fashion-engine";
import { paths } from "@/lib/paths";
import type { AlchemyResult, ClosetItem, Post } from "@/lib/types";

export function AlchemySheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { docs: posts } = useLiveCollection<Post>(paths.posts());
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const post = posts.find((p) => p.id === postId);
  const [result, setResult] = useState<AlchemyResult | null>(null);
  const [busy, setBusy] = useState(true);
  const byId = new Map(closet.map((c) => [c.id, c]));

  useEffect(() => {
    if (!post) return;
    const local = localAlchemy(post, closet);
    setResult(local);
    setBusy(true);
    void fetch("/api/gemini/alchemy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post, closet }),
    })
      .then((r) => r.json())
      .then((json) => {
        if (!json.error && json.description) setResult(json);
      })
      .finally(() => setBusy(false));
  }, [post, closet]);

  return (
    <BottomSheet open onClose={onClose} title="Look Thief · Closet Alchemy">
      {!post ? (
        <p className="text-sm text-[var(--text-muted)]">That look is no longer on the desk.</p>
      ) : (
        <div className="max-h-[62vh] space-y-4 overflow-y-auto">
          <FashionImg src={post.imageUrl} alt="" className="aspect-[4/5] w-full rounded-2xl" />
          {busy && <MagSpinner />}
          <p className="text-sm leading-relaxed">{result?.description}</p>
          {(result?.items ?? []).map((row) => {
            const c = byId.get(row.id);
            return (
              <div key={row.id} className="flex gap-3 rounded-2xl border border-[var(--line)] p-2">
                {c && <FashionImg src={c.imageUrl} alt="" className="h-14 w-14 rounded-xl" />}
                <div>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--accent-teal)]">
                    {row.role}
                  </p>
                  <p className="text-sm">{c?.name ?? row.id}</p>
                  <p className="text-xs text-[var(--text-muted)]">{row.reason}</p>
                </div>
              </div>
            );
          })}
          {(result?.gaps ?? []).length > 0 && (
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
                Gaps · Lens
              </p>
              <div className="mt-2 space-y-2">
                {result?.gaps.map((g) => (
                  <div key={g.role} className="rounded-2xl border border-[var(--line)] p-3">
                    <p className="text-sm">{g.role}</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">{g.note}</p>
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
        </div>
      )}
    </BottomSheet>
  );
}
