// 预加载：只把界面真要用的几件事交给网页，别的 Node 能力一样不给。
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("叹生窗口", {
  取配置: () => ipcRenderer.invoke("界面:配置"),
  取面板列表: () => ipcRenderer.invoke("面板:列表"),
  取系统深浅: () => ipcRenderer.invoke("窗口:深浅"),
  记日志: (行) => ipcRenderer.send("界面:日志", 行),
  听主进程: (回调) => {
    if (typeof 回调 !== "function") return () => {};
    const 处理 = (_事件, 数据) => 回调(数据);
    ipcRenderer.on("主进程事件", 处理);
    return () => ipcRenderer.removeListener("主进程事件", 处理);
  },
});
