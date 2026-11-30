// 检索自检：造临时对话目录，不碰项目里的 data/。
// 正常：中文两字能查、工具结果/thinking 不算命中、时间报消息自己的说话时间（没行内时间才退回文件名）、
// 条数默认与上限、多词全命中、跨消息 AND、目录没了返回空、只读。
// 坏样本：①复制一份核心、拿掉「只认 user/assistant」那一行，工具结果就会被搜出来；②删掉登记工具那一段；
// ③拿掉「只在他本人发话时贴」；④拿掉「跳过待定区」；⑤把匹配单位改回单条消息，跨消息那条必须红；
// ⑥把「优先用行内 timestamp」改回文件名优先，时间那条必须红 → 都必须报（退出非 0）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { 建检索, 北京时间 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);
const 是坏样本 = process.argv.includes("--坏样本");

const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检索自检-"));
const 对话目录 = path.join(临时根, "data", "插件", "发动机", "对话");

function 消息(角色, 文字, 时间 = "2026-11-09T06:00:01.000Z") {
  return { type: "message", timestamp: 时间, message: { role: 角色, content: [{ type: "text", text: 文字 }] } };
}

function 写(文件名, 行们) {
  fs.mkdirSync(对话目录, { recursive: true });
  const 文本 = 行们.map((行) => (typeof 行 === "string" ? 行 : JSON.stringify(行))).join("\n");
  fs.writeFileSync(path.join(对话目录, 文件名), `${文本}\n`, "utf8");
}

function 造数据() {
  // 甲：一条真的说过的话 + 三条应当被跳过（工具结果、role=tool、thinking）。
  写("2026-11-09T06-00-00-341Z_aaaa.jsonl", [
    { type: "session", id: "aaaa", timestamp: "2026-11-09T06:00:00.341Z" },
    消息("user", "我们今天研究一下历史检索怎么查"),
    消息("toolResult", "历史检索 研究"),
    消息("tool", "历史检索 研究"),
    {
      type: "message",
      timestamp: "2026-11-09T06:00:02.000Z",
      message: {
        role: "assistant",
        content: [
          { type: "thinking", thinking: "历史检索 研究 该怎么做" },
          { type: "text", text: "好，我先看数据在哪儿。" },
        ],
      },
    },
    消息("system", "历史检索 研究"),
    "{这行是半截坏 JSON",
  ]);

  // 乙：10 条命中，用来看条数默认 5 和上限。
  写(
    "2026-11-08T02-00-00-000Z_bbbb.jsonl",
    Array.from({ length: 10 }, (_, 号) =>
      消息("assistant", `第 ${号 + 1} 条：十条命中测试`, `2026-11-08T02:00:${String(号).padStart(2, "0")}.000Z`),
    ),
  );

  // 丙：25 条命中，用来看上限 20。
  写(
    "2026-11-07T02-00-00-000Z_cccc.jsonl",
    Array.from({ length: 25 }, (_, 号) =>
      消息("assistant", `第 ${号 + 1} 条：上限测试`, `2026-11-07T02:00:${String(号).padStart(2, "0")}.000Z`),
    ),
  );

  // 丁：多词，都在同一条消息里才算（旧口径的单条消息命中）。
  写("2026-11-06T02-00-00-000Z_dddd.jsonl", [
    消息("user", "只提到北京", "2026-11-06T02:00:01.000Z"),
    消息("user", "北京和上海都提到了", "2026-11-06T02:00:02.000Z"),
  ]);

  // 戊：跨消息 AND——三个词分散在四条消息里，没有一条消息三个词都齐。
  写("2026-11-05T02-00-00-000Z_eeee.jsonl", [
    消息("user", "这次的目标是先翻翻历史", "2026-11-05T02:00:01.000Z"),
    消息("assistant", "1321 那次对话里有记录", "2026-11-05T02:00:02.000Z"),
    消息("user", "目标 1321 是怎么定下来的", "2026-11-05T02:00:03.000Z"),
    消息("assistant", "提交之前再确认一遍", "2026-11-05T02:00:04.000Z"),
  ]);

  // 己：只有「目标」和「1321」，「提交」在另一个文件里——不许跨文件拼成命中。
  写("2026-11-05T03-00-00-000Z_ffff.jsonl", [
    消息("user", "目标先记下来", "2026-11-05T03:00:01.000Z"),
    消息("assistant", "1321 已经归档", "2026-11-05T03:00:02.000Z"),
  ]);

  // 庚：文件名写 06:00:00Z（北京 14:00），行里自己写 13:45:00Z（北京 21:45）——时间要报行里那个。
  写("2026-11-09T06-00-00-000Z_gggg.jsonl", [
    { type: "session", id: "gggg", timestamp: "2026-11-09T06:00:00.000Z" },
    消息("user", "斜杠时间那个是下午说的", "2026-11-09T13:45:00.000Z"),
    { type: "message", message: { role: "assistant", content: [{ type: "text", text: "无时标就退回文件名时间" }] } },
  ]);

  // 不是 .jsonl 的不看。
  fs.writeFileSync(path.join(对话目录, "备注.md"), "历史检索 研究", "utf8");
}

function 写长期记忆() {
  const 目录 = path.join(临时根, "共享");
  fs.mkdirSync(目录, { recursive: true });
  fs.writeFileSync(
    path.join(目录, "长期记忆.md"),
    [
      "# 长期记忆（自检夹具）",
      "",
      "---",
      "",
      "## 一、他的事",
      "",
      "### 重启时机：重启、换会话这类事我们自己判",
      "- 关键词：重启、换会话、看门狗、要不要重启",
      "- 出处：夹具",
      "",
      "## 待定",
      "",
      "### 待定里的一条：重启前要不要问他",
      "- 关键词：重启、待定、问他",
      "",
    ].join("\n"),
    "utf8",
  );
}

const 检索 = 建检索({ 根: 临时根 });

let 退出码 = 0;

/** 假发动机：只留登记口和工具列表，记下登记了哪些，不碰真进程。 */
function 造假发动机() {
  const 工具们 = [];
  return {
    登记工具: async (参数) => {
      工具们.push({ 工具名: 参数.工具名, 来源插件: 参数.来源插件, 类型: 参数.类型 });
      return { 登记了: true, 工具名: 参数.工具名 };
    },
    工具列表: () => [...工具们].sort((甲, 乙) => 甲.工具名.localeCompare(乙.工具名, "zh")),
  };
}

/** 假 ctx：能力存表里，只给出发动机.登记工具。 */
function 造ctx(发动机) {
  const 能力们 = new Map();
  const 工具们 = [];
  return {
    配置: {},
    能力们,
    工具们,
    注册能力: (名, 函数) => 能力们.set(名, 函数),
    取能力: (名) => {
      if (名 === "发动机.登记工具") return 发动机.登记工具;
      const 有 = 能力们.get(名);
      if (!有) throw new Error(`没有这个能力：${名}`);
      return 有;
    },
    发事件: () => {},
  };
}

try {
  if (是坏样本) {
    const 源 = fs.readFileSync(path.join(插件目录, "核心.mjs"), "utf8");
    const 原句 = `      if (角色 !== "user" && 角色 !== "assistant") continue; // 工具结果、system 全跳过。`;
    const 入口源 = fs.readFileSync(path.join(插件目录, "index.js"), "utf8");

    let 抓住了几样 = 0;

    // 坏样本一：拿掉「只认 user/assistant」，工具结果就会被搜出来。
    if (!源.includes(原句)) {
      console.error("检索坏样本没做成：核心.mjs 里找不到「只认 user/assistant」那一行");
    } else {
      const 坏文件 = path.join(临时根, "核心-坏样本.mjs");
      fs.writeFileSync(坏文件, 源.replace(原句, "      // 坏样本：故意把角色过滤拿掉"), "utf8");
      const 坏的 = await import(pathToFileURL(坏文件).href);
      造数据();
      const 结果 = 坏的.建检索({ 根: 临时根 }).搜对话({ 关键词: "历史检索", 条数: 20 });
      const 搜到工具结果 = 结果.some((条) => 条.角色 === "toolResult" || 条.角色 === "tool");
      if (搜到工具结果) {
        console.error("检索坏样本一按预期被抓住：拿掉角色过滤，工具结果也被搜出来了");
        抓住了几样 += 1;
      } else {
        console.error("检索坏样本一没被抓住：拿掉角色过滤，工具结果还是没被搜出来");
      }
    }

    // 坏样本二：把登记工具那一段（开始…结束）整段删掉，工具列表里就不该再有「搜对话」。
    const 整段 = /    \/\/ 登记工具：开始[^\n]*\n[\s\S]*?\/\/ 登记工具：结束\n/;
    if (!整段.test(入口源)) {
      console.error("检索坏样本没做成：index.js 里找不到「登记工具：开始 … 结束」那一段");
    } else {
      const 坏目录 = path.join(临时根, "坏入口");
      fs.mkdirSync(坏目录, { recursive: true });
      fs.writeFileSync(path.join(坏目录, "核心.mjs"), 源, "utf8");
      fs.writeFileSync(path.join(坏目录, "index.js"), 入口源.replace(整段, ""), "utf8");
      const 坏入口 = await import(pathToFileURL(path.join(坏目录, "index.js")).href);
      const 发动机 = 造假发动机();
      const ctx = 造ctx(发动机);
      process.env.TANSHENG_ROOT = 临时根;
      await 坏入口.setup(ctx);
      if (发动机.工具列表().some((项) => 项.工具名 === "搜对话")) {
        console.error("检索坏样本二没被抓住：把登记那一段删了，「搜对话」还在工具列表里");
      } else {
        console.error("检索坏样本二按预期被抓住：删掉登记那一段，「搜对话」就从工具列表里没了");
        抓住了几样 += 1;
      }
    }

    // 坏样本三：拿掉「只在他本人发话时贴」那一行，醒一醒的消息也会被贴上。
    const 判来源 = `    if (来源 !== "主人发话") return 原文;`;
    if (!源.includes(判来源)) {
      console.error("检索坏样本没做成：核心.mjs 里找不到「只在他本人发话时贴」那一行");
    } else {
      const 坏文件 = path.join(临时根, "核心-坏样本-来源.mjs");
      fs.writeFileSync(坏文件, 源.replace(判来源, "    // 坏样本：故意不管来源"), "utf8");
      const 坏的 = await import(pathToFileURL(坏文件).href);
      写长期记忆();
      const 贴了 = 坏的
        .建检索({ 根: 临时根 })
        .附长期记忆({ 文字: "现在要不要重启一下", 来源: "醒一醒" });
      if (贴了.includes("【可能相关的长期记忆】")) {
        console.error("检索坏样本三按预期被抓住：拿掉来源判断，醒一醒的话也被贴上了长期记忆");
        抓住了几样 += 1;
      } else {
        console.error("检索坏样本三没被抓住：拿掉来源判断，醒一醒还是没被贴");
      }
    }

    // 坏样本四：拿掉「不是章标题就停」那一行，待定区也会被拿去查。
    const 停正文 = `      if (!正文起始.test(修剪)) break;`;
    if (!源.includes(停正文)) {
      console.error("检索坏样本没做成：核心.mjs 里找不到「跳过待定区」那一行");
    } else {
      const 坏文件 = path.join(临时根, "核心-坏样本-待定.mjs");
      fs.writeFileSync(坏文件, 源.replace(停正文, "      // 坏样本：故意不停，待定区也收"), "utf8");
      const 坏的 = await import(pathToFileURL(坏文件).href);
      写长期记忆();
      const 待定 = 坏的.建检索({ 根: 临时根 }).搜长期记忆({ 问句: "重启前要不要问他", 条数: 10, 最多字: 100000 });
      if (待定.some((条) => 条.标题.includes("待定里的一条"))) {
        console.error("检索坏样本四按预期被抓住：拿掉跳过待定区，「待定」里的条目被找出来了");
        抓住了几样 += 1;
      } else {
        console.error("检索坏样本四没被抓住：拿掉跳过待定区，待定里的条目还是没出来");
      }
    }

    // 坏样本五：把「一次对话里所有词都出现过」改回「每条消息各自齐全」，跨消息那条测试就必须红。
    const 判齐全 = `        const 对话齐全 = 词们.every((词) => 见过的词.has(词));`;
    if (!源.includes(判齐全)) {
      console.error("检索坏样本没做成：核心.mjs 里找不到「对话齐全」那一行");
    } else {
      const 坏文件 = path.join(临时根, "核心-坏样本-跨消息.mjs");
      fs.writeFileSync(
        坏文件,
        源.replace(判齐全, "        const 对话齐全 = false; // 坏样本：退回「每条消息各自齐全」"),
        "utf8",
      );
      const 坏的 = await import(pathToFileURL(坏文件).href);
      造数据();
      const 结果 = 坏的.建检索({ 根: 临时根 }).搜对话({ 关键词: "目标 1321 提交", 条数: 20 });
      if (结果.length === 0) {
        console.error("检索坏样本五按预期被抓住：匹配单位改回单条消息，跨消息那句就搜不到了");
        抓住了几样 += 1;
      } else {
        console.error("检索坏样本五没被抓住：匹配单位改回单条消息，跨消息还是搜得到");
      }
    }

    // 坏样本六：把「优先用行内 timestamp」改回「文件名优先」，第 13 条时间测试就必须红。
    const 优先行内 = `        const 排序时间 = 有效行内时间 ?? 文件时间;`;
    if (!源.includes(优先行内)) {
      console.error("检索坏样本没做成：核心.mjs 里找不到「优先用行内 timestamp」那一行");
    } else {
      const 坏文件 = path.join(临时根, "核心-坏样本-时间.mjs");
      fs.writeFileSync(
        坏文件,
        源.replace(优先行内, "        const 排序时间 = 文件时间 ?? 有效行内时间; // 坏样本：退回文件名优先"),
        "utf8",
      );
      const 坏的 = await import(pathToFileURL(坏文件).href);
      造数据();
      const 结果 = 坏的.建检索({ 根: 临时根 }).搜对话({ 关键词: "斜杠时间" });
      if (结果.length > 0 && 结果[0].时间 !== "2026-11-09 21:45:00") {
        console.error(`检索坏样本六按预期被抓住：退回文件名优先，时间就成了 ${结果[0].时间}，不是 21:45:00`);
        抓住了几样 += 1;
      } else {
        console.error("检索坏样本六没被抓住：退回文件名优先，时间还是行内那条");
      }
    }

    退出码 = 抓住了几样 === 6 ? 1 : 0;
  } else {
    造数据();
    const 快照 = fs.readdirSync(对话目录).sort().map((名) => {
      const 内容 = fs.readFileSync(path.join(对话目录, 名), "utf8");
      return `${名}:${内容}`;
    });

    test("1. 中文两字「研究」能查到，且只认 user/assistant 的 text 块", () => {
      const 结果 = 检索.搜对话({ 关键词: "研究", 条数: 20 });
      assert.equal(结果.length, 1, `只该有一条命中，实际：${JSON.stringify(结果, null, 2)}`);
      assert.equal(结果[0].角色, "user");
      assert.equal(结果[0].对话编号, "2026-11-09T06-00-00-341Z_aaaa");
      assert.match(结果[0].原句, /研究一下历史检索/);
      assert.ok(!结果.some((条) => 条.角色 !== "user" && 条.角色 !== "assistant"));
    });

    test("2. 工具结果、role=tool、thinking 里的同一句话都不算命中", () => {
      const 结果 = 检索.搜对话({ 关键词: "历史检索", 条数: 20 });
      assert.equal(结果.length, 1, `工具结果和 thinking 不该算，实际 ${结果.length} 条`);
      assert.equal(结果[0].角色, "user");
      assert.equal(结果[0].原句, "我们今天研究一下历史检索怎么查");
    });

    test("3. 时间报这一行自己的时间，UTC 换成北京时间", () => {
      const 结果 = 检索.搜对话({ 关键词: "研究" });
      assert.equal(
        结果[0].时间,
        "2026-11-09 14:00:01",
        `行里 timestamp 2026-11-09T06:00:01Z 应换成 14:00:01，实际 ${结果[0].时间}`,
      );
      const 乙 = 检索.搜对话({ 关键词: "十条" });
      assert.equal(乙[0].时间, "2026-11-08 10:00:09", `最新那条 02:00:09Z 应换成 10:00:09，实际 ${乙[0].时间}`);
      assert.equal(北京时间(new Date("2026-11-09T18:30:00.000Z")), "2026-11-10 02:30:00", "跨过午夜也得对");
    });

    test("4. 条数：默认 5、传 3 只回 3、上限 20", () => {
      assert.equal(检索.搜对话({ 关键词: "十条" }).length, 5, "不传条数该回 5 条");
      assert.equal(检索.搜对话({ 关键词: "十条", 条数: 3 }).length, 3, "传条数=3 应只回 3 条");
      const 上限 = 检索.搜对话({ 关键词: "上限", 条数: 99 });
      assert.equal(上限.length, 20, `条数上限该是 20，实际 ${上限.length}`);
      const 时间们 = 上限.map((条) => 条.时间);
      assert.deepEqual([...时间们].sort().reverse(), 时间们, "结果该按时间新的在前");
    });

    test("5. 目录不存在或没有文件时返回空数组、不抛错", () => {
       const 空 = path.join(临时根, "根本没有", "对话");
      assert.deepEqual(建检索({ 根: 临时根, 配置: { 检索: { 对话目录: 空 } } }).搜对话({ 关键词: "研究" }), []);
      const 空目录 = path.join(临时根, "空的对话");
      fs.mkdirSync(空目录, { recursive: true });
      assert.deepEqual(建检索({ 根: 临时根, 配置: { 检索: { 对话目录: 空目录 } } }).搜对话({ 关键词: "研究" }), []);
      assert.deepEqual(检索.搜对话({ 关键词: "一个根本没人说过的词" }), []);
    });

    test("6. 多词要全部命中才算，起止能筛", () => {
      const 结果 = 检索.搜对话({ 关键词: "北京 上海" });
      assert.equal(结果.length, 1, `两个词都在同一句才算，实际 ${结果.length} 条`);
      assert.match(结果[0].原句, /北京和上海都提到了/);
      assert.deepEqual(检索.搜对话({ 关键词: "北京 广州" }), []);

      const 区间 = 检索.搜对话({ 关键词: "条", 条数: 20, 起止: { 起: "2026-11-08 00:00:00" } });
      assert.equal(区间.length, 10, `起止先把 11-07 那个文件筛掉，实际 ${区间.length} 条`);
      assert.ok(区间.every((条) => 条.时间.startsWith("2026-11-08")));
      const 只剩七号 = 检索.搜对话({ 关键词: "条", 条数: 20, 起止: { 止: "2026-11-08 00:00:00" } });
      assert.equal(只剩七号.length, 20, ` 止筛掉 11-08 之后只该剩 11-07 那批（上限 20），实际 ${只剩七号.length} 条`);
    });

    test("7. 只读：搜完目录里的文件一个字节都没变", () => {
      const 之后 = fs.readdirSync(对话目录).sort().map((名) => {
        const 内容 = fs.readFileSync(path.join(对话目录, 名), "utf8");
        return `${名}:${内容}`;
      });
      assert.deepEqual(之后, 快照);
    });

    test("8. 该报的错要报", () => {
      assert.throws(() => 检索.搜对话({}), /关键词/);
      assert.throws(() => 检索.搜对话({ 关键词: "   " }), /关键词/);
      assert.throws(() => 检索.搜对话({ 关键词: "研究", 条数: 0 }), /正整数/);
    });

    test("9. 装上插件后，发动机的「搜对话」工具在工具列表里（专属、来源 检索）", async () => {
      process.env.TANSHENG_ROOT = 临时根;
      const { setup } = await import("./index.js");
      const 发动机 = 造假发动机();
      const ctx = 造ctx(发动机);
      await setup(ctx);

      const 工具 = 发动机.工具列表().find((项) => 项.工具名 === "搜对话");
      assert.ok(工具, `工具列表里该有「搜对话」，实际：${JSON.stringify(发动机.工具列表())}`);
      assert.equal(工具.类型, "专属");
      assert.equal(工具.来源插件, "检索");

      // 工具走的是同一条能力：查得到；查不到给空数组、不抛错（加工具不该把这行为弄坏）。
      const 搜 = ctx.能力们.get("检索.搜对话");
      assert.ok(搜, "应该注册了能力 检索.搜对话");
      assert.equal(搜({ 关键词: "研究" }).length, 1, "工具那条路上中文两字也得查得到");
      assert.deepEqual(搜({ 关键词: "谁也没说过的词" }), [], "查不到要给空数组，不抛错");
      assert.deepEqual(
        建检索({ 根: 临时根, 配置: { 检索: { 对话目录: path.join(临时根, "没有这个目录") } } }).搜对话({ 关键词: "研究" }),
        [],
        "目录不存在也要给空数组，不抛错",
      );
    });

    test("10. 跨消息 AND：同一次对话里词分散在几条消息里也算命中，原句取命中最多的那条", () => {
      const 结果 = 检索.搜对话({ 关键词: "目标 1321 提交", 条数: 20 });
      assert.equal(结果.length, 1, `这一次对话只该回一条（命中最多的那条），实际：${JSON.stringify(结果, null, 2)}`);
      assert.equal(结果[0].对话编号, "2026-11-05T02-00-00-000Z_eeee");
      assert.equal(结果[0].原句, "目标 1321 是怎么定下来的", "该取命中最多的那条（目标 + 1321）");
    });

    test("11. 反例：词落在另一个 jsonl 里不算同一次对话（不跨文件拼）", () => {
      const 结果 = 检索.搜对话({ 关键词: "目标 1321 提交", 条数: 20 });
      assert.ok(
        !结果.some((条) => 条.对话编号.includes("ffff")),
        `己只有「目标」和「1321」，「提交」在别的文件里，不该命中：${JSON.stringify(结果, null, 2)}`,
      );
      // 单独拿「目标 1321」查，己自己两个词齐，就该命中——说明不命中的原因是缺词，不是它压根搜不到。
      const 自己 = 检索.搜对话({ 关键词: "目标 1321", 条数: 20 });
      assert.ok(
        自己.some((条) => 条.对话编号.includes("ffff")),
        `己自己两个词都在，该命中：${JSON.stringify(自己, null, 2)}`,
      );
    });

    test("12. 开关 跨消息算命中 关掉，退回「每个词都得在同一条消息里」", () => {
      const 旧口径 = 建检索({ 根: 临时根, 配置: { 检索: { 跨消息算命中: false } } });
      assert.deepEqual(旧口径.搜对话({ 关键词: "目标 1321 提交", 条数: 20 }), [], "关掉之后跨消息不该命中");
      assert.equal(旧口径.搜对话({ 关键词: "目标 1321", 条数: 20 }).length, 1, "同一条消息里齐的照样命中");
    });

    test("13. 时间报消息自己说话的时间，不是对话文件开始的时间", () => {
      // 庚：文件名 06:00:00Z（北京 14:00），行里 timestamp 13:45:00Z（北京 21:45）。
      const 结果 = 检索.搜对话({ 关键词: "斜杠时间" });
      assert.equal(结果.length, 1, `该命中一条，实际 ${结果.length} 条`);
      assert.equal(
        结果[0].时间,
        "2026-11-09 21:45:00",
        `该报行里那个时间（13:45Z → 21:45），不是文件名（06:00Z → 14:00），实际 ${结果[0].时间}`,
      );
    });

    test("14. 行里没有 timestamp 时退回文件名时间", () => {
      const 结果 = 检索.搜对话({ 关键词: "无时标" });
      assert.equal(结果.length, 1, `该命中一条，实际 ${结果.length} 条`);
      assert.equal(结果[0].时间, "2026-11-09 14:00:00", `没有行内时间就退回文件名 06:00Z → 14:00，实际 ${结果[0].时间}`);
    });

    console.log(
      "检索自检通过：中文两字、只认 user/assistant 的 text 块、时间报行内 timestamp（没才退回文件名）、条数默认与上限、多词、跨消息 AND、只读",
    );
  }
} catch (错误) {
  console.error(`检索自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
}

function 清临时目录() {
  try {
    fs.rmSync(临时根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

test.after(清临时目录);

if (是坏样本) {
  清临时目录();
  process.exit(退出码);
}
