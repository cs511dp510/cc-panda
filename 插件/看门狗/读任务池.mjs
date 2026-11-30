// 只读任务池的单子文件，自己解析；不 import 任务池插件的代码。
// 单子格式见 插件/任务池/README.md：开头是「- 字段: 值」，最后是「## 备注」。
import fs from "node:fs";
import path from "node:path";

function 解析时间(值) {
  if (typeof 值 !== "string" || !值.trim()) return null;
  const 毫秒 = Date.parse(值.trim());
  return Number.isFinite(毫秒) ? 毫秒 : null;
}

/** 备注行长这样：2026-11-05T12:34:56.000Z · 脑壳 · 待领 · 进池；取最前面那段时间。 */
function 取行时间(行) {
  const 段 = String(行 ?? "").split("·")[0];
  return 解析时间(段) === null ? null : 段.trim();
}

/** 把一张单子解析成看门狗关心的几个字段；认不出编号就算解析不出。 */
function 解析单(文本, 文件名 = "") {
  const 字段 = {};
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
    const 匹配 = /^-\s*([^:：]+)[:：]\s*(.*)$/u.exec(行);
    if (匹配) 字段[匹配[1].trim()] = 匹配[2].trim();
  }

  const 文件编号 = String(文件名 ?? "").replace(/\.md$/u, "");
  const 编号 = String(字段.编号 ?? "").trim() || 文件编号;
  if (!编号) return null;

  const 备注匹配 = /##\s*备注\s*\n([\s\S]*)$/u.exec(String(文本 ?? ""));
  const 备注行们 = (备注匹配?.[1] ?? "")
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean);

  // 最后动静时间：备注里最后一行的时间；没有备注就用「时间」字段。
  let 最后动静时间 = "";
  for (let 序 = 备注行们.length - 1; 序 >= 0; 序--) {
    const 时间 = 取行时间(备注行们[序]);
    if (时间) {
      最后动静时间 = 时间;
      break;
    }
  }
  if (!最后动静时间) 最后动静时间 = String(字段.时间 ?? "").trim();

  // 提醒记录：备注里的「提醒第N次/共M次/隔K分钟：说明」。
  // 上限和间隔以最后一条提醒行为准；单子里还没有提醒行就是 null。
  const 提醒行们 = [];
  for (const 行 of 备注行们) {
    const 匹配 = /提醒第(\d+)次\/共(\d+)次\/隔(\d+)分钟/u.exec(行);
    if (匹配) 提醒行们.push({ 行, 匹配 });
  }
  const 最后提醒 = 提醒行们.length > 0 ? 提醒行们[提醒行们.length - 1] : null;

  return {
    编号,
    消息编号: String(字段.消息编号 ?? "").trim(),
    谁派的: String(字段.谁派的 ?? "").trim(),
    给谁: String(字段.给谁 ?? "").trim(),
    时间: String(字段.时间 ?? "").trim(),
    状态: String(字段.状态 ?? "待领").trim(),
    谁在做: String(字段.谁在做 ?? "").trim(),
    最后动静时间,
    提醒次数: 提醒行们.length,
    提醒上限: 最后提醒 ? Number(最后提醒.匹配[2]) : null,
    提醒间隔分钟: 最后提醒 ? Number(最后提醒.匹配[3]) : null,
    上次提醒时间: 最后提醒 ? (取行时间(最后提醒.行) ?? "") : "",
  };
}

/**
 * 只读扫描 <根>/<目录>/*.md，文件名是数字.md 的才算单子（跳过 紧急标准.md 之类）。
 * 目录不存在、文件读不了、解析不出的，跳过，不抛错。
 */
export function 读任务池(根, 目录 = "共享/任务池") {
  if (!根) return [];
  const 文件夹名 = typeof 目录 === "string" && 目录.trim() ? 目录.trim() : "共享/任务池";
  const 文件夹 = path.resolve(根, 文件夹名);

  let 名单 = [];
  try {
    名单 = fs.readdirSync(文件夹, { withFileTypes: true });
  } catch {
    return [];
  }

  const 单们 = [];
  for (const 项 of 名单) {
    if (!项.isFile()) continue;
    if (!/^\d+\.md$/u.test(项.name)) continue;

    let 文本;
    try {
      文本 = fs.readFileSync(path.join(文件夹, 项.name), "utf8");
    } catch {
      continue;
    }

    const 单 = 解析单(文本, 项.name);
    if (单) 单们.push(单);
  }

  return 单们.sort((甲, 乙) => 甲.编号.localeCompare(乙.编号, "zh"));
}
