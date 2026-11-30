// 0069：去掉记忆的存储容量红线 + 「写项目记忆」按节写。
// 全部用临时目录，不碰项目里的记忆。
// 反向验证（手工做过，交回里写）：
//  - 删掉 体检.js 里「0 = 不限」的 `> 0` 判断 → 第 3 条测试变红；
//  - 删掉 核心.mjs 里按节写那段分支 → 第 1、2 条测试变红。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 建记忆 } from "../插件/记忆/核心.mjs";
import { 体检 } from "../插件/记忆/体检.js";

/** 造一个最小根：一个板块「甲」、它的一份私有记忆和项目记忆。 */
function 造根({ 项目记忆 = null, 配置 = null } = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生记忆0069-"));
  const 记忆目录 = path.join(根, "板块", "甲", "记忆");
  fs.mkdirSync(path.join(记忆目录, "项目记忆"), { recursive: true });
  fs.writeFileSync(
    path.join(记忆目录, "私有记忆.md"),
    [
      "# 私有记忆",
      "",
      "## 核心职责",
      "",
      "会写记忆",
      "",
      "## §〇 当前交接",
      "",
      "原来的交接",
      "",
      "## §五 决策与坑",
      "",
      "- 2026-01-01：老坑",
      "",
    ].join("\n"),
    "utf8",
  );
  if (项目记忆 !== null) {
    fs.writeFileSync(path.join(记忆目录, "项目记忆", "大项目.md"), 项目记忆, "utf8");
  }
  if (配置) {
    fs.mkdirSync(path.join(根, "config"), { recursive: true });
    fs.writeFileSync(
      path.join(根, "config", "本机.json"),
      `${JSON.stringify(配置, null, 2)}\n`,
      "utf8",
    );
  }
  return 根;
}

/** 体检的问题有两种：容量这类是字符串，完成要证据那类是 {说明, 级别}。 */
function 说明(项) {
  return String(typeof 项 === "string" ? 项 : (项?.说明 ?? ""));
}

function 建(根) {
  return 建记忆({
    根,
    取能力: async (名) => {
      if (名 === "快照.存") return async () => ({ 快照编号: "快照-0069" });
      throw new Error(`没有这个能力：${名}`);
    },
  });
}

/** 一份 30 行、约 4 KB（>8192 字节）的项目记忆。 */
function 大项目记忆() {
  const 行们 = ["# 大项目", "", "## 状态", "", "进行中", "", "## 成果证据", "", "- 老证据", "", "## 过程记录", ""];
  for (let 序 = 0; 序 < 30; 序++) 行们.push(`- 过程记录 ${序 + 1}：${"内容".repeat(80)}`);
  return `${行们.join("\n")}\n`;
}

test("1. 30 行、4 KB 的项目记忆，用按节写补一节成果证据能写进去，别的节不动", async () => {
  const 原文 = 大项目记忆();
  const 根 = 造根({ 项目记忆: 原文 });
  try {
    assert.ok(Buffer.byteLength(原文, "utf8") > 4096, "夹具本身要超过 4 KB");
    assert.ok(原文.split("\n").filter((行) => 行.trim()).length > 30, "夹具本身要超过 30 行");

    const 记忆 = 建(根);
    const 结果 = await 记忆.写项目({
      板块: "甲",
      调用者: "甲",
      项目: "大项目",
      节: "成果证据",
      内容: "- bin/test 全部通过\n- 体检通过",
    });
    assert.equal(结果.写好了, true);
    assert.equal(结果.节, "成果证据");

    const 写后 = (await 记忆.读项目({ 板块: "甲", 项目: "大项目" })).内容;
    assert.match(写后, /bin\/test 全部通过/, "新的一节应该写进去");
    assert.doesNotMatch(写后, /- 老证据/, "整节应该被换掉");
    assert.match(写后, /过程记录 30/, "别的节内容要原样留着");
    assert.match(写后, /## 状态/, "别的节标题要原样留着");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("2. 整份覆盖写项目记忆不再限 10 行，30 多行照样能写", async () => {
  const 根 = 造根();
  try {
    const 记忆 = 建(根);
    const 内容 = 大项目记忆();
    await 记忆.写项目({ 板块: "甲", 调用者: "甲", 项目: "新项目", 内容 });
    const 读回 = (await 记忆.读项目({ 板块: "甲", 项目: "新项目" })).内容;
    assert.match(读回, /过程记录 30/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("3. 项目记忆超 8192 字节：默认不报；把上限填回 8192 又报", async () => {
  const 记忆文本 = 大项目记忆();
  assert.ok(Buffer.byteLength(记忆文本, "utf8") > 8192, "夹具本身要超过 8192 字节");

  // 默认（不写配置）：0 = 不限，体检不报这条。
  const 根1 = 造根({ 项目记忆: 记忆文本 });
  try {
    const 问题 = await 体检({ 根: 根1 });
    assert.equal(
      问题.filter((项) => /项目记忆.*超过/.test(说明(项))).length,
      0,
      `默认不该报容量上限，实际：${JSON.stringify(问题)}`,
    );
  } finally {
    fs.rmSync(根1, { recursive: true, force: true });
  }

  // 把上限填回 8192：开关真可调，又报。
  const 根2 = 造根({
    项目记忆: 记忆文本,
    配置: { 记忆红线: { 项目记忆上限字节: 8192 } },
  });
  try {
    const 问题 = await 体检({ 根: 根2 });
    const 报了 = 问题.filter((项) => /项目记忆.*超过 8192 字节/.test(说明(项)));
    assert.equal(报了.length, 1, `填回 8192 应该报一条，实际：${JSON.stringify(问题)}`);
  } finally {
    fs.rmSync(根2, { recursive: true, force: true });
  }
});

test("4. 写交接、追加决策原行为不变：§〇 超 4KB 拒、写回 11 行拒", async () => {
  const 根 = 造根();
  try {
    const 记忆 = 建(根);
    await assert.rejects(
      记忆.写交接({ 板块: "甲", 调用者: "甲", 内容: "长".repeat(2000) }),
      /超过.*字节|上限/,
      "§〇 超 4 KB 仍然要拒",
    );
    const 十一行 = Array.from({ length: 11 }, (_, 序) => `第 ${序 + 1} 行`).join("\n");
    await assert.rejects(
      记忆.写交接({ 板块: "甲", 调用者: "甲", 内容: 十一行 }),
      /最多 .* 行|超过/,
      "写回 11 行仍然要拒",
    );
    await assert.rejects(
      记忆.追加决策({ 板块: "甲", 调用者: "甲", 内容: 十一行 }),
      /最多 .* 行|超过/,
      "§五 追加 11 行仍然要拒",
    );

    // 按节写自己也守 10 行 / 2 KB：11 行的那一节要拒。
    const 根2 = 造根({ 项目记忆: 大项目记忆() });
    try {
      const 记忆2 = 建(根2);
      await assert.rejects(
        记忆2.写项目({ 板块: "甲", 调用者: "甲", 项目: "大项目", 节: "成果证据", 内容: 十一行 }),
        /最多 .* 行|超过/,
        "按节写的一节超过 10 行也要拒",
      );
    } finally {
      fs.rmSync(根2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("5. 项目记忆已经 9000 字节左右，整份覆盖写再写一次照样成功（0 = 不限）", async () => {
  const 原文 = 大项目记忆();
  assert.ok(Buffer.byteLength(原文, "utf8") > 8192, "夹具本身要超过 8192 字节");
  const 根 = 造根({ 项目记忆: 原文 });
  try {
    const 记忆 = 建(根);
    // 再写一份超过 8192 字节的内容：总量早就超过旧默认 8192，必须还能写进去。
    const 新内容 = `${原文}\n## 补记\n\n- 又写了一次\n`;
    const 结果 = await 记忆.写项目({ 板块: "甲", 调用者: "甲", 项目: "大项目", 内容: 新内容 });
    assert.equal(结果.写好了, true);
    assert.ok(结果.字节 > 8192, "写进去的确实是超过 8192 字节的整份文件");

    const 读回 = (await 记忆.读项目({ 板块: "甲", 项目: "大项目" })).内容;
    assert.match(读回, /又写了一次/, "整份覆盖写要真的落盘");
    assert.match(读回, /过程记录 30/, "旧内容应该照写进去的来");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
