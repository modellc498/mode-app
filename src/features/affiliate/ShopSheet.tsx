"use client";
import { AnimatePresence, motion } from "framer-motion";
import { money, shopTag } from "@/lib/affiliate";
import type { Post, ProductTag } from "@/lib/types";

/** Shop sheet for a tagged post. The "Earns commission" disclosure is always rendered first (FTC). */
export function ShopSheetView({ post, posterName, onClose, onShop }: {
  post: Post; posterName: string; onClose: () => void; onShop: (t: ProductTag) => void;
}) {
  const tags = post.productTags ?? [];
  return (
    <AnimatePresence>
      <motion.div className="fixed inset-0 z-[80] flex items-end justify-center">
        <button type="button" aria-label="Close" className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
        <motion.div
          initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
          transition={{ type: "spring", stiffness: 280, damping: 32 }}
          className="relative z-10 w-full max-w-[430px] rounded-t-[26px] border-t border-[color:var(--mode-gold)] bg-[#120f19] px-5 pb-9 pt-3 text-[#f4ead2]"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
          <div className="flex items-center justify-between">
            <h3 className="text-[18px] font-semibold text-[color:var(--mode-gold)]">Shop this look</h3>
            <span className="rounded-full border border-[color:var(--mode-gold)] px-2 py-0.5 text-[10px] text-[color:var(--mode-gold)]">Earns commission</span>
          </div>
          <p className="mt-1.5 text-[12px] leading-snug text-[#a99f88]" role="note">
            #ad · @{posterName} and MODE may earn a commission if you buy, at no extra cost to you.
          </p>
          <ul className="mt-3 divide-y divide-white/[0.07]">
            {tags.map((t) => (
              <li key={t.id}>
                <button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={() => onShop(t)}>
                  <span className="h-11 w-11 shrink-0 rounded-xl bg-gradient-to-br from-[#6b4b2a] to-[#2a1a3e]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px]">{t.name}</span>
                    <span className="block truncate text-[12px] text-[#a99f88]">{t.brand || safeHost(t.url)}</span>
                  </span>
                  <span className="text-[14px] text-[color:var(--mode-gold)]">{money(t.price, t.currency)} ›</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-[#a99f88]">Opens in Safari.</p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
function safeHost(u: string) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } }

export function TaggedShopSheet({ post, posterName, onClose }: { post: Post; posterName: string; onClose: () => void }) {
  return <ShopSheetView post={post} posterName={posterName} onClose={onClose} onShop={(t) => { void shopTag(post, t); }} />;
}
