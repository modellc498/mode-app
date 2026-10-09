/**
 * Serves the web app bundled in the iOS app (MODE.app/web, copied in by
 * plugins/withWebBundle.js) on http://127.0.0.1:<port> so the WebView gets a
 * normal http origin: absolute /_next and /public paths resolve, WebGL
 * textures and fetch() are same-origin, and localStorage/IndexedDB persist
 * because the port is fixed.
 */
import { Directory, File, FileMode, Paths } from "expo-file-system";
import TcpSocket from "react-native-tcp-socket";

import { HttpConnection, type FileSource } from "./http";

export const WEB_PORT = 43191;
const HOST = "127.0.0.1";
const CACHE_MAX_FILE = 4 * 1024 * 1024;

type Index = Map<string, { file: File; size: number }>;

function indexDir(dir: Directory, prefix: string, out: Index) {
  for (const entry of dir.list()) {
    if (entry instanceof Directory) {
      indexDir(entry, `${prefix}${entry.name}/`, out);
    } else if (entry instanceof File) {
      out.set(`${prefix}${entry.name}`, { file: entry, size: entry.size ?? 0 });
    }
  }
}

/** The bundled site, or null when this binary has none (e.g. Expo Go / dev). */
export function bundledWebRoot(): Directory | null {
  try {
    const root = new Directory(Paths.bundle, "web");
    if (!root.exists) return null;
    if (!new File(root, "index.html").exists) return null;
    return root;
  } catch {
    return null;
  }
}

function makeSource(root: Directory): FileSource {
  const index: Index = new Map();
  indexDir(root, "", index);
  const cache = new Map<string, Uint8Array>();
  return {
    size(rel) {
      return index.get(rel)?.size ?? null;
    },
    read(rel, start, length) {
      const hit = index.get(rel);
      if (!hit) return new Uint8Array(0);
      let whole = cache.get(rel);
      if (!whole && hit.size <= CACHE_MAX_FILE) {
        whole = hit.file.bytesSync();
        cache.set(rel, whole);
      }
      if (whole) return whole.subarray(start, start + length);
      // Build 22 crash: open() with no mode is read-WRITE (FileHandle(forUpdating:)), which throws on
      // the read-only app bundle. splash-hum.wav (5.8 MB) was the first file over CACHE_MAX_FILE, so
      // the throw escaped the socket handler as an unhandled JS exception and iOS killed the app.
      try {
        const handle = hit.file.open(FileMode.ReadOnly);
        try {
          handle.offset = start;
          return handle.readBytes(length);
        } finally {
          handle.close();
        }
      } catch {
        // Last resort: read the whole file once (still bounded by what the bundle ships).
        whole = hit.file.bytesSync();
        cache.set(rel, whole);
        return whole.subarray(start, start + length);
      }
    },
  };
}

type Server = ReturnType<typeof TcpSocket.createServer>;

export class LocalWebServer {
  private server: Server | null = null;
  private readonly source: FileSource;
  port = WEB_PORT;

  constructor(root: Directory) {
    this.source = makeSource(root);
  }

  get url() {
    return `http://${HOST}:${this.port}/`;
  }

  /** Listen on WEB_PORT (or the next free port). Resolves with the URL. */
  async start(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const port = WEB_PORT + attempt;
      try {
        await this.listen(port);
        this.port = port;
        return this.url;
      } catch {
        // port busy, try the next one
      }
    }
    throw new Error("Could not open a local port for the MODE web bundle.");
  }

  /** iOS may reclaim the listening socket while suspended; reopen it on the same port. */
  async restart(): Promise<void> {
    await this.stop();
    for (let i = 0; i < 6; i += 1) {
      try {
        await this.listen(this.port);
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 150 * (i + 1)));
      }
    }
    await this.start();
  }

  stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        server.close(() => resolve());
      } catch {
        resolve();
      }
      setTimeout(resolve, 300);
    });
  }

  private listen(port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const server = TcpSocket.createServer((socket) => {
        socket.setNoDelay(true);
        const conn = new HttpConnection(
          this.source,
          (bytes) => {
            try {
              socket.write(bytes);
            } catch {
              // socket already closed by the WebView
            }
          },
          () => {
            try {
              socket.end();
            } catch {
              // ignore
            }
          },
        );
        socket.on("data", (data) => {
          // Never let a bad request or file read take the whole app down: drop this connection instead.
          try {
            conn.push(data as Uint8Array | string);
          } catch {
            try {
              socket.destroy();
            } catch {
              // already gone
            }
          }
        });
        socket.on("error", () => undefined);
      });
      let settled = false;
      server.on("error", (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      server.listen({ port, host: HOST, reuseAddress: true }, () => {
        if (settled) return;
        settled = true;
        this.server = server;
        resolve();
      });
    });
  }
}
