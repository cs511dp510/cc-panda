// 用真的外壳 + 真的八个面板，喂假接口，截四个默认页面 × 三套主题 × 深浅。
// 跑法：界面/窗口/node_modules/.bin/electron 测试/面板截图.mjs
// 只写 docs/界面/截图/，不碰真叹生数据，也不改界面程序。
import { app, BrowserWindow, ipcMain, nativeTheme, protocol, session } from "electron";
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
const 只截12 = process.env.TANSHENG_12 === "1";
const 组合 = 只截12
  ? ["锤子"]
  : process.env.TANSHENG_11D === "1"
    ? ["脑壳"]
    : ["脑壳", "锤子", "版本之子", "复盘"];
const 主题们 = 只截12 ? ["Ribbon"] : ["Ribbon", "Terminal", "Refract"];
const 深浅们 = ["浅", "深"];
const 调试 = process.env.TANSHENG_11C_DEBUG === "1";
const 只一张 = process.env.TANSHENG_11C_ONE === "1";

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
  const 名字 = path.basename(文件, ".json");
  页面们[名字] = 读json(path.join(默认页面根, 文件));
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

function 回文件(文件, 主机) {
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
      return 回文件(文件, 主机);
    }

    if (主机 === "panel") {
      const 段们 = 相对.split("/");
      const 类型 = 段们.shift();
      const 面板 = 扫描.面板.find((项) => 项.类型 === 类型);
      if (!面板 || !面板.位置) return new Response("没有这块面板", { status: 404 });
      const 文件 = path.resolve(面板.位置, ...段们);
      if (!在目录里(面板.位置, 文件)) return new Response("不许出去", { status: 403 });
      return 回文件(文件, 主机);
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
      return 回文件(文件, 主机);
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
    if (调试 && !路径.startsWith("/文件")) {
      console.log(`[假接口] ${请求.method} ${请求.url}`);
    }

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
      const 名字 = 路径.slice("/按钮/".length);
      请求.resume();
      请求.on("end", () => {
        if (名字 === "发一句话") return 回json(响应, 200, { 已收下: true, 对方忙: false });
        if (名字 === "存页面") return 回json(响应, 200, { 存好了: true });
        return 回json(响应, 200, { 好了: true, 按钮: 名字 });
      });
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
        {
          提供方: "opencode-go",
          型号: "deepseek-v4.1-flash",
          名字: "DeepSeek V4.1 Flash",
          存在: true,
          能看图: true,
          思考档位: ["high", "max"],
          登录了: false,
        },
      ]);
    }
    if (路径 === "/要你处理") {
      if (调试) console.log(`[假接口回] 要你处理 ${要你处理数据.length} 条`);
      return 回json(响应, 200, 要你处理数据);
    }
    if (路径 === "/消息") {
      if (调试) console.log(`[假接口回] 消息 ${消息们.length} 条`);
      return 回json(响应, 200, 消息们);
    }
    if (路径 === "/台账") {
      if (调试) console.log(`[假接口回] 台账 ${台账数据.板块?.length ?? 0} 个板块`);
      return 回json(响应, 200, 台账数据);
    }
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
    title: "叹生 11c 截图",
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
    版本: "11c",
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

async function 等面板画好(窗口, 期望数) {
  const 截止 = Date.now() + 12000;
  let 轮 = 0;
  while (Date.now() < 截止) {
    轮 += 1;
    const 所有帧 = 窗口.webContents.mainFrame.frames;
    if (调试 && 轮 % 10 === 1) {
      console.log(`[所有帧] ${所有帧.length} 个：${所有帧.map((帧) => 帧.url).join(" | ")}`);
    }
    const 帧们 = 所有帧.filter((帧) => {
      try {
        return decodeURIComponent(帧.url).includes("/面板运行器/index.html");
      } catch {
        return 帧.url.includes("/面板运行器/index.html");
      }
    });
    if (帧们.length >= 期望数) {
      const 文字们 = await Promise.all(
        帧们.map(async (帧) => {
          try {
            return String(
              await 帧.executeJavaScript("document.body.innerText.trim()", true),
            );
          } catch {
            return "";
          }
        }),
      );
      const 齐了 =
        文字们.length >= 期望数 &&
        文字们.every(
          (文字) =>
            文字.length > 0 &&
            !/还没有对话|还没有消息|没有欠账|没有要你处理|还是空的|没有这一节|还没有项目/.test(
              文字,
            ),
        );
      if (调试) {
        console.log(
          `[等面板] ${帧们.length}/${期望数} 齐=${齐了} ${文字们
            .map((文字) => 文字.replace(/\s+/g, " ").slice(0, 24))
            .join(" || ")}`,
        );
      }
      if (齐了) return;
    }
    await 睡(220);
  }
  throw new Error(`面板 12 秒还没画好（要 ${期望数} 块）`);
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

async function 截图全部(窗口, 接口地址) {
  fs.mkdirSync(截图目录, { recursive: true });
  await 等就绪(窗口);
  if (调试) {
    const 配置 = await 窗口.webContents.executeJavaScript("window.叹生窗口.取配置()", true);
    console.log("调试：窗口配置", 配置);
    console.log("调试：假接口地址", 接口地址);
    const 回 = await 窗口.webContents.executeJavaScript(
      `fetch(${JSON.stringify(接口地址 + "/要你处理")}).then((r) => r.text())`,
      true,
    );
    console.log("调试：页面读 /要你处理", String(回).slice(0, 300));
  }
  // 面板列表是异步扫的，等它好了再刷一遍，免得第一页缺面板。
  await 睡(600);
  await 窗口.webContents.executeJavaScript("window.叹生.刷新()", true);
  await 睡(800);

  for (const 主题 of 主题们) {
    for (const 页面 of 组合) {
      for (const 深浅 of 深浅们) {
        if (只一张 && !(主题 === "Ribbon" && 页面 === "脑壳" && 深浅 === "浅")) continue;
        await 窗口.webContents.executeJavaScript(
          `window.叹生.演示摆好(${JSON.stringify(页面)}, ${JSON.stringify(深浅)}, ${JSON.stringify(主题)})`,
          true,
        );
        const 应有 = 页面们[页面].面板.length;
        await 等面板画好(窗口, 应有);
        const 面板帧们 = 窗口.webContents.mainFrame.frames.filter((帧) => {
          try {
            return decodeURIComponent(帧.url).includes("/面板运行器/index.html");
          } catch {
            return false;
          }
        });
        const 面板文们 = await Promise.all(
          面板帧们.map(async (帧) => {
            try {
              return String(await 帧.executeJavaScript("document.body.innerText", true));
            } catch {
              return "";
            }
          }),
        );
        const 面板出错 = 面板文们.filter((文字) => /读不到|找不到|这一格出错了/.test(文字));
        if (面板出错.length > 0) {
          throw new Error(`${主题} ${页面} ${深浅} 面板里读不到：${面板出错.join("；")}`);
        }
        if (调试) {
          const 帧们 = 窗口.webContents.mainFrame.frames;
          for (const 帧 of 帧们) {
            try {
              const 文字 = await 帧.executeJavaScript(
                "document.body.innerText.replace(/\\s+/g, ' ').slice(0, 180)",
                true,
              );
              console.log(`[帧] ${decodeURIComponent(帧.url).slice(-120)} => ${文字}`);
            } catch (错误) {
              console.log(`[帧] 读不了：${错误?.message ?? 错误}`);
            }
          }
        }
        const 状态 = await 窗口.webContents.executeJavaScript(
          `(() => ({
            面板数: document.querySelectorAll(".面板 iframe").length,
            错误: [...document.querySelectorAll(".面板错误")].filter((项) => !项.hidden).map((项) => 项.innerText),
            缺面板: [...document.querySelectorAll(".面板缺失")].map((项) => 项.innerText),
            主题: document.documentElement.dataset.主题,
            深浅: document.documentElement.dataset.深浅,
            页签: document.querySelectorAll(".页面签 button").length
          }))()`,
          true,
        );
        if (状态.错误.length > 0) {
          throw new Error(`${主题} ${页面} ${深浅} 有面板报错：${状态.错误.join("；")}`);
        }
        if (状态.缺面板.length > 0) {
          throw new Error(`${主题} ${页面} ${深浅} 有面板没装：${状态.缺面板.join("；")}`);
        }
        if (状态.页签 !== 4) throw new Error(`页签应该有 4 个，实际 ${状态.页签}`);
        if (状态.主题 !== 主题) throw new Error(`主题不对：要 ${主题}，实际 ${状态.主题}`);
        if (状态.深浅 !== 深浅) throw new Error(`深浅不对：要 ${深浅}，实际 ${状态.深浅}`);
        if (状态.面板数 !== 应有) {
          throw new Error(`${主题} ${页面} ${深浅} 面板数不对：要 ${应有}，实际 ${状态.面板数}`);
        }
        // 面板第一次出现有 180ms 淡入；等它画完再截，别截到半透明。
        await 睡(320);
        const 图 = await 窗口.webContents.capturePage();
        const 文件名 = 只截12
          ? `12-${主题}-${深浅}.png`
          : process.env.TANSHENG_11D === "1"
            ? `11d-${主题}-${深浅}.png`
            : `11c-${主题}-${页面}-${深浅}.png`;
        fs.writeFileSync(path.join(截图目录, 文件名), 图.toPNG());
        console.log(`截图：${文件名}`);
      }
    }
  }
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
    await 截图全部(窗口, 假接口.地址);
    console.log("截图完成");
  } catch (错误) {
    console.error(`截图失败：${错误?.stack ?? 错误}`);
    退出码 = 1;
  } finally {
    假接口?.关();
  }
  app.exit(退出码);
});
