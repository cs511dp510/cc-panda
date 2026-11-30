// 动静自检：用临时根，不碰项目里的 data/ 和 共享/。
// 正常：心声、通知板各造一条区间内、一条区间外；待办板先看一次基线、再加一行；
//       第二次 动静.自从 只返回区间内的三条，按时间排。
// 坏样本：复制一份核心、拿掉按时间过滤那段，区间外那条就会被收进来 → 必须报（退出非 0）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { 建动静 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生动静自检-"));
const 根 = path.join(临时, "项目");

const 基点 = Date.parse("2026-11-07T12:00:00.000Z");
const 现在毫秒 = 基点 + 5 * 60 * 1000;
const ISO = (毫秒) => new Date(毫秒).toISOString();

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

function 造数据() {
  fs.rmSync(path.join(根, "data"), { recursive: true, force: true });
  fs.rmSync(path.join(根, "共享"), { recursive: true, force: true });

  写文件(
    path.join(根, "data", "插件", "心声", "锤子.jsonl"),
    [
      JSON.stringify({ 时间: ISO(基点 + 60_000), 结果: "做完", 一句话: "修好了登录" }),
      JSON.stringify({ 时间: ISO(基点 - 60_000), 结果: "卡住", 一句话: "区间外的心声" }),
      "",
    ].join("\n"),
  );

  写文件(
    path.join(根, "共享", "通知板.md"),
    [
      "# 通知板",
      "",
      `${ISO(基点 + 120_000)} · 锤子 · 通知一动`,
      `${ISO(基点 - 120_000)} · 锤子 · 区间外的通知`,
      "",
    ].join("\n"),
  );

  写文件(path.join(根, "共享", "待办板.md"), "# 待办板\n\n- 老待办\n");
}

/** 第一次只看基线，然后加一行待办，第二次才是要验的结果。 */
async function 查(建 = 建动静) {
  const 动静 = 建({ 根, 现在: () => new Date(现在毫秒) });
  const 第一次 = await 动静.自从({ 自从: ISO(基点) });
  fs.appendFileSync(path.join(根, "共享", "待办板.md"), "- 新待办\n", "utf8");
  const 第二次 = await 动静.自从({ 自从: ISO(基点) });
  return { 第一次, 第二次 };
}

let 退出码 = 0;

try {
  if (是坏样本) {
    const 源 = fs.readFileSync(path.join(插件目录, "核心.mjs"), "utf8");
    const 原句 = `    条们 = 条们.filter((项) => {
      const 时间 = Date.parse(项.时间);
      return Number.isFinite(时间) && 时间 >= 自从毫秒 && 时间 <= 到毫秒;
    });`;
    if (!源.includes(原句)) {
      console.error("动静坏样本没做成：核心.mjs 里找不到按时间过滤那一段");
      退出码 = 0;
    } else {
      const 坏文件 = path.join(临时, "核心-坏样本.mjs");
      fs.writeFileSync(坏文件, 源.replace(原句, "    // 坏样本：故意拿掉按时间过滤"), "utf8");
      const 坏的 = await import(pathToFileURL(坏文件).href);

      造数据();
      const { 第二次 } = await 查(坏的.建动静);
      const 收进来了 = 第二次.条们.some((项) => String(项.内容).includes("区间外"));
      if (收进来了) {
        console.error("动静坏样本按预期被抓住：拿掉时间过滤，区间外那条就收进来了");
        退出码 = 1;
      } else {
        console.error("动静坏样本没被抓住：拿掉时间过滤，区间外那条还是没进来");
        退出码 = 0;
      }
    }
  } else {
    造数据();
    const { 第一次, 第二次 } = await 查();

    assert.equal(第一次.条们.length, 2, "第一次看只记待办板基线，不该报新待办");
    assert.deepEqual(
      第二次.条们.map((项) => 项.来源),
      ["心声", "通知板", "待办板"],
      "只该收区间内的三条，按时间排",
    );
    assert.match(第二次.条们[0].内容, /做完：修好了登录/);
    assert.equal(第二次.条们[1].内容, "通知一动");
    assert.match(第二次.条们[2].内容, /新待办/);

    const 时间们 = 第二次.条们.map((项) => Date.parse(项.时间));
    assert.deepEqual(时间们, [...时间们].sort((甲, 乙) => 甲 - 乙), "要按时间先后排");
    assert.equal(第二次.一共, 3);
    assert.equal(第二次.截掉, 0);
    assert.ok(
      !JSON.stringify(第二次.条们).includes("区间外"),
      "区间外的那条不该收进来",
    );

    console.log("动静自检通过：只收区间内的三条，按时间排，区间外的不收");
  }
} catch (错误) {
  console.error(`动静自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(临时, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
