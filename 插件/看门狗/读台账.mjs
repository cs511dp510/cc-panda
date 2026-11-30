// 照 插件/交流/README.md 写明的格式自己读消息台账和事件/动作文件。
// 只读，不 import 交流插件的代码；状态怎么算也照 README。
import fs from "node:fs";
import path from "node:path";

/** 读每行一条的 JSON 文件；坏行单独记下来，不因为一行坏掉就整份不读。 */
export function 读jsonl(文件) {
  const 行们 = [];
  const 坏行们 = [];
  let 文本 = "";
  try {
    文本 = fs.readFileSync(文件, "utf8");
  } catch {
    return { 行们, 坏行们 };
  }

  const 原文 = 文本.split(/\r?\n/);
  for (let 序 = 0; 序 < 原文.length; 序++) {
    const 行 = 原文[序];
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (条 && typeof 条 === "object" && !Array.isArray(条)) 行们.push(条);
      else 坏行们.push({ 行: 序 + 1, 原文: 行, 原因: "不是 JSON 对象" });
    } catch (错误) {
      坏行们.push({ 行: 序 + 1, 原文: 行, 原因: 错误?.message ?? String(错误) });
    }
  }
  return { 行们, 坏行们 };
}

export function 数据目录(根) {
  return path.join(根, "data", "插件", "看门狗");
}

export function 读台账(根) {
  return 读jsonl(path.join(根, "共享", "台账", "消息.jsonl"));
}

export function 读事件(根) {
  return 读jsonl(path.join(数据目录(根), "事件.jsonl"));
}

export function 读动作(根) {
  return 读jsonl(path.join(数据目录(根), "动作.jsonl"));
}

export function 解析时间(值) {
  if (typeof 值 !== "string" || !值.trim()) return null;
  const 毫秒 = Date.parse(值);
  return Number.isFinite(毫秒) ? 毫秒 : null;
}

/**
 * 把同一编号的行合起来，算一条消息的当前状态。
 * 规则见 插件/交流/README.md「怎么算一条消息的当前状态」。
 */
export function 算消息们(台账行们 = []) {
  const 分组 = new Map();

  for (const 行 of 台账行们) {
    if (!行 || typeof 行 !== "object") continue;
    const 编号 = typeof 行.编号 === "string" ? 行.编号.trim() : "";
    if (!编号) continue;
    if (!分组.has(编号)) 分组.set(编号, []);
    分组.get(编号).push(行);
  }

  const 结果 = [];
  for (const [编号, 行们] of 分组) {
    const 发出行 = 行们.find((行) => 行.动作 === "发出");
    // 只有「退回」没有「发出」的，是没发出去的消息，看门狗不管。
    if (!发出行) continue;

    const 取 = (键) => {
      for (const 行 of 行们) {
        if (行[键] !== undefined && 行[键] !== null && 行[键] !== "") return 行[键];
      }
      return null;
    };

    const 投递行们 = 行们.filter((行) => 行.动作 === "送达" || 行.动作 === "送达失败");
    const 最后投递 = 投递行们.length > 0 ? 投递行们[投递行们.length - 1] : null;
    const 催行们 = 行们.filter((行) => 行.动作 === "催");
    const 有效催行们 = 催行们.filter((行) => !行.原因);
    const 最后有效催 = 有效催行们.length > 0 ? 有效催行们[有效催行们.length - 1] : null;
    const 最后一行 = 行们[行们.length - 1];

    const 最后投递动作 = 最后投递?.动作 ?? null;
    const 已送达 = 最后投递动作 === "送达";
    const 已销账 = 行们.some((行) => 行.动作 === "销账");
    const 投递次数 = 投递行们.length;

    结果.push({
      编号,
      谁: 取("谁"),
      给谁: 取("给谁"),
      类型: 取("类型"),
      同一件事: 取("同一件事"),
      要回执: 取("要回执") === true,
      回的是: 取("回的是"),
      发出时间: 发出行.时间 ?? null,
      最后时间: 最后一行?.时间 ?? null,
      最后投递动作,
      最后投递时间: 最后投递?.时间 ?? null,
      退回原因: 行们.filter((行) => 行.动作 === "退回").map((行) => 行.原因 ?? "").pop() ?? null,
      投递次数,
      重送次数: Math.max(0, 投递次数 - 1),
      已送达,
      已销账,
      // 最后一条投递是失败，或者只有发出没有投递，就是没送达。
      没送达: !已送达 && !已销账,
      催过: 有效催行们.length > 0,
      最后催时间: 最后有效催?.时间 ?? null,
    });
  }

  return 结果;
}

/** 同一件事连着失败几次；碰到送达、回执、销账就清零。 */
export function 算连续失败(台账行们 = [], 阈值 = 3) {
  const 连续 = new Map();
  const 结果 = new Map();

  for (const 行 of 台账行们) {
    if (!行 || typeof 行 !== "object") continue;
    const 同一件事 =
      typeof 行.同一件事 === "string" && 行.同一件事.trim() ? 行.同一件事.trim() : null;
    if (!同一件事) continue;

    // 退回是被交流的规矩挡下来的（比如正文太长），不是送达失败，不许算进失败次数。
    if (行.动作 === "送达失败") {
      const 数 = (连续.get(同一件事) ?? 0) + 1;
      连续.set(同一件事, 数);
      if (数 >= 阈值) {
        结果.set(同一件事, {
          同一件事,
          连续失败: 数,
          触发时间: 行.时间 ?? null,
        });
      }
    } else if (行.动作 === "送达" || 行.动作 === "回执" || 行.动作 === "销账") {
      连续.set(同一件事, 0);
      结果.delete(同一件事);
    }
  }

  return 结果;
}

/** 动作文件里已经成功做过的键；失败的不算，下一轮还会重试。 */
export function 算已处理键(动作行们 = []) {
  const 集合 = new Set();
  const 失败词 = ["没在跑", "失败", "出错", "没成功", "已退回", "没过"];

  for (const 行 of 动作行们) {
    if (!行 || typeof 行 !== "object") continue;
    if (typeof 行.键 !== "string" || !行.键) continue;
    if (行.成功 === false) continue;
    if (行.成功 !== true) {
      const 结果 = typeof 行.结果 === "string" ? 行.结果 : "";
      if (失败词.some((词) => 结果.includes(词))) continue;
    }
    集合.add(行.键);
  }

  return 集合;
}
