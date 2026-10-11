export type ConversionStatus = "pending" | "approved" | "reversed";
/** A network transaction normalized to MODE's shape. `subId` is always MODE's clickId. */
export interface NetworkConversion {
  network: string;
  networkTxnId: string;
  subId: string;
  orderAmount: number;
  /** Net commission MODE receives (after the network/aggregator share). */
  commission: number;
  currency: string;
  /** Network-side state. "locked" = past the merchant's return window and payable to MODE. */
  networkStatus: "pending" | "locked" | "reversed";
  occurredAt: number;
}
/** A product candidate from a provider's catalog/search. Only `eligible` (affiliate-trackable) merchants are kept. */
export interface ProductCandidate {
  id: string; name: string; brand: string; merchant: string; price: number; currency: string;
  url: string; imageUrl?: string; eligible: boolean;
}
export interface AffiliateProvider {
  /** Product search. Providers without a search API omit it; MODE then falls back to a search query + pasted link. */
  searchProducts?(query: string, opts?: { brand?: string; limit?: number }): Promise<ProductCandidate[]>;
  name: string;
  /** Wrap a merchant product URL into a tracked network deep link carrying subId (= clickId). */
  deepLink(productUrl: string, subId: string): Promise<string>;
  /** Pull transactions changed since `since` (ms). Fallback when postbacks are missed. */
  fetchConversions(since: number): Promise<NetworkConversion[]>;
  /** Parse a provider postback body into conversions. */
  parsePostback(body: unknown): NetworkConversion[];
}
