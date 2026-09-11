import { NextResponse } from "next/server";
import { geminiConfigured, geminiGenerate, parseJsonLoose } from "@/lib/gemini";
import type { DigitizeResult } from "@/lib/types";

function stubDigitize(): DigitizeResult {
  const palettes = [
    {
      dominantHexCode: "#1E4DB7",
      materialComposition: "Compact cotton twill",
      itemCategory: "Tailored jacket",
    },
    {
      dominantHexCode: "#2EC4B6",
      materialComposition: "Silk-satin",
      itemCategory: "Blouse",
    },
    {
      dominantHexCode: "#E8B84A",
      materialComposition: "Brushed wool",
      itemCategory: "Coat",
    },
    {
      dominantHexCode: "#F26A3A",
      materialComposition: "Nappa leather",
      itemCategory: "Accessory",
    },
    {
      dominantHexCode: "#E23E8C",
      materialComposition: "Crepe de chine",
      itemCategory: "Dress",
    },
    {
      dominantHexCode: "#2A2A2C",
      materialComposition: "Merino wool",
      itemCategory: "Knitwear",
    },
  ];
  return palettes[Math.floor(Math.random() * palettes.length)];
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      imageBase64?: string;
      mimeType?: string;
    };
    if (!body.imageBase64) {
      return NextResponse.json(
        { error: "imageBase64 required" },
        { status: 400 },
      );
    }
    if (!geminiConfigured()) {
      return NextResponse.json({
        ...stubDigitize(),
        stub: true,
      });
    }
    const text = await geminiGenerate({
      prompt: `Analyze this single garment photo. Ignore background, body, and props. Return STRICT JSON only with this exact shape:
{"dominantHexCode":"#RRGGBB","materialComposition":"short material description","itemCategory":"garment category"}
dominantHexCode must be a valid 6-digit hex. Be specific about fiber/finish in materialComposition.`,
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
    });
    const parsed = parseJsonLoose<DigitizeResult>(text);
    if (!parsed.dominantHexCode || !parsed.itemCategory) {
      return NextResponse.json({ ...stubDigitize(), stub: true });
    }
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Digitize failed", ...stubDigitize(), stub: true },
      { status: 200 },
    );
  }
}
