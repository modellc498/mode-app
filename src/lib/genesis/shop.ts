/**
 * Fashion Sense "shop similar" — TEXT ONLY. Builds a retailer search URL from
 * words (colour name, fabric, category). No photo, no hex blob, no visual
 * search service. The rstyle.me/+MODE link is the pre-existing one; no new
 * affiliate IDs are introduced here.
 */
import { normalizeHex } from "./color";
import { colorName } from "./palette";

function slug(s: string) {
  return encodeURIComponent(s.replace(/\s+/g, " ").trim());
}

/** Plain-language search text, e.g. "navy wool gabardine coat". */
export function shopQuery(opts: { category?: string; hex?: string; material?: string }): string {
  const hex = opts.hex ? normalizeHex(opts.hex) : null;
  const color = hex ? colorName(hex).toLowerCase() : "";
  const material = (opts.material || "")
    .toLowerCase()
    .replace(/unknown|sensed cloth|blend of/g, "")
    .trim();
  const category = (opts.category || "").toLowerCase().trim();
  const words = [color, material, category].filter(Boolean);
  // avoid "leather leather bag"
  return [...new Set(words.join(" ").split(/\s+/))].join(" ") || "fashion";
}

const PARTNERS = [
  (q: string) => `https://www.net-a-porter.com/en-us/shop/search?q=${slug(q)}`,
  (q: string) => `https://www.farfetch.com/shopping/search/items.aspx?q=${slug(q)}`,
  (q: string) => `https://www.ssense.com/en-us/search?q=${slug(q)}`,
  (q: string) => `https://www.shopbop.com/search?q=${slug(q)}`,
  (q: string) => `https://rstyle.me/+MODE?q=${slug(q)}`,
];

/** Deterministic retailer pick for a query so the same piece keeps its link. */
export function shopSearchUrl(opts: { category?: string; hex?: string; material?: string }): string {
  const q = shopQuery(opts);
  const i = Math.abs(q.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % PARTNERS.length;
  return PARTNERS[i](q);
}
