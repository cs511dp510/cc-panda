// 备份「该备哪些源」只许一处权威：插件/备份/核心.mjs 的 该备份的源()。
// 起因：派活用的 git worktree 副本里没有 个人层/，备份体检死查「快照必含源」就红，
// 卡住了跟备份无关的验收。备份那边按存在过滤，体检那边按固定清单死查 —— 同一笔账算了两处。
//
// 夹具四条：
//   1. 临时根里没有 个人层/：跑备份 + 体检，不许报「缺源目录」。
//   2. 临时根里放一个空的 个人层/：一样不许报。
//   3. 临时根里有 个人层/ 且里面有文件，但快照里被删了：必须报「缺源目录」——证明检查没死。
//   4. 结构：体检.js 必须从 核心.mjs 拿这个判定，不许自己再写一份「个人层」清单。
// 反向验证：把 体检.js 里 `if (!应有.has(源)) continue;` 删掉，第 1 条变红；
//          把第 4 条里体检.js 的 import 拆回硬写，第 4 条变红。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { 建备份, 该备份的源 } from "../插件/备份/核心.mjs";
import { 体检 as 备份体检 } from "../插件/备份/体检.js";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** 造一个纯备份用的临时根：板块/共享/宪法 各一个文件，个人层按参数决定有没有。 */
function 造根({ 个人层 = "没有" } = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份源-"));
  const 目的地 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份到-"));
  fs.mkdirSync(path.join(根, "config"), { recursive: true });
  fs.writeFileSync(
    path.join(根, "config", "本机.json"),
    `${JSON.stringify({ 备份目的地: 目的地 }, null, 2)}\n`,
    "utf8",
  );
  for (const 名 of ["板块", "共享", "宪法"]) {
    fs.mkdirSync(path.join(根, 名), { recursive: true });
    fs.writeFileSync(path.join(根, 名, "一件.md"), `# ${名}\n`, "utf8");
  }
  if (个人层 === "空") fs.mkdirSync(path.join(根, "个人层"), { recursive: true });
  if (个人层 === "有文件") {
    fs.mkdirSync(path.join(根, "个人层"), { recursive: true });
    fs.writeFileSync(path.join(根, "个人层", "一件.md"), "# 个人层\n", "utf8");
  }
  return { 根, 目的地 };
}

function 跑一次备份(根) {
  return 建备份({ 根, 配置: { 备份目的地: JSON.parse(fs.readFileSync(path.join(根, "config", "本机.json"), "utf8")).备份目的地 } }).跑();
}

test("没有 个人层/ 的根：备份 + 体检都不许红", async () => {
  const { 根 } = 造根({ 个人层: "没有" });
  const 结果 = await 跑一次备份(根);
  assert.equal(结果.错误, undefined, "备份不该报错");
  const 清单 = JSON.parse(fs.readFileSync(结果.清单, "utf8"));
  assert.ok(!清单.源.includes("个人层"), `没有 个人层 就不该算进这次要备的源，清单里却有：${清单.源}`);

  const 问题 = await 备份体检({ 根 });
  const 缺源 = 问题.filter((项) => 项.includes("缺源目录"));
  assert.deepEqual(缺源, [], `不该报缺源目录，实际：${JSON.stringify(问题)}`);
});

test("空的 个人层/ 也不许红", async () => {
  const { 根 } = 造根({ 个人层: "空" });
  await 跑一次备份(根);
  const 问题 = await 备份体检({ 根 });
  assert.deepEqual(
    问题.filter((项) => 项.includes("缺源目录") || 项.includes("是空的")),
    [],
    `空源不该被要求，实际：${JSON.stringify(问题)}`,
  );
});

test("有文件的 个人层/ 被从快照里删掉：必须报缺源目录（检查没死）", async () => {
  const { 根, 目的地 } = 造根({ 个人层: "有文件" });
  await 跑一次备份(根);
  // 直接删掉最新快照里的 个人层/，模拟「该备没备上」
  const 每日根 = path.join(目的地, "叹生备份", "每日");
  const 最新 = fs.readdirSync(每日根).sort().at(-1);
  const 份 = path.join(每日根, 最新, "个人层");
  assert.ok(fs.existsSync(份), "夹具前提：快照里该有 个人层");
  fs.rmSync(份, { recursive: true, force: true });

  const 问题 = await 备份体检({ 根 });
  assert.ok(
    问题.some((项) => 项.includes("缺源目录") && 项.includes("个人层")),
    `该报缺源目录「个人层」，实际：${JSON.stringify(问题)}`,
  );
});

test("结构：体检只许问 核心.该备份的源，不许自己再写一份源清单", () => {
  const 源码 = fs.readFileSync(path.join(项目根, "插件", "备份", "体检.js"), "utf8");
  assert.match(源码, /from "\.\/核心\.mjs"/, "体检.js 必须从 核心.mjs 引入判定");
  assert.match(源码, /该备份的源\(/, "体检.js 必须调 该备份的源()");
  assert.ok(
    !/"个人层"/.test(源码),
    "体检.js 里不许再出现写死的「个人层」——源清单只能来自 核心.该备份的源 和 默认设置.json",
  );
});
