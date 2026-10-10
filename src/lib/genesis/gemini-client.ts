/**
 * Google Gemini through Firebase AI Logic (project mode-5c5e1), in the app.
 * Reuses the one Firebase app from src/lib/firebase.ts (no second init, no
 * API key of our own: Firebase AI Logic proxies Gemini for this Firebase app).
 *
 * Used by Fashion Sense (Scan, Digitize, Aura, Alchemy, outfit matching, lens)
 * and by Genesis chat (text) and voice (Gemini Live).
 */
import {
  getAI,
  getGenerativeModel,
  getLiveGenerativeModel,
  GoogleAIBackend,
  ResponseModality,
  type AI,
  type LiveSession,
} from "firebase/ai";
import { getFirebase } from "@/lib/firebase";

export const GEMINI_MODEL = (process.env.NEXT_PUBLIC_GEMINI_MODEL || "").trim() || "gemini-2.5-flash";
export const GEMINI_LIVE_MODEL =
  (process.env.NEXT_PUBLIC_GEMINI_LIVE_MODEL || "").trim() || "gemini-live-2.5-flash-preview";
/** Gemini Live prebuilt voice for Genesis. */
export const GEMINI_VOICE = (process.env.NEXT_PUBLIC_GEMINI_VOICE || "").trim() || "Aoede";

export type GeminiImage = { data: string; mimeType: string };
/** One-shot generation: prompt (+ optional image) -> text. Injected so tests can mock it. */
export type GeminiGenerate = (prompt: string, opts?: { image?: GeminiImage; json?: boolean }) => Promise<string>;

let ai: AI | null | undefined;
function firebaseAI(): AI | null {
  if (ai !== undefined) return ai;
  const fb = getFirebase();
  ai = fb ? getAI(fb.app, { backend: new GoogleAIBackend() }) : null;
  return ai;
}

export function geminiAvailable(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-use-before-define
  return generateImpl !== firebaseGenerate || firebaseAI() != null;
}

export class GeminiUnavailable extends Error {
  constructor(msg = "Gemini (Firebase AI Logic) is not configured in this build") {
    super(msg);
    this.name = "GeminiUnavailable";
  }
}

/** Real generator (Firebase AI Logic). Tests swap it with setGeminiGenerate. */
const firebaseGenerate: GeminiGenerate = async (prompt, opts = {}) => {
  const a = firebaseAI();
  if (!a) throw new GeminiUnavailable();
  const model = getGenerativeModel(a, {
    model: GEMINI_MODEL,
    generationConfig: { temperature: 0.4, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
  });
  const parts: ({ text: string } | { inlineData: GeminiImage })[] = [{ text: prompt }];
  if (opts.image) parts.unshift({ inlineData: opts.image });
  const res = await model.generateContent(parts);
  return res.response.text();
};

let generateImpl: GeminiGenerate = firebaseGenerate;
export const geminiGenerate: GeminiGenerate = (p, o) => generateImpl(p, o);
export function setGeminiGenerate(fn: GeminiGenerate | null) {
  generateImpl = fn ?? firebaseGenerate;
}

/** Streams a Genesis text reply. */
export async function geminiChatStream(
  system: string,
  history: { role: "user" | "assistant"; content: string }[],
  onDelta: (d: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const a = firebaseAI();
  if (!a) throw new GeminiUnavailable();
  const model = getGenerativeModel(a, { model: GEMINI_MODEL, systemInstruction: system, generationConfig: { temperature: 0.8 } });
  const contents = history.map((m) => ({ role: (m.role === "user" ? "user" : "model") as "user" | "model", parts: [{ text: m.content }] }));
  const { stream } = await model.generateContentStream({ contents }, { signal });
  let full = "";
  for await (const chunk of stream) {
    if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    const t = chunk.text();
    if (t) {
      full += t;
      onDelta(t);
    }
  }
  return full;
}

/** Opens a Gemini Live session (bidirectional audio, server VAD, barge-in, transcripts). */
export async function connectGeminiLive(system: string): Promise<LiveSession> {
  const a = firebaseAI();
  if (!a) throw new GeminiUnavailable();
  const model = getLiveGenerativeModel(a, {
    model: GEMINI_LIVE_MODEL,
    systemInstruction: system,
    generationConfig: {
      responseModalities: [ResponseModality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  });
  return model.connect();
}
