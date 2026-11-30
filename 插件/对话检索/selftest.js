// 对话检索自检：造临时对话目录，不碰项目里的 data/。
// 正常：关键词（一个词/一组词全中）、thinking 命中会标出来、工具结果不算、条数、摘录长度上限（标【】）、
// 前后上下文、角色过滤、最早最晚、扫描文件上限（按改动时间倒序）、参数校验、登记工具、只读。
// 坏样本三样都必须被抓住（退出非 0）：①默认角色改成只认 user；②数组关键词退化成「有一个就中」；③摘录不截断。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { 建对话检索, 北京时间 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);
const 是坏样本 = process.argv.includes("--坏样本");

const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生对话检索自检-"));

/** 自检里的检索都用这个：显式开「允许自报板块」（脚本直调没有调用者，线上没这条路）。 */
function 建自报档(模块, 参数 = {}) {
  return 模块.建对话检索({ ...参数, 允许自报板块: true });
}

const 对话目录 = path.join(临时根, "data", "插件", "发动机", "对话");

function 消息(角色, 文字, 时间) {
  return { type: "message", timestamp: 时间, message: { role: 角色, content: [{ type: "text", text: 文字 }] } };
}

/** 记录文件里第一条 message：system + sections.preamble（认归属就看它）。 */
function 前言(文字, 时间) {
  return { type: "message", timestamp: 时间, message: { role: "system", content: "", sections: { preamble: 文字 } } };
}

function 写(文件名, 行们) {
  fs.mkdirSync(对话目录, { recursive: true });
  fs.writeFileSync(
    path.join(对话目录, 文件名),
    行们.map((行) => (typeof 行 === "string" ? 行 : JSON.stringify(行))).join("\n") + "\n",
    "utf8",
  );
}

function 造数据() {
  // 甲：真说过的话、thinking 里也提过、工具结果里也有（工具结果不算）。
  写("2026-11-10T02-00-00-000Z_aaaa.jsonl", [
    { type: "session", id: "aaaa", timestamp: "2026-11-10T02:00:00.000Z" },
    前言("你是 锤子 的分身", "2026-11-10T02:00:00.500Z"),
    消息("user", "这次的旧决定是只跑相关的测试", "2026-11-10T02:00:01.000Z"),
    {
      type: "message",
      timestamp: "2026-11-10T02:00:02.000Z",
      message: {
        role: "assistant",
        content: [
          { type: "thinking", thinking: "先想着只跑相关的那些文件" },
          { type: "text", text: "好的，我去跑。" },
        ],
      },
    },
    消息("assistant", "只跑相关 和 全量 这两件事都记下来了", "2026-11-10T02:00:03.000Z"),
    消息("toolResult", "只跑相关 只是工具输出", "2026-11-10T02:00:04.000Z"),
    "{这行是半截坏 JSON",
  ]);

  // 乙：用来看前后上下文。
  写("2026-11-11T02-00-00-000Z_bbbb.jsonl", [
    前言("你是 锤子 的分身", "2026-11-11T02:00:00.500Z"),
    消息("user", "前面那句话", "2026-11-11T02:00:01.000Z"),
    消息("user", "中间那句 目标词 在这里", "2026-11-11T02:00:02.000Z"),
    消息("assistant", "后面那句话", "2026-11-11T02:00:03.000Z"),
  ]);

  // 丙：只用来看「扫到最新那个文件就停」。
  写("2026-11-09T02-00-00-000Z_cccc.jsonl", [
    前言("你是 锤子 的分身", "2026-11-09T02:00:00.500Z"),
    消息("user", "只有丙说过的词", "2026-11-09T02:00:01.000Z"),
  ]);

  // 丁：另一个板块（研究）的对话，锤子一律不许查到。
  写("2026-11-10T03-00-00-000Z_ddd.jsonl", [
    前言("你是 研究 的帮手", "2026-11-10T03:00:00.500Z"),
    消息("user", "研究的暗号 只跑相关 绝密内容", "2026-11-10T03:00:01.000Z"),
  ]);

  // 戊：preamble 认不出归属的对话，只许当个数跳过。
  写("2026-11-10T04-00-00-000Z_eee.jsonl", [
    消息("user", "不明暗号 只跑相关 不明内容", "2026-11-10T04:00:01.000Z"),
  ]);
}

const 检索 = 建自报档({ 建对话检索 }, { 根: 临时根 });
let 退出码 = 0;

/** 假发动机：只留登记口和工具列表。 */
function 造假发动机() {
  const 工具们 = [];
  return {
    登记工具: async (参数) => {
      工具们.push({ 工具名: 参数.工具名, 来源插件: 参数.来源插件, 类型: 参数.类型 });
      return { 登记了: true };
    },
    工具列表: () => [...工具们],
  };
}

function 造ctx(发动机) {
  const 能力们 = new Map();
  return {
    配置: {},
    能力们,
    注册能力: (名, 函数) => 能力们.set(名, 函数),
    取能力: (名) => {
      if (名 === "发动机.登记工具") return 发动机.登记工具;
      const 有 = 能力们.get(名);
      if (!有) throw new Error(`没有这个能力：${名}`);
      return 有;
    },
    发事件: () => {},
  };
}

try {
  if (是坏样本) {
    const 源 = fs.readFileSync(path.join(插件目录, "核心.mjs"), "utf8");

    const 换 = (原句, 换成) => {
      if (!源.includes(原句)) return null;
      const 坏文件 = path.join(临时根, `核心-坏样本-${Math.random().toString(36).slice(2, 8)}.mjs`);
      fs.writeFileSync(坏文件, 源.replace(原句, 换成), "utf8");
      return 坏文件;
    };

    造数据();

    let 抓住了几样 = 0;

    // 坏样本一：默认角色改成只认 user，assistant 那条（和 thinking 那条）就查不到了。
    {
      const 坏文件 = 换(
        `if (角色 ? 消息.角色 === 角色 : 消息.角色 === "user" || 消息.角色 === "assistant") {`,
        `if (角色 ? 消息.角色 === 角色 : 消息.角色 === "user") { // 坏样本：只认 user`,
      );
      if (!坏文件) console.error("对话检索坏样本没做成：核心.mjs 里找不到默认角色那一行");
      else {
        const 坏的 = await import(pathToFileURL(坏文件).href);
        const 结果 = await 建自报档(坏的, { 根: 临时根 }).查({ 板块: "锤子", 关键词: "只跑相关" });
        if (!结果.结果.some((条) => 条.角色 === "assistant")) {
          console.error("对话检索坏样本一按预期被抓住：默认只认 user，assistant 就查不到了");
          抓住了几样 += 1;
        } else console.error("对话检索坏样本一没被抓住：改成只认 user，assistant 还是查得到");
      }
    }

    // 坏样本二：数组关键词退化成「有一个就中」，两个词只中一个的也会被算命中。
    {
      const 坏文件 = 换(
        `                if (位置 < 0) {`,
        `                if (false) { // 坏样本：缺词也算命中`,
      );
      if (!坏文件) console.error("对话检索坏样本没做成：核心.mjs 里找不到缺词判断那一行");
      else {
        const 坏的 = await import(pathToFileURL(坏文件).href);
        const 结果 = await 建自报档(坏的, { 根: 临时根 }).查({ 板块: "锤子", 关键词: ["只跑相关", "一个谁都没说过的词"] });
        if (结果.命中条数 > 0) {
          console.error("对话检索坏样本二按预期被抓住：缺词也算命中，一组词就退化成「有一个就中」");
          抓住了几样 += 1;
        } else console.error("对话检索坏样本二没被抓住：缺词还是不算命中");
      }
    }

    // 坏样本三：摘录不截断，长度上限就失效了。
    {
      const 坏文件 = 换(
        `摘录: 做摘录(正文, 词们, 设置.摘录最多字, 首位),`,
        `摘录: 做摘录(正文, 词们, 100000, 首位), // 坏样本：不截断`,      );
      if (!坏文件) console.error("对话检索坏样本没做成：核心.mjs 里找不到摘录上限那一行");
      else {
        const 坏的 = await import(pathToFileURL(坏文件).href);
        const 长话 = `只跑相关${"啊".repeat(400)}`;
        写("2026-11-12T02-00-00-000Z_dddd.jsonl", [
          前言("你是 锤子 的分身", "2026-11-12T02:00:00.500Z"),
          消息("user", 长话, "2026-11-12T02:00:01.000Z"),
        ]);
        const 结果 = await 建自报档(坏的, { 根: 临时根, 配置: { 对话检索: { 摘录最多字: 30 } } }).查({ 板块: "锤子", 关键词: "只跑相关", 条数: 1 });
        if (结果.结果[0] && 结果.结果[0].摘录.length > 30) {
          console.error(`对话检索坏样本三按预期被抓住：不截断，摘录成了 ${结果.结果[0].摘录.length} 字`);
          抓住了几样 += 1;
        } else console.error("对话检索坏样本三没被抓住：不截断，摘录还是短的");
      }
    }

    // 坏样本四：把归属过滤整段删掉（回到全库扫），锤子就能查到研究的对话、归属不明的也带出来。
    {
      const 好结果 = await 建自报档({ 建对话检索 }, { 根: 临时根 }).查({ 板块: "锤子", 关键词: "只跑相关", 条数: 50 });
      const 坏文件 = 换(
        `      if (!归属) {
        归属不明文件数 += 1;
        continue;
      }
      if (归属 !== 板块) {
        别的板块跳过 += 1;
        continue;
      }`,
        `      // 坏样本：不过滤归属，全库都算本板块`,
      );
      if (!坏文件) console.error("对话检索坏样本没做成：核心.mjs 里找不到归属过滤那一段");
      else {
        const 坏的 = await import(pathToFileURL(坏文件).href);
        const 结果 = await 建自报档(坏的, { 根: 临时根 }).查({ 板块: "锤子", 关键词: "只跑相关", 条数: 50 });
        const 全文 = JSON.stringify(结果);
        if (结果.结果.some((条) => 条.文件名.includes("ddd")) || 全文.includes("绝密内容") || 结果.命中条数 > 好结果.命中条数) {
          console.error("对话检索坏样本四按预期被抓住：不过滤归属，研究那边和归属不明的都查到了");
          抓住了几样 += 1;
        } else console.error("对话检索坏样本四没被抓住：不过滤归属，还是只回锤子自己的");
      }
    }

    退出码 = 抓住了几样 === 4 ? 1 : 0;
    if (抓住了几样 !== 4) console.error(`对话检索坏样本只抓住了 ${抓住了几样} 样，应该 4 样`);
  } else {
    造数据();

    const 快照 = () =>
      fs
        .readdirSync(对话目录)
        .sort()
        .map((名) => {
          const 信息 = fs.statSync(path.join(对话目录, 名));
          return `${名}:${信息.size}:${信息.mtimeMs}`;
        });

    test("1. 一个词能查到：thinking 命中也算并标出来，工具结果不算", async () => {
      const { 命中条数, 结果 } = await 检索.查({ 板块: "锤子", 关键词: "只跑相关" });
      assert.ok(命中条数 >= 2, `至少 user 和 assistant 各一条，实际 ${命中条数}`);
      assert.ok(结果.every((条) => 条.角色 === "user" || 条.角色 === "assistant"), "工具结果不该出现");
      assert.ok(结果.every((条) => 条.文件名.endsWith(".jsonl")), "每条都要带文件名");
      assert.ok(结果.every((条) => typeof 条.时间 === "string" && 条.时间.length === 19), "每条都要带时间");
      assert.ok(结果.every((条) => 条.摘录.includes("【只跑相关】")), `摘录里要标出关键词：${JSON.stringify(结果)}`);
      assert.ok(结果.some((条) => 条.块类型 === "thinking"), `thinking 命中要标出来：${JSON.stringify(结果)}`);
      assert.ok(!结果.some((条) => 条.摘录.includes("工具输出")), "工具结果里的同一句不该被搜出来");
    });

    test("2. 一组词要全都出现才算命中", async () => {
      assert.equal((await 检索.查({ 板块: "锤子", 关键词: ["只跑相关", "全量"] })).命中条数, 1);
      assert.equal((await 检索.查({ 板块: "锤子", 关键词: ["只跑相关", "一个谁都没说过的词"] })).命中条数, 0);
    });

    test("3. 条数与摘录长度上限（可调）", async () => {
      assert.equal((await 检索.查({ 板块: "锤子", 关键词: "只跑相关", 条数: 1 })).命中条数, 1, "条数=1 只回 1 条");
      const 窄 = 建自报档({ 建对话检索 }, { 根: 临时根, 配置: { 对话检索: { 摘录最多字: 24 } } });
      const 结果 = (await 窄.查({ 板块: "锤子", 关键词: "只跑相关", 条数: 5 })).结果;
      assert.ok(结果.length > 0);
      for (const 条 of 结果) assert.ok(条.摘录.length <= 24, `摘录该不超过 24 字，实际 ${条.摘录.length}：${条.摘录}`);
    });

    test("4. 上下文带前后各一条", async () => {
      const 条 = (await 检索.查({ 板块: "锤子", 关键词: "目标词" })).结果[0];
      assert.ok(条, "该命中一条");
      assert.equal(条.上下文.length, 2);
      assert.match(条.上下文[0].摘录, /前面那句话/);
      assert.equal(条.上下文[0].角色, "user");
      assert.match(条.上下文[1].摘录, /后面那句话/);
      assert.equal(条.上下文[1].角色, "assistant");
    });

    test("5. 角色过滤只回那一种", async () => {
      const 结果 = (await 检索.查({ 板块: "锤子", 关键词: "只跑相关", 角色: "assistant" })).结果;
      assert.ok(结果.length > 0);
      assert.ok(结果.every((条) => 条.角色 === "assistant"));
    });

    test("6. 最早/最晚按北京时间筛", async () => {
      const 只乙 = (await 检索.查({ 板块: "锤子", 关键词: "只跑相关", 最早: "2026-11-11" })).结果;
      assert.ok(只乙.every((条) => 条.时间.startsWith("2026-11-11")), JSON.stringify(只乙));
      const 只要甲 = (await 检索.查({ 板块: "锤子", 关键词: "只跑相关", 最晚: "2026-11-10 23:59:59" })).结果;
      assert.ok(只要甲.length > 0 && 只要甲.every((条) => 条.时间.startsWith("2026-11-10")));
    });

    test("7. 扫描最多文件 + 按改动时间倒序：只扫最新的那个，旧的词就查不到", async () => {
      // 甲要排成最新；丙排成最旧，丁（研究）、戊（不明）排在中间。
      const 现在 = Date.now() / 1000;
      const 设时 = (文件名, 秒前) => fs.utimesSync(path.join(对话目录, 文件名), 现在 - 秒前, 现在 - 秒前);
      设时("2026-11-09T02-00-00-000Z_cccc.jsonl", 3000);
      设时("2026-11-10T03-00-00-000Z_ddd.jsonl", 2000);
      设时("2026-11-10T04-00-00-000Z_eee.jsonl", 1500);
      设时("2026-11-11T02-00-00-000Z_bbbb.jsonl", 100);
      设时("2026-11-10T02-00-00-000Z_aaaa.jsonl", 10);
      const 只一个 = 建自报档({ 建对话检索 }, { 根: 临时根, 配置: { 对话检索: { 扫描最多文件: 1 } } });
      assert.equal((await 只一个.查({ 板块: "锤子", 关键词: "只有丙说过的词" })).命中条数, 0, "只扫最新的一个文件，丙的词不该出现");
      assert.ok((await 只一个.查({ 板块: "锤子", 关键词: "只跑相关" })).命中条数 > 0, "最新的甲里那个词查得到");
    });

    test("8. 参数不对要报错", async () => {
      assert.rejects(async () => 检索.查({ 板块: "锤子",}), /关键词/);
      assert.rejects(async () => 检索.查({ 板块: "锤子", 关键词: "  " }), /关键词/);
      assert.rejects(async () => 检索.查({ 板块: "锤子", 关键词: "只跑相关", 条数: 0 }), /正整数/);
      assert.rejects(async () => 检索.查({ 板块: "锤子", 关键词: "只跑相关", 角色: "system" }), /user 或 assistant/);
      assert.rejects(async () => 检索.查({ 关键词: "只跑相关" }), /板块/, "不说是哪个板块就不查");
    });

    test("9. 目录不在、查不到都返回空，不报错", async () => {
      const 空 = 建自报档({ 建对话检索 }, { 根: 临时根, 配置: { 对话检索: { 对话目录: path.join(临时根, "没有这个目录") } } });
      assert.equal((await 空.查({ 板块: "锤子", 关键词: "只跑相关" })).命中条数, 0);
      assert.equal((await 检索.查({ 板块: "锤子", 关键词: "一个谁都没说过的词" })).命中条数, 0);
    });

    test("10. 装上后登记了工具「查对话历史」（公共、来源 对话检索）", async () => {
      process.env.TANSHENG_ROOT = 临时根;
      const { setup } = await import("./index.js");
      const 发动机 = 造假发动机();
      const ctx = 造ctx(发动机);
      await setup(ctx);
      assert.equal(typeof ctx.能力们.get("对话检索.查"), "function", "能力 对话检索.查 要注册上");
      const 工具 = 发动机.工具列表().find((项) => 项.工具名 === "查对话历史");
      assert.ok(工具, `工具列表里该有「查对话历史」：${JSON.stringify(发动机.工具列表())}`);
      assert.equal(工具.类型, "公共");
      assert.equal(工具.来源插件, "对话检索");
    });

    test("11. 北京时间换算", async () => {
      assert.equal(北京时间(new Date("2026-11-10T18:30:00.000Z")), "2026-11-11 02:30:00");
    });

    test("12. 只读：查完目录里的文件大小和改动时间一个都没变", async () => {
      const 之前 = 快照();
      await 检索.查({ 板块: "锤子", 关键词: "只跑相关", 条数: 50 });
      assert.deepEqual(快照(), 之前);
    });

    test("13. 跨板块拒绝：锤子查不到研究的对话，研究的关键词一个字都不露", async () => {
      const 结果 = await 检索.查({ 板块: "锤子", 关键词: "只跑相关", 条数: 50 });
      assert.ok(结果.命中条数 > 0, "锤子自己的命中还在");
      assert.ok(结果.结果.every((条) => !条.文件名.includes("ddd")), "研究那份不许命中");
      const 全文 = JSON.stringify(结果);
      for (const 词 of ["研究的暗号", "绝密内容"]) assert.ok(!全文.includes(词), `不该露出研究那边的「${词}」`);
      assert.ok(结果.别的板块跳过 >= 1, `该记着跳过别的板块的文件，实际 ${结果.别的板块跳过}`);

      // 研究查自己那边：反过来拿得到。
      const 研究側 = await 检索.查({ 板块: "研究", 关键词: "研究的暗号" });
      assert.equal(研究側.命中条数, 1, "研究该查得到自己那份");
      assert.equal(研究側.结果[0].文件名.includes("ddd"), true);
    });

    test("14. 归属不明：只给个数，一个字的正文都不带出来", async () => {
      const 结果 = await 检索.查({ 板块: "锤子", 关键词: "不明暗号" });
      assert.equal(结果.命中条数, 0, `归属不明的命中不许回：${结果.命中条数}`);
      assert.ok(结果.归属不明.文件数 >= 1, `该记着跳过归属不明的文件：${JSON.stringify(结果.归属不明)}`);
      assert.match(结果.归属不明.说明, /归属不明 \d+ 个文件已跳过/);
      assert.ok(!JSON.stringify(结果).includes("不明内容"), "归属不明的内容不该露出来");
    });

    test("15. 归属判定：发动机.列对话 的对话编号优先，没有才看 preamble", async () => {
      const 文件 = path.join(对话目录, "2026-11-10T05-00-00-000Z_fff.jsonl");
      写("2026-11-10T05-00-00-000Z_fff.jsonl", [
        前言("你是 研究 的帮手", "2026-11-10T05:00:00.500Z"),
        消息("user", "优先级暗号 在这里", "2026-11-10T05:00:01.000Z"),
      ]);
      const 板块表 = ["锤子", "研究"];
      const { 判归属 } = await import("./核心.mjs");
      assert.equal(await 判归属(文件, { 板块表 }), "研究", "没有列对话时按 preamble 兑底");
      assert.equal(
        await 判归属(文件, { 板块表, 归属表: new Map([[path.basename(文件), "板块-锤子-20261110-050000-0001"]]) }),
        "锤子",
        "列对话说了就能压过 preamble",
      );
    });

    test("16. 开关「开」关掉：直接拒，一个文件都不读（钩子作证）", async () => {
      const 读了 = [];
      const 关着 = 建自报档({ 建对话检索 }, {
        根: 临时根,
        配置: { 对话检索: { 开: false } },
        钩子: { 读了一个文件: (一) => 读了.push(一) },
      });
      const 结果 = await 关着.查({ 板块: "锤子", 关键词: "只跑相关" });
      assert.equal(结果.关着, true, `关掉时该明说关着：${JSON.stringify(结果)}`);
      assert.match(结果.说明, /检索关着/);
      assert.deepEqual(读了, [], `关掉时一个文件都不许读，实际读了 ${读了.length} 个`);
    });

    console.log(
      "对话检索自检通过：单词/一组词、thinking 标出、工具结果不算、条数与摘录上限、前后上下文、角色与时间筛、扫描上限、" +
        "只读、跨板块拒绝、归属不明只计数、归属优先级、开关真生效",
    );
  }
} catch (错误) {
  console.error(`对话检索自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
}

function 清临时目录() {
  try {
    fs.rmSync(临时根, { recursive: true, force: true });
  } catch {
    // 删不掉临时目录不算自检失败。
  }
}

test.after(清临时目录);

if (是坏样本) {
  清临时目录();
  process.exit(退出码);
}
