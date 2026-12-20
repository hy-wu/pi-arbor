import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("arbor", {
  prefs: () => ipcRenderer.invoke("preferences"),
  save: (key: string, value: unknown) => ipcRenderer.send("save", key, value),
  read: (source: string, id: number) =>
    ipcRenderer.invoke("sessions", source, id),
});
