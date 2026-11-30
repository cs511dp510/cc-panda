// 0117：汇总「每次压缩多花的调用次数和钱」。
// 读 data/日志/*.jsonl 里的 发动机.压缩完成 事件（一次压缩一行），单独汇总，不混在总量里。
//
// 跑法：
//   node 任务/0117-压缩花销汇总.mjs
//   node 任务/0117-压缩花销汇总.mjs --从 2026-11-20
//   node 任务/0117-压缩花销汇总.mjs --明细        （把每次压缩也打出来）
//   node 任务/0117-压缩花销汇总.mjs --目录 <某目录>（默认 data/日志；测试用）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 事件名 = "发动机.压缩完成";

const 参数 = process.argv.slice(2);
const 要明细 = 参数.includes("--明细");
const 从位置 = 参数.indexOf("--从");
const 从 = 从位置 >= 0 ? 参数[从位置 + 1] : null;
const 目录位置 = 参数.indexOf("--目录");
const 日志目录 = 目录位置 >= 0 ? path.resolve(参数[目录位置 + 1]) : path.join(项目根, "data", "日志");

function 读行们() {
  if (!fs.existsSync(日志目录)) return [];
  const 行们 = [];
  for (const 文件名 of fs.readdirSync(日志目录).sort()) {
    if (!文件名.endsWith(".jsonl")) continue;
    const 日期 = 文件名.replace(/\.jsonl$/, "");
    if (从 && 日期 < 从) continue;
    let 文本;
    try {
      文本 = fs.readFileSync(path.join(日志目录, 文件名), "utf8");
    } catch {
      continue;
    }
    for (const 行 of 文本.split("\n")) {
      if (!行.trim()) continue;
      let 项;
      try {
        项 = JSON.parse(行);
      } catch {
        continue;
      }
      if (项?.消息 !== 事件名) continue;
      行们.push({ 日期, ...项 });
    }
  }
  return 行们;
}

const 行们 = 读行们();
if (行们.length === 0) {
  console.log(`还没有「${事件名}」记录。`);
  console.log(`日志目录：${日志目录}`);
  console.log("压缩一次才记一行；试点开始后（重启生效）才会有。");
  process.exit(0);
}

// 日志里 `数据.数据` 是**字符串**（事件被序列化过一次），不是对象。
// 曾经这里直接当对象用，结果真日志一条都读不出来（汇总显示「0/6 次报了数」而日志里明明有 $0.0039）。
// 现在两种形态都认：字符串就 JSON.parse，解析不了当空。
function 取数据(行) {
  const 原 = 行?.数据?.数据;
  if (原 && typeof 原 === "object") return 原;
  if (typeof 原 === "string") {
    try {
      const 解析 = JSON.parse(原);
      return 解析 && typeof 解析 === "object" ? 解析 : {};
    } catch {
      return {};
    }
  }
  return {};
}

const 明细 = 行们.map((行) => {
  const 数据 = 取数据(行);
  return {
    日期: 行.日期,
    时间: 行.时间,
    对话编号: 数据.对话编号,
    名字: 数据.名字,
    原因: 数据.原因,
    压缩前: Number.isFinite(数据.压缩前token) ? 数据.压缩前token : null,
    压缩后: Number.isFinite(数据.压缩后token) ? 数据.压缩后token : null,
    耗时毫秒: Number.isFinite(数据.耗时毫秒) ? 数据.耗时毫秒 : null,
    用的模型: 数据.用的模型 ?? "未知",
    多花调用: Number.isFinite(数据.多花调用次数) ? 数据.多花调用次数 : 0,
    花费: Number.isFinite(数据.这次花费) ? 数据.这次花费 : null,
  };
});

if (要明细) {
  console.log("== 每次压缩 ==");
  for (const 条 of 明细) {
    console.log(
      [
        条.时间?.slice(0, 19),
        条.名字 ?? 条.对话编号,
        条.原因,
        `${条.压缩前 ?? "?"} → ${条.压缩后 ?? "?"}`,
        `${条.耗时毫秒 ?? "?"} ms`,
        条.用的模型,
        `多花调用 ${条.多花调用}`,
        条.花费 === null ? "花费未报" : `$${条.花费.toFixed(6)}`,
      ].join("  "),
    );
  }
  console.log("");
}

const 有数 = 明细.filter((条) => Number.isFinite(条.压缩前) && Number.isFinite(条.压缩后));
const 有耗时 = 明细.filter((条) => Number.isFinite(条.耗时毫秒));
const 有花费 = 明细.filter((条) => Number.isFinite(条.花费));
const 合计 = (键) => 明细.reduce((和, 条) => 和 + (Number.isFinite(条[键]) ? 条[键] : 0), 0);
const 平均 = (数组, 键) => (数组.length ? 数组.reduce((和, 条) => 和 + 条[键], 0) / 数组.length : null);

console.log("== 汇总 ==");
console.log(`压缩次数：${明细.length}`);
console.log(`多花调用次数合计：${合计("多花调用")}（每次劫持成功算 1 次）`);
console.log(
  `总花费：${有花费.length ? `$${合计("花费").toFixed(6)}` : "pi 没报花费"}（${有花费.length}/${明细.length} 次报了数）`,
);
console.log(
  `平均每次花费：${有花费.length ? `$${(合计("花费") / 有花费.length).toFixed(6)}` : "—"}`,
);
console.log(`总耗时：${合计("耗时毫秒")} ms；平均：${平均(有耗时, "耗时毫秒")?.toFixed(0) ?? "—"} ms`);
if (有数.length) {
  const 前 = 有数.reduce((和, 条) => 和 + 条.压缩前, 0);
  const 后 = 有数.reduce((和, 条) => 和 + 条.压缩后, 0);
  console.log(`平均压缩前：${(前 / 有数.length).toFixed(0)} token；平均压缩后：${(后 / 有数.length).toFixed(0)} token`);
  console.log(`平均压掉：${(100 - (后 / 前) * 100).toFixed(1)}%`);
}
const 按模型 = new Map();
for (const 条 of 明细) 按模型.set(条.用的模型, (按模型.get(条.用的模型) ?? 0) + 1);
console.log(`用过的模型：${[...按模型.entries()].map(([名, 次]) => `${名}×${次}`).join("、")}`);
