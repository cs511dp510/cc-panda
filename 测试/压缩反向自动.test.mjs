// 0119：0117 四条反向（「删掉/改坏一处，测试必须红」）的自动化。
// 每条：临时改 插件/发动机/压缩.mjs → 跑 测试/压缩触发线.test.mjs → 断言必须红 →
//       用 try/finally 还原、并核对还原后内容与开工前逐字节一致 → 再断言绿。
// 只动 插件/发动机/压缩.mjs 这一个文件；测试判据本身（压缩触发线.test.mjs）一行都不改。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";

const 目标文件 = "插件/发动机/压缩.mjs";
const 目标测试 = "测试/压缩触发线.test.mjs";
const 目标绝对路径 = path.join(项目根, 目标文件);

/* --------------------------------- 小工具 --------------------------------- */

function 哈希(文本) {
  return crypto.createHash("sha256").update(文本).digest("hex");
}

function 取差异(文件) {
  const 结果 = spawnSync("git", ["diff", "--", 文件], { cwd: 项目根, encoding: "utf8" });
  assert.equal(结果.status, 0, `git diff 跑不动：${结果.stderr ?? 结果.error?.message}`);
  return 结果.stdout ?? "";
}

/** 跑一遍目标测试（只这一个文件），TAP 输出好认「哪几条红」。 */
function 跑目标测试() {
  const 环境 = { ...process.env };
  // node --test 看见这个变量会以为自己在别人的测试套件里，整批跳过文件——那就是假绿。
  delete 环境.NODE_TEST_CONTEXT;
  const 结果 = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "--test-force-exit", 目标测试],
    { cwd: 项目根, env: 环境, encoding: "utf8", timeout: 120000 },
  );
  return { 退出码: 结果.status, 输出: `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`, 跑不起来: 结果.error };
}

/** TAP 里所有 not ok 的测试名（顶层测试，不认 # 后面的 todo/skip）。 */
function 红了的测试名(输出) {
  const 名们 = [];
  for (const 行 of 输出.split("\n")) {
    const 配 = /^not ok \d+ - (.+?)(?: #\w+)?$/.exec(行.trimEnd());
    if (配) 名们.push(配[1]);
  }
  return 名们;
}

function 断言这次红(名, 结果, 预期红) {
  assert.equal(结果.跑不起来, undefined, `${名}：目标测试没跑起来：${结果.跑不起来?.message}`);
  assert.notEqual(结果.退出码, 0, `${名}：改了代码测试却退出 0（绿），这条反向根本没被守住\n${结果.输出}`);
  const 红名 = 红了的测试名(结果.输出);
  for (const 前缀 of 预期红) {
    assert.ok(
      红名.some((一) => 一.startsWith(前缀)),
      `${名}：预期红的「${前缀}」没有红。实际红的有：${红名.join("、") || "（一条都没有，可能是改坏了语法）"}\n${结果.输出}`,
    );
  }
}

function 断言这次绿(名, 结果) {
  const 红名 = 红了的测试名(结果.输出);
  assert.equal(结果.跑不起来, undefined, `${名}：还原后目标测试没跑起来：${结果.跑不起来?.message}`);
  assert.equal(结果.退出码, 0, `${名}：还原后目标测试还是红的（还原没干净）\n${结果.输出}`);
  assert.deepEqual(红名, [], `${名}：还原后还有红：${红名.join("、")}`);
  assert.ok(结果.输出.includes("ok 1 - ①-1"), `${名}：还原后没看见目标测试真跑过（空跑不算绿）\n${结果.输出}`);
}

/* --------------------------------- 四条反向 --------------------------------- */
// 找/改 都是精确字符串：找不到、或者出现不止一次，直接报错，不猜。

const 四条 = [
  {
    名: "a reserveTokens 固定写 0（忘记减触发线）",
    找: "reserveTokens: Math.max(0, 有效窗口 - 触发),",
    改: "reserveTokens: 0,",
    预期红: ["①-1", "①-2", "①-3", "①-4", "①-5", "①-6", "①-7"],
  },
  {
    名: "b 写压缩落点直接返回没写（压前不落盘）",
    找: "export function 写压缩落点({ 根, 名字, 对话编号, 事件, 压缩配置, 发事件 = () => {} }) {\n  try {",
    改: "export function 写压缩落点({ 根, 名字, 对话编号, 事件, 压缩配置, 发事件 = () => {} }) {\n  return { 写了: false };\n  try {",
    预期红: ["②-1", "②-2", "②-3"],
  },
  {
    名: "c 折叠改成永不折叠（N >= 0）",
    找: "if (N === 0) return 消息们;",
    改: "if (N >= 0) return 消息们;",
    预期红: ["③-1"],
  },
  {
    名: "d 压缩模型写死成配置里没有的（忽略配置）",
    找: "const 配置模型 = 压缩配置?.压缩模型;",
    改: 'const 配置模型 = { 提供方: "opencode-go", 型号: "gpt-6.1-sol" };',
    预期红: ["④-1"],
  },
];

function 替换一次(原文, 用例) {
  const 次数 = 原文.split(用例.找).length - 1;
  assert.equal(次数, 1, `${用例.名}：要替换的字符串在 ${目标文件} 里出现 ${次数} 次（要求正好 1 次），代码可能变了`);
  const 改动后 = 原文.replace(用例.找, 用例.改);
  assert.notEqual(改动后, 原文, `${用例.名}：替换后内容没变`);
  return 改动后;
}

/** 还原并核对：写回后逐字节比对哈希，不一致就大声报错（绝不留半坏仓库）。 */
function 还原(原文, 原哈希, 用例名) {
  fs.writeFileSync(目标绝对路径, 原文, "utf8");
  const 回 = fs.readFileSync(目标绝对路径, "utf8");
  const 回哈希 = 哈希(回);
  if (回哈希 !== 原哈希) {
    throw new Error(
      `还原失败：${用例名} 跑完后 ${目标文件} 的哈希 ${回哈希} 与开工前 ${原哈希} 不一致。` +
        `仓库可能停在坏状态，立刻手工检查这个文件。`,
    );
  }
}

// 开工前的样子（这个文件里所有测试在模块求值时就已经固定下来）。
const 开工前差异 = 取差异(目标文件);
const 开工前哈希 = 哈希(fs.readFileSync(目标绝对路径, "utf8"));

for (const 用例 of 四条) {
  test(`${用例.名} → 目标测试必须红，还原后必须绿`, () => {
    const 原文 = fs.readFileSync(目标绝对路径, "utf8");
    const 原哈希 = 哈希(原文);
    try {
      const 改动后 = 替换一次(原文, 用例);
      fs.writeFileSync(目标绝对路径, 改动后, "utf8");

      // 改动确实落地了才算数：没写进去就不许当成「红了」。
      const 落地 = fs.readFileSync(目标绝对路径, "utf8");
      assert.ok(落地.includes(用例.改), `${用例.名}：改动没写进 ${目标文件}`);
      assert.ok(!落地.includes(用例.找), `${用例.名}：旧字符串还在 ${目标文件} 里`);

      断言这次红(用例.名, 跑目标测试(), 用例.预期红);
    } finally {
      还原(原文, 原哈希, 用例.名);
      断言这次绿(用例.名, 跑目标测试());
    }
  });
}

test("整套跑完回到干净状态：插件/发动机/压缩.mjs 与开工前一个字节不差", () => {
  assert.equal(哈希(fs.readFileSync(目标绝对路径, "utf8")), 开工前哈希, `${目标文件} 内容和开工前不一致`);
  const 现在差异 = 取差异(目标文件);
  assert.equal(现在差异, 开工前差异, `${目标文件} 留在改动状态（git diff 与开工前不同）：\n${现在差异}`);
});
