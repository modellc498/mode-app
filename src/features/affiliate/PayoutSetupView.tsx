"use client";
import { ChevronLeft } from "lucide-react";
import { useState } from "react";
import { money, pct } from "@/lib/affiliate";
import type { PayoutSettings } from "@/lib/types";

const card = "rounded-2xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_35%,_transparent)] bg-white/[0.05] p-3.5";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function PayoutSetupView({ current, verified, adult = true, split, minPayout = 25, onSave, onClose, onVerify }: {
  current: PayoutSettings | null; verified: boolean; adult?: boolean; split?: number; minPayout?: number;
  onSave: (s: PayoutSettings) => Promise<void>; onClose: () => void; onVerify: () => void;
}) {
  const [email, setEmail] = useState(current?.paypalEmail ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const ok = EMAIL.test(email.trim());
  return (
    <div className="mode-galaxy absolute inset-0 z-[55] overflow-y-auto px-5 pb-12 pt-[calc(var(--safe-top,0px)+1rem)] text-[#f4ead2]">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Back" onClick={onClose} className="-ml-1 rounded-full p-1"><ChevronLeft /></button>
        <h2 className="text-[22px] font-semibold tracking-wide text-[color:var(--mode-gold)]">Payout setup</h2>
      </div>
      <p className="mt-1 text-[12px] text-[#a99f88]">Get paid for sales from your posts</p>
      <div className={`${card} mt-3`}>
        <Step label="Verified account" done={verified} action={verified ? undefined : onVerify} />
        <Step label="Age 18+" done={adult} />
        <Step label="Payout method" done={!!current?.paypalEmail} last />
      </div>
      <p className="mb-1.5 mt-4 text-[11px] uppercase tracking-[0.2em] text-[color:var(--mode-gold)]">Method</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-[color:var(--mode-gold)] bg-[color:color-mix(in_srgb,_var(--mode-gold)_10%,_transparent)] p-3 text-[14px]">PayPal<p className="text-[11px] text-[#a99f88]">Available now</p></div>
        <div className="rounded-2xl border border-white/10 p-3 text-[14px] text-[#a99f88]">Bank via Stripe<p className="text-[11px]">Coming soon</p></div>
      </div>
      <input
        className="mt-3 w-full rounded-xl border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)] bg-white/5 px-3 py-3 text-[14px] outline-none focus:border-[color:var(--mode-gold)]"
        placeholder="PayPal email" type="email" inputMode="email" autoCapitalize="none"
        value={email} onChange={(e) => { setEmail(e.target.value); setMsg(""); }}
      />
      <div className={`${card} mt-3`}>
        <div className="flex justify-between border-b border-white/[0.07] py-2 text-[13px]"><span>Your split</span><b className="text-[color:var(--mode-gold)]">{pct(split)}</b></div>
        <div className="flex justify-between border-b border-white/[0.07] py-2 text-[13px]"><span>Minimum payout</span><b>{money(minPayout)}</b></div>
        <div className="flex justify-between py-2 text-[13px]"><span>Schedule</span><b>Monthly</b></div>
        <p className="mt-1 text-[11px] leading-snug text-[#a99f88]">Sales lock after the store&apos;s return window. Returned orders are deducted from future payouts. Tax forms are required before your first payout over $600 a year.</p>
      </div>
      {msg && <p className="mt-2 text-[12px] text-[color:var(--mode-gold)]">{msg}</p>}
      <button
        type="button" disabled={!ok || busy}
        onClick={async () => { setBusy(true); try { await onSave({ method: "paypal", paypalEmail: email.trim(), updatedAt: Date.now() }); setMsg("Saved. You're set for the next payout."); } catch { setMsg("Couldn't save. Try again."); } setBusy(false); }}
        className="mt-4 w-full rounded-2xl bg-gradient-to-r from-[var(--mode-gold-lo)] to-[var(--mode-gold-hi)] py-3.5 text-[15px] font-bold text-black disabled:opacity-40"
      >
        Save PayPal
      </button>
    </div>
  );
}
function Step({ label, done, action, last }: { label: string; done: boolean; action?: () => void; last?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-2 text-[13px] ${last ? "" : "border-b border-white/[0.07]"}`}>
      <span>{done ? "✓ " : "○ "}{label}</span>
      {action ? <button type="button" onClick={action} className="rounded-full border border-[color:var(--mode-gold)] px-2 py-0.5 text-[11px] text-[color:var(--mode-gold)]">Start</button>
        : <span className="rounded-full border border-[color:var(--mode-gold)] px-2 py-0.5 text-[11px] text-[color:var(--mode-gold)]">{done ? "Done" : "Needed"}</span>}
    </div>
  );
}
