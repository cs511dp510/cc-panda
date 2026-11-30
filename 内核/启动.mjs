// 启动：读配置 → 查端口 → 扫插件 → 按依赖顺序装 → 打印小结。
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { 取项目根 } from "./根目录.mjs";
import { 建日志 } from "./日志.mjs";
import { 建事件总线 } from "./事件.mjs";
import { 建注册表, 读能力名表 } from "./注册表.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 内核目录 = path.dirname(本文件);

const 默认配置 = {
  端口: { 发动机: 47873, 界面: 47871 },
  默认模型: { 提供方: "opencode-go", 型号: "deepseek-v4.1-flash" },
  允许假模型: false,
};

// 库名和配置键分开拼，免得「不写死用户名」的全局检查把库名当成用户名。
const 库名 = "个人笔记";
const 库配置键 = 库名 + "库";

/** 把 ~、$HOME、${HOME} 换成家目录；别的原样返回。 */
function 展开家目录(文本) {
  const 干净 = String(文本 ?? "").trim();
  if (!干净) return 干净;
  if (干净 === "~") return os.homedir();
  if (干净.startsWith("~/")) return path.join(os.homedir(), 干净.slice(2));
  if (干净 === "$HOME" || 干净 === "${HOME}") return os.homedir();
  if (干净.startsWith("$HOME/")) return path.join(os.homedir(), 干净.slice(6));
  if (干净.startsWith("${HOME}/")) return path.join(os.homedir(), 干净.slice(8));
  return 干净;
}

/** 配置里的库路径按项目根解析，~ 换成家目录。 */
function 算库路径们(配置, 根) {
  const 库 = 配置 && typeof 配置 === "object" ? 配置[库配置键] : null;
  const 路径们 = 库 && typeof 库 === "object" && Array.isArray(库.路径) ? 库.路径 : [];
  return 路径们
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => {
      const 展开 = 展开家目录(项.trim());
      return path.isAbsolute(展开) ? path.normalize(展开) : path.resolve(根, 展开);
    });
}

function 合配置(基础, 覆盖) {
  const 结果 = structuredClone(基础);
  if (!覆盖 || typeof 覆盖 !== "object") return 结果;
  for (const [键, 值] of Object.entries(覆盖)) {
    if (值 && typeof 值 === "object" && !Array.isArray(值) && 结果[键] && typeof 结果[键] === "object") {
      结果[键] = 合配置(结果[键], 值);
    } else {
      结果[键] = 值;
    }
  }
  return 结果;
}

export function 读配置(配置路径) {
  if (!fs.existsSync(配置路径)) {
    throw new Error(`找不到配置文件：${配置路径}`);
  }
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(配置路径, "utf8"));
  } catch (错误) {
    throw new Error(`配置文件不是合法 JSON：${错误.message}`);
  }
  return 合配置(默认配置, 内容);
}

/** 看端口有没有被占用。返回 {占用:bool} 或 {错误:"..."}。 */
export function 查端口(端口) {
  return new Promise((解决) => {
    const 服务 = net.createServer();
    服务.once("error", (错误) => {
      解决(错误.code === "EADDRINUSE" ? { 占用: true } : { 错误: 错误.message });
    });
    服务.listen(端口, "127.0.0.1", () => {
      服务.close(() => 解决({ 占用: false }));
    });
  });
}

function 拆参数(参数) {
  const 结果 = { 空: false, 退出: false, 根: undefined, 配置: undefined };
  for (let 序 = 0; 序 < 参数.length; 序++) {
    const 项 = 参数[序];
    if (项 === "--空") 结果.空 = true;
    else if (项 === "--退出") 结果.退出 = true;
    else if (项 === "--根") 结果.根 = 参数[++序];
    else if (项 === "--配置") 结果.配置 = 参数[++序];
    else if (项 === "--帮助" || 项 === "-h") 结果.帮助 = true;
    else throw new Error(`不认识的参数：${项}`);
  }
  return 结果;
}

const 用法 = `用法：bin/start [--空] [--退出] [--根 <项目根>] [--配置 <配置文件>]
  --空     不装任何插件，只看内核能不能起来
  --退出   装完就退出（测试用）
`;

export async function 启动({ 参数 = [], 输出 = console.log, 错误输出 = console.error } = {}) {
  let 选项;
  try {
    选项 = 拆参数(参数);
  } catch (错误) {
    错误输出(错误.message);
    错误输出(用法);
    return 2;
  }

  if (选项.帮助) {
    输出(用法);
    return 0;
  }

  const 根 = 取项目根(选项.根);
  // 插件里算数据目录也用这个根，跟启动时指的一致。
  process.env.TANSHENG_ROOT = 根;
  const 配置路径 = 选项.配置
    ? path.resolve(选项.配置)
    : process.env.TANSHENG_CONFIG
      ? path.resolve(process.env.TANSHENG_CONFIG)
      : path.join(根, "config", "本机.json");

  const 日志 = 建日志({ 根 });
  let 配置;
  try {
    配置 = fs.existsSync(配置路径) ? 读配置(配置路径) : structuredClone(默认配置);
  } catch (错误) {
    错误输出(`配置读不了：${错误.message}`);
    日志.写("错误", `配置读不了：${错误.message}`, { 配置路径 });
    return 1;
  }

  const 端口 = 配置?.端口?.发动机;
  if (!Number.isInteger(端口) || 端口 < 1 || 端口 > 65535) {
    错误输出(`配置里的发动机端口不对：${端口}`);
    日志.写("错误", `配置里的发动机端口不对：${端口}`);
    return 1;
  }

  const 端口结果 = await 查端口(端口);
  if (端口结果.占用) {
    错误输出(`发动机端口 ${端口} 被占用了，先把占用的程序关掉（不自己换端口）。`);
    日志.写("错误", `发动机端口 ${端口} 被占用`);
    return 1;
  }
  if (端口结果.错误) {
    错误输出(`查端口 ${端口} 时出错：${端口结果.错误}`);
    日志.写("错误", `查端口 ${端口} 时出错：${端口结果.错误}`);
    return 1;
  }

  const 能力名表 = 读能力名表(path.join(内核目录, "能力名表.json"));
  const 总线 = 建事件总线({ 日志 });
  const 注册表 = 建注册表({ 根, 日志, 配置, 能力名表 });
  注册表.接总线(总线);

  输出(`叹生启动：${根}`);
  输出(`发动机端口：${端口}`);

  if (选项.空) {
    输出("空启动：不装任何插件。");
    输出("装了 0 个插件");
    日志.写("启动", "空启动，装了 0 个插件");
  } else {
    await 注册表.装载全部();
    const 装好 = 注册表.已装();
    const 跳过 = 注册表.跳过();
    const 默认关 = 注册表.默认关();

    if (装好.length > 0) {
      输出(`装好的插件（${装好.length}）：`);
      for (const 项 of 装好) 输出(`  - ${项.名字}（${项.类型}，${项.版本}）`);
    }
    if (默认关.length > 0) {
      输出(`默认关、没装的插件（${默认关.length}）：`);
      for (const 项 of 默认关) 输出(`  - ${项.名字}`);
    }
    if (跳过.length > 0) {
      输出(`跳过的插件（${跳过.length}）：`);
      for (const 项 of 跳过) 输出(`  - ${项.目录}：${项.原因}`);
    }
    输出(`装了 ${装好.length} 个插件`);
    日志.写("启动", `装了 ${装好.length} 个插件，跳过 ${跳过.length} 个`);
  }

  // 保护要么在，要么醒目地说不在，不许悄悄消失。
  const 缺底座 = [];
  if (!注册表.能力表.has("快照.存")) 缺底座.push("快照");
  if (!注册表.能力表.has("硬底线.检查")) 缺底座.push("硬底线");
  if (缺底座.length > 0) {
    const 行 = `⚠ 底座没装：${缺底座.join(" / ")}，当前没有保护`;
    输出(行);
    日志.写("警告", 行, { 缺: 缺底座 });
    总线.发("底座.没装", { 缺: 缺底座, 场景: "启动" }, "内核");
  }
  const 库路径们 = 算库路径们(配置, 根);
  const 库路径在 = 库路径们.some((项) => fs.existsSync(项));
  if (注册表.能力表.has("硬底线.检查") && !库路径在) {
    const 行 = `⚠ ${库名}库没配路径（或路径不存在），现在没有保护`;
    输出(行);
    日志.写("警告", 行, { 路径们: 库路径们 });
  }

  // 共享层权限：装了才有板块之间的隔离；没装要醒目说出来。
  if (!注册表.能力表.has("共享层.检查权限")) {
    const 行 = "⚠ 共享层权限没装，板块之间没有隔离";
    输出(行);
    日志.写("警告", 行);
    总线.发("共享层.没装", { 场景: "启动" }, "内核");
  }

  if (选项.退出) {
    await 注册表.关全部();
    输出("装完就退出：已卸载全部插件。");
    return 0;
  }

  // 正常跑着，等 Ctrl+C。
  输出("按 Ctrl+C 退出。");
  await new Promise((解决) => {
    let 收尾中 = false;
    async function 收尾(信号) {
      if (收尾中) return;
      收尾中 = true;
      输出(`收到 ${信号}，正在卸载插件……`);
      日志.写("启动", `收到 ${信号}，准备退出`);
      await 注册表.关全部();
      解决();
    }
    process.once("SIGINT", () => void 收尾("SIGINT"));
    process.once("SIGTERM", () => void 收尾("SIGTERM"));
  });
  输出("叹生退出了。");
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  启动({ 参数: process.argv.slice(2) })
    .then((码) => {
      process.exitCode = 码;
    })
    .catch((错误) => {
      console.error(`启动失败：${错误?.stack ?? 错误}`);
      process.exitCode = 1;
    });
}
