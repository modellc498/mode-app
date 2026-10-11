/** Affiliate config. Env provides defaults; Firestore `artifacts/{APP}/affiliateConfig/main` can override (server-only). */
export const APP_ID = process.env.MODE_APP_ID || "mode-v1";
export const DEFAULTS = {
  /** Share of MODE's net commission paid to the poster (Alexander: 85/15). */
  creatorSplit: Number(process.env.AFFILIATE_CREATOR_SPLIT ?? 0.85),
  /** Days after a conversion is reported before it can lock (covers typical return windows). */
  lockDays: Number(process.env.AFFILIATE_LOCK_DAYS ?? 60),
  minPayout: Number(process.env.AFFILIATE_MIN_PAYOUT ?? 25),
  currency: "USD",
};
export type AffiliateConfig = typeof DEFAULTS;
export const P = {
  root: `artifacts/${APP_ID}`,
  config: `artifacts/${APP_ID}/affiliateConfig/main`,
  post: (id: string) => `artifacts/${APP_ID}/public/data/posts/${id}`,
  clicks: `artifacts/${APP_ID}/affiliateClicks`,
  conversions: `artifacts/${APP_ID}/affiliateConversions`,
  ledger: `artifacts/${APP_ID}/affiliateLedger`,
  payouts: `artifacts/${APP_ID}/affiliatePayouts`,
  summary: (uid: string) => `artifacts/${APP_ID}/users/${uid}/earnings/summary`,
  payoutSettings: (uid: string) => `artifacts/${APP_ID}/users/${uid}/payoutSettings/main`,
};
