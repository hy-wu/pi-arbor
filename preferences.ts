import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = path.join(os.homedir(), ".pi/arbor");
const keys = ["boards", "links", "flat", "sort", "order", "positions"];
export function prefs() {
  const data: Record<string, unknown> = {};
  for (const key of keys) {
    try {
      data[key] = JSON.parse(
        fs.readFileSync(path.join(dir, key + ".json"), "utf8"),
      );
    } catch {}
  }
  return data;
}
export function writePref(key: string, value: unknown) {
  if (!keys.includes(key)) return;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, key + ".json");
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}
