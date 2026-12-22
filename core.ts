import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export type Entry = {
  stats?: {
    provider?: string;
    model?: string;
    usage?: any;
    ttftMs?: number;
    durationMs?: number;
    window?: number;
  };
  tool?: boolean;
  stopReason?: string;
  id: string;
  parentId?: string;
  fromId?: string;
  role: string;
  text: string;
  promptText?: string;
  time: string;
};
export type Session = {
  machine?: string;
  id: string;
  file: string;
  cwd: string;
  title: string;
  time: string;
  entries: Entry[];
  source?: string;
  parent?: string;
  anchor?: string;
};

function content(r: any) {
  const m = r.message ?? r;
  const body = m.content ?? r.summary ?? m.text;
  if (typeof body === "string") return body;
  if (Array.isArray(body))
    return body
      .map((c) => {
        if (c.type === "text") return c.text;
        if (c.type === "image") return "[图片附件]";
        if (c.type === "thinking") return c.thinking || "[thinking]";
        return (
          "#### " +
          (c.name || c.type) +
          "\n\n~~~json\n" +
          JSON.stringify(c.arguments ?? c, null, 2) +
          "\n~~~"
        );
      })
      .join("\n\n");
  return "~~~json\n" + JSON.stringify(r, null, 2) + "\n~~~";
}
export function read(
  root = process.env.PI_CODING_AGENT_SESSION_DIR ||
    path.join(
      process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi/agent"),
      "sessions",
    ),
  files?: Map<string, string>,
  windows: Record<string, number> = {},
) {
  if (!files)
    try {
      const scan = (v: any) => {
        if (!v || typeof v !== "object") return;
        if (v.provider && v.id && Number.isFinite(v.contextWindow))
          windows[v.provider + "/" + v.id] = v.contextWindow;
        else Object.values(v).forEach(scan);
      };
      scan(
        JSON.parse(
          fs.readFileSync(path.join(root, "../models-store.json"), "utf8"),
        ),
      );
    } catch {}
  const sessions: Session[] = [],
    warnings: string[] = [];
  function visit(dir: string) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, f.name);
      if (f.isDirectory()) {
        visit(file);
        continue;
      }
      if (!f.isFile() || !file.endsWith(".jsonl")) continue;
      parse(file);
    }
  }
  const copies = new Map<string, string>();
  function parse(file: string) {
    try {
      const lines = (files?.get(file) ?? fs.readFileSync(file, "utf8")).split(
        "\n",
      );
      const h = JSON.parse(lines.shift()!);
      if (h.type !== "session" || !h.id) throw Error("无会话头");
      if (files && file.startsWith("/mnt/c/")) {
        const copy = sessions.find(
          (x) =>
            x.id === h.id &&
            x.file.includes("/.pi/frostpi-wsl/") &&
            files.get(x.file)?.split("\n").slice(1).join("\n") ===
              lines.join("\n"),
        );
        if (copy) {
          copies.set(file, copy.file);
          return;
        }
      }
      const entries: Entry[] = [],
        seen = new Set<string>();
      let title = "";
      for (const [i, line] of lines.entries()) {
        if (!line.trim()) continue;
        try {
          const r = JSON.parse(line);
          if (!r.id || seen.has(r.id)) throw Error();
          const role = String(r.message?.role || r.type),
            text = content(r);
          seen.add(r.id);
          if (r.type === "session_info" && r.name) title = r.name;
          if (!title && role === "user") title = text.slice(0, 90);
          entries.push({
            id: r.id,
            parentId: r.parentId,
            fromId: r.fromId,
            role,
            text,
            // Pi fork restores only text parts, with no display separators.
            promptText: role === "user" && Array.isArray(r.message?.content)
              ? r.message.content.filter((part: any) => part.type === "text" && typeof part.text === "string")
                  .map((part: any) => part.text).join("")
              : undefined,
            time: r.timestamp,
            stopReason: r.message?.stopReason,
            tool:
              role === "toolResult" ||
              !!r.message?.content?.some?.((v: any) => v.type === "toolCall"),
            stats:
              role === "assistant"
                ? {
                    model: r.message.model,
                    provider: r.message.provider,
                    usage: r.message.usage,
                    ttftMs: r.message.ttftMs,
                    durationMs: r.message.durationMs,
                    window: windows[r.message.provider + "/" + r.message.model],
                  }
                : undefined,
          });
        } catch {
          warnings.push(path.basename(file) + " 行 " + (i + 2));
        }
      }
      sessions.push({
        file,
        id: h.id,
        cwd: h.cwd || "",
        time: h.timestamp,
        title: title || path.basename(h.cwd || "") || h.id,
        source: h.parentSession,
        entries,
      });
    } catch {
      warnings.push(file);
    }
  }
  try {
    if (files) for (const file of files.keys()) parse(file);
    else visit(root);
  } catch {
    warnings.push("目录不可读 " + root);
  }
  for (const s of sessions) {
    if (!s.source) continue;
    const source = s.source
      .replace(/\\/g, "/")
      .replace(/^([A-Za-z]):/, (_, d) => "/mnt/" + d.toLowerCase());
    const expected = path.posix.resolve(path.posix.dirname(s.file), source);
    const matches = sessions.filter(
      (x) => path.basename(x.file) === path.basename(source),
    );
    const p =
      sessions.find((x) => x.file === (copies.get(expected) || expected)) ??
      (matches.length === 1 ? matches[0] : undefined);
    if (!p) {
      warnings.push("父会话未找到 " + s.source);
      continue;
    }
    s.parent = p.file;
    const originals = new Map(p.entries.map((e) => [e.id, e]));
    for (const e of s.entries) {
      const o = originals.get(e.id);
      if (!o || o.role !== e.role || o.text !== e.text) break;
      s.anchor = e.id;
    }
  }
  return {
    sessions: sessions.sort((a, b) => b.file.localeCompare(a.file)),
    warnings,
    root,
  };
}
