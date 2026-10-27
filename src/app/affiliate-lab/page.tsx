"use client";
/** Dev-only preview of the affiliate screens with sample data (used for screenshots). */
import { notFound, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AutoTagPanel, type Found } from "@/features/affiliate/AutoTagPanel";
import { ProductTagEditor } from "@/features/affiliate/ProductTagEditor";
import { CommissionChip, TagPins } from "@/features/affiliate/TagPins";
import { ShopSheetView } from "@/features/affiliate/ShopSheet";
import { EarningsView } from "@/features/affiliate/EarningsView";
import { PayoutSetupView } from "@/features/affiliate/PayoutSetupView";
import type { Post, ProductTag } from "@/lib/types";

const IMG = "/looks/post-demo-1.jpg";
const TAGS: ProductTag[] = [
  { id: "t1", name: "Moto Leather Jacket", brand: "Brand Co", price: 248, currency: "USD", url: "https://brand.example/moto", x: 38, y: 34 },
  { id: "t2", name: "Wide Cargo Pant", brand: "Indie Shop", price: 92, currency: "USD", url: "https://indie.example/cargo", x: 30, y: 70 },
];
const POST: Post = { id: "p1", userId: "u1", imageUrl: IMG, caption: "Night shift fit ✦", hashtags: [], likes: [], comments: [], createdAt: Date.now(), productTags: TAGS };

const pc = (id: string, category: string, label: string, extra: Partial<Found["piece"]>, x: number, y: number): Found["piece"] =>
  ({ id, category, label, color: "", material: "", style: "", brandText: "", box: [0, 0, 1, 1], query: label, confidence: 0.9, x, y, ...extra });
const NAMES: Record<string, string[]> = { g0: ["Slim Wool Blazer", "Tailored Blazer", "Two-Button Blazer"], g1: ["Slim Suit Trouser", "Pleated Wool Pant", "Tapered Trouser"], g2: ["Penny Loafer", "Leather Loafer", "Horsebit Loafer"] };
const mk = (pid: string, imgs: string[], brand?: string): Found["result"]["matches"] => imgs.map((im, k) => ({
  id: `${pid}${k}`, name: NAMES[pid][k], brand: k === 0 && brand ? brand : ["Studio Vale", "Linea", "Atelier North"][k],
  merchant: "", price: [189, 145, 220][k], currency: "USD", url: "https://x.example", imageUrl: im, match: k === 0 && brand ? "exact" : "similar" }));
const FOUND: Found[] = [
  { piece: pc("g0", "outerwear", "navy wool blazer", { color: "navy", material: "wool", style: "tailored" }, 50, 37), result: { pieceId: "g0", query: "navy wool blazer", searchAvailable: true, matches: mk("g0", ["/looks/closet-merino.jpg", "/looks/chrome.jpg", "/looks/avery.jpg"]) } },
  { piece: pc("g1", "pants", "navy suit trousers", { color: "navy", material: "wool", style: "slim" }, 48, 68), result: { pieceId: "g1", query: "navy suit trousers", searchAvailable: true, matches: mk("g1", ["/looks/chrome.jpg", "/looks/closet-merino.jpg", "/looks/avery.jpg"]) } },
  { piece: pc("g2", "shoes", "brown leather loafers", { color: "brown", material: "leather", brandText: "Atelier North" }, 46, 94), result: { pieceId: "g2", query: "Atelier North brown leather loafers", searchAvailable: true, matches: mk("g2", ["/looks/closet-heel.jpg", "/looks/closet-bag.jpg", "/looks/chrome.jpg"], "Atelier North") } },
  { piece: pc("g3", "belt", "brown leather belt", { color: "brown", material: "leather" }, 50, 52), result: { pieceId: "g3", query: "brown leather belt", searchAvailable: false, matches: [] } },
];

function Lab() {
  const s = useSearchParams().get("s") ?? "earnings";
  const [tags, setTags] = useState<ProductTag[]>(TAGS.slice(0, 1));
  const noop = () => undefined;
  const shell = "relative mx-auto h-[844px] w-[390px] overflow-hidden text-[#f4ead2]";
  const scroll = useSearchParams().get("scroll");
  const liveParam = useSearchParams().get("live");
  useEffect(() => { if (scroll) document.getElementById("lab-scroll")?.scrollTo(0, Number(scroll)); }, [scroll, s]);
  if (s.startsWith("autotag")) return (
    <div id="lab-scroll" className={`${shell} mode-galaxy overflow-y-auto px-5 pb-10 pt-12`}>
      <h2 className="mb-3 text-[22px] font-semibold text-[color:var(--mode-gold)]">New Post</h2>
      {s === "autotag-start" && <>
        { }
        <img src={IMG} alt="" className="mb-3 aspect-[4/5] w-full rounded-[22px] object-cover" />
      </>}
      <AutoTagPanel image={IMG} used={0} onAdd={noop} initial={s === "autotag-start" ? undefined : FOUND} />
    </div>
  );
  if (s === "tag") return (
    <div className={`${shell} mode-galaxy overflow-y-auto px-5 pt-12`}>
      <h2 className="mb-3 text-[22px] font-semibold text-[color:var(--mode-gold)]">New Post</h2>
      <ProductTagEditor image={IMG} tags={tags} onChange={setTags} initialDraft={{ x: 30, y: 70, name: "Wide Cargo Pant", brand: "Indie Shop", price: "92", url: "indie.example/cargo" }} />
    </div>
  );
  if (s === "post" || s === "shop") return (
    <div className={`${shell} mode-galaxy px-4 pt-12`}>
      <p className="mb-2 text-[13px]"><b>@nova</b> <span className="text-[#a99f88]">· 2h</span></p>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] border border-[color:color-mix(in_srgb,_var(--mode-gold)_30%,_transparent)]">
        { }
        <img src={IMG} alt="" className="h-full w-full object-cover" />
        <CommissionChip className="absolute left-3 top-3 z-[3]" />
        <TagPins tags={TAGS} />
      </div>
      <p className="mt-2 text-[14px]"><b>nova</b> Night shift fit ✦</p>
      <button type="button" className="mt-2 rounded-full border border-[color:var(--mode-gold)] px-3 py-1 text-[12px] text-[color:var(--mode-gold)]">Shop the page</button>
      {s === "shop" && <ShopSheetView post={POST} posterName="nova" onClose={noop} onShop={noop} />}
    </div>
  );
  if (s === "payout") return (
    <div className={shell}><PayoutSetupView current={null} verified adult split={0.85} minPayout={25} onSave={async () => undefined} onClose={noop} onVerify={noop} /></div>
  );
  return (
    <div className={shell}>
      <EarningsView
        s={{ clicks: 1284, sales: 37, pending: 84.2, approved: 46.75, paid: 212.4, currency: "USD", creatorSplit: 0.85, minPayout: 25,
          recent: [{ id: "a", productId: "t1", postId: "p1", amount: 17, status: "pending", at: Date.now() - 3 * 864e5 },
                   { id: "b", productId: "t2", postId: "p1", amount: 7.82, status: "approved", at: Date.now() - 12 * 864e5 },
                   { id: "c", productId: "t2", postId: "p1", amount: 7.82, status: "reversed", at: Date.now() - 20 * 864e5 }] }}
        names={{ t1: "Moto Leather Jacket", t2: "Wide Cargo Pant" }}
        onClose={noop} onPayout={noop} hasPayoutMethod live={liveParam !== "0"}
      />
    </div>
  );
}
export default function AffiliateLab() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Suspense><Lab /></Suspense>;
}
