// bin/check 的一项：消息台账每行都能解析；回执指向的消息编号都存在。
import fs from "node:fs";
import path from "node:path";

export async function 体检({ 根 } = {}) {
  if (!根) throw new Error("交流体检需要项目根");
  const 问题 = [];
  const 文件 = path.join(根, "共享", "台账", "消息.jsonl");

  let 文本 = "";
  try {
    文本 = fs.readFileSync(文件, "utf8");
  } catch {
    // 还没发过消息：没有台账也算正常。
    return 问题;
  }

  const 行们 = [];
  const 有编号 = new Set();
  let 序 = 0;

  for (const 行 of 文本.split(/\r?\n/)) {
    序 += 1;
    if (!行.trim()) continue;

    let 条;
    try {
      条 = JSON.parse(行);
    } catch (错误) {
      问题.push(`共享/台账/消息.jsonl 第 ${序} 行不是合法 JSON：${错误?.message ?? 错误}`);
      continue;
    }
    if (!条 || typeof 条 !== "object" || Array.isArray(条)) {
      问题.push(`共享/台账/消息.jsonl 第 ${序} 行不是一个对象`);
      continue;
    }
    行们.push(条);
    if (typeof 条.编号 === "string" && 条.编号.trim()) 有编号.add(条.编号);
  }

  for (const 条 of 行们) {
    // 成功的回执（发出 + 回执动作）才要求指向一条真消息；
    // 被退回的回执不查，免得发送方写错编号就把体检弄红。
    const 要查 =
      条.动作 === "回执" || (条.动作 === "发出" && 条.类型 === "回执");
    if (!要查) continue;
    const 回的是 = typeof 条.回的是 === "string" ? 条.回的是.trim() : "";
    if (!回的是) {
      问题.push(`消息台账里的回执没写「回的是」：${条.编号 ?? "（没编号）"}`);
    } else if (!有编号.has(回的是)) {
      问题.push(
        `消息台账里的回执指向不存在的消息：${回的是}（回执行 ${条.编号 ?? "（没编号）"}）`,
      );
    }
  }

  return 问题;
}
