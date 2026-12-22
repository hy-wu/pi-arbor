import { testRoot } from "./rpc";
import { execFile } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { sessionLocation } from "./preferences";
import { read } from "./core";

const script = String.raw`
import os,pathlib,json,gzip,sys
home=pathlib.Path.home()
roots=[home/'.pi/agent/sessions']
if sys.argv[1]=='server-wsl':
 roots.extend([home/'.pi/frostpi-wsl/sessions', pathlib.Path('/mnt/c/Users/example-user/.pi/agent/sessions')])
if len(sys.argv)>2:roots=[pathlib.Path(sys.argv[2])/"sessions"]
with gzip.GzipFile(fileobj=sys.stdout.buffer,mode='wb',compresslevel=2) as out:
 windows={}
 def scan(v):
  if isinstance(v,list):
   for x in v:scan(x)
  if isinstance(v,dict):
   if isinstance(v.get('contextWindow'),int) and v.get('provider') and v.get('id'):
    windows[v['provider']+'/'+v['id']]=v['contextWindow']
   else:
    for x in v.values():scan(x)
 for root in roots:
  try:scan(json.loads((root.parent/'models-store.json').read_text()))
  except (OSError,ValueError):pass
 out.write((json.dumps([None,windows])+'\n').encode())
 for root in roots:
  if not root.is_dir():continue
  for base,dirs,names in os.walk(root):
   for name in sorted(names):
    p=pathlib.Path(base)/name
    if not name.endswith('.jsonl') or p.is_symlink() or not p.is_file():continue
    out.write((json.dumps([str(p),p.read_text(encoding='utf8',errors='replace')],ensure_ascii=False)+'\n').encode())
`;
export async function loadSessions(host: string) {
  if (host === "local") return read(sessionLocation().root);
  if (host !== "server-a" && host !== "server-wsl") throw Error("无效主机");
  const buf = await new Promise<Buffer>((resolve, reject) => {
    const proc = execFile(
      "ssh",
      [
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "ClearAllForwardings=yes",
        "-o",
        "ConnectTimeout=10",
        host,
        "python3",
        "-",
        host,
        ...(host === "server-a" && testRoot() ? [testRoot()!] : []),
      ],
      { encoding: "buffer", timeout: 60000, maxBuffer: 64 * 1024 * 1024 },
      (err, out, stderr) => {
        if (err) reject(Error(stderr.toString().slice(-400) || err.message));
        else resolve(out);
      },
    );
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(script);
  });
  const files = new Map<string, string>();
  let windows = {};
  const unpacked = gunzipSync(buf, {
    maxOutputLength: 256 * 1024 * 1024,
  }).toString();
  for (const line of unpacked.split("\n")) {
    if (!line) continue;
    const [file, raw] = JSON.parse(line);
    if (file === null) windows = raw;
    else files.set(file, raw);
  }
  if (!files.size) throw Error(host + " 未找到可读的 Pi 会话");
  return read(host, files, windows);
}
export async function request(source: string, id: number) {
  try {
    return { arbor: await loadSessions(source), id };
  } catch (e) {
    return { error: String(e), id };
  }
}
