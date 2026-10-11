import type { NetworkConversion } from "./types";
const num = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "0").replace(/[^0-9.-]/g, "")) || 0);
export function mapStatus(s: unknown): NetworkConversion["networkStatus"] {
  const v = String(s ?? "").toLowerCase();
  if (/(revers|reject|void|cancel|return|declin|disqualif)/.test(v)) return "reversed";
  if (/(lock|ready|paid|approv|confirm|final)/.test(v)) return "locked";
  return "pending";
}
/** Generic postback: {txnId|id, subId|tc|TrackingCode, amount|SaleAmount, commission|Amount, status, currency, ts}. */
export function genericRow(network: string, r: Record<string, unknown>): NetworkConversion | null {
  const subId = String(r.subId ?? r.subid ?? r.tc ?? r.TrackingCode ?? r.cuid ?? r.xcust ?? "");
  const id = String(r.txnId ?? r.id ?? r.CommissionID ?? r.ID ?? "");
  if (!subId || !id) return null;
  return {
    network, networkTxnId: id, subId,
    orderAmount: num(r.orderAmount ?? r.amount ?? r.SaleAmount ?? r.sale),
    commission: num(r.commission ?? r.Amount ?? r.CommissionAmount),
    currency: String(r.currency ?? r.Currency ?? "USD"),
    networkStatus: mapStatus(r.status ?? r.Status),
    occurredAt: Number(r.ts ?? Date.parse(String(r.EventDate ?? r.date ?? "")) ?? Date.now()) || Date.now(),
  };
}
export function rows(body: unknown): Record<string, unknown>[] {
  if (Array.isArray(body)) return body as Record<string, unknown>[];
  const b = body as Record<string, unknown>;
  const list = b?.conversions ?? b?.Commissions ?? b?.data;
  return Array.isArray(list) ? (list as Record<string, unknown>[]) : b ? [b] : [];
}
