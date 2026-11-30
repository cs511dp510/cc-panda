// 快照自检：用临时目录，真存、真退。
// 正常：存一份、台账有记录、退回后文件回到原样；新建的文件退回后进归档，不是删掉。
// 坏样本：故意把快照文件弄没（模拟「存的时候没复制」），退回必须报错；不报就说明检查不可靠。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建快照 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生快照自检-"));

function 读台账() {
  const 文件 = path.join(根, "data", "插件", "快照", "台账.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split("\n")
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

let 退出码 = 0;

try {
  const 快照 = 建快照({ 根, 配置: { 快照保留天数: 30 } });

  const 已有 = path.join(根, "笔记.txt");
  fs.writeFileSync(已有, "原来的内容\n", "utf8");

  const { 快照编号 } = 快照.存({ 对话编号: "对话-自检", 名字: "自检", 路径: 已有 });
  const 行 = 读台账().find((项) => 项.编号 === 快照编号);
  assert.ok(行, "台账里应该有一行");
  assert.equal(行.路径, "笔记.txt");
  assert.equal(行.新建, false);
  assert.ok(fs.existsSync(path.join(根, 行.快照位置)), "快照文件应该真的复制出来了");

  if (是坏样本) {
    // 故意把快照文件删掉，模拟「存的时候没复制」。
    fs.rmSync(path.join(根, 行.快照位置));
    const 列表 = 快照.列表({});
    if (列表.some((项) => 项.编号 === 快照编号)) {
      throw new Error("坏样本还在「能退回」列表里");
    }
    let 报错了 = false;
    try {
      快照.退回({ 快照编号 });
    } catch {
      报错了 = true;
    }
    if (报错了) {
      console.error("快照坏样本按预期被抓住：没复制就不让退回");
      退出码 = 1;
    } else {
      console.error("快照坏样本居然退回去了：检查没抓住");
      退出码 = 0;
    }
  } else {
    fs.writeFileSync(已有, "改坏的内容\n", "utf8");
    快照.退回({ 快照编号 });
    assert.equal(fs.readFileSync(已有, "utf8"), "原来的内容\n", "退回后应该回到原样");
    assert.ok(快照.列表({}).some((项) => 项.编号 === 快照编号), "退回前的快照本身也能再退");

    // 新建的文件退回 = 挪进归档，不删。
    const 新文件 = path.join(根, "新文件.txt");
    const 新 = 快照.存({ 对话编号: "对话-自检", 名字: "自检", 路径: 新文件 });
    assert.equal(读台账().find((项) => 项.编号 === 新.快照编号).新建, true);
    fs.writeFileSync(新文件, "新建的内容\n", "utf8");
    快照.退回({ 快照编号: 新.快照编号 });
    assert.ok(!fs.existsSync(新文件), "新建的文件退回后不该留在原位置");
    const 归档 = path.join(根, "data", "归档", "快照退回", 新.快照编号, "新文件.txt");
    assert.ok(fs.existsSync(归档), "新建的文件应该挪进归档");

    // 统一名字：新写进台账的「谁」去掉「板块-」；按板块名找人，旧写法也找得到。
    const 起点 = new Date(Date.now() - 60 * 1000).toISOString();
    const 存一个 = (实例, 名字, 文件名) => {
      const 文件 = path.join(根, 文件名);
      fs.writeFileSync(文件, "原来\n", "utf8");
      const { 快照编号 } = 实例.存({ 对话编号: "对话-自检", 名字, 路径: 文件 });
      fs.writeFileSync(文件, "改坏\n", "utf8");
      return { 文件, 快照编号 };
    };
    const 谁是 = (编号) => 读台账().find((项) => 项.编号 === 编号).谁;
    const 旧写法 = 建快照({ 根, 配置: { 快照保留天数: 30, 统一名字: false } });
    const 甲 = 存一个(快照, "板块-锤子", "甲.txt");
    const 乙 = 存一个(旧写法, "板块-锤子", "乙.txt");
    const 丙 = 存一个(快照, "锤子-帮手-3", "丙.txt");
    const 丁 = 存一个(快照, "脑壳", "丁.txt");
    const 内容 = (项) => fs.readFileSync(项.文件, "utf8");
    assert.equal(谁是(甲.快照编号), "锤子", "统一名字开着：写进台账的是「锤子」，不是「板块-锤子」");
    assert.equal(谁是(乙.快照编号), "板块-锤子", "统一名字关着：原样写");
    assert.equal(谁是(丙.快照编号), "锤子-帮手-3", "帮手的名字保留，查是谁干的");

    // 按某个帮手找：只退它自己的。
    assert.equal(快照.退回({ 谁: "锤子-帮手-3", 之后: 起点 }).退回了.length, 1);
    assert.equal(内容(丙), "原来\n");
    assert.equal(内容(甲), "改坏\n", "找帮手时不该连别人一起退");

    // 按板块名找：板块-锤子（旧）、锤子-帮手-3、锤子 都算，脑壳不算。
    assert.equal(快照.退回({ 谁: "锤子", 之后: 起点 }).退回了.length, 3, "找锤子要连旧写法和帮手一起找到");
    assert.equal(内容(甲), "原来\n");
    assert.equal(内容(乙), "原来\n", "旧台账里的「板块-锤子」也要找到");
    assert.equal(内容(丁), "改坏\n", "别的板块不能被退回");

    // 开关关掉：一字不差才算。
    assert.equal(旧写法.退回({ 谁: "锤子", 之后: 起点 }).退回了.length, 1, "统一名字关着：只认写成「锤子」的那一行");

    console.log("快照自检通过：存、退回、新建文件进归档、名字统一都按预期");
  }
} catch (错误) {
  console.error(`快照自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
