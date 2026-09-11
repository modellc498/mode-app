import { NextResponse } from "next/server";
import { geminiConfigured, geminiGenerate, parseJsonLoose } from "@/lib/gemini";
import { localOutfitMatchAdvanced, sonicById } from "@/lib/fashion-engine";
import type { ClimateEstimate, ClosetItem, OutfitMatchResult, SonicVibeId } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      items: ClosetItem[];
      selectedId?: string;
      selectedIds?: string[];
      prompt: string;
      climate?: ClimateEstimate | null;
      sonicVibe?: SonicVibeId | string | null;
    };
    const items = body.items ?? [];
    const ids = body.selectedIds?.length
      ? body.selectedIds
      : body.selectedId
        ? [body.selectedId]
        : [];
    const selected = ids
      .map((id) => items.find((i) => i.id === id))
      .filter((x): x is ClosetItem => Boolean(x));
    const anchors = selected.length ? selected : items[0] ? [items[0]] : [];
    if (!anchors.length) {
      return NextResponse.json({ error: "No closet items" }, { status: 400 });
    }
    const sonic = body.sonicVibe ? sonicById(body.sonicVibe) : null;
    const fallback = localOutfitMatchAdvanced(
      items,
      anchors,
      body.prompt || "Casual look",
      body.climate,
      sonic,
    );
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
      prompt: `You are MODE, a luxury fashion stylist. Using color theory and material pairing, build scored outfit alternatives.

User prompt: ${JSON.stringify(body.prompt || "Casual look")}
Anchor item ids: ${JSON.stringify(anchors.map((a) => a.id))}
Climate: ${JSON.stringify(body.climate ?? null)}
Sonic palette: ${JSON.stringify(sonic)}
Closet JSON: ${JSON.stringify(catalog)}

Return STRICT JSON only:
{"description":"2-4 sentence editorial styling note","score":0-100,"weaveIndex":"cool|balanced|cocoon","climateBand":"hot|mild|cool|cold","climateNote":"one line","sonicNote":"one line or omit","items":[{"id":"closet item id","role":"Anchor|Support|Accent|Layer","reason":"one sentence"}],"alternatives":[{"score":0-100,"title":"short","description":"one line","items":[{"id":"id","role":"role","reason":"reason"}]}]}

Only use ids from the closet. Include the anchors. 3 alternatives with different color strategies. 3 to 5 items each.`,
    });
    const parsed = parseJsonLoose<OutfitMatchResult>(text);
    if (!parsed.description || !Array.isArray(parsed.items)) {
      return NextResponse.json({ ...fallback, stub: true });
    }
    return NextResponse.json({
      ...fallback,
      ...parsed,
      alternatives: parsed.alternatives?.length ? parsed.alternatives : fallback.alternatives,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Outfit match failed",
      },
      { status: 500 },
    );
  }
}
