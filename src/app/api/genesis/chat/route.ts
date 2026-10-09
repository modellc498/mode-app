import { handleChat } from "@/lib/genesis/server";

/** Genesis chat proxy. Key: process.env.XAI_API_KEY (server only). CORS locked to the app origin. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(req: Request) {
  return handleChat(req);
}

export function OPTIONS(req: Request) {
  return handleChat(req);
}
