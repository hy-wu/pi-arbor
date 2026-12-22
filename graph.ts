import type { Session, Entry } from "./core";
export type Item = {
  key: string;
  s: Session;
  e?: Entry;
  up?: string;
  children: string[];
  summary?: string;
};
export function forest(all: Session[]) {
  const map = new Map<string, Item>();
  for (const s of all) {
    map.set(s.file, {
      key: s.file,
      s,
      children: [],
      up: s.parent && (s.anchor ? s.parent + "#" + s.anchor : s.parent),
    });
    for (const e of s.entries) {
      const key = s.file + "#" + e.id;
      map.set(key, {
        key,
        s,
        e,
        children: [],
        up: e.parentId ? s.file + "#" + e.parentId : s.file,
        summary: e.fromId ? s.file + "#" + e.fromId : undefined,
      });
    }
  }
  const done = new Set<string>();
  for (const n of map.values()) {
    const path = new Set<string>();
    let cur: Item | undefined = n;
    while (cur && !done.has(cur.key)) {
      path.add(cur.key);
      if (cur.up && path.has(cur.up)) cur.up = cur.e ? cur.s.file : undefined;
      cur = map.get(cur.up || "");
    }
    path.forEach((k) => done.add(k));
  }
  for (const n of map.values()) {
    if (n.up && !map.has(n.up)) n.up = n.e ? n.s.file : undefined;
    if (n.up) map.get(n.up)!.children.push(n.key);
  }
  return map;
}
export function layout(
  map: Map<string, Item>,
  root: string,
  closed: Set<string>,
  dense = false,
) {
  const rows: { n: Item; x: number; y: number; count: number }[] = [];
  let col = 0;
  function visit(key: string, depth: number): number {
    const n = map.get(key)!;
    let x = col;
    if (n.children.length && !closed.has(key)) {
      const xs = n.children.map((k) => visit(k, depth + 1));
      x = (xs[0] + xs[xs.length - 1]) / 2;
    } else col++;
    const todo = closed.has(key) ? [...n.children] : [];
    for (let i = 0; i < todo.length; i++)
      todo.push(...map.get(todo[i])!.children);
    rows.push({ n, x: x * (dense ? 218 : 251), y: depth * (dense ? 50 : 106), count: todo.length });
    return x;
  }
  visit(root, 0);
  return rows;
}

export function isFinalAnswer(e: Entry) {
  return e.role === "assistant" && !e.tool &&
    (!e.stopReason || e.stopReason === "stop") && !!e.text.trim();
}

export function compact(map: Map<string, Item>, opened: Set<string>) {
  const keep = new Set<string>(),
    groups = new Map<string, string[]>(),
    owner = new Map<string, string>();
  for (const n of map.values()) {
    if (
      !n.e ||
      n.children.length !== 1 ||
      n.e.role === "user" ||
      isFinalAnswer(n.e) ||
      n.e.role === "branch_summary" ||
      n.e.role === "compaction" ||
      n.summary
    )
      keep.add(n.key);
    if (n.children.length > 1) n.children.forEach((k) => keep.add(k));
    if (n.summary) keep.add(n.summary);
  }
  for (const key of keep) {
    const n = map.get(key);
    if (!n) continue;
    for (const child of n.children) {
      let k = child;
      while (!keep.has(k)) {
        const bucket = groups.get(key) ?? [];
        bucket.push(k);
        groups.set(key, bucket);
        owner.set(k, key);
        k = map.get(k)!.children[0];
      }
    }
  }
  const visible = new Map<string, Item>();
  for (const n of map.values()) {
    const o = owner.get(n.key);
    if (o && !opened.has(o)) continue;
    const up = n.up && owner.get(n.up);
    visible.set(n.key, {
      ...n,
      up: up && !opened.has(up) ? up : n.up,
      children: [],
    });
  }
  for (const n of visible.values())
    if (n.up) visible.get(n.up)?.children.push(n.key);
  return { visible, groups, owner };
}
