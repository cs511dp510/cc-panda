// 记忆插件按「对话编号」认板块：`飞书-脑壳` 这种不是板块常驻对话的编号也要认成 脑壳。
// 用 真 板块.找 当校验，记忆自己不判断哪些目录是板块。
// 全部用临时目录，不碰项目里的板块和记忆。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { setup } from "../插件/记忆/index.js";
import { 建板块管家 } from "../插件/板块/核心.mjs";

function 写私有记忆(根, 名字) {
  const 目录 = path.join(根, "板块", 名字, "记忆");
  fs.mkdirSync(目录, { recursive: true });
  fs.writeFileSync(
    path.join(根, "板块", 名字, "宪法.md"),
    `# ${名字}宪法\n\n板块宪法-${名字}\n`,
    "utf8",
  );
  fs.writeFileSync(
    path.join(目录, "私有记忆.md"),
    [
      "# 私有记忆",
      "",
      "## 核心职责",
      "",
      `核心职责-${名字}`,
      "",
      "## §〇 当前交接",
      "",
      `交接-${名字}`,
      "",
      "## §五 决策与坑",
      "",
      `坑-${名字}`,
      "",
    ].join("\n"),
    "utf8",
  );
  return 目录;
}

/** 造一个临时根：两个板块，其中 脑壳 的常驻对话编号不是 飞书-脑壳。 */
function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生记忆认编号-"));
  for (const 名字 of ["脑壳", "锤子"]) {
    const 目录 = 写私有记忆(根, 名字);
    fs.writeFileSync(
      path.join(根, "板块", 名字, ".对话.json"),
      JSON.stringify({ 对话编号: `板块-${名字}-20260101-000000-0000`, 记录文件: null }, null, 2),
      "utf8",
    );
    assert.ok(fs.existsSync(目录));
  }
  return 根;
}

/** 起记忆插件：能力表里只给 板块.找，别的都没有。 */
async function 起记忆(根) {
  const 管家 = 建板块管家({
    根,
    配置: {},
    取能力: async (名) => {
      throw new Error(`没有这个能力：${名}`);
    },
    发事件: () => {},
  });

  const 能力们 = new Map();
  const 旧根 = process.env.TANSHENG_ROOT;
  process.env.TANSHENG_ROOT = 根;
  await setup({
    配置: { 记忆: { 登记工具给板块: false } },
    注册能力: (名, 函数) => 能力们.set(名, 函数),
    取能力: async (名) => {
      if (名 === "板块.找") return (参数) => 管家.找(参数);
      throw new Error(`没有这个能力：${名}`);
    },
  });

  return {
    根,
    写交接: 能力们.get("记忆.写交接"),
    收() {
      管家.清理();
      if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
      else process.env.TANSHENG_ROOT = 旧根;
    },
  };
}

test("1. 对话编号「飞书-脑壳」写交接，真的落到 板块/脑壳/记忆", async () => {
  const 根 = 造根();
  const 记忆 = await 起记忆(根);
  try {
    const 结果 = await 记忆.写交接({
      内容: "### 干到哪\n\n飞书那条对话能写记忆了。",
      调用者: { 对话编号: "飞书-脑壳", 名字: "飞书-脑壳" },
    });
    assert.match(结果?.文件 ?? "", /板块\/脑壳\/记忆\/私有记忆\.md/, `应该落到脑壳：${JSON.stringify(结果)}`);

    const 文字 = fs.readFileSync(path.join(根, "板块", "脑壳", "记忆", "私有记忆.md"), "utf8");
    assert.match(文字, /飞书那条对话能写记忆了/, "盘上脑壳的记忆应该真变了");

    const 锤子文字 = fs.readFileSync(path.join(根, "板块", "锤子", "记忆", "私有记忆.md"), "utf8");
    assert.doesNotMatch(锤子文字, /飞书那条对话能写记忆了/, "不许写到别的板块去");
  } finally {
    记忆.收();
  }
});

test("2. 对话编号「板块-锤子」照旧认成 锤子", async () => {
  const 根 = 造根();
  const 记忆 = await 起记忆(根);
  try {
    const 结果 = await 记忆.写交接({
      内容: "### 干到哪\n\n板块-锤子 还认得出来。",
      调用者: { 对话编号: "板块-锤子", 名字: "板块-锤子" },
    });
    assert.match(结果?.文件 ?? "", /板块\/锤子\/记忆\/私有记忆\.md/, `应该落到锤子：${JSON.stringify(结果)}`);
  } finally {
    记忆.收();
  }
});

test("3. 认不出的对话编号仍然抛错，文案不变", async () => {
  const 根 = 造根();
  const 记忆 = await 起记忆(根);
  try {
    await assert.rejects(
      () =>
        记忆.写交接({
          内容: "### 干到哪\n\n这条写不进去。",
          调用者: { 对话编号: "不是板块的对话", 名字: "不是板块的对话" },
        }),
      (错误) => {
        assert.match(错误.message, /找不到板块「不是板块的对话」/, `报错文案不对：${错误.message}`);
        return true;
      },
    );
  } finally {
    记忆.收();
  }
});
