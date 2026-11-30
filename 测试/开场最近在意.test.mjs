// 开场【主人最近在意】（任务 0067）：取自 共享/主人画像.md 的「三、你现在在意什么」，
// 压成一段、字数可调（画像摘录最多字，默认 120），读不到就整段不出现。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  合设置,
  取最近在意段,
  读默认设置,
  造开场提示词,
} from "../插件/板块/核心.mjs";

const 板块默认设置 = 合设置(读默认设置(path.join(process.cwd(), "插件", "板块")), {});

const 在意的节 = [
  "## 三、你现在在意什么",
  "",
  "- **出门能跟我说话**——手机端、飞书通道。",
  "- **演示块要能点能拖**，改个数字能看见结果。",
  "- **长期记忆**：让我知道你的习惯、知道你要我怎么做事。",
  "",
  "### 补充（示例原话）",
  "",
  "「多接几个平台，手上有什么设备都能用上」",
  "",
];

function 写(根, 相对, 内容) {
  const 文件 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 造根({ 画像 = true, 有在意节 = true } = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生最近在意-"));
  写(根, "宪法/总宪法.md", "# 总宪法\n\n总宪法内容\n");
  写(根, "开场/01-a.md", "共用第一条\n");
  写(根, "板块/锤子/名片.md", "# 锤子\n\n名片锤子\n");
  写(根, "板块/锤子/宪法.md", "# 锤子宪法\n\n宪法内容锤子\n");
  写(根, "板块/锤子/身份卡.md", "# 身份卡\n\n身份卡锤子\n");
  写(根, "板块/锤子/技能/会测试.md", "# 会测试\n\n能跑测试。\n");
  写(
    根,
    "板块/锤子/记忆/私有记忆.md",
    ["# 私有记忆", "", "## 核心职责", "", "核心职责锤子", "", "## §〇 当前交接", "", "交接正文", ""].join(
      "\n",
    ),
  );
  if (画像) {
    const 行们 = [
      "# 主人画像（权威版）",
      "",
      "## 二、你要我怎么干活",
      "",
      "1. **先对齐再动手。**",
      "",
    ];
    if (有在意节) 行们.push(...在意的节);
    else 行们.push("## 四、别的", "", "不该进开场", "");
    写(根, "共享/主人画像.md", 行们.join("\n"));
  }
  return 根;
}

function 清根(根) {
  fs.rmSync(根, { recursive: true, force: true });
}

function 造(根, 覆盖 = {}) {
  return 造开场提示词(根, path.join(根, "板块", "锤子"), { ...板块默认设置, ...覆盖 });
}

function 摘出这段(提示词) {
  const 头 = "【主人最近在意】\n";
  const 起 = 提示词.indexOf(头);
  if (起 < 0) return null;
  const 余 = 提示词.slice(起 + 头.length);
  const 停 = 余.indexOf("\n\n");
  return 停 < 0 ? 余 : 余.slice(0, 停);
}

test("1. 开场有【主人最近在意】，位置在【我会的技能】之后、【板块宪法】之前，默认不超 120 字", () => {
  const 根 = 造根();
  try {
    const 提示词 = 造(根);
    const 段 = 摘出这段(提示词);
    assert.ok(段, "应该有【主人最近在意】这一段");
    assert.ok(段.includes("出门能跟我说话"), `该是「你现在在意什么」那节：${段}`);
    assert.ok(!段.includes("先对齐再动手"), "不该混进「你要我怎么干活」那节");
    assert.ok(!段.includes("**"), "压成一段，不留 Markdown 加粗");
    assert.ok(!段.includes("\n"), "压成一段，不是多行");
    assert.ok(Array.from(段).length <= 120, `默认最多 120 字，实际 ${Array.from(段).length}`);

    const 位 = (词) => 提示词.indexOf(词);
    assert.ok(位("【我会的技能】") < 位("【主人最近在意】"), "在技能之后");
    assert.ok(位("【主人最近在意】") < 位("【板块宪法】"), "在板块宪法之前");
  } finally {
    清根(根);
  }
});

test("2. 画像里没这一节 / 整个文件没有：这段不出现、不报错、不留空行", () => {
  const 缺节 = 造根({ 有在意节: false });
  try {
    const 提示词 = 造(缺节);
    assert.ok(!提示词.includes("【主人最近在意】"), "没这节就不出现");
    assert.ok(!提示词.includes("不该进开场"));
    assert.ok(!/\n{3,}/.test(提示词), "不留多余空行");
    assert.ok(提示词.includes("【板块宪法】"), "别的节照旧");
  } finally {
    清根(缺节);
  }

  const 缺文件 = 造根({ 画像: false });
  try {
    const 提示词 = 造(缺文件);
    assert.ok(!提示词.includes("【主人最近在意】"), "文件都没有就不出现");
    assert.ok(提示词.includes("【§〇 当前交接（"), "别的节照旧");
  } finally {
    清根(缺文件);
  }
});

test("3. 画像摘录最多字 调成 20：那段不超 20 字", () => {
  const 根 = 造根();
  try {
    const 段 = 摘出这段(造(根, { 画像摘录最多字: 20 }));
    assert.ok(段, "截短了也要出现");
    assert.ok(Array.from(段).length <= 20, `实际 ${Array.from(段).length} 字：${段}`);
    assert.ok(段.trim().length > 0);
  } finally {
    清根(根);
  }
});

test("4. 关掉开关就不出现；默认值是 开 + 120 字（代码和 默认设置.json 两边对得上）", () => {
  const 根 = 造根();
  try {
    const 提示词 = 造(根, { 开场带最近在意: false });
    assert.ok(!提示词.includes("【主人最近在意】"));
    assert.ok(!提示词.includes("出门能跟我说话"));
  } finally {
    清根(根);
  }

  const 出厂 = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "插件", "板块", "默认设置.json"), "utf8"),
  );
  assert.equal(出厂["开场带最近在意"], true, "默认设置.json 的开关默认开着");
  assert.equal(出厂["画像摘录最多字"], 120, "默认设置.json 的字数上限默认 120");
  assert.equal(板块默认设置.画像摘录最多字, 120, "代码里的兜底也是 120");
  assert.equal(板块默认设置.开场带最近在意, true);
});

test("5. 取最近在意段 只看「你现在在意什么」那节；节是空的就返回空串", () => {
  const 根 = 造根();
  try {
    const 段 = 取最近在意段(根, { 画像摘录最多字: 1000 });
    assert.ok(段.includes("出门能跟我说话"));
    assert.ok(段.includes("你的兴趣") === false, "小标题去掉，只留内容");

    写(根, "共享/主人画像.md", "# 主人画像\n\n## 三、你现在在意什么\n\n## 四、别的\n\n内容\n");
    assert.equal(取最近在意段(根, { 画像摘录最多字: 1000 }), "", "节空了就整段不出现");
  } finally {
    清根(根);
  }
});
