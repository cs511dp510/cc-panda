// bin/check 的一项：飞书长连接是不是"反复掉线"。
//
// 为什么要有它：插件日志里「断了」现在分两种——主动断开（我们停插件）和被动断开
// （网络断、服务端踢、重连用尽）。主动的不算问题；**被动的一个都不该有**，超过阈值
// 就说明这条路不稳，得有人看。
//
// 口径（锤子 2026-11-10 定）：读 data/插件/飞书收/日志.jsonl，按时间顺序把「断了」和它之后
// 最近的「连上」配对；配不上的才算一次「断了以后一直没恢复」。主动断开（我们停插件）不报。
// 配对规则只有一处：核心.mjs 的 成对判断；这里只管窗口和阈值，不自己再数一遍。
// 两个数字都可调：默认设置里的 `体检.窗口小时` / `体检.非主动断开上限`，
// config/本机.json 的 飞书收 同名键可以覆盖。测试用 TANSHENG_飞书收日志 指到临时文件。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 判断连接状态 } from "./核心.mjs";

const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 默认窗口小时 = 24;
const 默认上限 = 3;

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

function 取数字(根, 键, 兜底) {
  const 设置 = 读json(path.join(插件目录, "默认设置.json")) ?? {};
  const 项目 = 读json(path.join(根, "config", "本机.json"))?.飞书收 ?? {};
  const 体检 = 设置?.体检 ?? {};
  const 数 = Number(项目[键] ?? 体检[键.replace("体检.", "")] ?? 兜底);
  return Number.isFinite(数) && 数 >= 0 ? 数 : 兜底;
}

function 日志文件(根) {
  const 覆盖 = String(process.env["TANSHENG_飞书收日志"] ?? "").trim();
  if (覆盖) return 覆盖;
  return path.join(根, "data", "插件", "飞书收", "日志.jsonl");
}

export async function 体检({ 根 } = {}) {
  if (!根) throw new Error("飞书收体检需要项目根");
  const 文件 = 日志文件(根);
  if (!fs.existsSync(文件)) return []; // 还没起过：正常。

  let 行们;
  try {
    行们 = fs.readFileSync(文件, "utf8").split(/\r?\n/).filter((行) => 行.trim());
  } catch (错误) {
    return [`飞书收：日志读不出来（${错误?.message ?? 错误}）`];
  }

  const 窗口小时 = 取数字(根, "体检.窗口小时", 默认窗口小时);
  const 上限 = 取数字(根, "体检.非主动断开上限", 默认上限);
  const 起点 = Date.now() - 窗口小时 * 3600 * 1000;

  // 配对只在一处做（核心.mjs 的 成对判断），这里只挑两样：
  //   ① 主动断开不报（我们自己停的，停机不是不稳定）；
  //   ② 时间落在窗口里的才算。
  const 状态 = 判断连接状态(行们);
  const 窗口内 = 状态.未恢复的断开.filter((条) => {
    if (条.主动) return false;
    const 时间 = Date.parse(条.时间 ?? "");
    return Number.isFinite(时间) && 时间 >= 起点;
  });
  if (窗口内.length <= 上限) return [];

  const 例 = 窗口内
    .slice(-3)
    .map((条) => `${String(条.时间).slice(11, 19)} ${条.原因}`)
    .join("；");
  return [
    `飞书收：最近 ${窗口小时} 小时有 ${窗口内.length} 次断开之后一直没恢复（上限 ${上限}）。` +
      `最近几次：${例}。查网络或飞书侧，别当成正常波动`,
  ];
}
