import { NextResponse } from "next/server";
import { geminiConfigured, geminiGenerate, parseJsonLoose } from "@/lib/gemini";
import { localOutfitMatch } from "@/lib/color-theory";
import type { ClosetItem, OutfitMatchResult } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      items: ClosetItem[];
      selectedId: string;
      prompt: string;
    };
    const items = body.items ?? [];
    const selected = items.find((i) => i.id === body.selectedId) ?? items[0];
    if (!selected) {
      return NextResponse.json({ error: "No closet items" }, { status: 400 });
    }
    const fallback = localOutfitMatch(items, selected, body.prompt || "Casual look");
    if (!geminiConfigured()) {
      return NextResponse.json({ ...fallback, stub: true });
    }
    const catalog = items.map((i) => ({
      id: i.id,
      name: i.name,
      dominantHexCode: i.dominantHexCode,
      materialComposition: i.materialComposition,
      itemCategory: i.itemCategory,
    }));
    const text = await geminiGenerate({
      prompt: `You are MODE, a luxury fashion stylist. Using color theory (complementary, analogous, triadic, neutrals) and material pairing, build an outfit.

User prompt: ${JSON.stringify(body.prompt || "Casual look")}
Anchor item id: ${selected.id}
Closet JSON: ${JSON.stringify(catalog)}

Return STRICT JSON only:
{"description":"2-4 sentence editorial styling note","items":[{"id":"closet item id","role":"Anchor|Support|Accent|Layer","reason":"one sentence"}]}

Only use ids from the closet. Include the anchor. 3 to 5 items total.`,
    });
    const parsed = parseJsonLoose<OutfitMatchResult>(text);
    if (!parsed.description || !Array.isArray(parsed.items)) {
      return NextResponse.json({ ...fallback, stub: true });
    }
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Outfit match failed",
      },
      { status: 500 },
    );
  }
}
