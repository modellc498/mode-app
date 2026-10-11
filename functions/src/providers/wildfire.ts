import { createHmac } from "node:crypto";
import type { AffiliateProvider, NetworkConversion } from "./types";
import { genericRow, rows } from "./normalize";
/**
 * Wildfire Systems (wildlink) adapter. Credentials come from env (none issued yet):
 *   WILDFIRE_APP_ID, WILDFIRE_APP_KEY (secret), WILDFIRE_DEVICE_ID, WILDFIRE_DEVICE_TOKEN,
 *   WILDFIRE_API_BASE (default https://api.wfi.re).
 * MODE uses ONE server device for all links and passes the clickId as the TrackingCode, which Wildfire
 * returns on each commission record. Endpoint paths follow the public wildlink-api clients; confirm them
 * against the docs Wildfire issues at onboarding before go-live.
 * Wildfire exposes merchant/domain feeds, not product search: no searchProducts. Use `isEligibleUrl` (active-domain feed)
 * to check that a pasted or matched link is trackable.
 */
export class WildfireProvider implements AffiliateProvider {
  name = "wildfire";
  constructor(private env = process.env, private fetchImpl: typeof fetch = fetch) {}
  private get base() { return this.env.WILDFIRE_API_BASE || "https://api.wfi.re"; }
  private need() {
    const { WILDFIRE_APP_ID: id, WILDFIRE_APP_KEY: key, WILDFIRE_DEVICE_TOKEN: dt } = this.env;
    if (!id || !key || !dt) throw new Error("wildfire: credentials not configured");
    return { id, key, dt };
  }
  private headers() {
    const { id, key, dt } = this.need();
    const date = new Date().toISOString();
    const sig = createHmac("sha256", key).update(`${date}\n${dt}\n\n`).digest("hex");
    return { "Content-Type": "application/json", "X-WF-DateTime": date, Authorization: `WFAV1 ${id}:${sig}:${dt}:` };
  }
  /** Is this URL's domain in Wildfire's active-domain feed (affiliate-eligible)? Feed refreshes ~6h. */
  async isEligibleUrl(url: string) {
    const id = this.env.WILDFIRE_APP_ID; if (!id) return false;
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (!this.domains || Date.now() - this.domainsAt > 6 * 3600_000) {
      const r = await this.fetchImpl(`https://www.wildlink.me/data/${id}/active-domain/1`);
      const rows = (r.ok ? await r.json() : []) as { Domain?: string }[];
      this.domains = new Set(rows.map((d) => String(d.Domain ?? "").replace(/^www\./, "")));
      this.domainsAt = Date.now();
    }
    return this.domains.has(host);
  }
  private domains?: Set<string>; private domainsAt = 0;
  async deepLink(productUrl: string, subId: string) {
    const res = await this.fetchImpl(`${this.base}/v2/vanity`, {
      method: "POST", headers: this.headers(), body: JSON.stringify({ URL: productUrl, TrackingCode: subId }),
    });
    if (!res.ok) throw new Error(`wildfire vanity ${res.status}`);
    const j = (await res.json()) as { VanityURL?: string; URL?: string };
    const link = j.VanityURL || j.URL;
    if (!link) throw new Error("wildfire: merchant not supported");
    return link;
  }
  async fetchConversions(since: number): Promise<NetworkConversion[]> {
    const q = new URLSearchParams({ modified_since: new Date(since).toISOString() });
    const res = await this.fetchImpl(`${this.base}/v2/commission/detail?${q}`, { headers: this.headers() });
    if (!res.ok) throw new Error(`wildfire commissions ${res.status}`);
    return this.parsePostback(await res.json());
  }
  parsePostback(body: unknown) {
    return rows(body).map((r) => genericRow("wildfire", r)).filter((x): x is NetworkConversion => !!x);
  }
}
