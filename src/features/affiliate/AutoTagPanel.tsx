"use client";
import { useState } from "react";
import { MAX_TAGS, money, normalizeProductUrl, openInSafari } from "@/lib/affiliate";
import { autoTag, searchLinkFor, type Match, type Piece, type PieceResult } from "@/lib/genesis/autotag";
import { geminiAvailable } from "@/lib/genesis/gemini-client";
import { GENESIS_PRIVACY_LINE } from "@/lib/genesis/persona";
import type { ProductTag } from "@/lib/types";

export type Found = { piece: Piece; result: PieceResult };
type Row = Found & { pick: number; removed: boolean; link: string; price: string };

const gold = "text-[color:var(--mode-gold)]", muted = "text-[#a99f88]";
const tid = () => `t${Math.random().toString(36).slice(2, 10)}`;

/** Turn the user's confirmed choices into product tags. Pure: exported for tests. */
export function rowsToTags(rows: Row[]): ProductTag[] {
  const tags: ProductTag[] = [];
  for (const r of rows) {
    if (r.removed) continue;
    const m: Match | undefined = r.result.matches[r.pick];
    if (m) {
      tags.push({ id: tid(), name: m.name, brand: m.brand, price: m.price, currency: m.currency, url: m.url, x: r.piece.x, y: r.piece.y,
        source: "genesis", match: m.match, imageUrl: m.imageUrl, category: r.piece.category });
      continue;
    }
    const url = normalizeProductUrl(r.link);
    const price = Number(r.price.replace(/[^0-9.]/g, ""));
    if (url && price > 0) tags.push({ id: tid(), name: r.piece.label, brand: r.piece.brandText, price, currency: "USD", url,
      x: r.piece.x, y: r.piece.y, source: "manual", category: r.piece.category });
  }
  return tags;
}

/** "Genesis found N pieces": suggested pins + top-3 matches per piece; confirm, swap or remove before posting. */
export function AutoTagPanel({ image, used, onAdd, initial, run = autoTag }: {
  image: string; used: number; onAdd: (t: ProductTag[]) => void; initial?: Found[]; run?: typeof autoTag;
}) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(initial ? "done" : "idle");
  const [rows, setRows] = useState<Row[]>((initial ?? []).map((f) => ({ ...f, pick: 0, removed: false, link: "", price: "" })));
  const [err, setErr] = useState("");
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function start() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setErr("You're offline. Tag manually below."); setState("error"); return; }
    if (!initial && !geminiAvailable()) { setErr("Genesis isn't available in this build. Tag manually below."); setState("error"); return; }
    setState("busy"); setErr("");
    try {
      const found = await run(image);
      setRows(found.map((f) => ({ ...f, pick: 0, removed: false, link: "", price: "" })));
      setState("done");
    } catch {
      setErr("Genesis couldn't read this photo. Tag manually below."); setState("error");
    }
  }

  if (state === "idle" || state === "error" || state === "busy") return (
    <div className="rounded-2xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_35%,_transparent)] bg-white/[0.04] p-3">
      <button type="button" disabled={state === "busy"} onClick={() => void start()}
        className="w-full rounded-xl bg-gradient-to-r from-[var(--mode-gold-lo)] to-[var(--mode-gold-hi)] py-3 text-[14px] font-semibold text-black disabled:opacity-60">
        {state === "busy" ? "Genesis is looking…" : "✦ Find pieces with Genesis"}
      </button>
      <p className={`mt-2 text-[11px] ${muted}`}>{GENESIS_PRIVACY_LINE}. Product search sends text only.</p>
      {err && <p className="mt-1 text-[12px] text-[#ff8f7a]">{err}</p>}
    </div>
  );

  const live = rows.filter((r) => !r.removed);
  const ready = rowsToTags(rows);
  const room = MAX_TAGS - used;
  return (
    <div className="space-y-3">
      <p className={`text-[16px] font-semibold ${gold}`}>✦ Genesis found {rows.length} {rows.length === 1 ? "piece" : "pieces"}</p>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)]">
        <img src={image} alt="" className="h-full w-full object-cover" />
        {rows.map((r, i) => !r.removed && (
          <span key={r.piece.id} className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center" style={{ left: `${r.piece.x}%`, top: `${r.piece.y}%` }}>
            <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-dashed border-[color:var(--mode-gold)] bg-black/60 text-[11px] font-bold text-[color:var(--mode-gold)]">{i + 1}</span>
          </span>
        ))}
      </div>
      {rows.map((r, i) => r.removed ? null : (
        <div key={r.piece.id} className="rounded-2xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)] bg-white/[0.04] p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[14px]"><span className={gold}>{i + 1}.</span> {r.piece.label}</p>
              <p className={`text-[11px] ${muted}`}>{[r.piece.color, r.piece.material, r.piece.style].filter(Boolean).join(" · ")}{r.piece.brandText ? ` · label reads “${r.piece.brandText}”` : ""}</p>
            </div>
            <button type="button" className={`shrink-0 text-[11px] ${muted}`} onClick={() => set(i, { removed: true })}>Remove</button>
          </div>
          {r.result.matches.length > 0 ? (
            <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
              {r.result.matches.map((m, k) => (
                <button key={m.id} type="button" onClick={() => set(i, { pick: k })}
                  className={`w-[104px] shrink-0 rounded-xl border p-1.5 text-left ${r.pick === k ? "border-[color:var(--mode-gold)] bg-[color:color-mix(in_srgb,_var(--mode-gold)_10%,_transparent)]" : "border-white/10"}`}>
                  <span className="block aspect-square w-full rounded-lg bg-cover bg-center bg-[#2a1a3e]" style={m.imageUrl ? { backgroundImage: `url(${m.imageUrl})` } : undefined} />
                  <span className={`mt-1 inline-block rounded-full border px-1.5 text-[9px] ${m.match === "exact" ? "border-[color:var(--mode-gold)] text-[color:var(--mode-gold)]" : "border-white/30 text-[#cfc6b0]"}`}>{m.match === "exact" ? "Exact match" : "Similar"}</span>
                  <span className="block truncate text-[11px]">{m.brand}</span>
                  <span className={`block truncate text-[10px] ${muted}`}>{m.name}</span>
                  <span className="block text-[11px] text-[color:var(--mode-gold)]">{money(m.price, m.currency)}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-2 space-y-1.5">
              <p className={`text-[11px] ${muted}`}>No trackable match yet. <button type="button" className="underline" onClick={() => openInSafari(searchLinkFor(r.piece))}>Search “{r.piece.query}”</button> and paste the link.</p>
              <div className="grid grid-cols-[1fr_80px] gap-2">
                <input className="rounded-lg border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)] bg-white/5 px-2 py-2 text-[12px] outline-none" placeholder="Paste product link" inputMode="url" autoCapitalize="none" value={r.link} onChange={(e) => set(i, { link: e.target.value })} />
                <input className="rounded-lg border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)] bg-white/5 px-2 py-2 text-[12px] outline-none" placeholder="$ Price" inputMode="decimal" value={r.price} onChange={(e) => set(i, { price: e.target.value })} />
              </div>
            </div>
          )}
        </div>
      ))}
      <p className={`text-[11px] ${muted}`}>“Exact” only when Genesis read the brand on the item; everything else is a similar piece. Only stores that pay MODE a commission are shown.</p>
      <button type="button" disabled={!ready.length || room <= 0}
        onClick={() => { onAdd(ready.slice(0, room)); setRows([]); setState("idle"); }}
        className="w-full rounded-2xl bg-gradient-to-r from-[var(--mode-gold-lo)] to-[var(--mode-gold-hi)] py-3 text-[14px] font-bold text-black disabled:opacity-40">
        Confirm {Math.min(ready.length, room)} of {live.length} tags
      </button>
    </div>
  );
}
