import { sessionLocation } from "./preferences";
import { supportedLevels } from "./thinking";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

export const testRoot = () =>
  /^\/tmp\/pi-arbor-check-[\w-]+$/.test(process.env.PI_ARBOR_CHECK || "")
    ? process.env.PI_ARBOR_CHECK
    : "";
const plugin = `
export default function(pi){
 pi.registerCommand("arbor-position",{
  description:"Pi Arbor navigation",
  async handler(args,ctx){
   const [mode,id,encoded]=args.split(' ')
   if(!ctx.sessionManager.getEntry(id))throw Error("Unknown entry")
   const result=mode==='fork'||mode==='clone'||mode==='arborClone'
     ? await ctx.fork(id,{position:mode==='fork'?'before':'at'})
     : await ctx.navigateTree(id,{summarize:mode==='summary',customInstructions:encoded?Buffer.from(encoded,'base64').toString('utf8'):undefined})
   if(result.cancelled)throw Error("Navigation cancelled")
  }
 })
}`;
const bootstrap = String.raw`
import os,sys,pathlib,json,tempfile,subprocess,shutil,fcntl
P=pathlib.Path
conf=json.loads(sys.stdin.buffer.raw.readline())
home=P.home()
root=P(os.environ.get("PI_CODING_AGENT_SESSION_DIR",P(os.environ.get("PI_CODING_AGENT_DIR",home/'.pi/agent'))/'sessions'))
if conf.get('localRoot'):
 root=P(conf['localRoot'])
 os.environ['PI_CODING_AGENT_SESSION_DIR']=str(root)
roots=[root]
if conf['host']=='server-wsl':roots.append(home/'.pi/frostpi-wsl/sessions')
if conf['test']:
 roots=[P(conf['test'])/'sessions']
 os.environ['PI_CODING_AGENT_SESSION_DIR']=str(roots[0])
file=P(conf['file']).resolve(strict=True)
if file.suffix!='.jsonl' or not any(r.resolve() in file.parents for r in roots):sys.exit('会话不在允许的 Pi 目录中')
with file.open() as f:header=json.loads(f.readline())
if header.get('id')!=conf['session']:sys.exit('会话已变更')
if conf['mode'] not in ['fork','clone','arborClone','info']:
 lock=file.open()
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:sys.exit('此会话正在生成，请使用独立 Fork')
cwd=header['cwd']
if not os.path.isdir(cwd):sys.exit('项目路径不可用 '+cwd)
pi=shutil.which('pi')
wrapper=home/'.local/bin/frostpi-linux-pi'
if conf['host']!='local' and wrapper.is_file():pi=str(wrapper)
if not pi:
 bins=sorted(home.glob('.nvm/versions/node/*/bin/pi'))
 if not bins:sys.exit('找不到 Pi CLI')
 pi=str(bins[-1]);os.environ['PATH']=str(bins[-1].parent)+':'+os.environ['PATH']
with tempfile.TemporaryDirectory(prefix="arbor-rpc-") as tmp:
 ext=P(tmp)/'branch.mjs'
 ext.write_text(conf['plugin'])
 args=[pi,'--mode','rpc','--session',str(file),'-e',str(ext)]
 if conf['test']:args+=['--session-dir',str(roots[0]),'--no-tools','--no-extensions','--no-skills']
 sys.exit(subprocess.call(args,cwd=cwd))
`;
type Task = {
  host: string;
  file: string;
  session: string;
  entry: string;
  mode: string;
  text: string;
  model?: string;
  effort?: string;
  instructions?: string;
};
export function run(t: Task, emit: (v: any) => void) {
  const { host, mode } = t;
  if (
    testRoot() &&
    host !== "server-wsl" &&
    !t.file.startsWith(testRoot() + "/sessions/")
  )
    throw Error("隔离模式不允许访问其他会话");
  if (
    !["local", "server-a", "server-wsl"].includes(host) ||
    !["fork", "clone", "arborClone", "branch", "summary", "arbor", "info"].includes(mode) ||
    !/^[\w-]+$/.test(t.entry)
  )
    throw Error("无效节点");
  const python =
    "import base64;exec(base64.b64decode('" +
    Buffer.from(bootstrap).toString("base64") +
    "'))";
  const proc =
    host === "local"
      ? spawn("python3", ["-c", python])
      : spawn("ssh", [
          "-T",
          "-o",
          "BatchMode=yes",
          "-o",
          "ConnectTimeout=10",
          "-o",
          "ClearAllForwardings=yes",
          host,
          'python3 -c "' + python + '"',
        ]);
  const conf = {
    host,
    file: t.file,
    session: t.session,
    mode,
    plugin,
    localRoot: host === "local" ? sessionLocation().root : undefined,
    test: host !== "server-wsl" ? testRoot() : "",
  };
  proc.stdin.write(JSON.stringify(conf) + "\n");
  let ended = false,
    error = "",
    last = "",
    ready = false;
  let settled = false;
  let submitting = false;
  const waiting: string[] = [];
  async function drain() {
    if (!ready || submitting || ended) return;
    submitting = true;
    while (waiting.length && !ended) {
      const message = waiting.shift()!;
      try {
        const result = await cmd("prompt", { message, streamingBehavior: "followUp" });
        if (result?.disposition === "started") settled = false;
        emit({ accepted: message });
      } catch (err) {
        emit({ rejected: message, reason: String(err) });
      }
    }
    submitting = false;
    if (!settled || ended) return;
    ready = false;
    cmd("get_entries").then((r) => {
      emit({ entry: r.leafId, changed: true });
      finish(last);
    }).catch((e) => finish(e.message));
  }
  const pending = new Map<
    string,
    { resolve: (v: any) => void; reject: (e: Error) => void }
  >();
  const startup = setTimeout(() => finish("Pi 启动超时"), 45000);
  const timeout = setTimeout(() => finish("Pi 请求超时"), 600000);
  function finish(reason = "") {
    if (ended) return;
    ended = true;
    clearTimeout(timeout);
    clearTimeout(startup);
    for (const rejected of waiting.splice(0))
      emit({ rejected, reason: reason || "任务已结束" });
    emit({ done: true, error: reason });
    for (const p of pending.values()) p.reject(Error(reason || "结束"));
    pending.clear();
    proc.stdin.end();
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill();
    }, 2000).unref();
  }
  function cmd(type: string, params: any = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      if (ended) return reject(Error("已停止"));
      const id = randomUUID();
      pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ id, type, ...params }) + "\n");
    });
  }
  proc.on("error", (e) => finish(e.message));
  proc.stdin.on("error", () => {});
  proc.stderr.on("data", (b) => (error = (error + b).slice(-600)));
  proc.on("close", () => finish(error || "Pi 进程退出"));
  createInterface({ input: proc.stdout }).on("line", (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (ended) return;
    if (m.type === "response") {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.success) p?.resolve(m.data);
      else p?.reject(Error(m.error || "RPC 失败"));
    }
    if (m.type === "extension_error") return finish(m.error || "扩展错误");
    if (m.type === "extension_ui_request") {
      if (m.method === "notify") emit({ status: m.message });
      else if (["select", "input", "confirm", "editor"].includes(m.method)) {
        proc.stdin.write(
          JSON.stringify({
            type: "extension_ui_response",
            id: m.id,
            cancelled: true,
          }) + "\n",
        );
        emit({ status: "已取消需要终端输入的扩展对话框" });
      }
    }
    if (
      m.type === "message_update" &&
      m.assistantMessageEvent?.type === "text_delta"
    )
      emit({ delta: m.assistantMessageEvent.delta });
    if (m.type === "message_end") {
      if (m.message?.role === "assistant" && !m.message.errorMessage) last = "";
      if (m.message?.errorMessage) last = m.message.errorMessage;
      emit({ changed: true });
    }
    if (m.type === "tool_execution_start") emit({ status: m.toolName });
    if (m.type === "queue_update") emit({ queued: m.followUp });
    if (ready && m.type === "agent_settled") {
      settled = true;
      void drain();
    }
  });
  async function start() {
    const state = await cmd("get_state");
    clearTimeout(startup);
    if (state.sessionId !== t.session) throw Error("会话 ID 不匹配");
    if (mode === "info") {
      const models = await cmd("get_available_models"),
        commands = await cmd("get_commands");
      const levels = Object.fromEntries(models.models.map((m: any) =>
        [m.provider + "/" + m.id, supportedLevels(m)]));
      const current = await cmd("get_available_thinking_levels").catch(() => null);
      levels[""] = current?.levels ?? supportedLevels(state.model);
      emit({
        levels,
        file: host + ":" + t.file,
        models: models.models.map((m: any) => m.provider + "/" + m.id),
        commands: commands.commands.map((c: any) => "/" + c.name),
      });
      return finish();
    }
    const available = await cmd("get_commands");
    if (!available.commands.some((c: any) => c.name === "arbor-position"))
      throw Error("Pi 导航扩展加载失败");
    if (t.text.startsWith("/arbor-position")) throw Error("保留命令");
    if (
      t.text.startsWith("/") &&
      t.text !== "/compact" &&
      !available.commands.some(
        (c: any) => "/" + c.name === t.text.split(/\s/)[0],
      )
    )
      throw Error("Pi RPC 未提供该命令，请使用已加载的命令列表");
    const before = await cmd("get_entries");
    if (!before.entries.some((e: any) => e.id === t.entry))
      throw Error("目标节点不存在");
    const summarize = mode === "summary" || mode === "arbor";
    const clone = mode === "clone" || mode === "arborClone";
    const newSession = mode === "fork" || clone;
    let destination = mode === "clone" ? before.leafId : t.entry;
    if (mode === "arbor") {
      const entries = new Map<string, any>(before.entries.map((e: any) => [e.id, e]));
      const seen = new Set<string>();
      let first;
      for (let e = entries.get(before.leafId); e; e = entries.get(e.parentId)) {
        if (seen.has(e.id)) throw Error("会话路径存在循环");
        seen.add(e.id);
        if (e.message?.role === "user") first = e;
      }
      if (!first) throw Error("当前分支没有可总结的提问");
      destination = first.id;
    } else if (mode === "summary" && before.leafId === destination)
      throw Error("Pi 总结需要选择较早的节点。要总结当前整条分支，请选 arbor:总结后分支");
    const selected = before.entries.find((e: any) => e.id === destination);
    if (!selected) throw Error("目标节点不存在");
    const user = selected.message?.role === "user";
    if (mode === "fork" && !user) throw Error("pi:Fork 需要选择一条用户提问");
    const target = !clone && user ? selected.parentId : selected.id;
    if (newSession || summarize || before.leafId !== target) {
      const instructions = summarize && t.instructions?.trim();
      const r = await cmd("prompt", {
        message: "/arbor-position " + (summarize ? "summary" : mode) + " " + destination +
          (instructions ? " " + Buffer.from(instructions).toString("base64") : ""),
      });
      if (r?.disposition !== "handled") throw Error("当前 Pi 未处理导航指令");
    }
    const after = await cmd("get_state");
    if (newSession === (after.sessionId === state.sessionId))
      throw Error("Pi 未完成会话切换");
    const tree = await cmd("get_entries");
    const leaf = tree.entries.find((e: any) => e.id === tree.leafId);
    // Reopening the copied path may append fresh model/effort records.
    let position = tree.leafId;
    if (newSession) {
      const old = new Set(before.entries.map((e: any) => e.id));
      const fresh = new Map<string, any>(tree.entries.map((e: any) => [e.id, e]));
      while (position && !old.has(position)) {
        const record = fresh.get(position);
        if (!record || !["thinking_level_change", "model_change"].includes(record.type)) break;
        fresh.delete(position);
        position = record.parentId;
      }
    }
    if (!summarize && position !== target)
      throw Error(newSession ? "派生位置不一致" : "未定位到指定历史节点，已停止");
    if (summarize && (leaf?.type !== "branch_summary" || leaf.fromId !== before.leafId ||
        leaf.parentId !== target || before.entries.some((e: any) => e.id === leaf.id)))
      throw Error("未生成预期的分支摘要，请检查会话树");
    if (t.model) {
      const [provider, ...id] = t.model.split("/");
      await cmd("set_model", { provider, modelId: id.join("/") });
    }
    if (t.effort) {
      const { levels } = await cmd("get_available_thinking_levels");
      if (!levels.includes(t.effort))
        throw Error("当前模型不支持 " + t.effort + "，可选等级为 " + levels.join(" / "));
      await cmd("set_thinking_level", { level: t.effort });
    }

    emit({
      session: after.sessionId,
      status: newSession ? "已派生" : "已定位",
      changed: true,
    });
    if (!t.text.trim()) {
      emit({ entry: tree.leafId, changed: true });
      return finish();
    }
    if (t.text.trim() === "/compact") {
      await cmd("compact");
      emit({ changed: true });
      return finish();
    }
    ready = true;
    submitting = true;
    const result = await cmd("prompt", { message: t.text });
    submitting = false;
    if (result?.disposition === "handled") {
      emit({ changed: true });
      finish();
    } else void drain();
  }
  start().catch((e) => finish(e.message));
  return Object.assign(() => {
    cmd("abort").catch(() => {});
    finish("已停止");
  }, {
    followUp(message: string) {
      if (ended || (settled && !ready) || mode === "info" ||
          !t.text.trim() || t.text.trim() === "/compact" ||
          message.startsWith("/arbor-position")) {
        emit({ rejected: message, reason: "当前任务无法追加" });
        return;
      }
      waiting.push(message);
      void drain();
    },
  });
}

export function tasks(send: (packet: any) => void) {
  const active = new Map<string, ReturnType<typeof run>>();
  return {
    handle(msg: any) {
      const { id, task } = msg;
      if (msg.type === "followUp") {
        const job = active.get(id);
        if (job) job.followUp(msg.message);
        else send({ job: id, event: { rejected: msg.message, reason: "任务已结束" } });
        return;
      }
      if (msg.type === "stop") {
        active.get(id)?.();
        return;
      }
      if (msg.type !== "run" || active.has(id)) return;
      function notify(event: any) {
        if (event.done) active.delete(id);
        send({ job: id, event });
      }
      try {
        if (active.size >= 6) throw Error("最多同时运行六个任务");
        active.set(id, run(task, notify));
      } catch (e) {
        notify({ done: true, error: String(e) });
      }
    },
    dispose() {
      for (const cancel of active.values()) cancel();
    },
  };
}
