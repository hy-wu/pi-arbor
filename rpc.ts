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
   const [mode,id]=args.split(' ')
   if(!ctx.sessionManager.getEntry(id))throw Error("Unknown entry")
   const result=mode==='fork'?await ctx.fork(id,{position:'at'}):await ctx.navigateTree(id,{summarize:mode==='summary'})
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
roots=[root]
if conf['host']=='server-wsl':roots.append(home/'.pi/frostpi-wsl/sessions')
if conf['test']:
 roots=[P(conf['test'])/'sessions']
 os.environ['PI_CODING_AGENT_SESSION_DIR']=str(roots[0])
file=P(conf['file']).resolve(strict=True)
if file.suffix!='.jsonl' or not any(r.resolve() in file.parents for r in roots):sys.exit('会话不在允许的 Pi 目录中')
with file.open() as f:header=json.loads(f.readline())
if header.get('id')!=conf['session']:sys.exit('会话已变更')
if conf['mode'] not in ['fork','info']:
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
};
export function run(t: Task, emit: (v: any) => void) {
  const { host, mode } = t;
  if (
    testRoot() &&
    host === "server-a" &&
    !t.file.startsWith(testRoot() + "/sessions/")
  )
    throw Error("隔离模式不允许访问其他会话");
  if (
    !["local", "server-a", "server-wsl"].includes(host) ||
    !["fork", "branch", "summary", "info"].includes(mode) ||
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
    test: host === "server-a" ? testRoot() : "",
  };
  proc.stdin.write(JSON.stringify(conf) + "\n");
  let ended = false,
    error = "",
    last = "",
    ready = false;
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
    if (ready && m.type === "agent_settled") {
      ready = false;
      cmd("get_entries")
        .then((r) => {
          emit({ entry: r.leafId, changed: true });
          finish(last);
        })
        .catch((e) => finish(e.message));
    }
  });
  async function start() {
    const state = await cmd("get_state");
    clearTimeout(startup);
    if (state.sessionId !== t.session) throw Error("会话 ID 不匹配");
    if (mode === "info") {
      const models = await cmd("get_available_models"),
        commands = await cmd("get_commands");
      emit({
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
    if (mode === "summary" && before.leafId === t.entry)
      throw Error("请选择要回到的历史节点");
    if (mode === "fork" || before.leafId !== t.entry) {
      const r = await cmd("prompt", {
        message: "/arbor-position " + mode + " " + t.entry,
      });
      if (r?.disposition !== "handled") throw Error("当前 Pi 未处理导航指令");
    }
    const after = await cmd("get_state");
    if ((mode === "fork") === (after.sessionId === state.sessionId))
      throw Error("Pi 未完成会话切换");
    const tree = await cmd("get_entries");
    const leaf = tree.entries.find((e: any) => e.id === tree.leafId);
    const selected = before.entries.find((e: any) => e.id === t.entry);
    const target =
      selected.message?.role === "user" ? selected.parentId : selected.id;
    if (
      mode !== "fork" &&
      before.leafId !== t.entry &&
      tree.leafId !== target &&
      tree.leafId !== t.entry &&
      !(leaf?.type === "branch_summary" && leaf.parentId === target)
    )
      throw Error("未定位到指定历史节点，已停止");
    if (t.model) {
      const [provider, ...id] = t.model.split("/");
      await cmd("set_model", { provider, modelId: id.join("/") });
    }
    if (mode === "summary" && leaf?.type !== "branch_summary")
      throw Error("没有生成摘要，请选择另一条分支的历史节点");
    if (mode === "fork" && tree.leafId !== t.entry)
      throw Error("派生位置不一致");
    emit({
      session: after.sessionId,
      status: mode === "fork" ? "已派生" : "已定位",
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
    const result = await cmd("prompt", { message: t.text });
    if (result?.disposition === "handled") {
      emit({ changed: true });
      finish();
    }
  }
  start().catch((e) => finish(e.message));
  return () => {
    cmd("abort").catch(() => {});
    finish("已停止");
  };
}

export function tasks(send: (packet: any) => void) {
  const active = new Map<string, () => void>();
  return {
    handle(msg: any) {
      const { id, task } = msg;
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
