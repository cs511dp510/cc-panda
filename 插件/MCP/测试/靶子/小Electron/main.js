// 最小 Electron 主进程：开一个窗口，开一个本地服务，走一条 IPC。
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const http = require("node:http");

function 起本地服务() {
  return new Promise((解决) => {
    const 服务 = http.createServer((请求, 回应) => {
      回应.writeHead(200, { "content-type": "application/json" });
      回应.end(JSON.stringify({ 你好: "靶子", 路径: 请求.url }));
    });
    服务.listen(0, "127.0.0.1", () => 解决(服务.address().port));
  });
}

async function 开窗口() {
  const 端口 = await 起本地服务();
  const 窗口 = new BrowserWindow({
    width: 900,
    height: 600,
    webPreferences: { preload: path.join(__dirname, "preload.js") },
  });
  ipcMain.handle("拿端口", () => 端口);
  await 窗口.loadFile(path.join(__dirname, "renderer", "index.html"));
}

app.whenReady().then(开窗口);
app.on("window-all-closed", () => app.quit());
