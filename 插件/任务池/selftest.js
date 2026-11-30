// 任务池自检：用临时目录，真写文件、真改状态、真走一遍回执和防重复。
// 还验「进池就叫醒」：闲着叫、忙着按开关办、关掉不叫、窗口内多张合并成一条。
// 新增：四样拼正文、同一件事、额度停、状态变了事件、没消息编号直接通知派单人、新单事件。
// 再加：撤了真撤（排队拿掉 / 插话叫停 / 出错不挡改）、同一件事张数（提醒 / 拒绝 / 关）。
// 再补：列的「编号」「详细」两个参数（详细多正文、最后动静时间、备注们）。
// 又补：提醒记账和上限——同一张单提醒到第 4 次不再发、间隔不够不发、关掉限制后照发。
// 再补：读紧急回答——「不紧急」「不急」「普通」都算普通，只有「紧急」才算紧急。
// 坏样本：把提醒闸门那一段拿掉，第 21 条提醒上限检查必须失败，程序退出非 0。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { 建任务池, 读紧急回答 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 临时根们 = [];

let 退出码 = 0;

function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生任务池自检-"));
  临时根们.push(根);
  return 根;
}

/** 造一个池子；发动机、交流都用假的，不开真对话。 */
function 造池({
  建 = 建任务池,
  配置 = {},
  忙 = false,
  排队 = null,
  看排队报错 = false,
  根 = 造根(),
  板块们 = ["脑壳", "锤子"],
  发事件: 发事件替身,
} = {}) {
  const 回执们 = [];
  const 提醒们 = [];
  const 事件们 = [];
  const 看排队们 = [];
  const 清排队们 = [];
  const 池 = 建({
    根,
    插件目录,
    配置: {
      任务池: {
        判紧急: false,
        空位提醒: false,
        自动回执: true,
        提醒合并毫秒: 20,
        ...配置,
      },
    },
    取能力: async (名) => {
      if (名 === "交流.发") {
        return async (参数) => {
          回执们.push(参数);
          return { 消息编号: "自检回执-1", 结果: "已送达" };
        };
      }
      if (名 === "发动机.发一句话") {
        return async (参数) => {
          提醒们.push(参数);
          return { 发了: true };
        };
      }
      if (名 === "发动机.看排队") {
        return async (参数 = {}) => {
          看排队们.push(参数);
          if (看排队报错) throw new Error("看排队坏了");
          return 排队 ?? { 忙, 插话: [], 排队: [] };
        };
      }
      if (名 === "发动机.清排队") {
        return async (参数 = {}) => {
          清排队们.push(参数);
          return { 清了: true };
        };
      }
      if (名 === "板块.对话编号") {
        return async ({ 名字 } = {}) => ({
          名字,
          对话编号: 板块们.includes(名字) ? `板块-${名字}` : null,
        });
      }
      return null;
    },
    发事件:
      发事件替身 ??
      ((名, 数据) => {
        事件们.push({ 名, 数据 });
      }),
  });
  return { 池, 回执们, 提醒们, 事件们, 根, 看排队们, 清排队们 };
}

function 歇(毫秒) {
  return new Promise((好) => setTimeout(好, 毫秒));
}

async function 等条件(条件, 毫秒, 说明) {
  const 开始 = Date.now();
  while (!条件()) {
    if (Date.now() - 开始 > 毫秒) throw new Error(`等超时：${说明}`);
    await 歇(10);
  }
}

function 读单文件(根, 编号) {
  return fs.readFileSync(path.join(根, "共享", "任务池", `${编号}.md`), "utf8");
}

/** 原来的那套：建单、列单、领任务、完成发回执、销账后不重复发。 */
async function 原有用例() {
  const { 池, 回执们, 根 } = 造池({ 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 池.放({
      消息编号: "自检消息-1",
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：按钮坏了\n照哪做：修一下\n怎么验：点一下\n回一句：修好了",
    });
    assert.equal(进.编号, "0001");
    assert.equal(进.状态, "待领");
    assert.equal(进.警告, undefined, "传了「正文」就不该有警告");
    assert.ok(fs.existsSync(path.join(根, 进.文件)), "单子文件应该真的建出来");
    const 建好 = 读单文件(根, "0001");
    assert.match(建好, /- 状态: 待领/);
    assert.match(建好, /- 消息编号: 自检消息-1/);
    assert.match(建好, /- 紧急: 没判/);
    assert.ok(
      建好.includes("现象：按钮坏了\n照哪做：修一下\n怎么验：点一下\n回一句：修好了"),
      "传了「正文」要原样用，不拼不改",
    );

    const 列 = 池.列({});
    assert.equal(列.length, 1);
    assert.equal(列[0].编号, "0001");
    assert.match(列[0].摘要, /按钮坏了/);

    const 领 = await 池.改({ 编号: "0001", 状态: "在做", 谁: "锤子" });
    assert.equal(领.状态, "在做");
    assert.equal(领.谁在做, "锤子");
    assert.equal(回执们.length, 0, "领任务不该发回执");

    const 完 = await 池.改({ 编号: "0001", 状态: "完成", 备注: "修好了", 谁: "锤子" });
    assert.equal(完.状态, "完成");
    assert.equal(回执们.length, 1, "改成完成应该发一条回执");
    assert.equal(回执们[0].对方, "脑壳");
    assert.equal(回执们[0].类型, "回执");
    assert.equal(回执们[0].回的是, "自检消息-1");
    assert.equal(回执们[0].调用者.名字, "锤子");
    assert.match(读单文件(根, "0001"), /回执已发/);

    // 模拟交流把这张单销账；再改一次完成，不许重复发。
    const 台账 = path.join(根, "共享", "台账", "消息.jsonl");
    fs.mkdirSync(path.dirname(台账), { recursive: true });
    fs.writeFileSync(
      台账,
      `${JSON.stringify({ 编号: "自检消息-1", 动作: "销账" })}\n`,
      "utf8",
    );
    const 再改 = await 池.改({ 编号: "0001", 状态: "完成", 备注: "又点了一次", 谁: "锤子" });
    assert.equal(再改.回执.发了, false);
    assert.equal(回执们.length, 1, "销账以后不该重复发回执");
    assert.match(读单文件(根, "0001"), /已经销账/);
  } finally {
    池.关();
  }
}

/** 第 1 条：板块闲、没有在做，放一张就该叫一声。 */
async function 查闲着会叫(建池函数 = 建任务池) {
  const { 池, 提醒们 } = 造池({ 建: 建池函数 });
  try {
    const 进 = await 池.放({
      消息编号: "叫醒-1",
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：闲着也该被叫\n照哪做：看一眼任务池",
    });
    await 等条件(() => 提醒们.length > 0, 2000, "闲着放单应该收到一条提醒");
    assert.equal(提醒们.length, 1, `闲着只该叫一条，实际：${提醒们.length}`);
    assert.equal(提醒们[0].对话编号, "板块-锤子");
    assert.ok(提醒们[0].文字.includes(进.编号), "提醒里要有新单编号");
    assert.match(提醒们[0].文字, /任务池来了新单/u);
    assert.ok(!("方式" in 提醒们[0]), "闲着不该带方式");
  } finally {
    池.关();
  }
}

/** 第 2 条：忙着、忙时提醒方式是不发，就别叫。 */
async function 查忙着不发() {
  const { 池, 提醒们 } = 造池({ 忙: true, 配置: { 忙时提醒方式: "不发" } });
  try {
    await 池.放({
      消息编号: "叫醒-2",
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：忙着就别叫",
    });
    await 歇(300);
    assert.equal(提醒们.length, 0, "忙且 不发 就不该叫");
  } finally {
    池.关();
  }
}

/** 第 5 条：3000 毫秒内连放三张，只叫一条，写「3 张」。 */
async function 查合并() {
  const { 池, 提醒们 } = 造池({ 配置: { 提醒合并毫秒: 3000 } });
  try {
    await 池.放({ 消息编号: "叫醒-5甲", 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：甲" });
    await 池.放({ 消息编号: "叫醒-5乙", 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：乙" });
    await 池.放({ 消息编号: "叫醒-5丙", 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：丙" });
    await 等条件(() => 提醒们.length > 0, 4000, "三张合并后应该收到一条");
    await 歇(300);
    assert.equal(提醒们.length, 1, `三张只该叫一条，实际：${提醒们.length}`);
    assert.match(提醒们[0].文字, /任务池有 3 张待领/u);
  } finally {
    池.关();
  }
}

/** 第 6 条：不传「正文」，用四样拼；缺件、超长按开关办。 */
async function 查四样拼正文() {
  const { 池, 根 } = 造池({ 配置: { 进池就叫醒: false } });
  try {
    const 全 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      现象: "按钮坏了",
      照哪做: "修一下",
      怎么验: "点一下",
      回一句: "修好了",
    });
    assert.equal(全.收了, true);
    assert.equal(全.警告, undefined, "四样都全不该有警告");
    assert.ok(
      读单文件(根, 全.编号).includes(
        "现象：按钮坏了\n照哪做：修一下\n怎么验：点一下\n回一句：修好了",
      ),
      "四样要拼成四行正文",
    );

    const 缺 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      现象: "少一件",
      照哪做: "照做",
      回一句: "回",
    });
    assert.equal(缺.收了, true, "缺件但开关是「提醒」，照样收");
    assert.match(缺.警告, /怎么验/u, "缺件要有警告");
    assert.ok(读单文件(根, 缺.编号).includes("怎么验：（没写）"), "缺的那件写「（没写）」");

    const 长 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      现象: "长".repeat(210),
      照哪做: "照做",
      怎么验: "验",
      回一句: "回",
    });
    assert.equal(长.收了, true);
    assert.match(长.警告, /超过 200 字/u, "超长要警告");

    const 拒池 = 造池({ 配置: { 进池就叫醒: false, 四件事不全: "拒绝" } });
    try {
      const 拒 = await 拒池.池.放({ 谁派的: "脑壳", 给谁: "锤子", 现象: "只写了一件" });
      assert.equal(拒.收了, false);
      assert.equal(拒.被拒, true);
      const 目录 = path.join(拒池.根, "共享", "任务池");
      const 单们 = fs.existsSync(目录)
        ? fs.readdirSync(目录).filter((名) => /^\d+\.md$/u.test(名))
        : [];
      assert.equal(单们.length, 0, "拒绝时不该建单");
    } finally {
      拒池.池.关();
    }
  } finally {
    池.关();
  }
}

/** 第 7 条：同一件事写进单子文件和「列」。 */
async function 查同一件事() {
  const { 池, 根 } = 造池({ 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      同一件事: "整理按钮",
      正文: "现象：按钮坏了",
    });
    assert.match(读单文件(根, 进.编号), /- 同一件事: 整理按钮/);
    const 列 = 池.列({});
    assert.equal(列[0].同一件事, "整理按钮");
  } finally {
    池.关();
  }
}

/** 第 8 条：总钟写了「余额停」就不收；关掉开关照常收。 */
async function 查额度停了不收() {
  const 根 = 造根();
  const 停文件 = path.join(根, "data", "插件", "总钟", "余额停");
  fs.mkdirSync(path.dirname(停文件), { recursive: true });
  fs.writeFileSync(停文件, "", "utf8");

  const 停 = 造池({ 根, 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 停.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：不该收" });
    assert.equal(进.收了, false);
    assert.equal(进.原因, "额度用完，先停");
    const 目录 = path.join(根, "共享", "任务池");
    const 单们 = fs.existsSync(目录)
      ? fs.readdirSync(目录).filter((名) => /^\d+\.md$/u.test(名))
      : [];
    assert.equal(单们.length, 0, "额度停着不该建单");
  } finally {
    停.池.关();
  }

  const 开 = 造池({ 根, 配置: { 进池就叫醒: false, 额度用完不收单: false } });
  try {
    const 进 = await 开.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：照常收" });
    assert.equal(进.收了, true, "关掉「额度用完不收单」就该照常收");
  } finally {
    开.池.关();
  }
}

/** 第 9 条：改状态发一次「任务池.状态变了」；关掉开关就不发。 */
async function 查状态变了事件(建池函数 = 建任务池) {
  const { 池, 事件们 } = 造池({ 建: 建池函数, 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：事件" });
    await 池.改({ 编号: 进.编号, 状态: "完成", 谁: "锤子", 备注: "做完了" });
    const 状态事件们 = 事件们.filter((项) => 项.名 === "任务池.状态变了");
    assert.equal(状态事件们.length, 1, "改状态应该发一次事件");
    const 数据 = 状态事件们[0].数据;
    assert.equal(数据.编号, 进.编号);
    assert.equal(数据.旧状态, "待领");
    assert.equal(数据.状态, "完成");
    assert.equal(数据.谁, "锤子");
    assert.equal(数据.备注, "做完了");
  } finally {
    池.关();
  }

  const 关池 = 造池({ 配置: { 进池就叫醒: false, 发状态变了事件: false } });
  try {
    const 进 = await 关池.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：不发事件" });
    await 关池.池.改({ 编号: 进.编号, 状态: "完成", 谁: "锤子" });
    assert.equal(
      关池.事件们.filter((项) => 项.名 === "任务池.状态变了").length,
      0,
      "关掉开关就不该发事件",
    );
  } finally {
    关池.池.关();
  }
}

/** 第 10 条：没消息编号的单到了终态，直接通知派单人；不发/不是板块就不发。 */
async function 查没编号通知派单人() {
  const { 池, 提醒们, 回执们, 根 } = 造池({ 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：没编号" });
    const 改 = await 池.改({ 编号: 进.编号, 状态: "完成", 谁: "锤子", 备注: "做完了" });
    assert.equal(改.回执.发了, true);
    assert.equal(回执们.length, 0, "没消息编号不该走交流.发");
    assert.equal(提醒们.length, 1, "应该直接通知派单人一次");
    assert.equal(提醒们[0].对话编号, "板块-脑壳");
    assert.equal(提醒们[0].方式, "排队");
    assert.equal(
      提醒们[0].文字,
      `任务池：${进.编号} 完成（锤子）：做完了。单子在 共享/任务池/${进.编号}.md`,
    );
    assert.match(读单文件(根, 进.编号), /已通知派单人/u);
  } finally {
    池.关();
  }

  const 不发池 = 造池({ 配置: { 进池就叫醒: false, 通知方式: "不发" } });
  try {
    const 进 = await 不发池.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：不发" });
    await 不发池.池.改({ 编号: 进.编号, 状态: "完成", 谁: "锤子" });
    assert.equal(不发池.提醒们.length, 0, "通知方式是「不发」就不发");
  } finally {
    不发池.池.关();
  }

  const 未知池 = 造池({ 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 未知池.池.放({ 谁派的: "验收", 给谁: "锤子", 正文: "现象：不是板块" });
    await 未知池.池.改({ 编号: 进.编号, 状态: "完成", 谁: "锤子" });
    assert.equal(未知池.提醒们.length, 0, "派单人不是板块就不发");
    assert.match(读单文件(未知池.根, 进.编号), /没通知：/u);
  } finally {
    未知池.池.关();
  }
}

/** 第 11 条：有消息编号的单仍旧走交流.发，不额外通知。 */
async function 查有编号不重复通知() {
  const { 池, 提醒们, 回执们 } = 造池({ 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 池.放({
      消息编号: "有号-1",
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：有编号",
    });
    await 池.改({ 编号: 进.编号, 状态: "完成", 谁: "锤子", 备注: "做完了" });
    assert.equal(回执们.length, 1, "有消息编号仍要走交流.发");
    assert.equal(提醒们.length, 0, "有消息编号不该再额外通知");
  } finally {
    池.关();
  }
}

/** 第 12 条：建好单子发一次「任务池.新单」，数据照单子文件；关掉开关就不发。 */
async function 查新单事件(建池函数 = 建任务池) {
  const { 池, 事件们 } = 造池({ 建: 建池函数, 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 池.放({
      消息编号: "新单-1",
      谁派的: "脑壳",
      给谁: "锤子",
      同一件事: "整理按钮",
      正文: "现象：按钮坏了",
    });
    assert.equal(进.收了, true);
    const 新单们 = 事件们.filter((项) => 项.名 === "任务池.新单");
    assert.equal(新单们.length, 1, "建一张单应该发一次 任务池.新单");
    const 数据 = 新单们[0].数据;
    assert.equal(数据.编号, 进.编号);
    assert.equal(数据.消息编号, "新单-1");
    assert.equal(数据.谁派的, "脑壳");
    assert.equal(数据.给谁, "锤子");
    assert.equal(数据.同一件事, "整理按钮");
    assert.equal(数据.正文, "现象：按钮坏了");
    assert.ok(!("紧急" in 数据), "新单事件在判紧急之前发，不该带紧急");
  } finally {
    池.关();
  }

  const 关池 = 造池({ 配置: { 进池就叫醒: false, 发新单事件: false } });
  try {
    await 关池.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：不发新单事件" });
    assert.equal(
      关池.事件们.filter((项) => 项.名 === "任务池.新单").length,
      0,
      "关掉「发新单事件」就不该发",
    );
  } finally {
    关池.池.关();
  }
}

/** 第 13 条：额度停不收单，也不发新单事件；发事件抛错也不能挡住建单。 */
async function 查新单事件兜底() {
  const 根 = 造根();
  const 停文件 = path.join(根, "data", "插件", "总钟", "余额停");
  fs.mkdirSync(path.dirname(停文件), { recursive: true });
  fs.writeFileSync(停文件, "", "utf8");

  const 停 = 造池({ 根, 配置: { 进池就叫醒: false } });
  try {
    const 进 = await 停.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：额度停了" });
    assert.equal(进.收了, false);
    assert.equal(
      停.事件们.filter((项) => 项.名 === "任务池.新单").length,
      0,
      "不收单就不该发新单事件",
    );
  } finally {
    停.池.关();
  }

  const 坏 = 造池({
    配置: { 进池就叫醒: false },
    发事件: () => {
      throw new Error("故意发不出去");
    },
  });
  try {
    const 进 = await 坏.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：事件发不出去" });
    assert.equal(进.收了, true, "事件发不出去也要照常建单");
    assert.ok(fs.existsSync(path.join(坏.根, 进.文件)), "单子文件应该还在");
  } finally {
    坏.池.关();
  }
}

/** 第 14 条：改成撤了，排队里含编号的提醒要真拿掉，只留别的。 */
async function 查撤了真撤从排队拿掉(建池函数 = 建任务池) {
  const { 池, 看排队们, 清排队们, 根 } = 造池({
    建: 建池函数,
    配置: { 进池就叫醒: false, 自动回执: false },
    排队: {
      忙: false,
      插话: ["任务池来了新单 0001（普通）：甲", "别的插话"],
      排队: ["任务池来了新单 0001（普通）：乙"],
    },
  });
  try {
    const 进 = await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：要撤的单" });
    assert.equal(进.编号, "0001");

    const 改 = await 池.改({ 编号: "0001", 状态: "撤了", 谁: "脑壳" });
    assert.equal(改.状态, "撤了");
    assert.equal(看排队们.length, 1, "应该看一次排队");
    assert.equal(看排队们[0].对话编号, "板块-锤子");
    assert.equal(清排队们.length, 1, "应该清一次排队");
    assert.equal(清排队们[0].对话编号, "板块-锤子");
    assert.deepEqual(清排队们[0].留下, ["别的插话"], "只留不含编号的那一条");
    assert.ok(
      改.真撤?.说明?.includes("从排队拿掉 2 条"),
      `返回值要写拿掉几条，实际：${JSON.stringify(改.真撤)}`,
    );
    assert.match(读单文件(根, "0001"), /撤了：从排队拿掉 2 条/u);
  } finally {
    池.关();
  }
}

/** 第 15 条：排队里没有、原来在做且对方忙，就插话叫停；闲着不叫。 */
async function 查撤了在做叫停() {
  const 忙池 = 造池({
    配置: { 进池就叫醒: false, 自动回执: false },
    忙: true,
  });
  try {
    const 进 = await 忙池.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：在做" });
    await 忙池.池.改({ 编号: 进.编号, 状态: "在做", 谁: "锤子" });
    const 改 = await 忙池.池.改({ 编号: 进.编号, 状态: "撤了", 谁: "脑壳" });
    assert.equal(改.状态, "撤了");
    assert.equal(忙池.清排队们.length, 0, "排队里没有就不该清");
    const 叫停们 = 忙池.提醒们.filter((项) => 项.方式 === "插话");
    assert.equal(叫停们.length, 1, "忙且在做，应该插一句叫停");
    assert.ok(叫停们[0].文字.includes(进.编号), "叫停文字要含编号");
    assert.ok(改.真撤?.说明?.includes("已叫停"), "返回值要写已叫停");
  } finally {
    忙池.池.关();
  }

  const 闲池 = 造池({
    配置: { 进池就叫醒: false, 自动回执: false },
    忙: false,
  });
  try {
    const 进 = await 闲池.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：闲着在做" });
    await 闲池.池.改({ 编号: 进.编号, 状态: "在做", 谁: "锤子" });
    await 闲池.池.改({ 编号: 进.编号, 状态: "撤了", 谁: "脑壳" });
    assert.equal(
      闲池.提醒们.filter((项) => 项.方式 === "插话").length,
      0,
      "对方不忙就不该插话",
    );
    assert.match(读单文件(闲池.根, 进.编号), /撤了：没什么要撤的/u);
  } finally {
    闲池.池.关();
  }
}

/** 第 18 条：看排队抛错，状态照改，备注里写原因。 */
async function 查看排队出错照样撤() {
  const { 池, 根 } = 造池({
    配置: { 进池就叫醒: false, 自动回执: false },
    看排队报错: true,
  });
  try {
    const 进 = await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：看排队坏了" });
    const 改 = await 池.改({ 编号: 进.编号, 状态: "撤了", 谁: "脑壳" });
    assert.equal(改.状态, "撤了", "真撤出错也不能挡住状态修改");
    const 文本 = 读单文件(根, 进.编号);
    assert.match(文本, /- 状态: 撤了/u);
    assert.match(文本, /看不了排队：看排队坏了/u);
  } finally {
    池.关();
  }
}

/** 第 19 条：同一件事已有 3 张时，按开关提醒 / 拒绝 / 关 / 没传不数。 */
async function 查同一件事张数() {
  async function 放三张(池) {
    for (let 次 = 1; 次 <= 3; 次 += 1) {
      const 进 = await 池.放({
        谁派的: "脑壳",
        给谁: "锤子",
        同一件事: "整理按钮",
        正文: `现象：第 ${次} 张`,
      });
      assert.equal(进.警告, undefined, `前 3 张不该有警告，第 ${次} 张：${进.警告}`);
    }
  }

  const 提醒池 = 造池({ 配置: { 进池就叫醒: false } });
  try {
    await 放三张(提醒池.池);
    const 第四 = await 提醒池.池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      同一件事: "整理按钮",
      正文: "现象：第 4 张",
    });
    assert.equal(第四.收了, true, "默认是提醒，照样收");
    assert.match(
      第四.警告,
      /同一件事「整理按钮」已经有 3 张单，最多建议 3 张/u,
      `默认要有提醒，实际：${第四.警告}`,
    );
  } finally {
    提醒池.池.关();
  }

  const 拒池 = 造池({ 配置: { 进池就叫醒: false, 同一件事超张数: "拒绝" } });
  try {
    await 放三张(拒池.池);
    const 第四 = await 拒池.池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      同一件事: "整理按钮",
      正文: "现象：第 4 张",
    });
    assert.equal(第四.收了, false, "拒绝时不收");
    assert.equal(第四.被拒, true);
    assert.match(第四.原因, /已经有 3 张单/u);
    const 目录 = path.join(拒池.根, "共享", "任务池");
    const 单们 = fs.readdirSync(目录).filter((名) => /^\d+\.md$/u.test(名));
    assert.equal(单们.length, 3, "拒绝时不该建第 4 张");
  } finally {
    拒池.池.关();
  }

  const 关池 = 造池({ 配置: { 进池就叫醒: false, 同一件事超张数: "关" } });
  try {
    await 放三张(关池.池);
    const 第四 = await 关池.池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      同一件事: "整理按钮",
      正文: "现象：第 4 张",
    });
    assert.equal(第四.收了, true);
    assert.equal(第四.警告, undefined, "关掉时不该有警告");
  } finally {
    关池.池.关();
  }

  const 没传池 = 造池({ 配置: { 进池就叫醒: false } });
  try {
    await 放三张(没传池.池);
    const 第四 = await 没传池.池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：没传同一件事",
    });
    assert.equal(第四.收了, true);
    assert.equal(第四.警告, undefined, "没传「同一件事」就不该数");
  } finally {
    没传池.池.关();
  }
}

/** 第 20 条：列的新参数——编号只要那一张；详细多三个字段；不带就不给正文；同一件事照旧在。 */
async function 查列详细(建池函数 = 建任务池) {
  const { 池 } = 造池({ 建: 建池函数, 配置: { 进池就叫醒: false } });
  try {
    const 甲 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      同一件事: "整理按钮",
      正文: "现象：甲\n照哪做：看着办",
    });
    await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：乙" });

    const 普通 = 池.列({});
    assert.equal(普通.length, 2, "不传编号就列全部");
    assert.equal(普通[0].同一件事, "整理按钮", "「同一件事」要在");
    assert.ok(!("正文" in 普通[0]), "不带详细就不该有正文");
    assert.ok(!("备注们" in 普通[0]), "不带详细就不该有备注们");

    const 详 = 池.列({ 编号: 甲.编号, 详细: true });
    assert.equal(详.length, 1, "传了编号只该返回那一张");
    assert.equal(详[0].编号, 甲.编号);
    assert.match(详[0].正文, /照哪做：看着办/u, "详细要带派单原文");
    assert.equal(详[0].最后动静时间, 详[0].时间, "只有进池一条备注，最后动静就是那一条的时间");
    assert.equal(详[0].备注们.length, 1, "详细要带备注们");
    assert.match(详[0].备注们[0], /进池/u, "备注们要是备注行");

    assert.deepEqual(池.列({ 编号: "9999" }), [], "找不到返回空数组");
  } finally {
    池.关();
  }
}

/** 第 21 条：同一张单提醒到第 4 次就不发了；前 3 次都在备注里记了账。 */
async function 查提醒上限(建池函数 = 建任务池) {
  const 根 = 造根();
  const 配置 = { 进池就叫醒: false, 空位提醒: true, 提醒最小间隔分钟: 0 };
  const { 池, 提醒们 } = 造池({ 建: 建池函数, 配置, 根 });
  let 单;
  try {
    单 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：一张要被反复催的单",
    });

    // 空位提醒按「待领编号」去重：待领换了一批才算池子变了，能再催一次。
    await 池.空位提醒({ 对话编号: "板块-锤子" });
    assert.equal(提醒们.length, 1, "第一次应该发");

    const 帮手单 = await 池.放({
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：占一个在做名额",
    });
    await 池.空位提醒({ 对话编号: "板块-锤子" });
    assert.equal(提醒们.length, 2, "待领多了一张，第二次应该发");

    await 池.改({ 编号: 帮手单.编号, 状态: "在做", 谁: "锤子" });
    await 池.空位提醒({ 对话编号: "板块-锤子" });
    assert.equal(提醒们.length, 3, "待领少了一张，第三次应该发");
  } finally {
    池.关();
  }

  // 换个池子（同一份数据）：去重键记在池子里，新池子不认旧账；
  // 这时拦住第 4 次的只能是「同一张单最多提醒 3 次」。
  const 第二 = 造池({ 建: 建池函数, 配置, 根 });
  try {
    await 第二.池.空位提醒({ 对话编号: "板块-锤子" });
    assert.equal(第二.提醒们.length, 0, "到了 3 次上限就不该再发");
  } finally {
    第二.池.关();
  }

  const 文本 = 读单文件(根, 单.编号);
  assert.match(文本, /提醒第1次\/共3次\/隔0分钟：空位提醒/u, "备注里要按契约记账");
  assert.equal(
    (文本.match(/· 提醒第\d+次\/共3次\/隔0分钟：/gu) ?? []).length,
    3,
    "前三次都要记进备注",
  );
  const 读 = 造池({ 建: 建池函数, 配置, 根 });
  try {
    assert.equal(读.池.列({ 编号: 单.编号 })[0].提醒次数, 3, "列也要算出提醒次数");
  } finally {
    读.池.关();
  }
}

/** 第 22 条：离上次提醒还没到 5 分钟，就不发也不记账。 */
async function 查提醒间隔() {
  const 根 = 造根();
  const 配置 = { 进池就叫醒: false, 空位提醒: true, 提醒最小间隔分钟: 5 };
  const 第一 = 造池({ 配置, 根 });
  let 单;
  try {
    单 = await 第一.池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：刚催过的单" });
    await 第一.池.空位提醒({ 对话编号: "板块-锤子" });
    assert.equal(第一.提醒们.length, 1, "第一次应该发");
  } finally {
    第一.池.关();
  }

  // 换个池子（同一份数据）：去重键记在池子里，新池子不认旧账；
  // 这时拦住第二次的只能是「离上次提醒还没到最小间隔」。
  const 第二 = 造池({ 配置, 根 });
  try {
    await 第二.池.空位提醒({ 对话编号: "板块-锤子" });
    assert.equal(第二.提醒们.length, 0, "离上次提醒还没到 5 分钟就不该发");
    assert.equal(第二.池.列({ 编号: 单.编号 })[0].提醒次数, 1, "没发就不该多记一次");
    assert.match(读单文件(根, 单.编号), /提醒第1次\/共3次\/隔5分钟：空位提醒/u);
  } finally {
    第二.池.关();
  }
}

/** 第 23 条：限制提醒次数关掉后，超过 3 次也照发。 */
async function 查关掉不限次数() {
  const { 池, 提醒们, 根 } = 造池({
    配置: {
      进池就叫醒: false,
      空位提醒: true,
      限制提醒次数: false,
      提醒最小间隔分钟: 0,
    },
  });
  try {
    const 单 = await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：不限次数" });
    const 帮手单 = await 池.放({ 谁派的: "脑壳", 给谁: "锤子", 正文: "现象：占名额" });

    // 去重键只看待领编号：帮手单在「待领 / 在做」之间来回，待领那一批就跟着变，
    // 每次都能再催一次，这样才能验「关掉限制就一直照发」。
    for (let 次 = 1; 次 <= 4; 次 += 1) {
      await 池.空位提醒({ 对话编号: "板块-锤子" });
      assert.equal(提醒们.length, 次, `第 ${次} 次应该照发`);
      await 池.改({
        编号: 帮手单.编号,
        状态: 次 % 2 === 1 ? "在做" : "待领",
        谁: "锤子",
      });
    }

    assert.equal(池.列({ 编号: 单.编号 })[0].提醒次数, 4, "关掉限制就一直记账");
    assert.match(读单文件(根, 单.编号), /提醒第4次\/共3次\/隔0分钟/u);
  } finally {
    池.关();
  }
}

/** 第 24 条：读紧急回答先认「不紧急 / 不急 / 普通」，别把「不紧急」读成紧急。 */
function 查读紧急回答() {
  assert.equal(读紧急回答("不紧急"), "普通");
  assert.equal(读紧急回答("紧急"), "紧急");
  assert.equal(读紧急回答("普通"), "普通");
  assert.equal(读紧急回答("嗯"), "没判");
}

try {
  if (是坏样本) {
    // 复制一份核心，把提醒闸门那一段拿掉，再看第 21 条提醒上限检查会不会失败。
    const 源 = fs.readFileSync(path.join(插件目录, "核心.mjs"), "utf8");
    const 原句 = `    if (设置.限制提醒次数 !== true) return 列表;
    const 现在 = Date.now();
    return 列表.filter((项) => {
      if ((项.提醒次数 ?? 0) >= 设置.最多提醒几次) return false;
      const 上次 = Date.parse(项.上次提醒时间);
      if (Number.isFinite(上次) && 现在 - 上次 < 设置.提醒最小间隔分钟 * 60000) {
        return false;
      }
      return true;
    });`;
    if (!源.includes(原句)) {
      console.error("任务池坏样本没做成：核心.mjs 里找不到提醒闸门那一段");
      退出码 = 0;
    } else {
      const 坏目录 = 造根();
      const 坏文件 = path.join(坏目录, "核心-坏样本.mjs");
      fs.writeFileSync(坏文件, 源.replace(原句, "    // 坏样本：故意拿掉提醒闸门"), "utf8");
      const 坏的 = await import(pathToFileURL(坏文件).href);
      let 抓住了 = false;
      try {
        await 查提醒上限(坏的.建任务池);
      } catch {
        抓住了 = true;
      }
      if (抓住了) {
        console.error("任务池坏样本按预期被抓住：去掉提醒闸门，第 21 条提醒上限检查就失败");
        退出码 = 1;
      } else {
        console.error("任务池坏样本居然放行了：没有闸门，照样说只提醒三次");
        退出码 = 0;
      }
    }
  } else {
    await 查读紧急回答();
    await 原有用例();
    await 查闲着会叫();
    await 查忙着不发();
    await 查合并();
    await 查四样拼正文();
    await 查同一件事();
    await 查额度停了不收();
    await 查状态变了事件();
    await 查没编号通知派单人();
    await 查有编号不重复通知();
    await 查新单事件();
    await 查新单事件兜底();
    await 查撤了真撤从排队拿掉();
    await 查撤了在做叫停();
    await 查看排队出错照样撤();
    await 查同一件事张数();
    await 查列详细();
    await 查提醒上限();
    await 查提醒间隔();
    await 查关掉不限次数();
    console.log(
      "任务池自检通过：建单、列单、领任务、完成发回执、销账不重复；进池闲着会叫、忙着按开关办、关掉不叫、三张合并成一条；四样拼正文、同一件事、额度停、状态变了事件、没编号直接通知派单人、新单事件；撤了真撤、同一件事张数、列详细（编号/正文/最后动静时间/备注们）；提醒记账和上限（最多 3 次、最小间隔、关掉不限次数）；读紧急回答（不紧急算普通）",
    );
  }
} catch (错误) {
  console.error(`任务池自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  for (const 根 of 临时根们) {
    try {
      fs.rmSync(根, { recursive: true, force: true });
    } catch {
      // 临时目录删不掉不算自检失败。
    }
  }
}

process.exit(退出码);
