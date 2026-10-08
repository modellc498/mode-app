"use client";

import { apiFetch } from "@/lib/api-local";

import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { FashionImg } from "@/components/FashionImg";
import { MagSpinner } from "@/components/Avatar";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { GenesisBadge } from "@/components/GenesisGuess";
import { computeAura } from "@/lib/fashion-engine";
import { getDataLayer } from "@/lib/data-layer";
import { auraId, paths } from "@/lib/paths";
import type { AuraScore, ClosetItem, Post } from "@/lib/types";

export function AuraSheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { docs: posts } = useLiveCollection<Post>(paths.posts());
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const post = posts.find((p) => p.id === postId);
  const [aura, setAura] = useState<AuraScore | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!post || !user) return;
    let cancelled = false;
    const local = computeAura(post, closet, user.uid);
    setAura(local);
    void getDataLayer().setDoc(paths.auraScore(auraId(post.id, user.uid)), local);
    setBusy(true);
    void apiFetch("/api/gemini/aura", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post, closet, viewerId: user.uid }),
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled || json.error) return;
        const next = { ...local, ...json, id: local.id, postId: post.id, viewerId: user.uid };
        setAura(next);
        void getDataLayer().setDoc(paths.auraScore(next.id), next);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [post, closet, user]);

  return (
    <BottomSheet open onClose={onClose} title="Aura Match">
      {!post ? (
        <p className="text-sm text-[var(--text-muted)]">This page left the desk.</p>
      ) : (
        <div className="max-h-[62vh] space-y-4 overflow-y-auto">
          <GenesisBadge />
          <div className="flex items-end justify-between">
            <p className="text-4xl tracking-tight">{aura?.score ?? "—"}</p>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
              vs your closet
            </p>
          </div>
          {busy && <MagSpinner />}
          {(aura?.reasons ?? []).map((r) => (
            <p key={r} className="text-sm leading-relaxed text-[var(--text-muted)]">
              {r}
            </p>
          ))}
          <Section title="Completes their look" rows={aura?.complete ?? []} />
          <Section title="Would clash" rows={aura?.clash ?? []} tone="warn" />
        </div>
      )}
    </BottomSheet>
  );
}

function Section({
  title,
  rows,
  tone,
}: {
  title: string;
  rows: AuraScore["complete"];
  tone?: "warn";
}) {
  if (!rows.length) return null;
  return (
    <div>
      <p className="text-[11px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
        {title}
      </p>
      <div className="mt-2 space-y-2">
        {rows.map((r) => (
          <div key={r.itemId} className="flex gap-3 rounded-2xl border border-[var(--line)] p-2">
            <FashionImg src={r.imageUrl} alt="" className="h-14 w-14 rounded-xl" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: r.hex }}
                />
                <p className="truncate text-sm">{r.name}</p>
              </div>
              <p
                className={`mt-1 text-xs leading-relaxed ${tone === "warn" ? "text-[var(--accent-orange)]" : "text-[var(--text-muted)]"}`}
              >
                {r.reason}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
