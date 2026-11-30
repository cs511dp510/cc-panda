// 拆活自检：用临时根和假能力，不碰项目里的记忆和台账。
// 正常：默认关走交流.发；开了走任务池；收不了才按开关退回消息；被拒、缺口都按预期。
// 坏样本：任务池.放 那段等于被去掉（永远不成），第 2 条必须失败。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生拆活自检-"));

/** 造一份能力表和一个 ctx，模拟装上一个拆活插件。 */
function 造环境({ 配置 = {}, 池名单 = ["锤子", "版本之子"], 池行为 = null } = {}) {
  const 注册的能力 = new Map();
  const 登记的工具 = [];
  const 发出去的 = [];
  const 放进池的 = [];
  const 项目记忆 = new Map();
  let 消息号 = 0;
  let 任务号 = 0;

  const 能力表 = new Map([
    [
      "发动机.登记工具",
      async (参数) => {
        登记的工具.push(参数);
        return { 登记了: true, 工具名: 参数.工具名 };
      },
    ],
    [
      "记忆.读项目",
      async ({ 项目 }) => ({
        板块: "脑壳",
        文件: `板块/脑壳/记忆/项目记忆/${项目}.md`,
        存在: 项目记忆.has(项目),
        内容: 项目记忆.get(项目) ?? "",
      }),
    ],
    [
      "记忆.写项目",
      async ({ 项目, 内容, 程序写, 调用者 }) => {
        assert.equal(调用者, "脑壳", "拆活只能以脑壳的名义写项目记忆");
        assert.equal(程序写, true, "拆活整理整份项目记忆要走程序写");
        项目记忆.set(项目, 内容);
        return { 写好了: true, 文件: `板块/脑壳/记忆/项目记忆/${项目}.md` };
      },
    ],
    [
      "交流.发",
      async (参数) => {
        发出去的.push(参数);
        消息号 += 1;
        return { 消息编号: `消息-${消息号}`, 结果: "已送达" };
      },
    ],
    [
      "任务池.放",
      async (参数) => {
        放进池的.push(参数);
        if (池行为) return 池行为(参数);
        if (!池名单.includes(参数.给谁)) {
          return { 收了: false, 原因: `${参数.给谁} 不在任务池的板块名单里` };
        }
        任务号 += 1;
        return { 收了: true, 编号: String(任务号).padStart(4, "0"), 状态: "待领" };
      },
    ],
  ]);

  const ctx = {
    配置,
    注册能力(名, 函数) {
      注册的能力.set(名, 函数);
    },
    async 取能力(名) {
      if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
      return 能力表.get(名);
    },
    发事件() {},
    订阅() {
      return () => {};
    },
  };

  return { ctx, 注册的能力, 登记的工具, 发出去的, 放进池的, 项目记忆 };
}

/** 装上插件，并把两个能力拿出来。 */
async function 备好(选项) {
  const 环境 = 造环境(选项);
  await setup(环境.ctx);
  return {
    ...环境,
    记对齐: 环境.注册的能力.get("拆活.记对齐"),
    拆活: 环境.注册的能力.get("拆活.拆活"),
  };
}

async function 先对齐(环境, 项目) {
  return 环境.记对齐({
    项目,
    主人原话: "先做这个项目，别急着动手",
    要什么: "一份能用的结果",
    做到什么程度算完: "测试全过",
    怎么验: "跑测试看到全部通过",
  });
}

function 一块(给谁 = "锤子") {
  return {
    给谁,
    现象: "现在只有空架子",
    照哪做: "照任务单做",
    怎么验: "跑测试",
    回一句: "做完回执",
  };
}

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

let 退出码 = 0;

try {
  if (是坏样本) {
    // 坏样本：任务池.放 永远不成，等于去掉第 2 条里「开关开着调任务池.放」那段。
    const 坏 = await 备好({
      配置: { 拆活: { 派单走任务池: true } },
      池行为: () => {
        throw new Error("坏样本：任务池那段被去掉了");
      },
    });
    try {
      await 先对齐(坏, "坏样本项目");
      const 结果 = await 坏.拆活({ 项目: "坏样本项目", 块: [一块("锤子")] });
      assert.equal(结果.走任务池几块, 1, "开关开着，这一块该走任务池");
      assert.deepEqual(结果.消息编号们, ["任务0001"]);
      assert.match(坏.项目记忆.get("坏样本项目"), /块1 · 锤子 · 任务\d+ · 状态:已派/);
      console.error("拆活坏样本没被抓住：去掉调任务池.放 那段，第 2 条居然也过了");
      退出码 = 0;
    } catch {
      console.error("拆活坏样本按预期失败：去掉调任务池.放 那段，第 2 条过不了");
      退出码 = 1;
    }
  } else {
    // 1. 默认关：和以前完全一样，走交流.发，块行是消息编号。
    const 主 = await 备好({});
    assert.ok(主.记对齐 && 主.拆活, "记对齐和拆活两个能力都要注册");
    assert.equal(主.登记的工具.length, 2);
    assert.ok(主.登记的工具.every((项) => 项.类型 === "专属"), "两个工具都该是专属");
    assert.equal(主.登记的工具[0].来源插件, "拆活");
    assert.match(主.登记的工具[1].说明, /消息编号或任务编号/);

    await 先对齐(主, "默认项目");
    const 默认结果 = await 主.拆活({
      项目: "默认项目",
      块: [一块("锤子"), 一块("版本之子")],
      缺口: [{ 缺什么: "看图片", 选: "去补", 说明: "现在没有看图能力" }],
    });
    assert.equal(默认结果.派出去几块, 2);
    assert.deepEqual(默认结果.消息编号们, ["消息-1", "消息-2"]);
    assert.equal(默认结果.走任务池几块, 0);
    assert.equal(默认结果.失败们, undefined);
    assert.equal(默认结果.警告们, undefined);
    assert.equal(主.放进池的.length, 0, "默认关着不该调任务池.放");
    assert.equal(主.发出去的.length, 3, "两块派单 + 一个去补派单");
    assert.equal(主.发出去的[0].调用者.名字, "脑壳");

    const 默认记忆 = 主.项目记忆.get("默认项目");
    assert.match(默认记忆, /块1 · 锤子 · 消息-1 · 状态:已派/);
    assert.match(默认记忆, /块2 · 版本之子 · 消息-2 · 状态:已派/);
    assert.match(默认记忆, /看图片 · 去补 · 说明：现在没有看图能力 · 派单：消息-3/);

    const 清单 = JSON.parse(fs.readFileSync(path.join(根, "共享", "项目清单.json"), "utf8"));
    assert.equal(清单.项目["默认项目"].归谁, "脑壳");

    // 2. 开关开着，任务池收了：块行写任务<编号>，不带消息编号和正文。
    const 走池 = await 备好({ 配置: { 拆活: { 派单走任务池: true } } });
    await 先对齐(走池, "池项目");
    const 池结果 = await 走池.拆活({ 项目: "池项目", 块: [一块("锤子")] });
    assert.equal(池结果.派出去几块, 1);
    assert.equal(池结果.走任务池几块, 1);
    assert.deepEqual(池结果.消息编号们, ["任务0001"]);
    assert.equal(走池.发出去的.length, 0, "任务池收了就不该再发消息");
    assert.equal(走池.放进池的.length, 1);

    const 放参数 = 走池.放进池的[0];
    assert.equal(放参数.谁派的, "脑壳");
    assert.equal(放参数.给谁, "锤子");
    assert.equal(放参数.同一件事, "池项目-块1");
    assert.equal(放参数.现象, "现在只有空架子");
    assert.equal(放参数.照哪做, "照任务单做");
    assert.equal(放参数.怎么验, "跑测试");
    assert.equal(放参数.回一句, "做完回执");
    assert.equal(Object.hasOwn(放参数, "消息编号"), false, "不该传消息编号");
    assert.equal(Object.hasOwn(放参数, "正文"), false, "不传正文，让任务池自己拼");
    assert.match(走池.项目记忆.get("池项目"), /块1 · 锤子 · 任务0001 · 状态:已派/);

    // 3. 任务池收不了：开着「进不了池就走消息」就退回交流.发。
    const 退消息 = await 备好({
      配置: { 拆活: { 派单走任务池: true } },
      池行为: () => ({ 收了: false, 原因: "任务池没开" }),
    });
    await 先对齐(退消息, "退消息项目");
    const 退结果 = await 退消息.拆活({ 项目: "退消息项目", 块: [一块("锤子")] });
    assert.equal(退消息.放进池的.length, 1);
    assert.equal(退消息.发出去的.length, 1, "收不了要退回去发消息");
    assert.deepEqual(退结果.消息编号们, ["消息-1"]);
    assert.equal(退结果.走任务池几块, 0);
    assert.match(退消息.项目记忆.get("退消息项目"), /块1 · 锤子 · 消息-1 · 状态:已派/);

    // 4. 任务池被拒：派失败，不调交流.发。
    const 被拒 = await 备好({
      配置: { 拆活: { 派单走任务池: true } },
      池行为: () => ({
        收了: false,
        被拒: true,
        原因: "派单缺：怎么验；四件事要分开写，各一句",
      }),
    });
    await 先对齐(被拒, "被拒项目");
    const 拒结果 = await 被拒.拆活({ 项目: "被拒项目", 块: [一块("锤子")] });
    assert.equal(被拒.发出去的.length, 0, "被拒不该退回去发消息");
    assert.equal(被拒.放进池的.length, 1);
    assert.equal(拒结果.派出去几块, 0);
    assert.equal(拒结果.走任务池几块, 0);
    assert.equal(拒结果.失败们[0].原因, "派单缺：怎么验；四件事要分开写，各一句");
    assert.match(被拒.项目记忆.get("被拒项目"), /块1 · 锤子 · 派失败：派单缺/);

    // 6. 缺口「去补」也走任务池：缺口行写 派单：任务<编号>。
    const 缺口池 = await 备好({ 配置: { 拆活: { 派单走任务池: true } } });
    await 先对齐(缺口池, "缺口项目");
    const 缺结果 = await 缺口池.拆活({
      项目: "缺口项目",
      块: [一块("锤子")],
      缺口: [
        { 缺什么: "看图片", 选: "去补", 说明: "现在没有看图能力" },
        { 缺什么: "发布渠道", 选: "问主人", 说明: "飞书还是微信要主人定" },
      ],
    });
    assert.equal(缺口池.放进池的.length, 2, "一块 + 一个去补缺口");
    const 缺口放 = 缺口池.放进池的[1];
    assert.equal(缺口放.给谁, "锤子");
    assert.equal(缺口放.同一件事, "缺口项目-缺口1");
    assert.equal(缺口放.现象, "缺能力：看图片");
    assert.match(缺口放.照哪做, /写一个插件，能做 看图片/);
    assert.equal(缺口放.谁派的, "脑壳");
    assert.equal(缺结果.走任务池几块, 1, "走任务池几块只算块");
    const 缺口记忆 = 缺口池.项目记忆.get("缺口项目");
    assert.match(缺口记忆, /看图片 · 去补 · 说明：现在没有看图能力 · 派单：任务0002/);
    assert.match(缺口记忆, /发布渠道 · 问主人/);

    // 没对齐的项目照样拒拆。
    await assert.rejects(主.拆活({ 项目: "没对齐", 块: [一块("锤子")] }), /先跟主人对齐/);

    console.log(
      "拆活自检通过：默认走消息、走任务池、收不了退回、被拒、缺口都按预期",
    );
  }
} catch (错误) {
  console.error(`拆活自检出错：${错误?.stack ?? 错误}`);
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
