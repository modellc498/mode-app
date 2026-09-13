import { NextResponse } from "next/server";
import { closetAlchemyLook, localAlchemy } from "@/lib/fashion-engine";
import { geminiConfigured, geminiGenerate, parseJsonLoose } from "@/lib/gemini";
import type { AlchemyResult, ClosetItem, Post } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      post?: Post | null;
      closet: ClosetItem[];
      occasion?: string;
      season?: string;
      selectedIds?: string[];
    };
    const fallback = body.post
      ? localAlchemy(body.post, body.closet ?? [])
      : closetAlchemyLook(
          body.closet ?? [],
          body.occasion || "atelier",
          body.season || "now",
          body.selectedIds,
        );
    if (!geminiConfigured()) {
      return NextResponse.json({ ...fallback, stub: true });
    }
    const text = await geminiGenerate({
      prompt: `You are MODE Closet Alchemy. Recreate the seen look using ONLY owned closet pieces. List gaps with sourcing search queries.

Look: ${JSON.stringify(
        body.post
          ? {
              caption: body.post.caption,
              lookHex: body.post.lookHex,
              lookMaterial: body.post.lookMaterial,
              lookCategory: body.post.lookCategory,
            }
              : {
                  occasion: body.occasion || "atelier",
                  season: body.season || "now",
                  selectedIds: body.selectedIds ?? [],
                },
      )}
Closet: ${JSON.stringify(
        (body.closet ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          hex: c.dominantHexCode,
          material: c.materialComposition,
          category: c.itemCategory,
        })),
      )}

Return STRICT JSON:
{"description":"...","items":[{"id":"closet id","role":"top|bottom|shoe|access|outer|dress","reason":"..."}],"gaps":[{"role":"...","note":"...","sourcingUrl":"https://www.net-a-porter.com/en-us/shop/search?q=..."}]}
Only owned ids in items.`,
    });
    const parsed = parseJsonLoose<AlchemyResult>(text);
    if (!parsed.description || !Array.isArray(parsed.items)) {
      return NextResponse.json({ ...fallback, stub: true });
    }
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Alchemy failed" },
      { status: 500 },
    );
  }
}
