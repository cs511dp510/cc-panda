// 待装面板检查：说明合不合界面规矩、按钮是不是白名单里的、代码里有没有网址、
// 自带的假数据能不能真的把面板画出来。只读文件，不挪不删。
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { 造假工具, 造记录, 装假页面 } from "./假页面.mjs";

// 可读路径的唯一权威：跟外壳 import 同一份（界面/外壳/核心/可读路径.mjs）。
// 测试的临时根里没有 界面/ 目录，读不到就退回下面这份内置表（跟文件内容一致，
// 测试里有一条断言两边相等，所以不存在「各算各的」）。
const 内置可读路径 = [
  "/板块",
  "/台账",
  "/消息",
  "/待办",
  "/待发",
  "/能力更新",
  "/最近定了什么",
  "/要你处理",
  "/派活进度",
  "/页面",
  "/可选模型",
  "/状态",
  "/等审截图",
  "/待装面板",
];

let 可读路径 = 内置可读路径;
try {
  const 模块 = await import("../../界面/外壳/核心/可读路径.mjs");
  if (Array.isArray(模块?.可读路径) && 模块.可读路径.length > 0) 可读路径 = 模块.可读路径;
} catch {
  // 临时根里没有 界面/ 目录，用内置的。
}

const 代码后缀 = new Set([".js", ".mjs", ".cjs", ".html", ".css"]);

const 网址规则 = /(?:https?|wss?|ftp):\/\//i;
const 联网接口规则 =
  /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\s*\(/;

export const 固定可读路径 = new Set(可读路径);

const 事件别名 = {
  对话里新的一句: "对话",
  板块忙闲: "板块状态",
  页面配置被改: "页面",
  新消息进台账: "台账",
  新的申请: "申请",
  待发变了: "待发",
  待办变了: "待办",
  面板多了少了: "面板",
  待装面板变了: "待装面板",
};

const 已知事件 = new Set([
  "台账",
  "对话",
  "页面",
  "申请",
  "待发",
  "待办",
  "板块状态",
  "面板",
  "待装面板",
  "重置",
  ...Object.keys(事件别名),
]);

function 事件名(名字) {
  const 干净 = typeof 名字 === "string" ? 名字.trim() : "";
  if (!干净) return null;
  if (事件别名[干净]) return 事件别名[干净];
  return 已知事件.has(干净) && !事件别名[干净] ? 干净 : null;
}

function 是对象(东西) {
  return Boolean(东西) && typeof 东西 === "object" && !Array.isArray(东西);
}

function 是安全相对路径(路径) {
  if (typeof 路径 !== "string" || !路径.trim()) return false;
  const 干净 = 路径.trim().replace(/\\/g, "/");
  if (干净.startsWith("/") || 干净.startsWith("~") || /^[A-Za-z]:\//.test(干净)) return false;
  if (干净.includes("\0") || 干净.includes("://")) return false;
  const 段们 = 干净.split("/");
  return !段们.some((段) => 段 === ".." || 段 === "");
}

function 读路径合格(声明) {
  if (typeof 声明 !== "string") return false;
  const 原文 = 声明.trim();
  if (!原文.startsWith("/") || 原文.includes("://") || 原文.includes("\0")) return false;
  if (原文.length > 500) return false;

  let 网址;
  try {
    网址 = new URL(原文, "http://叹生");
  } catch {
    return false;
  }
  let 路径;
  try {
    路径 = decodeURIComponent(网址.pathname);
  } catch {
    路径 = 网址.pathname;
  }

  if (路径 === "/文件" || 路径 === "/目录") {
    const 文件路径 = 网址.searchParams.get("路径");
    if (!文件路径) return false;
    const 允许前缀 = ["板块/", "共享/", "宪法/"];
    const 去掉星 = 文件路径.endsWith("*") ? 文件路径.slice(0, -1) : 文件路径;
    const 检查用 = 去掉星.replaceAll("{板块}", "板块");
    if (检查用.includes("..") || 检查用.startsWith("~") || 检查用.startsWith("/")) return false;
    if (检查用.includes("\0")) return false;
    return 允许前缀.some((前缀) => 检查用.startsWith(前缀));
  }

  if (路径.startsWith("/对话/") || 路径.startsWith("/页面/")) {
    const 名字 = 路径.slice(路径.indexOf("/", 1) + 1);
    if (名字 === "{板块}") return true;
    return Boolean(名字) && !名字.includes("/") && !名字.includes("..");
  }

  if (固定可读路径.has(路径)) return true;
  return false;
}

function 检查面板说明(文件夹, 说明, 按钮名单) {
  const 问题 = [];
  if (!是对象(说明)) {
    return { 合格: false, 问题: ["面板.json 不是一个 JSON 对象"], 说明: null };
  }

  const 类型 = typeof 文件夹 === "string" ? 文件夹.trim() : "";
  if (!类型 || 类型.startsWith(".") || 类型.startsWith("_")) 问题.push("文件夹名不能当面板类型");

  const 名字 =
    typeof 说明.名字 === "string" && 说明.名字.trim() ? 说明.名字.trim() : 类型;
  if (!名字) 问题.push("缺「名字」");

  const 入口 = typeof 说明.入口 === "string" ? 说明.入口.trim() : "";
  if (!是安全相对路径(入口)) 问题.push("「入口」要写面板文件夹里的相对路径");

  const 点开 = typeof 说明.点开 === "string" ? 说明.点开.trim() : "";
  if (点开 && !是安全相对路径(点开)) 问题.push("「点开」要写面板文件夹里的相对路径");

  const 读 = Array.isArray(说明.读) ? 说明.读 : [];
  if (说明.读 !== undefined && !Array.isArray(说明.读)) 问题.push("「读」要是一个数组");
  for (const 项 of 读) {
    if (!读路径合格(项)) 问题.push(`「读」里有不合规的路径：${String(项)}`);
  }

  const 按钮 = Array.isArray(说明.按钮) ? 说明.按钮 : [];
  if (说明.按钮 !== undefined && !Array.isArray(说明.按钮)) 问题.push("「按钮」要是一个数组");
  for (const 项 of 按钮) {
    if (typeof 项 !== "string" || !项.trim() || !按钮名单.has(项.trim())) {
      问题.push(`「按钮」不在接口白名单里：${String(项)}`);
    }
  }

  const 订阅 = Array.isArray(说明.订阅) ? 说明.订阅 : [];
  if (说明.订阅 !== undefined && !Array.isArray(说明.订阅)) 问题.push("「订阅」要是一个数组");
  for (const 项 of 订阅) {
    if (!事件名(项)) 问题.push(`「订阅」里有不认识的事件：${String(项)}`);
  }

  const 设置项 = Array.isArray(说明.设置项) ? 说明.设置项 : [];
  if (说明.设置项 !== undefined && !Array.isArray(说明.设置项)) 问题.push("「设置项」要是一个数组");
  设置项.forEach((项, 序) => {
    if (!是对象(项) || typeof 项.名 !== "string" || !项.名.trim()) {
      问题.push(`「设置项」第 ${序 + 1} 条缺「名」`);
    } else if (!Object.hasOwn(项, "默认")) {
      问题.push(`「设置项」${项.名} 缺「默认」，开关要能回到默认`);
    }
  });

  const 默认大小 = 是对象(说明.默认大小) ? 说明.默认大小 : {};
  const 最小大小 = 是对象(说明.最小大小) ? 说明.最小大小 : {};
  for (const [键, 值] of [["默认大小", 默认大小], ["最小大小", 最小大小]]) {
    for (const 边 of ["宽", "高"]) {
      if (值[边] !== undefined && (!Number.isInteger(值[边]) || 值[边] < 1)) {
        问题.push(`「${键}.${边}」要是正整数`);
      }
    }
  }

  if (问题.length > 0) return { 合格: false, 问题, 说明: null };

  return {
    合格: true,
    问题: [],
    说明: {
      类型,
      名字,
      版本: typeof 说明.版本 === "string" && 说明.版本.trim() ? 说明.版本.trim() : "0.1.0",
      说明: typeof 说明.说明 === "string" ? 说明.说明.trim() : "",
      来源:
        typeof 说明.来源 === "string" && 说明.来源.trim() ? 说明.来源.trim() : "内置",
      入口,
      点开: 点开 || 入口,
      读: [...读],
      按钮: [...按钮],
      订阅: [...订阅],
      默认大小: {
        宽: Number.isInteger(默认大小.宽) ? 默认大小.宽 : 4,
        高: Number.isInteger(默认大小.高) ? 默认大小.高 : 3,
      },
      最小大小: {
        宽: Number.isInteger(最小大小.宽) ? 最小大小.宽 : 2,
        高: Number.isInteger(最小大小.高) ? 最小大小.高 : 2,
      },
      设置项: 设置项.map((项) => ({
        名: 项.名.trim(),
        类型: typeof 项.类型 === "string" ? 项.类型 : "文本",
        默认: 项.默认,
        说明: typeof 项.说明 === "string" ? 项.说明 : "",
      })),
    },
  };
}

export function 是安全面板名(名字) {
  if (typeof 名字 !== "string") return false;
  const 干净 = 名字.trim();
  if (!干净 || 干净 === "." || 干净 === "..") return false;
  if (干净.includes("/") || 干净.includes("\\") || 干净.includes("\0")) return false;
  if (干净.startsWith(".") || 干净.startsWith("_")) return false;
  return true;
}

export function 待装面板目录(根, 名字) {
  if (!是安全面板名(名字)) throw new Error(`面板名字不对：${名字}`);
  return path.join(根, "界面", "待装面板", 名字.trim());
}

export function 读按钮名单(根) {
  try {
    const 内容 = JSON.parse(
      fs.readFileSync(path.join(根, "插件", "界面接口", "按钮白名单.json"), "utf8"),
    );
    return new Set(Object.keys(内容?.按钮 ?? {}));
  } catch {
    return new Set();
  }
}

function 找文件(目录, 结果 = []) {
  let 项们 = [];
  try {
    项们 = fs.readdirSync(目录, { withFileTypes: true });
  } catch {
    return 结果;
  }
  for (const 项 of 项们) {
    if (项.name.startsWith(".")) continue;
    const 位置 = path.join(目录, 项.name);
    if (项.isDirectory()) 找文件(位置, 结果);
    else if (项.isFile() && 代码后缀.has(path.extname(项.name).toLowerCase())) 结果.push(位置);
  }
  return 结果;
}

function 查代码里的网址(目录) {
  const 问题 = [];
  for (const 文件 of 找文件(目录)) {
    const 相对 = path.relative(目录, 文件).split(path.sep).join("/");
    let 文本;
    try {
      文本 = fs.readFileSync(文件, "utf8");
    } catch {
      continue;
    }
    if (网址规则.test(文本)) 问题.push(`${相对} 里写了网址，面板不许联网`);
    if (联网接口规则.test(文本)) 问题.push(`${相对} 里用了联网接口，面板只能走工具.读`);
  }
  return 问题;
}

function 读json(文件) {
  try {
    return JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch {
    return null;
  }
}

async function 用假数据渲染({ 目录, 说明 }) {
  const 假数据文件 = path.join(目录, "假数据.json");
  const 假数据 = 读json(假数据文件);
  if (!假数据 || typeof 假数据 !== "object" || Array.isArray(假数据)) {
    return { 合格: false, 问题: ["缺 假数据.json，或者它不是一个 JSON 对象，没法确认面板画得出来"] };
  }

  const 入口 = path.join(目录, 说明.入口);
  const 设置 = {};
  for (const 项 of 说明.设置项) 设置[项.名] = 项.默认;

  const 页面 = 装假页面();
  try {
    const 记录 = 造记录();
    const 当前 = {
      板块: "检查",
      面板编号: `${说明.类型}-检查`,
      页面的AI: { 口子: "叹生", 板块: "检查" },
      主题: null,
      模式: "格",
      点开参数: {},
    };
    const { 工具 } = 造假工具({ 假数据, 当前, 记录 });
    let 模块;
    try {
      模块 = await import(`${pathToFileURL(入口).href}?检查=${Date.now()}-${Math.random()}`);
    } catch (错误) {
      return { 合格: false, 问题: [`入口加载不了：${错误?.message ?? 错误}`] };
    }
    if (typeof 模块.default !== "function") {
      return { 合格: false, 问题: ["入口没有 export default 一个渲染函数"] };
    }

    let 清理;
    try {
      清理 = await 模块.default(页面.文档.body, 设置, 工具);
    } catch (错误) {
      return { 合格: false, 问题: [`自带的假数据渲染报错：${错误?.message ?? 错误}`] };
    }

    if (页面.文档.body.子们.length === 0 && !页面.文档.body.textContent.trim()) {
      return { 合格: false, 问题: ["自带的假数据什么都没画出来"] };
    }

    if (typeof 清理 === "function") {
      try {
        清理();
      } catch (错误) {
        return { 合格: false, 问题: [`清理函数报错：${错误?.message ?? 错误}`] };
      }
    }
    return { 合格: true, 问题: [] };
  } finally {
    页面.恢复();
  }
}

/**
 * 检查 界面/待装面板/<名字>/。
 * 调用者板块：板块自己提的就要写明来源是这个板块；界面里点「检查」时不用传。
 */
export async function 检查待装面板({ 根, 名字, 调用者板块 } = {}) {
  const 目录 = 待装面板目录(根, 名字);
  let 状态;
  try {
    状态 = fs.statSync(目录);
  } catch {
    return { 合格: false, 问题: [`待装面板里没有这个文件夹：${名字}`], 面板目录: null };
  }
  if (!状态.isDirectory()) {
    return { 合格: false, 问题: [`待装面板里这个不是文件夹：${名字}`], 面板目录: null };
  }

  const 说明原文 = 读json(path.join(目录, "面板.json"));
  if (!说明原文) {
    return { 合格: false, 问题: ["缺 面板.json，或者它不是合法 JSON"], 面板目录: null };
  }

  const 检查 = 检查面板说明(名字.trim(), 说明原文, 读按钮名单(根));
  if (!检查.合格) {
    return { 合格: false, 问题: 检查.问题, 面板目录: null };
  }
  const 说明 = 检查.说明;

  const 问题 = [];
  if (调用者板块) {
    if (说明.来源 === "内置") {
      问题.push("板块提的面板不能写「来源：内置」，要写「板块:<自己>」或「别人:<出处>」");
    } else if (说明.来源.startsWith("板块:")) {
      const 归属 = 说明.来源.slice("板块:".length).trim();
      if (归属 !== 调用者板块) {
        问题.push(`只能提自己的面板：来源写的是「${归属}」，申请的是「${调用者板块}」`);
      }
    }
  }

  if (!fs.existsSync(path.join(目录, 说明.入口))) {
    问题.push(`入口文件不存在：${说明.入口}`);
  }
  if (说明.点开 && 说明.点开 !== 说明.入口 && !fs.existsSync(path.join(目录, 说明.点开))) {
    问题.push(`点开文件不存在：${说明.点开}`);
  }

  问题.push(...查代码里的网址(目录));

  if (问题.length > 0) {
    return { 合格: false, 问题, 面板目录: 目录, 说明 };
  }

  const 渲染 = await 用假数据渲染({ 目录, 说明 });
  if (!渲染.合格) {
    return { 合格: false, 问题: 渲染.问题, 面板目录: 目录, 说明 };
  }

  return { 合格: true, 问题: [], 面板目录: 目录, 说明, 假数据: true };
}

export function 读待装面板记录(目录) {
  return 读json(path.join(目录, "申请记录.json"));
}
