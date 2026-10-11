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
export interface AffiliateProvider {
  name: string;
  /** Wrap a merchant product URL into a tracked network deep link carrying subId (= clickId). */
  deepLink(productUrl: string, subId: string): Promise<string>;
  /** Pull transactions changed since `since` (ms). Fallback when postbacks are missed. */
  fetchConversions(since: number): Promise<NetworkConversion[]>;
  /** Parse a provider postback body into conversions. */
  parsePostback(body: unknown): NetworkConversion[];
}
