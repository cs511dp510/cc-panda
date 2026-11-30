// bin/check 的一项：发消息的拒收日志不能成为"密钥泄漏的下水道"。
//
// 背景（会-1794240634510-0182）：被拒的消息会留痕到 data/插件/发消息/拒.jsonl，
// 留痕是为了事后能查"为什么这条被拦"，但**留痕本身不许把密钥原文写进去**。
// 所以这条检查做两件事：
//   1. 每行要有「摘要」（人一眼能看出拒的是什么，又不含原文）；
//   2. 整行文本里不许出现密钥特征（sk-ant / ghp_ / PRIVATE KEY 之类的头）。
//
// 只看尾部若干行：日志是 append-only，老的被拒记录不再重扫，免得一条历史脏数据
// 让体检永远红。行数可调：默认设置里的「体检_拒日志行数」，没有就是 50。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 相对位置 = ["data", "插件", "发消息", "拒.jsonl"];
const 默认行数 = 50;

/** 密钥特征：命中任意一条就算漏了原文。前两条与会上的要求对齐。 */
const 密钥特征 = [
  [/sk-ant-[A-Za-z0-9_-]{8,}/, "sk-ant 密钥"],
  [/ghp_[A-Za-z0-9]{20,}/, "GitHub token"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "私钥头"],
  [/sk-[A-Za-z0-9_-]{16,}/, "sk- 密钥"],
];

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

function 取行数(根) {
  const 设置 = 读json(path.join(插件目录, "默认设置.json")) ?? {};
  const 项目设置 = 读json(path.join(根, "config", "本机.json"))?.发消息 ?? {};
  const 数 = Number(项目设置.体检_拒日志行数 ?? 设置.体检_拒日志行数);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 默认行数;
}

/** 摘要算不算有：非空字符串，且不是"（没写）"这类占位。 */
function 有摘要(条) {
  const 摘要 = typeof 条.摘要 === "string" ? 条.摘要.trim() : "";
  return 摘要.length > 0 && 摘要 !== "（没写）" && 摘要 !== "-";
}

export async function 体检({ 根 } = {}) {
  if (!根) throw new Error("发消息体检需要项目根");
  const 文件 = path.join(根, ...相对位置);
  if (!fs.existsSync(文件)) return []; // 还没拒过任何消息：正常。

  let 行们;
  try {
    行们 = fs
      .readFileSync(文件, "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim());
  } catch (错误) {
    return [`发消息：拒.jsonl 读不出来（${错误?.message ?? 错误}）`];
  }

  const 行数 = 取行数(根);
  const 尾 = 行们.slice(-行数);
  const 起始行号 = 行们.length - 尾.length + 1;
  const 问题 = [];

  尾.forEach((原文, 序) => {
    const 行号 = 起始行号 + 序;

    // 1. 密钥特征（对原文查，坏 JSON 也要查）
    for (const [正则, 说法] of 密钥特征) {
      if (正则.test(原文)) {
        const 位置 = 原文.search(正则);
        问题.push(
          `发消息：拒.jsonl 第 ${行号} 行里有${说法}的原文` +
            `（位置 ${位置}，前 12 字：${原文.slice(Math.max(0, 位置 - 4), 位置 + 8)}…）。` +
            "拒收日志只许留摘要，不许留原文",
        );
        break;
      }
    }

    // 2. 有没有摘要
    let 条;
    try {
      条 = JSON.parse(原文);
    } catch {
      问题.push(`发消息：拒.jsonl 第 ${行号} 行不是合法 JSON，没法确认有没有摘要`);
      return;
    }
    if (!有摘要(条)) {
      问题.push(
        `发消息：拒.jsonl 第 ${行号} 行没有「摘要」字段（原因：${String(条.原因 ?? "（没写）").slice(0, 40)}）`,
      );
    }
  });

  return 问题;
}
