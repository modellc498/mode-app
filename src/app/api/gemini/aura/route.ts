import { NextResponse } from "next/server";
import { computeAura } from "@/lib/fashion-engine";
import { geminiConfigured, geminiGenerate, parseJsonLoose } from "@/lib/gemini";
import type { AuraScore, ClosetItem, Post } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      post: Post;
      closet: ClosetItem[];
      viewerId: string;
    };
    const fallback = computeAura(body.post, body.closet ?? [], body.viewerId);
    if (!geminiConfigured()) {
      return NextResponse.json({ ...fallback, stub: true });
    }
    const text = await geminiGenerate({
      prompt: `You are MODE Aura Match. Score 0-100 how the VIEWER's closet would complete THIS post's look using color theory and material affinity.

Post: ${JSON.stringify({
        caption: body.post.caption,
        lookHex: body.post.lookHex,
        lookMaterial: body.post.lookMaterial,
        lookCategory: body.post.lookCategory,
        shoppable: body.post.shoppable,
      })}
Closet: ${JSON.stringify(
        (body.closet ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          hex: c.dominantHexCode,
          material: c.materialComposition,
          category: c.itemCategory,
        })),
      )}

Heuristic score is ${fallback.score}. Refine it. Return STRICT JSON:
{"score":0-100,"reasons":["...","..."],"complete":[{"itemId":"...","reason":"..."}],"clash":[{"itemId":"...","reason":"..."}]}
Use only closet ids.`,
    });
    const parsed = parseJsonLoose<Partial<AuraScore>>(text);
    const byId = new Map((body.closet ?? []).map((c) => [c.id, c]));
    const mapPairs = (
      rows: { itemId?: string; reason?: string }[] | undefined,
      fallbackRows: AuraScore["complete"],
    ) => {
      if (!rows?.length) return fallbackRows;
      return rows
        .map((r) => {
          const item = byId.get(r.itemId || "");
          if (!item) return null;
          return {
            itemId: item.id,
            name: item.name,
            imageUrl: item.imageUrl,
            hex: item.dominantHexCode,
            reason: r.reason || "",
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    };
    return NextResponse.json({
      ...fallback,
      score: typeof parsed.score === "number" ? parsed.score : fallback.score,
      reasons: parsed.reasons?.length ? parsed.reasons : fallback.reasons,
      complete: mapPairs(parsed.complete, fallback.complete),
      clash: mapPairs(parsed.clash, fallback.clash),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Aura failed" },
      { status: 500 },
    );
  }
}
