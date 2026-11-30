// 记忆自检：用临时板块，不碰项目里的记忆。
// 正常：写交接、追加决策、读写项目记忆、搬归档、审计都按预期。
// 坏样本：写 5 KB 的 §〇 交接，必须被拒；没拒就说明红线是摆设。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建记忆, 取节 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生记忆自检-"));
const 板块目录 = path.join(根, "板块", "甲");
const 私有路径 = path.join(板块目录, "记忆", "私有记忆.md");

fs.mkdirSync(path.join(板块目录, "记忆"), { recursive: true });
fs.writeFileSync(
  私有路径,
  [
    "# 私有记忆",
    "",
    "## 核心职责",
    "",
    "会测试",
    "",
    "## §〇 当前交接",
    "",
    "原来的交接",
    "",
    "## §二 现状与接口",
    "",
    "判据甲",
    "命令甲",
    "",
    "## §五 决策与坑",
    "",
    "- 2026-01-01：老坑",
    "",
  ].join("\n"),
  "utf8",
);

let 备份路径 = null;
let 备份内容 = null;
const 能力表 = new Map([
  [
    "快照.存",
    async ({ 路径 }) => {
      备份路径 = 路径;
      备份内容 = fs.readFileSync(路径, "utf8");
      return { 快照编号: "快照-自检" };
    },
  ],
  [
    "快照.退回",
    async () => {
      if (!备份路径) throw new Error("没有备份");
      fs.writeFileSync(备份路径, 备份内容, "utf8");
      return { 退回了: [] };
    },
  ],
]);

const 记忆 = 建记忆({
  根,
  取能力: async (名) => {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
});

let 退出码 = 0;

try {
  if (是坏样本) {
    const 大字 = "长".repeat(2000);
    let 拒了 = false;
    try {
      await 记忆.写交接({ 板块: "甲", 调用者: "甲", 内容: 大字 });
    } catch (错误) {
      拒了 = /超过|上限/.test(String(错误?.message ?? 错误));
    }
    if (拒了) {
      console.error("记忆坏样本按预期被拒：5 KB 的 §〇 交接写不进去");
      退出码 = 1;
    } else {
      console.error("记忆坏样本没被拒：5 KB 的 §〇 交接居然写进去了");
      退出码 = 0;
    }
  } else {
    await 记忆.写交接({ 板块: "甲", 调用者: "甲", 内容: "新的交接甲" });
    assert.match(fs.readFileSync(私有路径, "utf8"), /新的交接甲/);

    await 记忆.追加决策({ 板块: "甲", 调用者: "甲", 内容: "踩了个坑" });
    assert.match(fs.readFileSync(私有路径, "utf8"), /踩了个坑/);

    await 记忆.写项目({ 板块: "甲", 调用者: "甲", 项目: "测试项目", 内容: "项目状态甲\n" });
    const 项目 = await 记忆.读项目({ 板块: "甲", 项目: "测试项目" });
    assert.equal(项目.存在, true);
    assert.match(项目.内容, /项目状态甲/);

    // 0069：按节写只换这一节，别的节不动；存储上限默认 0（不限）。
    await 记忆.写项目({ 板块: "甲", 调用者: "甲", 项目: "测试项目", 内容: "项目状态甲\n\n## 成果证据\n\n- 老证据\n" });
    await 记忆.写项目({ 板块: "甲", 调用者: "甲", 项目: "测试项目", 节: "成果证据", 内容: "- 证据乙" });
    const 按节写后 = (await 记忆.读项目({ 板块: "甲", 项目: "测试项目" })).内容;
    assert.match(按节写后, /证据乙/, "按节写应该换掉这一节");
    assert.doesNotMatch(按节写后, /老证据/, "这一节整节换掉");
    assert.match(按节写后, /项目状态甲/, "别的节不该动");

    const 私有 = await 记忆.读({ 板块: "甲" });
    assert.equal(私有.存在, true);
    assert.match(私有.内容, /新的交接甲/);

    const 搬 = await 记忆.搬归档({ 板块: "甲", 调用者: "甲", 文件: "私有记忆.md", 段: "§二" });
    assert.equal(搬.核对, "通过");
    const 搬后 = fs.readFileSync(私有路径, "utf8");
    assert.doesNotMatch(搬后, /判据甲/, "搬走后原位置不该还留着这一节的内容");
    assert.match(搬后, /读 归档\//);
    const 归档文本 = fs.readFileSync(path.join(根, 搬.到), "utf8");
    assert.match(归档文本, /判据甲/);
    assert.match(归档文本, /命令甲/);

    const 审计 = fs.readFileSync(记忆.审计路径, "utf8").split("\n").filter((行) => 行.trim());
    assert.ok(审计.length >= 4, "每次写盘都应该留审计");
    for (const 行 of 审计) {
      const 一条 = JSON.parse(行);
      assert.ok(一条.谁 && 一条.时间 && 一条.文件, `审计行缺字段：${行}`);
    }

    // 快照没装时必须拒搬。
    const 没快照 = 建记忆({
      根,
      取能力: async () => {
        throw new Error("没有这个能力");
      },
    });
    await assert.rejects(
      没快照.搬归档({ 板块: "甲", 调用者: "甲", 文件: "私有记忆.md", 段: "§五" }),
      /没有快照，搬了退不回/,
    );

    // 取节 的四种边界：只要停错地方（尤其停到文件末尾），下面就会红。
    // 边界一：节后有同级标题要停，且取出的内容不含紧接的下一节标题。
    const 循环甲 = "## §〇 当前交接\n交接甲\n## §一 别的\n乙";
    const 取甲 = 取节(循环甲, "§〇");
    assert.equal(取甲, "交接甲", "节后有同级标题时应当停在那里");
    assert.ok(!取甲.includes("§一"), "取出的内容不该含紧接的下一节标题");
    assert.ok(!取甲.includes("乙"), "取出的内容不该含下一节的内容");

    // 边界二：节里更深的子标题不算新节，不许在子标题处停。
    const 循环乙 = "## §〇\n甲\n### 小标题\n乙\n## §一\n丙";
    const 取乙 = 取节(循环乙, "§〇");
    assert.equal(取乙, "甲\n### 小标题\n乙", "更深的子标题不该截断本节");
    assert.ok(取乙.includes("小标题") && 取乙.includes("乙"));
    assert.ok(!取乙.includes("§一") && !取乙.includes("丙"), "到同级标题要停");

    // 边界三：最后一节后面没有标题，才取到末尾。
    assert.equal(取节("## §一\n内容", "§一"), "内容", "最后一节要取到文件末尾");
    assert.equal(取节("## §一\n内容\n更多", "§一"), "内容\n更多");

    // 边界四：标题前后空行多少不影响结果。
    assert.equal(取节("## §〇\n\n甲\n\n## §一\n乙", "§〇"), "甲");
    assert.equal(取节("## §〇\n甲\n## §一\n乙", "§〇"), "甲");

    // 全篇没有这一节：取空，不许退化成整篇。
    assert.equal(取节("## §一\n甲", "§〇"), "");

    console.log("记忆自检通过：写、追加、项目记忆、搬归档、审计、没快照拒搬、取节四边界都按预期");
  }
} catch (错误) {
  console.error(`记忆自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
