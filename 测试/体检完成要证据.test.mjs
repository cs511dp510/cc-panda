// 任务 0065 块 4：体检加一条「完成了就要有成果证据」。
// 夹具四条：完成+证据空→报；完成+证据有→不报；进行中→不管；完成+记忆文件不存在→报。
// 级别默认「警告」，bin/check 退出码不变；改成「错误」才拦。
// 反向验证：删掉 体检.js 里「证据为空就报」那个判断，第 1 条测试变红。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { 体检 } from "../插件/记忆/体检.js";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** 造一个能跑 bin/check 的最小根：宪法照抄真项目，板块身份卡先跑 --写 生成。
 * 不然别的体检项会红，分不清是不是我们这条造成的。 */
function 造根({ 项目 = {}, 记忆 = {}, 配置 = null } = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生完成要证据-"));
  fs.cpSync(path.join(项目根, "宪法"), path.join(根, "宪法"), { recursive: true });
  const 清单 = { 项目 };
  fs.mkdirSync(path.join(根, "共享"), { recursive: true });
  fs.writeFileSync(path.join(根, "共享", "项目清单.json"), `${JSON.stringify(清单, null, 2)}\n`, "utf8");
  fs.writeFileSync(path.join(根, "共享", "总索引.md"), "# 总索引\n", "utf8");
  // 「归谁」必须是真的板块；给个最简板块，后面靠 --写 补身份卡/画像。
  fs.mkdirSync(path.join(根, "板块", "甲", "记忆", "项目记忆"), { recursive: true });
  fs.writeFileSync(path.join(根, "板块", "甲", "配置.json"), "{}\n", "utf8");
  fs.writeFileSync(path.join(根, "板块", "甲", "名片.md"), "# 名片\n\n## 负责的项目\n", "utf8");
  for (const [相对, 内容] of Object.entries(记忆)) {
    const 文件 = path.join(根, 相对);
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    fs.writeFileSync(文件, 内容, "utf8");
  }
  if (配置) {
    fs.mkdirSync(path.join(根, "config"), { recursive: true });
    fs.writeFileSync(path.join(根, "config", "本机.json"), `${JSON.stringify(配置, null, 2)}\n`, "utf8");
  }
  spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 根, "--写"], {
    cwd: 项目根,
    encoding: "utf8",
    timeout: 60000,
  });
  return 根;
}

function 记忆文本(成果证据) {
  return ["# 项目记忆", "", "## 状态", "", "完成", "", "## 成果证据", "", 成果证据, ""].join("\n");
}

function 跑体检(根) {
  return spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 根], {
    cwd: 项目根,
    encoding: "utf8",
    timeout: 60000,
  });
}

function 最后一行(文本) {
  return String(文本).trimEnd().split(/\r?\n/).at(-1);
}

function 清掉(根) {
  fs.rmSync(根, { recursive: true, force: true });
}

test("1. 完成 + 成果证据空 → 报一条（警告级）", async () => {
  const 根 = 造根({
    项目: { 甲项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/甲项目.md", 状态: "完成" } },
    记忆: { "板块/甲/记忆/项目记忆/甲项目.md": 记忆文本("") },
  });
  try {
    const 问题 = await 体检({ 根 });
    assert.equal(问题.length, 1, `应该报一条，实际：${JSON.stringify(问题)}`);
    assert.match(问题[0].说明, /甲项目/);
    assert.match(问题[0].说明, /成果证据/);
    assert.match(问题[0].说明, /甲项目\.md/);
    assert.equal(问题[0].级别, "警告", "默认应该是警告级");
  } finally {
    清掉(根);
  }
});

test("2. 完成 + 成果证据有内容 → 不报", async () => {
  const 根 = 造根({
    项目: { 乙项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/乙项目.md", 状态: "完成" } },
    记忆: { "板块/甲/记忆/项目记忆/乙项目.md": 记忆文本("- bin/test 全部通过") },
  });
  try {
    const 问题 = await 体检({ 根 });
    assert.equal(问题.length, 0, `有证据不该报，实际：${JSON.stringify(问题)}`);
  } finally {
    清掉(根);
  }
});

test("3. 进行中 → 不管", async () => {
  const 根 = 造根({
    项目: { 丙项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/丙项目.md", 状态: "进行中" } },
    记忆: { "板块/甲/记忆/项目记忆/丙项目.md": 记忆文本("") },
  });
  try {
    const 问题 = await 体检({ 根 });
    assert.equal(问题.length, 0, `进行中不该报，实际：${JSON.stringify(问题)}`);
  } finally {
    清掉(根);
  }
});

test("4. 完成 + 项目记忆文件不存在 → 报", async () => {
  const 根 = 造根({
    项目: { 丁项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/丁项目.md", 状态: "完成" } },
  });
  try {
    const 问题 = await 体检({ 根 });
    assert.equal(问题.length, 1, `文件不存在应该报，实际：${JSON.stringify(问题)}`);
    assert.match(问题[0].说明, /丁项目\.md/);
    assert.match(问题[0].说明, /不存在/);
  } finally {
    清掉(根);
  }
});

test("5. 级别默认警告：bin/check 退出码不变（还是 0），最后一行仍是体检通过", () => {
  const 根 = 造根({
    项目: { 戊项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/戊项目.md", 状态: "完成" } },
    记忆: { "板块/甲/记忆/项目记忆/戊项目.md": 记忆文本("") },
  });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `警告级不该把 bin/check 弄红：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /戊项目/);
    assert.match(结果.stdout, /（警告）/);
    assert.match(结果.stdout, /警告 1 条（不影响通过）/);
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});

test("6. 级别改成错误才拦：bin/check 退出码非 0", () => {
  const 根 = 造根({
    项目: { 己项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/己项目.md", 状态: "完成" } },
    记忆: { "板块/甲/记忆/项目记忆/己项目.md": 记忆文本("") },
    配置: { 体检: { 完成要证据级别: "错误" } },
  });
  try {
    const 结果 = 跑体检(根);
    assert.notEqual(结果.status, 0, `改成错误级应该拦住：\n${结果.stdout}`);
  } finally {
    清掉(根);
  }
});

test("7. 开关「体检.完成要证据」关掉 → 一条都不报", async () => {
  const 根 = 造根({
    项目: { 庚项目: { 归谁: "甲", 项目记忆: "板块/甲/记忆/项目记忆/庚项目.md", 状态: "完成" } },
    记忆: { "板块/甲/记忆/项目记忆/庚项目.md": 记忆文本("") },
    配置: { 体检: { 完成要证据: false } },
  });
  try {
    const 问题 = await 体检({ 根 });
    assert.equal(问题.length, 0, `关掉开关不该报，实际：${JSON.stringify(问题)}`);
  } finally {
    清掉(根);
  }
});
