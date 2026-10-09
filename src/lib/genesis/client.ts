/** App side of /api/genesis/* (through apiFetch, which enforces text-only bodies). */
import { apiFetch } from "@/lib/api-local";
import { notice, type Notice } from "@/lib/genesis/conversation";
import { PhotoPayloadError, type ClosetLine } from "@/lib/genesis/network";

export class GenesisNetError extends Error {
  constructor(public readonly notice: Notice) {
    super(notice.text);
    this.name = "GenesisNetError";
  }
}

export function noticeForStatus(status: number): Notice {
  if (status === 503 || status === 404) return notice("not-configured");
  if (status === 429) return notice("rate-limited");
  if (status === 400) return notice("blocked");
  if (status === 403) return notice("error");
  return notice("error");
}

function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function post(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  if (offline()) throw new GenesisNetError(notice("offline"));
  let res: Response;
  try {
    res = await apiFetch(path, { method: "POST", body: JSON.stringify(body), signal });
  } catch (err) {
    if (err instanceof PhotoPayloadError) throw new GenesisNetError(notice("blocked"));
    if ((err as { name?: string })?.name === "AbortError") throw err;
    // Online but the request failed (server down, CORS, DNS): not the user's connection.
    throw new GenesisNetError(notice(offline() ? "offline" : "unreachable"));
  }
  if (!res.ok) throw new GenesisNetError(noticeForStatus(res.status));
  return res;
}

/** Short-lived realtime token minted by the proxy. The xAI key never reaches the app. */
export async function fetchVoiceToken(signal?: AbortSignal): Promise<string> {
  const res = await post("/api/genesis/token", {}, signal);
  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new GenesisNetError(notice("not-configured"));
  return data.token;
}

/** Streams Genesis' text reply; calls onDelta per chunk. Resolves with the full text. */
export async function streamChat(
  messages: { role: "user" | "assistant"; content: string }[],
  closet: ClosetLine[],
  onDelta: (delta: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const res = await post("/api/genesis/chat", { messages, closet }, signal);
  const reader = res.body?.getReader?.();
  if (!reader) {
    const text = await res.text();
    if (text) onDelta(text);
    return text;
  }
  const dec = new TextDecoder();
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = dec.decode(value, { stream: true });
    if (chunk) {
      full += chunk;
      onDelta(chunk);
    }
  }
  return full;
}
