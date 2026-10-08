// Minimal TS loader for scripts/test-genesis.mjs: transpiles src/*.ts with the
// project's TypeScript and maps the "@/..." alias to ./src. Test-only.
const fs = require("fs");
const path = require("path");
const Module = require("module");
const ts = require("typescript");

const SRC = path.resolve(__dirname, "../src");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request.startsWith("@/")) {
    const base = path.join(SRC, request.slice(2));
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      if (fs.existsSync(base + ext)) return base + ext;
    }
  }
  if (request.startsWith(".") && parent && parent.filename && parent.filename.startsWith(SRC)) {
    const base = path.resolve(path.dirname(parent.filename), request);
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      if (fs.existsSync(base + ext)) return base + ext;
    }
  }
  return origResolve.call(this, request, parent, ...rest);
};
for (const ext of [".ts", ".tsx"]) {
  require.extensions[ext] = function (module, filename) {
    const out = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: filename,
    });
    module._compile(out.outputText, filename);
  };
}
