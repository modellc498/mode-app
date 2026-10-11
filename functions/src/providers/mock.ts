import type { AffiliateProvider, NetworkConversion, ProductCandidate } from "./types";
import { genericRow, rows } from "./normalize";
/** Deterministic provider for tests / local dev. */
export class MockProvider implements AffiliateProvider {
  name = "mock";
  queued: NetworkConversion[] = [];
  async deepLink(productUrl: string, subId: string) {
    return `https://mock.affiliate.test/r?sub=${encodeURIComponent(subId)}&u=${encodeURIComponent(productUrl)}`;
  }
  /** Deterministic catalog: 4 candidates per query, one from a non-affiliate merchant (must be filtered out). */
  async searchProducts(query: string, opts: { brand?: string; limit?: number } = {}): Promise<ProductCandidate[]> {
    const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const brands = [opts.brand || "Atelier North", "Studio Vale", "Off-Network Co", "Linea"];
    return brands.map((b, i) => ({
      id: `${slug}-${i}`, name: `${query} ${["Classic", "Relaxed", "Edit", "Essential"][i]}`.trim(), brand: b, merchant: b,
      price: 40 + i * 25, currency: "USD", url: `https://${b.toLowerCase().replace(/[^a-z]/g, "")}.example/p/${slug}-${i}`,
      imageUrl: `https://img.mock.test/${slug}-${i}.jpg`, eligible: b !== "Off-Network Co",
    }));
  }
  async fetchConversions(since: number) { return this.queued.filter((c) => c.occurredAt >= since); }
  parsePostback(body: unknown) {
    return rows(body).map((r) => genericRow("mock", r)).filter((x): x is NetworkConversion => !!x);
  }
}
