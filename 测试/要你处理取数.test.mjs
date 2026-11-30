// 0123「要你处理」取数改造：
// 除了原有五路（待发 / 待办 / 申请 / 待装面板 / 停下等审），再收两路：
//   ① 任务池里「卡住」「待合超时」「在做超时」的单；
//   ② 给主人说里未读的「要你定」「7 天内的发现」（日报默认不进）。
// 还有：划掉（只记一笔、不写回源头）、超期沉底、可筛。
//
// 全部用临时根：真界面接口 + 一个假数据源插件（只提供 任务池.列 / 给主人.列）。
// 时间一律注入「现在」，不用真时间——不然跑到第二天就红了。
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 复制插件, 写插件, 装插件, 造临时根 } from "./工具.mjs";

const 现在 = "2026-11-19T12:00:00.000Z";
const 现在毫秒 = Date.parse(现在);
const 分钟前 = (分) => new Date(现在毫秒 - 分 * 60000).toISOString();
const 小时前 = (时) => new Date(现在毫秒 - 时 * 3600000).toISOString();
const 天前 = (天) => new Date(现在毫秒 - 天 * 86400000).toISOString();

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

function 摘要哈希(路径) {
  return crypto.createHash("sha256").update(fs.readFileSync(路径)).digest("hex");
}

/** 一张任务单：正文里带要显示的手写字段（谁在做 / 等谁 / 等什么）。 */
function 单子({ 编号, 状态, 时间, 摘要, 谁在做 = "", 等谁 = null, 等什么 = null }) {
  return {
    单: {
      编号,
      消息编号: `消息-${编号}`,
      谁派的: "脑壳",
      给谁: "锤子",
      时间,
      紧急: "普通",
      紧急理由: "",
      同一件事: "",
      状态,
      谁在做,
      摘要,
      文件: `共享/任务池/${编号}.md`,
    },
    正文: [
      `# 任务 ${编号}`,
      "",
      `- 编号: ${编号}`,
      `- 时间: ${时间}`,
      `- 状态: ${状态}`,
      `- 谁在做: ${谁在做}`,
      ...(等谁 === null ? [] : [`- 等谁: ${等谁}`]),
      ...(等什么 === null ? [] : [`- 等什么: ${等什么}`]),
      "",
      "## 派单原文",
      "",
      `现象：${摘要}`,
      "",
      "## 备注",
      "",
    ].join("\n"),
  };
}

/** 一条给主人的消息（信箱里的原样）。 */
function 消息({ 编号, 种类, 内容, 时间, 状态 = "未读", 谁 = "锤子" }) {
  return { 编号, 时间, 谁, 种类, 内容, 状态, 回话: [] };
}

const 默认单们 = [
  // 该进的
  单子({ 编号: "0101", 状态: "卡住", 时间: 小时前(2), 摘要: "卡在这一步了，等你看", 谁在做: "锤子", 等谁: "主人" }),
  单子({ 编号: "0102", 状态: "待合", 时间: 分钟前(31), 摘要: "派了三十一分钟还没合" }),
  单子({ 编号: "0103", 状态: "待合", 时间: 分钟前(29), 摘要: "差一分钟，不该进" }),
  单子({ 编号: "0104", 状态: "在做", 时间: 小时前(25), 摘要: "派了一天多还没完" }),
  单子({ 编号: "0105", 状态: "在做", 时间: 小时前(23), 摘要: "才二十三个小时，不该进" }),
  // 一律不进的
  单子({ 编号: "0106", 状态: "完成", 时间: 小时前(30), 摘要: "做完了" }),
  单子({ 编号: "0107", 状态: "撤了", 时间: 小时前(40), 摘要: "撤掉了" }),
  单子({ 编号: "0108", 状态: "待领", 时间: 小时前(40), 摘要: "还没人领" }),
  // 超期沉底：卡住，但是十五天前派的
  单子({ 编号: "0109", 状态: "卡住", 时间: 天前(15), 摘要: "很久以前卡住的" }),
];

const 默认消息们 = [
  消息({ 编号: "给主人-1-0001", 种类: "要你定", 内容: "这件事要不要做，你说一句", 时间: 小时前(5) }),
  消息({ 编号: "给主人-2-0001", 种类: "发现", 内容: "六天前的发现", 时间: 天前(6) }),
  消息({ 编号: "给主人-3-0001", 种类: "发现", 内容: "八天前的发现", 时间: 天前(8) }),
  消息({ 编号: "给主人-4-0001", 种类: "日报", 内容: "今天的日报", 时间: 小时前(1) }),
  消息({ 编号: "给主人-5-0001", 种类: "想法", 内容: "一个想法", 时间: 小时前(1) }),
  消息({ 编号: "给主人-6-0001", 种类: "要你定", 内容: "已经读过的要你定", 时间: 小时前(3), 状态: "已读" }),
];

async function 起环境({ 单们 = 默认单们, 消息们 = 默认消息们, 额外配置 = {} } = {}) {
  const 临时 = await 造临时根({ 额外配置 });
  const 根 = 临时.根;
  复制插件(根, "界面接口");

  for (const 项 of 单们) {
    写文件(path.join(根, "共享", "任务池", `${项.单.编号}.md`), 项.正文);
  }
  // 给主人的那份人看的文件：划掉前后必须一字不差。
  写文件(path.join(根, "共享", "给主人.md"), "# 给主人\n\n## 2026-11-19 10:00 · 锤子 · 要你定\n这件事要不要做，你说一句\n");

  写插件(根, "假数据源", {
    名字: "假数据源",
    提供: ["任务池.列", "给主人.列"],
    入口内容: [
      "export function setup(ctx) {",
      `  const 单们 = ${JSON.stringify(单们.map((项) => 项.单))};`,
      `  const 消息们 = ${JSON.stringify(消息们)};`,
      "  ctx.注册能力(\"任务池.列\", async (参数 = {}) => {",
      "    const 要详细 = 参数.详细 === true;",
      "    const 编号 = typeof 参数.编号 === \"string\" ? 参数.编号 : \"\";",
      "    return 单们",
      "      .filter((单) => !编号 || 单.编号 === 编号)",
      "      .map((单) => (要详细 ? { ...单, 正文: 单.摘要, 备注们: [] } : { ...单 }));",
      "  });",
      "  ctx.注册能力(\"给主人.列\", async (参数 = {}) => {",
      "    const 只未读 = 参数.只看未读 === true;",
      "    const 条数 = Number(参数.条数 ?? 0);",
      "    const 选 = 消息们.filter((行) => !只未读 || 行.状态 === \"未读\");",
      "    return (条数 > 0 ? 选.slice(0, 条数) : 选).map((行) => ({ ...行 }));",
      "  });",
      "}",
      "",
    ].join("\n"),
  });

  const 装好 = await 装插件({ 根, 配置: 临时.配置, 插件目录: path.join(根, "插件") });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }

  async function 收() {
    try {
      await 装好.注册表.关全部();
    } catch {
      // 收尾出错不盖住测试结果。
    }
    装好.还原根();
    临时.清理();
  }

  async function 读(查询 = "") {
    const 响应 = await fetch(
      `http://127.0.0.1:${临时.界面端口}/要你处理?现在=${encodeURIComponent(现在)}${查询}`,
    );
    assert.equal(响应.status, 200, "/要你处理 要回 200");
    const 数据 = await 响应.json();
    return Array.isArray(数据) ? 数据 : [];
  }

  async function 按(按钮, 体) {
    const 响应 = await fetch(`http://127.0.0.1:${临时.界面端口}/按钮/${encodeURIComponent(按钮)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(体),
    });
    return { 状态: 响应.status, 数据: await 响应.json().catch(() => null) };
  }

  return { 根, 临时, 装好, 收, 读, 按 };
}

/** 列表里找某编号的一条；找不到返回 null。 */
function 找(条们, 编号) {
  return 条们.find((条) => String(条.编号) === String(编号)) ?? null;
}

const 编号们 = (条们) => 条们.map((条) => String(条.编号));

test("1. 卡住的单一定进，种类是「卡住」", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读();
    const 条 = 找(条们, "0101");
    assert.ok(条, "卡住的 0101 要在列表里");
    assert.equal(条.种类, "卡住");
    assert.equal(条.来源, "任务池");
    assert.equal(条.时间, 小时前(2));
    assert.deepEqual(条.按钮, ["划掉"], "任务池的单只给「划掉」");
    assert.ok(条.标题.startsWith("#0101 "), "标题要带编号");
  } finally {
    await 环境.收();
  }
});

test("2. 待合：派了 31 分钟进，29 分钟不进（按注入的现在算）", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读();
    const 进 = 找(条们, "0102");
    assert.ok(进, "待合 31 分钟的要进");
    assert.equal(进.种类, "待合超时");
    assert.equal(找(条们, "0103"), null, "待合 29 分钟的不许进");
  } finally {
    await 环境.收();
  }
});

test("3. 在做：派了 25 小时进，23 小时不进", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读();
    const 进 = 找(条们, "0104");
    assert.ok(进, "在做 25 小时的要进");
    assert.equal(进.种类, "在做超时");
    assert.equal(找(条们, "0105"), null, "在做 23 小时的不许进");
  } finally {
    await 环境.收();
  }
});

test("4. 完成 / 撤了 / 待领 一个都不出现", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读("&含超期=1");
    for (const 编号 of ["0106", "0107", "0108"]) {
      assert.equal(找(条们, 编号), null, `${编号} 不该出现`);
    }
    const 状态们 = 条们.filter((条) => 条.来源 === "任务池").map((条) => 条.种类);
    assert.ok(
      !状态们.some((种) => ["完成", "撤了", "待领"].includes(种)),
      "任务池那三路只认卡住 / 待合超时 / 在做超时",
    );
  } finally {
    await 环境.收();
  }
});

test("5. 给主人：要你定必进；发现 6 天前进、8 天前不进；日报默认不进，设成显才进", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读();
    const 要你定 = 找(条们, "给主人-1-0001");
    assert.ok(要你定, "未读的「要你定」一定进");
    assert.equal(要你定.种类, "要你定");
    assert.equal(要你定.来源, "给主人说");
    assert.ok(找(条们, "给主人-2-0001"), "6 天前的发现要进");
    assert.equal(找(条们, "给主人-3-0001"), null, "8 天前的发现不进");
    assert.equal(找(条们, "给主人-4-0001"), null, "日报默认不进");
    assert.equal(找(条们, "给主人-5-0001"), null, "「想法」这一版不收");
    assert.equal(找(条们, "给主人-6-0001"), null, "已读的不进");
  } finally {
    await 环境.收();
  }

  // 设置里把「显示日报」打开，日报就该自己出来，并且带折起。
  const 开日报 = await 起环境({ 额外配置: { 界面接口: { 要你处理: { 显示日报: true } } } });
  try {
    const 条们 = await 开日报.读();
    const 日报 = 找(条们, "给主人-4-0001");
    assert.ok(日报, "设置里开了「显示日报」，日报就要出现");
    assert.equal(日报.折起, true, "日报要带折起");
  } finally {
    await 开日报.收();
  }
});

test("6. 划掉：只写一笔账，任务池单子和给主人.md 一字不差，划掉的不再出现", async () => {
  const 环境 = await 起环境();
  try {
    const 单子文件 = path.join(环境.根, "共享", "任务池", "0101.md");
    const 给主人文件 = path.join(环境.根, "共享", "给主人.md");
    const 划掉文件 = path.join(环境.根, "data", "界面接口", "划掉.jsonl");
    const 前单子 = 摘要哈希(单子文件);
    const 前给主人 = 摘要哈希(给主人文件);
    assert.equal(fs.existsSync(划掉文件), false, "还没划过，账本不该有");

    const 结果 = await 环境.按("划掉", { 编号: "0101" });
    assert.equal(结果.状态, 200, `按钮要回 200，实际：${JSON.stringify(结果.数据)}`);
    assert.equal(结果.数据?.划掉, true);

    // 只写账本这一处。
    const 账 = fs
      .readFileSync(划掉文件, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((行) => JSON.parse(行));
    assert.equal(账.length, 1, "划一条只记一行");
    assert.equal(账[0].编号, "0101");
    assert.equal(账[0].谁, "主人");
    assert.ok(Number.isFinite(Date.parse(账[0].时间)), "要记下划掉的时间");

    // 源头一个字节都不许动。
    assert.equal(摘要哈希(单子文件), 前单子, "任务单文件被改了");
    assert.equal(摘要哈希(给主人文件), 前给主人, "给主人.md 被改了");

    // 划掉的不再出现，但状态没被改。
    const 条们 = await 环境.读();
    assert.equal(找(条们, "0101"), null, "划掉的 0101 不该再出现");
    assert.ok(fs.readFileSync(单子文件, "utf8").includes("- 状态: 卡住"), "任务池状态不许被改");

    // 同一个编号再划一次：账本不多一行。
    const 再划 = await 环境.按("划掉", { 编号: "0101" });
    assert.equal(再划.状态, 200);
    assert.equal(再划.数据?.重复, true);
    const 账行数 = fs.readFileSync(划掉文件, "utf8").split(/\r?\n/).filter(Boolean).length;
    assert.equal(账行数, 1, "同一个编号重复划，只留一条");
  } finally {
    await 环境.收();
  }
});

test("7. 超期 15 天的单照样返回，带超期:true，且排在最后一条", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读();
    const 老 = 找(条们, "0109");
    assert.ok(老, "超期的单要照样返回，只是沉底");
    assert.equal(老.超期, true);
    assert.equal(编号们(条们).at(-1), "0109", "超期的那条要排在最后");

    // 含超期=1 时回原档，不再沉底。
    const 不沉 = await 环境.读("&含超期=1");
    assert.equal(编号们(不沉).at(-1) === "0109", false, "含超期=1 时不沉底");
    assert.equal(找(不沉, "0109")?.超期, true, "不沉底也照样标着超期");
  } finally {
    await 环境.收();
  }
});

test("8. 手写字段：单子里有「等谁」就显示，没有就写「没写」", async () => {
  const 环境 = await 起环境();
  try {
    const 条们 = await 环境.读();
    const 有 = 找(条们, "0101");
    assert.equal(有.展开?.等谁, "主人", "写了「- 等谁: 主人」就要显示「主人」");
    assert.equal(有.展开?.等什么, "没写");
    assert.equal(有.展开?.谁在做, "锤子");

    const 没 = 找(条们, "0102");
    assert.equal(没.展开?.等谁, "没写", "没写就是「没写」，不许留空");
    assert.equal(没.展开?.等什么, "没写");
  } finally {
    await 环境.收();
  }
});

test("9. 默认筛选不显日报；含日报=1 才把日报放进来", async () => {
  const 环境 = await 起环境();
  try {
    const 默认 = await 环境.读();
    const 含日报 = await 环境.读("&含日报=1");
    assert.notEqual(默认.length, 含日报.length, "两种取法的条数要不一样");
    assert.equal(默认.some((条) => 条.种类 === "日报"), false, "默认不该有日报");
    assert.equal(含日报.some((条) => 条.种类 === "日报"), true, "含日报=1 要有日报");

    // 种类=话术也能筛：只要任务池那几路时，给主人的不该出现。
    const 只要任务池 = await 环境.读("&种类=任务池");
    assert.ok(只要任务池.length > 0, "种类=任务池 不该是空的");
    assert.equal(
      只要任务池.every((条) => 条.来源 === "任务池"),
      true,
      "种类=任务池 时只留任务池的单",
    );
  } finally {
    await 环境.收();
  }
});
