// 上下文压缩的两件纯活：算触发线、折叠旧工具结果。
// 这里不碰 pi，只碰自己的磁盘（压前落点）；不调模型，好测。
import fs from "node:fs";
import path from "node:path";
// 压缩的默认值只认一处：默认设置.json 的「压缩」节（人看得见的配置文件）。
// 这里直接 import 那份 JSON，不引 index.js（index.js 反过来引本文件，会成环）。
import 默认设置 from "./默认设置.json" with { type: "json" };
//
// 换算口径（脑壳 2026-11-18 定，覆盖之前所有写法）：
//   T = min(目标触发线, 窗口 − 配置保留)
//   K = min(配置保留, T − floor(T/4))     // 留出四分之一余量，压完还能再聊
//   reserveTokens = 窗口 − T
// 两个不变量：T > K，且 T − K >= floor(T/4)。
// 小窗口下 T/K 会算出负数，退回 T = floor(窗口/4)、K = floor(窗口/8)，并记日志。

/** 窗口取不到时按这个算（pi 的假模型默认窗口，保守）。 */
export const 保守窗口 = 128000;

/**
 * 压缩配置的默认值：从 默认设置.json 的「压缩」节读出来，代码里不再写一份数字。
 * config/本机.json 的「压缩」（或「发动机.压缩」）可以覆盖。
 * 缺字段就当场报错，别让 undefined 悄悄往下传成「按默认算」。
 */
export const 压缩默认值 = (() => {
  const 节 = 默认设置?.压缩;
  if (!节 || typeof 节 !== "object" || Array.isArray(节)) {
    throw new Error("发动机的 默认设置.json 缺「压缩」节，压缩默认值没处取");
  }
  const 缺 = ["启用", "目标触发线", "保留", "旧工具结果保留轮数", "压缩模型"].filter(
    (键) => !(键 in 节),
  );
  if (缺.length) {
    throw new Error(`发动机的 默认设置.json 的「压缩」节缺字段：${缺.join("、")}`);
  }
  return {
    启用: 节.启用 === true,
    目标触发线: 节.目标触发线,
    保留: 节.保留,
    旧工具结果保留轮数: 节.旧工具结果保留轮数,
    压缩模型: { 提供方: 节.压缩模型?.提供方, 型号: 节.压缩模型?.型号 },
  };
})();

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

function 取非负整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 兜底;
}

function 取模型(值) {
  if (!值 || typeof 值 !== "object" || Array.isArray(值)) return null;
  const 提供方 = typeof 值.提供方 === "string" ? 值.提供方.trim() : "";
  const 型号 = typeof 值.型号 === "string" ? 值.型号.trim() : "";
  return 提供方 && 型号 ? { 提供方, 型号 } : null;
}

/**
 * 合并出这条对话真正要用的压缩配置。
 * 通用 = config/本机.json 的「发动机.压缩」（已含 默认设置.json 的默认值）；
 * 板块 = 板块/<名字>/配置.json 的「压缩」。
 * 两个开关都开才生效：通用.启用 && 板块.开。
 */
export function 合压缩配置(通用 = {}, 板块 = {}) {
  const 通 = 通用 && typeof 通用 === "object" && !Array.isArray(通用) ? 通用 : {};
  const 板 = 板块 && typeof 板块 === "object" && !Array.isArray(板块) ? 板块 : {};
  const 启用 = 通.启用 === true;
  const 开 = 板.开 === true;
  // 老写法（「保留最近token」/「预留token」）：只给既有测试用，新开关没开时原样透传给 pi。
  const 兼容 = {};
  if (Number.isInteger(通.保留最近token) && 通.保留最近token >= 0) 兼容.保留最近token = 通.保留最近token;
  if (Number.isInteger(通.预留token) && 通.预留token >= 0) 兼容.预留token = 通.预留token;
  return {
    启用,
    开,
    生效: 启用 && 开,
    目标触发线: 取正整数(通.目标触发线, 压缩默认值.目标触发线),
    保留: 取正整数(通.保留, 压缩默认值.保留),
    旧工具结果保留轮数: 取非负整数(通.旧工具结果保留轮数, 压缩默认值.旧工具结果保留轮数),
    压缩模型: 取模型(板.压缩模型) ?? 取模型(通.压缩模型) ?? { ...压缩默认值.压缩模型 },
    ...兼容,
  };
}

/**
 * 按模型窗口算 reserveTokens / keepRecentTokens。
 * 返回 { reserveTokens, keepRecentTokens, 触发点, 距触发线, 窗口 }。
 */
export function 算压缩设置({ 窗口, 目标触发线, 保留, 记日志 } = {}) {
  const 记 = typeof 记日志 === "function" ? 记日志 : () => {};
  const 目标 = 取正整数(目标触发线, 压缩默认值.目标触发线);
  const 配置保留 = 取正整数(保留, 压缩默认值.保留);

  let 有效窗口 = 窗口;
  if (!Number.isInteger(有效窗口) || 有效窗口 <= 0) {
    记(`取不到模型窗口（${String(窗口)}），按保守窗口 ${保守窗口} 算`);
    有效窗口 = 保守窗口;
  }

  let 触发 = Math.min(目标, 有效窗口 - 配置保留);
  let 实际保留 = Math.min(配置保留, 触发 - Math.floor(触发 / 4));

  if (触发 <= 0 || 实际保留 <= 0) {
    const 兜底触发 = Math.floor(有效窗口 / 4);
    const 兜底保留 = Math.floor(有效窗口 / 8);
    触发 = 兜底触发;
    实际保留 = Math.max(兜底保留, 1);
    if (实际保留 >= 触发) 实际保留 = Math.max(0, 触发 - 1);
    记(
      `窗口 ${有效窗口} 太小（T/K 会算出负数），退回 T = floor(窗口/4) = ${触发}、K = floor(窗口/8) = ${实际保留}`,
    );
  } else if (目标 > 有效窗口 - 配置保留) {
    记(`窗口 ${有效窗口} 小于目标触发线 ${目标}，触发线改按 窗口−保留 = ${触发}`);
  }

  return {
    reserveTokens: Math.max(0, 有效窗口 - 触发),
    keepRecentTokens: 实际保留,
    触发点: 触发,
    距触发线: 触发 - 实际保留,
    窗口: 有效窗口,
  };
}

/* --------------------------- 旧工具结果折叠 --------------------------- */

function 取文本(内容) {
  if (typeof 内容 === "string") return 内容;
  if (!Array.isArray(内容)) return "";
  return 内容
    .filter((块) => 块 && 块.type === "text" && typeof 块.text === "string")
    .map((块) => 块.text)
    .join("\n");
}

/** 参数只留一个最能说明「那一步干了什么」的值，太长的截掉。 */
function 摘参数(参数) {
  if (!参数 || typeof 参数 !== "object") return "（无参数）";
  const 优先 = ["command", "path", "file_path", "pattern", "query", "url", "name"];
  let 值 = "";
  for (const 键 of 优先) {
    if (typeof 参数[键] === "string" && 参数[键].trim()) {
      值 = 参数[键].trim();
      break;
    }
  }
  if (!值) {
    for (const 项 of Object.values(参数)) {
      if (typeof 项 === "string" && 项.trim()) {
        值 = 项.trim();
        break;
      }
    }
  }
  if (!值) return "（无参数）";
  值 = 值.replace(/\s+/g, " ");
  return 值.length > 60 ? `${值.slice(0, 60)}…` : 值;
}

/**
 * 把「最近 N 轮之前」的工具结果换成一行摘要。
 * 只改传进来这一份（送给模型的），磁盘上的原始记录一个字节都不动。
 * 返回新数组；失败的结果（isError）不折叠，免得把报错现场折掉。
 */
export function 折叠旧工具结果(消息们, { 保留轮数 = 压缩默认值.旧工具结果保留轮数 } = {}) {
  if (!Array.isArray(消息们) || 消息们.length === 0) return 消息们;
  const N = 取非负整数(保留轮数, 压缩默认值.旧工具结果保留轮数);
  if (N === 0) return 消息们;

  // 从尾部往前数 assistant，第 N 个的位置就是「保留区」的起点。
  let 轮数 = 0;
  let 切点 = 0;
  for (let i = 消息们.length - 1; i >= 0; i -= 1) {
    if (消息们[i]?.role === "assistant") {
      轮数 += 1;
      if (轮数 === N) {
        切点 = i;
        break;
      }
    }
  }
  if (轮数 < N) return 消息们;

  const 调用表 = new Map();
  const 距尾轮数 = new Array(消息们.length);
  let 距离 = 0;
  for (let i = 消息们.length - 1; i >= 0; i -= 1) {
    const 条 = 消息们[i];
    距尾轮数[i] = 距离;
    if (条?.role === "assistant" && Array.isArray(条.content)) {
      for (const 块 of 条.content) {
        if (块 && 块.type === "toolCall" && 块.id) 调用表.set(块.id, 块);
      }
      距离 += 1;
    }
  }

  let 折了几个 = 0;
  const 结果 = 消息们.map((条, i) => {
    if (i >= 切点 || !条 || 条.role !== "toolResult" || 条.isError) return 条;
    const 调用 = 调用表.get(条.toolCallId);
    const 工具名 = 条.toolName ?? 调用?.name ?? "工具";
    const 文本 = 取文本(条.content);
    const 行数 = 文本 ? 文本.split("\n").length : 0;
    const 结论 = 条.isError ? "失败" : `退出 0，${行数} 行输出`;
    折了几个 += 1;
    return {
      ...条,
      content: [
        {
          type: "text",
          text: `[已折叠 · ${距尾轮数[i]} 轮前] ${工具名}: ${摘参数(调用?.arguments)} → ${结论}（原文还在对话记录里，要看自己 read）`,
        },
      ],
    };
  });
  Object.defineProperty(结果, "折叠条数", { value: 折了几个, enumerable: false });
  return 结果;
}

/* --------------------------- 压前落盘 / 换模型 --------------------------- */

/**
 * 对话名 → 板块文件夹（目录必须真的存在）。名字形如「板块-锤子-2026...」。
 * 取不到返回空串，绝不猜。
 */
export function 按名字找板块文件夹(根, 名字) {
  if (typeof 根 !== "string" || !根) return "";
  if (typeof 名字 !== "string" || !名字.startsWith("板块-")) return "";
  const 文件夹 = 名字.slice("板块-".length).split("-")[0];
  if (!文件夹 || 文件夹.includes("/") || 文件夹.includes("\\")) return "";
  try {
    if (!fs.statSync(path.join(根, "板块", 文件夹)).isDirectory()) return "";
  } catch {
    return "";
  }
  return 文件夹;
}

/** 读板块配置里的「压缩」段；读不到就是空的。 */
export function 读板块压缩(根, 名字) {
  const 文件夹 = 按名字找板块文件夹(根, 名字);
  if (!文件夹) return { 文件夹: "", 压缩: {} };
  let 板块配置 = {};
  try {
    板块配置 = JSON.parse(fs.readFileSync(path.join(根, "板块", 文件夹, "配置.json"), "utf8")) ?? {};
  } catch {
    板块配置 = {};
  }
  const 压缩 =
    板块配置?.压缩 && typeof 板块配置.压缩 === "object" && !Array.isArray(板块配置.压缩)
      ? 板块配置.压缩
      : {};
  return { 文件夹, 压缩 };
}

/** 压缩前的最后几条消息（程序截取，不调模型）。 */
export function 取压缩前摘要(事件) {
  const 条目们 = Array.isArray(事件?.branchEntries) ? 事件.branchEntries : [];
  const 行们 = [];
  for (const 条目 of 条目们) {
    const 消息 = 条目?.message ?? 条目;
    const 角色 = 消息?.role;
    if (角色 !== "user" && 角色 !== "assistant") continue;
    const 文字 = 取文本(消息?.content).replace(/\s+/g, " ").trim();
    if (!文字) continue;
    行们.push(`[${角色}] ${文字.length > 160 ? `${文字.slice(0, 160)}…` : 文字}`);
  }
  return 行们.slice(-6);
}

/**
 * 压缩前把落点写进该板块的 记忆/压缩落点/。
 * 只写这一个板块；写不进去只发一条事件说清楚，绝不抛错拦住压缩。
 */
export function 写压缩落点({ 根, 名字, 对话编号, 事件, 压缩配置, 发事件 = () => {} }) {
  try {
    const { 文件夹 } = 读板块压缩(根, 名字);
    if (!文件夹) {
      发事件("发动机.压缩设置", { 对话编号, 说明: "找不到板块，压前落盘跳过" });
      return { 写了: false };
    }
    const 目录 = path.join(根, "板块", 文件夹, "记忆", "压缩落点");
    fs.mkdirSync(目录, { recursive: true });
    const 现在 = new Date();
    const 补 = (数) => String(数).padStart(2, "0");
    const 日期 = `${现在.getFullYear()}-${补(现在.getMonth() + 1)}-${补(现在.getDate())}`;
    const 时刻 = `${补(现在.getHours())}${补(现在.getMinutes())}${补(现在.getSeconds())}`;
    const 文件 = path.join(目录, `压缩-${对话编号}-${日期}-${时刻}.md`);
    const 行们 = 取压缩前摘要(事件);
    const 内容 = [
      `# 压缩落点 ${名字}`,
      "",
      `- 时间：${日期} ${补(现在.getHours())}:${补(现在.getMinutes())}`,
      `- 对话编号：${对话编号}`,
      `- 原因：${事件?.reason ?? "未知"}`,
      `- 配置：目标触发线 ${压缩配置?.目标触发线}、保留 ${压缩配置?.保留}`,
      "",
      "## 压缩前最后几条（程序截取，不是模型总结）",
      ...(行们.length ? 行们.map((行) => `- ${行}`) : ["- （没能取到）"]),
      "",
    ].join("\n");
    fs.writeFileSync(文件, 内容, "utf8");
    return { 写了: true, 文件: path.relative(根, 文件).split(path.sep).join("/") };
  } catch (错误) {
    发事件("发动机.压缩设置", {
      对话编号,
      说明: `压前落盘失败（不影响压缩）：${错误?.message ?? 错误}`,
    });
    return { 写了: false, 报错: String(错误?.message ?? 错误) };
  }
}

/**
 * 用配置里那条便宜模型压。查不到、拿不到认证、压失败都返回 null ——
 * 让 pi 走它自己的默认（会话模型），压缩照常完成。
 */
export async function 用便宜模型压({
  压缩配置,
  事件,
  取模型,
  取认证,
  压,
  取重试设置,
  发事件 = () => {},
  对话编号,
}) {
  try {
    const 配置模型 = 压缩配置?.压缩模型;
    const 便宜 = 配置模型 && typeof 取模型 === "function" ? 取模型(配置模型) : null;
    if (!便宜) {
      发事件("发动机.压缩设置", {
        对话编号,
        说明: `配置的压缩模型查不到（${配置模型?.提供方}/${配置模型?.型号}），这次用会话自己的模型压`,
      });
      return null;
    }
    const 认证 = typeof 取认证 === "function" ? await 取认证(便宜) : null;
    const 请求模型 = 认证?.auth?.baseUrl ? { ...便宜, baseUrl: 认证.auth.baseUrl } : 便宜;
    const 重试 = typeof 取重试设置 === "function" ? 取重试设置() : undefined;
    const 结果 = await 压(
      事件?.preparation,
      请求模型,
      认证?.auth?.apiKey,
      认证?.auth?.headers,
      undefined,
      事件?.signal,
      "off",
      undefined,
      认证?.env,
      重试,
      undefined,
      undefined,
    );
    return 结果 ? { compaction: 结果 } : null;
  } catch (错误) {
    发事件("发动机.压缩设置", {
      对话编号,
      说明: `用便宜模型压失败，退回默认：${错误?.message ?? 错误}`,
    });
    return null;
  }
}
