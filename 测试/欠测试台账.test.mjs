// 任务 0084-B：给「欠测试」这件事一个形状——共享/台账/欠测试.jsonl，bin/check 扫它。
// 三级：红（错误）＝账是假的（文件在、测试名找不到）；黄（警告）＝带标记但台账没记；
//       提示＝台账还没建（第一次记账前也会有，不拦）。
// 反向验证（交回里写的那条）：删掉 bin/check「①台账 → 文件」里
// `if (!内容.includes(条.测试名))` 那段，第 1 条测试变红。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 台账相对 = "共享/台账/欠测试.jsonl";
// 标记头拼出来：这个测试文件自己也在 测试/ 底下，写死会被 bin/check 当成「带标记的测试文件」。
const 标 = "欠测试" + "：";

/** 造一个能跑 bin/check 的最小根：宪法照抄真项目，板块先跑 --写 生成身份卡/画像。
 * 不然别的体检项会红，分不清是不是我们这条造成的。 */
function 造根({ 台账 = null, 文件 = {} } = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生测试账本-"));
  fs.cpSync(path.join(项目根, "宪法"), path.join(根, "宪法"), { recursive: true });
  fs.mkdirSync(path.join(根, "共享"), { recursive: true });
  fs.writeFileSync(path.join(根, "共享", "项目清单.json"), '{"项目": {}}\n', "utf8");
  fs.writeFileSync(path.join(根, "共享", "总索引.md"), "# 总索引\n", "utf8");
  fs.mkdirSync(path.join(根, "板块", "甲", "记忆", "项目记忆"), { recursive: true });
  fs.writeFileSync(path.join(根, "板块", "甲", "配置.json"), "{}\n", "utf8");
  fs.writeFileSync(path.join(根, "板块", "甲", "名片.md"), "# 名片\n\n## 负责的项目\n", "utf8");
  spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 根, "--写"], {
    cwd: 项目根,
    encoding: "utf8",
    timeout: 60000,
  });
  if (台账 !== null) {
    写(根, 台账相对, 台账);
  }
  for (const [相对, 内容] of Object.entries(文件)) 写(根, 相对, 内容);
  return 根;
}

function 写(根, 相对, 内容) {
  const 文件 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 记一行({ 文件, 测试名, 骗过的事 = "测试用", 日期 = "2026-11-10", 板块 = "锤子" }) {
  return `${JSON.stringify({ 文件, 测试名, 骗过的事, 日期, 板块 })}\n`;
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

test("1. 红：台账记了 {文件, 测试名}，文件在但找不到这个测试名 → 账是假的", () => {
  const 根 = 造根({
    台账: 记一行({ 文件: "测试/假.test.mjs", 测试名: "这条根本不存在的测试" }),
    文件: { "测试/假.test.mjs": 'test("另一条真有的测试", () => {});\n' },
  });
  try {
    const 结果 = 跑体检(根);
    assert.notEqual(结果.status, 0, `账是假的应该是错误级：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /这条欠测试的账是假的/);
    assert.match(结果.stdout, /测试\/假\.test\.mjs/);
    assert.match(结果.stdout, /这条根本不存在的测试/, "要点名是哪个测试名对不上");
    assert.equal(最后一行(结果.stdout), "有 1 项不对");
  } finally {
    清掉(根);
  }
});

test("2. 黄：测试文件带标记、台账没记 → 警告，退出码不变", () => {
  const 根 = 造根({
    台账: "", // 空台账是合法状态
    文件: { "测试/甲.test.mjs": `// ${标}日志只记断了不记连上\ntest("7. 断开之后要有连上", () => {});\n` },
  });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `漏记只是警告，不该拦：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /（警告）/);
    assert.match(结果.stdout, /测试文件里有「欠测试」标记但台账没记/);
    assert.match(结果.stdout, /测试\/甲\.test\.mjs/);
    assert.match(结果.stdout, /7\. 断开之后要有连上/, "要报出标记行上的测试名");
    assert.match(结果.stdout, /警告 1 条（不影响通过）/);
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});

test("3. 台账记对了就绿：标记行能在台账里找到同名记录 → 一条都不报", () => {
  const 根 = 造根({
    台账: 记一行({ 文件: "测试/乙.test.mjs", 测试名: "8. 主动断开也要等连上" }),
    文件: { "测试/乙.test.mjs": `// ${标}主动断开也等一个连上\ntest("8. 主动断开也要等连上", () => {});\n` },
  });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `记对了不该报：\n${结果.stdout}\n${结果.stderr}`);
    assert.doesNotMatch(结果.stdout, /（警告）/);
    assert.doesNotMatch(结果.stdout, /（提示）/);
    assert.doesNotMatch(结果.stdout, /欠测试的账是假的/);
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});

test("4. 台账文件整个不存在 + 测试里没标记 → 不报（第一次记账前不该天天黄）", () => {
  const 根 = 造根({ 文件: { "测试/丙.test.mjs": 'test("普通的测试", () => {});\n' } });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `不该红：\n${结果.stdout}\n${结果.stderr}`);
    assert.doesNotMatch(结果.stdout, /（警告）/);
    assert.doesNotMatch(结果.stdout, /（提示）/);
    assert.doesNotMatch(结果.stdout, /欠测试/);
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});

test("5. 台账文件整个不存在 + 测试里带标记 → 提示，退出码不变", () => {
  const 根 = 造根({
    文件: { "测试/丁.test.mjs": `// ${标}日志只记断了不记连上\ntest("9. 断开之后要有连上", () => {});\n` },
  });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `提示不该拦：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /（提示）/);
    assert.match(结果.stdout, /欠测试台账还没建/);
    assert.match(结果.stdout, /共享\/台账\/欠测试\.jsonl/);
    assert.match(结果.stdout, /测试\/丁\.test\.mjs/);
    assert.match(结果.stdout, /提示 1 条（不影响通过）/);
    assert.doesNotMatch(结果.stdout, /（警告）/, "没建台账时只报一条提示，不逐条刷黄");
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});

test("6. 台账指向的文件不在了 → 提示（搬家不是赖账），退出码不变", () => {
  const 根 = 造根({ 台账: 记一行({ 文件: "测试/搬走了.test.mjs", 测试名: "随便一条" }) });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `文件不在不该红也不该黄：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /（提示）/);
    assert.match(结果.stdout, /文件不在了/);
    assert.match(结果.stdout, /搬走了\.test\.mjs/);
    assert.match(结果.stdout, /随便一条/, "提示里要带测试名，人才搜得到它搬到哪");
    assert.doesNotMatch(结果.stdout, /（警告）/);
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});

test("7. 插件 selftest.js 里的标记也算（飞书收那条成对测试就写在 selftest.js 里）", () => {
  const 根 = 造根({
    台账: "",
    文件: { "插件/甲/selftest.js": `// ${标}日志只记断了不记连上\nconsole.log("ok");\n` },
  });
  try {
    const 结果 = 跑体检(根);
    assert.equal(结果.status, 0, `漏记只是警告：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /（警告）/);
    assert.match(结果.stdout, /插件\/甲\/selftest\.js/);
    assert.equal(最后一行(结果.stdout), "体检通过");
  } finally {
    清掉(根);
  }
});
