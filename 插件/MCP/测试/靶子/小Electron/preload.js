// 最小 preload：只把「拿端口」这条 IPC 交给页面。
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("靶子", {
  拿端口: () => ipcRenderer.invoke("拿端口"),
});
