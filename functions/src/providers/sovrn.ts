import type { AffiliateProvider, NetworkConversion } from "./types";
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
