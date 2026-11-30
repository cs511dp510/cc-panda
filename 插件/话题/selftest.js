// 话题自检：用临时根和假能力，不碰项目里的数据。
// 正常：私聊送到（主对话忙就开分身）、收口写结论/派单/记决策/关分身。
// 托付：默认关走交流.发；开了走任务池；收不了才按开关退回消息；被拒都按预期。
// 坏样本：任务池.放 那段等于被去掉（永远抛错），第 2 条必须失败。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建话题, 读默认设置 } from "./核心.mjs";

// 默认值以 插件/话题/默认设置.json 为准，改那边测试要能跟着变（任务 0063 反向验证）。
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 基础设置 = 读默认设置(插件目录);

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生话题自检-"));

const 发出去的 = [];
const 开过的 = [];
const 关过的 = [];
const 交流发的 = [];
const 记忆写的 = [];
const 交接写的 = [];
const 给主人说的 = [];
const 分身归属 = new Map();
const 忙表 = new Map([["板块-乙", true]]);
const 放进池的 = [];
let 池行为 = null;
let 任务号 = 0;

function 等(条件, 毫秒 = 5000) {
  return new Promise((解决, 拒绝) => {
    const 开始 = Date.now();
    const 定时 = setInterval(() => {
      let 成立 = false;
      try {
        成立 = Boolean(条件());
      } catch {
        成立 = false;
      }
      if (成立) {
        clearInterval(定时);
        解决();
      } else if (Date.now() - 开始 > 毫秒) {
        clearInterval(定时);
        拒绝(new Error("等超时了"));
      }
    }, 10);
  });
}

const 能力表 = new Map([
  [
    "板块.找",
    async (参数) => {
      const 名字 = String(参数?.名字 ?? "").trim();
      return ["甲", "乙"].includes(名字) ? { 名字 } : null;
    },
  ],
  [
    "板块.对话编号",
    async (参数) => {
      const 名字 = String(参数?.名字 ?? "").trim();
      return { 名字, 对话编号: ["甲", "乙"].includes(名字) ? `板块-${名字}` : null };
    },
  ],
  ["板块.开场提示词", async (参数) => `开场-${参数?.名字}\n`],
  [
    "发动机.看对话",
    async (参数) => ({ 对话编号: 参数?.对话编号, 忙: 忙表.get(参数?.对话编号) === true }),
  ],
  [
    "发动机.开对话",
    async (参数) => {
      开过的.push(参数);
      const 名字 = String(参数?.名字 ?? "");
      const 编号 = `分身-${开过的.length}`;
      const 属于 = /^板块-(.+?)-话题-/.exec(名字)?.[1] ?? "";
      分身归属.set(编号, 属于);
      return { 对话编号: 编号, 记录文件: null };
    },
  ],
  [
    "发动机.发一句话",
    async (参数) => {
      发出去的.push(参数);
      const 文字 = String(参数?.文字 ?? "");
      const 对话编号 = String(参数?.对话编号 ?? "");
      const 话题编号 = /【话题 (会-[^ 】]+)/.exec(文字)?.[1];
      const 名字 = 对话编号.startsWith("板块-")
        ? 对话编号.slice("板块-".length)
        : 分身归属.get(对话编号);
      if (话题编号 && 名字 && /第 \d+ 轮/.test(文字) && !/要收口吗/.test(文字)) {
        setTimeout(() => {
          void 话题
            ?.说({
              话题编号,
              内容: `${名字}说了`,
              调用者: { 名字, 对话编号 },
            })
            .catch(() => {});
        }, 0);
      }
      return { 已收下: true, 对方忙: false };
    },
  ],
  [
    "发动机.关对话",
    async (参数) => {
      关过的.push(参数?.对话编号);
      return { 已关闭: true };
    },
  ],
  [
    "交流.发",
    async (参数) => {
      交流发的.push(参数);
      return { 消息编号: `消息-${交流发的.length}`, 结果: "已送达" };
    },
  ],
  [
    "任务池.放",
    async (参数) => {
      放进池的.push(参数);
      if (池行为) return 池行为(参数);
      if (!["锤子", "版本之子"].includes(参数?.给谁)) {
        return { 收了: false, 原因: `${参数?.给谁} 不在任务池的板块名单里` };
      }
      任务号 += 1;
      return { 收了: true, 编号: String(任务号).padStart(4, "0"), 状态: "待领" };
    },
  ],
  [
    "记忆.追加决策",
    async (参数) => {
      记忆写的.push(参数);
      return { 写好了: true };
    },
  ],
  [
    "记忆.读",
    async (参数) => ({
      板块: 参数?.板块,
      存在: true,
      内容: `# 私有记忆\n\n## §〇 当前交接\n\n旧交接-${参数?.板块}\n\n## §五 决策与坑\n\n旧坑\n`,
    }),
  ],
  [
    "记忆.写交接",
    async (参数) => {
      交接写的.push(参数);
      return { 写好了: true };
    },
  ],
  [
    "给主人.说",
    async (参数) => {
      给主人说的.push(参数);
      return { 编号: `给主人-自检-${给主人说的.length}`, 时间: new Date().toISOString() };
    },
  ],
]);

/** 在一个独立的小根里开个私聊、带托付收口，返回这次收口和这次用到的能力调用。 */
async function 收一个({ 配置 = {}, 池 = null, 无池 = false, 托付们 }) {
  const 场景根 = fs.mkdtempSync(path.join(根, "场景-"));
  const 前交流 = 交流发的.length;
  const 前进池 = 放进池的.length;
  池行为 = 池;
  const 场景话题 = 建话题({
    根: 场景根,
    基础设置,
    配置: { 话题: { 主持: "甲", 开会最多轮数: 1, ...配置 } },
    取能力: async (名) => {
      if (无池 && 名 === "任务池.放") throw new Error("找不到能力：任务池.放");
      if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
      return 能力表.get(名);
    },
    发事件: () => {},
  });
  try {
    const 说 = await 场景话题.说({
      给谁: "乙",
      内容: "这件事怎么办",
      调用者: { 名字: "甲" },
    });
    assert.equal(说.说了, true, JSON.stringify(说));
    const 收 = await 场景话题.收口({
      话题编号: 说.话题编号,
      结论: "就这么办",
      托付: 托付们,
      调用者: { 名字: "甲" },
    });
    return {
      话题编号: 说.话题编号,
      收,
      这次交流: 交流发的.slice(前交流),
      这次进池: 放进池的.slice(前进池),
    };
  } finally {
    池行为 = null;
    场景话题.清理();
  }
}

function 一托付(给谁 = "乙") {
  return { 给谁, 做什么: "把 A 做出来", 怎么算完: "跑通测试" };
}

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

let 退出码 = 0;
let 话题;

try {
  话题 = 建话题({
    根,
    基础设置,
    配置: { 话题: { 主持: "甲", 开会最多轮数: 1 } },
    取能力: async (名) => {
      if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
      return 能力表.get(名);
    },
    发事件: () => {},
  });

  // 1. 甲跟乙说话：乙的主对话在忙，应该开分身送过去。
  const 说 = await 话题.说({
    给谁: "乙",
    内容: "你那边有空吗",
    调用者: { 名字: "板块-甲", 对话编号: "板块-甲" },
  });
  assert.equal(说.说了, true, JSON.stringify(说));
  assert.deepEqual(说.送到, ["乙"], "应该送到乙");
  assert.ok(说.话题编号, "应该返回话题编号");

  assert.equal(开过的.length, 1, "乙的主对话在忙，应该开一个分身");
  assert.match(开过的[0].名字, /^板块-乙-话题-/, "分身名字要带板块和话题");
  assert.match(开过的[0].开场提示词, /开场-乙/, "分身开场要带板块的开场提示词");
  assert.match(开过的[0].开场提示词, /你那边有空吗/, "分身开场要带话题到目前的内容");
  assert.deepEqual(开过的[0].工具, ["read", "grep", "find", "ls", "说话"]);

  assert.equal(发出去的.length, 1);
  assert.equal(发出去的[0].对话编号, "分身-1", "应该发到分身，不发主对话");
  assert.match(发出去的[0].文字, /【话题 .+ · 甲说】你那边有空吗/);

  const 话题文件 = path.join(根, "共享", "话题", `${说.话题编号}.md`);
  const 第一版 = fs.readFileSync(话题文件, "utf8");
  assert.match(第一版, /^- 谁开的：甲$/m);
  assert.match(第一版, /^- 参与者：甲、乙$/m);
  assert.match(第一版, /^- 状态：进行中$/m);
  assert.match(第一版, /甲 · 你那边有空吗/);

  const 表 = JSON.parse(fs.readFileSync(path.join(根, "data", "插件", "话题", "话题表.json"), "utf8"));
  const 乙 = 表.话题们[说.话题编号].参与者.find((人) => 人.名字 === "乙");
  assert.equal(乙.座位, "分身-1");
  assert.equal(乙.是不是分身, true);

  // 2. 收口：结论写进文件，托付变派单，参与的板块各记一行决策，分身关掉。
  const 收 = await 话题.收口({
    话题编号: 说.话题编号,
    结论: "先按 A 做",
    托付: [{ 给谁: "乙", 做什么: "把 A 做出来", 怎么算完: "跑通测试" }],
    调用者: { 名字: "板块-甲", 对话编号: "板块-甲" },
  });
  assert.equal(收.收了, true, JSON.stringify(收));
  assert.equal(交流发的.length, 1, "一个托付应该变成一张派单");
  assert.equal(交流发的[0].对方, "乙");
  assert.equal(交流发的[0].类型, "派单");
  assert.equal(交流发的[0].照哪做, `见 共享/话题/${说.话题编号}.md`);
  assert.equal(交流发的[0].回一句, "做完回我");
  assert.equal(记忆写的.length, 2, "甲、乙各记一行决策");
  assert.deepEqual(关过的, ["分身-1"], "收口要把分身关掉");

  // 开关默认：不开任务池，走的还是交流.发；派单列表字段名不变。
  assert.equal(话题.设置.托付走任务池, false);
  assert.equal(话题.设置.进不了池就走消息, true);
  assert.deepEqual(收.派单, [{ 给谁: "乙", 消息编号: "消息-1", 结果: "已送达" }]);

  const 收口后 = fs.readFileSync(话题文件, "utf8");
  assert.match(收口后, /^- 状态：已收$/m);
  assert.match(收口后, /- 结论：先按 A 做/);

  // 不是开话题的人收不了。
  const 别人收 = await 话题.收口({
    话题编号: 说.话题编号,
    结论: "我来收",
    调用者: { 名字: "板块-乙" },
  });
  assert.equal(别人收.收了, false);

  // 3. 开会：甲主持、乙主对话在忙；叫两个人，一轮后到上限，没人收口就自动收。
  const 会 = await 话题.开会({
    种类: "小会",
    议题: "自检开个小会",
    叫谁: ["甲", "乙"],
    谁叫的: "自动",
    超时毫秒: 2000,
    收口超时毫秒: 300,
  });
  assert.ok(会.话题编号, JSON.stringify(会));
  const 会议文件 = path.join(根, "共享", "话题", `${会.话题编号}.md`);
  await 等(
    () => fs.existsSync(会议文件) && /^- 状态：已收$/m.test(fs.readFileSync(会议文件, "utf8")),
    10000,
  );

  const 会议文本 = fs.readFileSync(会议文件, "utf8");
  assert.match(会议文本, /到了轮数上限，自动结束/);
  assert.match(会议文本, /甲说了/);
  assert.match(会议文本, /乙说了/);
  assert.doesNotMatch(会议文本, /弃权/);

  const 会议记录 = fs.readFileSync(path.join(根, "共享", "最近定了什么.md"), "utf8");
  assert.match(会议记录, /小会/);
  assert.match(会议记录, /到了轮数上限，自动结束/);
  // 任务 0063：默认不写「发言要点」，但结论照旧。
  assert.equal(话题.设置.会议记录.带发言要点, false, "会议记录默认不该带发言要点");
  assert.doesNotMatch(会议记录, /发言要点：/, "默认不该把发言要点再拄一遍");
  assert.match(会议记录, /结论：/, "不带发言要点也要有结论");

  // 3b. 开关打开时，发言要点照旧写（不改旧行为）。
  const 开会根 = fs.mkdtempSync(path.join(根, "带要点-"));
  const 带要点话题 = 建话题({
    根: 开会根,
    基础设置,
    配置: { 话题: { 主持: "甲", 开会最多轮数: 1, 会议记录: { 带发言要点: true } } },
    取能力: async (名) => {
      // 这个实例自己回答，别串到主话题上去。
      if (名 === "发动机.发一句话") {
        return async (参数) => {
          const 文字 = String(参数?.文字 ?? "");
          const 编号 = /【话题 (会-[^ 】]+)/.exec(文字)?.[1];
          const 对话编号 = String(参数?.对话编号 ?? "");
          const 名字 = 对话编号.startsWith("板块-")
            ? 对话编号.slice("板块-".length)
            : 分身归属.get(对话编号);
          if (编号 && 名字 && /第 \d+ 轮/.test(文字) && !/要收口吗/.test(文字)) {
            setTimeout(() => {
              void 带要点话题
                ?.说({ 话题编号: 编号, 内容: `${名字}说了`, 调用者: { 名字, 对话编号 } })
                .catch(() => {});
            }, 0);
          }
          return { 已收下: true, 对方忙: false };
        };
      }
      if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
      return 能力表.get(名);
    },
    发事件: () => {},
  });
  try {
    assert.equal(带要点话题.设置.会议记录.带发言要点, true, "局部配置能打开开关");
    const 会2 = await 带要点话题.开会({
      种类: "小会",
      议题: "自检：开关打开带发言要点",
      叫谁: ["甲", "乙"],
      谁叫的: "自动",
      超时毫秒: 2000,
      收口超时毫秒: 300,
    });
    const 会议文件2 = path.join(开会根, "共享", "话题", `${会2.话题编号}.md`);
    await 等(
      () => fs.existsSync(会议文件2) && /^- 状态：已收$/m.test(fs.readFileSync(会议文件2, "utf8")),
      10000,
    );
    const 记录2 = fs.readFileSync(path.join(开会根, "共享", "最近定了什么.md"), "utf8");
    assert.match(记录2, /发言要点：/, "开关打开就该写发言要点");
    assert.match(记录2, /甲说了/);
  } finally {
    带要点话题.清理();
  }
  assert.equal(交接写的.length, 4, "两场开会各给两个参会板块留一行交接指针（2+2）");

  // 收过的话题不能再说话。
  const 再说话 = await 话题.说({
    话题编号: 说.话题编号,
    内容: "我还想补充",
    调用者: { 名字: "板块-乙", 对话编号: "板块-乙" },
  });
  const 被拒 = 再说话.说了 === false && /已经收/.test(String(再说话.结果));
  assert.equal(被拒, true, "收过的话题应该拒说话");

  // 2. 开关开着，任务池收了：调任务池.放，同一件事带话题编号和托付序号，列表里是 任务<编号>。
  const 池收 = await 收一个({
    配置: { 托付走任务池: true },
    池: () => {
      任务号 += 1;
      return { 收了: true, 编号: String(任务号).padStart(4, "0"), 状态: "待领" };
    },
    托付们: [一托付()],
  });
  assert.equal(池收.这次进池.length, 1, "开关开着应该调任务池.放");
  assert.equal(池收.这次交流.length, 0, "任务池收了就不该再发消息");
  const 放参数 = 池收.这次进池[0];
  assert.equal(放参数.谁派的, "甲");
  assert.equal(放参数.给谁, "乙");
  assert.equal(放参数.同一件事, `话题${池收.话题编号}-托付1`);
  assert.equal(放参数.现象, "把 A 做出来");
  assert.equal(放参数.照哪做, `见 共享/话题/${池收.话题编号}.md`);
  assert.equal(放参数.怎么验, "跑通测试");
  assert.equal(放参数.回一句, "做完回我");
  assert.equal(Object.hasOwn(放参数, "消息编号"), false, "不该传消息编号");
  assert.equal(Object.hasOwn(放参数, "正文"), false, "不传正文，让任务池自己拼");
  assert.match(池收.收.派单[0].任务编号, /^\d{4}$/);
  assert.equal(池收.收.派单[0].消息编号, `任务${池收.收.派单[0].任务编号}`);
  assert.equal(池收.收.派单[0].结果, "已送达");

  // 3. 收了:false（不在名单）+ 退回开关开着 → 这一项改用交流.发。
  const 退 = await 收一个({
    配置: { 托付走任务池: true },
    池: () => ({ 收了: false, 原因: "乙 不在任务池的板块名单里" }),
    托付们: [一托付()],
  });
  assert.equal(退.这次进池.length, 1);
  assert.equal(退.这次交流.length, 1, "任务池收不了要退回发消息");
  assert.equal(退.这次交流[0].对方, "乙");
  assert.equal(退.这次交流[0].照哪做, `见 共享/话题/${退.话题编号}.md`);
  assert.match(String(退.收.派单[0].消息编号), /^消息-\d+$/);

  // 3b. 收不了 + 退回开关关着 → 记「没进任务池」，不发消息。
  const 不退回 = await 收一个({
    配置: { 托付走任务池: true, 进不了池就走消息: false },
    池: () => ({ 收了: false, 原因: "任务池没开" }),
    托付们: [一托付()],
  });
  assert.equal(不退回.这次交流.length, 0);
  assert.deepEqual(不退回.收.派单, [{ 给谁: "乙", 结果: "没进任务池：任务池没开" }]);

  // 4. 被拒 → 记被拒，不退回去发消息。
  const 拒 = await 收一个({
    配置: { 托付走任务池: true },
    池: () => ({ 收了: false, 被拒: true, 原因: "派单缺：照哪做" }),
    托付们: [一托付()],
  });
  assert.equal(拒.这次交流.length, 0, "被拒不该再发消息");
  assert.deepEqual(拒.收.派单, [{ 给谁: "乙", 结果: "被拒：派单缺：照哪做" }]);

  // 5. 收口的建议走「给主人说」，不写待办板（任务 0080）：
  //    板有两处写入口是两行重复的根子；去掉自动那一处，再收一个内容相似的话题板上也必须一字不变。
  {
    const 建议根 = fs.mkdtempSync(path.join(根, "建议-"));
    const 待办文件 = path.join(建议根, "共享", "待办板.md");
    const 板原文 = "# 待办板\n\n- 已经有人在做的活\n";
    fs.mkdirSync(path.dirname(待办文件), { recursive: true });
    fs.writeFileSync(待办文件, 板原文, "utf8");
    const 给主人前 = 给主人说的.length;
    const 建 = (配置) =>
      建话题({
        根: 建议根,
        基础设置,
        配置: { 话题: { 主持: "甲", 开会最多轮数: 1, ...配置 } },
        取能力: async (名) => {
          if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
          return 能力表.get(名);
        },
        发事件: () => {},
      });

    const 建议话题 = 建();
    try {
      const 说1 = await 建议话题.说({
        给谁: "乙",
        内容: "有个问题",
        调用者: { 名字: "甲" },
      });
      const 收1 = await 建议话题.收口({
        话题编号: 说1.话题编号,
        结论: "先这样",
        建议: ["板上的事该由人写", "再收一次也不该重复"],
        调用者: { 名字: "甲" },
      });
      assert.equal(收1.收了, true, JSON.stringify(收1));
      assert.equal(
        fs.readFileSync(待办文件, "utf8"),
        板原文,
        "收口时建议不许再写待办板",
      );
      const 送1 = 给主人说的.slice(给主人前);
      assert.equal(送1.length, 2, "两条建议应该送成给主人两条");
      assert.equal(送1[0].种类, "要你定", "建议归「要你定」");
      assert.equal(送1[0].板块, "甲", "谁说的事就记谁");
      assert.match(送1[0].内容, /板上的事该由人写/);
      assert.equal(送1[0].内容, `话题 ${说1.话题编号} 的建议：板上的事该由人写`);
      assert.ok(
        收1.给主人的建议.every((项) => 项.送到 === true),
        JSON.stringify(收1.给主人的建议),
      );

      // 再收一个内容相似的话题：板还是一字不变（证根子断了，不只是这次没写）。
      const 说2 = await 建议话题.说({
        给谁: "乙",
        内容: "还是同一个问题",
        调用者: { 名字: "甲" },
      });
      await 建议话题.收口({
        话题编号: 说2.话题编号,
        结论: "一样",
        建议: ["板上的事该由人写"],
        调用者: { 名字: "甲" },
      });
      assert.equal(
        fs.readFileSync(待办文件, "utf8"),
        板原文,
        "第二个话题收口，待办板也必须一字不变",
      );
      assert.equal(给主人说的.length - 给主人前, 3, "相似的那条也要走给主人");
    } finally {
      建议话题.清理();
    }

    // 条数上限从设置来，不写死 3。
    const 限一个 = 建({ 建议最多几条: 2 });
    try {
      const 前 = 给主人说的.length;
      const 说3 = await 限一个.说({
        给谁: "乙",
        内容: "五条建议只要两条",
        调用者: { 名字: "甲" },
      });
      await 限一个.收口({
        话题编号: 说3.话题编号,
        结论: "限两条",
        建议: ["一", "二", "三", "四", "五"],
        调用者: { 名字: "甲" },
      });
      assert.equal(给主人说的.length - 前, 2, "建议最多几条设成 2，就只送两条");
      assert.equal(fs.readFileSync(待办文件, "utf8"), 板原文, "设了上限也不许碰待办板");
    } finally {
      限一个.清理();
    }
  }

  if (是坏样本) {
    // 坏样本：任务池.放 那段等于被去掉（永远抛错），第 2 条必须失败。
    try {
      const 坏 = await 收一个({
        配置: { 托付走任务池: true },
        池: () => {
          throw new Error("坏样本：任务池那段被去掉了");
        },
        托付们: [一托付()],
      });
      assert.equal(坏.这次进池.length, 1, "开关开着，这个托付该发给任务池");
      assert.equal(坏.收.派单[0].结果, "已送达");
      assert.match(String(坏.收.派单[0].消息编号), /^任务/);
      console.error("话题坏样本没被抓住：去掉调任务池.放 那段，第 2 条居然也过了");
      退出码 = 0;
    } catch {
      console.error("话题坏样本按预期失败：去掉调任务池.放 那段，第 2 条过不了");
      退出码 = 1;
    }
  } else {
    console.log(
      "话题自检通过：私聊送分身、收口派单记决策关分身、开会到上限自动收、托付默认走消息/开关后走任务池/收不了退回/被拒都对",
    );
  }
} catch (错误) {
  console.error(`话题自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  话题?.清理();
  if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 旧根;
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
