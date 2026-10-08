/**
 * Minimal HTTP/1.1 static file responder for the bundled web app.
 *
 * Transport-agnostic: feed it raw request bytes with `push()`, it calls
 * `send()` with response bytes. Used on-device over react-native-tcp-socket
 * (src/server/localServer.ts) and in Node for tests (scripts/serve-web.mjs).
 *
 * Supports GET/HEAD, keep-alive, pipelined requests, byte ranges (WebKit
 * media elements need 206 responses), directory index.html and 404.html.
 */
import { Buffer } from "buffer";

export interface FileSource {
  /** Size in bytes of a regular file at `rel` (no leading slash), or null. */
  size(rel: string): number | null;
  /** Read `length` bytes starting at `start`. */
  read(rel: string, start: number, length: number): Uint8Array;
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  js: "application/javascript; charset=utf-8",
  mjs: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  map: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
  wasm: "application/wasm",
  webmanifest: "application/manifest+json",
};

const CHUNK = 256 * 1024;
const MAX_HEAD = 64 * 1024;
const CRLF2 = Buffer.from("\r\n\r\n");

export function contentType(rel: string): string {
  const ext = rel.slice(rel.lastIndexOf(".") + 1).toLowerCase();
  return TYPES[ext] ?? "application/octet-stream";
}

/** Map a request target to a file in the source, or null. */
export function resolvePath(target: string, files: FileSource): string | null {
  let p = target.split("#")[0].split("?")[0];
  try {
    p = decodeURIComponent(p);
  } catch {
    return null;
  }
  if (!p.startsWith("/") || p.includes("\0")) return null;
  const parts = p.split("/").filter((s) => s && s !== ".");
  if (parts.some((s) => s === "..")) return null;
  const rel = parts.join("/");
  const dir = p.endsWith("/") || rel === "";
  const candidates = dir
    ? [rel ? `${rel}/index.html` : "index.html"]
    : [rel, `${rel}/index.html`, `${rel}.html`];
  for (const c of candidates) if (files.size(c) != null) return c;
  return null;
}

type Request = { method: string; target: string; headers: Record<string, string>; close: boolean };

export class HttpConnection {
  private buf: Buffer = Buffer.alloc(0);
  private skip = 0;
  private dead = false;

  constructor(
    private readonly files: FileSource,
    private readonly send: (bytes: Uint8Array) => void,
    private readonly end: () => void,
  ) {}

  push(data: Uint8Array | string) {
    if (this.dead) return;
    const chunk = typeof data === "string" ? Buffer.from(data, "binary") : Buffer.from(data);
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      if (this.skip > 0) {
        const n = Math.min(this.skip, this.buf.length);
        this.buf = this.buf.slice(n);
        this.skip -= n;
        if (this.skip > 0) return;
      }
      const at = this.buf.indexOf(CRLF2);
      if (at < 0) {
        if (this.buf.length > MAX_HEAD) this.fail(431, "Request Header Fields Too Large");
        return;
      }
      const head = this.buf.slice(0, at).toString("latin1");
      this.buf = this.buf.slice(at + 4);
      const req = parseHead(head);
      if (!req) {
        this.fail(400, "Bad Request");
        return;
      }
      const bodyLen = Number(req.headers["content-length"] || 0);
      if (bodyLen > 0) this.skip = bodyLen;
      this.handle(req);
      if (this.dead) return;
    }
  }

  private fail(status: number, text: string) {
    this.writeHead(status, text, { "Content-Type": "text/plain", "Content-Length": String(text.length), Connection: "close" });
    this.send(Buffer.from(text));
    this.dead = true;
    this.end();
  }

  private writeHead(status: number, reason: string, headers: Record<string, string>) {
    let s = `HTTP/1.1 ${status} ${reason}\r\n`;
    for (const [k, v] of Object.entries(headers)) s += `${k}: ${v}\r\n`;
    this.send(Buffer.from(`${s}\r\n`, "latin1"));
  }

  private handle(req: Request) {
    const conn = req.close ? "close" : "keep-alive";
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (req.method === "OPTIONS") {
        this.writeHead(204, "No Content", { Allow: "GET, HEAD, OPTIONS", "Content-Length": "0", Connection: conn });
      } else {
        this.writeHead(405, "Method Not Allowed", { Allow: "GET, HEAD, OPTIONS", "Content-Length": "0", Connection: conn });
      }
      return this.after(req);
    }
    let rel = resolvePath(req.target, this.files);
    let status = 200;
    if (rel == null) {
      status = 404;
      rel = this.files.size("404.html") != null ? "404.html" : null;
      if (rel == null) {
        this.writeHead(404, "Not Found", { "Content-Type": "text/plain", "Content-Length": "9", Connection: conn });
        if (req.method === "GET") this.send(Buffer.from("Not Found"));
        return this.after(req);
      }
    }
    const size = this.files.size(rel) ?? 0;
    let start = 0;
    let endByte = size - 1;
    const range = status === 200 ? req.headers.range : undefined;
    const headers: Record<string, string> = {
      "Content-Type": contentType(rel),
      "Accept-Ranges": "bytes",
      "Cache-Control": rel.startsWith("_next/static/") ? "public, max-age=31536000, immutable" : "no-cache",
      Connection: conn,
    };
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] || m[2])) {
        if (m[1]) {
          start = Number(m[1]);
          endByte = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        } else {
          const suffix = Number(m[2]);
          start = Math.max(0, size - suffix);
        }
        if (start > endByte || start >= size) {
          this.writeHead(416, "Range Not Satisfiable", { "Content-Range": `bytes */${size}`, "Content-Length": "0", Connection: conn });
          return this.after(req);
        }
        status = 206;
        headers["Content-Range"] = `bytes ${start}-${endByte}/${size}`;
      }
    }
    const length = Math.max(0, endByte - start + 1);
    headers["Content-Length"] = String(length);
    this.writeHead(status, status === 206 ? "Partial Content" : status === 404 ? "Not Found" : "OK", headers);
    if (req.method === "GET") {
      for (let off = 0; off < length; off += CHUNK) {
        this.send(this.files.read(rel, start + off, Math.min(CHUNK, length - off)));
      }
    }
    this.after(req);
  }

  private after(req: Request) {
    if (req.close) {
      this.dead = true;
      this.end();
    }
  }
}

function parseHead(head: string): Request | null {
  const lines = head.split("\r\n");
  const m = /^([A-Z]+) (\S+) HTTP\/(1\.[01])$/.exec(lines[0] ?? "");
  if (!m) return null;
  const headers: Record<string, string> = {};
  for (let i = 1; i < lines.length; i += 1) {
    const at = lines[i].indexOf(":");
    if (at > 0) headers[lines[i].slice(0, at).trim().toLowerCase()] = lines[i].slice(at + 1).trim();
  }
  const connection = (headers.connection || "").toLowerCase();
  const close = m[3] === "1.0" ? connection !== "keep-alive" : connection === "close";
  return { method: m[1], target: m[2], headers, close };
}
