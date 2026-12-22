import {tr} from "./locale";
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
  source?: string;
  queued?: string[];
  failed?: string[];
};
const labels = {
  branch: "pi:分支 · 当前会话",
  arbor: "arbor:总结后分支",
  fork: "pi:Fork",
  clone: "pi:Clone",
  arborClone: "arbor:Clone",
  summary: "pi:总结后分支",
  custom: "pi:以自定义提示词总结后分支",
  parallel: "并行克隆",
};
type Mode = keyof typeof labels;
export function Composer({
  ctrlSend,
  focus,
  map,
  send,
  subscribe,
  go,
  refresh,
}: {
  ctrlSend: boolean;
  focus?: Item;
  map: Map<string, Item>;
  send: (msg: any) => void;
  subscribe: (fn: (msg: any) => void) => () => void;
  go: (key: string) => void;
  refresh: () => void;
}) {
  const shortcut = ctrlSend ? "Ctrl / ⌘ + Enter" : "Enter";
  const [mode, choose] = useState<Mode>("branch");
  const [instructions, setInstructions] = useState("");
  const summarizing = mode === "summary" || mode === "custom" || mode === "arbor";
  const [draft, write] = useState("");
  const [requested, setEffort] = useState("");
  const [model, pick] = useState("");
  const [catalog, setCatalog] = useState<
    Record<string, { models: string[]; commands: string[]; levels: Record<string, string[]> }>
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
  const cloning = mode === "clone" || mode === "arborClone";
  const question = e?.role === "user" ? e.promptText ?? e.text : undefined;
  const restore = mode === "fork" || mode === "branch";
  const [confirmRestore, setConfirmRestore] = useState(false);
  useEffect(() => setConfirmRestore(false), [draft, mode, focus?.key, e?.id]);
  const autoText = useRef("");
  const editor = useRef<HTMLTextAreaElement>(null);
  function fill(text: string) {
    autoText.current = text;
    write(text);
  }
  useEffect(() => {
    // Never replace a manually edited draft when browsing another node.
    if (!draft || draft === autoText.current) fill(restore ? question ?? "" : "");
    tell("");
  }, [mode, focus?.key, e?.id]);
  const options = catalog[s?.file || ""];
  const levels = options?.levels?.[model] ?? [];
  const effort = levels.includes(requested) ? requested : "";
  useEffect(() => {
    pick("");
    setEffort("");
    tell("");
  }, [s?.file]);
  useEffect(() => {
    let timer: any;
    const off = subscribe(({ job, event: v }) => {
      if (!job) return;
      if (v.rejected) {
        tell(tr("追加失败 · ") + tr(v.reason));
        show(true);
      }
      if (v.models) setCatalog((prev) => ({ ...prev, [v.file]: v }));
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job ? { ...j, ...v, failed: v.rejected ? [...(j.failed || []), v.rejected] : j.failed,
            body: j.body + (v.delta || "") } : j,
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
        title: info ? tr("可用模型与命令") : text.slice(0, 64) || (cloning ? tr(labels[mode]) : tr("总结分支")),
        host: s.machine!,
        status: tr("连接 Pi…"),
        body: "",
        source: !info && text && text !== "/compact" ? s.file : undefined,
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
        mode: kind === "custom" ? "summary" : kind,
        instructions: kind === "custom" || kind === "arbor" ? instructions.trim() : undefined,
        text,
        model,
        effort,
      },
    });
  }
  function submit() {
    const text = draft.trim();
    tell("");
    if (/^\/thinking(?:\s|$)/.test(text)) {
      const level = text.slice(9).trim();
      if (level === "auto" || levels.includes(level)) {
        setEffort(level === "auto" ? "" : level);
        write("");
      } else if (!options) {
        start("info", "");
        tell(tr("正在加载模型，加载后请重新提交 /thinking"));
      } else {
        tell(tr("当前 ") + (effort || "auto") + tr(" · /thinking auto 或 ") + levels.join(" / "));
      }
      return;
    }
    if (text === "/tree") {
      if (focus) go(focus.key);
      choose("branch");
      fill(question ?? "");
      return;
    }
    if (text === "/model" || text === "/help") {
      start("info", "");
      write("");
      return;
    }
    if (text === "/fork" || text === "/clone") {
      choose(text === "/fork" ? "fork" : "clone");
      fill(text === "/fork" ? question ?? "" : "");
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
      tell(tr("请先加载可用命令"));
      start("info", "");
      show(true);
      return;
    }
    if (mode === "fork" && question === undefined) {
      tell(tr("pi:Fork 需要选择一条用户提问"));
      return;
    }
    if (mode === "parallel") {
      const parts = text
        .split(/^---\s*$/m)
        .map((t) => t.trim())
        .filter(Boolean);
      if (parts.length < 2 || parts.length > 6) {
        tell(tr("请用单独一行 --- 分隔 2 至 6 个问题"));
        return;
      }
      parts.forEach((q) => start("arborClone", q));
    } else if (mode === "custom" && !instructions.trim()) {
      tell(tr("请填写摘要提示词"));
      return;
    } else if (text || summarizing || cloning) start(mode, text);
    else return;
    show(true);
    write("");
  }
  const candidates = jobs.filter((j) => !j.done && j.source && s &&
    (j.source === s.file || (j.host === s.machine && j.session === s.id)));
  function append(job?: Job) {
    const message = draft.trim();
    if (!message) return;
    if (!job && !candidates.length) return submit();
    show(true);
    if (!job && candidates.length > 1) {
      tell(tr("请选择任务旁的「追加」"));
      return;
    }
    tell("");
    send({ type: "followUp", id: (job ?? candidates[0]).id, message });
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
                  {j.host} · {j.done ? (j.error ? tr("失败") : tr("完成")) : tr(j.status)}　
                  {j.title}
                </small>
                {target && entry && (
                  <button
                    onClick={() => {
                      go(target.file + "#" + entry);
                      show(false);
                    }}
                  >
                    {tr("定位结果")}
                  </button>
                )}
                {!j.done && (
                  <button onClick={() => send({ type: "stop", id: j.id })}>
                    {tr("停止")}
                  </button>
                )}
                {candidates.includes(j) && (
                  <button disabled={!draft.trim()} onClick={() => append(j)}>{tr("追加")}</button>
                )}
                {j.queued?.map((text, i) => <div key={i}>{tr("等待追加 ·")} {text}</div>)}
                {j.failed?.map((text, i) => (
                  <button key={i} title={text} onClick={() => write(draft ? draft + "\n" + text : text)}>
                    {tr("恢复未发送消息 ·")} {text.slice(0, 36)}
                  </button>
                ))}
                {j.error && <div role="alert">{tr(j.error)}</div>}
                <div>{j.body}</div>
              </div>
            );
          })}
        </div>
      )}
      <div className="actions">
        <b>⑂　{e?.id || tr("选择节点")}</b>
        <select
          className="branch-mode" aria-label={tr("分支方式")}
          value={mode}
          onChange={(ev) => { choose(ev.target.value as Mode); tell(""); }}
        >
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </select>
        {restore && question && draft !== question && (
          <button onClick={() => {
            if (draft && !confirmRestore) return setConfirmRestore(true);
            fill(question);
            editor.current?.focus();
          }}>{confirmRestore ? tr("确认替换草稿", "Confirm replacement") : tr("回填原提问", "Restore prompt")}</button>
        )}
        <button
          disabled={!e}
          onClick={() => {
            start("info", "");
            show(true);
          }}
        >
          {tr("加载模型 / 命令")}
        </button>
        <select
          aria-label={tr("模型")}
          value={model}
          onChange={(ev) => { pick(ev.target.value); setEffort(""); tell(""); }}
        >
          <option value="">{tr("沿用 Pi 模型")}</option>
          {options?.models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select aria-label={tr("推理级别 Effort")} value={effort} disabled={!levels.length}
          onChange={(ev) => setEffort(ev.target.value)}>
          <option value="">{options ? tr("沿用 Pi 推理级别") : tr("请先加载模型")}</option>
          {levels.map((level) => (
            <option key={level} value={level}>Effort · {level}</option>
          ))}
        </select>
        <small style={{ color: "inherit" }}>
          {hint ||
            (mode === "arbor"
              ? tr("总结本会话当前分支，从首条提问前分支，忽略所选节点")
              : summarizing
              ? tr("请选择较早节点，Pi 将回退并总结离开的分支")
              : mode === "parallel"
                ? tr("每个问题独立派生，用单独一行 --- 分隔")
                : mode === "fork"
                  ? question === undefined ? tr("pi:Fork 需要选择一条用户提问") : tr("从提问前派生新会话，可编辑后发送", "Edit and send in a new session starting before this question")
                : mode === "clone"
                  ? tr("复制当前活动分支到末端，忽略所选节点", "Copy the active path through its tip, ignoring selection")
                : mode === "arborClone"
                  ? tr("复制到所选节点（含）并新建会话", "Copy through the selected node into a new session")
                : e?.role === "user" && mode === "branch"
                  ? tr("从这条提问前重新发问")
                  : tr("基于所选节点 · ") + shortcut + tr(" 发送"))}
        </small>
        <button className="tasks-toggle" aria-expanded={shown} onClick={() => show(!shown)}>
          {tr("任务")} {running} / {jobs.length} {shown ? "▾" : "▴"}
        </button>
      </div>
      {(mode === "custom" || mode === "arbor") && (
        <div className="actions">
          <textarea aria-label={tr("摘要提示词")} rows={2}
            placeholder={tr(`摘要提示词（${mode === "custom" ? tr("必填") : tr("可选")}），例如只保留技术决策和待办事项`, `Summary instructions (${mode==="custom"?"required":"optional"}), e.g. keep decisions and action items`)}
            value={instructions}
            onChange={(ev) => { setInstructions(ev.target.value); tell(""); }}
          />
        </div>
      )}
      {draft.startsWith("/") && (
        <div className="suggest">
          {[
            ...new Set([
              "/tree",
              "/model",
              "/thinking",
              "/fork",
              "/clone",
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
          ref={editor}
          placeholder={cloning ? tr("留空仅克隆，或输入克隆后的问题", "Leave blank to clone only, or ask a follow-up") : summarizing ? tr("分支后提问（留空则只生成摘要）") : candidates.length ? tr("Alt+Enter 排队追加到运行中的任务") : tr("从选中节点提问，或输入 / …")}
          value={draft}
          onChange={(ev) => { autoText.current = ""; write(ev.target.value); }}
          onKeyDown={(ev) => {
            if (ev.nativeEvent.isComposing || ev.keyCode === 229) return;
            if (ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.metaKey && ev.key === "j") {
              ev.preventDefault();
              const input = ev.currentTarget;
              input.setRangeText("\n", input.selectionStart, input.selectionEnd, "end");
              write(input.value);
              return;
            }
            if (ev.key !== "Enter" || ev.shiftKey) return;
            if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
              ev.preventDefault();
              if (!ev.repeat && e) append();
              return;
            }
            const modified = ev.ctrlKey || ev.metaKey;
            if (ev.altKey || modified || !ctrlSend) ev.preventDefault();
            if (!ev.altKey && modified === ctrlSend && !ev.repeat && e) submit();
          }}
        />
        <button title={shortcut + tr(" 发送")} className="send" disabled={!e} onClick={submit}>
          {mode === "parallel" ? tr("并行发送") : summarizing ? tr("总结后分支") : cloning && !draft.trim() ? tr("克隆", "Clone") : tr("发送")}
        </button>
      </div>
    </div>
  );
}
