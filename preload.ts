import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("arbor", {
  rpc: (msg: unknown) => ipcRenderer.send("rpc", msg),
  onJob: (callback: (msg: unknown) => void) =>
    ipcRenderer.on("job", (_, v) => callback(v)),
  location: (reset: boolean) => ipcRenderer.invoke("location", reset),
  prefs: () => ipcRenderer.invoke("preferences"),
  save: (key: string, value: unknown) => ipcRenderer.send("save", key, value),
  read: (source: string, id: number) =>
    ipcRenderer.invoke("sessions", source, id),
});
