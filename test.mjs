import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arbor-"));
await build({
  entryPoints: ["core.ts", "graph.ts", "thinking.ts", "preferences.ts"],
  outdir: dir,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
});
const { read } = await import(dir + "/core.mjs");
const { forest, layout, compact } = await import(dir + "/graph.mjs");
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
write("multipart", [{...a,message:{role:"user",content:[
  {type:"text",text:"first"}, {type:"image"}, {type:"text",text:" second"},
]}}]);
assert.equal(read(dir).sessions.find(s=>s.id==="multipart").entries[0].promptText,"first second");
const { supportedLevels } = await import(dir + "/thinking.mjs");
assert.deepEqual(supportedLevels({ reasoning: false }), ["off"]);
assert.deepEqual(supportedLevels({ reasoning: true }), ["off", "minimal", "low", "medium", "high"]);
assert.deepEqual(supportedLevels({
  reasoning: true, thinkingLevelMap: { off: null, minimal: null, xhigh: "xhigh", max: null }
}), ["low", "medium", "high", "xhigh"]);
const turns = forest([{ file: "turn", entries: [
  { role: "user" }, { role: "assistant", tool: true, stopReason: "toolUse" },
  { role: "toolResult" }, { role: "assistant", stopReason: "stop" },
  { role: "user" }, { role: "assistant" }, { role: "user" },
].map((entry, i) => ({ ...entry, text: "text", id: String(i), parentId: i ? String(i-1) : undefined })) }]);
assert.deepEqual([...compact(turns, new Set()).visible.keys()],
  ["turn", "turn#0", "turn#3", "turn#4", "turn#5", "turn#6"]);
// Simulate one Pi process, including follow-ups typed during startup.
await build({ entryPoints: ["rpc.ts"], bundle: true, platform: "node", format: "esm",
  outfile: dir + "/rpc.mjs" });
const { tasks } = await import(dir + "/rpc.mjs");
fs.writeFileSync(dir + "/python3", `#!/usr/bin/env node
const lines = require("node:readline").createInterface({input:process.stdin});
const send = packet => console.log(JSON.stringify(packet));
const queue = [];
let started = false;
lines.on("line", line => {
  const m = JSON.parse(line);
  if (!m.type) return;
  let data = {sessionId:"s", commands:[{name:"arbor-position"}],
    entries:[{id:"a"}], leafId:"a"};
  if (m.type === "prompt") {
    if (!started && m.message === "one") {
      started = true;
      data = {disposition:"started"};
    } else {
      if (m.streamingBehavior !== "followUp" || !started) process.exit(2);
      queue.push(m.message);
      send({type:"queue_update", followUp:queue});
      data = {disposition:"queued"};
    }
  }
  send({type:"response", id:m.id, success:true, data});
  if (queue.length === 2 && m.type === "prompt") send({type:"agent_settled"});
});
`, {mode:0o700});
const events = [];
const originalPath = process.env.PATH;
await new Promise((resolve, reject) => {
  const jobs = tasks(({event}) => {
    events.push(event);
    if (event.done) {
      clearTimeout(timer);
      event.error ? reject(Error(event.error)) : resolve();
    }
  });
  const timer = setTimeout(() => jobs.dispose(), 5000);
  try {
    process.env.PATH = dir + path.delimiter + originalPath;
    jobs.handle({type:"run", id:"job", task:{host:"local", session:"s",
      entry:"a", mode:"branch", text:"one", file:"mock"}});
  } finally { process.env.PATH = originalPath; }
  for (const message of ["two","three"])
    jobs.handle({type:"followUp", id:"job", message});
});
assert.deepEqual(events.filter(e => e.accepted).map(e => e.accepted), ["two","three"]);
assert.deepEqual(events.filter(e => e.queued).at(-1).queued, ["two","three"]);
// Use a separate home so native directory selection cannot affect real settings.
const originalHome = process.env.HOME;
const previousRoot = process.env.PI_CODING_AGENT_SESSION_DIR;
try {
  process.env.HOME = dir;
  process.env.PI_CODING_AGENT_SESSION_DIR = path.join(dir, "auto");
  const {prefs, writePref, setLocation, sessionLocation} = await import(dir + "/preferences.mjs");
  assert.equal(os.homedir(), dir);
  assert.deepEqual(sessionLocation(), {root:path.join(dir,"auto"),custom:false});
  writePref("sessionRoot", dir);
  assert.equal(sessionLocation().custom, false);
  assert.throws(()=>setLocation("relative"));
  setLocation(dir);
  assert.deepEqual(prefs().location, {root:dir,custom:true});
  writePref("language","en");
  assert.equal(prefs().language,"en");
  assert.equal(setLocation().root,path.join(dir,"auto"));
} finally {
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  if (previousRoot === undefined) delete process.env.PI_CODING_AGENT_SESSION_DIR;
  else process.env.PI_CODING_AGENT_SESSION_DIR = previousRoot;
}
fs.rmSync(dir, { recursive: true });
console.log("ok");
