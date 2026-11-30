// 飞书收自检：用临时根和假 SDK，不连真飞书、不联网、不碰项目里的 data/。
// 正常：开关关着不建连接；打开才建；收到假消息记台账并回一次；
//   连接日志有三种行（连上/断了/重连），密钥不进日志；停时关连接。
// 坏样本：密钥缺 app_secret 还被拿去建连接 → 必须拒，拒了才报（退出非 0）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建飞书收, 读默认设置, 判断连接状态 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收自检-"));
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 假 SDK：记下建/关连接次数、连接事件处理器和回复调用，绝不联网。 */
function 造假SDK({ 建连接就抛 = false, 回复失败 = false } = {}) {
  const 记录 = { 建连接次数: 0, 关闭次数: 0, 回复们: [], 连接们: [], 加的表情们: [], 删的表情们: [] };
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
            reaction: {
              create: async (参数) => {
                记录.加的表情们.push(参数);
                return { data: { reaction_id: `ri_${记录.加的表情们.length}` } };
              },
              delete: async (参数) => {
                记录.删的表情们.push(参数);
                return { data: {} };
              },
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
      // 真实 SDK 连上后会回调 onReady；假 SDK 启动即算就绪。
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

function 写密钥(内容) {
  const 文件 = path.join(根, "data/插件/发消息/飞书密钥.json");
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, JSON.stringify(内容), "utf8");
  return 文件;
}

function 读jsonl(相对) {
  const 文件 = path.join(根, 相对);
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean)
    .map((行) => JSON.parse(行));
}

const 读台账 = () => 读jsonl("data/插件/飞书收/收到.jsonl");

/** 指定根下的 jsonl，给「另开一个临时根」的自检小节用。 */
function 读jsonlIn(根目录, 相对) {
  const 文件 = path.join(根目录, 相对);
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean)
    .map((行) => JSON.parse(行));
}
const 读连接日志 = () => 读jsonl("data/插件/飞书收/日志.jsonl");

let 退出码 = 0;
const 基础设置 = 读默认设置(插件目录);

try {
  if (是坏样本) {
    // 坏样本：app_secret 是空的。正确实现必须拒绝连、且一次都不建连接。
    写密钥({ app_id: "cli_假的", app_secret: "" });
    const 日志们 = [];
    const { SDK, 记录 } = 造假SDK();
    const 收 = 建飞书收({
      根,
      基础设置: { ...基础设置, 开: true },
      SDK,
      日志: (级别, 消息) => 日志们.push({ 级别, 消息 }),
    });
    const 结果 = await 收.起();
    const 被拒了 = 结果.连上了 === false && 记录.建连接次数 === 0;
    if (被拒了) {
      console.error("飞书收坏样本按预期被拒：空密钥没去建连接");
      退出码 = 1;
    } else {
      console.error(
        `飞书收坏样本没被拒：空密钥居然去建了连接（建连接次数=${记录.建连接次数}，结果=${JSON.stringify(结果)}）`,
      );
      退出码 = 0;
    }

    // 坏样本②：转写器抛错（真实的 whisper 崩了 / ffmpeg 没了 / 命令不在都长这样）。
    // 正确实现必须**接住、回退成 [audio] 文件名、照常记台账、照常往下送**。
    // 把 试转写语音 里那段 catch 删掉（或者让它把错抛出来），这一条就红：消息被吞或整条崩。
    const 根坏 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收自检-坏样本语音-"));
    const 收坏 = 建飞书收({
      根: 根坏,
      基础设置: { ...基础设置, 开: false },
      转写器: async () => {
        throw new Error("假 whisper 崩了");
      },
      日志: () => {},
    });
    try {
      const 坏结果 = await 收坏.处理消息({
        message: {
          chat_id: "oc_坏",
          message_id: "om_坏语音",
          message_type: "audio",
          content: JSON.stringify({ file_key: "fk_坏", file_name: "坏语音.m4a" }),
        },
      });
      const 坏台账 = 读jsonlIn(根坏, "data/插件/飞书收/收到.jsonl");
      const 回退了 =
        坏结果?.记了 === true &&
        坏结果?.语音?.成功 === false &&
        坏台账.length === 1 &&
        坏台账[0].文字摘要 === "[audio] 坏语音.m4a";
      if (回退了) {
        console.error("飞书收坏样本②按预期被拒：转写器抛错时消息回退成 [audio] 文件名，没被吞");
      } else {
        console.error(
          `飞书收坏样本②没被拒：转写失败居然把消息弄丢了（结果=${JSON.stringify(坏结果)}，台账=${JSON.stringify(坏台账)}）`,
        );
        退出码 = 0;
      }
    } catch (错误) {
      console.error(`飞书收坏样本②没被拒：转写抛错把整条消息带崩了（${错误?.message ?? 错误}）`);
      退出码 = 0;
    }
  } else {
    // 0. 纯函数 判断连接状态：只吃日志行（数组或 jsonl 文本都行），不读文件、不联网、不看现在几点。
    //    这里的行都是日志.jsonl 里真有的事件名：连上 / 断了 / 重连。
    const 行 = (事件, 时间, 附加 = {}) => ({ 时间, 事件, ...附加 });
    {
      // 欠测试：飞书日志「断了→连上」成对判断
      //   这条观测骗过人（2026-11-10：日志只记「断了」不记「连上」，版本之子看日志以为连接死了，
      //   实际 TCP 是 ESTABLISHED）。现在由下面的夹具钉住，台账 共享/台账/欠测试.jsonl 里记着这笔。
      // ① 普通断开 → 连上：配对成功，未恢复为空。顺便验证「整段 jsonl 文本」也能喂。
      const 文本 = [
        行("连上", "2026-11-10T10:00:00.000Z"),
        行("断了", "2026-11-10T10:05:00.000Z", { 原因: "socket hang up" }),
        行("连上", "2026-11-10T10:06:00.000Z", { 重连成功: true }),
      ]
        .map((条) => JSON.stringify(条))
        .join("\n");
      const 状态 = 判断连接状态(文本);
      assert.deepEqual(状态.未恢复的断开, [], "①断开后连上：不该算没恢复");
      assert.equal(状态.恢复过几次, 1, "①应该恢复过一次");
      assert.equal(状态.当前, "连着", "①最后一条是连上，当前应该算连着");
    }
    {
      // ② 断开 → 重连 第1次 → 重连 第2次 → 连上：重连本身不算恢复，最后才配上对。
      const 状态 = 判断连接状态([
        行("连上", "2026-11-10T11:00:00.000Z"),
        行("断了", "2026-11-10T11:01:00.000Z", { 原因: "网络断开" }),
        行("重连", "2026-11-10T11:01:05.000Z", { 第几次: 1 }),
        行("重连", "2026-11-10T11:01:20.000Z", { 第几次: 2 }),
        行("连上", "2026-11-10T11:01:40.000Z", { 重连成功: true }),
      ]);
      assert.equal(状态.重连过几次, 2, "②应该算出重连了 2 次");
      assert.equal(状态.恢复过几次, 1, "②重连不算恢复，只有最后一次「连上」才算");
      assert.deepEqual(状态.未恢复的断开, [], "②最后配上对了，不该算没恢复");
      assert.equal(状态.当前, "连着", "②当前应该算连着");
    }
    {
      // ③ 主动断开 → 连上：同样要等一个「连上」，配上对就不算没恢复。
      const 状态 = 判断连接状态([
        行("连上", "2026-11-10T12:00:00.000Z"),
        行("断了", "2026-11-10T12:10:00.000Z", { 主动: true, 原因: "插件停了" }),
        行("连上", "2026-11-10T12:20:00.000Z"),
      ]);
      assert.deepEqual(状态.未恢复的断开, [], "③主动断开后被连上配对，不该再留在未恢复里");
      assert.equal(状态.恢复过几次, 1, "③主动断开也要等连上，配上了就算恢复");
      assert.equal(状态.已恢复.length, 1, "③恢复列表里要有它");
      assert.equal(状态.已恢复[0].主动, true, "③恢复列表里也要标出它是主动断开");
    }
    {
      // ③b 只有主动断开、没有连上：照样进未恢复，但带 主动: true，调用方自己决定报不报。
      const 状态 = 判断连接状态([
        行("连上", "2026-11-10T12:00:00.000Z"),
        行("断了", "2026-11-10T12:30:00.000Z", { 主动: true, 原因: "插件停了" }),
      ]);
      assert.equal(状态.未恢复的断开.length, 1, "③b 没等到连上，要进未恢复");
      assert.equal(状态.未恢复的断开[0].主动, true, "③b 必须标出主动，别让调用方误当异常");
      assert.equal(状态.当前, "断着", "③b 当前是断着");
    }
    {
      // ④ 反面：只有断开、没有连上（今天真实那次）→ 未恢复里有它，且标成非主动。
      const 状态 = 判断连接状态([
        行("连上", "2026-11-10T13:00:00.000Z"),
        行("断了", "2026-11-10T13:40:00.000Z", { 原因: "重连用尽" }),
      ]);
      assert.equal(状态.未恢复的断开.length, 1, "④断开后一直没连上，要算一次没恢复");
      assert.equal(状态.未恢复的断开[0].主动, false, "④是网络侧断的，不该标成主动");
      assert.equal(状态.未恢复的断开[0].原因, "重连用尽", "④原因要原样带出来");
      assert.equal(状态.当前, "断着", "④当前算断着");
    }
    {
      // 空白：一段像话的日志都没有时，不许硬说「连着」。
      assert.equal(判断连接状态([]).当前, "未知", "没日志应该判未知");
      assert.equal(判断连接状态("这不是 json\n也不是").当前, "未知", "坏行应该判未知，不该抛");
    }
    // 1. 开关关着（默认）：不建连接，也不写「连上」。
    {
      const { SDK, 记录 } = 造假SDK();
      const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: false }, SDK });
      const 结果 = await 收.起();
      assert.equal(结果.连上了, false, "开关关着不该连上");
      assert.equal(记录.建连接次数, 0, "开关关着不该建 WSClient");
      assert.equal(读连接日志().length, 0, "开关关着不该写连接日志");
    }

    // 2. 开关打开 + 有密钥：建连接一次，连接日志先有一行「连上」。
    const 假secret = "假的secret-123456";
    写密钥({ app_id: "cli_真的", app_secret: 假secret });
    const { SDK, 记录 } = 造假SDK();
    const 收 = 建飞书收({
      根,
      基础设置: { ...基础设置, 开: true, 收到就回: "收到，我在。" },
      SDK,
    });
    const 起动 = await 收.起();
    assert.equal(起动.连上了, true, "有密钥、开关打开应该连上");
    assert.equal(记录.建连接次数, 1, "应该建一次 WSClient");
    const 连上日志 = 读连接日志();
    assert.equal(连上日志.length, 1, "连上应该记一行");
    assert.equal(连上日志[0].事件, "连上");
    assert.ok(连上日志[0].时间, "连上要有时间");

    // 3. 收到一条假 im.message.receive_v1：台账多一行，回复一次。
    await 收.处理消息({
      message: {
        chat_id: "oc_群1",
        message_id: "om_收1",
        message_type: "text",
        content: JSON.stringify({ text: "你好，叹生" }),
      },
    });
    const 台账 = 读台账();
    assert.equal(台账.length, 1, "台账应该只有一行");
    assert.equal(台账[0].chat_id, "oc_群1");
    assert.equal(台账[0].message_id, "om_收1");
    assert.equal(台账[0].文字摘要, "你好，叹生");
    assert.ok(台账[0].时间, "台账要有时间");
    assert.equal(记录.回复们.length, 1, "应该回一次");
    const 回的内容 = JSON.parse(记录.回复们[0].data.content);
    assert.equal(回的内容.text, "收到，我在。", "回复应是设置里的原文");

    // 3.5 表情回应：收到先挂 Typing，答完摘掉 Typing、挂 DONE 并常驻（不摘、不进缓存）。
    assert.equal(记录.加的表情们.length, 2, "收到应挂 Typing，答完再挂 DONE");
    assert.equal(记录.加的表情们[0].data.reaction_type.emoji_type, "Typing");
    assert.equal(记录.加的表情们[1].data.reaction_type.emoji_type, "DONE", "成功挂 DONE");
    assert.equal(记录.删的表情们.length, 1, "答完应把 Typing 摘掉");
    assert.equal(记录.删的表情们[0].path.reaction_id, "ri_1", "删要用 reaction_id");
    assert.ok(
      !记录.删的表情们.some((参) => 参.path.reaction_id === "ri_2"),
      "DONE 是常驻的，挂上就不该删",
    );
    assert.equal(收.表情缓存.条数, 0, "常驻的 DONE 不进缓存");

    // 4. 再收一条非文本：台账再加一行，摘要退成类型名。
    await 收.处理消息({
      message: {
        chat_id: "oc_群1",
        message_id: "om_收2",
        message_type: "image",
        content: JSON.stringify({ image_key: "img_1" }),
      },
    });
    const 台账2 = 读台账();
    assert.equal(台账2.length, 2, "台账应该两行");
    assert.equal(台账2[1].类型, "image", "非文本要记类型");
    assert.equal(台账2[1].文字摘要, "[图片]", "图片消息摘要应归一成 [图片]");

    // 4.5 同一条 message_id 再投一遍（长连接会重复投递）：台账不增、也不再回。
    const 重复前回复数 = 记录.回复们.length;
    await 收.处理消息({
      message: {
        chat_id: "oc_群1",
        message_id: "om_收1",
        message_type: "text",
        content: JSON.stringify({ text: "你好，叹生" }),
      },
    });
    assert.equal(读台账().length, 2, "重复投递不该再记台账");
    assert.equal(记录.回复们.length, 重复前回复数, "重复投递不该再回一遍");

    // 5. 模拟断线：先「断了」后「重连（第几次）」；重连成功再掉线时的错误要去敏。
    const ws = 记录.连接们[0];
    assert.equal(typeof ws.参数.onReady, "function", "应该传了 onReady");
    assert.equal(typeof ws.参数.onReconnecting, "function", "应该传了 onReconnecting");
    ws.参数.onReconnecting();
    ws.参数.onReconnected();
    // 重连成功也必须记一行「连上」：否则日志里只有「断了」、人看会以为一直断着
    // （2026-11-10 版本之子就因此误判过一次；它的体检只数「断了」，网络抖几下就红得不明不白）。
    const 重连成功行 = 读连接日志().find((行) => 行.事件 === "连上" && 行.重连成功 === true);
    assert.ok(重连成功行, "重连成功要记一行「连上」，带 重连成功: true");
    assert.ok(重连成功行.时间, "重连成功那行要有时间");
    const 断重连 = 读连接日志().filter((行) => 行.事件 === "断了" || 行.事件 === "重连");
    const 断行 = 断重连.find((行) => 行.事件 === "断了");
    const 重连行 = 断重连.find((行) => 行.事件 === "重连");
    assert.ok(断行, "断了应该记一行");
    assert.ok(断行.时间, "断了要有时间");
    assert.ok(断行.原因, "断了要有原因");
    assert.ok(重连行, "重连应该记一行");
    assert.ok(重连行.时间, "重连要有时间");
    assert.equal(重连行.第几次, 1, "重连要记第几次");
    // 断了必须排在重连前面。
    assert.ok(
      读连接日志().findIndex((行) => 行.事件 === "断了") <
        读连接日志().findIndex((行) => 行.事件 === "重连"),
      "断了要在重连前面",
    );

    // 6. 连着时出错、错误信息里带密钥：进日志前必须被抹掉。
    ws.参数.onError(new Error(`认证失败 secret=${假secret}`));
    const 日志全文 = fs.readFileSync(path.join(根, "data/插件/飞书收/日志.jsonl"), "utf8");
    assert.ok(!日志全文.includes(假secret), "连接日志里不许出现密钥原文");

    // 7. 停：关连接一次。
    收.停();
    assert.equal(记录.关闭次数, 1, "停的时候应该关一次连接");

    // 8. 接脑壳专线：飞书私聊进专用对话（默认 飞书-脑壳），消息带来源；只有来源是飞书的回答才发回；
    //    超时按独立的 等回答秒 回一句；审计落自己的文件。
    {
      const 根2 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收自检-专线-"));
      const 调用 = [];
      let 轮次 = 0;
      const 假能力 = {
        "板块.找": async () => ({ 名字: "脑壳", 文件夹: "脑壳" }),
        "板块.开场提示词": async () => "你是脑壳。",
        "发动机.工具列表": async () => [],
        "发动机.开对话": async (参数) => {
          调用.push({ 名: "发动机.开对话", 参数 });
          return { 对话编号: 参数.对话编号, 记录文件: null };
        },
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
      const 定时表 = [];
      let 订阅函数 = null;
      const 收专线 = 建飞书收({
        根: 根2,
        基础设置: { ...基础设置, 开: false, 接脑壳: { ...基础设置.接脑壳, 开: true } },
        取能力: async (名) => {
          if (!假能力[名]) throw new Error(`假能力里没有：${名}`);
          return (参数) => 假能力[名](参数);
        },
        订阅: (名, 处理函数) => {
          if (名 === "对话.说完了") 订阅函数 = 处理函数;
          return () => {};
        },
        定时器: (函数, 毫秒) => {
          const 句柄 = { 函数, 毫秒 };
          定时表.push(句柄);
          return 句柄;
        },
        清定时器: () => {},
      });

      收专线.处理消息({
        message: {
          chat_id: "oc_self本人",
          message_id: "om_专线1",
          message_type: "text",
          content: JSON.stringify({ text: "在吗" }),
        },
      });
      await new Promise((东西) => setImmediate(东西));
      await new Promise((东西) => setImmediate(东西));

      const 开 = 调用.find((条) => 条.名 === "发动机.开对话");
      assert.ok(开, "接脑壳要先开专用对话");
      assert.equal(开.参数.对话编号, "飞书-脑壳", "专用对话编号默认 飞书-脑壳");
      const 发问 = 调用.find((条) => 条.名 === "发动机.发一句话");
      assert.ok(发问, "要把飞书那条发进专用对话");
      assert.equal(发问.参数.来源, "飞书", "飞书那条要自带来源");
      assert.ok(订阅函数, "要订阅 对话.说完了");

      // 板块的回答不许串到飞书
      await 收专线.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "板块", 轮次: 99, 回复: "板块的活" });
      assert.equal(调用.filter((条) => 条.名 === "发消息.发").length, 0, "板块的回答不许发到飞书");

      // 拿不到轮次的回答也要扔掉：宽松放行会把别的对话的回答塞给飞书那条（复核对 0107 的第①条）。
      await 收专线.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 回复: "没有轮次的回答" });
      assert.equal(
        调用.filter((条) => 条.名 === "发消息.发").length,
        0,
        "轮次拿不到的，也算对不上，不许发回飞书",
      );

      // 飞书自己的回答照常发回
      await 收专线.接脑壳.收到说完({ 对话编号: "飞书-脑壳", 消息来源: "飞书", 轮次: 1, 回复: "我在。" });
      const 发回 = 调用.filter((条) => 条.名 === "发消息.发");
      assert.equal(发回.length, 1, "飞书的回答要发回");
      assert.equal(发回[0].参数.内容, "我在。");

      // 超时按独立的 等回答秒（默认 270），回一句「这条我还没答上来」
      收专线.处理消息({
        message: {
          chat_id: "oc_self本人",
          message_id: "om_专线2",
          message_type: "text",
          content: JSON.stringify({ text: "还在吗" }),
        },
      });
      await new Promise((东西) => setImmediate(东西));
      await new Promise((东西) => setImmediate(东西));
      const 超时句 = 定时表.filter((句柄) => 句柄.毫秒 === 270 * 1000).pop();
      assert.ok(超时句, "超时要按 等回答秒（默认 270）挂");
      await 超时句.函数();
      const 超时回 = 调用.filter((条) => 条.名 === "发消息.发").pop();
      assert.equal(超时回.参数.内容, "这条我还没答上来", "超时要回一句，不静默丢");

      const 审计 = 读jsonlIn(根2, "data/插件/飞书收/审计.jsonl");
      assert.ok(审计.some((行) => 行.方向 === "问" && 行.内容 === "在吗"), "审计要记问了什么");
      assert.ok(审计.some((行) => 行.方向 === "答" && 行.内容 === "我在。"), "审计要记回了什么");
      assert.ok(审计.some((行) => 行.方向 === "超时"), "超时也留证据");
      const 台账2 = 读jsonlIn(根2, "data/插件/飞书收/收到.jsonl");
      assert.equal(台账2.length, 2, "台账还是每条消息一行，审计不进台账");
    }

    // 9. 语音转写（飞书按住说话）：成功就把话当正文；失败回退成 [audio] 文件名，消息不许丢。
    {
      /** 造一个「接脑壳」路线的 收：能看出发下去的文字是什么。 */
      const 造语音收 = ({ 根目录, 转写器, 设置补 = {} }) => {
        const 调用 = [];
        const 假能力 = {
          "板块.找": async () => ({ 名字: "脑壳", 文件夹: "脑壳" }),
          "板块.开场提示词": async () => "你是脑壳。",
          "发动机.工具列表": async () => [],
          "发动机.开对话": async (参数) => ({ 对话编号: 参数.对话编号, 记录文件: null }),
          "发动机.发一句话": async (参数) => {
            调用.push({ 名: "发一句话", 参数 });
            return { 已收下: true, 轮次: 1, 消息来源: 参数.来源 };
          },
          "发消息.发": async (参数) => {
            调用.push({ 名: "发消息.发", 参数 });
            return { 结果: "已进待发" };
          },
        };
        const 收 = 建飞书收({
          根: 根目录,
          基础设置: { ...基础设置, 开: false, 接脑壳: { ...基础设置.接脑壳, 开: true }, ...设置补 },
          转写器,
          取能力: async (名) => (参数) => 假能力[名](参数),
          订阅: () => () => {},
          定时器: () => ({ 函数() {}, 毫秒: 0 }),
          清定时器: () => {},
          日志: () => {},
        });
        return { 收, 调用 };
      };
      const 语音消息 = (编号, 文件名) => ({
        message: {
          chat_id: "oc_self本人",
          message_id: 编号,
          message_type: "audio",
          content: JSON.stringify({ file_key: `fk_${编号}`, file_name: 文件名 }),
        },
      });
      const 新根 = (尾) => fs.mkdtempSync(path.join(os.tmpdir(), `叹生飞书收自检-语音-${尾}-`));
      const 收工 = async (函数) => {
        await 函数();
        await new Promise((东西) => setImmediate(东西));
        await new Promise((东西) => setImmediate(东西));
      };

      // 9a 成功：正文是转出来的话，台账能看出是转写来的，日志记字数/用时。
      {
        const 根3 = 新根("成功");
        let 转写次数 = 0;
        const { 收, 调用 } = 造语音收({
          根目录: 根3,
          转写器: async () => {
            转写次数 += 1;
            return { 成功: true, 文字: "帮我看一下今天的账", 用时毫秒: 12 };
          },
        });
        let 结果;
        await 收工(async () => {
          结果 = await 收.处理消息(语音消息("om_语1", "语音-001.m4a"));
        });
        assert.equal(转写次数, 1, "audio 消息要调一次转写器");
        assert.equal(结果.语音.成功, true, "语音要算转写成功");
        const 台账3 = 读jsonlIn(根3, "data/插件/飞书收/收到.jsonl");
        assert.equal(台账3.length, 1, "语音消息也要记台账");
        assert.equal(台账3[0].文字摘要, "帮我看一下今天的账", "转成功的台账摘要就是他说的话");
        assert.equal(台账3[0].语音转写, true, "台账要能看出这条是转写来的");
        const 发问 = 调用.find((条) => 条.名 === "发一句话");
        assert.ok(发问, "转出来的话要往下送");
        assert.equal(发问.参数.文字, "帮我看一下今天的账", "正文必须是转出来的话，不是 [audio] 文件名");
        const 日志3 = 读jsonlIn(根3, "data/插件/飞书收/日志.jsonl").filter((行) => 行.事件 === "语音转写");
        assert.ok(
          日志3.some((行) => 行.成功 === true && 行.字数 === 9 && 行.用时毫秒 === 12),
          `成功要记一条「语音转写 成功 N 字 用时 Xms」：${JSON.stringify(日志3)}`,
        );
      }

      // 9b 失败（转写器抛错）：回退成 [audio] 文件名，台账照记、还往下送，不吞不崩。
      {
        const 根4 = 新根("失败");
        const { 收, 调用 } = 造语音收({
          根目录: 根4,
          转写器: async () => {
            throw new Error("假 whisper 崩了");
          },
        });
        let 结果;
        await 收工(async () => {
          结果 = await 收.处理消息(语音消息("om_语2", "语音-002.m4a"));
        });
        assert.equal(结果.记了, true, "失败了这条也得记下来");
        assert.equal(结果.语音.成功, false, "转写器抛错要收成失败，不许把消息带崩");
        const 台账4 = 读jsonlIn(根4, "data/插件/飞书收/收到.jsonl");
        assert.equal(台账4.length, 1, "失败的那条也要记台账，不许丢");
        assert.equal(台账4[0].文字摘要, "[audio] 语音-002.m4a", "失败要回退成原来那句 [audio]");
        assert.ok(!台账4[0].语音转写, "失败的不许标成转写来的");
        const 发问 = 调用.find((条) => 条.名 === "发一句话");
        assert.ok(发问, "回退后照样往下送，不许静默");
        assert.equal(发问.参数.文字, "[audio] 语音-002.m4a", "回退后正文还是 [audio] 文件名");
        const 日志4 = 读jsonlIn(根4, "data/插件/飞书收/日志.jsonl").filter((行) => 行.事件 === "语音转写");
        const 失败行 = 日志4.find((行) => 行.成功 === false);
        assert.ok(失败行, `失败要留一条日志：${JSON.stringify(日志4)}`);
        assert.equal(失败行.阶段, "转写器抛错", "日志要写清哪一步失败");
        assert.ok(String(失败行.错误).includes("假 whisper 崩了"), "日志要带原因");
      }

      // 9c 开关关着：根本不调转写器（也就不会去下载）。
      {
        const 根5 = 新根("关着");
        let 关着的调用 = 0;
        const { 收, 调用 } = 造语音收({
          根目录: 根5,
          设置补: { 语音转写: false },
          转写器: async () => {
            关着的调用 += 1;
            return { 成功: true, 文字: "不该出现的话", 用时毫秒: 1 };
          },
        });
        await 收工(async () => {
          await 收.处理消息(语音消息("om_语3", "语音-003.m4a"));
        });
        assert.equal(关着的调用, 0, "语音转写关着就不许调转写器（不能偷偷下载）");
        const 台账5 = 读jsonlIn(根5, "data/插件/飞书收/收到.jsonl");
        assert.equal(台账5[0].文字摘要, "[audio] 语音-003.m4a", "关着就照旧是 [audio] 文件名");
        const 发问 = 调用.find((条) => 条.名 === "发一句话");
        assert.equal(发问.参数.文字, "[audio] 语音-003.m4a", "关着时正文不该变");
      }
    }

    // 10. 转写器本身（下载 → ffmpeg → whisper）：四种失败场景都靠注入，不联网、不装 whisper。
    {
      const { 建语音转写器 } = await import("./语音转写.mjs");
      const { EventEmitter } = await import("node:events");
      const { PassThrough } = await import("node:stream");

      /** 假 spawn：按第几次调用给不同行为；不结束 用来验超时。 */
      const 造进程 = (各次行为) => {
        const 记录 = { 命令们: [], 杀过: [] };
        const spawn假 = (命令, 参数) => {
          const 子 = new EventEmitter();
          子.stdout = new PassThrough();
          子.stderr = new PassThrough();
          子.kill = () => 记录.杀过.push(命令);
          const 序 = 记录.命令们.length;
          记录.命令们.push({ 命令, 参数 });
          const 行为 = 各次行为[序] ?? { 码: 0 };
          setImmediate(() => {
            if (行为.错) {
              子.emit("error", Object.assign(new Error(行为.错.消息), { code: 行为.错.码 }));
              return;
            }
            if (行为.出) 子.stdout.write(行为.出);
            if (行为.错出) 子.stderr.write(行为.错出);
            if (行为.不结束) return;
            子.emit("close", 行为.码 ?? 0, null);
          });
          return 子;
        };
        return { spawn假, 记录 };
      };
      const 新根 = (尾) => fs.mkdtempSync(path.join(os.tmpdir(), `叹生语音转写自检-${尾}-`));
      const 设置值 = {
        ...基础设置,
        语音目录: "语音",
        whisper命令: "whisper-cli",
        whisper模型: "~/ggml-small.bin",
        ffmpeg命令: "ffmpeg",
        语音转写超时毫秒: 40,
      };
      const 假客户端 = ({ 下载崩 = false } = {}) => ({
        im: {
          v1: {
            messageResource: {
              get: async () => {
                if (下载崩) throw new Error("下载断了");
                return { writeFile: (文件) => fs.writeFileSync(文件, Buffer.from("假音频")) };
              },
            },
          },
        },
      });
      const 转 = (根, 各次行为) =>
        建语音转写器({ 根, spawn: 造进程(各次行为).spawn假 });

      // 10a 成功：ffmpeg 出 0 → whisper 出文字；原文件留着、临时 wav 删掉、~ 展开。
      {
        const 根6 = 新根("成功");
        const A = 造进程([{ 码: 0 }, { 码: 0, 出: "[00:00:00.000 --> 00:00:01.000] 你好，世界\n" }]);
        const 转写 = 建语音转写器({ 根: 根6, spawn: A.spawn假 });
        const 结果 = await 转写({
          message_id: "om_a",
          file_key: "fk_a",
          file_name: "语音甲.m4a",
          客户端: 假客户端(),
          设置值,
        });
        assert.equal(结果.成功, true, `成功场景该转出文字：${JSON.stringify(结果)}`);
        assert.equal(结果.文字, "你好，世界", "时间戳要去掉");
        assert.equal(A.记录.命令们[0].命令, "ffmpeg", "先跑 ffmpeg");
        assert.ok(A.记录.命令们[0].参数.includes("16000"), "wav 要 16k");
        assert.ok(A.记录.命令们[0].参数.includes("1"), "wav 要单声道");
        assert.ok(A.记录.命令们[0].参数.slice(-1)[0].endsWith(".16k.wav"), "wav 落同目录");
        assert.equal(A.记录.命令们[1].命令, "whisper-cli", "再跑 whisper");
        assert.ok(
          A.记录.命令们[1].参数.includes(path.join(os.homedir(), "ggml-small.bin")),
          `模型路径的 ~ 要展开成家目录：${JSON.stringify(A.记录.命令们[1].参数)}`,
        );
        assert.ok(A.记录.命令们[1].参数.includes("-nt"), "whisper 要 -nt（不要时间戳）");
        // 不带 --prompt 同一段普通话会转成繁体、人名写歪（探生）；值必须就是设置里那句。
        const 提示词位 = A.记录.命令们[1].参数.indexOf("--prompt");
        assert.ok(提示词位 >= 0, `whisper 必须带 --prompt：${JSON.stringify(A.记录.命令们[1].参数)}`);
        assert.equal(
          A.记录.命令们[1].参数[提示词位 + 1],
          设置值.语音提示词,
          "--prompt 的值要等于设置里的 语音提示词",
        );
        const 语音目录 = path.join(根6, "语音");
        assert.ok(fs.existsSync(path.join(语音目录, "语音甲.m4a")), "原文件要留着，出事能对账");
        assert.deepEqual(fs.readdirSync(语音目录), ["语音甲.m4a"], "临时 wav 用完要删，不许留碎文件");
      }

      // 10b 超时：命令一直不结束 → 杀掉、判超时、回失败。
      {
        const 根7 = 新根("超时");
        const B = 造进程([{ 码: 0 }, { 不结束: true }]);
        const 转写 = 建语音转写器({ 根: 根7, spawn: B.spawn假 });
        const 结果 = await 转写({
          message_id: "om_b",
          file_key: "fk_b",
          file_name: "语音乙.m4a",
          客户端: 假客户端(),
          设置值,
        });
        assert.equal(结果.成功, false, "超时不能算成功");
        assert.ok(String(结果.阶段).includes("超时"), `阶段要写超时：${JSON.stringify(结果)}`);
        assert.deepEqual(B.记录.杀过, ["whisper-cli"], "超时要把它杀掉，别挂着");
      }

      // 10c whisper 非零退出：回失败，错误里带 stderr 前 200 字。
      {
        const 根8 = 新根("非零");
        const C = 造进程([{ 码: 0 }, { 码: 1, 错出: "模型加载失败：文件不存在" }]);
        const 转写 = 建语音转写器({ 根: 根8, spawn: C.spawn假 });
        const 结果 = await 转写({
          message_id: "om_c",
          file_key: "fk_c",
          file_name: "语音丙.m4a",
          客户端: 假客户端(),
          设置值,
        });
        assert.equal(结果.成功, false, "whisper 非零不能算成功");
        assert.ok(String(结果.阶段).includes("转写"), `阶段要说是转写那步：${JSON.stringify(结果)}`);
        assert.ok(String(结果.错误).includes("模型加载失败"), "错误要带 stderr 原话");
      }

      // 10d 命令不存在：ENOENT → 阶段「命令不存在」，不抛。
      {
        const 根9 = 新根("没命令");
        const D = 造进程([{ 码: 0 }, { 错: { 码: "ENOENT", 消息: "spawn whisper-cli ENOENT" } }]);
        const 转写 = 建语音转写器({ 根: 根9, spawn: D.spawn假 });
        const 结果 = await 转写({
          message_id: "om_d",
          file_key: "fk_d",
          file_name: "语音丁.m4a",
          客户端: 假客户端(),
          设置值,
        });
        assert.equal(结果.成功, false, "命令不存在不能算成功");
        assert.ok(String(结果.阶段).includes("命令不存在"), `阶段要说是命令不存在：${JSON.stringify(结果)}`);
      }

      // 10e ffmpeg 失败：也照样回失败，不许往下硬转。
      {
        const 根10 = 新根("转码失败");
        const E = 造进程([{ 码: 2, 错出: "Invalid data found when processing input" }]);
        const 转写 = 建语音转写器({ 根: 根10, spawn: E.spawn假 });
        const 结果 = await 转写({
          message_id: "om_e",
          file_key: "fk_e",
          file_name: "语音戊.m4a",
          客户端: 假客户端(),
          设置值,
        });
        assert.equal(结果.成功, false, "ffmpeg 挂了不能算成功");
        assert.ok(String(结果.阶段).includes("转码"), `阶段要说是转码：${JSON.stringify(结果)}`);
        assert.equal(E.记录.命令们.length, 1, "转码就挂了，不该再跑 whisper");
      }

      // 10f 下载失败：连 ffmpeg 都不跑。
      {
        const 根11 = 新根("下载失败");
        const F = 造进程([]);
        const 转写 = 建语音转写器({ 根: 根11, spawn: F.spawn假 });
        const 结果 = await 转写({
          message_id: "om_f",
          file_key: "fk_f",
          file_name: "语音己.m4a",
          客户端: 假客户端({ 下载崩: true }),
          设置值,
        });
        assert.equal(结果.成功, false, "下载失败不能算成功");
        assert.ok(String(结果.阶段).includes("下载"), `阶段要说是下载：${JSON.stringify(结果)}`);
        assert.equal(F.记录.命令们.length, 0, "没下载到就别转码");
      }

      // 10g 客户端没有下载能力（比如 SDK 版本不对）：也是失败、不抛。
      {
        const 转写 = 建语音转写器({ 根: 新根("没客户端"), spawn: 造进程([]).spawn假 });
        const 结果 = await 转写({ message_id: "om_g", file_key: "fk_g", file_name: "语音庚.m4a", 客户端: null, 设置值 });
        assert.equal(结果.成功, false, "没客户端不能算成功");
        assert.ok(String(结果.阶段).includes("下载"), `阶段要说是下载：${JSON.stringify(结果)}`);
      }

      // 10h 提示词跟着设置走：改了设置就变；空着 / 没配一律回默认那句（不许递空串给 whisper）。
      // 反证：把 语音转写.mjs 里 ["--prompt", 提示词] 那两个元素删掉，10a 和这条都红。
      {
        const 模块默认提示词 = (await import("./语音转写.mjs")).默认语音设置.语音提示词;
        assert.equal(
          基础设置.语音提示词,
          模块默认提示词,
          "默认设置.json 的 语音提示词 要和 语音转写.mjs 的默认值一致（一处权威，别写两份不一样的字）",
        );
        const 情形们 = [
          { 名: "改了设置", 设置: "自定义提示词，简体中文，人名：叹生。", 期望: "自定义提示词，简体中文，人名：叹生。" },
          { 名: "空字符串", 设置: "   ", 期望: 模块默认提示词 },
          { 名: "设置里没有这个键", 设置: undefined, 期望: 模块默认提示词 },
        ];
        for (const 情形 of 情形们) {
          const H = 造进程([{ 码: 0 }, { 码: 0, 出: "你好\n" }]);
          const 设置h = { ...设置值 };
          if (情形.设置 === undefined) delete 设置h.语音提示词;
          else 设置h.语音提示词 = 情形.设置;
          const 转写 = 建语音转写器({ 根: 新根("提示词"), spawn: H.spawn假 });
          const 结果 = await 转写({
            message_id: "om_h",
            file_key: "fk_h",
            file_name: "语音辛.m4a",
            客户端: 假客户端(),
            设置值: 设置h,
          });
          assert.equal(结果.成功, true, `10h ${情形.名}：应当照常转写成功（${JSON.stringify(结果)}）`);
          const 参 = H.记录.命令们[1]?.参数 ?? [];
          const 位 = 参.indexOf("--prompt");
          assert.ok(位 >= 0, `10h ${情形.名}：whisper 都要带 --prompt（${JSON.stringify(参)}）`);
          assert.equal(参[位 + 1], 情形.期望, `10h ${情形.名}：--prompt 的值要跟着设置走`);
        }
      }
    }

    console.log(
      "飞书收自检通过：连上/断了/重连三种日志、台账、回复、去敏、接脑壳专线（来源/超时/审计）、语音转写（成功/超时/非零/没命令/下载失败都走回退/提示词跟着设置走）全过",
    );
  }
} catch (错误) {
  console.error(`飞书收自检失败：${错误?.stack ?? 错误}`);
  退出码 = 1;
}

process.exit(退出码);
