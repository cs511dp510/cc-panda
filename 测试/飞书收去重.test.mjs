// 飞书收的三样本事：去重（同进程 + 重启后）、回复回退（230011/231003 改发新消息）、类型归一。
// 全程假 SDK + 临时根，不连真飞书、不联网。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { 建飞书收, 读默认设置, 归一消息, 建去重, 建表情缓存 } from "../插件/飞书收/核心.mjs";

const 插件目录 = fileURLToPath(new URL("../插件/飞书收", import.meta.url));
const 基础设置 = 读默认设置(插件目录);

/** 假 SDK：记下 reply / create 调用；可以让 reply 按指定错误码失败。 */
function 造假SDK({ 回复错误码 = null, 回复抛普通错 = false, 加表情失败 = false, 删表情失败 = false } = {}) {
  const 记录 = {
    建连接次数: 0,
    关闭次数: 0,
    回复们: [],
    新消息们: [],
    连接们: [],
    加的表情们: [],
    删的表情们: [],
  };
  class Client {
    constructor(配置) {
      this.配置 = 配置;
      this.im = {
        v1: {
          message: {
            reply: async (参数) => {
              if (回复抛普通错) throw new Error("假回复失败");
              if (回复错误码) {
                const 错 = new Error(`reply failed, code: ${回复错误码}`);
                错.code = 回复错误码;
                throw 错;
              }
              记录.回复们.push(参数);
              return { code: 0, data: { message_id: "om_回了" } };
            },
            create: async (参数) => {
              记录.新消息们.push(参数);
              return { code: 0, data: { message_id: "om_新发的" } };
            },
            reaction: {
              create: async (参数) => {
                if (加表情失败) throw new Error("假加表情失败");
                记录.加的表情们.push(参数);
                return { code: 0, data: { reaction_id: `ri_${记录.加的表情们.length}` } };
              },
              delete: async (参数) => {
                if (删表情失败) throw new Error("假删表情失败");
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
      记录.建连接次数 += 1;
      this.参数 = 参数;
      记录.连接们.push(this);
    }
    start() {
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
  return fs.mkdtempSync(path.join(os.tmpdir(), "叹生飞书收去重测试-"));
}

function 写密钥(根) {
  const 文件 = path.join(根, "data/插件/发消息/飞书密钥.json");
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, JSON.stringify({ app_id: "cli_真", app_secret: "s" }), "utf8");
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

function 文本消息(message_id, 文字 = "在吗") {
  return {
    message: {
      chat_id: "oc_x",
      message_id,
      message_type: "text",
      content: JSON.stringify({ text: 文字 }),
    },
  };
}

test("同一条 message_id 来两次：台账只多 1 行，reply 只调 1 次", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();

  const 第一次 = await 收.处理消息(文本消息("om_dup2"));
  const 第二次 = await 收.处理消息(文本消息("om_dup2"));

  assert.equal(第一次.跳过, undefined, "第一条该处理");
  assert.equal(第二次.跳过, true, "第二条该跳过");
  assert.equal(读jsonl(根, "data/插件/飞书收/收到.jsonl").length, 1, "台账只多 1 行");
  assert.equal(记录.回复们.length, 1, "reply 只调 1 次");
});

test("模拟进程重启：新实例读同一个见过文件，同一条仍然跳过", async () => {
  const 根 = 新根();
  写密钥(根);
  const 甲 = 造假SDK();
  const 收甲 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK: 甲.SDK });
  await 收甲.起();
  await 收甲.处理消息(文本消息("om_重启"));
  收甲.停();

  // 见过文件确实落盘了
  const 见过文件 = path.join(根, "data/插件/飞书收/见过.json");
  assert.ok(fs.existsSync(见过文件), "见过.json 应落盘");
  assert.ok(fs.readFileSync(见过文件, "utf8").includes("om_重启"), "见过.json 里应记下这条");

  // 新实例（相当于重启后的叹生）
  const 乙 = 造假SDK();
  const 收乙 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK: 乙.SDK });
  await 收乙.起();
  const 结果 = await 收乙.处理消息(文本消息("om_重启"));

  assert.equal(结果.跳过, true, "重启后同一条还是要跳过");
  assert.equal(读jsonl(根, "data/插件/飞书收/收到.jsonl").length, 1, "台账还是 1 行");
  assert.equal(乙.记录.回复们.length, 0, "重启后不该再回一遍");
});

test("reply 抛 230011：自动改成发新消息，create 调 1 次、reply 失败被吞", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK({ 回复错误码: 230011 });
  const 日志们 = [];
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true },
    SDK,
    日志: (级别, 消息) => 日志们.push({ 级别, 消息 }),
  });
  await 收.起();

  const 结果 = await 收.处理消息(文本消息("om_撤回"));

  assert.equal(结果.回退, true, "应标记为回退");
  assert.equal(结果.回了, "om_新发的");
  assert.equal(记录.回复们.length, 0, "reply 失败没进成功表");
  assert.equal(记录.新消息们.length, 1, "create 应调 1 次");
  assert.equal(记录.新消息们[0].data.receive_id, "oc_x", "发到同一个 chat");
  assert.equal(记录.新消息们[0].data.msg_type, "text");
  assert.equal(JSON.parse(记录.新消息们[0].data.content).text, "收到，我在。");
  assert.ok(!日志们.some((条) => 条.级别 === "错误"), "回退成功不该记错误");
});

test("reply 抛 231003 也回退；别的错误码不回退、只记错", async () => {
  const 根 = 新根();
  写密钥(根);

  const 甲 = 造假SDK({ 回复错误码: 231003 });
  const 收甲 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK: 甲.SDK });
  await 收甲.起();
  const 结果甲 = await 收甲.处理消息(文本消息("om_找不到"));
  assert.equal(结果甲.回退, true);
  assert.equal(甲.记录.新消息们.length, 1);

  const 乙 = 造假SDK({ 回复错误码: 999999 });
  const 日志们 = [];
  const 收乙 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true },
    SDK: 乙.SDK,
    日志: (级别, 消息) => 日志们.push({ 级别, 消息 }),
  });
  await 收乙.起();
  const 结果乙 = await 收乙.处理消息(文本消息("om_别的错"));
  assert.equal(结果乙.回退, false, "别的错误码不该回退");
  assert.equal(乙.记录.新消息们.length, 0);
  assert.ok(日志们.some((条) => 条.级别 === "错误" && /回复失败/.test(条.消息)), "该记一条错误");
});

test("回复回退.开=false：230011 也不改发新消息", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK({ 回复错误码: 230011 });
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 回复回退: { 开: false } },
    SDK,
  });
  await 收.起();
  const 结果 = await 收.处理消息(文本消息("om_关回退"));
  assert.equal(结果.回退, false);
  assert.equal(记录.新消息们.length, 0, "开关关着就不该 create");
});

test("去重.开=false：同一条来两次，台账 2 行、reply 2 次（证明开关管事）", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 去重: { 开: false } },
    SDK,
  });
  await 收.起();
  await 收.处理消息(文本消息("om_不dedup"));
  const 第二次 = await 收.处理消息(文本消息("om_不dedup"));

  assert.equal(第二次.跳过, undefined, "关掉去重就该照旧处理");
  assert.equal(读jsonl(根, "data/插件/飞书收/收到.jsonl").length, 2);
  assert.equal(记录.回复们.length, 2);
});

test("去重文件只留最近 N 条：超了从最老的丢", async () => {
  const 根 = 新根();
  const 文件 = path.join(根, "data/插件/飞书收/见过.json");
  const 去重 = 建去重({ 文件, 最多记几条: 3 });
  for (const 编号 of ["m1", "m2", "m3", "m4", "m5"]) 去重.记下(编号);
  const 名单 = 去重.读();
  assert.deepEqual(名单, ["m3", "m4", "m5"], "只留最近 3 条");
  assert.equal(去重.查过("m1"), false);
  assert.equal(去重.查过("m5"), true);
});

test("各种消息类型都归一：摘要拿得到、不丢、message_id/chat_id 留着", async () => {
  const 情况们 = [
    {
      名: "text",
      消息: { message_id: "om_t", chat_id: "oc_1", message_type: "text", content: '{"text":"你好"}' },
      摘要含: "你好",
    },
    {
      名: "post",
      消息: {
        message_id: "om_p",
        chat_id: "oc_1",
        message_type: "post",
        content: JSON.stringify({
          title: "周报",
          content: [[{ tag: "text", text: "今天做了三件事" }, { tag: "img", image_key: "img_x" }]],
        }),
      },
      摘要含: "周报",
    },
    {
      名: "merge_forward",
      消息: {
        message_id: "om_f",
        chat_id: "oc_1",
        message_type: "merge_forward",
        content: JSON.stringify({
          title: "聊天记录",
          message_list: [
            { sender_name: "小王", message_type: "text", content: '{"text":"第一条"}' },
            { sender_name: "小李", message_type: "text", content: '{"text":"第二条"}' },
          ],
        }),
      },
      摘要含: "聊天记录",
    },
    {
      名: "share_chat",
      消息: {
        message_id: "om_c",
        chat_id: "oc_1",
        message_type: "share_chat",
        content: JSON.stringify({ chat_id: "oc_分享的群", chat_name: "研发群" }),
      },
      摘要含: "研发群",
    },
    {
      名: "interactive",
      消息: {
        message_id: "om_i",
        chat_id: "oc_1",
        message_type: "interactive",
        content: JSON.stringify({
          card: {
            header: { title: { tag: "plain_text", content: "审批提醒" } },
            elements: [{ tag: "div", text: { tag: "lark_md", content: "张三提交了申请" } }],
          },
        }),
      },
      摘要含: "审批提醒",
    },
    {
      名: "image",
      消息: {
        message_id: "om_img",
        chat_id: "oc_1",
        message_type: "image",
        content: JSON.stringify({ image_key: "img_key_1" }),
      },
      摘要含: "[图片]",
    },
  ];

  for (const 例 of 情况们) {
    const 归一 = 归一消息(例.消息, 120);
    assert.equal(归一.类型, 例.名, `${例.名} 的类型对`);
    assert.equal(归一.message_id, 例.消息.message_id, `${例.名} 的 message_id 不能丢`);
    assert.equal(归一.chat_id, "oc_1", `${例.名} 的 chat_id 不能丢`);
    assert.ok(归一.摘要.includes(例.摘要含), `${例.名} 的摘要应含「${例.摘要含}」，实际：${归一.摘要}`);
    assert.ok(归一.摘要.length > 0);
  }
});

test("归一后的摘要进台账：图片消息也有可读摘要", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();
  await 收.处理消息({
    message: {
      chat_id: "oc_x",
      message_id: "om_图",
      message_type: "image",
      content: JSON.stringify({ image_key: "k" }),
    },
  });
  const 台账 = 读jsonl(根, "data/插件/飞书收/收到.jsonl");
  assert.equal(台账.length, 1);
  assert.equal(台账[0].类型, "image");
  assert.equal(台账[0].文字摘要, "[图片]");
});

// —— 断了：主动 / 非主动要分清（版本之子体检按 主动=false 数次数）——

function 断了行们(根) {
  return 读jsonl(根, "data/插件/飞书收/日志.jsonl").filter((行) => 行.事件 === "断了");
}

test("收.停() 记的断了是主动断开：主动=true，类别写主动", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();
  收.停();

  const 断了 = 断了行们(根);
  assert.equal(断了.length, 1);
  assert.equal(断了[0].主动, true, "停() 是主动断开");
  assert.equal(断了[0].类别, "主动断开");
  assert.match(断了[0].原因, /主动断开/);
});

test("SDK 报重连（网络断）记的断了是非主动、原因是网络断开", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();
  记录.连接们[0].参数.onReconnecting();

  const 断了 = 断了行们(根);
  assert.equal(断了.length, 1);
  assert.equal(断了[0].主动, false, "重连不能算主动");
  assert.equal(断了[0].类别, "网络断开");
  assert.equal(断了[0].原因, "网络断开");
  assert.ok(断了[0].时间);
});

test("服务端关闭 / 重连用尽：类别写准，且都不是主动", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();

  const 参数 = 记录.连接们[0].参数;
  参数.onError(new Error("server closed connection, code=1006"));
  参数.onReconnected(); // 重连成功后又被 SDK 判成放弃：这时该记「重连用尽」
  参数.onError(new Error("reconnect attempts exhausted, giving up"));

  const 断了 = 断了行们(根);
  assert.equal(断了.length, 2);
  assert.equal(断了[0].类别, "服务端关闭");
  assert.match(断了[0].原因, /服务端关闭/);
  assert.ok(断了[0].原因.includes("1006"), "原因要带上实际情况");
  assert.equal(断了[0].主动, false);
  assert.equal(断了[1].类别, "重连用尽");
  assert.match(断了[1].原因, /重连用尽/);
  assert.equal(断了[1].主动, false);
});

test("认不出来的错误也不写成主动断开", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();
  记录.连接们[0].参数.onError(new Error("莫名其妙挂了"));

  const 断了 = 断了行们(根);
  assert.equal(断了.length, 1);
  assert.equal(断了[0].主动, false);
  assert.equal(断了[0].类别, "连接异常");
  assert.ok(断了[0].原因.includes("莫名其妙挂了"), "认不出来也要带原文");
});

// —— 表情回应：收到挂 Typing；答完摘 Typing，成功挂 DONE、失败挂 CrossMark 并常驻不摘 ——

test("成功：挂 Typing → 摘 Typing → 挂 DONE；DONE 不删、也不进缓存", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();

  const 结果 = await 收.处理消息(文本消息("om_表情好"));

  assert.equal(结果.成功, true);
  assert.equal(记录.加的表情们.length, 2, "挂过 Typing 和 DONE 两个");
  assert.equal(记录.加的表情们[0].data.reaction_type.emoji_type, "Typing");
  assert.equal(记录.加的表情们[0].path.message_id, "om_表情好");
  assert.equal(记录.加的表情们[1].data.reaction_type.emoji_type, "DONE", "成功挂 DONE");
  assert.equal(记录.加的表情们[1].path.message_id, "om_表情好", "DONE 挂在用户那条消息上");
  assert.equal(记录.删的表情们.length, 1, "只摘 Typing");
  assert.equal(记录.删的表情们[0].path.reaction_id, "ri_1", "删要用加的时候拿到的 reaction_id");
  assert.equal(记录.删的表情们[0].path.message_id, "om_表情好");
  assert.ok(
    !记录.删的表情们.some((参) => 参.path.reaction_id === "ri_2"),
    "DONE 挂上就不许删",
  );
  assert.equal(收.表情缓存.条数, 0, "DONE 不进缓存（它不摘，记了只占位置）");
});

test("失败：挂 Typing → 摘 Typing → 挂 CrossMark；CrossMark 也不删、不进缓存", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK({ 回复抛普通错: true });
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();

  const 结果 = await 收.处理消息(文本消息("om_表情坏"));

  assert.equal(结果.成功, false);
  assert.equal(记录.删的表情们.length, 1, "失败的 Typing 也要摘");
  assert.equal(记录.加的表情们.length, 2);
  assert.equal(记录.加的表情们[1].data.reaction_type.emoji_type, "CrossMark", "失败换 CrossMark");
  assert.equal(记录.加的表情们[1].path.message_id, "om_表情坏");
  assert.ok(
    !记录.删的表情们.some((参) => 参.path.reaction_id === "ri_2"),
    "常驻的 CrossMark 挂上就不许删",
  );
  assert.equal(收.表情缓存.条数, 0, "CrossMark 也不进缓存");
});

test("常驻=false：回到旧行为（成功不挂 DONE、答完 Typing 摘掉；失败 CrossMark 记缓存）", async () => {
  // 成功：只有 Typing，加了又删，什么都不留
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 表情回应: { 常驻: false } },
    SDK,
  });
  await 收.起();
  await 收.处理消息(文本消息("om_旧好"));
  assert.deepEqual(
    记录.加的表情们.map((参) => 参.data.reaction_type.emoji_type),
    ["Typing"],
    "旧行为：成功不另挂",
  );
  assert.equal(记录.删的表情们.length, 1, "旧行为：答完 Typing 摘掉");
  assert.equal(收.表情缓存.条数, 0);

  // 失败：Typing 摘掉、挂 CrossMark，且旧行为下它记在缓存里（等以后摘）
  const 根2 = 新根();
  写密钥(根2);
  const 乙 = 造假SDK({ 回复抛普通错: true });
  const 收乙 = 建飞书收({
    根: 根2,
    基础设置: { ...基础设置, 开: true, 表情回应: { 常驻: false } },
    SDK: 乙.SDK,
  });
  await 收乙.起();
  await 收乙.处理消息(文本消息("om_旧坏"));
  assert.deepEqual(
    乙.记录.加的表情们.map((参) => 参.data.reaction_type.emoji_type),
    ["Typing", "CrossMark"],
  );
  assert.equal(乙.记录.删的表情们.length, 1, "旧行为：Typing 也摘掉");
  assert.equal(收乙.表情缓存.取("om_旧坏"), "ri_2", "旧行为：失败表情照旧记缓存");
});

test("表情回应.开=false：一个表情都不挂、也不删", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 表情回应: { 开: false } },
    SDK,
  });
  await 收.起();
  await 收.处理消息(文本消息("om_不表情"));

  assert.equal(记录.加的表情们.length, 0);
  assert.equal(记录.删的表情们.length, 0);
  assert.equal(记录.回复们.length, 1, "关表情不影响到回话");
});

test("加表情失败 / 删表情失败都不吞整条消息：台账照记、回话照回、日志.jsonl 留一行", async () => {
  const 根 = 新根();
  写密钥(根);

  const 甲 = 造假SDK({ 加表情失败: true });
  const 收甲 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK: 甲.SDK });
  await 收甲.起();
  const 结果甲 = await 收甲.处理消息(文本消息("om_加挂"));
  assert.equal(结果甲.记了, true, "加表情失败不许影响记台账");
  assert.equal(甲.记录.回复们.length, 1, "加表情失败也照常回话");
  assert.equal(读jsonl(根, "data/插件/飞书收/收到.jsonl").length, 1);
  const 表情失败行 = 读jsonl(根, "data/插件/飞书收/日志.jsonl").filter((行) => 行.事件 === "表情失败");
  assert.equal(表情失败行.length, 2, "Typing 和 DONE 都加失败了，各留一行");
  assert.ok(表情失败行.every((行) => 行.操作 === "加"));
  assert.deepEqual(
    表情失败行.map((行) => 行.表情),
    ["Typing", "DONE"],
    "先 Typing 后 DONE，失败都留了痕",
  );

  // 删失败：加成功、删抛错 → 消息照样算处理完，只在日志里记一行删失败。
  const 根2 = 新根();
  写密钥(根2);
  const 乙 = 造假SDK({ 删表情失败: true });
  const 收乙 = 建飞书收({ 根: 根2, 基础设置: { ...基础设置, 开: true }, SDK: 乙.SDK });
  await 收乙.起();
  const 结果乙 = await 收乙.处理消息(文本消息("om_删挂"));
  assert.equal(结果乙.成功, true, "删表情失败不影响这条消息算成功");
  assert.equal(乙.记录.加的表情们.length, 2, "Typing + DONE");
  const 删失败行 = 读jsonl(根2, "data/插件/飞书收/日志.jsonl").filter((行) => 行.事件 === "表情失败");
  assert.equal(删失败行.length, 1);
  assert.equal(删失败行[0].操作, "删");
});

test("表情缓存上限可调：超了先丢最老的", () => {
  const 缓存 = 建表情缓存({ 最多记几条: 3 });
  缓存.记("m1", "r1");
  缓存.记("m2", "r2");
  缓存.记("m3", "r3");
  缓存.记("m4", "r4");
  assert.equal(缓存.条数, 3);
  assert.equal(缓存.取("m1"), null, "最老的被丢掉了");
  assert.equal(缓存.取("m4"), "r4");
  assert.equal(缓存.取("m3"), "r3");
});

// —— 对照验收方扫的三个点自查 ——

test("验收点1：重复消息被去重跳过时，一个表情接口都不调、台账不增", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK });
  await 收.起();

  await 收.处理消息(文本消息("om_去重再看"));
  const 第一次加 = 记录.加的表情们.length;
  const 第一次删 = 记录.删的表情们.length;
  assert.equal(第一次加, 2, "第一条要挂 Typing + DONE");

  const 第二次 = await 收.处理消息(文本消息("om_去重再看"));
  assert.equal(第二次.跳过, true);
  assert.equal(记录.加的表情们.length, 第一次加, "跳过的那条不许再挂表情");
  assert.equal(记录.删的表情们.length, 第一次删, "跳过的那条也不许删表情");
  assert.equal(读jsonl(根, "data/插件/飞书收/收到.jsonl").length, 1, "跳过的不许记台账");
});

test("验收点2：删完（成功/失败都）从 message_id→reaction_id 表里去掉", async () => {
  // 成功删
  const 根 = 新根();
  写密钥(根);
  const 甲 = 造假SDK();
  const 收甲 = 建飞书收({ 根, 基础设置: { ...基础设置, 开: true }, SDK: 甲.SDK });
  await 收甲.起();
  await 收甲.处理消息(文本消息("om_删成功"));
  assert.equal(收甲.表情缓存.条数, 0, "删成功后缓存里不许留");
  assert.equal(收甲.表情缓存.取("om_删成功"), null);

  // 删失败也清掉（不留「只加不删」的旧条目）
  const 根2 = 新根();
  写密钥(根2);
  const 乙 = 造假SDK({ 删表情失败: true });
  const 收乙 = 建飞书收({ 根: 根2, 基础设置: { ...基础设置, 开: true }, SDK: 乙.SDK });
  await 收乙.起();
  await 收乙.处理消息(文本消息("om_删失败"));
  assert.equal(收乙.表情缓存.条数, 0, "删失败也要把表里那条清掉");

  // 失败换 CrossMark：常驻时（默认）它挂在消息上不摘，所以缓存里不留它
  const 根3 = 新根();
  写密钥(根3);
  const 丙 = 造假SDK({ 回复抛普通错: true });
  const 收丙 = 建飞书收({ 根: 根3, 基础设置: { ...基础设置, 开: true }, SDK: 丙.SDK });
  await 收丙.起();
  await 收丙.处理消息(文本消息("om_留叉"));
  assert.equal(收丙.表情缓存.条数, 0, "常驻的 CrossMark 不摘，缓存里不许留");

  // 常驻关着（旧行为）：表里只留 CrossMark 那一条
  const 根4 = 新根();
  写密钥(根4);
  const 丁 = 造假SDK({ 回复抛普通错: true });
  const 收丁 = 建飞书收({
    根: 根4,
    基础设置: { ...基础设置, 开: true, 表情回应: { 常驻: false } },
    SDK: 丁.SDK,
  });
  await 收丁.起();
  await 收丁.处理消息(文本消息("om_旧留叉"));
  assert.equal(收丁.表情缓存.条数, 1, "旧行为：只该留 CrossMark 那一条");
  assert.equal(收丁.表情缓存.取("om_旧留叉"), "ri_2", "留的是 CrossMark 的 reaction_id");
});

test("验收点3：表情回应.开=false 时两个接口调用次数都是 0（不是挂了再删）", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 表情回应: { 开: false } },
    SDK,
  });
  await 收.起();
  await 收.处理消息(文本消息("om_关表情"));
  assert.equal(记录.加的表情们.length, 0, "关着就一次都不调 create");
  assert.equal(记录.删的表情们.length, 0, "关着就一次都不调 delete");
  assert.equal(收.表情缓存.条数, 0, "关着也不该往缓存里塞");
});

test("去重关着又被重复投递：Typing 每轮都摘干净，不留一堆永消不掉的 Typing", async () => {
  const 根 = 新根();
  写密钥(根);
  const { SDK, 记录 } = 造假SDK();
  const 收 = 建飞书收({
    根,
    基础设置: { ...基础设置, 开: true, 去重: { 开: false } },
    SDK,
  });
  await 收.起();
  await 收.处理消息(文本消息("om_重复投"));
  await 收.处理消息(文本消息("om_重复投"));
  assert.deepEqual(
    记录.加的表情们.map((参) => 参.data.reaction_type.emoji_type),
    ["Typing", "DONE", "Typing", "DONE"],
    "两轮各挂 Typing + DONE",
  );
  assert.deepEqual(
    记录.删的表情们.map((参) => 参.path.reaction_id),
    ["ri_1", "ri_3"],
    "两个 Typing 都删干净（DONE 是 ri_2 / ri_4，不删）",
  );
  assert.equal(收.表情缓存.条数, 0, "最后缓存也是空的");
});

test("只覆盖 表情回应.开 一个子键时，表情名和上限仍取默认（别一起弄丢）", () => {
  const 收 = 建飞书收({ 根: 新根(), 基础设置: { ...基础设置, 表情回应: { 开: false } } });
  const 设置值 = 收.设置().表情回应;
  assert.equal(设置值.开, false, "覆盖的那个子键生效");
  assert.equal(设置值.常驻, true, "没覆盖的常驻照默认（开）");
  assert.equal(设置值.收到表情, "Typing", "没覆盖的照默认");
  assert.equal(设置值.成功表情, "DONE");
  assert.equal(设置值.失败表情, "CrossMark");
  assert.equal(设置值.最多记几条, 1024);
});
