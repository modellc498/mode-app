"use client";
import { getFunctions, httpsCallable } from "firebase/functions";
import { getFirebase, inNativeShell } from "./firebase";
import { investorDemoOn } from "./investor-demo";
import type { Post, ProductTag } from "./types";

/** Default creator share; the server snapshot (summary.creatorSplit) wins when present. */
export const DEFAULT_CREATOR_SPLIT = 0.85;
export const MAX_TAGS = 10;
/** Set NEXT_PUBLIC_AFFILIATE_LIVE=1 once the Cloud Functions are deployed (Blaze). Until then tracking is off. */
export const AFFILIATE_LIVE = process.env.NEXT_PUBLIC_AFFILIATE_LIVE === "1";
export const pct = (split?: number) => `${Math.round((split ?? DEFAULT_CREATOR_SPLIT) * 100)}%`;
export const money = (n = 0, cur = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: cur }).format(n);

export function normalizeProductUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    u.protocol = "https:";
    return u.toString();
  } catch {
    return null;
  }
}

/** Opens a URL in Safari: native shell asks the app (Linking.openURL); web opens a new tab. */
export function openInSafari(url: string, pending?: Window | null) {
  const rn = (window as Window & { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
  if (inNativeShell() && rn) {
    rn.postMessage(JSON.stringify({ source: "mode", kind: "open-url", url }));
    return;
  }
  if (pending && !pending.closed) pending.location.href = url;
  else window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Shop a tagged product. The server records the click (poster, post, product, viewer) and wraps the link
 * with the network deep link (subId = clickId). Users never see or handle a code.
 */
export async function shopTag(post: Post, tag: ProductTag) {
  // Open the tab synchronously (popup blockers), then point it at the tracked link.
  const pending = inNativeShell() ? null : window.open("about:blank", "_blank");
  if (pending) pending.opener = null;
  // Investor demo: open the product, but never record a real affiliate click.
  const fb = investorDemoOn() ? null : getFirebase();
  let target = tag.url;
  if (fb) {
    try {
      const fn = httpsCallable<{ postId: string; tagId: string }, { clickId: string; url: string }>(
        getFunctions(fb.app, "us-central1"), "createClick");
      const { data } = await Promise.race([
        fn({ postId: post.id, tagId: tag.id }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000)),
      ]);
      const goBase = process.env.NEXT_PUBLIC_AFFILIATE_GO_BASE?.trim();
      target = goBase ? `${goBase.replace(/\/$/, "")}/go/${data.clickId}` : data.url;
    } catch {
      // Functions not deployed yet (Spark plan) or offline: still let the shopper through, untracked.
    }
  }
  openInSafari(target, pending);
}
