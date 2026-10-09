/**
 * Genesis proxy as a standalone server (Railway Function / any Bun or Node 20 host).
 * Same handlers as the Next routes (src/lib/genesis/server.ts).
 * Env: XAI_API_KEY (required), XAI_CHAT_MODEL (optional), GENESIS_ALLOWED_ORIGINS (optional, comma list).
 * Build the single-file bundle with: node scripts/build-genesis-proxy.mjs
 */
import { handleChat, handleToken } from "@/lib/genesis/server";

export async function route(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url);
  if (pathname === "/api/genesis/token") return handleToken(req);
  if (pathname === "/api/genesis/chat") return handleChat(req);
  if (pathname === "/health") {
    return Response.json({ ok: true, configured: Boolean(process.env.XAI_API_KEY?.trim()) });
  }
  return new Response("Not found", { status: 404 });
}

declare const Bun: { serve: (o: { port: number; fetch: (r: Request) => Promise<Response> }) => unknown } | undefined;
const port = Number(process.env.PORT || 8080);
if (typeof Bun !== "undefined") {
  Bun.serve({ port, fetch: route });
  console.log(`genesis proxy on :${port}`);
}
