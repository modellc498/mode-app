import type { AffiliateProvider } from "./types";
import { WildfireProvider } from "./wildfire";
import { SovrnProvider } from "./sovrn";
import { MockProvider } from "./mock";
export * from "./types";
export { WildfireProvider, SovrnProvider, MockProvider };
let cached: AffiliateProvider | null = null;
export function getProvider(name = process.env.AFFILIATE_PROVIDER || "wildfire"): AffiliateProvider {
  if (cached && cached.name === name) return cached;
  cached = name === "sovrn" ? new SovrnProvider() : name === "mock" ? new MockProvider() : new WildfireProvider();
  return cached;
}
export function setProvider(p: AffiliateProvider) { cached = p; }
