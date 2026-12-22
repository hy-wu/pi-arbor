import fs from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { build } from "esbuild";

const root = fs.mkdtempSync("/tmp/pi-arbor-check-");
process.env.PI_ARBOR_CHECK = root;
fs.mkdirSync(root + "/sessions");
await build({
  entryPoints: ["rpc.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: root + "/rpc.mjs",
});
const { run } = await import(root + "/rpc.mjs");
const timestamp = new Date().toISOString();
for (const variant of [
  "firstOnly",
  "assistantBranch",
  "firstFork",
  "cloneOnly",
  "selectedOnly",
  "branch",
  "fork",
  "clone",
  "arborClone",
  "arbor",
  "summary",
  "custom",
]) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(variant))
    continue;
  const mode =
    {
      custom: "summary",
      firstOnly: "arborClone",
      assistantBranch: "branch",
      firstFork: "fork",
      cloneOnly: "clone",
      selectedOnly: "arborClone",
    }[variant] ?? variant;
  const copyOnly = variant.endsWith("Only");
  const session = randomUUID(),
    file = root + "/sessions/" + session + ".jsonl";
  const rows = [
    { type: "session", version: 3, id: session, cwd: root, timestamp },
  ];
  function add(id, role, text) {
    const message = {
      role,
      content: [{ type: "text", text }],
      timestamp: Date.now(),
    };
    if (role === "assistant")
      Object.assign(message, {
        provider: "openai-codex",
        model: "gpt-6.3-astra",
        api: "openai-codex-responses",
        stopReason: "stop",
        usage: {
          input: 1,
          output: 1,
          totalTokens: 2,
          cacheRead: 0,
          cacheWrite: 0,
          cost: { total: 0 },
        },
      });
    rows.push({
      id,
      parentId: rows.length === 1 ? null : rows.at(-1).id,
      type: "message",
      timestamp,
      message,
    });
  }
  add("11111111", "user", "Remember the project name Maple.");
  add("22222222", "assistant", "Maple confirmed.");
  add("33333333", "user", "Set the color to violet.");
  add("44444444", "assistant", "Violet confirmed.");
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const custom = variant === "custom";
  const navigation = ["branch", "fork", "clone", "arborClone"].includes(mode);
  const result = {};
  const prompt = "Reply only MAPLE_OK. Do not use tools.";
  await new Promise((resolve, reject) =>
    run(
      {
        host: "local",
        file,
        session,
        mode,
        entry:
          variant === "assistantBranch"
            ? "22222222"
            : variant.startsWith("first")
              ? "11111111"
              : navigation
                ? "33333333"
                : mode === "summary"
                  ? "22222222"
                  : "44444444",
        instructions: custom
          ? "保留颜色。\nInclude literal marker ARBOR_725 in the summary."
          : undefined,
        text: navigation && !copyOnly ? prompt : "",
      },
      (v) => {
        Object.assign(result, v);
        if (v.done) v.error ? reject(Error(v.error)) : resolve();
      },
    ),
  );
  const saved = fs
    .readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
  if (navigation) {
    assert.equal(result.session === session, mode === "branch");
    const target = fs
      .readdirSync(root + "/sessions", { recursive: true })
      .filter((name) => name.endsWith(".jsonl"))
      .map((name) =>
        fs
          .readFileSync(root + "/sessions/" + name, "utf8")
          .trim()
          .split("\n")
          .map(JSON.parse),
      )
      .find((entries) => entries[0].id === result.session);
    assert(target, "missing result session");
    if (mode !== "branch") {
      assert.equal(target[0].parentSession, file);
      assert(!saved.some((r) => r.message?.content?.[0]?.text === prompt));
    }
    if (copyOnly) {
      assert(target.some((r) => r.id === result.entry));
      assert.equal(
        target.filter((r) => r.type === "message").at(-1).id,
        variant === "firstOnly"
          ? "11111111"
          : mode === "clone"
            ? "44444444"
            : "33333333",
      );
      console.log(variant, "verified", result.entry);
      continue;
    }
    const question = target.find(
      (r) => r.message?.content?.[0]?.text === prompt,
    );
    assert(question);
    let parent = question.parentId;
    while (parent && !rows.some((r) => r.id === parent)) {
      const meta = target.find((r) => r.id === parent);
      assert(
        meta.message?.role === "system" ||
          ["thinking_level_change", "model_change"].includes(meta.type),
      );
      parent = meta.parentId;
    }
    assert.equal(
      parent,
      variant === "firstFork"
        ? null
        : mode === "clone"
          ? "44444444"
          : mode === "arborClone"
            ? "33333333"
            : "22222222",
    );
    if (mode === "fork") assert(!target.some((r) => r.id === "33333333"));
    const reply = target.find((r) => r.id === result.entry);
    assert.equal(reply.message.role, "assistant");
    assert(
      reply.message.content.some(
        (c) => c.type === "text" && c.text.includes("MAPLE_OK"),
      ),
    );
    console.log(variant, "verified", parent, result.entry);
    continue;
  }
  const leaf = saved.at(-1);
  assert.equal(leaf.type, "branch_summary");
  assert.equal(leaf.fromId, saved.at(-2).id);
  if (leaf.fromId !== "44444444")
    assert.equal(saved.at(-2).parentId, "44444444");
  assert.equal(leaf.parentId, mode === "summary" ? "22222222" : null);
  if (custom) assert.match(leaf.summary, /ARBOR_725/);
  if (mode === "arbor") assert.match(leaf.summary, /Maple/i);
  assert.match(leaf.summary, /violet|紫/i);
  console.log(variant, "verified", leaf.id, leaf.summary.length);
}
