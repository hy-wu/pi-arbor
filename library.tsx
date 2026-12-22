import {tr} from "./locale";
import React, { useState } from "react";
import type { Session, Entry } from "./core";
import {
  ReactFlow,
  Background,
  Controls,
  Position,
  MarkerType,
} from "@xyflow/react";
export function saved<T>(key: string, init: T): [T, (v: T) => void] {
  const [value, set] = useState<T>(() => {
    try {
      return (window as any).arborSettings[key] ?? init;
    } catch {
      return init;
    }
  });
  return [
    value,
    (v) => {
      (window as any).saveArbor(key, v);
      set(v);
    },
  ];
}
export function Stats({ e }: { e: Entry }) {
  const m = e.stats;
  if (!m) return null;
  const u = m.usage,
    t = m.ttftMs,
    d = m.durationMs;
  const ctx =
    u?.input != null
      ? u.input + (u.cacheRead || 0) + (u.cacheWrite || 0)
      : null;
  return (
    <div className="stats">
      <b>{[m.provider, m.model].filter(Boolean).join(" / ")}</b>
      {u && (
        <>
          <div>
            {tr("输入")} {u.input} {tr("· 输出")} {u.output} {tr("· 合计")} {u.totalTokens ?? "—"}
          </div>
          <div>
            {tr("缓存读")} {u.cacheRead ?? 0} {tr("· 写")} {u.cacheWrite ?? 0}{" "}
            {u.reasoning ? tr(" · 推理 ") + u.reasoning : ""}
          </div>
          {ctx !== null && (
            <div>
              {tr("输入上下文")} {ctx.toLocaleString()}{" "}
              {m.window
                ? " / " +
                  m.window.toLocaleString() +
                  " ≈ " +
                  ((100 * ctx) / m.window).toFixed(1) +
                  "%"
                : ""}
            </div>
          )}
          {Number.isFinite(u.cost?.total) && (
            <span>
              {u.cost.totalFromProvider ? tr("费用") : tr("估算")} $
              {u.cost.total.toFixed(6)}{" "}
            </span>
          )}
        </>
      )}
      <div>
        {t != null && "TTFT " + t + " ms "}
        {d != null && " · " + (d / 1000).toFixed(2) + " s "}
        {d && t != null && d > t && u?.output > 1
          ? " · ≈ " + (((u.output - 1) * 1000) / (d - t)).toFixed(1) + " tok/s"
          : ""}
      </div>
    </div>
  );
}
export type Boards = Record<string, string[]>;
const names = ["目录", "机器", "板块"];
const date = (s: Session) => s.entries.at(-1)?.time || s.time || "";
const sessionInfo = (s: Session) =>
  [s.machine, s.id.slice(-6), s.entries.length + tr(" 条")].filter(Boolean).join(" · ");

export function Library({
  sessions,
  boards,
  active,
  go,
}: {
  sessions: Session[];
  boards: Boards;
  active: string;
  go: (s: string) => void;
}) {
  const [order, setOrder] = saved("order", names),
    [sort, setSort] = saved<Record<string, string>>("sort", {}),
    [flat, setFlat] = saved("flat", false);
  const [shut, close] = useState(new Set<string>());
  function rule(k: string) {
    return (
      <select
        aria-label={tr(k) + tr("排序")}
        value={sort[k] || "最近"}
        onChange={(e) => setSort({ ...sort, [k]: e.target.value })}
      >
        {["最近", "最早", "名称↑", "名称↓", "数量↓"].map((x) => (
          <option key={x} value={x}>{tr(x)}</option>
        ))}
      </select>
    );
  }
  function compare(
    k: string,
    a: string,
    b: string,
    A: Session[],
    B: Session[],
  ) {
    const r = sort[k] || "最近";
    if (r.startsWith("名称"))
      return a.localeCompare(b, "zh") * (r.endsWith("↓") ? -1 : 1);
    if (r === "数量↓")
      return k === "会话"
        ? B[0].entries.length - A[0].entries.length
        : B.length - A.length;
    const last = (v: Session[]) => v.map(date).sort().at(-1)!;
    return last(B).localeCompare(last(A)) * (r === "最近" ? 1 : -1);
  }
  function tree(
    rows: Session[],
    i: number,
    id: string,
    level = 0,
  ): React.ReactNode {
    const k = order[i];
    if (!k || flat)
      return [...rows]
        .sort((a, b) => compare("会话", a.title, b.title, [a], [b]))
        .map((s) => (
          <button
            key={s.file}
            className={active === s.file ? "active" : ""}
            onClick={() => go(s.file)}
            title={[s.title, s.cwd, sessionInfo(s)].join("\n")}
          >
            <div>
              {s.source ? "↳ " : ""}
              {s.title}
            </div>
            <small>{sessionInfo(s)}</small>
          </button>
        ));
    const buckets = new Map<string, Session[]>();
    for (const s of rows) {
      const path = s.cwd.replaceAll("\\", "/").split("/").filter(Boolean);
      const parts =
        k === "目录"
          ? [level >= 15 ? path.slice(level).join("/") : path[level]]
          : k === "机器"
            ? [s.machine]
            : boards[s.file];
      for (const v of parts?.length ? parts : [tr("未分组")]) {
        const name = v || tr("· 当前目录");
        if (!buckets.has(name)) buckets.set(name, []);
        buckets.get(name)!.push(s);
      }
    }
    return [...buckets]
      .sort(([a, A], [b, B]) => compare(k, a, b, A, B))
      .map(([name, items]) => {
        const key = id + JSON.stringify([k, name, level]);
        const more =
          k === "目录" &&
          level < 15 &&
          items.some(
            (s) =>
              s.cwd.replaceAll("\\", "/").split("/").filter(Boolean).length >
              level + 1,
          );
        return (
          <div key={key}>
            <button
              className="group"
              title={name + " · " + items.length + tr(" 个会话")}
              aria-expanded={!shut.has(key)}
              onClick={() => {
                const c = new Set(shut);
                if (!c.delete(key)) c.add(key);
                close(c);
              }}
            >
              {shut.has(key) ? "▸" : "▾"} {name} <small>{items.length}</small>
            </button>
            {!shut.has(key) && (
              <div className="indent">
                {tree(items, more ? i : i + 1, key, more ? level + 1 : 0)}
              </div>
            )}
          </div>
        );
      });
  }
  return (
    <>
      <details>
        <summary>{tr("分组与排序 ·")} {flat ? tr("平铺") : order.map(k=>tr(k)).join(" › ")}</summary>
        {order.map((k, i) => (
          <div key={k}>
            {tr(k)} {rule(k)}
            <button
              disabled={!i}
              onClick={() => {
                const a = [...order];
                a.splice(i, 1);
                a.splice(i - 1, 0, k);
                setOrder(a);
              }}
            >
              ↑
            </button>
          </div>
        ))}
        {tr("会话")} {rule("会话")}
        <button onClick={() => setFlat(!flat)}>
          {flat ? tr("目录树") : tr("平铺")}
        </button>
      </details>
      {tree(sessions, 0, "")}
    </>
  );
}
export function Canvas({
  sessions,
  boards,
  go,
}: {
  sessions: Session[];
  boards: Boards;
  go: (k: string) => void;
}) {
  const [positions, move] = saved<Record<string, { x: number; y: number }>>(
    "positions",
    {},
  );
  const [links, save] = saved<[string, string][]>("links", []);
  const [board, choose] = useState("");
  const nodes: any[] = [],
    edges: any[] = [],
    by = new Map<string, Session[]>();
  const shown = sessions.filter(
    (s) => !board || boards[s.file]?.includes(board),
  );
  for (const s of shown) {
    if (!by.has(s.cwd)) by.set(s.cwd, []);
    by.get(s.cwd)!.push(s);
  }
  let x = 0;
  for (const [cwd, list] of by) {
    const root = "project:" + cwd;
    nodes.push({
      id: root,
      position: positions[root] ?? { x, y: 0 },
      data: { label: cwd },
      style: { background: "var(--tint)", color: "var(--accent)", width: 240 },
    });
    list.forEach((s, i) => {
      nodes.push({
        id: s.file,
        position: positions[s.file] ?? { x, y: 125 + i * 146 },
        data: {
          label: (
            <>
              {s.machine} · {s.id.slice(-6)}
              <br />
              {s.title.slice(0, 32)}
              <br />
              {boards[s.file]?.join(" · ")}
            </>
          ),
        },
        style: { width: 240, background: "var(--panel)", color: "var(--ink)" },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
      });
      const parent = shown.find((p) => p.file === s.parent);
      edges.push({
        id: s.file,
        source: parent?.file || root,
        target: s.file,
        type: "smoothstep",
        style: parent
          ? { stroke: "#c39aff", strokeWidth: 2 }
          : { strokeDasharray: "6 4", stroke: "#65c3bb" },
      });
    });
    x += 410;
  }
  links.forEach(([a, b], i) => {
    if (shown.some((s) => s.file === a) && shown.some((s) => s.file === b))
      edges.push({
        id: "link" + i,
        source: a,
        target: b,
        animated: true,
        style: { stroke: "#ffb565", strokeWidth: 3 },
        markerEnd: { type: MarkerType.ArrowClosed },
      });
  });
  return (
    <section>
      <nav>
        <select aria-label={tr("板块")} value={board} onChange={(e) => choose(e.target.value)}>
          <option value="">{tr("全部板块")}</option>
          {[...new Set(Object.values(boards).flat())].map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <button onClick={() => move({})}>{tr("重排")}</button>{tr("双击会话进入 ·\n        拖动端点关联 · 双击金线移除")}
      </nav>
      <div style={{ flex: 1 }}>
        <ReactFlow
          key={board + sessions.length}
          fitView
          minZoom={0.03}
          nodes={nodes}
          edges={edges}
          onNodeDragStop={(_, n) => move({ ...positions, [n.id]: n.position })}
          onNodeDoubleClick={(_, n) => go(n.id)}
          onConnect={({ source: a, target: b }) => {
            if (
              a !== b &&
              [a, b].every((k) => shown.some((s) => s.file === k)) &&
              !links.some(([x, y]) => x === a && y === b)
            )
              save([...links, [a, b]]);
          }}
          onEdgeDoubleClick={(_, e) => {
            if (e.id.startsWith("link"))
              save(links.filter((_, i) => "link" + i !== e.id));
          }}
        >
          <Background />
          <Controls />
        </ReactFlow>
      </div>
    </section>
  );
}
