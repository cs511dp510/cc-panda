// 界面接口（公共）：给 界面/ 用的只读数据、按钮白名单、事件流。
// 默认只听 127.0.0.1，可用 config/本机.json 的「界面监听」改（如 0.0.0.0 = 局域网可连、无密码）；接口挂了不影响别的插件。
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  取按钮,
  填按钮参数,
  读json,
  读可读目录,
  读可读文件,
  是对象,
} from "./规则.mjs";

import {
  内容类型 as 静态内容类型,
  文本后缀,
  改写地址,
  解析静态路径,
  造地址表,
} from "./静态.mjs";


const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

const 默认设置 = {
  事件轮询毫秒: 500,
  事件缓存条数: 1000,
  心跳毫秒: 15000,
  单次请求上限字节: 32 * 1024 * 1024,
  对话默认条数: 50,
  消息默认条数: 50,
  片段攒毫秒: 50,
  显示任务池: true,
  显示已结束: false,
  // 一件活干了这么多分钟还没完，面板上就标成「超时」。数可调，不写死在代码里。
  派活超时分钟: 30,
  报动静: false,
  报动静的板块: ["脑壳"],
  首次往前看几小时: 12,
  图片单张上限字节: 2 * 1024 * 1024,
  图片历史总上限字节: 6 * 1024 * 1024,
};

function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

function 读默认设置() {
  let 文本;
  try {
    文本 = fs.readFileSync(path.join(插件目录, "默认设置.json"), "utf8");
  } catch {
    return structuredClone(默认设置);
  }
  const 内容 = JSON.parse(文本);
  if (!是对象(内容)) throw new Error("界面接口的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

function 取非负整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 兜底;
}

function 取开关(值, 兜底) {
  if (值 === undefined || 值 === null) return 兜底;
  return 值 !== false;
}

function 取正数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? 数 : 兜底;
}

/** 板块名单：只留说得清的名字；不是数组就用兜底。 */
function 取名字列表(值, 兜底) {
  if (!Array.isArray(值)) return 兜底;
  return 值
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
}

function 合设置(默认, 覆盖) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.界面接口) ? 源.界面接口 : {};
  const 结果 = { ...默认, ...局部 };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(源, 键)) 结果[键] = 源[键];
  }
  return {
    事件轮询毫秒: 取正整数(结果.事件轮询毫秒, 默认.事件轮询毫秒),
    事件缓存条数: 取正整数(结果.事件缓存条数, 默认.事件缓存条数),
    心跳毫秒: 取正整数(结果.心跳毫秒, 默认.心跳毫秒),
    单次请求上限字节: 取正整数(结果.单次请求上限字节, 默认.单次请求上限字节),
    对话默认条数: 取正整数(结果.对话默认条数, 默认.对话默认条数),
    消息默认条数: 取正整数(结果.消息默认条数, 默认.消息默认条数),
    片段攒毫秒: 取非负整数(结果.片段攒毫秒, 默认.片段攒毫秒),
    显示任务池: 取开关(结果.显示任务池, 默认.显示任务池),
    显示已结束: 取开关(结果.显示已结束, 默认.显示已结束),
    报动静: 取开关(结果.报动静, 默认.报动静),
    报动静的板块: 取名字列表(结果.报动静的板块, 默认.报动静的板块),
    首次往前看几小时: 取正数(结果.首次往前看几小时, 默认.首次往前看几小时),
    图片单张上限字节: 取正整数(结果.图片单张上限字节, 默认.图片单张上限字节),
    图片历史总上限字节: 取正整数(结果.图片历史总上限字节, 默认.图片历史总上限字节),
    // 超时阈值是数字，坏值（0、负数、写错的字）换回 30，不让一句设置把面板颜色弄乱。
    派活超时分钟: 取正数(结果.派活超时分钟, 默认.派活超时分钟),
  };
}

/** 「这一件要做到什么」在列表行上最多几个字；全文不截，留在详情里。 */
const 人话最多字 = 60;

/** 压成一行，超过 人话最多字 就截到 60 字并加省略号（截完一共 60 字，不再多）。 */
function 取人话(文字) {
  const 干净 = String(文字 ?? "").replace(/\s+/g, " ").trim();
  if (干净.length <= 人话最多字) return 干净;
  return `${干净.slice(0, 人话最多字 - 1)}…`;
}

/** 取首句：第一个非空行，到第一个句号/叹号/问号/分号为止（句号留着）。 */
function 取一句(文字) {
  const 文本 = String(文字 ?? "").replace(/\r\n/g, "\n").trim();
  if (!文本) return "";
  const 首行 = 文本.split("\n").map((行) => 行.trim()).find(Boolean) ?? "";
  const 位置 = 首行.search(/[。！？；]/);
  return (位置 < 0 ? 首行 : 首行.slice(0, 位置 + 1)).trim();
}

/** 超时阈值：正数就用，坏值回 30（默认设置里也是 30，两处对得上）。 */
function 取超时分钟(值) {
  return 取正数(值, 30);
}

/**
 * 「已经干了多久」，只认整数分钟。
 * 开始时间认不出（没记、写坏了），或者比「现在」还晚，一律给 null：
 * 不知道就是不知道，不填 0（填 0 会让人当成「刚开始干」）。
 */
function 算已干分钟(开始, 现在毫秒) {
  const 起 = Date.parse(String(开始 ?? ""));
  const 现 = Number(现在毫秒);
  if (!Number.isFinite(起) || !Number.isFinite(现)) return null;
  const 差 = 现 - 起;
  if (差 < 0) return null;
  return Math.floor(差 / 60000);
}

function 补两位(数) {
  return String(数).padStart(2, "0");
}

function 时间文字(值) {
  if (typeof 值 === "number" && Number.isFinite(值)) return new Date(值).toISOString();
  if (typeof 值 === "string" && 值.trim()) {
    const 时间 = Date.parse(值);
    return Number.isFinite(时间) ? new Date(时间).toISOString() : 值;
  }
  return null;
}

/** 给人看的本地时分，形如 14:03。 */
function 本地时分(值) {
  const 时间 = Date.parse(String(值 ?? ""));
  if (!Number.isFinite(时间)) return "--:--";
  const 日期 = new Date(时间);
  return `${补两位(日期.getHours())}:${补两位(日期.getMinutes())}`;
}

/** 把动静包在主人原话前面；两个标记一字不差，面板以后靠它们折叠。 */
function 包上动静(条们, 原话) {
  const 行们 = [`【你上一句之后的动静】（共 ${条们.length} 条）`];
  for (const 条 of 条们) {
    行们.push(
      `- ${本地时分(条?.时间)} · ${条?.来源 ?? ""} · ${条?.谁 ?? ""}：${条?.内容 ?? ""}`,
    );
  }
  行们.push("【主人说】", 原话);
  return 行们.join("\n");
}

function 项目相对(根, 绝对) {
  return path.relative(根, 绝对).split(path.sep).join("/");
}

function 在根里(根, 目标) {
  const 绝对根 = path.resolve(根);
  return 目标 === 绝对根 || 目标.startsWith(绝对根 + path.sep);
}

function 取文字(内容) {
  if (typeof 内容 === "string") return 内容;
  if (Array.isArray(内容)) {
    return 内容
      .filter((块) => 块 && 块.type === "text" && typeof 块.text === "string")
      .map((块) => 块.text)
      .join("\n");
  }
  return "";
}

/** base64 的字节数（约等于解码后的长度）。 */
function 估字节(数据) {
  return Math.floor((String(数据).length * 3) / 4);
}

/**
 * 从一条消息的 content 里取图片块：
 * - 认 {type:"image", data, mimeType}（发动机.规整图片 写的形状）；
 * - 也认 {type:"image", source:{data, mediaType}}（Anthropic 那种）；
 * - 超过单张上限的不把 base64 带回去，只留一个「太大」标记，面板按坏图占位显示。
 * 字段名对齐对话面板现在认的：{数据, 媒体类型}。
 */
function 取图片块(内容, 单张上限字节) {
  if (!Array.isArray(内容)) return [];
  const 结果 = [];
  for (const 块 of 内容) {
    if (!块 || 块.type !== "image") continue;
    const 源 = 是对象(块.source) ? 块.source : 块;
    const 数据原文 = [源.data, 块.data].find((值) => typeof 值 === "string" && 值.trim());
    const 媒体类型 =
      [源.mimeType, 源.mediaType, 块.mimeType, 块.mediaType].find(
        (值) => typeof 值 === "string" && 值.trim(),
      ) ?? "image/png";
    const 数据 = String(数据原文 ?? "")
      .replace(/^data:[^;,]*;base64,/i, "")
      .replace(/\s+/g, "");
    if (!数据) continue;
    const 字节 = 估字节(数据);
    if (Number.isFinite(单张上限字节) && 单张上限字节 > 0 && 字节 > 单张上限字节) {
      结果.push({
        文件名: `图片太大，没带回（约 ${(字节 / 1024 / 1024).toFixed(1)} MB）`,
        太大: true,
        媒体类型,
      });
      continue;
    }
    结果.push({ 数据, 媒体类型 });
  }
  return 结果;
}

/** 历史里图片总量超上限时，从老往新留不下的标记成「没带回」。 */
function 限图片总量(消息们, 总上限字节) {
  if (!Number.isFinite(总上限字节) || 总上限字节 <= 0) return;
  let 剩 = 总上限字节;
  for (let 消 = 消息们.length - 1; 消 >= 0; 消--) {
    const 图们 = 消息们[消].图片;
    if (!Array.isArray(图们)) continue;
    for (let 图 = 图们.length - 1; 图 >= 0; 图--) {
      const 项 = 图们[图];
      if (!项 || typeof 项.数据 !== "string") continue;
      const 字节 = 估字节(项.数据);
      if (字节 > 剩) {
        图们[图] = {
          文件名: `图片太大，没带回（历史图片总量超限，约 ${(字节 / 1024 / 1024).toFixed(1)} MB）`,
          太大: true,
          媒体类型: 项.媒体类型 ?? "image/png",
        };
        continue;
      }
      剩 -= 字节;
    }
  }
}

function 取思考(内容) {
  if (!Array.isArray(内容)) return "";
  return 内容
    .filter((块) => 块 && 块.type === "thinking" && typeof 块.thinking === "string")
    .map((块) => 块.thinking)
    .join("\n")
    .trim();
}

function 角色名(角色) {
  if (角色 === "user") return "用户";
  if (角色 === "assistant") return "板块";
  if (角色 === "toolResult") return "工具";
  if (角色 === "system") return "系统";
  return String(角色 ?? "未知");
}

function 取字段(文本, 名) {
  const 匹配 = new RegExp(`^${名}：(.*)$`, "m").exec(文本 ?? "");
  return 匹配 ? 匹配[1].trim() : "";
}

function 取正文(文本) {
  const 位置 = String(文本 ?? "").indexOf("内容：");
  if (位置 < 0) return "";
  return String(文本).slice(位置 + "内容：".length).replace(/^\r?\n/, "").trim();
}

function 短编号(文本) {
  return crypto.createHash("sha1").update(String(文本 ?? ""), "utf8").digest("hex").slice(0, 10);
}

function 读jsonl(文件) {
  let 文本 = "";
  try {
    文本 = fs.readFileSync(文件, "utf8");
  } catch {
    return [];
  }
  const 行们 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (是对象(条)) 行们.push(条);
    } catch {
      // 坏行跳过，别让一行坏掉整个接口。
    }
  }
  return 行们;
}

/**
 * 读 pi 的对话记录；只要 user / assistant / toolResult 的消息。
 * 给了图片上限（设.图片单张上限字节 > 0）才带图片，不带就把图片块丢掉（最近一句用不到图，别白读几 MB）。
 */
function 读对话记录(根, 记录文件, 条数, 设 = {}) {
  if (typeof 记录文件 !== "string" || !记录文件.trim()) return [];
  const 绝对 = path.isAbsolute(记录文件) ? path.normalize(记录文件) : path.resolve(根, 记录文件);
  if (!在根里(根, 绝对)) return [];
  const 单张上限 = Number.isFinite(设?.图片单张上限字节) ? 设.图片单张上限字节 : 0;
  const 总量上限 = Number.isFinite(设?.图片历史总上限字节) ? 设.图片历史总上限字节 : 0;
  const 消息 = [];
  for (const 条 of 读jsonl(绝对)) {
    if (条.type !== "message") continue;
    const 角色 = 条.message?.role;
    if (!["user", "assistant", "toolResult"].includes(角色)) continue;
    const 文字 = 取文字(条.message?.content);
    const 思考 = 角色 === "assistant" ? 取思考(条.message?.content) : "";
    const 图片 = 单张上限 > 0 ? 取图片块(条.message?.content, 单张上限) : [];
    if (!文字.trim() && !思考 && 图片.length === 0) continue;
    const 一条 = {
      角色: 角色名(角色),
      原文角色: 角色,
      文字,
      思考: 思考 || null,
      思考秒数: Number.isFinite(条.思考秒数) ? 条.思考秒数 : null,
      时间: 时间文字(条.timestamp ?? 条.message?.timestamp),
    };
    if (图片.length > 0) 一条.图片 = 图片;
    消息.push(一条);
  }
  const 结果 = 消息.slice(-Math.max(1, 条数));
  限图片总量(结果, 总量上限);
  return 结果;
}

function 最近一句(根, 记录文件) {
  const 消息 = 读对话记录(根, 记录文件, 50);
  for (let 序 = 消息.length - 1; 序 >= 0; 序--) {
    if (消息[序].原文角色 === "assistant" && 消息[序].文字.trim()) return 消息[序].文字;
  }
  return null;
}

function 非空文字(值) {
  return typeof 值 === "string" && 值 ? 值 : null;
}

/** 台账行 → 每条消息的最终状态。 */
function 算消息状态(行们) {
  const 表 = new Map();
  for (const 行 of 行们) {
    const 编号 = typeof 行.编号 === "string" ? 行.编号 : "";
    if (!编号) continue;
    let 项 = 表.get(编号);
    if (!项) {
      项 = { 字段: {}, 动作们: [], 最后动作: null, 最后时间: null };
      表.set(编号, 项);
    }
    项.动作们.push(行.动作 ?? null);
    for (const 键 of ["谁", "给谁", "类型", "同一件事", "要回执", "回的是", "原因"]) {
      if (项.字段[键] === undefined && 行[键] !== undefined) 项.字段[键] = 行[键];
    }
    if (行.动作) 项.最后动作 = 行.动作;
    if (行.时间) 项.最后时间 = 行.时间;
  }
  return 表;
}

function 列欠账本地(行们, 方向, 名字) {
  const 状态 = 算消息状态(行们);
  const 结果 = [];
  for (const [编号, 项] of 状态) {
    if (!项.动作们.includes("发出")) continue;
    if (项.字段.要回执 !== true) continue;
    if (项.动作们.includes("销账")) continue;
    if (项.字段[方向] !== 名字) continue;
    结果.push({
      消息编号: 编号,
      编号,
      谁: 项.字段.谁 ?? null,
      给谁: 项.字段.给谁 ?? null,
      类型: 项.字段.类型 ?? null,
      同一件事: 项.字段.同一件事 ?? null,
      时间: 项.最后时间,
      要回执: true,
      回的是: 项.字段.回的是 ?? null,
      最后动作: 项.最后动作,
    });
  }
  return 结果;
}

/** 这些状态算还没销账；完成 / 撤了 不算。 */
const 欠账状态们 = new Set(["待领", "在做", "待合", "卡住"]);

/** 任务池里没有消息编号的单子，补进某个板块的欠账。 */
function 列任务欠账(任务们, 方向, 名字) {
  if (!名字) return [];
  const 结果 = [];
  for (const 单 of 任务们) {
    if (单.消息编号) continue;
    if (!欠账状态们.has(单.状态)) continue;
    if (单[方向] !== 名字) continue;
    结果.push({
      消息编号: `任务${单.编号}`,
      编号: 单.编号,
      谁: 非空文字(单.谁派的),
      给谁: 非空文字(单.给谁),
      类型: "派单",
      同一件事: 非空文字(单.同一件事),
      时间: 非空文字(单.时间),
      要回执: true,
      回的是: null,
      最后动作: 单.状态,
    });
  }
  return 结果;
}

/** /消息 的清单：台账状态 + 消息正文 + 任务池里没有消息编号的单子。 */
function 算消息列表({ 行们 = [], 库 = new Map(), 任务们 = [], 条数 = 50 } = {}) {
  const 状态 = 算消息状态(行们);
  const 编号们 = new Set([...状态.keys(), ...库.keys()]);
  const 结果 = [];
  for (const 编号 of 编号们) {
    const 项 = 状态.get(编号);
    const 正文条 = 库.get(编号);
    const 时间 = 正文条?.时间 ?? 项?.最后时间 ?? null;
    结果.push({
      编号,
      时间,
      谁: 正文条?.谁 ?? 项?.字段.谁 ?? null,
      给谁: 正文条?.给谁 ?? 项?.字段.给谁 ?? null,
      类型: 正文条?.类型 ?? 项?.字段.类型 ?? null,
      同一件事: 正文条?.同一件事 ?? 项?.字段.同一件事 ?? null,
      要回执: 正文条?.要回执 ?? 项?.字段.要回执 ?? false,
      回的是: 正文条?.回的是 ?? 项?.字段.回的是 ?? null,
      正文: 正文条?.正文 ?? "",
      状态: 项?.最后动作 ?? "发出",
      原因: 项?.字段.原因 ?? null,
    });
  }
  for (const 单 of 任务们) {
    if (单.消息编号) continue;
    结果.push({
      编号: `任务${单.编号}`,
      时间: 非空文字(单.时间),
      谁: 非空文字(单.谁派的),
      给谁: 非空文字(单.给谁),
      类型: "派单",
      同一件事: 非空文字(单.同一件事),
      要回执: true,
      回的是: null,
      正文: 单.正文 ?? "",
      状态: 单.状态,
      原因: null,
    });
  }
  结果.sort((甲, 乙) => String(乙.时间 ?? "").localeCompare(String(甲.时间 ?? "")));
  return 结果.slice(0, Math.max(1, 条数));
}

/** /台账 的数据：每个板块的欠账，再补上任务池里的单子。 */
async function 算台账数据({
  板块们 = [],
  行们 = [],
  任务们 = [],
  我欠谁 = null,
  谁欠我 = null,
} = {}) {
  const 结果 = [];
  for (const 板块 of 板块们) {
    let 欠 = [];
    let 被欠 = [];
    if (我欠谁) {
      try {
        欠 = await 我欠谁({ 名字: 板块.名字 });
      } catch {
        欠 = 列欠账本地(行们, "给谁", 板块.名字);
      }
    } else {
      欠 = 列欠账本地(行们, "给谁", 板块.名字);
    }
    if (谁欠我) {
      try {
        被欠 = await 谁欠我({ 名字: 板块.名字 });
      } catch {
        被欠 = 列欠账本地(行们, "谁", 板块.名字);
      }
    } else {
      被欠 = 列欠账本地(行们, "谁", 板块.名字);
    }
    const 欠要补 = 列任务欠账(任务们, "给谁", 板块.名字);
    const 被欠要补 = 列任务欠账(任务们, "谁派的", 板块.名字);
    结果.push({
      名字: 板块.名字,
      我欠谁: Array.isArray(欠) ? [...欠, ...欠要补] : 欠,
      谁欠我: Array.isArray(被欠) ? [...被欠, ...被欠要补] : 被欠,
    });
  }
  return { 板块: 结果 };
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 设置 = 合设置(读默认设置(), ctx.配置 ?? {});
  const 范围路径 = path.join(插件目录, "可读范围.json");
  const 白名单路径 = path.join(插件目录, "按钮白名单.json");
  const 可读范围 = 读json(范围路径);
  const 按钮白名单 = 读json(白名单路径);
  const 静态地址表 = 造地址表(根);

  /**
   * 浏览器要的面板列表：跟窗口「面板:列表」一个样子（本机绝对路径不外漏）。
   * 扫面板那套代码在 界面/窗口/ 里，懒加载：没有界面目录的环境（测试、只装插件）
   * 就回一份空的，不让接口起不来。
   */
  let 面板扫描器模块;
  async function 取面板扫描器() {
    if (面板扫描器模块 !== undefined) return 面板扫描器模块;
    try {
      // 带版本号：不然热加载后拿到的还是旧的面板扫描器（白名单改了对不上）。
      面板扫描器模块 = await import(
        `${path.join(根, "界面", "窗口", "面板扫描.mjs")}?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      );
    } catch {
      面板扫描器模块 = null;
    }
    return 面板扫描器模块;
  }

  async function 扫面板列表() {
    const 扫描器 = await 取面板扫描器();
    const 根们 = [path.join(根, "界面", "面板")];
    if (!扫描器) return { 面板: [], 问题: [{ 类型: "面板目录", 原因: "这台机器上没有界面目录" }], 默认页面: {} };
    const 结果 = 扫描器.扫面板({
      根们,
      按钮名单: new Set(Object.keys(按钮白名单?.按钮 ?? {})),
    });
    const 给 = 扫描器.给界面(结果, 扫描器.读默认页面(根们));
    // 浏览器没有 preload，拿不到主进程那份按钮名单；这里一起吐出来，
    // 不然网页端点任何按钮都会被当成「不在白名单」。
    return { ...给, 按钮名单: Object.keys(按钮白名单?.按钮 ?? {}) };
  }

  async function 拿能力(名) {
    try {
      return await ctx.取能力(名);
    } catch {
      return null;
    }
  }

  // 界面接口自己的一个能力：界面上点「划掉」走按钮白名单 → 这里。
  // 只写 data/界面接口/划掉.jsonl，不碰任务池、不碰给主人.md。
  // 自检里那个假 ctx 没有 注册能力，没就不注册，不让它起不来。
  if (typeof ctx.注册能力 === "function") {
    ctx.注册能力("界面接口.划掉", (参数) => 记划掉(参数));
  }

  function 发事件(名, 数据) {
    try {
      ctx.发事件(名, 数据);
    } catch {
      // 接口发事件失败不影响它自己。
    }
  }

  function 记日志(消息, 数据) {
    try {
      console.log(`[界面接口] ${消息}`);
    } catch {
      // 打印失败也不拦。
    }
    发事件("界面接口.日志", { 消息, 数据: 数据 ?? null });
  }

  /** 主人上次对哪个板块说话的时间；一个板块一行。 */
  const 上次说话文件 = path.join(根, "data", "插件", "界面接口", "主人上次说话.json");

  function 读上次说话() {
    try {
      const 内容 = 读json(上次说话文件);
      return 是对象(内容) ? 内容 : {};
    } catch {
      return {};
    }
  }

  function 写上次说话(表) {
    fs.mkdirSync(path.dirname(上次说话文件), { recursive: true });
    const 临时 = `${上次说话文件}.临时-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(临时, `${JSON.stringify(表, null, 2)}\n`, "utf8");
      fs.renameSync(临时, 上次说话文件);
    } catch (错误) {
      try {
        fs.rmSync(临时, { force: true });
      } catch {
        // 临时文件删不掉不影响报原来的错。
      }
      throw 错误;
    }
  }

  function 扫板块文件夹() {
    const 板块根 = path.join(根, "板块");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(板块根, { withFileTypes: true });
    } catch {
      return [];
    }
    return 项们
      .filter((项) => 项.isDirectory() && !项.name.startsWith("_") && !项.name.startsWith("."))
      .map((项) => {
        const 目录 = path.join(板块根, 项.name);
        let 配置 = {};
        try {
          配置 = 读json(path.join(目录, "配置.json"));
        } catch {
          配置 = {};
        }
        let 对话文件 = {};
        try {
          对话文件 = 读json(path.join(目录, ".对话.json"));
        } catch {
          对话文件 = {};
        }
        return {
          名字:
            typeof 配置?.名字 === "string" && 配置.名字.trim()
              ? 配置.名字.trim()
              : 项.name,
          文件夹: 项.name,
          对话编号:
            typeof 对话文件?.对话编号 === "string" && 对话文件.对话编号.trim()
              ? 对话文件.对话编号.trim()
              : null,
          状态: 对话文件?.对话编号 ? "在" : "对话没起来",
        };
      })
      .sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
  }

  async function 读板块列表() {
    const 列表能力 = await 拿能力("板块.列表");
    let 列表;
    if (列表能力) {
      try {
        列表 = await 列表能力({});
      } catch {
        列表 = null;
      }
    }
    if (!Array.isArray(列表)) 列表 = 扫板块文件夹();

    const 结果 = [];
    for (const 项 of 列表) {
      if (!是对象(项) || typeof 项.名字 !== "string") continue;
      const 条目 = {
        名字: 项.名字,
        文件夹: typeof 项.文件夹 === "string" ? 项.文件夹 : 项.名字,
        对话编号: typeof 项.对话编号 === "string" ? 项.对话编号 : null,
        状态: typeof 项.状态 === "string" ? 项.状态 : "未知",
        忙: null,
        占用: "测不出",
        最近一句: null,
      };
      if (条目.对话编号) {
        const 看 = await 拿能力("发动机.看对话");
        if (看) {
          try {
            const 信息 = await 看({ 对话编号: 条目.对话编号 });
            条目.忙 = Boolean(信息?.忙);
            条目.占用 = 信息?.占用 ?? "测不出";
            条目.最近一句 = 最近一句(根, 信息?.记录文件);
            条目.记录文件 = 信息?.记录文件 ?? null;
          } catch (错误) {
            条目.错误 = 错误?.message ?? String(错误);
          }
        }
      }
      结果.push(条目);
    }
    return 结果;
  }

  function 读台账行们() {
    return 读jsonl(path.join(根, "共享", "台账", "消息.jsonl"));
  }

  function 读消息库() {
    const 表 = new Map();
    for (const 条 of 读jsonl(path.join(根, "data", "插件", "交流", "消息.jsonl"))) {
      if (typeof 条.编号 === "string") 表.set(条.编号, 条);
    }
    return 表;
  }

  /** 问任务池要单子；能力没装、报错、开关关着都当没有单子，不报错。 */
  async function 读任务们() {
    if (设置.显示任务池 !== true) return [];
    const 列 = await 拿能力("任务池.列");
    if (!列) return [];
    let 单们;
    try {
      单们 = await 列({ 详细: true });
    } catch {
      return [];
    }
    if (!Array.isArray(单们)) return [];
    const 取文字 = (值) => (typeof 值 === "string" ? 值 : "");
    return 单们
      .filter((单) => 是对象(单) && 取文字(单.编号))
      .map((单) => ({
        编号: 取文字(单.编号),
        消息编号: 取文字(单.消息编号),
        谁派的: 取文字(单.谁派的),
        给谁: 取文字(单.给谁),
        时间: 取文字(单.时间),
        状态: 取文字(单.状态),
        谁在做: 取文字(单.谁在做),
        同一件事: 取文字(单.同一件事),
        正文: 取文字(单.正文),
      }))
      .sort((甲, 乙) => 甲.编号.localeCompare(乙.编号, "zh"));
  }

  async function 读台账数据() {
    const 板块们 = await 读板块列表();
    return 算台账数据({
      板块们,
      行们: 读台账行们(),
      任务们: await 读任务们(),
      我欠谁: await 拿能力("交流.我欠谁"),
      谁欠我: await 拿能力("交流.谁欠我"),
    });
  }

  async function 读消息(条数) {
    return 算消息列表({
      行们: 读台账行们(),
      库: 读消息库(),
      任务们: await 读任务们(),
      条数,
    });
  }

  function 读待办() {
    let 文本 = "";
    try {
      文本 = fs.readFileSync(path.join(根, "共享", "待办板.md"), "utf8");
    } catch {
      return [];
    }
    const 结果 = [];
    const 行们 = 文本.split(/\r?\n/);
    for (let 序 = 0; 序 < 行们.length; 序++) {
      const 内容 = 行们[序].trim();
      if (!内容 || 内容.startsWith("#") || 内容.startsWith("这份文件回答")) continue;
      结果.push({
        编号: `待办-${短编号(内容)}`,
        内容,
        行: 序 + 1,
      });
    }
    return 结果;
  }

  function 读待发() {
    const 目录 = path.join(根, "共享", "待发");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      return [];
    }
    return 项们
      .filter((项) => 项.isFile() && 项.name.endsWith(".md"))
      .map((项) => {
        const 文件 = path.join(目录, 项.name);
        const 文本 = fs.readFileSync(文件, "utf8");
        return {
          编号: 项.name,
          文件: 项目相对(根, 文件),
          状态: 取字段(文本, "状态"),
          平台: 取字段(文本, "平台"),
          发给谁: 取字段(文本, "发给谁"),
          时间: 取字段(文本, "时间"),
          内容: 取正文(文本),
        };
      })
      .filter((项) => 项.状态 === "待发")
      .sort((甲, 乙) => 乙.编号.localeCompare(甲.编号, "zh"));
  }

  function 读能力更新() {
    let 文本 = "";
    try {
      文本 = fs.readFileSync(path.join(根, "共享", "能力更新记录.md"), "utf8");
    } catch {
      return [];
    }
    const 结果 = [];
    const 行们 = 文本.split(/\r?\n/);
    for (let 序 = 0; 序 < 行们.length; 序++) {
      const 内容 = 行们[序].trim();
      if (!内容 || 内容.startsWith("#") || 内容.startsWith("这份文件回答")) continue;
      结果.push({
        编号: `更新-${短编号(内容)}`,
        内容,
        行: 序 + 1,
      });
    }
    return 结果;
  }

  function 读最近定了什么() {
    let 文本 = "";
    try {
      文本 = fs.readFileSync(path.join(根, "共享", "最近定了什么.md"), "utf8");
    } catch {
      return [];
    }
    const 行们 = 文本.split(/\r?\n/);
    const 结果 = [];
    let 当前 = null;
    for (const 行 of 行们) {
      const 匹配 = /^##\s+(.+?)\s*$/.exec(行);
      if (匹配) {
        if (当前) {
          当前.内容 = 当前.内容.join("\n").trim();
          结果.push(当前);
        }
        当前 = {
          编号: `定了-${短编号(匹配[1])}`,
          标题: 匹配[1],
          内容: [],
        };
        continue;
      }
      if (当前) 当前.内容.push(行);
    }
    if (当前) {
      当前.内容 = 当前.内容.join("\n").trim();
      结果.push(当前);
    }
    return 结果;
  }

  async function 读申请() {
    const 列 = await 拿能力("申请.列");
    if (列) {
      try {
        const 结果 = await 列({});
        if (Array.isArray(结果)) return 结果;
      } catch {
        // 申请插件出错就退回直接读文件。
      }
    }
    const 目录 = path.join(根, "共享", "申请");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      return [];
    }
    const 结果 = [];
    for (const 项 of 项们) {
      if (!项.isFile() || !项.name.endsWith(".json")) continue;
      try {
        const 内容 = 读json(path.join(目录, 项.name));
        if (是对象(内容)) 结果.push(内容);
      } catch {
        // 坏申请文件跳过。
      }
    }
    结果.sort((甲, 乙) => String(乙.时间 ?? "").localeCompare(String(甲.时间 ?? "")));
    return 结果;
  }

  async function 读待装面板() {
    const 列 = await 拿能力("申请.待装面板");
    if (列) {
      try {
        const 结果 = await 列({});
        if (Array.isArray(结果)) return 结果;
      } catch {
        // 申请插件出错就退回直接读文件夹。
      }
    }
    const 目录 = path.join(根, "界面", "待装面板");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      return [];
    }
    const 结果 = [];
    for (const 项 of 项们) {
      if (!项.isDirectory() || 项.name.startsWith(".") || 项.name.startsWith("_")) continue;
      const 面板目录 = path.join(目录, 项.name);
      let 说明 = {};
      try {
        说明 = 读json(path.join(面板目录, "面板.json"));
      } catch {
        说明 = {};
      }
      let 记录 = {};
      try {
        记录 = 读json(path.join(面板目录, "申请记录.json"));
      } catch {
        记录 = {};
      }
      结果.push({
        名字: 项.name,
        目录: 项目相对(根, 面板目录),
        来源: typeof 说明?.来源 === "string" ? 说明.来源 : "",
        说明: typeof 说明?.说明 === "string" ? 说明.说明 : "",
        状态: typeof 记录?.状态 === "string" ? 记录.状态 : "待检查",
        原因: typeof 记录?.原因 === "string" ? 记录.原因 : null,
      });
    }
    return 结果.sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
  }

  /** 停下的副本：顺便带上这个副本里的界面截图，让「要你处理」能看见截图名单。 */
  /** 停下等审：只认 bin/dispatch 停下时写的 data/派单/等审/<名>.json；副本没了、分支已合进主目录的跳过。 */
  function 读副本们() {
    const 目录 = path.join(根, "data", "派单", "等审");
    let 文件们 = [];
    try {
      文件们 = fs.readdirSync(目录).filter((名) => 名.endsWith(".json"));
    } catch {
      return [];
    }
    const 结果 = [];
    for (const 文件 of 文件们) {
      let 记 = null;
      try {
        记 = JSON.parse(fs.readFileSync(path.join(目录, 文件), "utf8"));
      } catch {
        continue;
      }
      if (!是对象(记) || !记.名字) continue;
      const 副本 = 记.副本 ? path.resolve(根, 记.副本) : path.join(根, ".副本", 记.名字);
      if (!fs.existsSync(副本)) continue;
      if (记.分支) {
        const 已合 = spawnSync("git", ["-C", 根, "merge-base", "--is-ancestor", 记.分支, "HEAD"]);
        if (已合.status === 0) continue;
      }
      结果.push({
        编号: `副本-${记.名字}`,
        名字: 记.名字,
        路径: path.relative(根, 副本).split(path.sep).join("/"),
        原因: 记.原因 ?? "",
        时间: 记.时间 ?? null,
        截图们: Array.isArray(记.截图们) ? 记.截图们 : [],
      });
    }
    return 结果;
  }


  // ── 「要你处理」取数 ─────────────────────────────────────────────
  // 施工说明：板块/锤子/任务/0123-要你处理取数.md。四条铁律：
  // ① 时间一律用单子的「时间」字段，不看文件 mtime；「现在」能注入（测试和历史回看用）。
  // ② 阈值、天数只能从 默认设置.json 的「要你处理」节现读，代码里不写死。
  // ③ 手写字段（谁在做 / 等谁 / 等什么）只显示、不当筛选，缺了写「没写」。
  // ④ 划掉只记一笔，不写回源头、不改任务池状态、不删任何文件。

  /** 划掉的账：一行一条 {编号, 谁, 时间}。读不到就当没划过。 */
  const 划掉文件 = path.join(根, "data", "界面接口", "划掉.jsonl");

  /**
   * 每次取数现读一份设置，改完立刻生效（不缓存）。
   * 文件里缺了哪项就按下面的兜底算：超时判不出来就当没超时、发现一条都不显——宁可少显，不多显。
   */
  function 取要你处理设置() {
    let 节 = {};
    try {
      const 读到的 = 读默认设置().要你处理;
      if (是对象(读到的)) 节 = 读到的;
    } catch {
      节 = {};
    }
    const 局部配置 = 是对象(ctx.配置?.要你处理)
      ? ctx.配置.要你处理
      : 是对象(ctx.配置?.界面接口) && 是对象(ctx.配置.界面接口.要你处理)
        ? ctx.配置.界面接口.要你处理
        : {};
    const 合 = { ...节, ...(是对象(局部配置) ? 局部配置 : {}) };
    return {
      待合超时分钟: 取正数(合.待合超时分钟, Number.POSITIVE_INFINITY),
      在做超时小时: 取正数(合.在做超时小时, Number.POSITIVE_INFINITY),
      显示发现天数: 取正数(合.显示发现天数, 0),
      显示日报: 取开关(合.显示日报, false),
      超期天数: 取正数(合.超期天数, Number.POSITIVE_INFINITY),
    };
  }

  function 读划掉标记() {
    const 表 = new Set();
    for (const 行 of 读jsonl(划掉文件)) {
      const 编号 = String(行?.编号 ?? "").trim();
      if (编号) 表.add(编号);
    }
    return 表;
  }

  /** 界面接口.划掉：只追加一行，同一个编号只记一次；不碰源头任何文件。 */
  function 记划掉(参数 = {}) {
    const 编号 = String(参数?.编号 ?? "").trim();
    if (!编号) throw new Error("要写明编号：划掉哪一条");
    const 重复 = 读jsonl(划掉文件).some((行) => String(行?.编号 ?? "").trim() === 编号);
    if (!重复) {
      fs.mkdirSync(path.dirname(划掉文件), { recursive: true });
      fs.appendFileSync(
        划掉文件,
        `${JSON.stringify({ 编号, 谁: "主人", 时间: new Date().toISOString() })}\n`,
        "utf8",
      );
    }
    return { 划掉: true, 编号, 重复 };
  }

  /** 单子里手写的那几行（行首「- 等谁:」这种）。取不到写「没写」，不去正文里瞎 grep。 */
  function 读单子字段(编号, 名) {
    try {
      const 净编号 = String(编号 ?? "").trim();
      if (!/^[0-9A-Za-z_-]+$/.test(净编号)) return "没写";
      const 文本 = fs.readFileSync(path.join(根, "共享", "任务池", `${净编号}.md`), "utf8");
      const 匹配 = 文本.match(new RegExp(`^\\s*-\\s*${名}[:：]\\s*(.*)$`, "m"));
      const 值 = String(匹配?.[1] ?? "").trim();
      return 值 || "没写";
    } catch {
      return "没写";
    }
  }

  /** 任务池那三路：卡住、待合超时、在做超时。待领 / 完成 / 撤了一律不进。 */
  async function 读任务池要处理({ 现在, 设置 }) {
    const 列 = await 拿能力("任务池.列");
    if (!列) return [];
    let 单们 = [];
    try {
      单们 = await 列({});
    } catch {
      return [];
    }
    const 结果 = [];
    for (const 单 of Array.isArray(单们) ? 单们 : []) {
      if (!是对象(单)) continue;
      const 编号 = String(单.编号 ?? "").trim();
      if (!编号) continue;
      const 状态 = String(单.状态 ?? "").trim();
      const 时间 = String(单.时间 ?? "").trim();
      let 种类 = "";
      if (状态 === "卡住") {
        种类 = "卡住";
      } else if (状态 === "待合" || 状态 === "在做") {
        // 没写派单时间就判不出来：宁可不进，也不拿现在凑数。
        const 派于 = Date.parse(时间);
        if (!Number.isFinite(派于)) continue;
        const 过了 = 现在 - 派于;
        if (状态 === "待合" && 过了 > 设置.待合超时分钟 * 60000) 种类 = "待合超时";
        if (状态 === "在做" && 过了 > 设置.在做超时小时 * 3600000) 种类 = "在做超时";
      }
      if (!种类) continue;
      const 摘要 = String(单.摘要 ?? "").trim();
      const 谁在做 = String(单.谁在做 ?? "").trim() || 读单子字段(编号, "谁在做");
      结果.push({
        来源: "任务池",
        种类,
        类型: 种类,
        编号,
        标题: `#${编号} ${摘要 ? `${摘要.slice(0, 40)}${摘要.length > 40 ? "…" : ""}` : "（没写摘要）"}`,
        详情: `${状态}：${摘要 || "（没写摘要）"}`,
        时间: 时间 || null,
        展开: {
          谁在做,
          等谁: 读单子字段(编号, "等谁"),
          等什么: 读单子字段(编号, "等什么"),
        },
        数据: 单,
        按钮: ["划掉"],
      });
    }
    return 结果;
  }

  /** 给主人那一路：未读的「要你定」全进；「发现」看天数；「日报」默认不进。 */
  async function 读给主人要处理({ 现在, 设置, 收日报 }) {
    const 列 = await 拿能力("给主人.列");
    if (!列) return [];
    let 行们 = [];
    try {
      // 件数固定取 200：只是取数上限，不是阈值，不进设置。
      行们 = await 列({ 只看未读: true, 条数: 200 });
    } catch {
      return [];
    }
    const 结果 = [];
    for (const 行 of Array.isArray(行们) ? 行们 : []) {
      if (!是对象(行)) continue;
      if (String(行.状态 ?? "").trim() !== "未读") continue;
      const 种类 = String(行.种类 ?? "").trim();
      const 编号 = String(行.编号 ?? "").trim();
      if (!编号) continue;
      const 时间 = String(行.时间 ?? "").trim();
      if (种类 === "发现") {
        const 发的 = Date.parse(时间);
        if (!Number.isFinite(发的)) continue;
        if (现在 - 发的 > 设置.显示发现天数 * 86400000) continue;
      } else if (种类 === "日报") {
        if (!收日报) continue;
      } else if (种类 !== "要你定") {
        // 想法之类的，这一版不收。
        continue;
      }
      const 内容 = String(行.内容 ?? "").trim();
      结果.push({
        来源: "给主人说",
        种类,
        类型: 种类,
        编号,
        标题: 内容 ? `${内容.slice(0, 60)}${内容.length > 60 ? "…" : ""}` : "（没写内容）",
        详情: `${String(行.谁 ?? "").trim() || "没写谁"} 说的${种类}`,
        时间: 时间 || null,
        数据: 行,
        按钮: ["划掉"],
        ...(种类 === "日报" ? { 折起: true } : {}),
      });
    }
    return 结果;
  }

  /**
   * 要你处理：原有五路（待发 / 待办 / 申请 / 待装面板 / 停下等审）＋ 任务池三路 ＋ 给主人两路。
   * 参数：现在（ISO，选填）、种类（逗号分隔）、含日报（布尔）、含超期（布尔）。
   */
  async function 读要你处理(参数 = {}) {
    const 设置 = 取要你处理设置();
    const 传入现在 = 参数?.现在;
    const 现在 =
      传入现在 instanceof Date
        ? 传入现在.getTime()
        : Number.isFinite(Date.parse(String(传入现在 ?? "")))
          ? Date.parse(String(传入现在))
          : Date.now();
    const 要的种类 =
      typeof 参数?.种类 === "string"
        ? 参数.种类
            .split(/[,，]/)
            .map((项) => 项.trim())
            .filter(Boolean)
        : null;
    // 日报要不要收：设置里开着、或者这次点名要。「默认不显」靠这个。
    const 收日报 =
      设置.显示日报 === true || 参数?.含日报 === true || Boolean(要的种类?.includes("日报"));

    const 结果 = [];
    for (const 条 of 读待发()) {
      结果.push({
        来源: "待发",
        种类: "待发",
        类型: "待发",
        时间: 条.时间 ?? null,
        编号: 条.文件,
        标题: `待发：${条.平台 || "（没写平台）"} → ${条.发给谁 || "（没写发给谁）"}`,
        详情: 条.内容,
        数据: 条,
        按钮: ["待发.放行", "待发.撤回"],
      });
    }
    for (const 条 of 读待办()) {
      if (!条.内容.includes("要主人处理") && !条.内容.includes("要主人定")) continue;
      结果.push({
        来源: "待办",
        种类: "待办",
        类型: "待办",
        时间: null,
        编号: 条.编号,
        标题: 条.内容,
        详情: "待办板里的事",
        数据: 条,
        按钮: ["待办.已处理"],
      });
    }
    const 申请们 = await 读申请();
    for (const 条 of 申请们) {
      if (条.状态 !== "待处理") continue;
      结果.push({
        来源: "申请",
        种类: "申请",
        类型: "申请",
        时间: 条.时间 ?? null,
        编号: 条.编号,
        标题: `${条.板块} 申请${条.类型}${条.面板 ? `「${条.面板}」` : ""}`,
        详情: 条.理由,
        数据: 条,
        按钮: ["申请.同意", "申请.拒绝"],
      });
    }
    const 已提面板 = new Set(
      申请们
        .filter((条) => 条.状态 === "待处理" && 条.类型 === "装面板" && 条.面板)
        .map((条) => 条.面板),
    );
    for (const 条 of await 读待装面板()) {
      if (条.状态 === "已拒绝" || 条.状态 === "检查没过") continue;
      if (已提面板.has(条.名字)) continue;
      结果.push({
        来源: "待装面板",
        种类: "待装面板",
        类型: "待装面板",
        时间: null,
        编号: `待装面板-${条.名字}`,
        标题: `待装面板：${条.名字}`,
        详情: 条.说明 || "还没写说明",
        数据: 条,
        按钮: ["检查面板"],
      });
    }
    for (const 条 of 读副本们()) {
      结果.push({
        来源: "停下等审",
        种类: "停下等审",
        类型: "停下等审",
        时间: 条.时间 ?? null,
        编号: 条.编号,
        标题: 条.名字,
        详情: 条.原因 || "停下等你看",
        数据: 条,
        按钮: [],
      });
    }
    for (const 条 of await 读任务池要处理({ 现在, 设置 })) 结果.push(条);
    for (const 条 of await 读给主人要处理({ 现在, 设置, 收日报 })) 结果.push(条);

    // 档：0 = 要你定跟原有五类、任务池三路；1 = 发现；2 = 日报；99 = 超期沉底。
    const 档位 = (条) => {
      if (条.种类 === "发现") return 1;
      if (条.种类 === "日报") return 2;
      return 0;
    };
    const 划掉的 = 读划掉标记();
    const 列表 = [];
    for (const 条 of 结果) {
      if (划掉的.has(String(条.编号 ?? ""))) continue;
      if (要的种类 && !要的种类.some((项) => 项 === 条.种类 || 项 === 条.来源)) continue;
      if (条.种类 === "日报" && !收日报) continue;
      const 时 = Date.parse(String(条.时间 ?? ""));
      const 超期 = Number.isFinite(时) && 现在 - 时 > 设置.超期天数 * 86400000;
      if (超期) 条.超期 = true;
      // 超期照旧返回，只是沉底；含超期=1 时不沉，回原档。
      条.档 = 超期 && 参数?.含超期 !== true ? 99 : 档位(条);
      列表.push(条);
    }
    列表.sort((甲, 乙) => {
      if (甲.档 !== 乙.档) return 甲.档 - 乙.档;
      const 甲时 = Date.parse(String(甲.时间 ?? ""));
      const 乙时 = Date.parse(String(乙.时间 ?? ""));
      const 甲有 = Number.isFinite(甲时);
      const 乙有 = Number.isFinite(乙时);
      if (甲有 && 乙有) return 乙时 - 甲时;
      if (甲有 !== 乙有) return 甲有 ? -1 : 1;
      return 0;
    });
    return 列表;
  }

  // 单子文件里点开才看得到的三样：谁在做、现象、最近备注。
  // 读不到就给空串，绝不让整个 /派活进度 报错。
  // 外加两样只给进度条用的：总步数（正文里「第 N 步」去重数一遍）、已到步（备注最后一条里的 N）。
  function 读单子补充(编号) {
    const 空 = { 谁在做: "", 现象: "", 现象全文: "", 最近备注: "", 总步数: 0, 已到步: 0, 步骤行: [] };
    try {
      const 净编号 = String(编号 ?? "").trim();
      if (!/^[0-9A-Za-z_-]+$/.test(净编号)) return 空;
      const 文本 = fs.readFileSync(path.join(根, "共享", "任务池", `${净编号}.md`), "utf8");
      let 谁在做 = "";
      try {
        const 匹配 = 文本.match(/^\s*-\s*谁在做[:：]\s*(.*)$/m);
        谁在做 = String(匹配?.[1] ?? "").trim().slice(0, 40);
      } catch {
        谁在做 = "";
      }
      let 现象 = "";
      let 现象全文 = "";
      try {
        const 段 = String(文本.split(/^##\s*派单原文\s*$/m)[1] ?? "").split(/^##\s/m)[0] ?? "";
        const 行 = 段.split(/\r?\n/).find((行) => /^\s*现象[:：]/.test(行)) ?? "";
        // 现象本身还截 60 字（详情里那一行只放得下这么多）；全文另外留着，
        // 「这一件要做到什么」的全文就是从它来的，不截。
        现象全文 = 行.replace(/^\s*现象[:：]\s*/, "").trim();
        现象 = 现象全文.slice(0, 60);
      } catch {
        现象 = "";
        现象全文 = "";
      }
      let 最近备注 = "";
      try {
        const 段 = String(文本.split(/^##\s*备注\s*$/m)[1] ?? "");
        const 行们 = 段
          .split(/\r?\n/)
          .map((行) => 行.trim())
          .filter(Boolean);
        最近备注 = String(行们[行们.length - 1] ?? "").slice(0, 80);
      } catch {
        最近备注 = "";
      }
      // 总步数：单子里写了几个不同的「第 N 步」，就认几步；没写就是 0（不编）。
      // 顺便把写了「第 N 步」的那几行原文留下来，详细模式逐条列。
      let 总步数 = 0;
      let 步骤行 = [];
      try {
        const 步号们 = new Set();
        步骤行 = 文本
          .split(/\r?\n/)
          .map((行) => 行.replace(/\s+$/, ""))
          .filter((行) => {
            if (!行.includes("第") || !/第\s*\d+\s*步/.test(行)) return false;
            const 行内号们 = new Set([...行.matchAll(/第\s*(\d+)\s*步/g)].map((匹配) => 匹配[1]));
            for (const 号 of 行内号们) 步号们.add(号);
            return true;
          })
          .map((行) => 行.trim().replace(/^[-*\d.、)\s]+/, "").slice(0, 160));
        总步数 = 步号们.size;
      } catch {
        总步数 = 0;
        步骤行 = [];
      }
      // 已到步：只看备注最后一条，认「3/6 步」或「第 3 步」，抓不到就是 0。
      let 已到步 = 0;
      try {
        const 匹配 =
          String(最近备注).match(/(\d+)\s*\/\s*(\d+)\s*步/) ?? String(最近备注).match(/第\s*(\d+)\s*步/);
        const 数 = Number(匹配?.[1] ?? 0);
        已到步 = Number.isFinite(数) && 数 > 0 ? 数 : 0;
      } catch {
        已到步 = 0;
      }
      return { 谁在做, 现象, 现象全文, 最近备注, 总步数, 已到步, 步骤行 };
    } catch {
      return 空;
    }
  }

  // 帮手的记录（data/插件/帮手/编号.json）里有「开的时间」和「任务说明」，
  // 「已干多久」和顶上那句人话都从这里拿。读不到就当没有，不许让整个 /派活进度 报错。
  function 读帮手记录() {
    const 表 = 读json(path.join(根, "data", "插件", "帮手", "编号.json"));
    const 项们 = Array.isArray(表?.帮手) ? 表.帮手 : [];
    const 记录 = new Map();
    for (const 项 of 项们) {
      if (!是对象(项) || typeof 项.名字 !== "string") continue;
      记录.set(项.名字, 项);
    }
    return 记录;
  }

  // 派活开跑时把「这一件要做到什么」写进了 data/插件/派活/范围/<名字>.json（见 插件/派活/核心.mjs）；
  // 台账只记分支「派活/名字」，名字从这里取。名字不合规就不读，免得拼出根外面的路径。
  function 读派活人话(分支) {
    const 文 = String(分支 ?? "").trim();
    const 名字 = 文.startsWith("派活/") ? 文.slice("派活/".length) : 文;
    if (!/^[0-9A-Za-z_\u4e00-\u9fff-]+$/.test(名字)) return "";
    const 记 = 读json(path.join(根, "data", "插件", "派活", "范围", `${名字}.json`));
    return String(记?.这一件要做到什么 ?? "").trim();
  }

  // 派活验收是不是「活已经完了」，干完的默认不在面板上占位子。
  // 「已合」是刚合完、等着审；「审核通过」是审完也留下了；「拒」是判了不通过、退了——
  // 三种都算结束。只有「没判」「等审」这种还挂着的才该显示。
  function 派活已结束(结果) {
    const 文 = String(结果 ?? "");
    return 文 === "已合" || 文 === "审核通过" || 文 === "拒" || 文.startsWith("拒，");
  }

  // 派活进度：帮手、任务池里挂着的单、最近的派活验收，合成一张只读列表。
  // 面板只读这一个路由，不直接摸 /能力/…（那些路径不在面板可读名单里）。
  // 结束了的（完成的单、已合/审核通过的派活）默认不返回，省得把在跑的活淡掉；
  // 设置里的「显示已结束」打开就全都返回，方便查历史。
  // 每行多给两样人看得懂的东西：「这一件要做到什么」（人话，最长 人话最多字，超了加省略号）
  // 和它的 全文（不截，详情用）；再加「已干分钟」（整数，拿不到就是 null）和「超时」。
  // 「已干多久」只在这一处算：参数.现在 可以指定「现在是几点」（测试和查历史用），
  // 不给就是此刻。前端拿现成数字显示，不许自己拿 Date.now() 再减一遍，两处算迟早对不上。
  async function 读派活进度(参数 = {}) {
    const 结果 = [];
    const 传进来的现在 = Date.parse(String(参数?.现在 ?? ""));
    const 现在毫秒 = Number.isFinite(传进来的现在) ? 传进来的现在 : Date.now();
    const 超时分钟 = 取超时分钟(设置.派活超时分钟);
    const 帮手记录 = 读帮手记录();

    // 一手行补上时长两样：已干分钟（算不出就 null）和超时（阈值来自设置）。
    function 补时长(行, 开始) {
      const 已干分钟 = 算已干分钟(开始, 现在毫秒);
      行.已干分钟 = 已干分钟;
      行.超时 = 已干分钟 !== null && 已干分钟 >= 超时分钟;
      return 行;
    }

    const 列对话 = await 拿能力("发动机.列对话");
    const 看进度 = await 拿能力("发动机.看进度");
    if (列对话) {
      let 对话们 = [];
      try {
        对话们 = await 列对话({});
      } catch {
        对话们 = [];
      }
      for (const 项 of Array.isArray(对话们) ? 对话们 : []) {
        const 名字 = String(项?.名字 ?? "");
        if (!名字.includes("-帮手-")) continue;
        const 对话编号 = String(项?.对话编号 ?? "");
        const 忙 = 项?.忙 === true;
        const 帮手记 = 帮手记录.get(名字) ?? null;
        // 帮手那句人话来自它自己的「任务说明」：列表行用首句（截到 60 字），详情用全文（不截）。
        const 人话全文 = String(帮手记?.任务说明 ?? "").trim();
        let 最后一步 = "";
        let 步骤们 = [];
        if (看进度 && 对话编号) {
          try {
            // 一次拿最近 5 步：最后一步给列表，剩下几步给面板点开看。
            const 进度 = await 看进度({ 对话编号, 条数: 5 });
            步骤们 = Array.isArray(进度?.步骤) ? 进度.步骤 : [];
            最后一步 = String(步骤们[0]?.摘要 ?? "");
          } catch {
            最后一步 = "";
            步骤们 = [];
          }
        }
        结果.push(
          补时长(
            {
              类型: "帮手",
              名字,
              对话编号,
              忙,
              状态: 忙 ? "在干" : "闲",
              最后一步,
              步骤: 步骤们,
              步数: 步骤们.length,
              记录文件: 项?.记录文件 ?? null,
              这一件要做到什么: 取人话(取一句(人话全文)),
              全文: 人话全文,
            },
            帮手记?.开的时间 ?? null,
          ),
        );
      }
    }

    const 列任务 = await 拿能力("任务池.列");
    if (列任务) {
      let 单们 = [];
      try {
        单们 = await 列任务({});
      } catch {
        单们 = [];
      }
      for (const 单 of Array.isArray(单们) ? 单们 : []) {
        const 状态 = String(单?.状态 ?? "");
        if (设置.显示已结束 !== true && 状态 !== "在做" && 状态 !== "待合" && 状态 !== "卡住") continue;
        const 编号 = String(单?.编号 ?? "");
        const 补充 = 读单子补充(编号);
        // 单子那句人话就是「现象」的第一句；全文留整段现象，不截。
        const 现象全文 = 补充.现象全文 || 补充.现象;
        结果.push(
          补时长(
            {
              类型: "任务",
              编号,
              状态,
              标题: String(单?.摘要 ?? ""),
              谁在做: 补充.谁在做,
              现象: 补充.现象,
              最近备注: 补充.最近备注,
              总步数: 补充.总步数,
              已到步: 补充.已到步,
              步骤行: 补充.步骤行,
              这一件要做到什么: 取人话(取一句(现象全文)),
              全文: 现象全文,
            },
            单?.时间 ?? null,
          ),
        );
      }
    }

    // 验收台账最后 10 条，最近的在前。
    const 验收们 = 读jsonl(path.join(根, "共享", "台账", "验收.jsonl")).slice(-10).reverse();
    for (const 条 of 验收们) {
      const 结果文字 = String(条?.结果 ?? "");
      if (设置.显示已结束 !== true && 派活已结束(结果文字)) continue;
      const 分支 = String(条?.分支 ?? "");
      // 派活开跑时就把这句存进了 范围/<名字>.json（见 插件/派活/核心.mjs）；台账只记分支。
      const 派活人话 = 读派活人话(分支);
      结果.push(
        补时长(
          {
            类型: "派活",
            分支,
            档: String(条?.档 ?? ""),
            结果: 结果文字,
            时间: String(条?.时间 ?? ""),
            这一件要做到什么: 取人话(派活人话),
            全文: 派活人话,
          },
          条?.时间 ?? null,
        ),
      );
    }

    return 结果;
  }

  function 页面文件(文件夹) {
    return path.join(根, "板块", 文件夹, "页面.json");
  }

  function 读页面配置(文件夹) {
    try {
      const 页面 = 读json(页面文件(文件夹));
      return 是对象(页面) ? 页面 : {};
    } catch {
      return {};
    }
  }

  async function 读页面们() {
    const 板块们 = await 读板块列表();
    return 板块们.map((板块) => ({
      板块: 板块.名字,
      文件夹: 板块.文件夹,
      页面: 读页面配置(板块.文件夹),
    }));
  }

  async function 找板块(名字) {
    const 找 = await 拿能力("板块.找");
    if (找) {
      try {
        const 找到 = await 找({ 名字 });
        if (找到) return 找到;
      } catch {
        // 找不到就退回扫文件夹。
      }
    }
    const 板块们 = 扫板块文件夹();
    return 板块们.find((项) => 项.名字 === 名字 || 项.文件夹 === 名字) ?? null;
  }

  async function 读对话(名字, 条数) {
    const 板块 = await 找板块(名字);
    if (!板块) return null;
    let 记录文件 = null;
    let 模型 = null;
    let 思考 = null;
    const 看 = await 拿能力("发动机.看对话");
    if (看 && 板块.对话编号) {
      try {
        const 信息 = await 看({ 对话编号: 板块.对话编号 });
        记录文件 = 信息?.记录文件 ?? null;
        模型 = 信息?.模型 ?? null;
        思考 = 信息?.思考 ?? null;
      } catch {
        // 看不了就试 .对话.json 里记的旧记录。
      }
    }
    if (!记录文件) {
      try {
        const 对话文件 = 读json(path.join(根, "板块", 板块.文件夹, ".对话.json"));
        记录文件 = typeof 对话文件?.记录文件 === "string" ? 对话文件.记录文件 : null;
      } catch {
        记录文件 = null;
      }
    }
    return {
      板块: 板块.名字,
      文件夹: 板块.文件夹,
      对话编号: 板块.对话编号 ?? null,
      模型,
      思考,
      消息: 读对话记录(根, 记录文件, 条数, 设置),
    };
  }

  // ---------- HTTP ----------

  const 客户端们 = new Set();
  const 事件表 = [];
  let 下一个编号 = 0;

  function 记事件(类型, 数据) {
    下一个编号 += 1;
    const 记录 = {
      编号: 下一个编号,
      类型: String(类型),
      数据: 数据 ?? null,
      时间: new Date().toISOString(),
    };
    事件表.push(记录);
    if (事件表.length > 设置.事件缓存条数) {
      事件表.splice(0, 事件表.length - 设置.事件缓存条数);
    }
    const 文本 = `id: ${记录.编号}\nevent: ${记录.类型}\ndata: ${JSON.stringify(记录.数据)}\n\n`;
    for (const 客户端 of 客户端们) {
      try {
        客户端.响应.write(文本);
      } catch {
        客户端们.delete(客户端);
      }
    }
    return 记录;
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

  function 回错误(响应, 错误) {
    const 码 = Number.isInteger(错误?.状态码) ? 错误.状态码 : 500;
    回json(响应, 码, { 错误: 错误?.message ?? String(错误) });
  }

  /** 静态路由出错时回一行纯文本，不吐 HTML 错误页（浏览器里不要被当成网页）。 */
  function 回文字(响应, 码, 文字) {
    const 内容 = Buffer.from(`${文字}\n`, "utf8");
    响应.writeHead(码, {
      "content-type": "text/plain; charset=utf-8",
      "content-length": 内容.length,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    响应.end(内容);
  }

  /** 把 界面/ 里的一个文件吐给浏览器；文本类先把 tansheng:// 换成 /ui/。 */
  function 回静态(响应, 文件, 后缀) {
    let 原件;
    try {
      原件 = fs.readFileSync(文件);
    } catch {
      回文字(响应, 404, "没有这个文件");
      return;
    }
    const 类型 = 静态内容类型[后缀] ?? "application/octet-stream";
    const 内容 = 文本后缀.has(后缀)
      ? Buffer.from(改写地址(原件.toString("utf8"), 后缀), "utf8")
      : 原件;
    响应.writeHead(200, {
      "content-type": 类型,
      "content-length": 内容.length,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      // 面板 iframe 是 sandbox（源是 null），取模块得放行；反正只听 127.0.0.1。
      "access-control-allow-origin": "*",
    });
    响应.end(内容);
  }

  function 读请求体(请求) {
    return new Promise((解决, 拒绝) => {
      const 块 = [];
      let 长度 = 0;
      请求.on("data", (段) => {
        长度 += 段.length;
        if (长度 > 设置.单次请求上限字节) {
          const 错误 = new Error("请求体太大了");
          错误.状态码 = 413;
          拒绝(错误);
          请求.destroy();
          return;
        }
        块.push(段);
      });
      请求.on("end", () => 解决(Buffer.concat(块).toString("utf8")));
      请求.on("error", 拒绝);
    });
  }

  function 取条数(网址, 默认) {
    const 数 = Number(网址.searchParams.get("条数"));
    return Number.isInteger(数) && 数 > 0 ? Math.min(数, 1000) : 默认;
  }

  function 处理事件流(请求, 响应) {
    响应.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type, last-event-id",
    });
    响应.write("retry: 1000\n\n");

    const 网址 = new URL(请求.url ?? "/", "http://127.0.0.1");
    const 上次文字 =
      网址.searchParams.get("上次编号") ??
      网址.searchParams.get("lastEventId") ??
      请求.headers["last-event-id"];
    const 上次 = 上次文字 === null || 上次文字 === undefined ? null : Number(上次文字);

    if (Number.isFinite(上次)) {
      if (事件表.length > 0 && 上次 < 事件表[0].编号 - 1) {
        响应.write(
          `event: 重置\ndata: ${JSON.stringify({ 原因: "上次编号太旧，缓存里没有了，重新拉一遍" })}\n\n`,
        );
      } else {
        for (const 记录 of 事件表) {
          if (记录.编号 <= 上次) continue;
          响应.write(
            `id: ${记录.编号}\nevent: ${记录.类型}\ndata: ${JSON.stringify(记录.数据)}\n\n`,
          );
        }
      }
    }

    响应.write(": 连上了\n\n");
    const 客户端 = { 响应, 心跳: null };
    客户端.心跳 = setInterval(() => {
      try {
        响应.write(": 心跳\n\n");
      } catch {
        客户端们.delete(客户端);
        clearInterval(客户端.心跳);
      }
    }, 设置.心跳毫秒);
    if (typeof 客户端.心跳.unref === "function") 客户端.心跳.unref();
    客户端们.add(客户端);

    请求.on("close", () => {
      客户端们.delete(客户端);
      if (客户端.心跳) clearInterval(客户端.心跳);
    });
  }

  /**
   * 主人对脑壳说话时，把上一句之后的动静包在话前面。
   * 总开关关着、不是名单里的板块、没动静、动静插件没装或出错：原话照发，不拦。
   */
  async function 附动静(参数) {
    const 看 = await 拿能力("发动机.看对话");
    if (!看) return 参数;

    let 名字 = "";
    try {
      名字 = String((await 看({ 对话编号: 参数.对话编号 }))?.名字 ?? "").trim();
    } catch {
      return 参数;
    }
    if (!名字) return 参数;

    const 板块 = 名字.startsWith("板块-") ? 名字.slice("板块-".length) : 名字;
    if (!设置.报动静的板块.includes(板块)) return 参数;

    const 原话 = typeof 参数.文字 === "string" ? 参数.文字 : "";
    if (!原话.trim()) return 参数;

    const 自从 = await 拿能力("动静.自从");
    if (!自从) {
      记日志("附动静：动静插件没装，原话照发", { 板块 });
      return 参数;
    }

    const 上次表 = 读上次说话();
    const 上次文字 = 上次表[板块];
    const 上次 =
      typeof 上次文字 === "string" && Number.isFinite(Date.parse(上次文字))
        ? 上次文字
        : new Date(
            Date.now() - 设置.首次往前看几小时 * 60 * 60 * 1000,
          ).toISOString();
    const 这次 = new Date().toISOString();

    let 结果;
    try {
      结果 = await 自从({ 自从: 上次, 到: 这次 });
    } catch (错误) {
      记日志("附动静：动静.自从 出错，原话照发", {
        板块,
        原因: 错误?.message ?? String(错误),
      });
      return 参数;
    }

    // 这次问成了才记时间；写不进去也照常发。
    try {
      上次表[板块] = 这次;
      写上次说话(上次表);
    } catch (错误) {
      记日志("附动静：上次说话时间没写进去", {
        板块,
        原因: 错误?.message ?? String(错误),
      });
    }

    const 条们 = Array.isArray(结果?.条们) ? 结果.条们.filter(是对象) : [];
    if (条们.length === 0) return 参数;
    return { ...参数, 文字: 包上动静(条们, 原话) };
  }

  /**
   * 他本人开口时，把可能相关的长期记忆贴在这句话前面。
   * 位置跟「动静」同一个附加位：动静之后、【主人说】之前。
   * 插件没装、开关关着、找不到、出错：原话照发，不拦。
   */
  async function 附长期记忆(参数) {
    const 原话 = typeof 参数.文字 === "string" ? 参数.文字 : "";
    if (!原话.trim()) return 参数;
    const 附 = await 拿能力("检索.附长期记忆");
    if (!附) {
      记日志("附长期记忆：检索插件没装，原话照发", {});
      return 参数;
    }
    const 结果 = await 附({ 文字: 原话, 来源: "主人发话" });
    const 新文字 = typeof 结果 === "string" ? 结果 : 结果?.文字;
    if (typeof 新文字 !== "string" || !新文字.trim() || 新文字 === 原话) return 参数;
    return { ...参数, 文字: 新文字 };
  }

  async function 处理按钮(请求, 响应, 按钮名) {
    const 配置 = 取按钮(按钮白名单, 按钮名);
    if (!配置) {
      回json(响应, 403, { 错误: `按钮不在白名单里：${按钮名}` });
      return;
    }

    let 请求参数 = {};
    try {
      const 文本 = (await 读请求体(请求)).trim();
      请求参数 = 文本 ? JSON.parse(文本) : {};
      if (!是对象(请求参数)) throw new Error("请求体得是一个 JSON 对象");
    } catch (错误) {
      回json(响应, 错误?.状态码 ?? 400, { 错误: `请求体不是合法 JSON：${错误?.message ?? 错误}` });
      return;
    }

    try {
      let 参数 = await 填按钮参数(配置, 请求参数, 拿能力);
      // 界面发话时，对方在干活就自动用插话：这一轮做完马上读新的话，顺着往下走。
      if (按钮名 === "发一句话" && 参数.对话编号) {
        const 看 = await 拿能力("发动机.看对话");
        if (看) {
          try {
            const 信息 = await 看({ 对话编号: 参数.对话编号 });
            if (信息?.忙) 参数.方式 = "插话";
          } catch {
            // 看不了忙闲就按默认排队，不拦着发。
          }
        }
      }
      // 主人开口时，把上一句之后的动静附在这句话前面（开关默认关）。
      if (按钮名 === "发一句话" && 参数.对话编号 && 设置.报动静) {
        try {
          参数 = await 附动静(参数);
        } catch (错误) {
          记日志("附动静出错，原话照发", {
            对话编号: 参数.对话编号,
            原因: 错误?.message ?? String(错误),
          });
        }
      }
      // 他开口时，把可能相关的长期记忆贴在这句话前面。界面发话 = 他本人发话。
      if (按钮名 === "发一句话" && 参数.对话编号) {
        try {
          参数 = await 附长期记忆(参数);
        } catch (错误) {
          记日志("附长期记忆出错，原话照发", {
            对话编号: 参数.对话编号,
            原因: 错误?.message ?? String(错误),
          });
        }
      }
      const 能力 = await 拿能力(配置.能力);
      if (!能力) {
        const 错误 = new Error(`这个按钮背后的能力没装：${配置.能力}`);
        错误.状态码 = 500;
        throw 错误;
      }
      const 结果 = await 能力(参数);
      回json(响应, 200, 结果);
    } catch (错误) {
      回错误(响应, 错误);
    }
  }

  async function 处理(请求, 响应) {
    const 方法 = 请求.method ?? "GET";
    if (方法 === "OPTIONS") {
      响应.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, last-event-id",
      });
      响应.end();
      return;
    }
    if (方法 !== "GET" && 方法 !== "POST") {
      回json(响应, 405, { 错误: `不支持 ${方法}，只支持 GET 和 POST` });
      return;
    }

    const 网址 = new URL(请求.url ?? "/", "http://127.0.0.1");
    let 路径 = 网址.pathname;
    try {
      路径 = decodeURIComponent(路径);
    } catch {
      // 编码坏了就按原样比，下面会 404。
    }

    if (方法 === "GET") {
      if (路径 === "/" || 路径 === "/状态") {
        回json(响应, 200, {
          在: true,
          端口: 端口号,
          说明: "叹生界面接口，只听 127.0.0.1。",
          可读范围: 范围路径,
          按钮白名单: 白名单路径,
          事件缓存: 事件表.length,
        });
        return;
      }
      if (路径 === "/板块") {
        回json(响应, 200, await 读板块列表());
        return;
      }
      if (路径 === "/可选模型") {
        const 列 = await 拿能力("发动机.可选模型");
        if (!列) {
          回json(响应, 200, []);
          return;
        }
        回json(响应, 200, await 列({}));
        return;
      }
      if (路径 === "/台账") {
        回json(响应, 200, await 读台账数据());
        return;
      }
      if (路径 === "/消息") {
        回json(响应, 200, await 读消息(取条数(网址, 设置.消息默认条数)));
        return;
      }
      if (路径 === "/待办") {
        回json(响应, 200, 读待办());
        return;
      }
      if (路径 === "/待发") {
        回json(响应, 200, 读待发());
        return;
      }
      if (路径 === "/能力更新") {
        回json(响应, 200, 读能力更新());
        return;
      }
      if (路径 === "/最近定了什么") {
        回json(响应, 200, 读最近定了什么());
        return;
      }
      if (路径 === "/要你处理") {
        // 参数都可选：现在 只给测试和历史回看用；种类 / 含日报 / 含超期 是筛选。
        const 种类参数 = 网址.searchParams.get("种类");
        回json(
          响应,
          200,
          await 读要你处理({
            现在: 网址.searchParams.get("现在") ?? undefined,
            种类: 种类参数 === null ? undefined : 种类参数,
            含日报: 网址.searchParams.get("含日报") === "1",
            含超期: 网址.searchParams.get("含超期") === "1",
          }),
        );
        return;
      }
      if (路径 === "/派活进度") {
        // 现在=2026-11-17T12:00:00.000Z 只给测试和历史回看用；不给就是此刻。
        回json(响应, 200, await 读派活进度({ 现在: 网址.searchParams.get("现在") ?? undefined }));
        return;
      }
      if (路径 === "/页面") {
        回json(响应, 200, await 读页面们());
        return;
      }
      if (路径 === "/等审截图") {
        // 只给等审记录里列出的截图，返回 data 网址（面板在隔离 iframe 里，只能显示 data: 图片）。
        const 名字 = 网址.searchParams.get("名字") ?? "";
        const 图 = 网址.searchParams.get("图") ?? "";
        const 记 = 读副本们().find((项) => 项.名字 === 名字);
        if (!记 || !记.截图们.includes(图) || !/\.png$/i.test(图)) {
          回json(响应, 404, { 错误: "没有这张等审截图" });
          return;
        }
        const 文件 = path.resolve(根, 记.路径, 图);
        if (!文件.startsWith(path.resolve(根, 记.路径) + path.sep)) {
          回json(响应, 403, { 错误: "路径不对" });
          return;
        }
        try {
          const 内容 = fs.readFileSync(文件);
          回json(响应, 200, { 数据网址: `data:image/png;base64,${内容.toString("base64")}` });
        } catch {
          回json(响应, 404, { 错误: "截图读不到" });
        }
        return;
      }
      if (路径 === "/待装面板") {
        回json(响应, 200, await 读待装面板());
        return;
      }
      if (路径.startsWith("/页面/")) {
        const 名字 = 路径.slice("/页面/".length);
        const 板块 = await 找板块(名字);
        if (!板块) {
          回json(响应, 404, { 错误: `没有这个板块：${名字}` });
          return;
        }
        回json(响应, 200, 读页面配置(板块.文件夹));
        return;
      }
      if (路径.startsWith("/对话/")) {
        const 名字 = 路径.slice("/对话/".length);
        const 结果 = await 读对话(名字, 取条数(网址, 设置.对话默认条数));
        if (!结果) {
          回json(响应, 404, { 错误: `没有这个板块：${名字}` });
          return;
        }
        回json(响应, 200, 结果);
        return;
      }
      if (路径 === "/文件") {
        const 结果 = 读可读文件({
          根,
          路径: 网址.searchParams.get("路径") ?? "",
          范围: 可读范围,
        });
        if (!结果.通过) {
          回json(响应, 结果.状态码 ?? 403, { 错误: 结果.原因, 规则: "可读范围" });
          return;
        }
        回json(响应, 200, 结果);
        return;
      }
      if (路径 === "/目录") {
        const 结果 = 读可读目录({
          根,
          路径: 网址.searchParams.get("路径") ?? "",
          范围: 可读范围,
        });
        if (!结果.通过) {
          回json(响应, 结果.状态码 ?? 403, { 错误: 结果.原因, 规则: "可读范围" });
          return;
        }
        回json(响应, 200, 结果);
        return;
      }
      if (路径 === "/事件") {
        处理事件流(请求, 响应);
        return;
      }
      // 浏览器入口：面板列表（窗口走 preload 的「面板:列表」，浏览器只能问这里）。
      if (路径 === "/面板列表") {
        回json(响应, 200, await 扫面板列表());
        return;
      }
      // 浏览器入口：/ui/* 是 界面/ 里的页面（窗口自己走 tansheng://，用不到这一层）。
      if (路径 === "/ui" || 路径 === "/ui/") {
        响应.writeHead(302, { location: "/ui/index.html", "cache-control": "no-store" });
        响应.end();
        return;
      }
      if (路径.startsWith("/ui/")) {
        const 算出来 = 解析静态路径(路径.slice("/ui/".length), 静态地址表);
        if (!算出来.文件) {
          回文字(响应, 算出来.状态码 ?? 404, 算出来.原因 ?? "没有这个文件");
          return;
        }
        回静态(响应, 算出来.文件, 算出来.后缀);
        return;
      }
      回json(响应, 404, { 错误: `没有这个接口：GET ${路径}` });
      return;
    }

    if (路径.startsWith("/按钮/")) {
      const 按钮名 = 路径.slice("/按钮/".length);
      if (!按钮名) {
        回json(响应, 400, { 错误: "没写按钮名" });
        return;
      }
      await 处理按钮(请求, 响应, 按钮名);
      return;
    }

    回json(响应, 404, { 错误: `没有这个接口：POST ${路径}` });
  }

  const 端口号 = ctx.配置?.端口?.界面;
  const 监听地址 = typeof ctx.配置?.界面监听 === "string" && ctx.配置.界面监听 ? ctx.配置.界面监听 : "127.0.0.1";
  if (!Number.isInteger(端口号) || 端口号 < 1 || 端口号 > 65535) {
    console.log(`⚠ 界面接口端口不对：${端口号}，界面接口没起来，别的照常跑`);
    return () => {};
  }

  const 服务 = http.createServer((请求, 响应) => {
    void 处理(请求, 响应).catch((错误) => {
      try {
        回错误(响应, 错误);
      } catch {
        // 响应已经发出去就算了。
      }
    });
  });

  try {
    await new Promise((解决, 拒绝) => {
      function 起不来(错误) {
        服务.off("listening", 起来);
        拒绝(new Error(`界面接口在 ${监听地址}:${端口号} 起不来：${错误?.message ?? 错误}`));
      }
      function 起来() {
        服务.off("error", 起不来);
        解决();
      }
      服务.once("error", 起不来);
      服务.once("listening", 起来);
      服务.listen(端口号, 监听地址);
    });
  } catch (错误) {
    console.log(`⚠ ${错误?.message ?? 错误}；界面接口没起来，别的照常跑`);
    发事件("界面接口.出错", { 错误: 错误?.message ?? String(错误) });
    return () => {};
  }

  服务.on("error", (错误) => {
    发事件("界面接口.出错", { 错误: 错误?.message ?? String(错误) });
  });

  // ---------- 对话片段：同一条消息的片段先攒一下，别一个字一条 ----------
  const 待发片段 = new Map();

  function 冲片段(键) {
    const 项 = 待发片段.get(键);
    if (!项) return;
    待发片段.delete(键);
    if (项.定时) clearTimeout(项.定时);
    记事件("对话", {
      来源: "对话.片段",
      对话编号: 项.对话编号,
      消息编号: 项.消息编号,
      类型: 项.类型,
      增量: 项.增量,
    });
  }

  function 收片段(数据) {
    if (!是对象(数据)) return;
    const 对话编号 = 数据.对话编号;
    const 消息编号 = 数据.消息编号;
    const 类型 = 数据.类型;
    const 增量 = 数据.增量;
    if (对话编号 === undefined || 对话编号 === null) return;
    if (消息编号 === undefined || 消息编号 === null) return;
    if (类型 !== "字" && 类型 !== "思考") return;
    if (typeof 增量 !== "string" || !增量) return;

    const 键 = `${对话编号}\u0000${消息编号}\u0000${类型}`;
    const 已有 = 待发片段.get(键);
    if (已有) {
      已有.增量 += 增量;
      return;
    }
    const 项 = { 对话编号, 消息编号, 类型, 增量, 定时: null };
    待发片段.set(键, 项);
    if (设置.片段攒毫秒 <= 0) {
      冲片段(键);
      return;
    }
    项.定时 = setTimeout(() => 冲片段(键), 设置.片段攒毫秒);
    if (typeof 项.定时.unref === "function") 项.定时.unref();
  }

  /** 整句到了之前，先把还没发出去的片段冲出去，别让它们落在整句后面。 */
  function 冲这段对话(对话编号) {
    for (const [键, 项] of [...待发片段]) {
      if (对话编号 === undefined || 对话编号 === null || 项.对话编号 === 对话编号) 冲片段(键);
    }
  }

  // 事件流：能订阅的立刻推，文件变化靠轮询兜底。
  ctx.订阅("交流.送达", (数据) => 记事件("台账", { 来源: "交流.送达", ...数据 }));
  ctx.订阅("任务池.新单", (数据) => 记事件("台账", { 来源: "任务池.新单", ...数据 }));
  ctx.订阅("任务池.状态变了", (数据) =>
    记事件("台账", { 来源: "任务池.状态变了", ...数据 }),
  );
  ctx.订阅("对话.片段", 收片段);
  ctx.订阅("对话.说完了", (数据) => {
    冲这段对话(数据?.对话编号);
    记事件("对话", { 来源: "对话.说完了", ...数据 });
  });
  ctx.订阅("对话.停了", (数据) => 记事件("对话", { 来源: "对话.停了", ...数据 }));
  ctx.订阅("对话.换了", (数据) => 记事件("对话换了", { 来源: "对话.换了", ...数据 }));
  ctx.订阅("页面.配置改了", (数据) => 记事件("页面", { 来源: "页面.配置改了", ...数据 }));
  ctx.订阅("申请.新", (数据) => 记事件("申请", { 来源: "申请.新", ...数据 }));
  ctx.订阅("申请.变了", (数据) => 记事件("申请", { 来源: "申请.变了", ...数据 }));
  ctx.订阅("面板.装了", (数据) => 记事件("面板", { 来源: "面板.装了", ...数据 }));
  ctx.订阅("待发.变了", (数据) => 记事件("待发", { 来源: "待发.变了", ...数据 }));
  ctx.订阅("待办.变了", (数据) => 记事件("待办", { 来源: "待办.变了", ...数据 }));

  function 文件指纹(文件) {
    try {
      const 状态 = fs.statSync(文件);
      return `${状态.size}:${状态.mtimeMs}`;
    } catch {
      return "无";
    }
  }

  function 目录指纹(目录) {
    try {
      return fs
        .readdirSync(目录, { withFileTypes: true })
        .map((项) => `${项.name}:${项.isDirectory() ? "D" : "F"}`)
        .sort()
        .join("|");
    } catch {
      return "无";
    }
  }

  function 页面指纹们() {
    const 板块根 = path.join(根, "板块");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(板块根, { withFileTypes: true });
    } catch {
      return {};
    }
    const 结果 = {};
    for (const 项 of 项们) {
      if (!项.isDirectory()) continue;
      结果[项.name] = 文件指纹(path.join(板块根, 项.name, "页面.json"));
    }
    return 结果;
  }

  function 申请指纹() {
    return 目录指纹(path.join(根, "共享", "申请"));
  }

  let 上次快照 = null;
  let 轮询次数 = 0;

  async function 轮询() {
    轮询次数 += 1;
    const 快照 = {
      台账: 文件指纹(path.join(根, "共享", "台账", "消息.jsonl")),
      待发: 目录指纹(path.join(根, "共享", "待发")),
      待办: 文件指纹(path.join(根, "共享", "待办板.md")),
      申请: 申请指纹(),
      待装面板: 目录指纹(path.join(根, "界面", "待装面板")),
      等审: 目录指纹(path.join(根, "data", "派单", "等审")),
      页面: JSON.stringify(页面指纹们()),
      面板: 目录指纹(path.join(根, "界面", "面板")),
      任务池: 设置.显示任务池 === true ? JSON.stringify(await 读任务们()) : "关",
      板块状态: null,
      对话: null,
    };

    // 板块忙闲和最近一句：每两轮（默认约 1 秒）看一次，别把板块插件问烦。
    if (轮询次数 % 2 === 0) {
      try {
        const 板块们 = await 读板块列表();
        快照.板块状态 = JSON.stringify(
          板块们.map((项) => [项.名字, 项.对话编号, 项.忙, 项.最近一句]),
        );
        快照.对话 = JSON.stringify(
          板块们.map((项) => [项.名字, 项.最近一句]),
        );
      } catch {
        快照.板块状态 = "读不了";
        快照.对话 = "读不了";
      }
    } else if (上次快照) {
      快照.板块状态 = 上次快照.板块状态;
      快照.对话 = 上次快照.对话;
    }

    if (!上次快照) {
      上次快照 = 快照;
      return;
    }

    for (const 键 of [
      "台账",
      "待发",
      "待办",
      "申请",
      "待装面板",
      "等审",
      "页面",
      "面板",
      "任务池",
      "板块状态",
      "对话",
    ]) {
      if (快照[键] === 上次快照[键]) continue;
      // 任务池变了，台账和消息两个面板都靠「台账」这一条刷新。
      if (键 === "任务池") {
        记事件("台账", { 变化: "任务池" });
        continue;
      }
      const 数据 = { 变化: 键 };
      if (键 === "板块状态") 数据.板块 = JSON.parse(快照.板块状态 ?? "[]");
      if (键 === "对话") 数据.对话 = JSON.parse(快照.对话 ?? "[]");
      记事件(键, 数据);
    }
    上次快照 = 快照;
  }

  const 轮询器 = setInterval(() => {
    void 轮询().catch(() => {
      // 轮询失败不能把接口弄停。
    });
  }, 设置.事件轮询毫秒);
  if (typeof 轮询器.unref === "function") 轮询器.unref();

  return () => {
    clearInterval(轮询器);
    for (const 项 of 待发片段.values()) {
      if (项.定时) clearTimeout(项.定时);
    }
    待发片段.clear();
    for (const 客户端 of [...客户端们]) {
      客户端们.delete(客户端);
      if (客户端.心跳) clearInterval(客户端.心跳);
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
    try {
      服务.close();
    } catch {
      // 已经关了就算了。
    }
  };
}
