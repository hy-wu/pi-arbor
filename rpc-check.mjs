// Run only against an explicitly isolated server-a copy. Each run makes real model calls.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { build } from "esbuild";
const root = process.env.PI_ARBOR_CHECK;
assert(/^\/tmp\/pi-arbor-check-[\w-]+$/.test(root || ""));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arbor-rpc-test-"));
await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: ["rpc.ts", "remote.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outdir: dir,
  outExtension: { ".js": ".mjs" },
});
const { run } = await import(dir + "/rpc.mjs");
const { loadSessions } = await import(dir + "/remote.mjs");
const before = await loadSessions("server-a");
const s = before.sessions.find((x) => !x.source);
assert(s?.file.startsWith(root + "/sessions/"));
const entry = s.entries.find((x) => x.role === "system")?.id;
assert(entry);
function ask(mode) {
  return new Promise((resolve, reject) => {
    const result = { body: "" };
    run(
      {
        host: "server-a",
        file: s.file,
        session: s.id,
        entry,
        mode,
        text: "Reply only ARBOR_OK. Do not use tools.",
      },
      (v) => {
        Object.assign(result, v);
        result.body += v.delta || "";
        if (v.done) v.error ? reject(Error(v.error)) : resolve(result);
      },
    );
  });
}
const info = await ask("info");
assert(info.models.length);
const branch = await ask("branch");
const summary = await ask("summary");
const forks = await Promise.all([ask("arborClone"), ask("arborClone")]);
const after = await loadSessions("server-a");
const original = after.sessions.find((x) => x.id === s.id);
const added = original.entries.slice(s.entries.length);
assert(
  added.some(
    (e) =>
      e.role === "branch_summary" &&
      e.parentId === entry &&
      e.fromId === branch.entry,
  ),
);
for (const r of [branch, summary, ...forks]) {
  assert(r.body.includes("ARBOR_OK"));
  const target = after.sessions.find((x) => x.id === r.session);
  assert(target.entries.some((x) => x.id === r.entry));
  if (forks.includes(r)) {
    assert.equal(target.parent, s.file);
    assert.equal(target.anchor, entry);
  }
}
assert.notEqual(forks[0].session, forks[1].session);
console.log(
  "Verified branch, summary origin, two independent selected-node clones, streaming, models:",
  info.models.length,
);
fs.rmSync(dir, { recursive: true });
