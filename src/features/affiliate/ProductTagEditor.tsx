"use client";
import { useState } from "react";
import { MAX_TAGS, normalizeProductUrl, pct } from "@/lib/affiliate";
import type { ProductTag } from "@/lib/types";
import { TagPins } from "./TagPins";

const field = "w-full rounded-xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)] bg-white/5 px-3 py-2.5 text-[13px] text-[#f4ead2] placeholder:text-[#a99f88] outline-none focus:border-[color:var(--mode-gold)]";
const tid = () => `t${Math.random().toString(36).slice(2, 10)}`;

/** Tap the photo to drop a pin, then fill name / brand / price / product URL. */
export function ProductTagEditor({ image, tags, onChange, initialDraft }: {
  image: string; tags: ProductTag[]; onChange: (t: ProductTag[]) => void;
  initialDraft?: { x: number; y: number; name?: string; brand?: string; price?: string; url?: string };
}) {
  const [draft, setDraft] = useState(initialDraft ?? null);
  const [err, setErr] = useState("");
  const d = draft;

  function add() {
    if (!d) return;
    const url = normalizeProductUrl(d.url ?? "");
    const price = Number(String(d.price ?? "").replace(/[^0-9.]/g, ""));
    if (!d.name?.trim()) return setErr("Add the product name.");
    if (!url) return setErr("Paste the product link (https://…).");
    if (!(price > 0)) return setErr("Add the price.");
    onChange([...tags, { id: tid(), name: d.name.trim(), brand: (d.brand ?? "").trim(), price, currency: "USD", url, x: d.x, y: d.y }]);
    setDraft(null); setErr("");
  }

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[color:var(--mode-gold)]">Tag products</p>
        <p className="text-[11px] text-[#a99f88]">{tags.length}/{MAX_TAGS} · tap the photo</p>
      </div>
      <div
        className="relative aspect-[4/5] overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)]"
        onClick={(e) => {
          if (tags.length >= MAX_TAGS) return;
          const r = e.currentTarget.getBoundingClientRect();
          setDraft({ x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) });
          setErr("");
        }}
      >
        <img src={image} alt="" className="h-full w-full object-cover" />
        <TagPins tags={tags} onPin={(t) => onChange(tags.filter((x) => x.id !== t.id))} />
        {d && (
          <span className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-2 border-[color:var(--mode-gold)] bg-[color:color-mix(in_srgb,_var(--mode-gold)_40%,_transparent)]" style={{ left: `${d.x}%`, top: `${d.y}%` }} />
        )}
      </div>
      {d && (
        <div className="space-y-2 rounded-2xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_35%,_transparent)] bg-white/[0.04] p-3">
          <input className={field} placeholder="Product name" value={d.name ?? ""} onChange={(e) => setDraft({ ...d, name: e.target.value })} />
          <div className="grid grid-cols-[1fr_96px] gap-2">
            <input className={field} placeholder="Brand" value={d.brand ?? ""} onChange={(e) => setDraft({ ...d, brand: e.target.value })} />
            <input className={field} placeholder="$ Price" inputMode="decimal" value={d.price ?? ""} onChange={(e) => setDraft({ ...d, price: e.target.value })} />
          </div>
          <input className={field} placeholder="Paste product link" inputMode="url" autoCapitalize="none" value={d.url ?? ""} onChange={(e) => setDraft({ ...d, url: e.target.value })} />
          {err && <p className="text-[12px] text-[#ff8f7a]">{err}</p>}
          <p className="text-[11px] text-[#a99f88]">Links in your posts are tracked automatically. You earn {pct()} of MODE&apos;s commission when someone buys.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="rounded-xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_40%,_transparent)] py-2.5 text-[13px] text-[#f4ead2]" onClick={() => { setDraft(null); setErr(""); }}>Cancel</button>
            <button type="button" className="rounded-xl bg-gradient-to-r from-[var(--mode-gold-lo)] to-[var(--mode-gold-hi)] py-2.5 text-[13px] font-semibold text-black" onClick={add}>Add tag</button>
          </div>
        </div>
      )}
      {!d && tags.length > 0 && (
        <ul className="space-y-1.5">
          {tags.map((t) => (
            <li key={t.id} className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2 text-[13px]">
              <span className="truncate">{t.name}<span className="text-[#a99f88]"> · {t.brand || new URL(t.url).hostname}</span></span>
              <button type="button" className="ml-2 text-[11px] text-[#a99f88]" onClick={() => onChange(tags.filter((x) => x.id !== t.id))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
