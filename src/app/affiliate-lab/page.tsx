"use client";
/** Dev-only preview of the affiliate screens with sample data (used for screenshots). */
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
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

function Lab() {
  const s = useSearchParams().get("s") ?? "earnings";
  const [tags, setTags] = useState<ProductTag[]>(TAGS.slice(0, 1));
  const noop = () => undefined;
  const shell = "relative mx-auto h-[844px] w-[390px] overflow-hidden text-[#f4ead2]";
  if (s === "tag") return (
    <div className={`${shell} mode-galaxy overflow-y-auto px-5 pt-12`}>
      <h2 className="mb-3 text-[22px] font-semibold text-[#e8c46a]">New Post</h2>
      <ProductTagEditor image={IMG} tags={tags} onChange={setTags} initialDraft={{ x: 30, y: 70, name: "Wide Cargo Pant", brand: "Indie Shop", price: "92", url: "indie.example/cargo" }} />
    </div>
  );
  if (s === "post" || s === "shop") return (
    <div className={`${shell} mode-galaxy px-4 pt-12`}>
      <p className="mb-2 text-[13px]"><b>@nova</b> <span className="text-[#a99f88]">· 2h</span></p>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] border border-[#e8c46a]/30">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={IMG} alt="" className="h-full w-full object-cover" />
        <CommissionChip className="absolute left-3 top-3 z-[3]" />
        <TagPins tags={TAGS} />
      </div>
      <p className="mt-2 text-[14px]"><b>nova</b> Night shift fit ✦</p>
      <button type="button" className="mt-2 rounded-full border border-[#e8c46a] px-3 py-1 text-[12px] text-[#e8c46a]">Shop the page</button>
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
        onClose={noop} onPayout={noop} hasPayoutMethod
      />
    </div>
  );
}
export default function AffiliateLab() {
  if (process.env.NODE_ENV === "production") return null;
  return <Suspense><Lab /></Suspense>;
}
