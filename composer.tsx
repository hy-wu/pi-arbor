import React, { useEffect, useState, useRef } from "react";
import type { Item } from "./graph";
type Job = {
  id: string;
  host: string;
  session?: string;
  entry?: string;
  done?: boolean;
  error?: string;
  status: string;
  body: string;
  title: string;
  info?: boolean;
};
const labels = {
  branch: "会话内续问",
  fork: "独立 Fork",
  summary: "总结后分支",
  parallel: "并行 Fork",
};
type Mode = keyof typeof labels;
export function Composer({
  focus,
  map,
  send,
  subscribe,
  go,
  refresh,
}: {
  focus?: Item;
  map: Map<string, Item>;
  send: (msg: any) => void;
  subscribe: (fn: (msg: any) => void) => () => void;
  go: (key: string) => void;
  refresh: () => void;
}) {
  const [mode, choose] = useState<Mode>("branch");
  const [draft, write] = useState("");
  const [model, pick] = useState("");
  const [catalog, setCatalog] = useState<
    Record<string, { models: string[]; commands: string[] }>
  >({});
  const [jobs, setJobs] = useState<Job[]>([]);
  const [shown, show] = useState(false);
  const [hint, tell] = useState("");
  const follow = useRef<{ id: string; from?: string }>({ id: "" });
  useEffect(() => {
    const job = jobs.find((j) => j.id === follow.current.id);
    if (
      !job?.done ||
      !job.entry ||
      job.error ||
      focus?.key !== follow.current.from
    )
      return;
    const target = [...map.values()].find(
      (n) =>
        n.e?.id === job.entry &&
        n.s.machine === job.host &&
        n.s.id === job.session,
    );
    if (target) {
      follow.current = { id: "" };
      go(target.key);
      choose("branch");
    }
  }, [map, jobs, focus]);
  const ref = useRef(refresh);
  ref.current = refresh;
  const s = focus?.s;
  const e = focus?.e || s?.entries.at(-1);
  const options = catalog[s?.file || ""];
  useEffect(() => {
    pick("");
    tell("");
  }, [s?.file]);
  useEffect(() => {
    let timer: any;
    const off = subscribe(({ job, event: v }) => {
      if (!job) return;
      if (v.models) setCatalog((prev) => ({ ...prev, [v.file]: v }));
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job ? { ...j, ...v, body: j.body + (v.delta || "") } : j,
        ),
      );
      if (v.changed && !timer)
        timer = setTimeout(() => {
          timer = null;
          ref.current();
        }, 500);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, []);
  function start(kind: string, text: string) {
    if (!s || !e || !s.machine) return;
    const id = crypto.randomUUID();
    const info = kind === "info";
    if (!info && mode !== "parallel") follow.current = { id, from: focus?.key };
    setJobs((prev) => [
      {
        id,
        title: info ? "可用模型与命令" : text.slice(0, 64) || "总结分支",
        host: s.machine!,
        status: "连接 Pi…",
        body: "",
        info,
      },
      ...prev.filter((j, i) => !j.done || i < 30),
    ]);
    send({
      type: "run",
      id,
      task: {
        host: s.machine,
        file: s.file.slice(s.machine.length + 1),
        session: s.id,
        entry: e.id,
        mode: kind,
        text,
        model,
      },
    });
  }
  function submit() {
    const text = draft.trim();
    tell("");
    if (text === "/tree") {
      if (focus) go(focus.key);
      write("");
      return;
    }
    if (text === "/model" || text === "/help") {
      start("info", "");
      write("");
      return;
    }
    if (text === "/fork") {
      choose("fork");
      write("");
      return;
    }
    if (text === "/summary") {
      choose("summary");
      write("");
      return;
    }
    if (
      text.startsWith("/") &&
      !["/compact"].includes(text.split(" ")[0]) &&
      !options
    ) {
      tell("请先加载可用命令");
      start("info", "");
      show(true);
      return;
    }
    if (mode === "parallel") {
      const parts = text
        .split(/^---\s*$/m)
        .map((t) => t.trim())
        .filter(Boolean);
      if (parts.length < 2 || parts.length > 6) {
        tell("请用单独一行 --- 分隔 2 至 6 个问题");
        return;
      }
      parts.forEach((q) => start("fork", q));
    } else if (text || mode === "summary") start(mode, text);
    else return;
    show(true);
    write("");
  }
  const running = jobs.filter((j) => !j.done).length;
  return (
    <div className="composer">
      {shown && (
        <div className="jobs">
          {jobs.map((j) => {
            const target = [...map.values()].find(
              (n) => !n.e && n.s.id === j.session && n.s.machine === j.host,
            )?.s;
            const entry = j.entry || target?.entries.at(-1)?.id;
            return (
              <div key={j.id} className="task">
                <small>
                  {j.host} · {j.done ? (j.error ? "失败" : "完成") : j.status}　
                  {j.title}
                </small>
                {target && entry && (
                  <button
                    onClick={() => {
                      go(target.file + "#" + entry);
                      show(false);
                    }}
                  >
                    定位结果
                  </button>
                )}
                {!j.done && (
                  <button onClick={() => send({ type: "stop", id: j.id })}>
                    停止
                  </button>
                )}
                {j.error && <div role="alert">{j.error}</div>}
                <div>{j.body}</div>
              </div>
            );
          })}
        </div>
      )}
      <div className="actions">
        <b>⑂　{e?.id || "选择节点"}</b>
        <select
          aria-label="分支方式"
          value={mode}
          onChange={(ev) => choose(ev.target.value as Mode)}
        >
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button
          disabled={!e}
          onClick={() => {
            start("info", "");
            show(true);
          }}
        >
          加载模型 / 命令
        </button>
        <select
          aria-label="模型"
          value={model}
          onChange={(ev) => pick(ev.target.value)}
        >
          <option value="">沿用 Pi 模型</option>
          {options?.models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <small>
          {hint ||
            (mode === "summary"
              ? "总结当前叶到所选节点间的分支"
              : mode === "parallel"
                ? "每个问题独立派生，用单独一行 --- 分隔"
                : e?.role === "user" && mode === "branch"
                  ? "从这条提问前重新发问"
                  : "基于所选节点 · Ctrl + Enter")}
        </small>
        <button className="tasks-toggle" aria-expanded={shown} onClick={() => show(!shown)}>
          任务 {running} / {jobs.length} {shown ? "▾" : "▴"}
        </button>
      </div>
      {draft.startsWith("/") && (
        <div className="suggest">
          {[
            ...new Set([
              "/tree",
              "/model",
              "/fork",
              "/summary",
              "/help",
              ...(options?.commands || []),
            ]),
          ]
            .filter(
              (c) => c.startsWith(draft.trim()) && c !== "/arbor-position",
            )
            .slice(0, 12)
            .map((c) => (
              <button key={c} onClick={() => write(c + " ")}>
                {c}
              </button>
            ))}
        </div>
      )}
      <div className="actions">
        <textarea
          placeholder="从选中节点提问，或输入 / …"
          value={draft}
          onChange={(ev) => write(ev.target.value)}
          onKeyDown={(ev) => {
            if (
              (ev.ctrlKey || ev.metaKey) &&
              ev.key === "Enter" &&
              !ev.nativeEvent.isComposing
            )
              submit();
          }}
        />
        <button className="send" disabled={!e} onClick={submit}>
          {mode === "parallel" ? "并行发送" : "发送"}
        </button>
      </div>
    </div>
  );
}
