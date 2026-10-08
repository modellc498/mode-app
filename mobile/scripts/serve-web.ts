/**
 * Serve mobile/web with the same HTTP code the app runs on-device
 * (src/server/http.ts), over Node's net module. For local checks only:
 *   npx tsx scripts/serve-web.ts [port] [dir]
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { HttpConnection, type FileSource } from "../src/server/http";

const port = Number(process.argv[2] || 43191);
const root = path.resolve(process.argv[3] || path.join(__dirname, "..", "web"));

const files: FileSource = {
  size(rel) {
    try {
      const st = fs.statSync(path.join(root, rel));
      return st.isFile() ? st.size : null;
    } catch {
      return null;
    }
  },
  read(rel, start, length) {
    const fd = fs.openSync(path.join(root, rel), "r");
    const out = Buffer.alloc(length);
    fs.readSync(fd, out, 0, length, start);
    fs.closeSync(fd);
    return out;
  },
};

net
  .createServer((socket) => {
    const conn = new HttpConnection(files, (b) => socket.write(b), () => socket.end());
    socket.on("data", (d) => conn.push(d));
    socket.on("error", () => undefined);
  })
  .listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
