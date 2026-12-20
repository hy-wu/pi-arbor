import { build } from "esbuild";
import fs from "node:fs";
await build({
  entryPoints: ["main.ts", "extension.ts", "preload.ts"],
  platform: "node",
  external: ["electron", "vscode"],
  outdir: "dist",
  bundle: true,
  outExtension: { ".js": ".cjs" },
});
await build({
  entryPoints: ["ui.tsx"],
  outdir: "dist",
  bundle: true,
  minify: true,
  loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
  define: { "process.env.NODE_ENV": '"production"' },
});
fs.copyFileSync("index.html", "dist/index.html");
