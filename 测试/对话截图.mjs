// 只截对话面板两张：中间过程收起时、点开中间过程时。
// 跑法：界面/窗口/node_modules/.bin/electron 测试/对话截图.mjs
// 只写 docs/界面/截图/，不碰真叹生数据，也不改界面程序。
import { app, BrowserWindow, ipcMain, nativeTheme, protocol } from "electron";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 给界面, 扫面板, 读按钮名单, 读默认页面 } from "../界面/窗口/面板扫描.mjs";
import { 窗口安全选项, 允许导航 } from "../界面/窗口/安全.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 项目根 = path.resolve(path.dirname(本文件), "..");
const 界面目录 = path.join(项目根, "界面");
const 外壳目录 = path.join(界面目录, "外壳");
const 窗口目录 = path.join(界面目录, "窗口");
const 面板根 = path.join(界面目录, "面板");
const 默认页面根 = path.join(面板根, "_默认页面");
const 白名单文件 = path.join(项目根, "插件", "界面接口", "按钮白名单.json");
const 截图目录 = path.join(项目根, "docs", "界面", "截图");
const 页面名 = "锤子";
const 面板编号 = "锤子-对话";

function 读json(文件) {
  return JSON.parse(fs.readFileSync(文件, "utf8"));
}

function 读假数据(类型) {
  return 读json(path.join(面板根, 类型, "假数据.json"));
}

const 交接假 = 读假数据("交接");
const 对话假 = 读假数据("对话");
const 要你处理假 = 读假数据("要你处理");
const 消息流假 = 读假数据("消息流");
const 台账假 = 读假数据("台账");
const 记忆假 = 读假数据("记忆查看");
const 宪法假 = 读假数据("宪法查看");
const 项目假 = 读假数据("项目进度");

const 板块们 = 交接假.板块;
const 文件们 = {
  ...交接假.文件,
  ...消息流假.文件,
  ...台账假.文件,
  ...记忆假.文件,
  ...宪法假.文件,
  ...项目假.文件,
};
const 消息们 = 消息流假.消息;
const 台账数据 = 台账假.台账;
const 要你处理数据 = 要你处理假.要你处理;
const 对话们 = 对话假.对话们;

const 页面们 = {};
for (const 文件 of fs.readdirSync(默认页面根)) {
  if (!文件.endsWith(".json")) continue;
  页面们[path.basename(文件, ".json")] = 读json(path.join(默认页面根, 文件));
}

const 按钮名单 = 读按钮名单(白名单文件);
const 扫描 = 扫面板({ 根们: [面板根], 按钮名单 });
const 默认页面 = 读默认页面([面板根]);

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

const 内容类型 = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

function 在目录里(目录, 目标) {
  const 根 = path.resolve(目录);
  return 目标 === 根 || 目标.startsWith(根 + path.sep);
}

function 回文件(文件) {
  if (!fs.existsSync(文件) || !fs.statSync(文件).isFile()) {
    return new Response("找不到这个文件", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  const 内容 = fs.readFileSync(文件);
  const 类型 = 内容类型[path.extname(文件).toLowerCase()] ?? "application/octet-stream";
  const 是运行器 = 文件.endsWith(path.join("面板运行器", "index.html"));
  const csp = 是运行器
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
      return 回文件(文件);
    }

    if (主机 === "panel") {
      const 段们 = 相对.split("/");
      const 类型 = 段们.shift();
      const 面板 = 扫描.面板.find((项) => 项.类型 === 类型);
      if (!面板 || !面板.位置) return new Response("没有这块面板", { status: 404 });
      const 文件 = path.resolve(面板.位置, ...段们);
      if (!在目录里(面板.位置, 文件)) return new Response("不许出去", { status: 403 });
      return 回文件(文件);
    }

    if (主机 === "dep") {
      const 允许 = new Set(["gridstack/gridstack-all.js", "gridstack/gridstack.min.css"]);
      if (!允许.has(相对)) return new Response("这个依赖没开放", { status: 403 });
      const 文件 = path.resolve(
        窗口目录,
        "node_modules",
        "gridstack",
        "dist",
        相对.slice("gridstack/".length),
      );
      return 回文件(文件);
    }

    return new Response("没有这个地址", { status: 404 });
  });
}

function 回json(响应, 码, 东西) {
  const 文本 = JSON.stringify(东西 ?? null);
  响应.writeHead(码, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(文本),
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, last-event-id",
  });
  响应.end(文本);
}

function 起假接口() {
  const 客户端们 = new Set();
  const 服务 = http.createServer((请求, 响应) => {
    请求.on("error", () => {});
    const 网址 = new URL(请求.url ?? "/", "http://127.0.0.1");
    const 路径 = decodeURIComponent(网址.pathname);

    if (请求.method === "OPTIONS") {
      响应.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, last-event-id",
      });
      响应.end();
      return;
    }

    if (请求.method === "POST" && 路径.startsWith("/按钮/")) {
      请求.resume();
      请求.on("end", () => 回json(响应, 200, { 已收下: true, 好了: true }));
      return;
    }

    if (路径 === "/事件") {
      响应.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "access-control-allow-origin": "*",
      });
      响应.write("retry: 1000\n\n: 连上了\n\n");
      const 心跳 = setInterval(() => {
        try {
          响应.write(": 心跳\n\n");
        } catch {
          clearInterval(心跳);
        }
      }, 15000);
      const 客户端 = { 响应, 心跳 };
      客户端们.add(客户端);
      请求.on("close", () => {
        clearInterval(心跳);
        客户端们.delete(客户端);
      });
      return;
    }

    if (路径 === "/状态") return 回json(响应, 200, { 在: true, 演示: true });
    if (路径 === "/板块") return 回json(响应, 200, 板块们);
    if (路径 === "/可选模型") {
      return 回json(响应, 200, [
        {
          提供方: "假",
          型号: "假",
          名字: "演示模型",
          存在: true,
          能看图: true,
          思考档位: ["off", "low", "medium", "high"],
          登录了: true,
        },
      ]);
    }
    if (路径 === "/要你处理") return 回json(响应, 200, 要你处理数据);
    if (路径 === "/消息") return 回json(响应, 200, 消息们);
    if (路径 === "/台账") return 回json(响应, 200, 台账数据);
    if (路径 === "/待发") return 回json(响应, 200, []);
    if (路径 === "/待办") return 回json(响应, 200, []);
    if (路径 === "/能力更新") return 回json(响应, 200, []);
    if (路径 === "/最近定了什么") return 回json(响应, 200, []);
    if (路径 === "/页面") {
      return 回json(
        响应,
        200,
        Object.entries(页面们).map(([名字, 页面]) => ({ 板块: 名字, 文件夹: 名字, 页面 })),
      );
    }
    if (路径.startsWith("/页面/")) {
      const 名字 = decodeURIComponent(路径.slice("/页面/".length));
      return 页面们[名字]
        ? 回json(响应, 200, 页面们[名字])
        : 回json(响应, 404, { 错误: `没有这个板块：${名字}` });
    }
    if (路径.startsWith("/对话/")) {
      const 名字 = decodeURIComponent(路径.slice("/对话/".length));
      return 回json(响应, 200, {
        板块: 名字,
        文件夹: 名字,
        对话编号: `演示-${名字}`,
        模型: 对话假.模型 ?? null,
        思考: 对话假.思考 ?? null,
        消息: 对话们[名字] ?? [],
      });
    }
    if (路径 === "/文件") {
      const 文件路径 = 网址.searchParams.get("路径") ?? "";
      if (!Object.hasOwn(文件们, 文件路径)) {
        return 回json(响应, 404, { 错误: `找不到：${文件路径}` });
      }
      return 回json(响应, 200, { 通过: true, 路径: 文件路径, 内容: 文件们[文件路径] });
    }
    if (路径 === "/目录") {
      return 回json(响应, 200, { 通过: true, 路径: 网址.searchParams.get("路径") ?? "", 项: [] });
    }
    return 回json(响应, 404, { 错误: `演示接口没有 ${路径}` });
  });

  return new Promise((解决) => {
    服务.listen(0, "127.0.0.1", () => {
      解决({
        地址: `http://127.0.0.1:${服务.address().port}`,
        关() {
          for (const 客户端 of 客户端们) {
            clearInterval(客户端.心跳);
            try {
              客户端.响应.end();
            } catch {
              // 已经断了就算了。
            }
          }
          try {
            服务.closeAllConnections?.();
          } catch {
            // 老 Node 没有这个方法就只 close。
          }
          服务.close();
        },
      });
    });
  });
}

function 建窗口(接口地址) {
  const 窗口 = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    paintWhenInitiallyHidden: true,
    title: "叹生 49 截图",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 18 },
    vibrancy: "under-window",
    visualEffectState: "active",
    transparent: true,
    backgroundColor: "#00000000",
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
  ipcMain.handle("界面:配置", () => ({
    接口地址,
    窗口: true,
    演示: true,
    截图: true,
    版本: "49",
    按钮名单: [...按钮名单],
  }));
  ipcMain.handle("面板:列表", () => 给界面(扫描, 默认页面));
  ipcMain.handle("窗口:深浅", () => (nativeTheme.shouldUseDarkColors ? "深" : "浅"));
  ipcMain.on("界面:日志", (_事件, 行) => console.log(`[界面] ${行}`));
  return 窗口;
}

function 睡(毫秒) {
  return new Promise((解决) => setTimeout(解决, 毫秒));
}

function 面板帧们(窗口) {
  return 窗口.webContents.mainFrame.frames.filter((帧) => {
    try {
      return decodeURIComponent(帧.url).includes("/面板运行器/index.html");
    } catch {
      return false;
    }
  });
}

function 对话帧(窗口) {
  return 面板帧们(窗口).find((帧) => {
    try {
      return decodeURIComponent(帧.url).includes("类型=对话");
    } catch {
      return false;
    }
  });
}

async function 等就绪(窗口) {
  const 截止 = Date.now() + 20000;
  while (Date.now() < 截止) {
    try {
      if (await 窗口.webContents.executeJavaScript("Boolean(window.叹生?.就绪)", true)) return;
    } catch {
      // 页面还在加载。
    }
    await 睡(120);
  }
  throw new Error("界面 20 秒还没就绪");
}

async function 等对话画好(窗口, 期望数) {
  const 截止 = Date.now() + 15000;
  while (Date.now() < 截止) {
    const 帧 = 对话帧(窗口);
    if (帧) {
      try {
        const 文字 = String(await 帧.executeJavaScript("document.body.innerText", true));
        if (文字.length > 0 && !/还没有对话/.test(文字)) return;
      } catch {
        // 还在画。
      }
    }
    await 睡(200);
  }
  throw new Error(`对话面板 15 秒还没画好（要 ${期望数} 块面板）`);
}

function 面板矩形(窗口) {
  return 窗口.webContents.executeJavaScript(
    `(() => {
      const 壳 = document.querySelector('.面板[data-面板编号="${面板编号}"]');
      if (!壳) return null;
      const 位置 = 壳.getBoundingClientRect();
      return {
        x: Math.max(0, Math.round(位置.x)),
        y: Math.max(0, Math.round(位置.y)),
        width: Math.round(位置.width),
        height: Math.round(位置.height),
      };
    })()`,
    true,
  );
}

async function 截图(窗口, 文件名) {
  const 矩形 = await 面板矩形(窗口);
  const 图 = 矩形 ? await 窗口.webContents.capturePage(矩形) : await 窗口.webContents.capturePage();
  fs.writeFileSync(path.join(截图目录, 文件名), 图.toPNG());
  console.log(`截图：${文件名}`);
}

async function 截两张(窗口) {
  fs.mkdirSync(截图目录, { recursive: true });
  await 等就绪(窗口);
  await 睡(600);
  await 窗口.webContents.executeJavaScript("window.叹生.刷新()", true);
  await 睡(800);
  await 窗口.webContents.executeJavaScript(
    `window.叹生.演示摆好(${JSON.stringify(页面名)}, "浅", "Ribbon")`,
    true,
  );
  await 等对话画好(窗口, 页面们[页面名].面板.length);
  const 帧 = 对话帧(窗口);
  if (!帧) throw new Error("找不到对话面板的 iframe");

  // 先滚到最底下，让人看到最新一轮。
  await 帧.executeJavaScript(
    "(() => { const l = document.querySelector('.对-列表'); if (l) l.scrollTop = l.scrollHeight; return true; })()",
    true,
  );
  await 睡(400);
  await 截图(窗口, "对话-中间过程-收起.png");

  // 点开最后一组中间过程，再滚到底。
  const 标题 = await 帧.executeJavaScript(
    `(() => {
      const 开关们 = [...document.querySelectorAll('[data-中间过程="开关"]')];
      const 开关 = 开关们[开关们.length - 1];
      if (!开关) return "没有中间过程";
      开关.click();
      const l = document.querySelector('.对-列表');
      if (l) l.scrollTop = l.scrollHeight;
      return 开关.textContent;
    })()`,
    true,
  );
  console.log(`点开：${标题}`);
  await 睡(500);
  await 截图(窗口, "对话-中间过程-展开.png");
}

app.whenReady().then(async () => {
  let 假接口 = null;
  let 窗口 = null;
  let 退出码 = 0;
  try {
    await 注册协议();
    假接口 = await 起假接口();
    窗口 = 建窗口(假接口.地址);
    await 窗口.loadURL("tansheng://shell/index.html");
    await 截两张(窗口);
    console.log("截图完成");
  } catch (错误) {
    console.error(`截图失败：${错误?.stack ?? 错误}`);
    退出码 = 1;
  } finally {
    假接口?.关();
  }
  app.exit(退出码);
});
