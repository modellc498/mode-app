import { NextResponse } from "next/server";

function slug(s: string) {
  return encodeURIComponent(s.replace(/\s+/g, " ").trim());
}

function stubUrl(category: string, hex: string, material: string): string {
  const q = `${category} ${material} ${hex}`.trim();
  const partners = [
    `https://www.net-a-porter.com/en-us/shop/search?q=${slug(q)}`,
    `https://www.farfetch.com/shopping/search/items.aspx?q=${slug(q)}`,
    `https://www.ssense.com/en-us/search?q=${slug(q)}`,
    `https://www.matchesfashion.com/us/search?q=${slug(q)}`,
    `https://www.shopbop.com/search?q=${slug(q)}`,
    `https://rstyle.me/+MODE?q=${slug(q)}`,
  ];
  const i =
    Math.abs(
      q.split("").reduce((a, c) => a + c.charCodeAt(0), 0),
    ) % partners.length;
  return partners[i];
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    itemCategory?: string;
    dominantHexCode?: string;
    materialComposition?: string;
    imageBase64?: string;
  };
  const category = body.itemCategory || "fashion item";
  const hex = body.dominantHexCode || "#111111";
  const material = body.materialComposition || "unknown";
  const key = process.env.GOOGLE_LENS_API_KEY?.trim();
  if (!key) {
    return NextResponse.json({
      sourcingUrl: stubUrl(category, hex, material),
      provider: "simulated-google-lens",
      stub: true,
    });
  }
  // Real Lens Visual Match is not a public REST API with a simple key.
  // When a key is present we still return a sourced affiliate URL shaped
  // from the garment analysis (production would call a licensed partner).
  return NextResponse.json({
    sourcingUrl: stubUrl(category, hex, material),
    provider: "simulated-google-lens",
    stub: true,
  });
}
