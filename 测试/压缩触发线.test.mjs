// 0117 压缩四项：触发线、开关、压前落盘、旧工具结果折叠、压缩模型。
// 纯函数加临时目录，不碰项目真实数据，也不联网。
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  合压缩配置,
  算压缩设置,
  折叠旧工具结果,
  写压缩落点,
  用便宜模型压,
  读板块压缩,
  保守窗口,
} from "../插件/发动机/压缩.mjs";
import { 造会话设置, 造工具钩子扩展 } from "../插件/发动机/pi接线.mjs";

/* --------------------------------- 小工具 --------------------------------- */

/** 照 pi 的真实判断写：src/core/compaction/compaction.js:176，严格大于。 */
function 假shouldCompact(上下文token, 窗口, 设置) {
  return 上下文token > 窗口 - 设置.reserveTokens;
}

function 造消息(轮数, { 失败在第 = null, 文本 = "输出" } = {}) {
  const 们 = [];
  for (let i = 1; i <= 轮数; i += 1) {
    们.push({
      role: "assistant",
      content: [
        { type: "text", text: `第 ${i} 轮` },
        { type: "toolCall", id: `t${i}`, name: "bash", arguments: { command: `echo ${i}` } },
      ],
    });
    们.push({
      role: "toolResult",
      toolCallId: `t${i}`,
      toolName: "bash",
      isError: 失败在第 === i,
      content: [{ type: "text", text: `第 ${i} 轮结果\n${文本}\n三行` }],
    });
  }
  return 们;
}

function 造临时根(板块们 = ["锤子"]) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生压缩测试-"));
  for (const 板块 of 板块们) {
    fs.mkdirSync(path.join(根, "板块", 板块), { recursive: true });
    fs.writeFileSync(
      path.join(根, "板块", 板块, "配置.json"),
      JSON.stringify({ 名字: 板块 }, null, 2),
      "utf8",
    );
  }
  return 根;
}

const 默认配置 = { 目标触发线: 60000, 保留: 20000 };

/* ------------------------------ ① 触发线（7 条） ------------------------------ */

test("①-1 窗口 100 万：reserveTokens=940000、keepRecentTokens=20000、触发点 60000、距 40000", () => {
  const 结果 = 算压缩设置({ 窗口: 1000000, ...默认配置 });
  assert.equal(结果.触发点, 60000);
  assert.equal(结果.keepRecentTokens, 20000);
  assert.equal(结果.reserveTokens, 940000);
  assert.equal(结果.距触发线, 40000);
  assert.ok(结果.触发点 > 结果.keepRecentTokens);
  assert.ok(结果.距触发线 >= Math.floor(结果.触发点 / 4));
});

test("①-2 严格大于：59999 不压、60000 不压、60001 压", () => {
  const 结果 = 算压缩设置({ 窗口: 1000000, ...默认配置 });
  assert.equal(假shouldCompact(59999, 1000000, 结果), false);
  assert.equal(假shouldCompact(60000, 1000000, 结果), false, "pi 用 >，60000 恰好不压");
  assert.equal(假shouldCompact(60001, 1000000, 结果), true);
});

test("①-3 换模型自动对：窗口 272000 → reserveTokens=212000、触发点仍是 60000（绝对阈值，不是比例）", () => {
  const 结果 = 算压缩设置({ 窗口: 272000, ...默认配置 });
  assert.equal(结果.reserveTokens, 212000);
  assert.equal(结果.触发点, 60000);
  // 比例算法（窗口 × 10%）会给 27200 的触发点，跟绝对阈值分得开
  assert.notEqual(结果.触发点, Math.floor(272000 * 0.1));
});

test("①-4 窗口 40000 < 目标 60000：T=20000、K=15000、距 5000，且照样会触发", () => {
  const 日志 = [];
  const 结果 = 算压缩设置({ 窗口: 40000, ...默认配置, 记日志: (行) => 日志.push(行) });
  assert.equal(结果.触发点, 20000);
  assert.equal(结果.keepRecentTokens, 15000);
  assert.equal(结果.reserveTokens, 20000);
  assert.equal(结果.距触发线, 5000);
  assert.ok(结果.触发点 > 结果.keepRecentTokens);
  assert.ok(结果.距触发线 >= Math.floor(结果.触发点 / 4), "此例恰好等号");
  assert.equal(假shouldCompact(20000, 40000, 结果), false);
  assert.equal(假shouldCompact(20001, 40000, 结果), true, "过了触发线就压，不是永不触发");
  assert.ok(日志.some((行) => /窗口.*小于.*目标触发线/.test(String(行))), "要说明触发线改按 窗口−保留");
});

test("①-5 窗口 30000：T=10000、K=7500、距 2500，T>K 且 T−K ≥ floor(T/4)", () => {
  const 结果 = 算压缩设置({ 窗口: 30000, ...默认配置 });
  assert.equal(结果.触发点, 10000);
  assert.equal(结果.keepRecentTokens, 7500);
  assert.equal(结果.reserveTokens, 20000);
  assert.equal(结果.距触发线, 2500);
  assert.ok(结果.触发点 > 结果.keepRecentTokens);
  assert.ok(结果.距触发线 >= Math.floor(结果.触发点 / 4));
});

test("①-6 窗口取不到（undefined/null/0/负数/NaN/字符串）→ 按保守窗口 128000 算，并记日志", () => {
  for (const 窗口 of [undefined, null, 0, -1, Number.NaN, "100万"]) {
    const 日志 = [];
    const 结果 = 算压缩设置({ 窗口, ...默认配置, 记日志: (行) => 日志.push(行) });
    assert.equal(结果.窗口, 保守窗口);
    assert.equal(结果.reserveTokens, 128000 - 60000);
    assert.equal(结果.触发点, 60000);
    assert.ok(日志.some((行) => String(行).includes("128000")), "取不到窗口必须留一行日志");
  }
});

test("①-7 小窗口兜底：窗口 8000 先算出负数 → 退回 T=2000、K=1000，不出现负数", () => {
  const 日志 = [];
  const 结果 = 算压缩设置({ 窗口: 8000, ...默认配置, 记日志: (行) => 日志.push(行) });
  assert.equal(结果.触发点, 2000);
  assert.equal(结果.keepRecentTokens, 1000);
  assert.equal(结果.reserveTokens, 6000);
  assert.ok(结果.触发点 > 0, "T 不许是负数或 0");
  assert.ok(结果.keepRecentTokens > 0, "K 不许是负数或 0");
  assert.ok(结果.触发点 > 结果.keepRecentTokens, "兜底后仍要 T > K");
  assert.ok(结果.距触发线 >= Math.floor(结果.触发点 / 4));
  assert.ok(日志.some((行) => /退回|太小/.test(String(行))), "退回要记日志");
});

/* ------------------------------ ⑤ 两个开关（3 条） ------------------------------ */

test("⑤-1 总开关没开（启用=false），板块开=true → 不生效", () => {
  const 配置 = 合压缩配置({ 启用: false, ...默认配置 }, { 开: true });
  assert.equal(配置.启用, false);
  assert.equal(配置.开, true);
  assert.equal(配置.生效, false);
});

test("⑤-2 总开关开了，板块没开（开=false）→ 不生效（别的板块一律默认关）", () => {
  const 配置 = 合压缩配置({ 启用: true, ...默认配置 }, {});
  assert.equal(配置.启用, true);
  assert.equal(配置.开, false);
  assert.equal(配置.生效, false);
});

test("⑤-3 两个都开 → 生效；坏值按默认算", () => {
  const 配置 = 合压缩配置({ 启用: true, 目标触发线: "六万", 保留: -1 }, { 开: true });
  assert.equal(配置.生效, true);
  assert.equal(配置.目标触发线, 60000);
  assert.equal(配置.保留, 20000);
  assert.equal(配置.压缩模型.型号, "glm-5.3-flash");
});

/* --------------------------- ⑥ 压后不越 6 万（1 条） --------------------------- */

test("⑥ 压完落回 2.5~3 万，不越 6 万（keepRecent 2 万 + 开场约 9500 token）", () => {
  const 结果 = 算压缩设置({ 窗口: 1000000, ...默认配置 });
  // 开场实测约 19KB 文本 ≈ 9500 token（2026-11-18 量过，每轮都随请求重发）。
  const 开场估算 = 9500;
  const 压后估算 = 结果.keepRecentTokens + 开场估算;
  assert.ok(压后估算 >= 25000, `压后 ${压后估算} 应落在 2.5 万以上`);
  assert.ok(压后估算 < 30000 + 5000, `压后 ${压后估算} 不该超过 3.5 万`);
  assert.ok(压后估算 < 结果.触发点, `压后 ${压后估算} 必须低于触发点 ${结果.触发点}，否则立刻又压`);
});

/* ----------------------------- ② 压前落盘（3 条） ----------------------------- */

test("②-1 压缩前把落点写进该板块 记忆/压缩落点/", () => {
  const 根 = 造临时根();
  try {
    const 结果 = 写压缩落点({
      根,
      名字: "板块-锤子-20261118-051250-8527",
      对话编号: "对话-1",
      事件: { reason: "threshold", branchEntries: [] },
      压缩配置: { ...默认配置 },
    });
    assert.equal(结果.写了, true, `写了=false，报错：${结果.报错}`);
    assert.ok(结果.文件.startsWith("板块/锤子/记忆/压缩落点/压缩-对话-1-"));
    const 内容 = fs.readFileSync(path.join(根, 结果.文件), "utf8");
    assert.ok(内容.includes("对话-1"));
    assert.ok(内容.includes("threshold"));
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("②-2 只写这一个板块：别的板块 记忆/ 一个文件都不多", () => {
  const 根 = 造临时根(["锤子", "脑壳", "研究"]);
  const 数 = (板块) => {
    const 目录 = path.join(根, "板块", 板块, "记忆");
    if (!fs.existsSync(目录)) return 0;
    return fs.readdirSync(目录, { recursive: true }).length;
  };
  try {
    const 前 = { 锤子: 数("锤子"), 脑壳: 数("脑壳"), 研究: 数("研究") };
    写压缩落点({
      根,
      名字: "板块-锤子-20261118-051250-8527",
      对话编号: "对话-2",
      事件: { reason: "threshold", branchEntries: [] },
      压缩配置: { ...默认配置 },
    });
    const 后 = { 锤子: 数("锤子"), 脑壳: 数("脑壳"), 研究: 数("研究") };
    assert.ok(后.锤子 > 前.锤子, "锤子应该多了文件");
    assert.equal(后.脑壳, 前.脑壳);
    assert.equal(后.研究, 前.研究);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("②-3 写盘抛错也不挡压缩：不抛异常、返回写了=false、发一条日志", () => {
  const 根 = 造临时根();
  try {
    // 把「压缩落点」先占成一个文件，mkdir 就会失败
    const 挡住 = path.join(根, "板块", "锤子", "记忆", "压缩落点");
    fs.mkdirSync(path.dirname(挡住), { recursive: true });
    fs.writeFileSync(挡住, "占位", "utf8");
    const 事件们 = [];
    const 结果 = 写压缩落点({
      根,
      名字: "板块-锤子-20261118-051250-8527",
      对话编号: "对话-3",
      事件: { reason: "threshold" },
      压缩配置: { ...默认配置 },
      发事件: (名, 数据) => 事件们.push({ 名, 数据 }),
    });
    assert.equal(结果.写了, false);
    assert.ok(结果.报错, "要把错记下来");
    assert.ok(事件们.some((项) => String(项.数据?.说明 ?? "").includes("压前落盘失败")));
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

/* --------------------------- ③ 旧工具结果折叠（3 条） --------------------------- */

test("③-1 N=20：25 轮里最近 20 轮原文，更早 5 条变一行摘要（带工具名/成败/行数）", () => {
  const 结果 = 折叠旧工具结果(造消息(25), { 保留轮数: 20 });
  assert.equal(结果.折叠条数, 5);
  const 工具结果 = 结果.filter((条) => 条.role === "toolResult");
  const 折叠的 = 工具结果.filter((条) => JSON.stringify(条.content).includes("已折叠"));
  const 原文 = 工具结果.filter((条) => !JSON.stringify(条.content).includes("已折叠"));
  assert.equal(折叠的.length, 5);
  assert.equal(原文.length, 20);
  // 保留的是最近 20 轮（第 6~25 轮）
  assert.ok(JSON.stringify(原文[0].content).includes("第 6 轮结果"));
  for (const 条 of 折叠的) {
    const 文字 = JSON.stringify(条.content);
    assert.ok(文字.includes("bash"), "要留工具名");
    assert.ok(文字.includes("echo"), "要留参数");
    assert.ok(/退出 0|失败/.test(文字), "要留成败");
    assert.ok(/行输出/.test(文字), "要留规模");
  }
});

test("③-2 折叠不碰磁盘、也不改传进来的原件（原记录一个字节都没变）", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生压缩记录-"));
  try {
    const 文件 = path.join(根, "对话.jsonl");
    const 原件 = 造消息(25);
    fs.writeFileSync(文件, 原件.map((条) => JSON.stringify(条)).join("\n") + "\n", "utf8");
    const 前哈希 = crypto.createHash("sha256").update(fs.readFileSync(文件)).digest("hex");
    const 前大小 = fs.statSync(文件).size;
    const 快照 = JSON.stringify(原件);

    折叠旧工具结果(原件, { 保留轮数: 20 });

    assert.equal(JSON.stringify(原件), 快照, "传进去的数组不许被改");
    assert.equal(crypto.createHash("sha256").update(fs.readFileSync(文件)).digest("hex"), 前哈希);
    assert.equal(fs.statSync(文件).size, 前大小);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("③-3 N=0 等于关掉；失败结果即便超 N 轮也保持原文；轮数不够不折叠", () => {
  const 关掉 = 折叠旧工具结果(造消息(25), { 保留轮数: 0 });
  assert.equal(关掉.折叠条数 ?? 0, 0);

  const 带失败 = 折叠旧工具结果(造消息(25, { 失败在第: 3 }), { 保留轮数: 20 });
  const 失败那条 = 带失败.filter((条) => 条.role === "toolResult")[2];
  assert.equal(失败那条.isError, true);
  assert.ok(JSON.stringify(失败那条.content).includes("第 3 轮结果"), "失败结果不折叠");

  const 不够轮 = 折叠旧工具结果(造消息(5), { 保留轮数: 20 });
  assert.equal(不够轮.折叠条数 ?? 0, 0);
});

/* ----------------------------- ④ 压缩模型（2 条） ----------------------------- */

test("④-1 配置 glm-5.3-flash → 压缩就用这条模型（第一个参数是它）", async () => {
  const 配置 = 合压缩配置(
    { 启用: true, ...默认配置, 压缩模型: { 提供方: "opencode-go", 型号: "glm-5.3-flash" } },
    { 开: true },
  );
  const 收 = {};
  const 结果 = await 用便宜模型压({
    压缩配置: 配置,
    事件: { preparation: { a: 1 }, signal: undefined },
    对话编号: "对话-4",
    取模型: (模型) => 模型,
    取认证: async () => ({ auth: { apiKey: "k" }, env: {} }),
    压: async (...参数) => {
      收.模型 = 参数[1];
      收.apiKey = 参数[2];
      return { summary: "摘要", firstKeptEntryId: "e1", tokensBefore: 61000 };
    },
  });
  assert.equal(收.模型.提供方, "opencode-go");
  assert.equal(收.模型.型号, "glm-5.3-flash");
  assert.equal(收.apiKey, "k");
  assert.equal(结果.compaction.summary, "摘要");
});

test("④-2 配置的型号查不到 → 退回会话自己的模型（返回 null）并记日志，不许静默用贵的", async () => {
  const 事件们 = [];
  const 结果 = await 用便宜模型压({
    压缩配置: 合压缩配置({ 启用: true, 压缩模型: { 提供方: "x", 型号: "y" } }, { 开: true }),
    事件: { preparation: {} },
    对话编号: "对话-5",
    取模型: () => null,
    取认证: async () => null,
    压: async () => {
      throw new Error("不该走到这里");
    },
    发事件: (名, 数据) => 事件们.push({ 名, 数据 }),
  });
  assert.equal(结果, null);
  assert.ok(事件们.some((项) => String(项.数据?.说明 ?? "").includes("查不到")));
});

/* --------------------------- 引擎接线：设置与钩子（2 条） --------------------------- */

test("⑦-1 造会话设置：没生效时什么都不覆盖；生效时把算出来的两条塞给 pi", () => {
  const 模型 = { provider: "opencode-go", id: "deepseek-v4.1-flash", contextWindow: 1000000 };
  const 关 = 造会话设置({ 压缩: { 生效: false } }, 模型);
  assert.equal(关.getCompactionReserveTokens(模型), 16384, "没开就是 pi 默认，别悄悄改别的板块");

  const 开 = 造会话设置(
    { 压缩: { 生效: true, 目标触发线: 60000, 保留: 20000 } },
    模型,
  );
  assert.equal(开.getCompactionReserveTokens(模型), 940000);
  assert.equal(开.getCompactionKeepRecentTokens(模型), 20000);
});

test("⑦-2 造工具钩子扩展：只有上下文/压前钩子时也能挂上，且没传就不挂", () => {
  const 只上下文 = 造工具钩子扩展(undefined, undefined, { 上下文: () => undefined });
  assert.deepEqual([...只上下文.handlers.keys()], ["context"]);
  const 两个 = 造工具钩子扩展(undefined, undefined, { 上下文: () => undefined, 压前: async () => undefined });
  assert.deepEqual([...两个.handlers.keys()].sort(), ["context", "session_before_compact"]);
  const 空 = 造工具钩子扩展(() => undefined, undefined);
  assert.deepEqual([...空.handlers.keys()], ["tool_call"]);
});
