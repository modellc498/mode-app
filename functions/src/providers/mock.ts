import type { AffiliateProvider, NetworkConversion } from "./types";
import { genericRow, rows } from "./normalize";
/** Deterministic provider for tests / local dev. */
export class MockProvider implements AffiliateProvider {
  name = "mock";
  queued: NetworkConversion[] = [];
  async deepLink(productUrl: string, subId: string) {
    return `https://mock.affiliate.test/r?sub=${encodeURIComponent(subId)}&u=${encodeURIComponent(productUrl)}`;
  }
  async fetchConversions(since: number) { return this.queued.filter((c) => c.occurredAt >= since); }
  parsePostback(body: unknown) {
    return rows(body).map((r) => genericRow("mock", r)).filter((x): x is NetworkConversion => !!x);
  }
}
