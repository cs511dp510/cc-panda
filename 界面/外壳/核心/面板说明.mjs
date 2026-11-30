// 面板说明的规矩：什么算合规、面板要的东西有没有在说明里写过。
// 外壳和窗口（主进程扫目录）共用这一份，避免两边标准不一样。


// 可读路径的唯一权威是 界面/面板/可读路径.mjs，外壳、申请检查都 import 它。
import { 可读路径 } from "./可读路径.mjs";
export const 固定可读路径 = new Set(可读路径);

/** 规矩里写的「事件名」是给人看的话，这里翻成接口事件流真正的名字。 */
export const 事件别名 = {
  对话里新的一句: "对话",
  会话换了: "对话换了",
  板块忙闲: "板块状态",
  页面配置被改: "页面",
  新消息进台账: "台账",
  新的申请: "申请",
  待发变了: "待发",
  待办变了: "待办",
  面板多了少了: "面板",
  待装面板变了: "待装面板",
  等审变了: "等审",
};

export const 已知事件 = new Set([
  "台账",
  "对话",
  "对话换了",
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

export function 事件名(名字) {
  const 干净 = typeof 名字 === "string" ? 名字.trim() : "";
  if (!干净) return null;
  if (事件别名[干净]) return 事件别名[干净];
  return 已知事件.has(干净) && !事件别名[干净] ? 干净 : null;
}

export function 是对象(东西) {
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

function 按钮合格(名字, 按钮名单) {
  return typeof 名字 === "string" && Boolean(名字.trim()) && 按钮名单.has(名字.trim());
}

/** 主进程扫目录时用：只做静态检查，不碰面板代码。 */
export function 规整说明(文件夹, 说明, 选项 = {}) {
  const 按钮名单 = 选项.按钮名单 instanceof Set ? 选项.按钮名单 : new Set(选项.按钮们 ?? []);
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
    if (!按钮合格(项, 按钮名单)) 问题.push(`「按钮」不在接口白名单里：${String(项)}`);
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

function 展开板块(文本, 板块) {
  return String(文本 ?? "").replaceAll("{板块}", 板块 ?? "");
}

function 参数匹配(声明值, 请求值) {
  if (声明值.endsWith("*")) return 请求值.startsWith(声明值.slice(0, -1));
  return 声明值 === 请求值;
}

/** 面板发来的请求，是否在它自己写的说明里声明过。 */
export function 路径在声明里(请求, 声明, 板块) {
  if (typeof 请求 !== "string" || typeof 声明 !== "string") return false;
  const 实际 = 展开板块(请求, 板块);
  const 模板 = 展开板块(声明, 板块);
  if (模板.endsWith("*")) return 实际.startsWith(模板.slice(0, -1));

  let 请求网址;
  let 声明网址;
  try {
    请求网址 = new URL(实际, "http://叹生");
    声明网址 = new URL(模板, "http://叹生");
  } catch {
    return false;
  }
  let 请求路径 = 请求网址.pathname;
  let 声明路径 = 声明网址.pathname;
  try {
    请求路径 = decodeURIComponent(请求网址.pathname);
    声明路径 = decodeURIComponent(声明网址.pathname);
  } catch {
    // 编码坏了就用原样比。
  }
  if (请求路径 !== 声明路径) return false;
  if (声明网址.searchParams.size === 0) return true;
  for (const [键, 值] of 声明网址.searchParams) {
    const 请求值 = 请求网址.searchParams.get(键);
    if (请求值 === null) return false;
    if (!参数匹配(值, 请求值)) return false;
  }
  return true;
}

export function 路径在说明里(请求, 读列表, 板块) {
  return (Array.isArray(读列表) ? 读列表 : []).some((声明) =>
    路径在声明里(请求, 声明, 板块),
  );
}
