// 飞书收接脑壳：本人私聊 → 专用对话（默认 飞书-脑壳）→ 订阅 对话.说完了 →
// 只有「对话编号 + 来源: 飞书 + 轮次」都对得上才把回答发回飞书。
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

/**
 * 假能力：记下每次调用。
 * - 发动机.开对话 回一个编号（默认把要的编号原样还回来），记录文件写成假的。
 * - 发动机.发一句话 回一个自增的轮次（模拟发动机给每条消息排队号）。
 */
function 造假能力({ 发一句话就抛 = false, 工具列表 = null } = {}) {
  const 调用 = [];
  const 订阅们 = [];
  let 轮次 = 0;
  const 能力 = {
    "板块.找": async (参数) => {
      调用.push({ 名: "板块.找", 参数 });
      return { 名字: "脑壳", 文件夹: "脑壳", 对话编号: "不该用的常驻对话" };
    },
    "板块.开场提示词": async (参数) => {
      调用.push({ 名: "板块.开场提示词", 参数 });
      return "你是脑壳。";
    },
    "发动机.工具列表": async () => {
      调用.push({ 名: "发动机.工具列表" });
      return 工具列表 ?? [];
    },
    "发动机.开对话": async (参数) => {
      调用.push({ 名: "发动机.开对话", 参数 });
      return {
        对话编号: 参数.对话编号,
        记录文件: `data/插件/飞书收/专用对话-${参数.对话编号}.jsonl`,
      };
    },
    "发动机.发一句话": async (参数) => {
      调用.push({ 名: "发动机.发一句话", 参数 });
      if (发一句话就抛) throw new Error("假发一句话失败");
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
  const 订阅 = (名, 处理函数) => {
    订阅们.push({ 名, 处理函数 });
    return () => {
      const 位置 = 订阅们.findIndex((项) => 项.处理函数 === 处理函数);
      if (位置 >= 0) 订阅们.splice(位置, 1);
    };
  };
  return { 取能力, 订阅, 调用, 订阅们 };
}

/** 假定时器：不自己跑，测试手动触发。 */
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
  };
}

function 新根() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收接脑壳-"));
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

function 文本消息(message_id, 文字 = "你叫什么", chat_id = "oc_self本人") {
  return {
    message: {
      chat_id,
      message_id,
      message_type: "text",
      content: JSON.stringify({ text: 文字 }),
    },
  };
}

function 写密钥(根) {
  const 文件 = path.join(根, "data/插件/发消息/飞书密钥.json");
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, JSON.stringify({ app_id: "cli_真", app_secret: "s" }), "utf8");
}

function 造收({
  根,
  开 = true,
  连接开 = false,
  SDK = 造假SDK().SDK,
  能力 = 造假能力(),
  定时 = 造假定时器(),
  日志 = () => {},
  额外设置 = {},
  配置 = {},
} = {}) {
  const 收 = 建飞书收({
    根,
    基础设置: {
      ...基础设置,
      开: 连接开,
      ...额外设置,
      接脑壳: { ...基础设置.接脑壳, 开, ...(额外设置.接脑壳 ?? {}) },
    },
    配置,
    SDK,
    日志,
    取能力: 能力.取能力,
    订阅: 能力.订阅,
    定时器: 定时.定时器,
    清定时器: 定时.清定时器,
    时钟: () => new Date("2026-11-10T00:00:00.000Z"),
  });
  return { 收, 能力, 定时 };
}

/** 让发问那条 async 链跑完。 */
async function 等一轮() {
  for (let 次 = 0; 次 < 6; 次 += 1) await new Promise((东西) => setImmediate(东西));
}

test("第一条私聊：开专用对话（编号从设置来、默认名 飞书-脑壳），消息带「来源: 飞书」", async () => {
  const 根 = 新根();
  const { 收, 能力 } = 造收({ 根 });

  const 结果 = await 收.处理消息(文本消息("om_问1", "你叫什么"));
  assert.equal(结果.接脑壳, true, "该走接脑壳分支");
  await 等一轮();

  const 开 = 能力.调用.find((条) => 条.名 === "发动机.开对话");
  assert.ok(开, "必须先开专用对话");
  assert.equal(开.参数.对话编号, "飞书-脑壳", "编号默认 飞书-脑壳，不是板块常驻对话");
  assert.equal(开.参数.名字, "飞书-脑壳");
  assert.equal(开.参数.开场提示词, "你是脑壳。", "开场提示词照对方板块现取");
  assert.ok(开.参数.工具.includes("read"), "基础工具要装上");
  assert.equal(开.参数.每轮重读能力, "板块.开场提示词", "每轮重读板块开场，身份不陈旧");
  assert.deepEqual(开.参数.每轮重读参数, { 名字: "脑壳" });

  const 发问 = 能力.调用.find((条) => 条.名 === "发动机.发一句话");
  assert.ok(发问, "必须调 发动机.发一句话");
  assert.equal(发问.参数.对话编号, "飞书-脑壳");
  assert.equal(发问.参数.来源, "飞书", "这条消息自带来源：飞书");
  assert.equal(发问.参数.文字, "你叫什么");
  assert.ok(能力.订阅们.some((项) => 项.名 === "对话.说完了"), "必须订阅 对话.说完了");
  assert.equal(能力.调用.filter((条) => 条.名 === "发消息.发").length, 0, "还没回答，不该发回");

  // 专用对话的编号和记录文件要存下来，重启接着聊。
  const 存档 = JSON.parse(fs.readFileSync(path.join(根, "data/插件/飞书收/专用对话.json"), "utf8"));
  assert.equal(存档.对话编号, "飞书-脑壳");
  assert.ok(存档.记录文件, "记录文件要存，下次接着用");
});

test("专用对话编号能在 config/本机.json 里改，不写死", async () => {
  const 根 = 新根();
  const { 收, 能力 } = 造收({ 根, 配置: { 飞书收: { 对话编号: "飞书-专线" } } });
  await 收.处理消息(文本消息("om_配置", "在吗"));
  await 等一轮();
  const 开 = 能力.调用.find((条) => 条.名 === "发动机.开对话");
  assert.equal(开.参数.对话编号, "飞书-专线");
});

test("重启后接着用同一条专用对话（拿存档里的记录文件）", async () => {
  const 根 = 新根();
  const 甲 = 造收({ 根 });
  await 甲.收.处理消息(文本消息("om_一", "第一句"));
  await 等一轮();

  // 模拟重启：换一个新的飞书收实例（内存状态全没了），存档还在。
  const 能力乙 = 造假能力();
  const 乙 = 造收({ 根, 能力: 能力乙 });
  await 乙.收.处理消息(文本消息("om_二", "第二句"));
  await 等一轮();

  const 开乙 = 能力乙.调用.find((条) => 条.名 === "发动机.开对话");
  assert.equal(开乙.参数.对话编号, "飞书-脑壳");
  assert.equal(
    开乙.参数.记录文件,
    "data/插件/飞书收/专用对话-飞书-脑壳.jsonl",
    "要带着上次的记录文件开，接着聊",
  );
});

test("回答只回飞书：来源是飞书 + 对话编号对 + 轮次对，三样齐了才发回", async () => {
  const 根 = 新根();
  const { 收, 能力 } = 造收({ 根 });
  await 收.处理消息(文本消息("om_问1", "你叫什么"));
  await 等一轮();
  assert.equal(收.接脑壳.状态().在途.轮次, 1, "发动机回的轮次要记在在途那条上");

  const 结果 = await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "我叫脑壳。" });
  assert.equal(结果.回了, true);
  const 发回 = 能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(发回.length, 1);
  assert.deepEqual(发回[0].参数, { 平台: "飞书", 给谁: "主人", 内容: "我叫脑壳。" });
});

test("同时在场的①：板块的活混进这条对话，回答不许串到飞书（来源不是飞书就不发回）", async () => {
  const 根 = 新根();
  const { 收, 能力 } = 造收({ 根 });
  await 收.处理消息(文本消息("om_问1", "你叫什么"));
  await 等一轮();

  // 板块的报备先答完了（对话编号写的是同一条，但那条消息自己带的是 来源: 板块）
  const 结果 = await 收.接脑壳.收到说完({
    对话编号: "飞书-脑壳",
    消息来源: "板块",
    轮次: 99,
    回复: "锤子的报备我收到了。",
  });
  assert.equal(结果.跳过, true);
  assert.equal(结果.原因, "来源不是飞书");
  assert.equal(能力.调用.filter((条) => 条.名 === "发消息.发").length, 0, "板块的回答不许发到飞书");
  assert.equal(收.接脑壳.状态().在途.序号, 1, "在途还在等它自己的回答");

  // 飞书那条的回答随后到：照常发回，不受前面那条影响
  await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "我叫脑壳。" });
  const 发回 = 能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(发回.length, 1);
  assert.equal(发回[0].参数.内容, "我叫脑壳。");

  const 日志 = 读jsonl(根, "data/插件/飞书收/日志.jsonl");
  assert.ok(
    日志.some((行) => 行.事件 === "接脑壳丢弃" && 行.原因 === "来源不是飞书"),
    "丢的那条要留证据",
  );
});

test("对话编号对不上 / 轮次对不上：都不发回，在途不动", async () => {
  const 根 = 新根();
  const { 收, 能力 } = 造收({ 根 });
  await 收.处理消息(文本消息("om_问1", "你叫什么"));
  await 等一轮();

  const 别处 = await 收.接脑壳.收到说完({ 对话编号: "板块-脑壳-01", 消息来源: "飞书", 轮次: 1, 回复: "别处" });
  assert.equal(别处.原因, "对话编号对不上");

  const 错轮 = await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 7, 回复: "别的" });
  assert.equal(错轮.原因, "轮次对不上");

  // 复核意见第①条：轮次缺席时也不许放行，不拿一条来路不明的回答去赌
  const 没轮次 = await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 回复: "不知道回谁的" });
  assert.equal(没轮次.原因, "轮次对不上");

  assert.equal(能力.调用.filter((条) => 条.名 === "发消息.发").length, 0);
  assert.equal(收.接脑壳.状态().在途.序号, 1);
});

test("连发两条 → 第二条不会拿到第一条的回答（同一时间只有一条在途）", async () => {
  const 根 = 新根();
  const { 收, 能力 } = 造收({ 根 });

  await 收.处理消息(文本消息("om_第1条", "问题一"));
  await 收.处理消息(文本消息("om_第2条", "问题二"));
  await 等一轮();

  assert.equal(能力.调用.filter((条) => 条.名 === "发动机.发一句话").length, 1, "第二条该排队");
  assert.equal(收.接脑壳.状态().队列长, 1);
  assert.equal(收.接脑壳.状态().在途.序号, 1);

  await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "答一" });
  await 等一轮();
  const 第一次发回 = 能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(第一次发回.length, 1);
  assert.equal(第一次发回[0].参数.内容, "答一");

  const 发问们 = 能力.调用.filter((条) => 条.名 === "发动机.发一句话");
  assert.equal(发问们.length, 2, "第一条答完才发第二条");
  assert.equal(发问们[1].参数.文字, "问题二");

  await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 2, 回复: "答二" });
  const 全部发回 = 能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(全部发回.length, 2);
  assert.equal(全部发回[1].参数.内容, "答二");
});

test("超时：按独立的 等回答秒（默认 270）→ 回「这条我还没答上来」，不静默丢", async () => {
  const 根 = 新根();
  const { 收, 能力, 定时 } = 造收({ 根 });

  await 收.处理消息(文本消息("om_慢", "你叫什么"));
  await 等一轮();

  const 超时句 = 定时.表.find((句柄) => 句柄.毫秒 === 270 * 1000);
  assert.ok(超时句, "该按 等回答秒（默认 270）挂超时，不是聊天那套 90 秒");
  await 超时句.函数();

  const 发回 = 能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(发回.length, 1, "超时要回一句");
  assert.equal(发回[0].参数.内容, "这条我还没答上来");
  assert.equal(收.接脑壳.状态().在途, null, "超时要放行下一条，不能死堵");

  const 审计 = 读jsonl(根, "data/插件/飞书收/审计.jsonl");
  assert.ok(审计.some((行) => 行.方向 === "超时" && 行.内容 === "这条我还没答上来"));
});

test("等回答秒能在 config/本机.json 里改，跟聊天那套不共用", async () => {
  const 根 = 新根();
  const { 收, 定时 } = 造收({ 根, 配置: { 飞书收: { 等回答秒: 400 } } });
  await 收.处理消息(文本消息("om_慢", "在吗"));
  await 等一轮();
  assert.ok(定时.表.some((句柄) => 句柄.毫秒 === 400 * 1000));
});

test("超长回复按可调字数截断并注明", async () => {
  const 根 = 新根();
  const 造 = 造收({ 根, 额外设置: { 接脑壳: { 截断字数: 20 } } });
  await 造.收.处理消息(文本消息("om_长", "说长一点"));
  await 等一轮();
  await 造.收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "长".repeat(500) });

  const 发回 = 造.能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(发回.length, 1);
  assert.ok(Array.from(发回[0].参数.内容).length <= 20, "截断后不超过设定字数");
  assert.match(发回[0].参数.内容, /（太长，截断了）$/);
});

test("发到专用对话失败不吞：日志里有一行，飞书收到失败台词，审计记一行", async () => {
  const 根 = 新根();
  const 日志们 = [];
  const 能力 = 造假能力({ 发一句话就抛: true });
  const { 收 } = 造收({ 根, 能力, 日志: (级别, 消息, 数据) => 日志们.push({ 级别, 消息, 数据 }) });

  await 收.处理消息(文本消息("om_失败", "你叫什么"));
  await 等一轮();

  const 日志行 = 读jsonl(根, "data/插件/飞书收/日志.jsonl");
  assert.ok(
    日志行.some((行) => 行.事件 === "接脑壳失败" && /发到专用对话/.test(行.阶段 ?? "")),
    "失败要记进 日志.jsonl，不许吞",
  );
  assert.ok(日志们.some((条) => 条.级别 === "错误"), "程序日志也记一条错误");
  const 发回 = 能力.调用.filter((条) => 条.名 === "发消息.发");
  assert.equal(发回.length, 1, "失败也要给飞书回一句");
  assert.equal(发回[0].参数.内容, "没接上脑壳，稍后再试");
  assert.equal(收.接脑壳.状态().在途, null, "失败后要释放队列");

  const 审计 = 读jsonl(根, "data/插件/飞书收/审计.jsonl");
  assert.ok(审计.some((行) => 行.方向 === "失败"), "失败也留证据");
});

test("审计只记不拦：问和答各一行（谁/何时/说了什么/回了什么），台账照旧不多写", async () => {
  const 根 = 新根();
  const { 收 } = 造收({ 根 });
  await 收.处理消息(文本消息("om_审计", "记我一句"));
  await 等一轮();
  await 收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "记住了。" });

  const 审计 = 读jsonl(根, "data/插件/飞书收/审计.jsonl");
  assert.equal(审计.length, 2, "问一行、答一行");
  const 问 = 审计.find((行) => 行.方向 === "问");
  const 答 = 审计.find((行) => 行.方向 === "答");
  assert.equal(问.谁, "主人");
  assert.equal(问.内容, "记我一句");
  assert.equal(问.message_id, "om_审计");
  assert.ok(问.时间, "要有时间");
  assert.equal(答.内容, "记住了。");
  assert.equal(答.序号, 问.序号, "问和答靠序号对得上");

  const 台账 = 读jsonl(根, "data/插件/飞书收/收到.jsonl");
  assert.equal(台账.length, 1, "台账还是每条消息一行，审计不进台账");
});

test("不是本人私聊（chat_id 前缀不对）不转，照旧回固定句", async () => {
  const 根 = 新根();
  const SDK = 造假SDK();
  const { 收, 能力 } = 造收({ 根, 连接开: true, SDK: SDK.SDK });
  写密钥(根);
  await 收.起();

  const 结果 = await 收.处理消息(文本消息("om_别人", "你好", "oc_别人"));
  assert.equal(结果.接脑壳, undefined);
  assert.equal(能力.调用.filter((条) => 条.名 === "发动机.发一句话").length, 0);
  assert.equal(SDK.记录.回复们.length, 1);
});

test("连不上时也只看飞书：接脑壳关着就走固定句", async () => {
  const 根 = 新根();
  const SDK = 造假SDK();
  const { 收, 能力 } = 造收({ 根, 开: false, 连接开: true, SDK: SDK.SDK });
  写密钥(根);
  await 收.起();

  const 结果 = await 收.处理消息(文本消息("om_关", "你叫什么"));
  await 等一轮();

  assert.equal(结果.接脑壳, undefined, "开关关着不该走接脑壳");
  assert.equal(能力.调用.filter((条) => 条.名 === "发动机.发一句话").length, 0, "不许调发动机");
  assert.equal(能力.订阅们.length, 0, "开关关着不该订阅");
  assert.equal(SDK.记录.回复们.length, 1, "照旧回固定句");
  assert.equal(JSON.parse(SDK.记录.回复们[0].data.content).text, "收到，我在。");
});

test("专用对话的工具：基础工具 + 公共工具 + 本板块专属工具，别人的专属不给", async () => {
  const 根 = 新根();
  fs.mkdirSync(path.join(根, "板块/脑壳"), { recursive: true });
  fs.writeFileSync(
    path.join(根, "板块/脑壳/配置.json"),
    JSON.stringify({ 名字: "脑壳", 工具: ["read", "bash"], 专属插件: ["拆活"] }),
    "utf8",
  );
  const 能力 = 造假能力({
    工具列表: [
      { 工具名: "发消息给板块", 类型: "公共", 来源插件: "交流" },
      { 工具名: "拆活", 类型: "专属", 来源插件: "拆活" },
      { 工具名: "锤子的备份", 类型: "专属", 来源插件: "备份" },
    ],
  });
  const { 收 } = 造收({ 根, 能力 });
  await 收.处理消息(文本消息("om_工具", "在吗"));
  await 等一轮();
  const 开 = 能力.调用.find((条) => 条.名 === "发动机.开对话");
  assert.deepEqual(开.参数.工具, ["read", "bash", "发消息给板块", "拆活"]);
});

test("接脑壳这条路上表情也常驻：答完摘 Typing 挂 DONE，失败摘 Typing 挂 CrossMark", async () => {
  const 根 = 新根();
  写密钥(根);
  const 甲 = 造假SDK();
  const 造甲 = 造收({ 根, SDK: 甲.SDK, 连接开: true });
  await 造甲.收.起();
  await 造甲.收.处理消息(文本消息("om_私聊1"));
  await 等一轮();
  assert.deepEqual(
    甲.记录.加的表情们.map((参) => 参.data.reaction_type.emoji_type),
    ["Typing"],
    "先把 Typing 挂着",
  );

  await 造甲.收.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "我叫脑壳。" });
  assert.deepEqual(
    甲.记录.加的表情们.map((参) => 参.data.reaction_type.emoji_type),
    ["Typing", "DONE"],
    "答完挂 DONE",
  );
  assert.equal(甲.记录.加的表情们[1].path.message_id, "om_私聊1");
  assert.deepEqual(甲.记录.删的表情们.map((参) => 参.path.reaction_id), ["ri_1"], "只摘 Typing");
  assert.equal(造甲.收.表情缓存.条数, 0, "DONE 不进缓存");

  // 失败：发不到专用对话 → 摘 Typing、挂 CrossMark（不摘、不进缓存）
  const 根2 = 新根();
  写密钥(根2);
  const 乙 = 造假SDK();
  const 造乙 = 造收({
    根: 根2,
    SDK: 乙.SDK,
    连接开: true,
    能力: 造假能力({ 发一句话就抛: true }),
  });
  await 造乙.收.起();
  await 造乙.收.处理消息(文本消息("om_私聊2"));
  await 等一轮();
  assert.deepEqual(
    乙.记录.加的表情们.map((参) => 参.data.reaction_type.emoji_type),
    ["Typing", "CrossMark"],
    "失败挂 CrossMark",
  );
  assert.deepEqual(乙.记录.删的表情们.map((参) => 参.path.reaction_id), ["ri_1"], "只摘 Typing");
  assert.equal(造乙.收.表情缓存.条数, 0, "CrossMark 不进缓存");
});
