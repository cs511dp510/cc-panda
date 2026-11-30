// Electron 主进程：开窗口、扫面板、拦住外网和跳转、通知「要你处理」。
import { app, BrowserWindow, Menu, Notification, ipcMain, nativeTheme, protocol, session } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 窗口安全选项, 允许导航, 算新增要你处理 } from "./安全.mjs";
import { 造面板扫描器, 给界面, 读按钮名单, 读默认页面 } from "./面板扫描.mjs";
import { 起演示服务 } from "./演示服务.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 窗口目录 = path.dirname(本文件);
const 项目根 = path.resolve(窗口目录, "..", "..");
const 界面目录 = path.join(项目根, "界面");
const 外壳目录 = path.join(界面目录, "外壳");
const 白名单文件 = path.join(项目根, "插件", "界面接口", "按钮白名单.json");
const 演示 = process.env.TANSHENG_UI_DEMO === "1";
const 截图目录 = process.env.TANSHENG_UI_SCREENSHOT ?? "";
const 自检 = process.env.TANSHENG_UI_SELFCHECK === "1";

function 读界面端口() {
  try {
    const 配置 = JSON.parse(fs.readFileSync(path.join(项目根, "config", "本机.json"), "utf8"));
    const 端口 = 配置?.端口?.界面;
    if (Number.isInteger(端口) && 端口 > 0 && 端口 < 65536) return 端口;
  } catch {
    // 配置没有或者坏了就用默认端口，界面自己会显示「叹生没在跑」。
  }
  return 47871;
}

/** 桌面通知开关：默认关。主人 2026-11-08：「别弹出来，弹窗就返回」。
 *  想开就在 config/本机.json 里写 "桌面通知": true。 */
function 要桌面通知() {
  try {
    const 配置 = JSON.parse(fs.readFileSync(path.join(项目根, "config", "本机.json"), "utf8"));
    return 配置?.桌面通知 === true;
  } catch {
    return false;
  }
}

let 接口地址 = process.env.TANSHENG_UI_API ?? `http://127.0.0.1:${读界面端口()}`;
// 页面也走 HTTP：跟接口同一个端口、同一份页面，浏览器和窗口不分叉。
// 打不开（叹生还没起来、演示服务没有 /ui/）就退回窗口自己的 tansheng:// 外壳。
function 页面地址们() {
  return [`${接口地址}/ui/index.html`, "tansheng://shell/index.html"];
}
let 窗口 = null;
let 扫描器 = null;
let 当前扫描 = { 面板: [], 问题: [], 时间: null };
let 演示服务 = null;
let 上次要你处理 = null;
let 通知轮询 = null;
let 面板根们 = [];

const 内容类型 = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: "tansheng",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
]);

function 在目录里(目录, 目标) {
  const 根 = path.resolve(目录);
  return 目标 === 根 || 目标.startsWith(根 + path.sep);
}

function 回文件(文件, 主机) {
  if (!fs.existsSync(文件) || !fs.statSync(文件).isFile()) {
    return new Response("找不到这个文件", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const 内容 = fs.readFileSync(文件);
  const 类型 = 内容类型[path.extname(文件).toLowerCase()] ?? "application/octet-stream";
  const 是外壳 = 主机 === "shell";
  const 是运行器 = 是外壳 && 文件.endsWith(path.join("面板运行器", "index.html"));
  const csp = 是运行器
    // 面板运行器要跑演示块里的 <script>（new Function / blob 模块 / CDN 外部库），所以 script-src 放开这三样；
    // connect-src 仍是 'none'，面板自己不许发请求（外部库走 script-src 加载）。主人 2026-11-09：演示块要能点。
    ? "default-src 'none'; script-src tansheng: 'unsafe-eval' blob: https:; style-src tansheng: 'unsafe-inline'; img-src tansheng: data:; font-src tansheng:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    : "default-src 'none'; script-src tansheng:; style-src tansheng: 'unsafe-inline'; img-src tansheng: data:; font-src tansheng:; connect-src tansheng: http://127.0.0.1:* http://localhost:*; frame-src tansheng:; object-src 'none'; base-uri 'none'; form-action 'none'";
  return new Response(内容, {
    status: 200,
    headers: {
      "content-type": 类型,
      "content-security-policy": csp,
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    },
  });
}

async function 注册协议() {
  await protocol.handle("tansheng", async (请求) => {
    let 网址;
    try {
      网址 = new URL(请求.url);
    } catch {
      return new Response("地址不对", { status: 400 });
    }
    const 主机 = 网址.hostname;
    let 相对;
    try {
      相对 = decodeURIComponent(网址.pathname);
    } catch {
      相对 = 网址.pathname;
    }
    相对 = 相对.replace(/^\/+/, "");

    if (主机 === "shell") {
      const 文件 = path.resolve(外壳目录, 相对 || "index.html");
      if (!在目录里(外壳目录, 文件)) return new Response("不许出去", { status: 403 });
      return 回文件(文件, 主机);
    }

    if (主机 === "panel") {
      const 段们 = 相对.split("/");
      const 类型 = 段们.shift();
      const 面板 = 当前扫描.面板.find((项) => 项.类型 === 类型);
      if (!面板 || !面板.位置) return new Response("没有这块面板", { status: 404 });
      const 文件 = path.resolve(面板.位置, ...段们);
      if (!在目录里(面板.位置, 文件)) return new Response("不许出去", { status: 403 });
      return 回文件(文件, 主机);
    }

    if (主机 === "dep") {
      const 允许 = new Set(["gridstack/gridstack-all.js", "gridstack/gridstack.min.css"]);
      if (!允许.has(相对)) return new Response("这个依赖没开放", { status: 403 });
      const 文件 = path.resolve(窗口目录, "node_modules", "gridstack", "dist", 相对.slice("gridstack/".length));
      return 回文件(文件, 主机);
    }

    return new Response("没有这个地址", { status: 404 });
  });
}

function 发主进程事件(数据) {
  if (!窗口 || 窗口.isDestroyed()) return;
  try {
    窗口.webContents.send("主进程事件", 数据);
  } catch {
    // 窗口正在关，发不出去就算了。
  }
}

function 写界面日志(行) {
  const 文本 = typeof 行 === "string" ? 行 : JSON.stringify(行);
  try {
    const 目录 = path.join(项目根, "data", "界面");
    fs.mkdirSync(目录, { recursive: true });
    fs.appendFileSync(path.join(目录, "外壳.log"), `${new Date().toISOString()} ${文本}\n`, "utf8");
  } catch {
    // 日志写不上不影响界面。
  }
}

// 窗口不许因为一次网络抖动就没了（2026-11-10：发动机卡住时 undici 在回调里抛了个没人接的
// setTypeOfService EINVAL，Electron 弹出「A JavaScript error occurred in the main process」）。
// 记一笔日志，接着跑；真出大错也不至于连日志都没有。
process.on("uncaughtException", (错误) => {
  写界面日志({ 事件: "主进程没接住的错", 原因: 错误?.stack ?? String(错误) });
});
process.on("unhandledRejection", (原因) => {
  写界面日志({ 事件: "主进程没接住的 Promise", 原因: 原因?.stack ?? String(原因) });
});

function 建面板扫描器() {
  面板根们 = [path.join(界面目录, "面板")];
  if (演示) 面板根们.push(path.join(外壳目录, "测试面板"));
  const 额外 = process.env.TANSHENG_UI_PANELS;
  if (额外) {
    for (const 项 of 额外.split(path.delimiter)) {
      if (项.trim()) 面板根们.push(path.resolve(项目根, 项.trim()));
    }
  }
  if (process.env.TANSHENG_UI_SELFCHECK_PANELS) {
    面板根们.push(path.resolve(process.env.TANSHENG_UI_SELFCHECK_PANELS));
  }

  扫描器 = 造面板扫描器({
    根们: 面板根们,
    白名单文件,
    变化回调(结果) {
      当前扫描 = 结果;
      发主进程事件({
        类型: "面板列表变了",
        数据: 给界面(结果, 读默认页面(面板根们)),
      });
    },
  });
  当前扫描 = 扫描器.取();
}

function 装快捷键(窗口实例) {
  窗口实例.webContents.on("before-input-event", (事件, 输入) => {
    if (输入.type !== "keyDown") return;
    const 平台键 = process.platform === "darwin" ? 输入.meta : 输入.control;
    if (!平台键) {
      if (输入.key === "Escape") {
        事件.preventDefault();
        发主进程事件({ 类型: "收起" });
      }
      return;
    }
    const 键 = String(输入.key ?? "").toLowerCase();
    if (/^[1-9]$/.test(键)) {
      事件.preventDefault();
      发主进程事件({ 类型: "切页面", 序号: Number(键) });
      return;
    }
    if (键 === "k") {
      事件.preventDefault();
      发主进程事件({ 类型: "问AI" });
      return;
    }
    if (键 === "z") {
      事件.preventDefault();
      发主进程事件({ 类型: 输入.shift ? "重做页面" : "撤销页面" });
      return;
    }
    if (键 === "enter") {
      事件.preventDefault();
      发主进程事件({ 类型: "发送" });
    }
  });
}

function 建窗口() {
  窗口 = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: "叹生",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 18 },
    vibrancy: "under-window",
    visualEffectState: "active",
    transparent: true,
    backgroundColor: "#00000000",
    paintWhenInitiallyHidden: true,
    webPreferences: {
      ...窗口安全选项,
      preload: path.join(窗口目录, "preload.cjs"),
    },
  });

  窗口.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  窗口.webContents.on("will-navigate", (事件, 网址) => {
    if (!允许导航(网址)) 事件.preventDefault();
  });
  窗口.webContents.on("will-attach-webview", (事件) => 事件.preventDefault());
  窗口.webContents.session.setPermissionRequestHandler((_内容, _权限, 回调) => 回调(false));
  窗口.webContents.session.setPermissionCheckHandler(() => false);

  装快捷键(窗口);

  窗口.once("ready-to-show", () => {
    if (!截图目录) 窗口.show();
  });
  窗口.on("closed", () => {
    窗口 = null;
  });

  return 窗口;
}

async function 取要你处理() {
  const 响应 = await fetch(`${接口地址}/要你处理`, {
    signal: AbortSignal.timeout(2500),
  });
  if (!响应.ok) throw new Error(`要你处理回了 ${响应.status}`);
  const 数据 = await 响应.json();
  return Array.isArray(数据) ? 数据 : [];
}

function 开始通知轮询() {
  if (通知轮询) clearInterval(通知轮询);
  通知轮询 = setInterval(async () => {
    if (!窗口 || 窗口.isDestroyed()) return;
    try {
      const 列表 = await 取要你处理();
      const 结果 = 算新增要你处理(上次要你处理, 列表);
      上次要你处理 = 结果.编号们;
      if (结果.新增.length === 0) return;
      if (!要桌面通知()) return; // 默认不弹，只在「要你处理」里更新
      if (!Notification.isSupported()) return;
      const 第一条 = 结果.新增[0];
      const 通知 = new Notification({
        title: `要你处理：${结果.新增.length} 件`,
        body: String(第一条?.标题 ?? 第一条?.编号 ?? "有一件事等你处理"),
        silent: false,
      });
      通知.on("click", () => {
        发主进程事件({
          类型: "去要你处理",
          编号: 第一条?.编号 ?? null,
          标题: 第一条?.标题 ?? null,
        });
        if (窗口 && !窗口.isDestroyed()) {
          窗口.show();
          窗口.focus();
        }
      });
      通知.show();
    } catch {
      // 叹生没在跑或者接口没起来，不弹通知，也不报错。
    }
  }, 3000);
  if (typeof 通知轮询.unref === "function") 通知轮询.unref();
}

function 装菜单() {
  const 菜单 = Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }]);
  Menu.setApplicationMenu(菜单);
}

async function 等界面就绪(窗口实例) {
  const 截止 = Date.now() + 20000;
  while (Date.now() < 截止) {
    try {
      const 好了 = await 窗口实例.webContents.executeJavaScript("Boolean(window.叹生?.就绪)", true);
      if (好了) return;
    } catch {
      // 页面还在加载。
    }
    await new Promise((解决) => setTimeout(解决, 250));
  }
  throw new Error("界面 20 秒还没就绪");
}

async function 跑界面自检(窗口实例) {
  if (!演示) {
    await new Promise((解决) => setTimeout(解决, 2500));
    const 结果 = await 窗口实例.webContents.executeJavaScript(
      `({
        连接层在: !document.getElementById("连接层").hidden,
        文字: document.getElementById("连接层").innerText,
        顶栏: document.querySelectorAll(".页面签 button").length
      })`,
      true,
    );
    console.log(`界面自检（没连上）：${JSON.stringify(结果)}`);
    if (!结果.连接层在 || !结果.文字.includes("叹生没在跑")) {
      throw new Error("叹生没在跑时，窗口没有显示那句话");
    }
    return;
  }

  await 等界面就绪(窗口实例);
  await 窗口实例.webContents.executeJavaScript('window.叹生.切页面("复盘")', true);
  await new Promise((解决) => setTimeout(解决, 900));
  const 结果 = await 窗口实例.webContents.executeJavaScript(
    `(() => {
      const 错误格 = [...document.querySelectorAll(".面板错误")].filter((项) => !项.hidden);
      const 面板们 = [...document.querySelectorAll(".面板 iframe")];
      return {
        页面签: document.querySelectorAll(".页面签 button").length,
        面板数: 面板们.length,
        错误格数: 错误格.length,
        错误话: 错误格[0]?.innerText ?? "",
        沙箱: 面板们[0]?.getAttribute("sandbox") ?? "",
        第一块内容: 面板们[0]?.contentWindow ? "有" : "没有",
        联网小字: [...document.querySelectorAll(".面板小字")].map((项) => 项.textContent).join(" | "),
        页面设置: window.叹生.取当前页面()?.面板?.map((项) => ({ 编号: 项.编号, 设置: 项.设置 })),
        主题: document.documentElement.dataset.主题,
        深浅: document.documentElement.dataset.深浅
      };
    })()`,
    true,
  );
  console.log(`界面自检（演示）：${JSON.stringify(结果)}`);
  if (结果.页面签 !== 4) throw new Error(`页面签应该有 4 个，实际 ${结果.页面签}`);
  if (结果.面板数 < 3) throw new Error("复盘页面板太少");
  if (结果.错误格数 !== 1) throw new Error(`应该只有一格出错，实际 ${结果.错误格数}`);
  if (!结果.错误话.includes("这一格出错了")) throw new Error("错误格没写清原因");
  if (结果.沙箱 !== "allow-scripts") throw new Error(`iframe 沙箱不对：${结果.沙箱}`);
  if (!结果.联网小字.includes("联网被拦")) throw new Error(`面板联网没有被拦：${结果.联网小字}`);
  if (结果.主题 !== "Ribbon") throw new Error("主题不对");

  const 热加根 = process.env.TANSHENG_UI_SELFCHECK_PANELS;
  if (热加根) {
    const 目录 = path.join(path.resolve(热加根), "自检新面板");
    fs.mkdirSync(目录, { recursive: true });
    fs.writeFileSync(
      path.join(目录, "面板.json"),
      JSON.stringify({ 名字: "自检新面板", 入口: "index.js", 读: [], 按钮: [], 订阅: [] }, null, 2),
      "utf8",
    );
    fs.writeFileSync(
      path.join(目录, "index.js"),
      "export default function 渲染(正文) { 正文.textContent = '新面板'; }\n",
      "utf8",
    );
    const 截止 = Date.now() + 5000;
    let 出现了 = false;
    while (Date.now() < 截止) {
      const 列表 = await 窗口实例.webContents.executeJavaScript("window.叹生.取面板列表()", true);
      if (Array.isArray(列表) && 列表.includes("自检新面板")) {
        出现了 = true;
        break;
      }
      await new Promise((解决) => setTimeout(解决, 150));
    }
    fs.rmSync(目录, { recursive: true, force: true });
    if (!出现了) throw new Error("面板目录多了文件夹，外壳没有自己发现");
    console.log("界面自检：面板目录热加通过");
  }
}

async function 截图四张(窗口实例) {
  const 目录 = 截图目录
    ? path.resolve(项目根, 截图目录)
    : path.join(项目根, "docs", "界面", "截图");
  fs.mkdirSync(目录, { recursive: true });
  await 等界面就绪(窗口实例);
  const 组合 = [
    ["Ribbon", "脑壳", "浅", "脑壳-浅.png"],
    ["Ribbon", "脑壳", "深", "脑壳-深.png"],
    ["Ribbon", "锤子", "浅", "锤子-浅.png"],
    ["Ribbon", "锤子", "深", "锤子-深.png"],
    ["Terminal", "脑壳", "深", "Terminal-脑壳-深.png"],
    ["Terminal", "锤子", "浅", "Terminal-锤子-浅.png"],
    ["Refract", "脑壳", "浅", "Refract-脑壳-浅.png"],
    ["Refract", "锤子", "深", "Refract-锤子-深.png"],
  ];
  for (const [主题, 页面, 深浅, 文件名] of 组合) {
    await 窗口实例.webContents.executeJavaScript(
      `window.叹生?.演示摆好?.(${JSON.stringify(页面)}, ${JSON.stringify(深浅)}, ${JSON.stringify(主题)})`,
      true,
    );
    await new Promise((解决) => setTimeout(解决, 900));
    const 图 = await 窗口实例.webContents.capturePage();
    fs.writeFileSync(path.join(目录, 文件名), 图.toPNG());
    console.log(`截图：${文件名}`);
  }
}

/** 先问一句页面在不在（404 也算不在），免得窗口停在一张错误页上。 */
async function 页面能开(地址) {
  try {
    const 响应 = await fetch(地址, { signal: AbortSignal.timeout(1500) });
    const 类型 = 响应.headers.get("content-type") ?? "";
    await 响应.body?.cancel?.();
    return 响应.ok && 类型.includes("text/html");
  } catch {
    return false;
  }
}

async function 装页面(窗口实例) {
  for (const 地址 of 页面地址们()) {
    if (地址.startsWith("http") && !(await 页面能开(地址))) {
      写界面日志({ 事件: "页面没打开", 地址, 原因: "接口没给这个页面" });
      continue;
    }
    try {
      await 窗口实例.loadURL(地址);
      return;
    } catch (错误) {
      写界面日志({ 事件: "页面没打开", 地址, 原因: String(错误?.message ?? 错误) });
    }
  }
}

async function 启动() {
  if (演示) {
    演示服务 = await 起演示服务();
    接口地址 = 演示服务.地址;
  }

  装菜单();
  注册权限();
  await 注册协议();
  建面板扫描器();

  ipcMain.handle("界面:配置", () => ({
    接口地址,
    窗口: true,
    演示,
    截图: Boolean(截图目录),
    版本: app.getVersion(),
    按钮名单: [...读按钮名单(白名单文件)],
  }));
  ipcMain.handle("面板:列表", () =>
    给界面(扫描器?.取() ?? { 面板: [], 问题: [] }, 读默认页面(面板根们)),
  );
  ipcMain.handle("窗口:深浅", () => (nativeTheme.shouldUseDarkColors ? "深" : "浅"));
  ipcMain.on("界面:日志", (_事件, 行) => {
    const 文本 = typeof 行 === "string" ? 行 : JSON.stringify(行);
    console.log(`[界面] ${文本}`);
    写界面日志(文本);
  });

  nativeTheme.on("updated", () => {
    发主进程事件({
      类型: "系统深浅变了",
      深浅: nativeTheme.shouldUseDarkColors ? "深" : "浅",
    });
  });

  建窗口();
  窗口.webContents.once("did-finish-load", async () => {
    if (截图目录) {
      try {
        await 截图四张(窗口);
        app.exit(0);
      } catch (错误) {
        console.error(`截图失败：${错误?.stack ?? 错误}`);
        app.exit(1);
      }
      return;
    }
    if (自检) {
      try {
        await 跑界面自检(窗口);
        app.exit(0);
      } catch (错误) {
        console.error(`界面自检没通过：${错误?.stack ?? 错误}`);
        app.exit(1);
      }
    }
  });

  void 装页面(窗口);
  开始通知轮询();
}

function 注册权限() {
  session.defaultSession.setPermissionRequestHandler((_内容, _权限, 回调) => 回调(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

app.whenReady().then(async () => {
  // Dock 里显示「叹」图标，不用 Electron 默认那个（主人 2026-11-09）。
  try {
    if (process.platform === "darwin" && app.dock) {
      const 图标 = path.join(项目根, "界面", "窗口", "图标.png");
      if (fs.existsSync(图标)) app.dock.setIcon(图标);
    }
  } catch {
    // 设不上图标不影响窗口起来。
  }
  await 启动();
}).catch((错误) => {
  console.error(`窗口起不来：${错误?.stack ?? 错误}`);
  app.exit(1);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    const 新窗口 = 建窗口();
    void 装页面(新窗口);
  }
});

app.on("before-quit", () => {
  if (通知轮询) clearInterval(通知轮询);
  扫描器?.关();
  演示服务?.关();
});
