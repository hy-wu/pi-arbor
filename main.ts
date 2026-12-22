import { tasks } from "./rpc";
import { prefs, writePref, setLocation } from "./preferences";
import { app, dialog, BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import { request } from "./remote";
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1460,
    height: 920,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  const jobs = tasks((v) => {
    if (!win.isDestroyed()) win.webContents.send("job", v);
  });
  ipcMain.on("rpc", (_, msg) => jobs.handle(msg));
  win.on("closed", () => jobs.dispose());
  ipcMain.handle("location", async (_, reset) => {
    if (reset) return setLocation();
    const result = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
    if (!result.canceled && result.filePaths[0]) return setLocation(result.filePaths[0]);
  });
  ipcMain.handle("preferences", () => prefs());
  ipcMain.on("save", (_, k, v) => writePref(k, v));
  ipcMain.handle("sessions", (_, source, id) => request(source, id));
  win.loadFile(path.join(__dirname, "index.html"), {
    hash: process.argv.includes("--server-a")
      ? "server-a"
      : process.argv.includes("--server-wsl")
        ? "server-wsl"
        : "local",
  });
});
