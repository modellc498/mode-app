const MODEL = "gemini-2.5-flash-preview-09-2025";

export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function geminiGenerate(opts: {
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<string> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error("GEMINI_API_KEY missing");
  }
  const parts: Record<string, unknown>[] = [{ text: opts.prompt }];
  if (opts.imageBase64) {
    const raw = opts.imageBase64.replace(/^data:[^;]+;base64,/, "");
    parts.unshift({
      inlineData: {
        mimeType: opts.mimeType || "image/jpeg",
        data: raw,
      },
    });
  }
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: "application/json",
        },
      }),
    },
  );
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Gemini error ${res.status}: ${t.slice(0, 280)}`);
  }
  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text =
    json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ??
    "";
  return text;
}

export function parseJsonLoose<T>(text: string): T {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fence ? fence[1] : trimmed;
  return JSON.parse(raw) as T;
}
