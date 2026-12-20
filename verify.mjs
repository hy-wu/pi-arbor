process.chdir(import.meta.dirname);
import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arbor-"));
await build({
  bundle: true,
  absWorkingDir: import.meta.dirname,
  entryPoints: ["remote.ts", "graph.ts", "core.ts"],
  outdir: dir,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
});
const { loadSessions } = await import(dir + "/remote.mjs");
const { read } = await import(dir + "/core.mjs");
const { forest, layout, compact } = await import(dir + "/graph.mjs");
function verify(host, data) {
  const m = forest(data.sessions);
  const nodes = [...m.values()];
  const roots = nodes.filter((n) => !n.up);
  const branches = nodes.filter(
    (n) => n.children.filter((k) => m.get(k).e).length > 1,
  );
  const { visible, owner, groups } = compact(m, new Set());
  assert.equal(visible.size + owner.size, m.size);
  assert.equal(compact(m, new Set(groups.keys())).visible.size, m.size);
  for (const n of nodes)
    if (!n.e || n.children.length > 1 || n.summary || n.e.role === "user")
      assert(visible.has(n.key));
  console.log(
    host,
    "compact",
    visible.size,
    "of",
    m.size,
    "windows",
    nodes.filter((n) => n.e?.stats?.window).length,
    "timings",
    nodes.filter((n) => n.e?.stats?.ttftMs != null).length,
    "families",
    roots.map((n) => [
      layout(m, n.key, new Set()).length,
      layout(visible, n.key, new Set()).length,
    ]),
  );
  const summary = nodes.filter((n) => n.e?.role === "branch_summary");
  const forks = data.sessions.filter((s) => s.source);
  console.log(host, {
    sessions: data.sessions.length,
    entries: nodes.length - data.sessions.length,
    branches: branches.length,
    parents: forks.length,
    anchors: forks.filter((s) => s.anchor).length,
    summaries: summary.length,
    warnings: data.warnings.length,
  });
  assert.equal(
    roots.flatMap((r) => layout(m, r.key, new Set())).length,
    nodes.length,
  );
  for (const n of summary) {
    assert(m.has(n.summary));
    assert.equal(n.up, n.s.file + "#" + n.e.parentId);
  }
  for (const s of forks) {
    assert(s.parent);
    assert.equal(m.get(s.file).up, s.parent + (s.anchor ? "#" + s.anchor : ""));
  }
  for (const n of branches)
    assert(layout(m, n.key, new Set([n.key]))[0].count >= 2);
}
const windows = String.raw`C:\Users\name\.pi\agent\sessions\a.jsonl`;
const f = "/mnt/c/Users/name/.pi/agent/sessions/a.jsonl";
const a =
  JSON.stringify({ type: "session", id: "p" }) +
  "\n" +
  JSON.stringify({
    type: "message",
    id: "a",
    message: { role: "user", content: "hello" },
  });
const b =
  JSON.stringify({ type: "session", id: "q", parentSession: windows }) +
  "\n" +
  a.split("\n")[1];
const demo = read(
  "server-wsl",
  new Map([
    ["/home/example-user/.pi/frostpi-wsl/sessions/a.jsonl", a],
    [f, a],
    [f + "2", b],
  ]),
);
assert.equal(demo.sessions.length, 2);
verify("WSL fixture", demo);
for (const host of process.argv.slice(2))
  verify(host, await loadSessions(host));
fs.rmSync(dir, { recursive: true });
