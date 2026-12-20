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
import { compact, forest, layout, type Item } from "./graph";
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
  n.e ? names[n.e.role] || n.e.role : n.s.source ? "Fork / 派生" : "会话";
const title = (n: Item) =>
  n.e ? n.e.text.replace(/~~~json|[#*`]/g, "").trim() : n.s.title;
function Card({ data: d }: any) {
  const { n, count, toggle, chunk, expand, open } = d;
  return (
    <div className={"card " + (n.e?.role || "session")}>
      <Handle type="target" position={Position.Top} />
      <b>{label(n)}</b>{" "}
      <small>
        {n.children.length > 1
          ? n.children.length + " 路"
          : n.e?.id.slice(0, 6) || n.s.id.slice(-6)}
      </small>
      {!!n.children.length && (
        <button
          className="fold nodrag"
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
          {open ? "收起" : "展开"} {chunk.length} 条 · 工具{" "}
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
        img: () => <em>[图片]</em>,
        a: ({ children }) => (
          <span style={{ color: "#58cbb5" }}>{children}</span>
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
    () => (top ? layout(full ? map : visible, top.key, closed) : []),
    [map, visible, full, top, closed],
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
      flow.current?.setCenter(r.x + 111, r.y + 36, {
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
    <>
      <header>
        <button onClick={() => show(!nav)}>☰</button>
        <strong>⑂　Pi Arbor</strong>
        <button onClick={() => view(!canvas)}>
          {canvas ? "返回会话树" : "超会话画布"}
        </button>
        <select
          aria-label="会话主机"
          value={source}
          onChange={(e) => refresh(e.target.value)}
        >
          <option value="pair">本机 + server-a</option>
          <option value="all">全部机器</option>
          <option value="local">本机</option>
          <option>server-a</option>
          <option>server-wsl</option>
        </select>
        <small>
          {data?.sessions.length} 会话　 /　
          {map.size - (data?.sessions.length || 0)} 条记录
        </small>
        <span style={{ flex: 1 }} />
        {!!data?.warnings.length && (
          <details>
            <summary>{data.warnings.length} 条提示</summary>
            <pre>{data.warnings.join("\n")}</pre>
          </details>
        )}
        <button onClick={() => refresh()}>{busy ? "读取中…" : "↻ 刷新"}</button>
      </header>
      <main>
        {error && (
          <p role="alert">
            {source} · {error}
          </p>
        )}
        {nav && (
          <aside>
            <input
              placeholder="搜索消息与会话…"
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
              matches.map((n) => (
                <button
                  key={n.key}
                  className={focus?.s === n.s ? "active" : ""}
                  onClick={() => go(n.key)}
                >
                  <small>
                    {n.s.cwd.split("/").pop()} · {n.s.time?.slice(5, 10)}
                  </small>
                  <div>
                    {n.s.source ? "↳ " : ""}
                    {title(n)}
                  </div>
                  <small>
                    {n.e
                      ? label(n)
                      : n.s.entries.length +
                        " 条 · " +
                        n.s.id.slice(-6) +
                        " · " +
                        (depth(n) ? "派生 " + depth(n) : "根会话")}
                  </small>
                </button>
              ))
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
                  aria-label="跳到分叉点"
                  value=""
                  onChange={(ev) => go(ev.target.value)}
                >
                  <option value="">分叉与摘要 ({points.length})</option>
                  {points.map((n) => (
                    <option key={n.key} value={n.key}>
                      {n.s.id.slice(-6)} · {label(n)}{" "}
                      {n.children.length > 1 ? n.children.length + " 路" : ""} ·{" "}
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
                  精简
                </button>
                <button
                  onClick={() => {
                    fold(new Set());
                    all(true);
                  }}
                >
                  全部展开
                </button>
                <button
                  onClick={() => {
                    fold(new Set([...map.keys()]));
                    select(top!.key);
                  }}
                >
                  全部收起
                </button>
                <button onClick={center}>◎ 定位</button>
                <button onClick={() => flow.current?.fitView({ padding: 0.1 })}>
                  全图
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
                  <Background color="#34404a" />
                  <Controls showInteractive={false} />
                </ReactFlow>
              </div>
              <footer>
                ━ 上下文　 <i>┄ 派生</i>　 <em>┄ 摘要来源</em>　 {rows.length}{" "}
                可见
              </footer>
            </section>
            <article key={focus.key}>
              <input
                placeholder="超会话板块，逗号分隔 · 回车保存"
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
                    ? "↑ 上一节点"
                    : focus.s.anchor
                      ? "↖ 父会话 · 推断共享位置"
                      : "↖ 父会话"}
                </button>
              )}
              {focus.summary && (
                <button onClick={() => go(focus.summary!)}>↖ 摘要来源</button>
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
                  {focus.s.source && <p>派生自 {focus.s.source}</p>}
                </>
              )}
              {groups.has(focus.key) && !full && !opened.has(focus.key) && (
                <details>
                  <summary>
                    连续记录 · {groups.get(focus.key)!.length} 条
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
          <p>{error ? "" : data ? "没有可读会话 " + data.root : "正在读取…"}</p>
        )}
      </main>
      <Composer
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
    </>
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
