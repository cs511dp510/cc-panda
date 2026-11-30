// 消息台账：共享/台账/消息.jsonl，一行一条，只追加，不改旧行。
// 05b 的看门狗不 import 这个文件；它照 插件/交流/README.md 的格式自己读。
import fs from "node:fs";
import path from "node:path";

/** 追加一行；目录不在就建。 */
export function 追加台账(文件, 行) {
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.appendFileSync(文件, `${JSON.stringify(行)}\n`, "utf8");
}

/** 读台账。坏行跳过（bin/check 的体检会另外报出来）。 */
export function 读台账(文件) {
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
      if (条 && typeof 条 === "object" && !Array.isArray(条)) 行们.push(条);
    } catch {
      // 坏行跳过；bin/check 会报。
    }
  }
  return 行们;
}

/**
 * 按编号把各行合起来，算出每条消息现在是什么状态。
 * 字段取第一次出现的值，动作按文件顺序全部记下来。
 */
export function 算消息状态(行们) {
  const 表 = new Map();
  for (const 行 of 行们) {
    if (!行 || typeof 行 !== "object") continue;
    const 编号 = typeof 行.编号 === "string" ? 行.编号 : "";
    if (!编号) continue;

    let 项 = 表.get(编号);
    if (!项) {
      项 = {
        编号,
        字段: {},
        动作们: [],
        动作集: new Set(),
        最后动作: null,
        最后时间: null,
      };
      表.set(编号, 项);
    }

    项.动作们.push(行.动作 ?? null);
    项.动作集.add(行.动作);
    for (const 键 of ["谁", "给谁", "类型", "同一件事", "要回执", "回的是", "原因"]) {
      if (项.字段[键] === undefined && 行[键] !== undefined) 项.字段[键] = 行[键];
    }
    if (行.动作) 项.最后动作 = 行.动作;
    if (行.时间) 项.最后时间 = 行.时间;
  }
  return 表;
}

/** 这条消息有没有被销账。 */
export function 已销账(行们, 编号) {
  return 行们.some((行) => 行 && 行.编号 === 编号 && 行.动作 === "销账");
}

/**
 * 列欠账。方向写「给谁」就是「我欠谁」，写「谁」就是「谁欠我」。
 * 只算真的发出过、要回执、还没销账的。
 */
export function 列欠账(行们, 方向, 名字) {
  const 状态 = 算消息状态(行们);
  const 结果 = [];
  for (const [编号, 项] of 状态) {
    if (!项.动作集.has("发出")) continue;
    if (项.字段.要回执 !== true) continue;
    if (项.动作集.has("销账")) continue;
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
  结果.sort((甲, 乙) => String(甲.时间 ?? "").localeCompare(String(乙.时间 ?? "")));
  return 结果;
}
