import {Appearance,Location} from "./appearance";
import {tr} from "./locale";
import { Composer } from "./composer";
import React, { useState, useMemo, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ReactFlow,
  Controls,
  Background,
  Handle,
  Position,
} from "@xyflow/react";
import Markdown from "react-markdown";
import math from "remark-math";
import gfm from "remark-gfm";
import katex from "rehype-katex";
import hl from "highlight.js";
import "@xyflow/react/dist/style.css";
import "highlight.js/styles/github-dark.css";
import "katex/dist/katex.min.css";
import "./ui.css";
import { Library, Stats, Canvas, saved, type Boards } from "./library";
import { isFinalAnswer, compact, forest, layout, type Item } from "./graph";
import type { read } from "./core";
type Data = ReturnType<typeof read>;
const host = window as any;
const api = host.acquireVsCodeApi?.();
const names: Record<string, string> = {
  assistant: "回答",
  user: "提问",
  branch_summary: "分支摘要",
  compaction: "上下文压缩",
  toolResult: "工具结果",
  model_change: "模型",
  thinking_level_change: "推理级别",
};
const label = (n: Item) =>
  n.e?.role === "assistant"
    ? isFinalAnswer(n.e) ? tr("最终回答") : n.e.tool || n.e.stopReason === "toolUse" ? tr("工具调用") : tr("中间或未完成回答")
    : n.e ? tr(names[n.e.role] || n.e.role) : n.s.source ? tr("Fork / 派生") : tr("会话");
const title = (n: Item) =>
  n.e ? n.e.text.replace(/~~~json|[#*`]/g, "").trim() : n.s.title;
const roleIcons: Record<string, string> = {
  user: "M5 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M2 15a6 5 0 0 1 12 0",
  assistant: "M2 2h12v9H8l-4 3v-3H2z M5 5h6M5 8h4",
  session: "M2 3h5l2 2h5v8H2z",
  branch_summary: "M4 2v12M4 10q8 0 8-7M9 5l3-3 3 3",
  compaction: "M4 2l4 4 4-4M4 14l4-4 4 4",
  toolResult: "M2 3l5 5-5 5M8 13h6",
  model_change: "M8 1l6 3v8l-6 3-6-3V4zM2 4l6 3 6-3M8 7v8",
  thinking_level_change: "M6 12v-2a5 5 0 1 1 4 0v2zM6 15h4",
};
function Card({ data: d }: any) {
  const { n, count, toggle, chunk, expand, open, dense } = d;
  const role = n.e?.role || "session";
  const info = n.children.length > 1
    ? n.children.length + tr(" 路")
    : n.e?.id.slice(0, 6) || n.s.id.slice(-6);
  return (
    <div
      className={"card " + role}
      title={dense ? label(n) + " · " + info + "\n" + title(n).slice(0, 240) : undefined}
    >
      <Handle type="target" position={Position.Top} />
      {dense ? (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"
          role="img" aria-label={label(n)}>
          <path d={roleIcons[role] || "M3 2h10v12H3zM6 6h4M6 9h4"} />
        </svg>
      ) : (
        <><b>{label(n)}</b>{" "}<small>{info}</small></>
      )}
      {!!n.children.length && (
        <button
          className="fold nodrag"
          title={count ? tr("展开子节点") : tr("折叠子节点")}
          onClick={(e) => {
            e.stopPropagation();
            toggle(n.key);
          }}
        >
          {count ? "＋ " + count : "−"}
        </button>
      )}
      <div>{title(n) || "…"}</div>
      {chunk?.length > 0 && (
        <button
          className="chunk nodrag"
          onClick={(e) => {
            e.stopPropagation();
            expand(n.key);
          }}
        >
          {open ? tr("收起") : tr("展开")} {chunk.length} {tr("条 · 工具")}{" "}
          {chunk.filter((k: any) => k.e.tool).length}
        </button>
      )}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
const types = { item: Card };
function Rich({ value }: { value: string }) {
  const md = value
    .split(/(^\s*(?:```|~~~)[\s\S]*?^\s*(?:```|~~~)\s*$|`[^`\n]*`)/gm)
    .map((s, i) =>
      i % 2
        ? s
        : s
            .replace(/\\\[([\s\S]*?)\\\]/g, (_, v) => "\n$$\n" + v + "\n$$\n")
            .replace(/\\\((.+?)\\\)/g, (_, v) => "$" + v + "$"),
    )
    .join("");
  return (
    <Markdown
      remarkPlugins={[math, gfm]}
      rehypePlugins={[[katex, { trust: false, maxExpand: 500 }]]}
      components={{
        img: () => <em>{tr("[图片]")}</em>,
        a: ({ children }) => (
          <span style={{ color: "var(--accent)" }}>{children}</span>
        ),
        code: ({ children, className }) => {
          const lang = className?.replace("language-", "");
          return lang &&
            hl.getLanguage(lang) &&
            String(children).length < 80000 ? (
            <code
              className="hljs"
              dangerouslySetInnerHTML={{
                __html: hl.highlight(String(children), { language: lang })
                  .value,
              }}
            />
          ) : (
            <code>{children}</code>
          );
        },
      }}
    >
      {md}
    </Markdown>
  );
}
function App() {
  const [data, set] = useState<Data>(),
    [key, select] = useState(""),
    [closed, fold] = useState(new Set<string>()),
    [q, search] = useState(""),
    [nav, show] = useState(true);
  const flow = useRef<any>(null);
  const [source, change] = useState(
      document.getElementById("root")?.dataset.source ||
        location.hash.slice(1) ||
        "local",
    ),
    [error, fail] = useState(""),
    [busy, loading] = useState(true);
  const [language,changeLanguage] = saved("language","zh");
  const [density, setDensity] = saved("density", "standard");
  const settings = useRef<HTMLDialogElement>(null);
  const [sendMode, setSendMode] = saved("sendMode", "enter");
  const dense = density === "compact";
  const [boards, save] = saved<Boards>("boards", {});
  const [canvas, view] = useState(false),
    [opened, expand] = useState(new Set<string>()),
    [full, all] = useState(false);
  const batch = useRef<any>({});
  const seq = useRef(0);
  function receive(r: any) {
    if (r?.id !== seq.current || !batch.current.left) return;
    const b = batch.current,
      h = b.sources[r.slot ?? 0];
    if (r.arbor) b.packs.set(h, r.arbor);
    if (r.error) b.errors.push(h + " " + r.error);
    --b.left;
    loading(b.left > 0);
    fail(b.errors.join(" · "));
    const packs: [string, Data][] = [...b.packs];
    set({
      root: b.sources.join(", "),
      warnings: packs.flatMap(([h, d]) => d.warnings.map((w) => h + " " + w)),
      sessions: packs.flatMap(([h, d]) =>
        d.sessions.map((s) => ({
          ...s,
          file: h + ":" + s.file,
          parent: s.parent ? h + ":" + s.parent : undefined,
          machine: h,
        })),
      ),
    });
  }
  function refresh(next = source) {
    const id = ++seq.current;
    if (next !== source) {
      change(next);
      select("");
      fold(new Set());
      search("");
      set(undefined);
    }
    loading(true);
    fail("");
    const sources =
      next === "pair"
        ? ["local", "server-a"]
        : next === "all"
          ? ["local", "server-a", "server-wsl"]
          : [next];
    batch.current = {
      sources,
      left: sources.length,
      errors: [],
      packs: new Map(),
    };
    sources.forEach((source, slot) => {
      if (api) api.postMessage({ type: "sessions", source, id, slot });
      else
        host.arbor.read(source, id).then((r: any) => receive({ ...r, slot }));
    });
  }
  useEffect(() => {
    const listener = (e: MessageEvent) => receive(e.data);
    window.addEventListener("message", listener);
    refresh();
    return () => window.removeEventListener("message", listener);
  }, []);
  const map = useMemo(() => forest(data?.sessions || []), [data]);
  const focus =
    map.get(key) ||
    [...map.values()].find((n) => n.children.length > 1 && !n.s.parent) ||
    [...map.values()].find((n) => n.e?.role === "user") ||
    map.values().next().value;
  let top = focus;
  while (top?.up) top = map.get(top.up);
  const { visible, groups, owner } = useMemo(
    () => compact(map, opened),
    [map, opened],
  );
  const rows = useMemo(
    () => (top ? layout(full ? map : visible, top.key, closed, dense) : []),
    [map, visible, full, top, closed, dense],
  );
  function go(k: string) {
    if (!map.has(k)) return;
    view(false);
    const o = owner.get(k);
    if (o) expand(new Set([...opened, o]));
    const c = new Set(closed);
    let p = map.get(k)?.up;
    while (p) {
      c.delete(p);
      p = map.get(p)?.up;
    }
    fold(c);
    select(k);
  }
  function toggle(k: string) {
    const c = new Set(closed);
    if (c.has(k)) c.delete(k);
    else c.add(k);
    fold(c);
    select(k);
  }
  function center() {
    const r = rows.find((r) => r.n.key === focus?.key);
    if (r)
      flow.current?.setCenter(r.x + (dense ? 100 : 111), r.y + (dense ? 12 : 36), {
        zoom: 0.92,
        duration: 200,
      });
  }
  useEffect(() => {
    const t = setTimeout(center, 100);
    return () => clearTimeout(t);
  }, [focus, rows, nav]);
  const ids = new Set(rows.map((r) => r.n.key));
  const edges = rows.flatMap(({ n }) =>
    [n.up, n.summary].flatMap((source, i) =>
      source && ids.has(source)
        ? [
            {
              id: n.key + ":" + i,
              source,
              target: n.key,
              type: i ? "bezier" : "smoothstep",
              style: {
                stroke: i ? "#ffbb65" : n.e ? "#587277" : "#b49bff",
                strokeWidth: 2,
                strokeDasharray: i || !n.e ? "6 4" : undefined,
              },
            },
          ]
        : [],
    ),
  );
  const points = [...map.values()].filter(
    (n) =>
      n.children.length > 1 ||
      n.summary ||
      n.e?.role === "compaction" ||
      (!n.e && n.s.source),
  );
  function depth(n: Item) {
    let d = 0,
      p = n;
    while (p.up) {
      if (!p.e) d++;
      p = map.get(p.up)!;
    }
    return d;
  }
  const matches = [...map.values()].filter((n) =>
    q ? title(n).toLowerCase().includes(q.toLowerCase()) : !n.e,
  );
  const e = focus?.e;
  return (
    <div className={dense ? "workbench dense" : "workbench"}>
      <header>
        <button onClick={() => show(!nav)}>☰</button>
        <strong>⑂　Pi Arbor</strong>
        <button onClick={() => view(!canvas)}>
          {canvas ? tr("返回会话树") : tr("超会话画布")}
        </button>
        <select
          aria-label={tr("会话主机")}
          value={source}
          onChange={(e) => refresh(e.target.value)}
        >
          <option value="pair">{tr("本机 + server-a")}</option>
          <option value="all">{tr("全部机器")}</option>
          <option value="local">{tr("本机")}</option>
          <option>server-a</option>
          <option>server-wsl</option>
        </select>
        <select
          aria-label={tr("界面密度")}
          title={tr("界面密度")}
          value={dense ? "compact" : "standard"}
          onChange={(e) => setDensity(e.target.value)}
        >
          <option value="standard">{tr("标准")}</option>
          <option value="compact">{tr("紧凑")}</option>
        </select>
        <small>
          {data?.sessions.length} {tr("会话　 /")}　
          {map.size - (data?.sessions.length || 0)} {tr("条记录")}
        </small>
        <span style={{ flex: 1 }} />
        {!!data?.warnings.length && (
          <details>
            <summary>{data.warnings.length} {tr("条提示")}</summary>
            <pre>{data.warnings.join("\n")}</pre>
          </details>
        )}
        <button onClick={() => refresh()}>{busy ? tr("读取中…") : tr("↻ 刷新")}</button>
        <button onClick={() => settings.current?.showModal()}>{tr("⚙ 设置")}</button>
      </header>
      <dialog className="settings" ref={settings} aria-labelledby="settings-title">
        <h2 id="settings-title">{tr("设置")}</h2>
        <Appearance language={language} changeLanguage={changeLanguage} />
        <fieldset>
          <legend>{tr("发送方式")}</legend>
          {[
            ["enter", tr("Enter 发送（Pi 默认）"), tr("Shift+Enter 或 Ctrl+J 换行")],
            ["ctrl", tr("Ctrl / ⌘ + Enter 发送"), tr("Enter、Shift+Enter 或 Ctrl+J 换行")],
          ].map(([value, title, detail]) => (
            <label key={value}>
              <input type="radio" name="sendMode" value={value}
                checked={sendMode === value} onChange={() => setSendMode(value)} />
              <span>{title}<small>{detail}</small></span>
            </label>
          ))}
        </fieldset>
        <p>{tr("生成时按 Alt+Enter 排队追加消息，空闲时直接发送。")}</p>
        <Location api={api} refresh={()=>refresh()} />
        <form method="dialog"><button>{tr("完成")}</button></form>
      </dialog>
      <main>
        {error && (
          <p role="alert">
            {source} · {error}
          </p>
        )}
        {nav && (
          <aside>
            <input
              placeholder={tr("搜索消息与会话…")}
              value={q}
              onChange={(ev) => search(ev.target.value)}
            />
            {!q ? (
              <Library
                sessions={data?.sessions || []}
                boards={boards}
                active={focus?.s.file || ""}
                go={go}
              />
            ) : (
              matches.map((n) => {
                const location = [n.s.cwd.split("/").pop(), n.s.time?.slice(5, 10)]
                  .filter(Boolean).join(" · ");
                const info = n.e ? label(n) : [
                  n.s.entries.length + tr(" 条"), n.s.id.slice(-6),
                  depth(n) ? tr("派生 ") + depth(n) : tr("根会话"),
                ].join(" · ");
                return (
                  <button
                    key={n.key}
                    className={focus?.s === n.s ? "active" : ""}
                    title={dense ? [title(n).slice(0, 240), location, info].join("\n") : undefined}
                    onClick={() => go(n.key)}
                  >
                    <small>{location}</small>
                    <div>{n.s.source ? "↳ " : ""}{title(n)}</div>
                    <small>{info}</small>
                  </button>
                );
              })
            )}
          </aside>
        )}
        {canvas ? (
          <Canvas sessions={data?.sessions || []} boards={boards} go={go} />
        ) : focus ? (
          <>
            <section>
              <nav>
                <select
                  aria-label={tr("跳到分叉点")}
                  value=""
                  onChange={(ev) => go(ev.target.value)}
                >
                  <option value="">{tr("分叉与摘要 (")}{points.length})</option>
                  {points.map((n) => (
                    <option key={n.key} value={n.key}>
                      {n.s.id.slice(-6)} · {label(n)}{" "}
                      {n.children.length > 1 ? n.children.length + tr(" 路") : ""} ·{" "}
                      {title(n).slice(0, 28)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => {
                    fold(new Set());
                    expand(new Set());
                    all(false);
                    if (focus && owner.has(focus.key))
                      select(owner.get(focus.key)!);
                  }}
                >
                  {tr("精简")}
                </button>
                <button
                  onClick={() => {
                    fold(new Set());
                    all(true);
                  }}
                >
                  {tr("全部展开")}
                </button>
                <button
                  onClick={() => {
                    fold(new Set([...map.keys()]));
                    select(top!.key);
                  }}
                >
                  {tr("全部收起")}
                </button>
                <button onClick={center}>{tr("◎ 定位")}</button>
                <button onClick={() => flow.current?.fitView({ padding: 0.1 })}>
                  {tr("全图")}
                </button>
              </nav>
              <div style={{ flex: 1 }}>
                <ReactFlow
                  onInit={(f) => {
                    flow.current = f;
                    center();
                  }}
                  minZoom={0.02}
                  maxZoom={2}
                  onlyRenderVisibleElements={rows.length > 200}
                  nodesDraggable={false}
                  nodesConnectable={false}
                  nodeTypes={types}
                  nodes={rows.map(({ n, x, y, count }) => ({
                    id: n.key,
                    type: "item",
                    position: { x, y },
                    selected: n.key === focus.key,
                    data: {
                      n,
                      dense,
                      count,
                      toggle,
                      chunk: full
                        ? null
                        : groups.get(n.key)?.map((k) => map.get(k)),
                      open: opened.has(n.key),
                      expand: (k: string) => {
                        const a = new Set(opened);
                        if (!a.delete(k)) a.add(k);
                        expand(a);
                        select(k);
                        const c = new Set(closed);
                        c.delete(k);
                        fold(c);
                      },
                    },
                  }))}
                  edges={edges}
                  onNodeClick={(_, n) => go(n.id)}
                >
                  <Background color="var(--line)" />
                  <Controls showInteractive={false} />
                </ReactFlow>
              </div>
              <footer>
                {tr("━ 上下文")}　 <i>{tr("┄ 派生")}</i>　 <em>{tr("┄ 摘要来源")}</em>　 {rows.length}{" "}
                {tr("可见")}
              </footer>
            </section>
            <article key={focus.key}>
              <input
                placeholder={tr("超会话板块，逗号分隔 · 回车保存")}
                defaultValue={boards[focus.s.file]?.join(", ")}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") ev.currentTarget.blur();
                }}
                onBlur={(ev) =>
                  save({
                    ...boards,
                    [focus.s.file]: [
                      ...new Set(
                        ev.target.value
                          .split(/[,，]/)
                          .map((x) => x.trim())
                          .filter(Boolean),
                      ),
                    ],
                  })
                }
              />
              <small>
                {focus.s.id.slice(-6)} · {focus.s.cwd}
              </small>
              <h2>
                {label(focus)}　
                <small>
                  {(e?.time || focus.s.time)?.slice(0, 19).replace("T", " ")}
                </small>
              </h2>
              {focus.up && (
                <button onClick={() => go(focus.up!)}>
                  {e
                    ? tr("↑ 上一节点")
                    : focus.s.anchor
                      ? tr("↖ 父会话 · 推断共享位置")
                      : tr("↖ 父会话")}
                </button>
              )}
              {focus.summary && (
                <button onClick={() => go(focus.summary!)}>{tr("↖ 摘要来源")}</button>
              )}
              {e ? (
                <>
                  <Stats e={e} />
                  <Rich value={e.text} />
                </>
              ) : (
                <>
                  <h3>{focus.s.title}</h3>
                  <p>{focus.s.file}</p>
                  {focus.s.source && <p>{tr("派生自")} {focus.s.source}</p>}
                </>
              )}
              {groups.has(focus.key) && !full && !opened.has(focus.key) && (
                <details>
                  <summary>
                    {tr("连续记录 ·")} {groups.get(focus.key)!.length} {tr("条")}
                  </summary>
                  {groups.get(focus.key)!.map((k) => {
                    const item = map.get(k)!;
                    return (
                      <button className="next" key={k} onClick={() => go(k)}>
                        {label(item)} · {title(item).slice(0, 44)}
                      </button>
                    );
                  })}
                </details>
              )}
              <hr />
              {focus.children.map((k) => (
                <button className="next" key={k} onClick={() => go(k)}>
                  ↳ {label(map.get(k)!)} · {title(map.get(k)!).slice(0, 65)}
                </button>
              ))}
            </article>
          </>
        ) : (
          <p>{error ? "" : data ? tr("没有可读会话 ") + data.root : tr("正在读取…")}</p>
        )}
      </main>
      <Composer
        ctrlSend={sendMode === "ctrl"}
        focus={focus}
        map={map}
        refresh={() => refresh()}
        go={go}
        send={(m) => (api ? api.postMessage(m) : host.arbor.rpc(m))}
        subscribe={(fn) => {
          if (api) {
            const listener = (e: MessageEvent) => fn(e.data);
            window.addEventListener("message", listener);
            return () => window.removeEventListener("message", listener);
          }
          host.arbor.onJob(fn);
          return () => {};
        }}
      />
    </div>
  );
}
function start(prefs: any) {
  host.arborSettings = prefs;
  host.saveArbor = (key: string, value: any) => {
    prefs[key] = value;
    if (api) api.postMessage({ type: "save", key, value });
    else host.arbor.save(key, value);
  };
  createRoot(document.getElementById("root")!).render(<App />);
}
if (api) {
  const init = (e: MessageEvent) => {
    if (e.data?.prefs) {
      window.removeEventListener("message", init);
      start(e.data.prefs);
    }
  };
  window.addEventListener("message", init);
  api.postMessage({ type: "preferences" });
} else host.arbor.prefs().then(start);
