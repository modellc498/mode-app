/**
 * Genesis proxy (server only): /api/genesis/token and /api/genesis/chat.
 * Reads process.env.XAI_API_KEY; the key never reaches the app. Pure Web
 * Request -> Response handlers so they run on Netlify (Next route handlers),
 * Railway, or the test script with a mocked fetch.
 */
import { assertTextOnlyBody, closetPrompt, PhotoPayloadError, type ClosetLine } from "@/lib/genesis/network";
import { GENESIS_INSTRUCTIONS } from "@/lib/genesis/persona";

export const XAI_BASE = "https://api.x.ai/v1";
export const DEFAULT_CHAT_MODEL = "grok-4.20-non-reasoning";
/** The installed iOS app serves its bundle here (mobile/src/server). */
export const APP_ORIGIN = "http://127.0.0.1:43191";

type Env = Record<string, string | undefined>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function allowedOrigins(env: Env = process.env): string[] {
  const extra = (env.GENESIS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return [APP_ORIGIN, ...extra];
}

export function corsHeaders(origin: string | null, env: Env = process.env): Record<string, string> {
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && allowedOrigins(env).includes(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "600";
  }
  return h;
}

function json(status: number, body: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/* ---------- rate limiting (per instance, sliding window) ---------- */

type Bucket = { perMinute: number; perHour: number };
export const LIMITS: Record<"token" | "chat", Bucket> = {
  token: { perMinute: 6, perHour: 40 },
  chat: { perMinute: 20, perHour: 240 },
};
const hits = new Map<string, number[]>();

export function resetRateLimits() {
  hits.clear();
}

export function rateLimited(kind: "token" | "chat", ip: string, now = Date.now()): number | null {
  const key = `${kind}:${ip}`;
  const list = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  const lastMinute = list.filter((t) => now - t < 60_000).length;
  const lim = LIMITS[kind];
  if (lastMinute >= lim.perMinute) return 60;
  if (list.length >= lim.perHour) return 600;
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.delete(hits.keys().next().value as string);
  return null;
}

export function clientIp(req: Request): string {
  const h = req.headers;
  return (
    h.get("x-nf-client-connection-ip") ||
    h.get("cf-connecting-ip") ||
    (h.get("x-forwarded-for") || "").split(",")[0].trim() ||
    h.get("x-real-ip") ||
    "unknown"
  );
}

/** Shared gate: CORS origin lock, preflight, rate limit, key present. */
function gate(req: Request, kind: "token" | "chat", env: Env): { cors: Record<string, string>; fail?: Response } {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin, env);
  if (!origin || !allowedOrigins(env).includes(origin)) {
    return { cors, fail: json(403, { error: "origin_not_allowed" }, cors) };
  }
  if (req.method === "OPTIONS") return { cors, fail: new Response(null, { status: 204, headers: cors }) };
  if (req.method !== "POST") return { cors, fail: json(405, { error: "method_not_allowed" }, cors) };
  const wait = rateLimited(kind, clientIp(req));
  if (wait) return { cors, fail: json(429, { error: "rate_limited", retryAfter: wait }, { ...cors, "Retry-After": String(wait) }) };
  if (!env.XAI_API_KEY?.trim()) return { cors, fail: json(503, { error: "genesis_not_configured" }, cors) };
  return { cors };
}

/* ---------- POST /api/genesis/token ---------- */

export async function handleToken(req: Request, env: Env = process.env, fetchImpl: FetchLike = fetch): Promise<Response> {
  const { cors, fail } = gate(req, "token", env);
  if (fail) return fail;
  try {
    const r = await fetchImpl(`${XAI_BASE}/realtime/client_secrets`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.XAI_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ expires_after: { seconds: 300 } }),
    });
    if (!r.ok) return json(502, { error: "upstream", status: r.status }, cors);
    const data = (await r.json()) as {
      value?: string;
      expires_at?: number;
      client_secret?: { value?: string; expires_at?: number };
    };
    const token = data.value ?? data.client_secret?.value;
    if (!token) return json(502, { error: "upstream_no_token" }, cors);
    return json(200, { token, expiresAt: data.expires_at ?? data.client_secret?.expires_at ?? null }, cors);
  } catch {
    return json(502, { error: "upstream_unreachable" }, cors);
  }
}

/* ---------- POST /api/genesis/chat ---------- */

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type ChatBody = { messages: ChatTurn[]; closet?: ClosetLine[] };

const MAX_TURNS = 24;
const MAX_CHARS = 2000;

export function validateChat(body: unknown): ChatBody {
  if (!body || typeof body !== "object") throw new Error("bad_body");
  assertTextOnlyBody(body, "chat");
  const b = body as { messages?: unknown; closet?: unknown };
  if (!Array.isArray(b.messages) || !b.messages.length) throw new Error("no_messages");
  const messages: ChatTurn[] = b.messages.slice(-MAX_TURNS).map((m) => {
    const t = m as { role?: unknown; content?: unknown };
    if (t.role !== "user" && t.role !== "assistant") throw new Error("bad_role");
    if (typeof t.content !== "string") throw new Error("bad_content");
    return { role: t.role, content: t.content.slice(0, MAX_CHARS) };
  });
  if (messages[messages.length - 1].role !== "user") throw new Error("last_must_be_user");
  const closet = Array.isArray(b.closet)
    ? (b.closet as unknown[]).slice(0, 60).map((c) => {
        const l = (c ?? {}) as Record<string, unknown>;
        const s = (v: unknown) => String(v ?? "").slice(0, 60);
        return { name: s(l.name), category: s(l.category), color: s(l.color), material: s(l.material) };
      })
    : undefined;
  return { messages, closet };
}

export function systemPrompt(closet?: ClosetLine[]): string {
  return `${GENESIS_INSTRUCTIONS} ${closetPrompt(closet ?? [])} You are replying in text chat.`;
}

/** xAI SSE -> plain-text stream of reply deltas. */
export function sseToText(upstream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let buf = "";
  const reader = upstream.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        buf += dec.decode(value, { stream: true });
        let out = "";
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const evt = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
            out += evt.choices?.[0]?.delta?.content ?? "";
          } catch {
            /* partial or non-JSON keepalive */
          }
        }
        if (out) {
          controller.enqueue(enc.encode(out));
          return;
        }
      }
    },
    cancel() {
      void reader.cancel();
    },
  });
}

export async function handleChat(req: Request, env: Env = process.env, fetchImpl: FetchLike = fetch): Promise<Response> {
  const { cors, fail } = gate(req, "chat", env);
  if (fail) return fail;
  let body: ChatBody;
  try {
    body = validateChat(await req.json());
  } catch (err) {
    if (err instanceof PhotoPayloadError) return json(400, { error: "photos_not_allowed" }, cors);
    return json(400, { error: err instanceof Error ? err.message : "bad_body" }, cors);
  }
  try {
    const r = await fetchImpl(`${XAI_BASE}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.XAI_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.XAI_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL,
        stream: true,
        max_tokens: 600,
        messages: [{ role: "system", content: systemPrompt(body.closet) }, ...body.messages],
      }),
    });
    if (!r.ok || !r.body) return json(502, { error: "upstream", status: r.status }, cors);
    return new Response(sseToText(r.body), {
      status: 200,
      headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch {
    return json(502, { error: "upstream_unreachable" }, cors);
  }
}
