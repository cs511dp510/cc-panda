// MCP 插件自检：不连任何服务器、不联网，只核对配置和命名的规矩。
// 坏样本：复制一份核心、把「按配置读服务器」那段改坏，再跑同一套断言 —— 必须真报错（退出非 0）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 坏样本用的核心：把「按配置读服务器」改成永远空，配置就不起作用了。 */
async function 拿核心() {
  if (!是坏样本) return import("./核心.mjs");
  const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生MCP自检-"));
  const 坏核心 = path.join(临时, "核心.mjs");
  const 原文 = fs.readFileSync(path.join(插件目录, "核心.mjs"), "utf8");
  const 改坏 = 原文.replace(
    "服务器: (Array.isArray(结果.服务器) ? 结果.服务器 : []).map(规整服务器).filter(Boolean),",
    "服务器: [],",
  );
  if (改坏 === 原文) throw new Error("坏样本没改到「读服务器」那段，自检等于没测");
  fs.writeFileSync(坏核心, 改坏, "utf8");
  return import(`${pathToFileURL(坏核心).href}?v=${Date.now()}`);
}

const { 合设置, 工具被允许, 板块被允许, 掐中间, 结果转文字, 造工具名, 读默认设置, 默认设置 } =
  await 拿核心();

/**
 * 全部断言。坏样本趟也是跑这一套，只是核心被改坏了——所以要由外面接住「哪条红了」，
 * 别让 AssertionError 直接抛到输出里：判据是「退出非 0 且输出里没有意料之外的 AssertionError」
 * （2026-11-18 定，任务 0111；MCP 这条从 11-17 起一直被当成「按预期」，其实自检自己先红了）。
 */
async function 跑断言() {
  const { 合设置, 工具被允许, 板块被允许, 掐中间, 结果转文字, 造工具名, 读默认设置, 默认设置 } =
    await 拿核心();

  // 1. 出厂默认是关的，且一个服务器都不开。
  const 出厂 = 合设置(读默认设置(插件目录), {});
  assert.equal(出厂.开关, false, "MCP 默认必须关着");
  for (const 项 of 出厂.服务器) {
    assert.equal(项.开, false, `默认设置里的服务器「${项.名字}」默认必须是 开: false`);
  }

  // 2. 改配置就能加服务器：代码一行不动。
  const 两份 = 合设置(读默认设置(插件目录), {
    MCP: {
      开关: true,
      服务器: [
        { 名字: "甲", 命令: "node", 开: true },
        { 名字: "乙", 命令: "node", 参数: ["x.mjs"], 环境变量: { A: 1 }, 允许的板块: ["研究"] },
      ],
    },
  });
  assert.equal(两份.服务器.length, 2, "给两份配置就该有两个服务器");
  assert.equal(两份.服务器[0].开, true);
  assert.equal(两份.服务器[1].开, false, "没写 开 就是关");
  assert.equal(两份.服务器[1].环境变量.A, "1", "环境变量统一转成字符串");
  assert.deepEqual(两份.服务器[1].允许的板块, ["研究"]);
  assert.deepEqual(两份.服务器[0].允许的工具, ["*"], "没写允许的工具就是全都要");
  assert.equal(默认设置.开关, false);

  // 3. 坏条目丢掉，不让它把启动搞崩。
  const 带坏 = 合设置(默认设置, {
    MCP: { 服务器: [{ 名字: "只给名字" }, { 名字: "好", 命令: "node" }, null, "乱七八糟"] },
  });
  assert.equal(带坏.服务器.length, 1, "缺名字或命令的条目要丢掉");
  assert.equal(带坏.服务器[0].名字, "好");

  // 4. 工具名：有前缀、能对上模型那边的字符要求。
  const 名 = 造工具名({ 服务器: "rea", 工具: "analyze_javascript_application" });
  assert.equal(名, "mcp_rea_analyze_javascript_application");
  assert.match(名, /^[A-Za-z0-9_-]+$/);
  const 长名 = 造工具名({
    服务器: "很长很长的服务器名",
    工具: "非常非常长的一个工具名称".repeat(4),
    最长: 40,
  });
  assert.ok(长名.length <= 40, `工具名要截到 40 以内，实际 ${长名.length}`);
  assert.match(长名, /^[A-Za-z0-9_-]+$/);
  // 两个中文服务器同一个工具，名字不能撞。
  assert.notEqual(
    造工具名({ 服务器: "甲", 工具: "echo" }),
    造工具名({ 服务器: "乙", 工具: "echo" }),
    "换了服务器名，工具名必须跟着变",
  );

  // 5. 允许的工具名单、允许的板块。
  assert.equal(工具被允许(["*"], "随便"), true);
  assert.equal(工具被允许([], "随便"), true, "空名单按全都要算");
  assert.equal(工具被允许(["analyze*"], "analyze_javascript_application"), true);
  assert.equal(工具被允许(["analyze*"], "decompile"), false);
  assert.equal(板块被允许([], "脑壳"), true, "名单空 = 装了 MCP 的板块都能用");
  assert.equal(板块被允许(["研究"], "研究"), true);
  assert.equal(板块被允许(["研究"], "锤子"), false);
  assert.equal(板块被允许(["研究"], null), false);

  // 6. 结果给模型看的样子：结构化优先，太长掐中间，失败照实说。
  const 成功 = 结果转文字({
    content: [{ type: "text", text: "说明一句" }],
    structuredContent: { 收到: "你好" },
  });
  assert.match(成功, /结构化结果/);
  assert.match(成功, /你好/);
  const 失败 = 结果转文字({ isError: true, content: [{ type: "text", text: "坏了" }] });
  assert.match(失败, /失败/);
  const 长 = 掐中间("字".repeat(3000), 200);
  assert.ok(Buffer.byteLength(长, "utf8") < 3000);
  assert.match(长, /省略/);
}

if (是坏样本) {
  try {
    await 跑断言();
    console.error("MCP 坏样本没被任何断言抓住，自检等于没测");
    process.exit(0);
  } catch (错误) {
    console.error(`MCP 坏样本按预期被抓住：${错误?.message ?? 错误}`);
    process.exit(1);
  }
}

await 跑断言();
console.log("MCP 自检通过：默认关、配置驱动加服务器、工具名合规不撞、允许名单、结果转文字");
