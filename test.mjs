import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arbor-"));
await build({
  entryPoints: ["core.ts", "graph.ts"],
  outdir: dir,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
});
const { read } = await import(dir + "/core.mjs");
const { forest, layout } = await import(dir + "/graph.mjs");
const real = read();
console.log(
  "Local",
  real.sessions.length,
  real.sessions.reduce((n, s) => n + s.entries.length, 0),
  real.sessions.filter((s) => s.anchor).length,
  real.warnings.length,
);
function check(sessions) {
  const m = forest(sessions);
  const roots = [...m.values()].filter((n) => !n.up);
  const rows = roots.flatMap((n) => layout(m, n.key, new Set()));
  assert.equal(
    rows.length,
    sessions.reduce((n, s) => n + 1 + s.entries.length, 0),
  );
  assert.equal(new Set(rows.map((r) => r.n.key)).size, rows.length);
  return m;
}
check(real.sessions);
const a = {
  id: "1",
  type: "message",
  message: { role: "user", content: "$E=mc^2$" },
};
function write(id, entries, parentSession) {
  fs.writeFileSync(
    dir + "/" + id + ".jsonl",
    [{ type: "session", id, parentSession }, ...entries]
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
}
write("p", [
  a,
  { ...a, id: "2", parentId: "1" },
  {
    type: "branch_summary",
    id: "3",
    parentId: "1",
    fromId: "2",
    summary: "summary",
  },
]);
write("q", [a], "p.jsonl");
const m = check(read(dir).sessions),
  k = dir + "/p.jsonl";
assert.equal(m.get(k + "#1").children.length, 3);
assert.equal(m.get(k + "#3").summary, k + "#2");
assert.equal(layout(m, k, new Set([k]))[0].count, 5);
fs.rmSync(dir, { recursive: true });
console.log("ok");
