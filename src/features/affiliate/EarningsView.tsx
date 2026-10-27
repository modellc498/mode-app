"use client";
import { ChevronLeft } from "lucide-react";
import { AFFILIATE_LIVE, money, pct } from "@/lib/affiliate";
import type { AffiliateSummary } from "@/lib/types";

const card = "rounded-2xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_35%,_transparent)] bg-white/[0.05] p-3.5";
const statusChip: Record<string, string> = { pending: "Pending", approved: "Approved", reversed: "Returned", unattributed: "Pending" };

/** Earnings dashboard. No affiliate code anywhere: attribution is automatic. */
export function EarningsView({ s, names, onClose, onPayout, hasPayoutMethod, live = AFFILIATE_LIVE }: {
  live?: boolean;
  s: AffiliateSummary; names?: Record<string, string>; onClose: () => void; onPayout: () => void; hasPayoutMethod: boolean;
}) {
  const cur = s.currency ?? "USD";
  const clicks = s.clicks ?? 0, sales = s.sales ?? 0;
  const conv = clicks ? `${((sales / clicks) * 100).toFixed(1)}%` : "—";
  const approved = s.approved ?? 0, min = s.minPayout ?? 25;
  return (
    <div className="mode-galaxy absolute inset-0 z-50 overflow-y-auto px-5 pb-12 pt-[calc(var(--safe-top,0px)+1rem)] text-[#f4ead2]">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Back" onClick={onClose} className="-ml-1 rounded-full p-1"><ChevronLeft /></button>
        <h2 className="text-[22px] font-semibold tracking-wide text-[color:var(--mode-gold)]">Earnings</h2>
      </div>
      <div className={`${card} mt-3`}>
        <p className="text-[12px] text-[#a99f88]">Attribution</p>
        <p className="mt-1 text-[16px] font-semibold text-[color:var(--mode-gold)]">✦ Links in your posts are tracked automatically</p>
        <p className="mt-1 text-[12px] text-[#a99f88]">You keep {pct(s.creatorSplit)} of every commission MODE earns from your posts.</p>
      </div>
      {!live && (
        <div className={`${card} mt-3 text-center`}>
          <p className="text-[15px] font-semibold text-[color:var(--mode-gold)]">Tracking activates soon</p>
          <p className="mt-1 text-[12px] text-[#a99f88]">Keep tagging products on your posts. Clicks and sales will appear here once MODE&apos;s partner stores go live.</p>
        </div>
      )}
      {live && <>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[["Clicks", clicks.toLocaleString()], ["Sales", String(sales)], ["Conv.", conv]].map(([k, v]) => (
          <div key={k} className={card}><p className="text-[12px] text-[#a99f88]">{k}</p><p className="text-[20px] font-bold text-[color:var(--mode-gold)]">{v}</p></div>
        ))}
      </div>
      <div className={`${card} mt-3`}>
        <Row k={<>Pending <span className="text-[#a99f88]">(return window)</span></>} v={money(s.pending, cur)} />
        <Row k="Approved" v={money(approved, cur)} gold />
        <Row k="Paid" v={money(s.paid, cur)} last />
      </div>
      <h3 className="mb-1 mt-4 text-[15px] font-semibold text-[color:var(--mode-gold)]">Recent sales</h3>
      {(s.recent ?? []).length === 0 && <p className="py-3 text-[13px] text-[#a99f88]">Tag products on your posts. Sales show up here after the store reports them.</p>}
      {(s.recent ?? []).map((r) => (
        <div key={r.id} className="flex items-center justify-between border-b border-white/[0.07] py-2.5 text-[13px]">
          <span className="truncate">{names?.[r.productId] ?? "Tagged product"} · {new Date(r.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
          <span className="ml-2 shrink-0 rounded-full border border-[color:var(--mode-gold)] px-2 py-0.5 text-[11px] text-[color:var(--mode-gold)]">{statusChip[r.status] ?? r.status} {money(r.amount, cur)}</span>
        </div>
      ))}
      </>}
      <button type="button" onClick={onPayout} className="mt-4 w-full rounded-2xl bg-gradient-to-r from-[var(--mode-gold-lo)] to-[var(--mode-gold-hi)] py-3.5 text-[15px] font-bold text-black">
        {!live ? (hasPayoutMethod ? "Payout method saved" : "Set up payouts") : hasPayoutMethod ? (approved >= min ? `Next payout · ${money(approved, cur)}` : `Payout at ${money(min, cur)} approved`) : "Set up payouts"}
      </button>
      <p className="mt-2 text-center text-[11px] text-[#a99f88]">Paid monthly once approved earnings reach {money(min, cur)}. Returns are deducted.</p>
    </div>
  );
}
function Row({ k, v, gold, last }: { k: React.ReactNode; v: string; gold?: boolean; last?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-2 text-[13px] ${last ? "" : "border-b border-white/[0.07]"}`}>
      <span>{k}</span><b className={gold ? "text-[color:var(--mode-gold)]" : ""}>{v}</b>
    </div>
  );
}
