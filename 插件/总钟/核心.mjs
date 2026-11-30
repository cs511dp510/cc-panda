// 总钟：每分钟看一眼各板块的 心跳.md，到点就叫醒那个板块。
// 叫醒前依次过三道闸：暂停开关、负载闸、余额闸。自己不替板块做判断。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const 默认设置 = {
  间隔毫秒: 60000,
  负载阈值: 90,
  重活阈值: 95,
  采样次数: 3,
  采样间隔毫秒: 100,
  暂停文件: "data/暂停",
  补敲窗口分钟: 60,
  醒一醒: false,
  醒一醒板块: [],
  活跃开始: "08:00",
  活跃结束: "24:00",
  默认间隔分钟: 30,
  最短间隔分钟: 30,
  最长间隔分钟: 240,
  没动静跳过: true,
  动静来源: [
    "共享/待办板.md",
    "共享/通知板.md",
    "共享/台账",
    "data/插件/任务池",
    "板块/{板块}/记忆",
  ],
  忙就推后: true,
  醒在哪: "主对话",
  醒来说明文件: "开场/_醒来做什么.md",
  探索: false,
  探索说明文件: "开场/_探索.md",
  心跳模型: { 提供方: "opencode-go", 型号: "deepseek-v4.1-flash" },
  心跳思考: "high",
  换回最多等几分钟: 30,
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

function 取百分比(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 >= 0 && 数 <= 100 ? 数 : 兜底;
}

function 取文字(值, 兜底) {
  return typeof 值 === "string" && 值.trim() ? 值.trim() : 兜底;
}

function 取布尔(值, 兜底) {
  return typeof 值 === "boolean" ? 值 : 兜底;
}

function 取文字列表(值, 兜底) {
  if (!Array.isArray(值)) return [...兜底];
  return 值
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
}

/** 心跳模型：null 或没有提供方 = 不换模型。 */
function 取心跳模型(值, 兜底) {
  if (值 === null) return null;
  if (!是对象(值)) return 是对象(兜底) ? { ...兜底 } : null;
  const 提供方 = typeof 值.提供方 === "string" ? 值.提供方.trim() : "";
  if (!提供方) return null;
  const 型号 = typeof 值.型号 === "string" ? 值.型号.trim() : "";
  return { 提供方, 型号 };
}

/** 只认 HH:MM；结束时间可以写 24:00。不合法就用兜底。 */
function 取时刻文字(值, 兜底) {
  const 文本 = typeof 值 === "string" ? 值.trim() : "";
  const 匹配 = /^(\d{1,2}):(\d{2})$/.exec(文本);
  if (!匹配) return 兜底;
  const 时 = Number(匹配[1]);
  const 分 = Number(匹配[2]);
  if (时 > 24 || 分 > 59 || (时 === 24 && 分 !== 0)) return 兜底;
  return `${String(时).padStart(2, "0")}:${匹配[2]}`;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`总钟的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("总钟的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

/** 默认设置 + config/本机.json 里的「总钟」对象或同名字段，后者覆盖前者。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.总钟) ? 源.总钟 : 源;
  const 结果 = { ...默认 };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(局部, 键)) 结果[键] = 局部[键];
  }
  const 暂停文件 =
    typeof 结果.暂停文件 === "string" && 结果.暂停文件.trim()
      ? 结果.暂停文件.trim()
      : 默认.暂停文件;
  const 最短间隔分钟 = 取正整数(结果.最短间隔分钟, 默认.最短间隔分钟);
  const 最长间隔分钟 = Math.max(
    最短间隔分钟,
    取正整数(结果.最长间隔分钟, 默认.最长间隔分钟),
  );
  return {
    间隔毫秒: 取正整数(结果.间隔毫秒, 默认.间隔毫秒),
    负载阈值: 取百分比(结果.负载阈值, 默认.负载阈值),
    重活阈值: 取百分比(结果.重活阈值, 默认.重活阈值),
    采样次数: 取正整数(结果.采样次数, 默认.采样次数),
    采样间隔毫秒: 取正整数(结果.采样间隔毫秒, 默认.采样间隔毫秒),
    暂停文件,
    补敲窗口分钟: 取正整数(结果.补敲窗口分钟, 默认.补敲窗口分钟),
    醒一醒: 取布尔(结果.醒一醒, 默认.醒一醒),
    醒一醒板块: 取文字列表(结果.醒一醒板块, 默认.醒一醒板块),
    活跃开始: 取时刻文字(结果.活跃开始, 默认.活跃开始),
    活跃结束: 取时刻文字(结果.活跃结束, 默认.活跃结束),
    默认间隔分钟: 取正整数(结果.默认间隔分钟, 默认.默认间隔分钟),
    最短间隔分钟,
    最长间隔分钟,
    没动静跳过: 取布尔(结果.没动静跳过, 默认.没动静跳过),
    动静来源: 取文字列表(结果.动静来源, 默认.动静来源),
    忙就推后: 取布尔(结果.忙就推后, 默认.忙就推后),
    醒在哪: 结果.醒在哪 === "小对话" ? "小对话" : 默认.醒在哪,
    醒来说明文件: 取文字(结果.醒来说明文件, 默认.醒来说明文件),
    探索: 取布尔(结果.探索, 默认.探索),
    探索说明文件: 取文字(结果.探索说明文件, 默认.探索说明文件),
    心跳模型: 取心跳模型(结果.心跳模型, 默认.心跳模型),
    心跳思考: 取文字(结果.心跳思考, 默认.心跳思考),
    换回最多等几分钟: 取正整数(结果.换回最多等几分钟, 默认.换回最多等几分钟),
  };
}

function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
  } catch {
    return null;
  }
}

function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return null;
  }
}

function 写文本(路径, 文本) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 文本, "utf8");
}

function 写json(路径, 东西) {
  写文本(路径, `${JSON.stringify(东西, null, 2)}\n`);
}

function 补两位(数) {
  return String(数).padStart(2, "0");
}

function 本地日期(日期) {
  return `${日期.getFullYear()}-${补两位(日期.getMonth() + 1)}-${补两位(日期.getDate())}`;
}

function 时间点(日期) {
  return `${补两位(日期.getHours())}:${补两位(日期.getMinutes())}`;
}

const 星期表 = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

/** "08:30" → 510；"24:00" → 1440。 */
function 解析时刻分钟(文本) {
  const 匹配 = /^(\d{1,2}):(\d{2})$/.exec(String(文本 ?? "").trim());
  if (!匹配) return null;
  const 时 = Number(匹配[1]);
  const 分 = Number(匹配[2]);
  if (时 > 24 || 分 > 59 || (时 === 24 && 分 !== 0)) return null;
  return 时 * 60 + 分;
}

/** 开始和结束相等 = 全天不叫；支持跨夜。 */
export function 在活跃时段(日期, 开始文本, 结束文本) {
  const 开始 = 解析时刻分钟(开始文本);
  const 结束 = 解析时刻分钟(结束文本);
  if (开始 === null || 结束 === null || 开始 === 结束) return false;
  const 现在 = 日期.getHours() * 60 + 日期.getMinutes();
  if (开始 < 结束) return 现在 >= 开始 && 现在 < 结束;
  return 现在 >= 开始 || 现在 < 结束;
}

function 取当天某分钟(日期, 分钟) {
  return new Date(
    日期.getFullYear(),
    日期.getMonth(),
    日期.getDate(),
    Math.floor(分钟 / 60),
    分钟 % 60,
    0,
    0,
  );
}

/** 从「起」到「止」之间，这条规则该到的每一个时间点（精确到分钟）。 */
function 枚举到点(规则, 起, 止) {
  const 结果 = [];
  let 当前 = new Date(起.getTime());
  当前.setSeconds(0, 0);
  if (当前.getTime() < 起.getTime()) 当前 = new Date(当前.getTime() + 60 * 1000);
  let 次数 = 0;
  while (当前.getTime() <= 止.getTime() && 次数 < 20000) {
    if (到点了吗(规则, 当前)) 结果.push(new Date(当前.getTime()));
    当前 = new Date(当前.getTime() + 60 * 1000);
    次数 += 1;
  }
  return 结果;
}

/** 在「时刻」之前（含这一分钟）最近的一个到点时间；找不到就返回 null。 */
function 最近到点(规则, 时刻) {
  let 当前 = new Date(时刻.getTime());
  当前.setSeconds(0, 0);
  if (当前.getTime() > 时刻.getTime()) 当前 = new Date(当前.getTime() - 60 * 1000);
  const 最早 = 时刻.getTime() - 8 * 24 * 60 * 60 * 1000;
  for (let 次 = 0; 次 < 8 * 24 * 60; 次++) {
    if (当前.getTime() < 最早) return null;
    if (到点了吗(规则, 当前)) return new Date(当前.getTime());
    当前 = new Date(当前.getTime() - 60 * 1000);
  }
  return null;
}

/** 文件或文件夹里最新的修改时间；取不到就 null。 */
function 路径最新修改(绝对路径) {
  let 信息;
  try {
    信息 = fs.statSync(绝对路径);
  } catch {
    return null;
  }
  if (!信息.isDirectory()) return 信息.mtimeMs;
  let 最新 = 信息.mtimeMs;
  const 栈 = [绝对路径];
  let 看过 = 0;
  while (栈.length > 0 && 看过 < 5000) {
    const 目录 = 栈.pop();
    let 项们;
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const 项 of 项们) {
      看过 += 1;
      const 子路径 = path.join(目录, 项.name);
      if (项.isDirectory()) {
        栈.push(子路径);
        continue;
      }
      if (!项.isFile()) continue;
      try {
        const 子 = fs.statSync(子路径);
        最新 = Math.max(最新, 子.mtimeMs);
      } catch {
        // 单个文件读不到不影响别的。
      }
    }
  }
  return 最新;
}

/**
 * 解析一行心跳：
 *   每天 21:00 → 回顾今天，写交接
 *   每周日 20:00 → 开周会
 *   每 30 分钟 → 看一眼待办板
 * 返回 {规则} 或 {看不懂}。
 */
export function 解析心跳行(原文, 行号) {
  let 行 = String(原文 ?? "").trim();
  if (行.startsWith("- ") || 行.startsWith("* ")) 行 = 行.slice(2).trim();
  const 箭头 = /\s*(?:→|->|=>)\s*/.exec(行);
  if (!箭头) return { 看不懂: `第 ${行号} 行看不懂（少了「→」）：${行 || "（空行）"}` };

  const 左 = 行.slice(0, 箭头.index).trim();
  const 要做的事 = 行.slice(箭头.index + 箭头[0].length).trim();
  if (!左 || !要做的事) {
    return { 看不懂: `第 ${行号} 行看不懂（箭头两边都要写字）：${行}` };
  }

  let 匹配 = /^每天\s*(\d{1,2}):(\d{2})$/.exec(左);
  if (匹配) {
    const 时 = Number(匹配[1]);
    const 分 = Number(匹配[2]);
    if (时 > 23 || 分 > 59) return { 看不懂: `第 ${行号} 行时间不对：${左}` };
    return {
      规则: {
        类型: "每天",
        行号,
        时,
        分,
        分钟: 时 * 60 + 分,
        要做的事,
        原文: String(原文).trim(),
      },
    };
  }

  匹配 = /^每周([一二三四五六日天])\s*(\d{1,2}):(\d{2})$/.exec(左);
  if (匹配) {
    const 时 = Number(匹配[2]);
    const 分 = Number(匹配[3]);
    if (时 > 23 || 分 > 59) return { 看不懂: `第 ${行号} 行时间不对：${左}` };
    return {
      规则: {
        类型: "每周",
        行号,
        星期: 星期表[匹配[1]],
        时,
        分,
        分钟: 时 * 60 + 分,
        要做的事,
        原文: String(原文).trim(),
      },
    };
  }

  匹配 = /^每\s*(\d+)\s*分钟$/.exec(左);
  if (匹配) {
    const 间隔分钟 = Number(匹配[1]);
    if (!Number.isFinite(间隔分钟) || 间隔分钟 <= 0) {
      return { 看不懂: `第 ${行号} 行间隔不对：${左}` };
    }
    return {
      规则: {
        类型: "每N分钟",
        行号,
        间隔分钟,
        要做的事,
        原文: String(原文).trim(),
      },
    };
  }

  return { 看不懂: `第 ${行号} 行看不懂（只认「每天 / 每周几 / 每 N 分钟」）：${行}` };
}

/** 读所有板块的心跳；认不出的行只报出来，不崩。`## 醒来看什么` 那一段不当成到点规则。 */
export function 读全部心跳(根, 日志) {
  const 板块根 = path.join(根, "板块");
  let 项们 = [];
  try {
    项们 = fs.readdirSync(板块根, { withFileTypes: true });
  } catch {
    return { 规则们: [], 看不懂: [], 板块们: [] };
  }

  const 规则们 = [];
  const 看不懂 = [];
  const 板块们 = [];
  for (const 项 of 项们) {
    if (!项.isDirectory() || 项.name.startsWith("_") || 项.name.startsWith(".")) continue;
    const 目录 = path.join(板块根, 项.name);
    const 配置 = 读json(path.join(目录, "配置.json"));
    const 板块 =
      配置 && typeof 配置.名字 === "string" && 配置.名字.trim()
        ? 配置.名字.trim()
        : 项.name;
    const 文件 = path.join(目录, "心跳.md");
    const 文本 = 读文本(文件);
    if (文本 === null) continue;

    const 行们 = 文本.split(/\r?\n/);
    let 在醒来看什么 = false;
    const 醒来行们 = [];
    for (let 序 = 0; 序 < 行们.length; 序++) {
      const 原行 = 行们[序];
      const 行 = 原行.trim();
      if (行.startsWith("#")) {
        在醒来看什么 = /^##\s*醒来看什么(?:\s|$)/.test(行);
        continue;
      }
      if (在醒来看什么) {
        醒来行们.push(原行);
        continue;
      }
      if (!行) continue;
      const 结果 = 解析心跳行(原行, 序 + 1);
      if (结果.规则) {
        规则们.push({ 板块, 文件夹: 项.name, ...结果.规则 });
      } else {
        const 说明 = `${板块}/心跳.md ${结果.看不懂}`;
        看不懂.push(说明);
        日志?.(说明);
      }
    }
    板块们.push({
      名字: 板块,
      文件夹: 项.name,
      醒来看什么: 醒来行们.join("\n").trim(),
    });
  }
  return { 规则们, 看不懂, 板块们 };
}

function 到点了吗(规则, 日期) {
  const 分钟 = 日期.getHours() * 60 + 日期.getMinutes();
  if (规则.类型 === "每天") return 分钟 === 规则.分钟;
  if (规则.类型 === "每周") return 日期.getDay() === 规则.星期 && 分钟 === 规则.分钟;
  if (规则.类型 === "每N分钟") return 分钟 % 规则.间隔分钟 === 0;
  return false;
}

function 上次键(规则, 日期) {
  return `${规则.板块}|${规则.行号}|${本地日期(日期)}|${时间点(日期)}`;
}

function 算忙比例(前, 后) {
  let 空闲 = 0;
  let 总共 = 0;
  for (let 序 = 0; 序 < Math.min(前.length, 后.length); 序++) {
    const 甲 = 前[序]?.times ?? {};
    const 乙 = 后[序]?.times ?? {};
    const 空闲差 = (乙.idle ?? 0) - (甲.idle ?? 0);
    const 总差 =
      (乙.user ?? 0) +
      (乙.nice ?? 0) +
      (乙.sys ?? 0) +
      (乙.irq ?? 0) +
      (乙.idle ?? 0) -
      ((甲.user ?? 0) + (甲.nice ?? 0) + (甲.sys ?? 0) + (甲.irq ?? 0) + (甲.idle ?? 0));
    if (总差 > 0) {
      空闲 += 空闲差;
      总共 += 总差;
    }
  }
  if (总共 <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - 空闲 / 总共));
}

function 睡(毫秒) {
  return new Promise((解决) => setTimeout(解决, 毫秒));
}

/**
 * 建一个总钟。
 * 取能力、发事件、订阅都跟内核 ctx 一样；测试可以直接传假的。
 */
export function 建总钟({ 根, 配置 = {}, 基础设置 = 默认设置, 取能力, 发事件, 订阅, 日志 } = {}) {
  if (!根) throw new Error("总钟需要项目根");
  if (typeof 取能力 !== "function") throw new Error("总钟需要取能力");

  const 设置 = 合设置(基础设置, 配置);
  const 自己目录 = path.join(根, "data", "插件", "总钟");
  const 装过路径 = path.join(自己目录, "装过");
  const 上次路径 = path.join(自己目录, "上次.json");
  const 余额停路径 = path.join(自己目录, "余额停");
  const 日志路径 = path.join(自己目录, "日志.jsonl");
  const 醒过路径 = path.join(自己目录, "醒过.json");
  const 醒对话路径 = path.join(自己目录, "醒对话.json");
  const 暂停路径 = path.resolve(根, 设置.暂停文件);

  let 定时器 = null;
  let 已清理 = false;
  const 退订们 = [];
  const 报过看不懂 = new Set();
  const 报过错过 = new Set();
  // 叫醒时临时换过模型的对话：对话编号 → 原来的模型，等说完/出错/停了换回去。
  const 等着换回 = new Map();

  function 记日志(级别, 消息, 数据) {
    const 行 = { 时间: new Date().toISOString(), 级别, 消息: String(消息) };
    if (数据 !== undefined) 行.数据 = 数据;
    try {
      fs.mkdirSync(path.dirname(日志路径), { recursive: true });
      fs.appendFileSync(日志路径, `${JSON.stringify(行)}\n`, "utf8");
    } catch {
      // 日志写不进去不影响叫醒。
    }
    日志?.(级别, 消息, 数据);
  }

  function 发(名, 数据) {
    try {
      发事件?.(名, 数据);
    } catch (错误) {
      记日志("错误", `事件「${名}」没发出去`, { 错误: 错误?.message ?? String(错误) });
    }
  }

  async function 拿能力(名) {
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  function 有心跳模型() {
    return Boolean(设置.心跳模型 && 设置.心跳模型.提供方);
  }

  async function 调换模型(参数) {
    const 换 = await 拿能力("发动机.换模型");
    if (!换) throw new Error("发动机插件没装，换不了模型");
    return 换(参数);
  }

  /**
   * 叫醒前把这条对话临时切到心跳模型；切不过去就照原模型发，不拦。
   * 换过的记一笔，等「说完了 / 出错 / 停了」再换回原模型。
   */
  async function 切到心跳模型(对话编号, 板块名) {
    if (!有心跳模型()) return { 切了: false };
    if (等着换回.has(对话编号)) return { 切了: true, 已经在等: true };
    const 看 = await 拿能力("发动机.看对话");
    if (!看) {
      记日志("错误", `心跳模型：${板块名 ?? 对话编号} 看不了对话，照原模型发`);
      return { 切了: false };
    }
    let 现状;
    try {
      现状 = await 看({ 对话编号 });
    } catch (错误) {
      记日志("错误", `心跳模型：${板块名 ?? 对话编号} 看不了对话，照原模型发`, {
        错误: 错误?.message ?? String(错误),
      });
      return { 切了: false };
    }
    const 当前 = 现状?.模型 ?? {};
    const 原提供方 = typeof 当前.提供方 === "string" ? 当前.提供方 : "";
    const 原型号 = typeof 当前.型号 === "string" ? 当前.型号 : "";
    if (原提供方 === 设置.心跳模型.提供方 && 原型号 === 设置.心跳模型.型号) {
      return { 切了: false, 已经是: true };
    }
    if (!原提供方) {
      记日志("错误", `心跳模型：${板块名 ?? 对话编号} 看不出原来用哪个模型，照原模型发`);
      return { 切了: false };
    }
    try {
      await 调换模型({
        对话编号,
        提供方: 设置.心跳模型.提供方,
        型号: 设置.心跳模型.型号,
        思考: 设置.心跳思考,
        写回: false,
      });
    } catch (错误) {
      记日志("错误", `心跳模型：${板块名 ?? 对话编号} 换不过去，照原模型发`, {
        错误: 错误?.message ?? String(错误),
      });
      return { 切了: false };
    }
    等着换回.set(对话编号, {
      板块: 板块名 ?? null,
      原提供方,
      原型号,
      原思考:
        typeof 现状.思考 === "string" && 现状.思考.trim() ? 现状.思考.trim() : null,
      换的时间: Date.now(),
    });
    记日志(
      "心跳模型",
      `切过去：${板块名 ?? 对话编号} ${设置.心跳模型.提供方}/${设置.心跳模型.型号}`,
    );
    return { 切了: true };
  }

  /** 换回这一条对话原来的模型；失败就留着，下次敲钟再试。 */
  async function 换回原模型(对话编号, 原因) {
    const 等 = 等着换回.get(对话编号);
    if (!等) return false;
    等着换回.delete(对话编号);
    try {
      await 调换模型({
        对话编号,
        提供方: 等.原提供方,
        型号: 等.原型号,
        ...(等.原思考 ? { 思考: 等.原思考 } : {}),
        写回: false,
      });
    } catch (错误) {
      等着换回.set(对话编号, 等);
      记日志("错误", `换回：${等.板块 ?? 对话编号} 没换回去，下次敲钟再试`, {
        错误: 错误?.message ?? String(错误),
      });
      return false;
    }
    记日志("心跳模型", `换回：${等.板块 ?? 对话编号} ${等.原提供方}/${等.原型号}`, {
      原因,
    });
    return true;
  }

  /** 等太久没等到说完事件：下次敲钟时也换回去。 */
  async function 兜底换回() {
    const 上限 = 设置.换回最多等几分钟 * 60 * 1000;
    for (const [对话编号, 等] of [...等着换回]) {
      if (Date.now() - 等.换的时间 < 上限) continue;
      await 换回原模型(对话编号, "等太久没等到说完，兜底换回");
    }
  }

  /** 总钟发话统一走这里：先临时换到心跳模型，再发。 */
  async function 用心跳模型发({ 对话编号, 文字, 板块 }) {
    const 发话 = await 拿能力("发动机.发一句话");
    if (!发话) throw new Error("发动机插件没装，发不了话");
    await 切到心跳模型(对话编号, 板块);
    return 发话({ 对话编号, 文字 });
  }

  /** 第一次启动：默认暂停，并写「装过」标记，之后不再自动建暂停文件。 */
  function 确保装过() {
    fs.mkdirSync(自己目录, { recursive: true });
    if (fs.existsSync(装过路径)) return;
    if (!fs.existsSync(暂停路径)) {
      写文本(暂停路径, "默认暂停。主人说开，就把这个文件删掉。\n");
    }
    写文本(装过路径, `${new Date().toISOString()}\n`);
  }

  function 暂停着吗() {
    return fs.existsSync(暂停路径);
  }

  function 余额停着吗() {
    return fs.existsSync(余额停路径);
  }

  function 读上次() {
    const 内容 = 读json(上次路径);
    if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) return {};
    const 结果 = {};
    for (const [键, 值] of Object.entries(内容)) {
      if (typeof 值 === "string") 结果[键] = 值;
    }
    return 结果;
  }

  function 写上次(表) {
    // 只留最近 7 天的记录，免得文件越写越大。
    const 界线 = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const 留下 = {};
    for (const [键, 值] of Object.entries(表)) {
      const 时间 = Date.parse(值);
      if (Number.isFinite(时间) && 时间 >= 界线) 留下[键] = 值;
    }
    写json(上次路径, 留下);
  }

  function 读醒过() {
    const 内容 = 读json(醒过路径);
    if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) return {};
    const 结果 = {};
    for (const [板块, 时间] of Object.entries(内容)) {
      if (typeof 时间 === "string" && Number.isFinite(Date.parse(时间))) 结果[板块] = 时间;
    }
    return 结果;
  }

  function 写醒过(表) {
    const 界线 = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const 留下 = {};
    for (const [板块, 时间] of Object.entries(表)) {
      const 数 = Date.parse(时间);
      if (Number.isFinite(数) && 数 >= 界线) 留下[板块] = 时间;
    }
    写json(醒过路径, 留下);
  }

  function 读醒对话() {
    const 内容 = 读json(醒对话路径);
    if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) return {};
    const 结果 = {};
    for (const [板块, 编号] of Object.entries(内容)) {
      if (typeof 编号 === "string" && 编号.trim()) 结果[板块] = 编号.trim();
    }
    return 结果;
  }

  function 写醒对话(表) {
    写json(醒对话路径, 表);
  }

  async function 取最近心声(板块名) {
    const 空 = { 上次结果: null, 下次醒: null };
    const 心声 = await 拿能力("心声.最近");
    if (!心声) return 空;
    try {
      const 结果 = await 心声({ 板块: 板块名 });
      if (!结果 || typeof 结果 !== "object") return 空;
      const 上次结果 =
        结果.上次结果 && typeof 结果.上次结果 === "object" ? 结果.上次结果 : null;
      const 下次醒 =
        typeof 结果.下次醒 === "string" && Number.isFinite(Date.parse(结果.下次醒))
          ? new Date(结果.下次醒)
          : null;
      return { 上次结果, 下次醒 };
    } catch {
      return 空;
    }
  }

  function 算该醒(现在, 上次醒, 提议) {
    if (!上次醒) {
      if (提议 && 现在.getTime() < 提议.getTime()) {
        return { 该醒: false, 最长到期: false, 目标: 提议 };
      }
      return { 该醒: true, 最长到期: false, 目标: null };
    }
    const 最短到 = new Date(上次醒.getTime() + 设置.最短间隔分钟 * 60 * 1000);
    const 最长到 = new Date(上次醒.getTime() + 设置.最长间隔分钟 * 60 * 1000);
    if (现在.getTime() < 最短到.getTime()) {
      return { 该醒: false, 最长到期: false, 目标: 最短到 };
    }
    if (现在.getTime() >= 最长到.getTime()) {
      return { 该醒: true, 最长到期: true, 目标: 最长到 };
    }
    let 目标;
    if (提议) {
      目标 = new Date(提议.getTime());
      if (目标.getTime() < 最短到.getTime()) 目标 = 最短到;
      if (目标.getTime() > 最长到.getTime()) 目标 = 最长到;
    } else {
      目标 = new Date(上次醒.getTime() + 设置.默认间隔分钟 * 60 * 1000);
    }
    return { 该醒: 现在.getTime() >= 目标.getTime(), 最长到期: false, 目标 };
  }

  function 找动静(文件夹, 上次醒) {
    const 基线 = 上次醒 ? 上次醒.getTime() : 0;
    const 变了 = [];
    for (const 模板 of 设置.动静来源) {
      const 相对 = 模板.replaceAll("{板块}", 文件夹);
      const 绝对 = path.resolve(根, 相对);
      if (!(绝对 === 根 || 绝对.startsWith(根 + path.sep))) continue;
      const 最新 = 路径最新修改(绝对);
      if (最新 === null || 最新 <= 基线) continue;
      const 显示 = path.relative(根, 绝对).split(path.sep).join("/") || ".";
      if (!变了.includes(显示)) 变了.push(显示);
    }
    return 变了;
  }

  async function 找板块对话(板块名, 缓存) {
    if (缓存 && 缓存.has(板块名)) return 缓存.get(板块名);
    const 找编号 = await 拿能力("板块.对话编号");
    let 编号 = null;
    if (找编号) {
      try {
        const 结果 = await 找编号({ 名字: 板块名 });
        编号 = typeof 结果?.对话编号 === "string" ? 结果.对话编号 : null;
      } catch {
        编号 = null;
      }
    }
    if (缓存) 缓存.set(板块名, 编号);
    return 编号;
  }

  async function 看对话忙(对话编号, 强制 = false) {
    if ((!强制 && !设置.忙就推后) || !对话编号) return false;
    const 看 = await 拿能力("发动机.看对话");
    if (!看) return false;
    try {
      return Boolean((await 看({ 对话编号 }))?.忙);
    } catch {
      return false;
    }
  }

  function 整理醒来说明() {
    const 兜底 = "看一圈，判断要不要做点什么，最后用『醒来回报』工具回报";
    const 绝对 = path.resolve(根, 设置.醒来说明文件);
    if (!(绝对 === 根 || 绝对.startsWith(根 + path.sep))) return 兜底;
    const 文本 = 读文本(绝对);
    return 文本 && 文本.trim() ? 文本.trim() : 兜底;
  }

  /** 探索开关开着时，带进叫醒的话里的那一段；说明文件不在就用一句兜底。 */
  function 整理探索说明() {
    const 兜底 =
      "没有更要紧的事时，可以挑一件感兴趣的、或主人最近研究的去琢磨，交给只读帮手去查。";
    const 绝对 = path.resolve(根, 设置.探索说明文件);
    if (!(绝对 === 根 || 绝对.startsWith(根 + path.sep))) return 兜底;
    const 文本 = 读文本(绝对);
    return 文本 && 文本.trim() ? 文本.trim() : 兜底;
  }

  function 拼醒话(板块, 现在, 变动, 心声) {
    const 行们 = [`醒一醒（${本地日期(现在)} ${时间点(现在)}）`, ""];
    行们.push(整理醒来说明());
    if (设置.探索) {
      行们.push("", "【可以去探索】", 整理探索说明());
    }
    if (板块.醒来看什么) {
      行们.push("", "本板块清单：", 板块.醒来看什么);
    }
    if (心声?.上次结果) {
      const 上 = 心声.上次结果;
      let 时间文字 = "";
      if (typeof 上.时间 === "string" && Number.isFinite(Date.parse(上.时间))) {
        const 日期 = new Date(上.时间);
        时间文字 = `${本地日期(日期)} ${时间点(日期)}`;
      }
      const 头 = 时间文字 ? `上次结果（${时间文字}）` : "上次结果";
      const 内容 = [上.结果, 上.一句话].filter((项) => typeof 项 === "string" && 项.trim());
      行们.push("", `${头}：${内容.join(" · ")}`);
    }
    行们.push("", "这段时间变了：");
    if (变动.length > 0) {
      for (const 路径 of 变动) 行们.push(`- ${路径}`);
    } else {
      行们.push("没什么新动静，到点了自己想一想。");
    }
    return 行们.join("\n");
  }

  async function 取小对话工具(板块) {
    const 配置 = 读json(path.join(根, "板块", 板块.文件夹, "配置.json"));
    const 专属 = new Set(
      Array.isArray(配置?.专属插件)
        ? 配置.专属插件.filter((名) => typeof 名 === "string" && 名.trim())
        : [],
    );
    const 工具 = [];
    if (Array.isArray(配置?.工具)) {
      for (const 名 of 配置.工具) {
        if (typeof 名 === "string" && 名.trim()) 工具.push(名.trim());
      }
    } else {
      工具.push("read", "write", "edit", "bash", "grep", "find", "ls");
    }
    const 列 = await 拿能力("发动机.工具列表");
    if (Array.isArray(列)) {
      for (const 项 of 列) {
        if (!项 || typeof 项.工具名 !== "string" || !项.工具名.trim()) continue;
        if (项.类型 === "公共" || 专属.has(项.来源插件)) 工具.push(项.工具名.trim());
      }
    }
    return [...new Set(工具)];
  }

  async function 关上一条小对话(板块名) {
    const 表 = 读醒对话();
    const 旧 = 表[板块名];
    if (!旧) return;
    delete 表[板块名];
    写醒对话(表);
    const 关 = await 拿能力("发动机.关对话");
    if (!关) return;
    try {
      await 关({ 对话编号: 旧 });
    } catch {
      // 上一条已经关了就算了。
    }
  }

  async function 开小对话(板块) {
    await 关上一条小对话(板块.名字);
    const 开 = await 拿能力("发动机.开对话");
    if (!开) throw new Error("发动机插件没装，开不了小对话");
    const 参数 = { 名字: 板块.名字 };
    const 工具 = await 取小对话工具(板块);
    if (工具.length > 0) 参数.工具 = 工具;
    // 醒在小对话：新开的那条直接用心跳模型，不用再换回。
    if (有心跳模型()) {
      参数.模型 = { 提供方: 设置.心跳模型.提供方, 型号: 设置.心跳模型.型号 };
      参数.思考 = 设置.心跳思考;
    }
    let 结果;
    try {
      结果 = await 开(参数);
    } catch (错误) {
      if (!参数.模型) throw 错误;
      // 心跳模型开不起来（比如没登录）也别卡住叫醒：退回板块原来的模型开。
      记日志("错误", `醒一醒：${板块.名字} 用心跳模型开小对话失败，改用原模型开`, {
        错误: 错误?.message ?? String(错误),
      });
      delete 参数.模型;
      delete 参数.思考;
      结果 = await 开(参数);
    }
    const 编号 = typeof 结果?.对话编号 === "string" ? 结果.对话编号 : null;
    if (!编号) throw new Error("发动机没给出小对话的编号");
    const 表 = 读醒对话();
    表[板块.名字] = 编号;
    写醒对话(表);
    return 编号;
  }

  async function 叫醒板块(板块, 现在, 缓存) {
    const 名单 = 设置.醒一醒板块;
    if (
      名单.length > 0 &&
      !名单.includes(板块.名字) &&
      !名单.includes(板块.文件夹)
    ) {
      return { 叫了: false, 原因: "不在名单里" };
    }
    if (!在活跃时段(现在, 设置.活跃开始, 设置.活跃结束)) {
      return { 叫了: false, 原因: "不在活跃时段" };
    }

    const 心声 = await 取最近心声(板块.名字);
    const 醒过 = 读醒过();
    const 上次醒 =
      typeof 醒过[板块.名字] === "string" ? new Date(醒过[板块.名字]) : null;
    const 判断 = 算该醒(现在, 上次醒, 心声.下次醒);
    if (!判断.该醒) return { 叫了: false, 原因: "还不到点" };

    const 变动 = 找动静(板块.文件夹, 上次醒);
    if (设置.没动静跳过 && !判断.最长到期 && 变动.length === 0) {
      记日志("醒一醒", `醒一醒：${板块.名字} 没动静，先不叫`);
      return { 叫了: false, 原因: "没动静" };
    }

    let 主对话编号 = null;
    if (设置.忙就推后) {
      主对话编号 = await 找板块对话(板块.名字, 缓存);
      if (!主对话编号) {
        记日志("错误", `醒一醒：${板块.名字} 找不到主对话`);
        return { 叫了: false, 原因: "没主对话" };
      }
      if (await 看对话忙(主对话编号)) {
        记日志("醒一醒", `醒一醒：${板块.名字} 正忙，下一分钟再看`);
        return { 叫了: false, 原因: "忙" };
      }
    }

    let 对话编号 = 主对话编号;
    let 开了小对话 = false;
    try {
      if (设置.醒在哪 === "小对话") {
        对话编号 = await 开小对话(板块);
        开了小对话 = true;
      }
      if (!对话编号) 对话编号 = await 找板块对话(板块.名字, 缓存);
      if (!对话编号) throw new Error(`板块「${板块.名字}」的常驻对话没起来`);

      const 文字 = 拼醒话(板块, 现在, 变动, 心声);
      const 发送 = await 用心跳模型发({ 对话编号, 文字, 板块: 板块.名字 });
      if (发送?.已收下 !== true || 发送?.对方忙 === true) {
        throw new Error(发送?.对方忙 ? "板块正忙，消息只进了排队" : "发动机没发出去");
      }
    } catch (错误) {
      if (开了小对话 && 对话编号) {
        try {
          const 关 = await 拿能力("发动机.关对话");
          await 关?.({ 对话编号 });
        } catch {
          // 小对话关不掉不影响下一次。
        }
        const 表 = 读醒对话();
        delete 表[板块.名字];
        写醒对话(表);
      }
      记日志("错误", `醒一醒：${板块.名字} 没发出去`, {
        错误: 错误?.message ?? String(错误),
      });
      return { 叫了: false, 原因: "发失败" };
    }

    醒过[板块.名字] = 现在.toISOString();
    写醒过(醒过);
    发("总钟.醒一醒", {
      板块: 板块.名字,
      时间: 现在.toISOString(),
      对话编号,
    });
    记日志("醒一醒", `醒一醒：${板块.名字}`, { 对话编号, 变动 });
    return { 叫了: true, 板块: 板块.名字, 对话编号, 变动 };
  }

  function 加待办(行) {
    const 文件 = path.join(根, "共享", "待办板.md");
    let 文本 = 读文本(文件);
    if (文本 === null) {
      文本 = "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n";
    }
    if (文本.split(/\r?\n/).some((项) => 项.trim() === 行.trim())) return;
    const 行们 = 文本.split(/\r?\n/);
    const 标题 = 行们.findIndex((项) => /^#\s+/.test(项));
    if (标题 < 0) {
      行们.unshift(行);
    } else {
      let 插入 = 标题 + 1;
      while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
      行们.splice(插入, 0, 行);
    }
    写文本(文件, 行们.join("\n"));
  }

  /** 余额报错：写停牌、待办板一行、发事件；同一时间只报一次。 */
  function 处理对话出错(数据 = {}) {
    const 错误文字 = String(数据?.错误 ?? "");
    if (!/insufficient|quota|余额|额度|credit|billing|rate limit exceeded/i.test(错误文字)) {
      return;
    }
    if (余额停着吗()) return;
    写文本(
      余额停路径,
      `时间：${new Date().toISOString()}\n错误：${错误文字}\n删掉这个文件就恢复。\n`,
    );
    加待办("要主人处理：模型额度可能用完了");
    记日志("余额", "看到额度用完一类报错，先停掉所有叫醒和派单", {
      错误: 错误文字,
      对话编号: 数据?.对话编号 ?? null,
      名字: 数据?.名字 ?? null,
    });
    发("余额.用完", {
      错误: 错误文字,
      对话编号: 数据?.对话编号 ?? null,
      名字: 数据?.名字 ?? null,
      时间: new Date().toISOString(),
    });
  }

  function 订(名, 函数) {
    if (typeof 订阅 !== "function") return;
    try {
      const 退 = 订阅(名, 函数);
      if (typeof 退 === "function") 退订们.push(退);
    } catch {
      // 订不上不影响别的。
    }
  }

  订("对话.出错", (数据) => {
    处理对话出错(数据);
    return 换回原模型(数据?.对话编号, "出错");
  });
  订("对话.说完了", (数据) => 换回原模型(数据?.对话编号, "说完了"));
  订("对话.停了", (数据) => 换回原模型(数据?.对话编号, "停了"));

  function 取现在(值) {
    if (值 === undefined || 值 === null || 值 === "") return new Date();
    const 日期 = 值 instanceof Date ? new Date(值.getTime()) : new Date(值);
    if (Number.isNaN(日期.getTime())) throw new Error(`「现在」不是合法时间：${值}`);
    return 日期;
  }

  /**
   * 内存占用百分比。
   * macOS 的 os.freemem() 只算「完全空闲」，会把大量可回收的 inactive 也算成占用，
   * 经常一上来就 99%，总钟就永远不叫了。这里在 macOS 上用 vm_stat 把 free + inactive
   * + speculative 算成可用；别的系统照 os.freemem()。取不到就退回 os.freemem()。
   */
  function 读内存占用() {
    const 总量 = os.totalmem();
    if (!总量) return 0;
    if (process.platform === "darwin") {
      try {
        const 文本 = execFileSync("vm_stat", [], { encoding: "utf8", timeout: 2000 });
        const 页大小 = Number(/page size of (\d+) bytes/.exec(文本)?.[1] ?? 0);
        if (页大小 > 0) {
          const 取页 = (名) => Number(new RegExp(`^${名}:\\s+(\\d+)\\.`, "m").exec(文本)?.[1] ?? 0);
          const 可用页 = 取页("Pages free") + 取页("Pages inactive") + 取页("Pages speculative");
          if (可用页 > 0) return Math.max(0, Math.min(100, (1 - (可用页 * 页大小) / 总量) * 100));
        }
      } catch {
        // vm_stat 不在或不让跑，就退回 os.freemem()。
      }
      try {
        const 文本 = execFileSync("memory_pressure", [], { encoding: "utf8", timeout: 2000 });
        const 空闲 = Number(/System-wide memory free percentage:\s*(\d+)%/.exec(文本)?.[1]);
        if (Number.isFinite(空闲)) return Math.max(0, Math.min(100, 100 - 空闲));
      } catch {
        // memory_pressure 也不在，就用 os.freemem()。
      }
    }
    return Math.max(0, Math.min(100, (1 - os.freemem() / 总量) * 100));
  }

  /** CPU、内存各采几次取平均；测试里用环境变量换掉真采样。 */
  async function 测负载() {
    const 假CPU = Number(process.env["叹生_假负载"]);
    const 假内存 = Number(process.env["叹生_假内存"]);
    const 有假CPU = process.env["叹生_假负载"] !== undefined && Number.isFinite(假CPU);
    const 有假内存 = process.env["叹生_假内存"] !== undefined && Number.isFinite(假内存);

    if (有假CPU || 有假内存) {
      return {
        CPU: 有假CPU ? 假CPU : 0,
        内存: 有假内存 ? 假内存 : 0,
        假的: true,
      };
    }

    const 次数 = 设置.采样次数;
    let 合计 = 0;
    for (let 序 = 0; 序 < 次数; 序++) {
      const 前 = os.cpus();
      await 睡(设置.采样间隔毫秒);
      const 后 = os.cpus();
      合计 += 算忙比例(前, 后);
    }
    return {
      CPU: (合计 / 次数) * 100,
      内存: 读内存占用(),
      假的: false,
    };
  }

  async function 敲一次(参数 = {}) {
    确保装过();
    const 现在 = 取现在(参数?.现在);
    // 上次临时换过模型、又一直没等到说完的，先兜底换回去。
    await 兜底换回();
    const { 规则们, 看不懂, 板块们 } = 读全部心跳(根, (说明) => {
      if (报过看不懂.has(说明)) return;
      报过看不懂.add(说明);
      记日志("看不懂", 说明);
    });
    const 结果 = { 敲了: 0, 发了: [], 醒了: [], 看不懂, 时间: 现在.toISOString() };

    if (暂停着吗()) {
      记日志("挡住", "暂停开关开着，谁都没叫");
      return { ...结果, 挡住: "暂停" };
    }

    const 负载 = await 测负载();
    if (负载.CPU >= 设置.负载阈值 || 负载.内存 >= 设置.负载阈值) {
      const 太高 = 负载.CPU >= 设置.重活阈值 || 负载.内存 >= 设置.重活阈值;
      if (太高) {
        发("负载.太高", {
          重活: true,
          CPU: 负载.CPU,
          内存: 负载.内存,
          时间: 现在.toISOString(),
        });
      }
      记日志("挡住", 太高 ? "负载太高，连重活也停" : "负载太高，先不叫", 负载);
      return { ...结果, 挡住: "负载", 负载 };
    }

    if (余额停着吗()) {
      记日志("挡住", "余额停着，谁都没叫");
      return { ...结果, 挡住: "余额" };
    }

    const 上次 = 读上次();
    const 对话缓存 = new Map();
    const 窗口起点 = new Date(现在.getTime() - 设置.补敲窗口分钟 * 60 * 1000);

    for (const 规则 of 规则们) {
      let 候选们 = 枚举到点(规则, 窗口起点, 现在);
      // 「每 N 分钟」只补最近一个点，不连补一串。
      if (规则.类型 === "每N分钟" && 候选们.length > 1) {
        候选们 = [候选们[候选们.length - 1]];
      }

      for (const 点 of 候选们) {
        const 键 = 上次键(规则, 点);
        if (上次[键]) continue;
        try {
          const 对话编号 = await 找板块对话(规则.板块, 对话缓存);
          if (!对话编号) throw new Error(`板块「${规则.板块}」的常驻对话没起来`);
          if (await 看对话忙(对话编号, true)) {
            throw new Error("板块正忙，下一分钟再试");
          }

          const 发送 = await 用心跳模型发({
            对话编号,
            文字: `到点了：${规则.要做的事}`,
            板块: 规则.板块,
          });
          if (发送?.已收下 === false || 发送?.对方忙 === true) {
            throw new Error(发送?.对方忙 ? "板块正忙，消息只进了排队" : "发动机没发出去");
          }

          // 真发出去了才记；挡住、忙、发失败都不记，下一分钟再试。
          上次[键] = 现在.toISOString();
          写上次(上次);

          结果.敲了 += 1;
          结果.发了.push({
            板块: 规则.板块,
            要做的事: 规则.要做的事,
            时间: 点.toISOString(),
          });
          发("总钟.到点", {
            板块: 规则.板块,
            要做的事: 规则.要做的事,
            时间: 点.toISOString(),
          });
          记日志(
            "叫醒",
            `叫醒 ${规则.板块}：${规则.要做的事}（${本地日期(点)} ${时间点(点)}）`,
            { 对话编号 },
          );
        } catch (错误) {
          记日志("错误", `叫醒 ${规则.板块} 没成功`, {
            要做的事: 规则.要做的事,
            到点: 点.toISOString(),
            错误: 错误?.message ?? String(错误),
          });
        }
      }

      // 比补敲窗口更早、又没记过的点，不补，只留一行日志。
      const 旧点 = 最近到点(规则, new Date(窗口起点.getTime() - 1));
      if (旧点) {
        const 旧键 = 上次键(规则, 旧点);
        if (!上次[旧键] && !报过错过.has(旧键)) {
          报过错过.add(旧键);
          记日志(
            "错过",
            `错过：${规则.板块}/心跳.md 第 ${规则.行号} 行 ${本地日期(旧点)} ${时间点(旧点)} 那一次（超出补敲窗口，不补）`,
          );
        }
      }
    }

    if (设置.醒一醒) {
      for (const 板块 of 板块们) {
        try {
          const 一条 = await 叫醒板块(板块, 现在, 对话缓存);
          if (一条.叫了) 结果.醒了.push(一条);
        } catch (错误) {
          记日志("错误", `醒一醒：${板块.名字} 检查出错`, {
            错误: 错误?.message ?? String(错误),
          });
        }
      }
    }

    return 结果;
  }

  function 启动() {
    if (已清理) return;
    确保装过();
    const { 看不懂 } = 读全部心跳(根);
    for (const 说明 of 看不懂) {
      if (报过看不懂.has(说明)) continue;
      报过看不懂.add(说明);
      console.warn(`⚠ ${说明}`);
      记日志("看不懂", 说明);
    }
    if (定时器) return;
    定时器 = setInterval(() => {
      void 敲一次().catch((错误) => {
        记日志("错误", "定时敲钟出错", { 错误: 错误?.message ?? String(错误) });
      });
    }, 设置.间隔毫秒);
    if (typeof 定时器.unref === "function") 定时器.unref();
  }

  function 清理() {
    if (已清理) return;
    已清理 = true;
    if (定时器) clearInterval(定时器);
    定时器 = null;
    for (const 退 of 退订们) {
      try {
        退?.();
      } catch {
        // 订阅已经没了就算了。
      }
    }
    退订们.length = 0;
  }

  return {
    设置,
    路径们: {
      自己目录,
      装过路径,
      上次路径,
      余额停路径,
      暂停路径,
      醒过路径,
      醒对话路径,
    },
    启动,
    敲一次,
    测负载,
    清理,
  };
}
