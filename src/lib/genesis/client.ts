/** Genesis text chat on Google Gemini (Firebase AI Logic), with notices for every failure. */
import { notice, type Notice } from "@/lib/genesis/conversation";
import { geminiChatStream, GeminiUnavailable } from "@/lib/genesis/gemini-client";
import { closetPrompt, type ClosetLine } from "@/lib/genesis/network";
import { GENESIS_INSTRUCTIONS } from "@/lib/genesis/persona";

export class GenesisNetError extends Error {
  constructor(public readonly notice: Notice) {
    super(notice.text);
    this.name = "GenesisNetError";
  }
}

function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Maps a Firebase AI / Gemini error to the notice the user sees. */
export function noticeForError(err: unknown): Notice {
  if (err instanceof GeminiUnavailable) return notice("not-configured");
  if (offline()) return notice("offline");
  const msg = `${(err as { code?: string })?.code ?? ""} ${(err as { message?: string })?.message ?? ""}`.toLowerCase();
  if (/429|quota|resource.?exhausted|rate/.test(msg)) return notice("rate-limited");
  if (/safety|blocked|prohibited/.test(msg)) return notice("blocked");
  if (/api-not-enabled|not.?enabled|terms of service|permission|403|404|api.?key|billing/.test(msg)) return notice("not-configured");
  if (/fetch|network|failed to fetch|load failed|unavailable|503|timeout/.test(msg)) return notice("unreachable");
  return notice("error");
}

type Stream = typeof geminiChatStream;
let streamImpl: Stream = geminiChatStream;
/** Tests only. */
export function setChatStream(fn: Stream | null) {
  streamImpl = fn ?? geminiChatStream;
}

/** Streams Genesis' text reply; calls onDelta per chunk. Resolves with the full text. */
export async function streamChat(
  messages: { role: "user" | "assistant"; content: string }[],
  closet: ClosetLine[],
  onDelta: (delta: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (offline()) throw new GenesisNetError(notice("offline"));
  try {
    return await streamImpl(`${GENESIS_INSTRUCTIONS} ${closetPrompt(closet)}`, messages, onDelta, signal);
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError" || signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    throw new GenesisNetError(noticeForError(err));
  }
}
