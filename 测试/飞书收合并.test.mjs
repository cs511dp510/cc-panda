// 飞书收消息合并：同一会话连着来的几条先攒一小会儿，到点合成一批再往下送（回一次、问脑壳一次）。
// 三条闸：延迟毫秒（默认 800）、最多条数（6）、总字数（2000），全在 默认设置.json，本机配置能覆盖。
// 全程假 SDK + 假能力 + 假定时器，不连真飞书、不联网、不碰真脑壳。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { 建飞书收, 读默认设置 } from "../插件/飞书收/核心.mjs";

const 插件目录 = fileURLToPath(new URL("../插件/飞书收", import.meta.url));
const 基础设置 = 读默认设置(插件目录);

/** 假 SDK：只记 reply / reaction，不联网。 */
function 造假SDK() {
  const 记录 = { 回复们: [], 加的表情们: [], 删的表情们: [] };
  class Client {
    constructor() {
      this.im = {
        v1: {
          message: {
            reply: async (参数) => {
              记录.回复们.push(参数);
              return { code: 0, data: { message_id: "om_回了" } };
            },
            reaction: {
              create: async (参数) => {
                记录.加的表情们.push(参数);
                return { code: 0, data: { reaction_id: `ri_${记录.加的表情们.length}` } };
              },
              delete: async (参数) => {
                记录.删的表情们.push(参数);
                return { code: 0 };
              },
            },
          },
        },
      };
    }
  }
  class WSClient {
    constructor(参数) {
      this.参数 = 参数;
    }
    start() {}
    close() {}
  }
  class EventDispatcher {
    register(表) {
      this.表 = 表;
      return this;
    }
  }
  return { SDK: { Client, WSClient, EventDispatcher, LoggerLevel: { info: 2 } }, 记录 };
}

/** 假能力：记下 发动机.发一句话 的文字（接脑壳那条路用），也够收消息时用。 */
function 造假能力() {
  const 调用 = [];
  let 轮次 = 0;
  const 能力 = {
    "板块.找": async () => ({ 名字: "脑壳", 文件夹: "脑壳" }),
    "板块.开场提示词": async () => "你是脑壳。",
    "发动机.工具列表": async () => [],
    "发动机.开对话": async (参数) => ({ 对话编号: 参数.对话编号, 记录文件: null }),
    "发动机.发一句话": async (参数) => {
      调用.push({ 名: "发动机.发一句话", 参数 });
      轮次 += 1;
      return { 已收下: true, 轮次, 消息来源: 参数.来源 };
    },
    "发消息.发": async (参数) => {
      调用.push({ 名: "发消息.发", 参数 });
      return { 结果: "已进待发" };
    },
  };
  const 取能力 = async (名) => {
    if (!能力[名]) throw new Error(`假能力里没有：${名}`);
    return (参数) => 能力[名](参数);
  };
  const 订阅 = () => () => {};
  return { 取能力, 订阅, 调用, 问脑壳们: () => 调用.filter((项) => 项.名 === "发动机.发一句话") };
}

/** 假定时器：不自己跑，测试手动「跑(毫秒)」触发到点的那些。 */
function 造假定时器() {
  const 表 = [];
  return {
    表,
    定时器: (函数, 毫秒) => {
      const 句柄 = { 函数, 毫秒, 已清: false };
      表.push(句柄);
      return 句柄;
    },
    清定时器: (句柄) => {
      if (句柄) 句柄.已清 = true;
    },
    跑(毫秒) {
      const 到点 = 表.filter((句柄) => !句柄.已清 && 句柄.毫秒 <= 毫秒);
      for (const 句柄 of 到点) {
        表.splice(表.indexOf(句柄), 1);
        句柄.函数();
      }
    },
  };
}

function 新根() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收合并-"));
}

function 写密钥(根) {
  const 文件 = path.join(根, "data/插件/发消息/飞书密钥.json");
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, JSON.stringify({ app_id: "cli_假的", app_secret: "假secret-123456" }), "utf8");
}

function 文本消息(编号, 文字, chat_id = "oc_self_私聊") {
  return {
    message: {
      chat_id,
      message_id: 编号,
      message_type: "text",
      content: JSON.stringify({ text: 文字 }),
    },
  };
}

/** 让在途的 async（入队接脑壳 → 发一句话）跑完，再断言。 */
async function 等一等() {
  for (let 次 = 0; 次 < 6; 次 += 1) await new Promise((回) => setImmediate(回));
}

function 读jsonl(根, 相对) {
  const 文件 = path.join(根, 相对);
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean)
    .map((行) => JSON.parse(行));
}

const 读台账 = (根) => 读jsonl(根, "data/插件/飞书收/收到.jsonl");

/**
 * 造一个飞书收：
 * - 接脑壳开：看 发动机.发一句话 的调用（同一时间只有一条在途，只适合一批一次的场景）。
 * - 接脑壳关 + 连上：看 reply 次数（每条消息本该回一次，合并后一整批只回一次）。
 * 时钟每条往前走一秒，用来断言「按顺序、各带各的时间」。
 */
async function 造好({ 合并 = {}, 接脑壳开 = false, 连上 = false } = {}) {
  const 根 = 新根();
  const { SDK, 记录 } = 造假SDK();
  const 能力 = 造假能力();
  const 定时 = 造假定时器();
  let 秒 = 0;
  const 收 = 建飞书收({
    根,
    基础设置: {
      ...基础设置,
      开: 连上,
      收到就回: "收到，我在。",
      合并: { ...基础设置.合并, ...合并 },
      接脑壳: { ...基础设置.接脑壳, 开: 接脑壳开 },
    },
    SDK,
    取能力: 能力.取能力,
    订阅: 能力.订阅,
    定时器: 定时.定时器,
    清定时器: 定时.清定时器,
    时钟: () => new Date(2026, 10, 10, 3, 0, 秒++),
  });
  if (连上) {
    写密钥(根);
    const 起 = await 收.起();
    assert.equal(起.连上了, true, "假密钥也该连上");
  }
  return { 收, 根, 记录, 能力, 定时, 回复数: () => 记录.回复们.length };
}

test("默认值：合并开着，延迟 800ms，最多 6 条，总字数 2000", async () => {
  const { 收 } = await 造好();
  assert.deepEqual(收.设置().合并, { 开: true, 延迟毫秒: 800, 最多条数: 6, 总字数: 2000 });
});

test("本机配置能覆盖合并阈值", () => {
  const 收 = 建飞书收({
    根: 新根(),
    基础设置,
    配置: { 飞书收: { 合并: { 开: true, 延迟毫秒: 0, 最多条数: 2, 总字数: 300 } } },
  });
  assert.deepEqual(收.设置().合并, { 开: true, 延迟毫秒: 0, 最多条数: 2, 总字数: 300 });
});

test("连发三条 → 只送一次，内容齐全、按顺序、各带各的时间", async () => {
  const { 收, 根, 定时, 能力 } = await 造好({ 接脑壳开: true });
  const 三 = [
    收.收消息(文本消息("om_合1", "第一句")),
    收.收消息(文本消息("om_合2", "第二句")),
    收.收消息(文本消息("om_合3", "第三句")),
  ];

  // 还在攒着：一条都没送出去，台账也还没写。
  assert.equal(能力.问脑壳们().length, 0, "延迟没到不该往下送");
  assert.equal(读台账(根).length, 0, "没到点不该写台账");
  assert.deepEqual(收.合并.状态(), { oc_self_私聊: { 条数: 3, 字数: 9 } });

  定时.跑(800);
  await Promise.all(三);
  await 等一等();

  const 问们 = 能力.问脑壳们();
  assert.equal(问们.length, 1, "三条应该只送一次");
  const 文字 = 问们[0].参数.文字;
  const 位置 = ["第一句", "第二句", "第三句"].map((句) => 文字.indexOf(句));
  assert.ok(位置.every((位) => 位 >= 0), `三条内容都得在：${文字}`);
  assert.ok(位置[0] < 位置[1] && 位置[1] < 位置[2], `顺序不能乱：${文字}`);
  assert.equal(文字, "[03:00:00] 第一句\n[03:00:01] 第二句\n[03:00:02] 第三句", "每条前面带自己的时间");

  // 台账：三条各一行，时间各是各的。
  const 台账 = 读台账(根);
  assert.equal(台账.length, 3, "台账还是每条一行");
  assert.deepEqual(
    台账.map((行) => 行.message_id),
    ["om_合1", "om_合2", "om_合3"],
    "台账顺序按收到的来",
  );
  assert.equal(new Set(台账.map((行) => 行.时间)).size, 3, "每条台账留自己的时间");
  assert.ok(
    台账.every((行) => 行.合并条数 === 3),
    "同一批的三行都标着合并条数 3",
  );
});

test("超过条数上限 → 切成两批", async () => {
  const { 收, 根, 定时, 回复数 } = await 造好({ 合并: { 最多条数: 2 }, 连上: true });
  const 甲 = 收.收消息(文本消息("om_切1", "一"));
  const 乙 = 收.收消息(文本消息("om_切2", "二"));
  await Promise.all([甲, 乙]);
  assert.equal(回复数(), 1, "满 2 条就该立刻切出去，只回一次");
  assert.equal(读台账(根).length, 2, "第一批两条都记了台账");

  const 丙 = 收.收消息(文本消息("om_切3", "三"));
  assert.equal(回复数(), 1, "第三条起新批，先攒着");
  assert.equal(读台账(根).length, 2, "第二条批还没到点，台账不增");

  定时.跑(800);
  await 丙;
  assert.equal(回复数(), 2, "切成两批，各回一次");
  const 台账 = 读台账(根);
  assert.equal(台账.length, 3, "三条各一行台账");
  assert.deepEqual(
    台账.map((行) => 行.合并条数),
    [2, 2, 1],
    "前两条一批、第三条自己一批",
  );
  // 两批各回在自己最后一条上。
  assert.deepEqual(读jsonl(根, "data/插件/飞书收/收到.jsonl").map((行) => 行.message_id), ["om_切1", "om_切2", "om_切3"]);
});

test("超过总字数 → 先冲旧的，这条起新批", async () => {
  const { 收, 根, 定时, 回复数 } = await 造好({ 合并: { 总字数: 6 }, 连上: true });
  const 甲 = 收.收消息(文本消息("om_字1", "1234"));
  const 乙 = 收.收消息(文本消息("om_字2", "5678")); // 4 + 4 > 6 → 旧批先冲
  await 甲;
  assert.equal(回复数(), 1, "装不下就先冲旧的");
  assert.equal(读台账(根).length, 1, "第一批只有第一条");

  定时.跑(800);
  await 乙;
  assert.equal(回复数(), 2, "第二条起新批，到点再送");
  const 台账 = 读台账(根);
  assert.deepEqual(
    台账.map((行) => [行.message_id, 行.合并条数]),
    [
      ["om_字1", 1],
      ["om_字2", 1],
    ],
    "两条各成一批",
  );
});

test("延迟改 0 → 恢复逐条处理", async () => {
  const { 收, 根, 定时, 回复数 } = await 造好({ 合并: { 延迟毫秒: 0 }, 连上: true });
  await 收.收消息(文本消息("om_逐1", "一"));
  await 收.收消息(文本消息("om_逐2", "二"));
  await 收.收消息(文本消息("om_逐3", "三"));
  assert.equal(回复数(), 3, "延迟 0 应该一条一条回");
  assert.equal(读台账(根).length, 3, "台账三条");
  assert.ok(
    读台账(根).every((行) => 行.合并条数 === undefined),
    "逐条处理的不该带合并条数",
  );
  assert.equal(定时.表.filter((句柄) => 句柄.毫秒 === 0).length, 0, "延迟 0 不该排定时器");
  assert.deepEqual(收.合并.状态(), {}, "逐条时合并器里不该攒东西");
});

test("不同会话各攒各的，不乱合", async () => {
  const { 收, 定时, 回复数 } = await 造好({ 连上: true });
  const 甲 = 收.收消息(文本消息("om_会1", "甲会话", "oc_self_甲"));
  const 乙 = 收.收消息(文本消息("om_会2", "乙会话", "oc_self_乙"));
  assert.equal(Object.keys(收.合并.状态()).length, 2, "两个会话两个批");
  定时.跑(800);
  await Promise.all([甲, 乙]);
  assert.equal(回复数(), 2, "两个会话各回一次");
});

test("合并关掉 → 逐条处理", async () => {
  const { 收, 回复数 } = await 造好({ 合并: { 开: false }, 连上: true });
  await 收.收消息(文本消息("om_不并1", "一"));
  await 收.收消息(文本消息("om_不并2", "二"));
  assert.equal(回复数(), 2, "开关关着就一条一条来");
});

test("停插件时把攒着的冲出去，不丢消息", async () => {
  const { 收, 根, 回复数 } = await 造好({ 连上: true });
  const 丙 = 收.收消息(文本消息("om_停1", "还没到点"));
  收.停();
  await 丙;
  assert.equal(回复数(), 1, "停之前攒着的也要送出去");
  assert.equal(读台账(根).length, 1, "台账也得落下来");
});

test("合并批去重：同一条 message_id 重复投递只算一次", async () => {
  const { 收, 根, 定时, 回复数 } = await 造好({ 连上: true });
  const 甲 = 收.收消息(文本消息("om_重1", "重复的"));
  const 乙 = 收.收消息(文本消息("om_重1", "重复的"));
  定时.跑(800);
  await Promise.all([甲, 乙]);
  assert.equal(回复数(), 1, "整批只回一次");
  assert.equal(读台账(根).length, 1, "重的那条不该进台账");
});
