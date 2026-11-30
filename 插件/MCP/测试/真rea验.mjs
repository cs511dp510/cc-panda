#!/usr/bin/env node
// 手动跑一次真 REA：连 `rea --mcp`，用一个自己造的小 Electron 靶子做只读分析，
// 结构化结果落到 data/插件/MCP/结果/。不进 bin/test（要真的 rea，而且慢）。
//   node 插件/MCP/测试/真rea验.mjs
//
// 走的是**真配置**：默认设置.json + config/本机.json 的「MCP」段（照 合设置 的顺序），
// 所以「允许的工具」「允许的板块」写错了，这里就会当场露馅。
// 超时全是硬的：连接超时 / 调用超时都能用环境变量临时改大，超了就报错退出码 1，绝不无限等。
//   MCP_CONNECT_TIMEOUT_MS=20000 MCP_CALL_TIMEOUT_MS=120000 node 插件/MCP/测试/真rea验.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 合设置, 起, 读默认设置 } from "../核心.mjs";

const 插件目录 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 项目根 = path.resolve(插件目录, "..", "..");
const 靶子 = path.join(插件目录, "测试", "靶子", "小Electron");
const 板块 = process.env.MCP_BOARD || "研究";
const 要的工具 = process.env.MCP_TOOL || "analyze_javascript_application";

function 毫秒(名字, 兜底) {
  const 值 = Number(process.env[名字]);
  return Number.isFinite(值) && 值 > 0 ? Math.floor(值) : 兜底;
}

function 读本机配置() {
  try {
    return JSON.parse(fs.readFileSync(path.join(项目根, "config", "本机.json"), "utf8"));
  } catch {
    return {};
  }
}

const 设置 = 合设置(读默认设置(插件目录), 读本机配置());
// 总闸没开就先打开，好让这条链能被单独验；服务器本身没开照样跳过。
设置.开关 = true;
设置.连接超时毫秒 = 毫秒("MCP_CONNECT_TIMEOUT_MS", 设置.连接超时毫秒);
设置.调用超时毫秒 = 毫秒("MCP_CALL_TIMEOUT_MS", 设置.调用超时毫秒);
for (const 服务器 of 设置.服务器) {
  // 只开关这台，不改允许的板块 / 允许的工具——那两样要照原样被验到。
  if (服务器.名字 === "rea") 服务器.开 = true;
}

if (!设置.服务器.some((项) => 项.名字 === "rea")) {
  console.error("配置里没有「rea」这台服务器，先看 插件/MCP/默认设置.json 或 config/本机.json 的 MCP 段");
  process.exit(1);
}

const 日志 = [];
const 池 = await 起({
  设置,
  日志: (级别, 消息) => 日志.push(`${级别}: ${消息}`),
  写文件: (相对, 内容) => {
    const 目标 = path.join(项目根, 相对);
    fs.mkdirSync(path.dirname(目标), { recursive: true });
    fs.writeFileSync(目标, 内容, "utf8");
  },
});

let 退出码 = 0;
try {
  console.log("服务器：", JSON.stringify(池.服务器们));
  console.log("工具：", 池.工具们.map((项) => 项.工具名).join(", ") || "（一个都没登记）");
  if (池.服务器们.every((项) => 项.状态 !== "连上")) {
    console.error("一台服务器都没连上，先看上面的日志和 rea 有没有装");
    退出码 = 1;
  } else if (!池.工具们.some((项) => 项.原名 === 要的工具)) {
    console.error(
      `连上了，但「${要的工具}」没被登记——多半是 允许的工具 / 允许的板块 配置对不上（板块是「${板块}」）`,
    );
    退出码 = 1;
  } else {
    const 开始 = Date.now();
    const 结果 = await 池.调用({ 服务器: "rea", 工具: 要的工具, 参数: { input_path: 靶子 }, 板块 });
    const 用时 = ((Date.now() - 开始) / 1000).toFixed(1);
    console.log(`跑完，用时 ${用时} 秒`);
    console.log("结果文件：", 结果.文件 ?? "（没有结构化结果，没落盘）");
    console.log("给模型的那段（前 1200 字）：");
    console.log(结果.文字.slice(0, 1200));
    if (结果.出错) {
      console.error("服务器说这次调用失败了");
      退出码 = 1;
    }
    if (!结果.文件) {
      console.error("结构化结果没落盘，验收不算过");
      退出码 = 1;
    }
  }
} catch (错误) {
  console.error(`真 REA 这条链断了：${错误?.message ?? 错误}`);
  退出码 = 1;
} finally {
  await 池.关();
  console.log("日志：", 日志.join(" | "));
}

process.exit(退出码);
