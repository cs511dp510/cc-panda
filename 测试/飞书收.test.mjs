// 飞书收：开关关着不建连接；打开才建；收到假 im.message.receive_v1 记台账并回一次；
// 假凭证连不上时不崩、记错、返回说清；停时断开。
// 全程假 SDK + 临时根，不连真飞书、不联网。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { 建飞书收, 读默认设置 } from "../插件/飞书收/核心.mjs";

const 插件目录 = fileURLToPath(new URL("../插件/飞书收", import.meta.url));

/** 假 SDK：记下建/关连接次数和回复调用，绝不联网。 */
function 造假SDK({ 建连接就抛 = false, 回复失败 = false } = {}) {
  const 记录 = { 建连接次数: 0, 关闭次数: 0, 回复们: [], 连接们: [] };
  class Client {
    constructor(配置) {
      this.配置 = 配置;
      this.im = {
        v1: {
          message: {
            reply: async (参数) => {
              if (回复失败) throw new Error("假回复失败");
              记录.回复们.push(参数);
              return { data: { message_id: "om_回了" } };
            },
          },
        },
      };
    }
  }
  class WSClient {
    constructor(参数) {
      记录.建连接次数 += 1;
      if (建连接就抛) throw new Error("假凭证连不上");
      this.参数 = 参数;
      记录.连接们.push(this);
    }
    start() {
      this.已启动 = true;
      // 真实 SDK 连上后回调 onReady；假 SDK 启动即算就绪。
      this.参数?.onReady?.();
    }
    close() {
      记录.关闭次数 += 1;
    }
  }
  class EventDispatcher {
    register(表) {
      this.表 = 表;
      return this;
    }
  }
  return { SDK: { Client, WSClient, EventDispatcher, LoggerLevel: { info: 2 } }, 记录 };
}

function 新根() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收测试-"));
}

function 写密钥(根, 内容) {
  const 文件 = path.join(根, "data/插件/发消息/飞书密钥.json");
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, JSON.stringify(内容), "utf8");
}

function 读台账(根) {
  return 读jsonl(根, "data/插件/飞书收/收到.jsonl");
}

function 读连接日志(根) {
  return 读jsonl(根, "data/插件/飞书收/日志.jsonl");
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

const 基础设置 = 读默认设置(插件目录);

test("开关关着时不建连接，也不许有任何 连上", async () => {
  const 根 = 新根();
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: false }, SDK });
  const 结果 = await 收.起();
  assert.equal(结果.连上了, false);
  assert.match(结果.原因, /开关关着/);
  assert.equal(记录.建连接次数, 0, "不该建 WSClient");
  assert.equal(读连接日志(根).filter((行) => 行.事件 === "连上").length, 0, "开 false 不许有 连上");
  assert.equal(读连接日志(根).length, 0, "开 false 不许有任何连接日志");
});

test("开 true 且连上：日志里必须有带时间戳的 连上", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "s" });
  const { SDK } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();
  const 连上 = 读连接日志(根).filter((行) => 行.事件 === "连上");
  assert.equal(连上.length, 1, "必须有且仅有一行 连上");
  assert.ok(连上[0].时间, "连上 必须带时间戳");
});

test("开关打开 + 有密钥才建连接，停时断开", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "secret" });
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  const 结果 = await 收.起();
  assert.equal(结果.连上了, true);
  assert.equal(记录.建连接次数, 1);
  收.停();
  assert.equal(记录.关闭次数, 1, "停时应关一次连接");
  assert.equal(收.状态().连着, false);
});

test("收到假 im.message.receive_v1：台账多一行，reply 调用一次", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "secret" });
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 收到就回: "收到，我在。" },
    SDK,
  });
  await 收.起();

  await 收.处理消息({
    message: {
      chat_id: "oc_x",
      message_id: "om_1",
      message_type: "text",
      content: JSON.stringify({ text: "在吗" }),
    },
  });

  const 台账 = 读台账(根);
  assert.equal(台账.length, 1);
  assert.equal(台账[0].chat_id, "oc_x");
  assert.equal(台账[0].message_id, "om_1");
  assert.equal(台账[0].文字摘要, "在吗");
  assert.ok(台账[0].时间);

  assert.equal(记录.回复们.length, 1, "reply 应调用一次");
  assert.equal(JSON.parse(记录.回复们[0].data.content).text, "收到，我在。");
  assert.equal(记录.回复们[0].data.msg_type, "text");
  assert.equal(记录.回复们[0].path.message_id, "om_1");
});

test("收到就回为空时只记台账、不回复", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "secret" });
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 收到就回: "" },
    SDK,
  });
  await 收.起();
  await 收.处理消息({
    message: { chat_id: "oc_x", message_id: "om_2", message_type: "text", content: '{"text":"hi"}' },
  });
  assert.equal(读台账(根).length, 1);
  assert.equal(记录.回复们.length, 0, "收到就回为空不该回复");
});

test("回复失败只记日志，不崩，台账照记", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "secret" });
  const { SDK } = 造假SDK({ 回复失败: true });
  const 日志们 = [];
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true },
    SDK,
    日志: (级别, 消息) => 日志们.push({ 级别, 消息 }),
  });
  await 收.起();
  await 收.处理消息({
    message: { chat_id: "oc_x", message_id: "om_3", message_type: "text", content: '{"text":"hi"}' },
  });
  assert.equal(读台账(根).length, 1, "台账照记");
  assert.ok(日志们.some((条) => 条.级别 === "错误" && /回复失败/.test(条.消息)));
});

test("假凭证连不上：不崩、记错、返回说清", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "secret" });
  const { SDK } = 造假SDK({ 建连接就抛: true });
  const 日志们 = [];
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true },
    SDK,
    日志: (级别, 消息) => 日志们.push({ 级别, 消息 }),
  });
  const 结果 = await 收.起();
  assert.equal(结果.连上了, false);
  assert.match(结果.原因, /启动失败/);
  assert.ok(日志们.some((条) => 条.级别 === "错误"));
  assert.equal(收.状态().连着, false);
});

test("密钥缺失时不开连接", async () => {
  const 根 = 新根(); // 不写密钥文件
  const { SDK, 记录 } = 造假SDK();
  const 日志们 = [];
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true },
    SDK,
    日志: (级别, 消息) => 日志们.push({ 级别, 消息 }),
  });
  const 结果 = await 收.起();
  assert.equal(结果.连上了, false);
  assert.match(结果.原因, /密钥/);
  assert.equal(记录.建连接次数, 0);
  assert.ok(日志们.some((条) => 条.级别 === "错误"));
});

test("连接日志记连上/断了/重连，密钥不进日志", async () => {
  const 根 = 新根();
  const 假secret = "secret-绝不进日志-987654";
  写密钥(根, { app_id: "cli_真", app_secret: 假secret });
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();

  const 连上 = 读连接日志(根);
  assert.equal(连上.length, 1);
  assert.equal(连上[0].事件, "连上");
  assert.ok(连上[0].时间);

  const ws = 记录.连接们[0];
  ws.参数.onReconnecting();
  ws.参数.onReconnected();
  ws.参数.onError(new Error(`认证失败 secret=${假secret}`));

  const 日志 = 读连接日志(根);
  const 断了 = 日志.filter((行) => 行.事件 === "断了");
  const 重连 = 日志.filter((行) => 行.事件 === "重连");
  assert.ok(断了.length >= 1, "应有断了");
  assert.ok(断了[0].时间 && 断了[0].原因, "断了要有时间+原因");
  assert.equal(重连.length, 1);
  assert.equal(重连[0].第几次, 1, "重连记第几次");

  const 全文 = fs.readFileSync(path.join(根, "data/插件/飞书收/日志.jsonl"), "utf8");
  assert.ok(!全文.includes(假secret), "日志里不许出现密钥原文");
});

test("配置项名：config/本机.json 的 飞书收.开 / 飞书收.收到就回 能覆盖默认", async () => {
  const 根 = 新根();
  写密钥(根, { app_id: "cli_真", app_secret: "s" });
  const { SDK } = 造假SDK();
  // 模拟 config/本机.json 的 飞书收 节点
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: false, 收到就回: "默认话" },
    配置: { 飞书收: { 开: true, 收到就回: "覆盖后的话" } },
    SDK,
  });
  assert.equal(收.设置().开, true, "飞书收.开 应覆盖默认 false");
  assert.equal(收.设置().收到就回, "覆盖后的话", "飞书收.收到就回 应覆盖默认");
  assert.equal(收.设置().连接日志, "data/插件/飞书收/日志.jsonl");
});
