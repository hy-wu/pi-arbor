import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = path.join(os.homedir(), ".pi/arbor");
const keys = [
  "boards",
  "links",
  "flat",
  "sort",
  "order",
  "positions",
  "density",
  "sendMode",
  "language",
  "scheme",
  "canvasScheme",
  "palette",
  "font",
  "readingSize",
];
export function prefs() {
  const data: Record<string, unknown> = {};
  for (const key of keys) {
    try {
      data[key] = JSON.parse(
        fs.readFileSync(path.join(dir, key + ".json"), "utf8"),
      );
    } catch {}
  }
  return { ...data, location: sessionLocation() };
}
export function writePref(key: string, value: unknown) {
  if (!keys.includes(key)) return;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, key + ".json");
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// Only host-side folder pickers may change the directory used for local RPC.
const locationFile = path.join(dir, "sessionRoot.json");
export function sessionLocation() {
  try {
    const root = JSON.parse(fs.readFileSync(locationFile, "utf8"));
    if (typeof root === "string" && path.isAbsolute(root))
      return { root, custom: true };
  } catch {}
  return {
    root: path.resolve(
      process.env.PI_CODING_AGENT_SESSION_DIR ||
        path.join(
          process.env.PI_CODING_AGENT_DIR ||
            path.join(os.homedir(), ".pi/agent"),
          "sessions",
        ),
    ),
    custom: false,
  };
}
export function setLocation(root?: string) {
  if (root) {
    if (!path.isAbsolute(root) || !fs.statSync(root).isDirectory())
      throw Error("Invalid directory");
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(locationFile, JSON.stringify(root), { mode: 0o600 });
  } else fs.rmSync(locationFile, { force: true });
  return sessionLocation();
}
