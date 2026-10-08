import { NextResponse } from "next/server";
import { GENESIS_PROVIDER } from "@/lib/genesis/persona";
import { shopSearchUrl } from "@/lib/genesis/shop";

/**
 * Text-only "shop similar". The client answers this on-device (apiFetch →
 * localApi); this server twin returns the same shape. Any image in the body
 * is ignored — no visual search, nothing forwarded.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    itemCategory?: string;
    dominantHexCode?: string;
    materialComposition?: string;
  };
  return NextResponse.json({
    sourcingUrl: shopSearchUrl({
      category: body.itemCategory,
      hex: body.dominantHexCode,
      material: body.materialComposition,
    }),
    provider: GENESIS_PROVIDER,
    textOnly: true,
    onDevice: false,
    stub: false,
  });
}
