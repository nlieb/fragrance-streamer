import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("fragranceStreamer", {
  getConfig: () => ipcRenderer.invoke("app-config"),
  openExternal: (url) => ipcRenderer.invoke("open-external", url)
});
