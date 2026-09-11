import { NextResponse } from "next/server";
import { fallbackPalette } from "@/lib/color-scan";
import { geminiConfigured, geminiGenerate, parseJsonLoose } from "@/lib/gemini";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      imageUrl?: string;
      seed?: string[];
      lookHex?: string;
    };
    const local = fallbackPalette(body.seed, body.lookHex);
    if (!geminiConfigured()) {
      return NextResponse.json({ hexes: local, stub: true });
    }
    const text = await geminiGenerate({
      prompt: `You are MODE Color Scanner. Given a fashion editorial, return 4 to 6 dominant/accent hex codes as worn cloth — not background.

Known seed: ${JSON.stringify(local)}
Image path (local demo): ${body.imageUrl}

Return STRICT JSON: {"hexes":["#RRGGBB",...]}`,
    });
    const parsed = parseJsonLoose<{ hexes: string[] }>(text);
    const hexes = (parsed.hexes ?? []).filter((h) => /^#?[0-9a-fA-F]{6}$/.test(h));
    if (hexes.length < 3) return NextResponse.json({ hexes: local, stub: true });
    return NextResponse.json({
      hexes: hexes.map((h) => (h.startsWith("#") ? h : `#${h}`).toUpperCase()),
    });
  } catch {
    return NextResponse.json({ hexes: fallbackPalette(), stub: true });
  }
}
