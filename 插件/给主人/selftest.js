// 给主人自检：用临时根和假能力，不碰项目里的 data/ 和 共享/。
// 正常：开关打开，板块「甲」说一条「发现」→ 文件最上面是这条、信箱一行未读、收到新消息事件；
//       再回话 → 状态变已回、回话追加、假「发动机.发一句话」收到那句话。
// 坏样本：种类写「随便」还被收下了 → 必须报（退出非 0）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建给主人 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生给主人自检-"));

const 事件们 = [];
const 发出去的 = [];

const 假取能力 = async (名) => {
  if (名 === "板块.对话编号") {
    return async ({ 名字 }) => ({ 名字, 对话编号: `板块-${名字}` });
  }
  if (名 === "发动机.发一句话") {
    return async (参数) => {
      发出去的.push(参数);
      return { 已收下: true };
    };
  }
  throw new Error(`找不到能力：${名}`);
};

const 给主人 = 建给主人({
  根,
  配置: { 给主人: { 开: true } },
  发事件: (名, 数据) => 事件们.push({ 名, 数据 }),
  取能力: 假取能力,
});

function 读(相对) {
  return fs.readFileSync(path.join(根, 相对), "utf8");
}

function 信箱行们() {
  return 读("data/插件/给主人/信箱.jsonl")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

let 退出码 = 0;

try {
  if (是坏样本) {
    let 被收下了 = false;
    try {
      给主人.说({ 调用者: { 名字: "甲" }, 种类: "随便", 内容: "瞎写的" });
      被收下了 = true;
    } catch (错误) {
      console.error(`给主人坏样本按预期被拦住：${错误.message}`);
    }
    if (被收下了) {
      console.error("给主人坏样本没被拦住：种类写「随便」居然被收下了");
      退出码 = 0;
    } else {
      退出码 = 1;
    }
  } else {
    // 1. 说一条「发现」：编号、文件最上面、信箱一行、事件一次。
    const 说的 = 给主人.说({
      调用者: { 名字: "板块-甲" }, // 防回退（2026-11-07）：工具带来的是对话名，要认成板块「甲」
      种类: "发现",
      内容: "备份盘快满了，我先把旧日志清了。",
    });
    assert.match(说的.编号, /^给主人-\d{8}-\d{6}-\d{4}$/, `编号格式不对：${说的.编号}`);
    assert.ok(说的.时间, "应该返回时间");

    const 文件 = 读("共享/给主人.md");
    const 行们 = 文件.split(/\r?\n/);
    const 标题 = 行们.findIndex((行) => /^#\s+/.test(行));
    assert.ok(标题 >= 0, "共享/给主人.md 应该有标题");
    const 第一条 = 行们.findIndex((行, 序) => 序 > 标题 && /^##\s+/.test(行));
    assert.ok(第一条 > 标题, "标题下面应该有这一条");
    assert.match(
      行们[第一条],
      new RegExp(`^## .+ · 甲 · 发现　${说的.编号}$`),
      "最新一条应在标题下面最上面",
    );
    assert.equal(行们[第一条 + 1], "备份盘快满了，我先把旧日志清了。");

    const 信箱 = 信箱行们();
    assert.equal(信箱.length, 1, "信箱应该多一行");
    assert.equal(信箱[0].编号, 说的.编号);
    assert.equal(信箱[0].谁, "甲");
    assert.equal(信箱[0].种类, "发现");
    assert.equal(信箱[0].状态, "未读");
    assert.deepEqual(信箱[0].回话, []);

    assert.equal(事件们.length, 1, "应该收到一次新消息事件");
    assert.equal(事件们[0].名, "给主人.新消息");
    assert.equal(事件们[0].数据.编号, 说的.编号);
    assert.equal(事件们[0].数据.谁, "甲");

    // 2. 列：最新在前，未读能筛。
    assert.equal(给主人.列().length, 1);
    assert.equal(给主人.列({ 只看未读: true }).length, 1);

    // 3. 回话：追加回话、状态已回、发进甲的主对话。
    const 回话 = await 给主人.回话({
      编号: 说的.编号,
      内容: "收到，先别清，等我看看。",
      从哪: "飞书",
    });
    assert.equal(回话.状态, "已回");
    assert.equal(回话.发进对话, true, `回话应该发进对话：${JSON.stringify(回话)}`);

    const 回话后 = 信箱行们();
    assert.equal(回话后[0].状态, "已回");
    assert.equal(回话后[0].回话.length, 1);
    assert.equal(回话后[0].回话[0].内容, "收到，先别清，等我看看。");
    assert.equal(回话后[0].回话[0].从哪, "飞书");

    assert.equal(发出去的.length, 1, "应该发一句话进板块对话");
    assert.equal(发出去的[0].对话编号, "板块-甲");
    assert.match(发出去的[0].文字, /^主人回你（关于 给主人-/);
    assert.match(发出去的[0].文字, /收到，先别清，等我看看。$/);

    assert.equal(事件们.length, 2, "回话也应该发一次事件");
    assert.equal(事件们[1].名, "给主人.回话了");

    // 4. 已读：状态改成已读。
    const 已读 = 给主人.已读({ 编号: 说的.编号 });
    assert.equal(已读.状态, "已读");
    assert.equal(信箱行们()[0].状态, "已读");

    // 5. 总开关关着：直接退回，不写文件、不发事件。
    const 关的 = 建给主人({
      根,
      配置: { 给主人: { 开: false } },
      发事件: () => {
        throw new Error("关着不该发事件");
      },
      取能力: 假取能力,
    });
    const 关的结果 = 关的.说({ 调用者: { 名字: "甲" }, 种类: "发现", 内容: "不该写进去" });
    assert.equal(关的结果, "给主人发消息的开关关着，先记进心声");
    assert.equal(信箱行们().length, 1, "关着不该多写一行");
    assert.ok(!读("共享/给主人.md").includes("不该写进去"));

    console.log("给主人自检通过：说、文件、信箱、事件、列、回话、已读、总开关都按预期");
  }
} catch (错误) {
  console.error(`给主人自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
