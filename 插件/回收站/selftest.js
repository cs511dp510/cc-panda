// 回收站自检：用临时根，不碰真的废纸篓。
// 正常：删除进兜底目录、台账一行、能找回、原位置有东西不覆盖、个人层和资料库拒删。
// 坏样本：个人层里的东西必须被拒；没拒就说明保护是摆设。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建回收站 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生回收站自检-"));
const 库键 = "个人笔记" + "库";
const 库目录 = path.join(根, "假资料库");
const 配置 = { 回收站: "项目内", du超时毫秒: 5000, [库键]: { 路径: [库目录], 允许读: false } };

fs.mkdirSync(path.join(根, "共享", "台账"), { recursive: true });
fs.mkdirSync(库目录, { recursive: true });

const 回收站 = 建回收站({ 根, 配置 });

function 读台账() {
  const 文件 = path.join(根, "共享", "台账", "清理.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

let 退出码 = 0;

try {
  if (是坏样本) {
    const 隐私 = path.join(根, "个人层", "隐私.txt");
    fs.mkdirSync(path.dirname(隐私), { recursive: true });
    fs.writeFileSync(隐私, "不该被删", "utf8");

    let 拒了 = false;
    try {
      await 回收站.删({ 路径: 隐私, 为什么: "自检坏样本", 谁要删的: "锤子" });
    } catch (错误) {
      拒了 = /个人层/.test(String(错误?.message ?? 错误));
    }

    if (拒了 && fs.existsSync(隐私)) {
      console.error("回收站坏样本按预期被拒：个人层里的东西删不掉");
      退出码 = 1;
    } else {
      console.error("回收站坏样本没被拒：个人层里的东西居然被删了");
      退出码 = 0;
    }
  } else {
    // 正常删一个文件：进兜底目录，台账一行。
    const 文件 = path.join(根, "垃圾", "甲.txt");
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    fs.writeFileSync(文件, "甲的内容", "utf8");

    const 删结果 = await 回收站.删({
      路径: 文件,
      为什么: "自检：清掉测试文件",
      谁要删的: "锤子",
    });
    assert.equal(删结果.删了, true);
    assert.equal(删结果.方式, "项目内兜底");
    assert.equal(fs.existsSync(文件), false, "删完原位置不该还在");
    assert.ok(fs.existsSync(删结果.现在在哪), "兜底目录里应该有这个东西");

    const 台账 = 读台账();
    assert.equal(台账.length, 1);
    const 行 = 台账[0];
    for (const 键 of ["编号", "时间", "什么", "原位置", "现在在哪", "多大KB", "为什么", "谁要删的"]) {
      assert.ok(行[键] !== undefined && 行[键] !== null, `台账缺字段：${键}`);
    }
    assert.equal(行.原位置, 文件);
    assert.equal(行.为什么, "自检：清掉测试文件");
    assert.equal(行.谁要删的, "锤子");

    // 按编号找回。
    const 找回 = await 回收站.找回({ 编号: 删结果.编号 });
    assert.equal(找回.找回了, true);
    assert.equal(fs.readFileSync(文件, "utf8"), "甲的内容");

    // 原位置已经有东西：不覆盖，报出来。
    const 删2 = await 回收站.删({ 路径: 文件, 为什么: "再删一次", 谁要删的: "版本之子" });
    fs.writeFileSync(文件, "后来放的东西", "utf8");
    const 找回2 = await 回收站.找回({ 编号: 删2.编号 });
    assert.equal(找回2.找回了, false);
    assert.match(找回2.原因, /不覆盖/);
    assert.equal(fs.readFileSync(文件, "utf8"), "后来放的东西");

    // 个人层拒删。
    const 隐私 = path.join(根, "个人层", "隐私.txt");
    fs.mkdirSync(path.dirname(隐私), { recursive: true });
    fs.writeFileSync(隐私, "隐私", "utf8");
    await assert.rejects(
      回收站.删({ 路径: 隐私, 为什么: "自检", 谁要删的: "锤子" }),
      /个人层/,
    );
    assert.ok(fs.existsSync(隐私), "拒删以后东西要还在");

    // 原来的资料库拒删。
    const 库文件 = path.join(库目录, "资料.md");
    fs.writeFileSync(库文件, "资料", "utf8");
    await assert.rejects(
      回收站.删({ 路径: 库文件, 为什么: "自检", 谁要删的: "锤子" }),
      /资料库|Obsidian/,
    );
    assert.ok(fs.existsSync(库文件), "拒删以后资料库里的东西要还在");

    // 不存在的东西：说清楚。
    await assert.rejects(
      回收站.删({ 路径: path.join(根, "没有这个.txt"), 为什么: "自检" }),
      /不存在/,
    );

    console.log("回收站自检通过：删除、台账、找回、不覆盖、个人层和资料库拒删都按预期");
  }
} catch (错误) {
  console.error(`回收站自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
