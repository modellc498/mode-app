import type { AffiliateProvider, NetworkConversion, ProductCandidate } from "./types";
import { genericRow, rows } from "./normalize";
/** Sovrn Commerce alternative. Env: SOVRN_API_KEY (site key), SOVRN_SECRET (reporting). clickId -> `cuid` (<=32 alnum). */
export class SovrnProvider implements AffiliateProvider {
  name = "sovrn";
  constructor(private env = process.env, private fetchImpl: typeof fetch = fetch) {}
  async deepLink(productUrl: string, subId: string) {
    const key = this.env.SOVRN_API_KEY;
    if (!key) throw new Error("sovrn: SOVRN_API_KEY not configured");
    const q = new URLSearchParams({ key, cuid: subId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 32), u: productUrl });
    return `https://redirect.viglink.com?${q}`;
  }
  /** Sovrn Commerce product search (Price Comparison API). Endpoint path per Sovrn docs; confirm at onboarding. */
  async searchProducts(query: string, opts: { brand?: string; limit?: number } = {}): Promise<ProductCandidate[]> {
    const key = this.env.SOVRN_API_KEY;
    if (!key) throw new Error("sovrn: SOVRN_API_KEY not configured");
    const q = new URLSearchParams({ apiKey: key, search: [opts.brand, query].filter(Boolean).join(" "), limit: String(opts.limit ?? 10), market: "usd_en" });
    const res = await this.fetchImpl(`${this.env.SOVRN_PRODUCTS_BASE || "https://comparisons.sovrn.com/api/affiliate/v3.5"}/sites/${encodeURIComponent(this.env.SOVRN_SITE_ID || "")}/compare/prices/usd_en/by/accuracy?${q}`);
    if (!res.ok) throw new Error(`sovrn products ${res.status}`);
    const j = (await res.json()) as unknown;
    const list = Array.isArray(j) ? j : ((j as { products?: unknown[] }).products ?? []);
    return (list as Record<string, unknown>[]).map((r, i) => ({
      id: String(r.id ?? r.productId ?? i), name: String(r.name ?? r.title ?? ""), brand: String(r.brand ?? ""),
      merchant: String((r.merchant as { name?: string })?.name ?? r.merchant ?? ""), price: Number(r.salePrice ?? r.price ?? 0),
      currency: String(r.currency ?? "USD"), url: String(r.deepLink ?? r.url ?? ""), imageUrl: r.image ? String(r.image) : undefined,
      eligible: r.affiliatable !== false && r.monetized !== false,
    })).filter((p) => p.url && p.name);
  }
  async fetchConversions(since: number): Promise<NetworkConversion[]> {
    const secret = this.env.SOVRN_SECRET;
    if (!secret) throw new Error("sovrn: SOVRN_SECRET not configured");
    const q = new URLSearchParams({ startDate: new Date(since).toISOString().slice(0, 10) });
    const res = await this.fetchImpl(`https://viglink.io/transactions?${q}`, { headers: { Authorization: `secret ${secret}` } });
    if (!res.ok) throw new Error(`sovrn transactions ${res.status}`);
    return this.parsePostback(await res.json());
  }
  parsePostback(body: unknown) {
    return rows(body).map((r) => genericRow("sovrn", r)).filter((x): x is NetworkConversion => !!x);
  }
}
