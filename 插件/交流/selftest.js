// 交流自检：用临时根和假能力，不碰项目里的台账。
// 正常：派单、回执销账、公告、超长退回、重送、催回执、撤、停、小会、报备都按预期。
// 坏样本：151 字的商量必须被退回；放行了就说明长度检查是摆设。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生交流自检-"));

const 板块们 = new Set(["甲", "乙", "脑壳"]);
const 发出去的 = [];
const 事件们 = [];
const 注册的能力 = new Map();
const 订阅表 = new Map();
const 登记的工具 = [];
// 假的发动机队伍：对话编号 → { 插话: [], 排队: [] }，用来验「撤要真从排队里拿掉」。
const 队伍 = new Map();
function 取队伍(对话编号) {
  if (!队伍.has(对话编号)) 队伍.set(对话编号, { 插话: [], 排队: [] });
  return 队伍.get(对话编号);
}

const 能力表 = new Map([
  [
    "发动机.登记工具",
    async (参数) => {
      登记的工具.push(参数);
      return { 登记了: true, 工具名: 参数.工具名 };
    },
  ],
  [
    "发动机.发一句话",
    async (参数) => {
      发出去的.push(参数);
      // 带编号的送到话都进排队：好验撤的时候真从那里面拿掉。
      if (typeof 参数?.对话编号 === "string" && String(参数.文字 ?? "").includes("编号 ")) {
        取队伍(参数.对话编号).排队.push(参数.文字);
      }
      return { 已收下: true, 对方忙: false };
    },
  ],
  [
    "发动机.看排队",
    async (参数) => {
      const 队伍项 = 取队伍(参数?.对话编号);
      return {
        对话编号: String(参数?.对话编号 ?? ""),
        忙: true,
        插话: [...队伍项.插话],
        排队: [...队伍项.排队],
      };
    },
  ],
  [
    "发动机.清排队",
    async (参数) => {
      const 队 = 取队伍(参数?.对话编号);
      const 留下 = Array.isArray(参数?.留下) ? 参数.留下 : [];
      const 该留 = (文字) => 留下.some((项) => 文字.includes(项));
      const 新插话 = 队.插话.filter(该留);
      const 新排队 = 队.排队.filter(该留);
      const 清掉 = { 插话: 队.插话.length - 新插话.length, 排队: 队.排队.length - 新排队.length };
      队伍.set(参数?.对话编号, { 插话: 新插话, 排队: 新排队 });
      return { 对话编号: String(参数?.对话编号 ?? ""), 清掉, 放回: { 插话: 新插话.length, 排队: 新排队.length } };
    },
  ],
  [
    "板块.找",
    async (参数) => {
      const 名字 = String(参数?.名字 ?? "").trim();
      if (!板块们.has(名字)) return null;
      return { 名字, 文件夹: 名字, 对话编号: `板块-${名字}`, 状态: "在" };
    },
  ],
  [
    "板块.对话编号",
    async (参数) => {
      const 名字 = String(参数?.名字 ?? "").trim();
      return { 名字, 对话编号: 板块们.has(名字) ? `板块-${名字}` : null };
    },
  ],
]);

const ctx = {
  配置: 是坏样本
    ? { 交流: { 四件事不全: "退回", 超长: "退回", 派单超条数: "退回" } }
    : {},
  注册能力(名, 函数) {
    注册的能力.set(名, 函数);
  },
  async 取能力(名) {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
  发事件(名, 数据) {
    事件们.push({ 名, 数据 });
  },
  订阅(名, 函数) {
    订阅表.set(名, 函数);
    return () => {};
  },
};

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

let 退出码 = 0;

try {
  await setup(ctx);

  const 发 = 注册的能力.get("交流.发");
  const 我欠谁 = 注册的能力.get("交流.我欠谁");
  const 谁欠我 = 注册的能力.get("交流.谁欠我");
  const 重送 = 注册的能力.get("交流.重送");
  const 催 = 注册的能力.get("交流.催回执");

  assert.ok(发 && 我欠谁 && 谁欠我 && 重送 && 催, "五个能力都要注册");
  assert.equal(登记的工具[0]?.工具名, "发消息给板块");
  assert.equal(登记的工具[0]?.类型, "公共");

  const 台账路径 = path.join(根, "共享", "台账", "消息.jsonl");
  const 通知板路径 = path.join(根, "共享", "通知板.md");
  const 待办板路径 = path.join(根, "共享", "待办板.md");
  const 读行 = () =>
    fs
      .readFileSync(台账路径, "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));

  if (是坏样本) {
    const 结果 = await 发({
      对方: "乙",
      类型: "商量",
      正文: "长".repeat(151),
      调用者: { 名字: "甲" },
    });
    if (String(结果.结果).startsWith("已退回")) {
      console.error("交流坏样本按预期被拒：151 字的商量发不出去");
      退出码 = 1;
    } else {
      console.error("交流坏样本没被拒：151 字的商量居然发出去了");
      退出码 = 0;
    }
  } else {
    // 派单：四件事拼成正文，叫醒对方，记台账。
    const 派单 = await 发({
      对方: "乙",
      类型: "派单",
      现象: "现在没有测试",
      照哪做: "照任务单做",
      怎么验: "跑 bin/test 看到全部通过",
      回一句: "做完回一句",
      调用者: { 名字: "板块-甲" },
    });
    assert.equal(派单.结果, "已送达");
    assert.ok(发出去的.at(-1).文字.includes("现象：现在没有测试"));
    assert.ok(发出去的.at(-1).文字.includes("要回执"));
    assert.equal((await 谁欠我({ 名字: "甲" })).length, 1);
    assert.equal((await 我欠谁({ 名字: "乙" })).length, 1);

    // 回执：送到后自动销账。
    const 回执 = await 发({
      对方: "甲",
      类型: "回执",
      结论: "做完了",
      证据: "bin/test 全部通过",
      放在哪: "任务/05a-交流与台账.md",
      还差什么: "没有",
      回的是: 派单.消息编号,
      调用者: { 名字: "乙" },
    });
    assert.equal(回执.结果, "已送达");
    assert.equal((await 谁欠我({ 名字: "甲" })).length, 0);
    assert.equal((await 我欠谁({ 名字: "乙" })).length, 0);
    const 回执行们 = 读行();
    assert.ok(回执行们.some((行) => 行.编号 === 派单.消息编号 && 行.动作 === "销账"));
    assert.ok(
      回执行们.some(
        (行) => 行.编号 === 回执.消息编号 && 行.动作 === "回执" && 行.回的是 === 派单.消息编号,
      ),
    );

    // 公告：不叫醒，只进通知板；像派单要警告。
    const 发之前 = 发出去的.length;
    const 公告 = await 发({
      对方: "乙",
      类型: "公告",
      正文: "请你改一下通知板",
      调用者: { 名字: "甲" },
    });
    assert.equal(公告.结果, "已送达");
    assert.match(公告.警告 ?? "", /像派单/);
    assert.equal(发出去的.length, 发之前, "公告不该叫醒对方");
    assert.match(fs.readFileSync(通知板路径, "utf8"), /甲 · 请你改一下通知板/);

    // 超长商量：默认只提醒，照样送达，返回里带警告。
    const 长结果 = await 发({
      对方: "乙",
      类型: "商量",
      正文: "长".repeat(151),
      调用者: { 名字: "甲" },
    });
    assert.equal(长结果.结果, "已送达", JSON.stringify(长结果));
    assert.match(长结果.警告 ?? "", /150/);
    assert.equal(发出去的.length, 发之前 + 1, "提醒也要叫醒对方");

    // 重送和催回执：台账各多一行。
    assert.equal((await 重送({ 消息编号: 派单.消息编号 })).结果, "已送达");
    assert.equal((await 催({ 消息编号: 派单.消息编号 })).结果, "已送达");
    const 重送催行们 = 读行().filter((行) => 行.编号 === 派单.消息编号);
    assert.equal(重送催行们.filter((行) => 行.动作 === "送达").length, 2);
    assert.equal(重送催行们.filter((行) => 行.动作 === "催").length, 1);

    // 撤和停：只许发起方；撤记一行撤回、停记一行停止，都顺手记一行销账（看门狗只认销账）。
    const 撤 = 注册的能力.get("交流.撤");
    const 停止 = 注册的能力.get("交流.停止");
    assert.ok(撤 && 停止, "交流.撤 和 交流.停止 都要注册");

    const 待撤 = await 发({
      对方: "乙",
      类型: "派单",
      现象: "撤的样本",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      调用者: { 名字: "甲" },
    });
    assert.equal(待撤.结果, "已送达");
    assert.match(
      (await 撤({ 消息编号: 待撤.消息编号, 调用者: { 名字: "乙" } })).结果,
      /^已拒绝/,
      "不是发起方不许撤",
    );
    assert.equal(队伍.get("板块-乙")?.排队.some((项) => 项.includes(待撤.消息编号)), true, "送达的话应该先进排队");
    const 撤结果 = await 撤({ 消息编号: 待撤.消息编号, 调用者: { 名字: "甲" } });
    assert.equal(撤结果.结果, "已撤回");
    assert.equal(撤结果.从排队拿掉, 1, "撤要真从对方排队里拿掉");
    assert.equal(队伍.get("板块-乙")?.排队.some((项) => 项.includes(待撤.消息编号)), false, "撤完排队里不许还有");
    const 撤行们 = 读行().filter((行) => 行.编号 === 待撤.消息编号);
    assert.equal(撤行们.filter((行) => 行.动作 === "撤回").length, 1);
    assert.equal(撤行们.filter((行) => 行.动作 === "销账").length, 1);
    assert.equal(
      (await 谁欠我({ 名字: "甲" })).some((项) => 项.消息编号 === 待撤.消息编号),
      false,
      "撤过的单不该再欠着",
    );

    const 待停 = await 发({
      对方: "乙",
      类型: "派单",
      现象: "停的样本",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      调用者: { 名字: "甲" },
    });
    assert.equal(待停.结果, "已送达");
    assert.equal(
      (await 停止({ 消息编号: 待停.消息编号, 调用者: { 名字: "甲" } })).结果,
      "已停止催",
    );
    const 停行们 = 读行().filter((行) => 行.编号 === 待停.消息编号);
    assert.equal(停行们.filter((行) => 行.动作 === "停止").length, 1);
    assert.equal(停行们.filter((行) => 行.动作 === "销账").length, 1);
    assert.ok(停行们.some((行) => 行.动作 === "发出"), "停不是撤：发出那条还在");
    assert.equal(队伍.get("板块-乙")?.排队.some((项) => 项.includes(待停.消息编号)), true, "停不碰排队");

    // 全撤：主人能一次撤掉排队里的两条；别的板块调要拒。
    const 全撤 = 注册的能力.get("交流.全撤");
    assert.ok(全撤, "交流.全撤 要注册");
    const 全甲 = await 发({
      对方: "乙",
      类型: "派单",
      现象: "全撤第一条",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      同一件事: "事-全撤甲",
      调用者: { 名字: "甲" },
    });
    const 全乙 = await 发({
      对方: "乙",
      类型: "派单",
      现象: "全撤第二条",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      同一件事: "事-全撤乙",
      调用者: { 名字: "甲" },
    });
    const 拒 = await 全撤({ 给谁: "乙", 调用者: { 名字: "脑壳" } });
    assert.match(拒.结果, /^已拒绝/, JSON.stringify(拒));
    assert.match(拒.结果, /只有主人和发单的板块能全撤/);
    assert.equal(队伍.get("板块-乙")?.排队.some((项) => 项.includes(全甲.消息编号)), true, "被拒了不许动排队");

    const 全撤结果 = await 全撤({ 给谁: "乙", 调用者: { 名字: "主人" } });
    assert.equal(全撤结果.结果, "已全部撤掉", JSON.stringify(全撤结果));
    assert.ok(全撤结果.撤回.includes(全甲.消息编号), JSON.stringify(全撤结果));
    assert.ok(全撤结果.撤回.includes(全乙.消息编号), JSON.stringify(全撤结果));
    for (const 编号 of [全甲.消息编号, 全乙.消息编号]) {
      assert.equal(
        读行().filter((行) => 行.编号 === 编号 && 行.动作 === "撤回").length,
        1,
        `全撤的 ${编号} 要记一行撤回`,
      );
      assert.equal(队伍.get("板块-乙")?.排队.some((项) => 项.includes(编号)), false, "全撤完排队里不许还有");
    }

    const 空撤 = await 全撤({ 给谁: "乙", 调用者: { 名字: "主人" } });
    assert.equal(空撤.结果, "已全部撤掉");
    assert.deepEqual(空撤.撤回, []);

    // 商量第 6 次：照发，发小会事件，待办板只加一行。
    for (let 序 = 1; 序 <= 6; 序++) {
      const 结果 = await 发({
        对方: "乙",
        类型: "商量",
        正文: `第 ${序} 次商量`,
        同一件事: "事-自检",
        调用者: { 名字: "甲" },
      });
      assert.equal(结果.结果, "已送达");
    }
    const 小会 = 事件们.filter((项) => 项.名 === "开会.小会");
    assert.equal(小会.length, 1, "第 6 次商量应该发一次小会事件");
    assert.equal(小会[0].数据.同一件事, "事-自检");
    const 待办 = fs.readFileSync(待办板路径, "utf8");
    assert.equal(
      待办.split("\n").filter((行) => 行.includes("小会：甲和乙就事-自检商量超过 5 次")).length,
      1,
    );

    // 待办列表和已处理：编号按内容算，处理完这一行就没了，台账多一行。
    const 列待办 = 注册的能力.get("待办.列表");
    const 已处理 = 注册的能力.get("待办.已处理");
    assert.ok(列待办 && 已处理, "待办.列表 和 待办.已处理 都要注册");
    const 待办们 = await 列待办();
    const 小会待办 = 待办们.find((项) => 项.内容.includes("小会：甲和乙就事-自检"));
    assert.ok(小会待办, "待办列表里应该有刚加的小会那条");
    const 处理结果 = await 已处理({ 编号: 小会待办.编号 });
    assert.equal(处理结果.已处理, true);
    assert.equal(
      fs.readFileSync(待办板路径, "utf8").includes("小会：甲和乙就事-自检商量超过 5 次"),
      false,
      "处理完待办板里不该还有这一行",
    );
    const 处理台账 = fs
      .readFileSync(path.join(根, "共享", "台账", "待办处理.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    assert.equal(处理台账.length, 1);
    assert.equal(处理台账[0].编号, 小会待办.编号);

    // 宪法改动事件：以那个板块的名义给脑壳发报备。
    const 报备 = 订阅表.get("宪法.板块改了");
    assert.ok(报备, "应该订阅宪法.板块改了");
    await 报备({ 板块: "甲", 改前: "sha256:abcdef123456", 改后: "sha256:123456abcdef" });
    const 报备行 = 读行().find((行) => 行.动作 === "发出" && 行.类型 === "报备");
    assert.ok(报备行, "应该有一条报备");
    assert.equal(报备行.谁, "甲");
    assert.equal(报备行.给谁, "脑壳");
    assert.ok(发出去的.at(-1).文字.includes("我改了宪法，改前 abcdef12，改后 123456ab"));

    // 开关改成「退回」：同一套代码，超长和缺件都要退回。
    const 退回能力 = new Map();
    const 退回ctx = {
      ...ctx,
      配置: { 交流: { 四件事不全: "退回", 超长: "退回", 派单超条数: "退回" } },
      注册能力(名, 函数) {
        退回能力.set(名, 函数);
      },
    };
    await setup(退回ctx);
    const 退回发 = 退回能力.get("交流.发");
    const 长退回 = await 退回发({
      对方: "乙",
      类型: "商量",
      正文: "长".repeat(151),
      调用者: { 名字: "甲" },
    });
    assert.match(长退回.结果, /^已退回: .*150/);
    const 缺退回 = await 退回发({
      对方: "乙",
      类型: "派单",
      现象: "现在没测",
      照哪做: "照单做",
      回一句: "回一句",
      调用者: { 名字: "甲" },
    });
    assert.match(缺退回.结果, /^已退回: .*怎么验/);

    console.log(
      "交流自检通过：派单、回执销账、公告、超长提醒/退回、重送、催回执、撤（真撤）、停、全撤、小会、报备都按预期",
    );
  }
} catch (错误) {
  console.error(`交流自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 旧根;
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
