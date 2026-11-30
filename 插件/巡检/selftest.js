// 巡检自检：用临时目录造假的大户和缓存，不扫真的家目录。
// 正常：能找到大文件夹和缓存、只看看不删、主动删时调回收站、写共享层、通知板一行。
// 坏样本：个人层里的缓存必须不算可再生的垃圾；算进去了就说明保护是摆设。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建巡检 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");

function 写文件(路径, 大小 = 0) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, Buffer.alloc(大小, 97));
}

function 收(根) {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

let 退出码 = 0;

try {
  if (是坏样本) {
    const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生巡检坏样本-"));
    try {
      写文件(path.join(根, "个人层", "缓存", "node_modules", "包", "index.js"), 4096);
      写文件(path.join(根, "个人层", "隐私.log"), 1024);
      写文件(path.join(根, "正常", "node_modules", "包", "index.js"), 4096);

      const 巡检 = 建巡检({
        根,
        配置: {
          巡检范围: [根],
          巡检深度: 4,
          扫描时间上限毫秒: 5000,
          大户取前几: 10,
          可再生产出上限: 50,
          主动删: false,
          du超时毫秒: 5000,
        },
      });
      const 结果 = await 巡检.跑({ 主动删: false });
      const 路径们 = 结果.可再生.map((项) => 项.路径);
      const 正常找到了 = 路径们.some((项) => 项.includes(`${path.sep}正常${path.sep}`));

      if (!正常找到了) {
        console.error("巡检坏样本自检本身没跑起来：正常目录里的 node_modules 都没找到");
        退出码 = 1;
      } else if (路径们.some((项) => 项.includes(`${path.sep}个人层${path.sep}`))) {
        console.error("巡检坏样本没被拦住：个人层里的缓存被当成可再生的垃圾");
        退出码 = 0;
      } else {
        console.error("巡检坏样本按预期被拦住：个人层里的缓存不算垃圾");
        退出码 = 1;
      }
    } finally {
      收(根);
    }
  } else {
    const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生巡检自检-"));
    try {
      const 范围 = path.join(根, "巡检区");
      写文件(path.join(范围, "大户", "大文件.bin"), 300 * 1024);
      写文件(path.join(范围, "项目", "node_modules", "包", "index.js"), 100 * 1024);
      写文件(path.join(范围, "项目", "日志.log"), 10 * 1024);
      写文件(path.join(范围, "项目", ".DS_Store"), 128);

      const 删过的 = [];
      const 巡检 = 建巡检({
        根,
        配置: {
          巡检范围: [范围],
          巡检深度: 4,
          扫描时间上限毫秒: 5000,
          大户取前几: 10,
          可再生产出上限: 50,
          主动删: true,
          du超时毫秒: 5000,
        },
        取能力: async (名) => {
          if (名 !== "回收站.删") throw new Error(`没有这个能力：${名}`);
          return async ({ 路径, 为什么, 谁要删的 }) => {
            删过的.push({ 路径, 为什么, 谁要删的 });
            const 目标 = path.join(根, "data", "回收站", "自检", `${删过的.length}-${path.basename(路径)}`);
            fs.mkdirSync(path.dirname(目标), { recursive: true });
            fs.renameSync(路径, 目标);
            return { 删了: true, 现在在哪: 目标 };
          };
        },
      });

      const 只看 = await 巡检.跑({ 主动删: false });
      assert.equal(只看.磁盘.错误, undefined, `磁盘信息应该能读到：${只看.磁盘.错误 ?? ""}`);
      assert.ok(只看.磁盘.总量KB > 0, "磁盘总量应该大于 0");
      assert.ok(
        只看.大户.some((项) => 项.路径.endsWith(`${path.sep}大户`)),
        `大户里应该有「大户」：${JSON.stringify(只看.大户)}`,
      );
      assert.ok(
        只看.可再生.some((项) => 项.名称 === "node_modules"),
        "可再生的垃圾里应该有 node_modules",
      );
      assert.ok(
        只看.可再生.some((项) => 项.名称 === "日志.log"),
        "可再生的垃圾里应该有 日志.log",
      );
      assert.ok(fs.existsSync(path.join(范围, "项目", "node_modules")), "只看不删时不该动东西");

      // 默认不删：配置里不写「主动删」、调用时也不传，不能动任何东西（删东西要先问主人）。
      const 默认巡检 = 建巡检({
        根,
        配置: {
          巡检范围: [范围],
          巡检深度: 4,
          扫描时间上限毫秒: 5000,
          大户取前几: 10,
          可再生产出上限: 50,
          du超时毫秒: 5000,
        },
        取能力: async (名) => {
          throw new Error(`默认巡检不该去拿能力：${名}`);
        },
      });
      const 默认结果 = await 默认巡检.跑();
      assert.ok(默认结果.可再生.length >= 2, "默认也要把可清理的列出来");
      assert.equal(默认结果.清理.清了几样, 0, "默认不该删任何东西");
      assert.equal(默认结果.清理.失败.length, 0, "默认不该尝试去删");
      assert.ok(fs.existsSync(path.join(范围, "项目", "node_modules")), "默认不删：node_modules 还在");
      assert.ok(fs.existsSync(path.join(范围, "项目", "日志.log")), "默认不删：日志还在");

      const 结果 = await 巡检.跑({ 主动删: true });
      assert.ok(删过的.length >= 2, `主动删应该至少删两样，实际 ${删过的.length}`);
      assert.ok(
        删过的.every((项) => 项.为什么 === "巡检：可再生的垃圾" && 项.谁要删的 === "版本之子"),
        "删的时候要写清为什么、谁要删的",
      );
      assert.equal(fs.existsSync(path.join(范围, "项目", "node_modules")), false);
      assert.equal(fs.existsSync(path.join(范围, "项目", "日志.log")), false);

      const 快照 = JSON.parse(fs.readFileSync(path.join(根, "共享", "体检快照.json"), "utf8"));
      for (const 键 of ["时间", "磁盘", "大户", "可再生"]) {
        assert.ok(快照[键] !== undefined, `体检快照缺字段：${键}`);
      }
      const 区域 = fs.readFileSync(path.join(根, "共享", "区域", "版本之子.md"), "utf8");
      assert.match(区域, /## 现状/);
      assert.match(区域, /巡检时间/);
      const 通知 = fs.readFileSync(path.join(根, "共享", "通知板.md"), "utf8");
      assert.match(通知, /版本之子 · 清了 \d+ 样/);

      console.log("巡检自检通过：磁盘、大户、可再生、只看不删、主动删、共享层结果都按预期");
    } finally {
      收(根);
    }
  }
} catch (错误) {
  console.error(`巡检自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
}

process.exit(退出码);
