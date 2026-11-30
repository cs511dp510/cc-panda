// 日志：data/日志/<日期>.jsonl，一行一条，普通文件，随时能看能备份。
import fs from "node:fs";
import path from "node:path";

function 补零(数) {
  return String(数).padStart(2, "0");
}

/** 本地日期，形如 2026-11-02。 */
export function 今天() {
  const 现在 = new Date();
  return `${现在.getFullYear()}-${补零(现在.getMonth() + 1)}-${补零(现在.getDate())}`;
}

function 截短(东西, 上限 = 500) {
  let 文本;
  try {
    文本 = typeof 东西 === "string" ? 东西 : JSON.stringify(东西);
  } catch {
    文本 = String(东西);
  }
  if (文本 === undefined) 文本 = "";
  if (文本.length > 上限) 文本 = 文本.slice(0, 上限) + "……（截断）";
  return 文本;
}

/**
 * 建一个日志器，只往 <根>/data/日志/ 里写。
 * 写(级别, 消息, 数据) 是唯一入口；日志写不进去也不许把主流程搞崩。
 */
export function 建日志({ 根, 目录 } = {}) {
  if (!根) throw new Error("建日志需要项目根");
  const 日志目录 = 目录 ?? path.join(根, "data", "日志");

  function 写(级别, 消息, 数据) {
    const 行 = {
      时间: new Date().toISOString(),
      级别,
      消息: String(消息),
    };
    if (数据 !== undefined) 行.数据 = 数据;
    try {
      fs.mkdirSync(日志目录, { recursive: true });
      fs.appendFileSync(path.join(日志目录, `${今天()}.jsonl`), JSON.stringify(行) + "\n", "utf8");
    } catch {
      // 日志都写不进去时，只能认了：不能因为记日志把正在干的活弄停。
    }
  }

  return {
    写,
    记: 写,
    事件(谁, 名, 数据) {
      写("事件", 名, { 谁, 事件: 名, 数据: 截短(数据) });
    },
    目录: 日志目录,
    路径: path.join(日志目录, `${今天()}.jsonl`),
  };
}

export { 截短 };
