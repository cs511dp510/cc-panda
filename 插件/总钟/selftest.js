// 总钟自检：用临时根和假能力，不碰项目里的 data/。
// 正常：默认暂停、删掉就叫、同一时间点不重复、负载闸、余额闸、认不出的心跳行、
//       补敲、醒一醒都按预期。
// 坏样本：暂停开关开着还叫醒，或者板块正忙还叫醒，必须报出来。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建总钟 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生总钟自检-"));

function 造板块(名字, 心跳, 父根 = 根) {
  const 目录 = path.join(父根, "板块", 名字);
  fs.mkdirSync(目录, { recursive: true });
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify({ 名字 }, null, 2),
    "utf8",
  );
  fs.writeFileSync(path.join(目录, "心跳.md"), 心跳, "utf8");
}

造板块("甲", "每天 21:00 → 写交接\n");
造板块("乙", "每天 22:00 → 备份\n");

const 发出去的 = [];
const 事件们 = [];
const 订阅表 = new Map();

const 能力表 = new Map([
  [
    "板块.对话编号",
    async (参数) => ({ 名字: 参数?.名字 ?? null, 对话编号: `板块-${参数?.名字}` }),
  ],
  [
    "发动机.发一句话",
    async (参数) => {
      发出去的.push(参数);
      return { 已收下: true, 对方忙: false };
    },
  ],
]);

const 总钟 = 建总钟({
  根,
  配置: { 总钟: { 间隔毫秒: 3600000, 采样次数: 1, 采样间隔毫秒: 1 } },
  取能力: async (名) => {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
  发事件: (名, 数据) => 事件们.push({ 名, 数据 }),
  订阅: (名, 函数) => {
    订阅表.set(名, 函数);
    return () => 订阅表.delete(名);
  },
});

async function 跑醒一醒场景({ 忙 = false, 探索 = false, 探索说明 = null } = {}) {
  const 场景根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生总钟补敲醒一醒-"));
  const 发出 = [];
  const 事件 = [];
  try {
    const 板块目录 = path.join(场景根, "板块", "甲");
    fs.mkdirSync(板块目录, { recursive: true });
    fs.writeFileSync(
      path.join(板块目录, "配置.json"),
      JSON.stringify({ 名字: "甲" }, null, 2),
      "utf8",
    );
    fs.writeFileSync(
      path.join(板块目录, "心跳.md"),
      "每天 21:00 → 写交接\n\n## 醒来看什么\n\n- 看一眼待办\n",
      "utf8",
    );
    const 待办 = path.join(场景根, "共享", "待办板.md");
    fs.mkdirSync(path.dirname(待办), { recursive: true });
    fs.writeFileSync(待办, "# 待办板\n\n- 一件刚变的事\n", "utf8");
    fs.mkdirSync(path.join(场景根, "data", "插件", "总钟"), { recursive: true });
    fs.writeFileSync(path.join(场景根, "data", "插件", "总钟", "装过"), "自检\n", "utf8");
    if (探索说明 !== null) {
      const 说明路径 = path.join(场景根, "开场", "_探索.md");
      fs.mkdirSync(path.dirname(说明路径), { recursive: true });
      fs.writeFileSync(说明路径, 探索说明, "utf8");
    }

    const 能力表 = new Map([
      ["板块.对话编号", async (参数) => ({ 对话编号: `板块-${参数?.名字}` })],
      [
        "发动机.发一句话",
        async (参数) => {
          发出.push(参数);
          return { 已收下: true, 对方忙: false };
        },
      ],
      ["发动机.看对话", async () => ({ 忙 })],
      ["心声.最近", async () => ({ 上次结果: null, 下次醒: null })],
    ]);

    const 钟 = 建总钟({
      根: 场景根,
      配置: {
        总钟: {
          间隔毫秒: 3600000,
          采样次数: 1,
          采样间隔毫秒: 1,
          补敲窗口分钟: 60,
          醒一醒: true,
          醒一醒板块: ["甲"],
          活跃开始: "00:00",
          活跃结束: "24:00",
          默认间隔分钟: 1,
          最短间隔分钟: 1,
          最长间隔分钟: 240,
          没动静跳过: true,
          动静来源: ["共享/待办板.md"],
          忙就推后: true,
          醒在哪: "主对话",
          探索,
        },
      },
      取能力: async (名) => {
        if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
        return 能力表.get(名);
      },
      发事件: (名, 数据) => 事件.push({ 名, 数据 }),
      日志: () => {},
    });

    try {
      const 二十一点 = new Date();
      二十一点.setHours(21, 0, 0, 0);
      const 二十一分 = new Date(二十一点.getTime() + 60 * 1000);

      process.env["叹生_假负载"] = "95";
      process.env["叹生_假内存"] = "10";
      const 挡住 = await 钟.敲一次({ 现在: 二十一点.toISOString() });
      delete process.env["叹生_假负载"];
      const 补敲 = await 钟.敲一次({ 现在: 二十一分.toISOString() });
      return { 挡住, 补敲, 发出, 事件 };
    } finally {
      钟.清理();
    }
  } finally {
    fs.rmSync(场景根, { recursive: true, force: true });
  }
}

/** 心跳模型场景：叫醒前临时换成 DeepSeek，等「对话.说完了」再换回 Claude。 */
async function 跑心跳模型场景() {
  const 场景根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生总钟心跳模型-"));
  const 顺序 = [];
  const 换模型们 = [];
  const 发出 = [];
  const 订阅表 = new Map();
  const 旧假负载 = process.env["叹生_假负载"];
  const 旧假内存 = process.env["叹生_假内存"];
  try {
    造板块("甲", "每天 21:00 → 写交接\n", 场景根);
    fs.mkdirSync(path.join(场景根, "data", "插件", "总钟"), { recursive: true });
    fs.writeFileSync(path.join(场景根, "data", "插件", "总钟", "装过"), "自检\n", "utf8");

    const 能力表 = new Map([
      ["板块.对话编号", async (参数) => ({ 对话编号: `板块-${参数?.名字}` })],
      [
        "发动机.看对话",
        async () => ({
          忙: false,
          模型: { 提供方: "anthropic", 型号: "claude-sonnet-5.5" },
          思考: "medium",
        }),
      ],
      [
        "发动机.换模型",
        async (参数) => {
          换模型们.push(参数);
          顺序.push({ 类型: "换模型" });
          return { 已换: true };
        },
      ],
      [
        "发动机.发一句话",
        async (参数) => {
          发出.push(参数);
          顺序.push({ 类型: "发话" });
          return { 已收下: true, 对方忙: false };
        },
      ],
    ]);

    const 钟 = 建总钟({
      根: 场景根,
      配置: {
        总钟: {
          间隔毫秒: 3600000,
          采样次数: 1,
          采样间隔毫秒: 1,
          补敲窗口分钟: 60,
          醒一醒: false,
        },
      },
      取能力: async (名) => {
        if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
        return 能力表.get(名);
      },
      发事件: () => {},
      订阅: (名, 函数) => {
        订阅表.set(名, 函数);
        return () => 订阅表.delete(名);
      },
      日志: () => {},
    });

    try {
      process.env["叹生_假负载"] = "10";
      process.env["叹生_假内存"] = "10";
      const 二十一点 = new Date();
      二十一点.setHours(21, 0, 0, 0);
      await 钟.敲一次({ 现在: 二十一点.toISOString() });
      const 叫醒时换模型 = [...换模型们];
      const 叫醒顺序 = [...顺序];

      const 说完 = 订阅表.get("对话.说完了");
      if (typeof 说完 === "function") await 说完({ 对话编号: "板块-甲" });

      return {
        顺序: 叫醒顺序,
        叫醒时换模型,
        全部换模型: [...换模型们],
        发出: [...发出],
        订阅了: [...订阅表.keys()],
      };
    } finally {
      钟.清理();
    }
  } finally {
    if (旧假负载 === undefined) delete process.env["叹生_假负载"];
    else process.env["叹生_假负载"] = 旧假负载;
    if (旧假内存 === undefined) delete process.env["叹生_假内存"];
    else process.env["叹生_假内存"] = 旧假内存;
    fs.rmSync(场景根, { recursive: true, force: true });
  }
}

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;
// 自检不拿这台机器真实的内存压力做判断；负载闸那一段会临时改「叹生_假负载」。
process.env["叹生_假内存"] = "10";

let 退出码 = 0;

try {
  const 二十一点 = new Date();
  二十一点.setHours(21, 0, 0, 0);
  const 二十二点 = new Date();
  二十二点.setHours(22, 0, 0, 0);

  if (是坏样本) {
    const 问题们 = [];

    // 第一次敲钟会建好 data/暂停；暂停着还发消息就是坏样本没被抓住。
    const 暂停结果 = await 总钟.敲一次({ 现在: 二十一点.toISOString() });
    if (暂停结果.敲了 > 0 || 发出去的.length > 0) {
      问题们.push("暂停开关开着，居然叫醒了板块");
    }

    // 再演一遍：板块明明正忙，还叫醒就是坏样本没被抓住。
    const 场景 = await 跑醒一醒场景({ 忙: true });
    if (场景.发出.some((项) => /醒一醒/.test(项.文字))) {
      问题们.push("板块正忙，居然还叫醒了它");
    }

    // 叫醒时换成了心跳模型，说完了却没换回原模型，就是坏样本没被抓住。
    const 心跳 = await 跑心跳模型场景();
    const 全部换模型 = 心跳.全部换模型;
    const 最后 = 全部换模型[全部换模型.length - 1];
    const 换回了 =
      全部换模型.length >= 2 &&
      最后?.提供方 === "anthropic" &&
      最后?.型号 === "claude-sonnet-5.5";
    if (!换回了) {
      问题们.push("说完了却没换回原模型");
    }

    if (问题们.length > 0) {
      for (const 问题 of 问题们) console.error(`总钟坏样本没被拦住：${问题}`);
      console.error("总钟坏样本有问题：上面列的至少有一个没拦住");
      退出码 = 0;
    } else {
      console.error("总钟坏样本按预期被拦住：暂停开关开着、板块正忙、说完了不换回都不行");
      退出码 = 1;
    }
  } else {
    const 暂停路径 = 总钟.路径们.暂停路径;
    const 第一次 = await 总钟.敲一次({ 现在: 二十一点.toISOString() });
    assert.ok(fs.existsSync(暂停路径), "第一次敲钟应该建好默认暂停文件");
    assert.equal(第一次.挡住, "暂停");
    assert.equal(发出去的.length, 0, "暂停时不该叫醒任何人");

    fs.rmSync(暂停路径, { force: true });
    const 第二次 = await 总钟.敲一次({ 现在: 二十一点.toISOString() });
    assert.equal(第二次.敲了, 1);
    assert.equal(发出去的.length, 1);
    assert.match(发出去的[0].文字, /^到点了：写交接$/);
    assert.equal(事件们.filter((项) => 项.名 === "总钟.到点").length, 1);

    const 第三次 = await 总钟.敲一次({ 现在: 二十一点.toISOString() });
    assert.equal(第三次.敲了, 0, "同一个时间点只该敲一次");
    assert.equal(发出去的.length, 1);

    // 负载闸：95% 不叫，并发「负载.太高」。
    process.env["叹生_假负载"] = "95";
    const 负载 = await 总钟.敲一次({ 现在: 二十二点.toISOString() });
    assert.equal(负载.挡住, "负载");
    assert.equal(发出去的.length, 1);
    assert.equal(事件们.filter((项) => 项.名 === "负载.太高").length, 1);
    delete process.env["叹生_假负载"];

    // 余额闸：一次额度报错，停掉所有叫醒。
    const 处理出错 = 订阅表.get("对话.出错");
    assert.ok(处理出错, "总钟应该订阅 对话.出错");
    await 处理出错({ 错误: "insufficient_quota: 额度用完了", 对话编号: "对话-1" });
    assert.ok(fs.existsSync(总钟.路径们.余额停路径), "应该写余额停文件");
    assert.match(
      fs.readFileSync(path.join(根, "共享", "待办板.md"), "utf8"),
      /要主人处理：模型额度可能用完了/,
    );
    assert.equal(事件们.filter((项) => 项.名 === "余额.用完").length, 1);

    const 余额结果 = await 总钟.敲一次({ 现在: 二十二点.toISOString() });
    assert.equal(余额结果.挡住, "余额");
    assert.equal(发出去的.length, 1);

    fs.rmSync(总钟.路径们.余额停路径, { force: true });
    const 恢复 = await 总钟.敲一次({ 现在: 二十二点.toISOString() });
    assert.equal(恢复.敲了, 1);
    assert.equal(发出去的.length, 2);

    // 认不出的心跳行只报出来，不崩。
    fs.appendFileSync(path.join(根, "板块", "甲", "心跳.md"), "隔一会儿 → 看看\n", "utf8");
    const 看不懂 = await 总钟.敲一次({ 现在: 二十二点.toISOString() });
    assert.ok(
      看不懂.看不懂.some((项) => /甲\/心跳\.md 第 2 行看不懂/.test(项)),
      `应该报出看不懂的行：${JSON.stringify(看不懂.看不懂)}`,
    );

    // 补敲 + 醒一醒：21:00 被负载挡住，21:01 要补上；板块不忙、待办板刚变过，要叫醒一次。
    const 场景 = await 跑醒一醒场景({ 忙: false });
    assert.equal(场景.挡住.挡住, "负载", "21:00 应该先被负载闸挡住");
    assert.equal(场景.补敲.敲了, 1, "21:01 应该把 21:00 的规则补上");
    const 到点话 = 场景.发出.filter((项) => /^到点了：/.test(项.文字));
    assert.equal(到点话.length, 1, `应该只补发一次到点消息：${JSON.stringify(场景.发出)}`);
    assert.match(到点话[0].文字, /^到点了：写交接$/);
    const 醒话 = 场景.发出.filter((项) => /醒一醒/.test(项.文字));
    assert.equal(醒话.length, 1, `应该叫醒一次：${JSON.stringify(场景.发出)}`);
    assert.match(醒话[0].文字, /^醒一醒（/);
    assert.match(醒话[0].文字, /共享\/待办板\.md/, "叫醒的话里要写清楚哪个地方变了");
    assert.equal(
      场景.事件.filter((项) => 项.名 === "总钟.醒一醒").length,
      1,
      "叫醒成功后要发一次 总钟.醒一醒",
    );
    assert.match(醒话[0].文字, /看一眼待办/, "心跳里的「醒来看什么」要带进去");
    assert.doesNotMatch(醒话[0].文字, /【可以去探索】/, "探索默认关着，叫醒的话里不该有探索那一段");

    // 探索开关打开：叫醒的话里要带上探索说明。
    const 探索场景 = await 跑醒一醒场景({
      忙: false,
      探索: true,
      探索说明: "去琢磨主人最近在研究的东西。\n",
    });
    const 探索醒话 = 探索场景.发出.filter((项) => /醒一醒/.test(项.文字));
    assert.equal(探索醒话.length, 1, `探索场景应该叫醒一次：${JSON.stringify(探索场景.发出)}`);
    assert.match(探索醒话[0].文字, /【可以去探索】/, "探索开着，叫醒的话里要有探索那一段");
    assert.match(探索醒话[0].文字, /去琢磨主人最近在研究的东西/, "探索说明的全文要带进去");

    // 心跳模型：叫醒前换成 DeepSeek（写回 false），再发话；说完了换回 Claude（写回 false）。
    const 心跳 = await 跑心跳模型场景();
    assert.ok(心跳.订阅了.includes("对话.说完了"), "总钟应该订阅 对话.说完了");
    assert.ok(心跳.订阅了.includes("对话.出错"), "总钟应该订阅 对话.出错");
    assert.ok(心跳.订阅了.includes("对话.停了"), "总钟应该订阅 对话.停了");
    assert.equal(
      心跳.叫醒时换模型.length,
      1,
      `叫醒前应该先换一次模型：${JSON.stringify(心跳.叫醒时换模型)}`,
    );
    const 去 = 心跳.叫醒时换模型[0];
    assert.equal(去.提供方, "opencode-go");
    assert.equal(去.型号, "deepseek-v4.1-flash");
    assert.equal(去.思考, "high");
    assert.equal(去.写回, false, "临时换模型不该写回配置");
    assert.deepEqual(
      心跳.顺序.map((项) => 项.类型),
      ["换模型", "发话"],
      "要先换模型，再发话",
    );
    assert.equal(心跳.发出.length, 1, "叫醒的话要发出去");
    assert.equal(
      心跳.全部换模型.length,
      2,
      `说完了之后要换回原模型：${JSON.stringify(心跳.全部换模型)}`,
    );
    const 回 = 心跳.全部换模型[1];
    assert.equal(回.提供方, "anthropic");
    assert.equal(回.型号, "claude-sonnet-5.5");
    assert.equal(回.思考, "medium");
    assert.equal(回.写回, false, "换回也不该写回配置");

    console.log(
      "总钟自检通过：暂停、负载、余额、去重、看不懂的行、补敲、醒一醒、心跳模型换去换回都按预期",
    );
  }
} catch (错误) {
  console.error(`总钟自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  总钟.清理();
  if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 旧根;
  delete process.env["叹生_假负载"];
  delete process.env["叹生_假内存"];
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
