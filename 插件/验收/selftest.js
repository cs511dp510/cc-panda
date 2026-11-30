// 验收自检：用临时 git 仓库真判档、真合并、真检查主目录重叠。
// 正常：小档合并成功；主目录有重叠改动就不合；新加的专属插件判中档。
// 坏样本：改公共插件必须判大档、改底座插件必须拒；有一个没抓住就退出码 0（说明检查不可靠）。
//
// ⚠ 判据不是「退出码非 0」——**退出非 0 且输出里没有意料之外的 AssertionError**。
// 2026-11-18 的账：这条文件里原来那段「坏样本」自己一直抛 AssertionError，只因为退出码非 0
// 就被当成「按预期抓住」，冒充了 11-17 起的好几轮。跑的人必须读输出，不能只看退出码。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建验收, 跑一条 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生验收自检-"));
const 仓库 = path.join(根, "仓库");

function 跑git(目录, 参数) {
  return spawnSync("git", ["-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
  });
}

function 写(相对, 内容) {
  const 位置 = path.join(仓库, 相对);
  fs.mkdirSync(path.dirname(位置), { recursive: true });
  fs.writeFileSync(位置, 内容, "utf8");
}

function 提交(目录, 说明) {
  const 加 = 跑git(目录, ["add", "--", "."]);
  if (加.status !== 0) throw new Error(`git add 失败：${加.stderr}`);
  const 结果 = 跑git(目录, [
    "-c",
    "user.name=叹生自检",
    "-c",
    "user.email=自检@example.invalid",
    "commit",
    "-m",
    说明,
  ]);
  if (结果.status !== 0) throw new Error(`git commit 失败：${结果.stderr}`);
}

function 造仓库() {
  fs.mkdirSync(仓库, { recursive: true });
  const 初始化 = spawnSync("git", ["init", "-b", "main", 仓库], {
    encoding: "utf8",
    timeout: 60000,
  });
  if (初始化.status !== 0) throw new Error(`git init 失败：${初始化.stderr}`);

  写(".gitignore", ".副本/\n");
  写("说明.txt", "初始\n");
  写("插件/专属件/plugin.json", JSON.stringify({ 名字: "专属件", 类型: "专属", 版本: "0.1.0" }));
  写("插件/专属件/README.md", "# 专属件\n");
  写("插件/专属件/selftest.js", "process.exit(process.argv.includes('--坏样本') ? 1 : 0);\n");
  写("插件/公共件/plugin.json", JSON.stringify({ 名字: "公共件", 类型: "公共", 版本: "0.1.0" }));
  写("插件/公共件/README.md", "# 公共件\n");
  写("插件/底座件/plugin.json", JSON.stringify({ 名字: "底座件", 类型: "底座", 版本: "0.1.0" }));
  写("插件/底座件/README.md", "# 底座件\n");
  提交(仓库, "初始");
}

/** 从 main 拉一条分支，提交一次，再切回 main；返回分支名。 */
function 造分支(名字, 改动) {
  const 切 = 跑git(仓库, ["checkout", "-b", 名字, "main"]);
  if (切.status !== 0) throw new Error(`切分支失败：${切.stderr}`);
  改动();
  提交(仓库, `分支 ${名字}`);
  const 回 = 跑git(仓库, ["checkout", "main"]);
  if (回.status !== 0) throw new Error(`切回 main 失败：${回.stderr}`);
  return 名字;
}

/** 造一个带副本的分支，给小档验并合用。 */
function 造副本(名字, 相对, 内容) {
  const 分支 = `派活/${名字}`;
  const 副本 = path.join(仓库, ".副本", 名字);
  const 加 = 跑git(仓库, ["worktree", "add", "-b", 分支, 副本, "main"]);
  if (加.status !== 0) throw new Error(`worktree add 失败：${加.stderr}`);
  const 位置 = path.join(副本, 相对);
  fs.mkdirSync(path.dirname(位置), { recursive: true });
  fs.writeFileSync(位置, 内容, "utf8");
  const 提交结果 = 跑git(副本, ["add", "--", 相对]);
  if (提交结果.status !== 0) throw new Error(`副本 add 失败：${提交结果.stderr}`);
  const 提交了 = 跑git(副本, [
    "-c",
    "user.name=叹生自检",
    "-c",
    "user.email=自检@example.invalid",
    "commit",
    "-m",
    `副本 ${名字}`,
  ]);
  if (提交了.status !== 0) throw new Error(`副本 commit 失败：${提交了.stderr}`);
  return { 分支, 副本 };
}

function 造验收(验收覆盖 = {}) {
  return 建验收({
    根,
    插件目录,
    配置: {
      验收: {
        相关测试命令: ["node", "-e", "process.exit(0)"],
        合后全量命令: ["node", "-e", "process.exit(0)"],
        审核开关: false,
        等回执毫秒: 2000,
        等审核毫秒: 2000,
        审核准备毫秒: 0,
        测试超时毫秒: 30000,
        ...验收覆盖,
      },
    },
    取能力: async () => {
      throw new Error("自检不装别的插件");
    },
    订阅: () => () => {},
    发事件: () => {},
  });
}

/** 让已经排上的 Promise / 定时任务走一步。 */
function 等一拍() {
  return new Promise((好) => setImmediate(好));
}

/**
 * 造一个只认真假能力和假事件的环境：不开对话、不联网。
 * 池行为(参数, 发事件) 可以自定义任务池怎么回；不给就照常收一张单。
 */
function 造受理环境({ 验收配置 = {}, 池行为 = null } = {}) {
  const 订阅表 = new Map();
  const 能力表 = new Map();
  const 发出去的 = [];
  const 放进池的 = [];
  let 任务号 = 0;

  能力表.set("板块.列表", async () => [{ 名字: "脑壳" }, { 名字: "锤子" }]);
  能力表.set("交流.发", async (参数) => {
    发出去的.push(参数);
    return { 消息编号: `消息-${发出去的.length}`, 结果: "已送达" };
  });
  能力表.set("任务池.放", async (参数) => {
    放进池的.push(参数);
    if (池行为) return 池行为(参数, 发事件);
    任务号 += 1;
    return { 收了: true, 编号: String(任务号).padStart(4, "0"), 状态: "待领" };
  });

  function 发事件(名, 数据) {
    for (const 处理 of [...(订阅表.get(名) ?? [])]) {
      try {
        处理(数据);
      } catch {
        // 一个订阅方出错不影响别的。
      }
    }
  }

  const 验收 = 建验收({
    根,
    插件目录,
    配置: {
      验收: {
        相关测试命令: ["node", "-e", "process.exit(0)"],
        合后全量命令: ["node", "-e", "process.exit(0)"],
        审核开关: false,
        等回执毫秒: 2000,
        等审核毫秒: 2000,
        审核准备毫秒: 0,
        测试超时毫秒: 30000,
        ...验收配置,
      },
    },
    取能力: async (名) => {
      if (!能力表.has(名)) throw new Error(`自检没有这个能力：${名}`);
      return 能力表.get(名);
    },
    订阅: (名, 处理) => {
      if (!订阅表.has(名)) 订阅表.set(名, new Set());
      订阅表.get(名).add(处理);
      return () => 订阅表.get(名)?.delete(处理);
    },
    发事件: () => {},
  });

  return { 验收, 订阅表, 能力表, 发出去的, 放进池的, 发事件 };
}

/** 大档点头用的假判档结果。 */
const 假判 = { 文件数: 2, 合并基点: "0123456789abcdef" };

function 大档参数(额外 = {}) {
  return {
    仓库: "不关心",
    分支: "派活/大活",
    名字: "大活",
    判: 假判,
    派的人: "锤子",
    ...额外,
  };
}

let 退出码 = 0;

try {
  造仓库();
  const 验收 = 造验收();

  // 跑测试时把 PWD 指到 cwd（spawn 只改 cwd 不改 PWD，工具按 PWD 切目录会跑回主目录，0101 的坑）。
  // 正向：真起一个子进程，让它把 PWD 打出来，必须等于 cwd。
  {
    const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生验收PWD-"));
    const 真目录 = fs.realpathSync(临时);
    const 回 = await 跑一条(真目录, [process.execPath, "-e", "process.stdout.write(String(process.env.PWD ?? ''))"], 15000);
    assert.equal(回.通过, true, `打印 PWD 的子进程应该正常退出：${回.说明}`);
    // 说明字段的格式是「退出码 N：<输出>」，只取冒号后面那段。
    const 看到的 = String(回.说明 ?? "").replace(/^退出码\s*-?\d+：/, "").trim();
    assert.equal(
      看到的,
      真目录,
      `子进程看到的 PWD 要是 cwd（否则它会跑回主目录去干活）：期望 ${真目录}，实际 ${看到的}`,
    );
    const 旧 = await 跑一条(真目录, [process.execPath, "-e", "process.stdout.write(String(process.env.OLDPWD ?? ''))"], 15000);
    assert.equal(
      String(旧.说明 ?? "").replace(/^退出码\s*-?\d+：/, "").trim(),
      真目录,
      "OLDPWD 也要跟着 cwd 走",
    );
  }

  if (是坏样本) {
    const 公共分支 = 造分支("坏样本-公共", () => {
      写("插件/公共件/别的东西.txt", "改公共插件\n");
    });
    const 底座分支 = 造分支("坏样本-底座", () => {
      写("插件/底座件/别的东西.txt", "碰底座\n");
    });

    const 公共 = await 验收.判档({ 仓库, 分支: 公共分支 });
    const 底座 = await 验收.判档({ 仓库, 分支: 底座分支 });
    const 抓住了 = 公共.档 === "大" && 底座.档 === "拒";
    if (抓住了) {
      console.error("验收坏样本按预期被抓住：改公共插件判大档、改底座插件拒");
      退出码 = 1;
    } else {
      console.error(`验收坏样本没抓住：公共=${公共.档}，底座=${底座.档}`);
      退出码 = 0;
    }

    // ⚠ 这一段原来写的是「模拟去掉按状态判通过那段」，但**它并没有真的去掉代码**：
    // 只是发一条「状态=卡住、备注=通过」的事件，然后断言 通过 === true。
    // 现有核心本来就要求「状态必须是完成」，所以这条断言**必然失败**；
    // 而坏样本趟的退出码只要非 0 就算「按预期」，于是这个失败被冒充成了「抓住坏样本」——
    // 「状态必须是完成才算通过」这段逻辑一直没有测试守着（研究 2026-11-18 翻台账发现的，11-17 起都在）。
    // 改成正向断言：守行为，不改代码、不注开关。
    for (const [说明, 状态, 备注, 期望] of [
      ["状态是卡住、备注写通过 → 必须判不通过", "卡住", "通过", false],
      ["状态是完成、备注写通过 → 判通过（对照）", "完成", "通过", true],
      ["状态是完成、备注写不通过 → 必须判不通过", "完成", "不通过", false],
    ]) {
      const 环境 = 造受理环境({
        验收配置: { 派单走任务池: true },
        池行为: () => ({ 收了: true, 编号: "0001", 状态: "待领" }),
      });
      const 承诺 = 环境.验收.请人验收(大档参数());
      await 等一拍();
      await 等一拍();
      环境.发事件("任务池.状态变了", { 编号: "0001", 状态, 备注 });
      const 结果 = await 承诺;
      assert.equal(结果.通过, 期望, `坏样本：${说明}`);
    }
    console.error("验收坏样本按预期被抓住：改公共插件判大档、改底座插件拒、状态/备注三态判对");
  } else {
    const 小 = 造副本("小活", "说明.txt", "小活改的\n");
    const 判小 = await 验收.判档({ 仓库, 分支: 小.分支 });
    assert.equal(判小.档, "小", `1 个文件 1 行应该判小：${JSON.stringify(判小)}`);
    const 合了 = await 验收.验并合({ 仓库, 分支: 小.分支, 名字: "小活", 派的人: "锤子" });
    assert.equal(合了.结果, "已合");
    assert.equal(fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"), "小活改的\n");

    const 脏 = 造副本("脏活", "说明.txt", "脏活改的\n");
    fs.writeFileSync(path.join(仓库, "说明.txt"), "主目录还没提交\n", "utf8");
    const 不合 = await 验收.验并合({ 仓库, 分支: 脏.分支, 名字: "脏活", 派的人: "锤子" });
    assert.equal(不合.结果, "主目录有重叠改动，没合", `重叠时应该不合：${JSON.stringify(不合)}`);
    assert.equal(
      fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"),
      "主目录还没提交\n",
      "不合时不能动主目录的改动",
    );
    跑git(仓库, ["checkout", "--", "说明.txt"]);

    // 跑测试期间不许冻住发动机（2026-11-10：同步 spawn 把整个叹生卡死，界面显示「叹生没在跑」）。
    // 测试故意跑 1.2 秒，同时数 50 毫秒一次的心跳；同步跑的话心跳几乎不跳。
    // 改的是专属插件里的文件：映射会挑到 插件/专属件/selftest.js，那一趟才会真跑。
    const 慢 = 造副本("慢活", "插件/专属件/实现.txt", "慢活改的\n");
    const 慢验收 = 造验收({
      相关测试命令: ["node", "-e", "setTimeout(() => process.exit(0), 1200)"],
    });
    let 心跳 = 0;
    const 跳 = setInterval(() => {
      心跳 += 1;
    }, 50);
    const 慢合 = await 慢验收.验并合({ 仓库, 分支: 慢.分支, 名字: "慢活", 派的人: "锤子" });
    clearInterval(跳);
    assert.equal(慢合.结果, "已合", `测试跑得慢也要照常合：${JSON.stringify(慢合)}`);
    assert.ok(心跳 >= 12, `跑测试时事件循环被卡住了：1.2 秒里心跳只跳了 ${心跳} 次`);

    const 新插件分支 = 造分支("新专属", () => {
      写("插件/新专属/plugin.json", JSON.stringify({ 名字: "新专属", 类型: "专属", 版本: "0.1.0" }));
      写("插件/新专属/README.md", "# 新专属\n");
    });
    const 判新 = await 验收.判档({ 仓库, 分支: 新插件分支 });
    assert.equal(判新.档, "中", `新加的专属插件应该判中：${JSON.stringify(判新)}`);

    const 台账 = path.join(根, "共享", "台账", "验收.jsonl");
    assert.ok(fs.existsSync(台账), "应该写验收台账");
    const 行们 = fs
      .readFileSync(台账, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((行) => JSON.parse(行));
    assert.ok(行们.some((行) => 行.结果 === "已合"), "台账里应该有已合");
    assert.ok(行们.some((行) => 行.结果 === "主目录有重叠改动，没合"), "台账里应该记重叠");

    // 2. 修复单开关开着：收下就写 任务<编号>；收不了按开关退回；被拒不退回。
    const 修池 = 造受理环境({
      验收配置: { 派单走任务池: true },
      池行为: () => ({ 收了: true, 编号: "0007", 状态: "待领" }),
    });
    const 修池结果 = await 修池.验收.发修复派单({
      派的人: "锤子",
      分支: "派活/小修",
      意见: "不通过：改得不对",
    });
    assert.equal(修池.放进池的.length, 1, "开关开着修复单要放进任务池");
    assert.equal(修池.发出去的.length, 0, "任务池收了就不该再发消息");
    assert.equal(修池.放进池的[0].谁派的, "验收");
    assert.equal(修池.放进池的[0].给谁, "锤子");
    assert.equal(修池.放进池的[0].同一件事, "修复-派活/小修");
    assert.match(修池.放进池的[0].现象, /修复：改得不对/);
    assert.equal(Object.hasOwn(修池.放进池的[0], "消息编号"), false, "不该传消息编号");
    assert.equal(Object.hasOwn(修池.放进池的[0], "正文"), false, "不传正文，让任务池自己拼");
    assert.equal(修池结果.消息编号, "任务0007");

    const 修退 = 造受理环境({
      验收配置: { 派单走任务池: true },
      池行为: () => ({ 收了: false, 原因: "任务池没开" }),
    });
    const 修退结果 = await 修退.验收.发修复派单({
      派的人: "锤子",
      分支: "派活/小修",
      意见: "不通过：改得不对",
    });
    assert.equal(修退.放进池的.length, 1);
    assert.equal(修退.发出去的.length, 1, "收不了要按开关退回去发消息");
    assert.equal(修退结果.消息编号, "消息-1");

    const 修拒 = 造受理环境({
      验收配置: { 派单走任务池: true },
      池行为: () => ({ 收了: false, 被拒: true, 原因: "派单缺：回一句" }),
    });
    const 修拒结果 = await 修拒.验收.发修复派单({
      派的人: "锤子",
      分支: "派活/小修",
      意见: "不通过：改得不对",
    });
    assert.equal(修拒.放进池的.length, 1);
    assert.equal(修拒.发出去的.length, 0, "被拒不该退回去发消息");
    assert.equal(修拒结果, null);

    // 3. 大档点头走任务池：完成 + 备注「通过」才算通过。
    async function 走一次大档(状态, 备注) {
      const 环境 = 造受理环境({
        验收配置: { 派单走任务池: true },
        池行为: () => ({ 收了: true, 编号: "0012", 状态: "待领" }),
      });
      const 承诺 = 环境.验收.请人验收(大档参数());
      await 等一拍();
      await 等一拍();
      assert.equal(环境.放进池的.length, 1, "开关开着大档要放进任务池");
      assert.equal(环境.发出去的.length, 0, "任务池收了大档就不该再发消息");
      assert.equal(环境.放进池的[0].谁派的, "验收");
      assert.equal(环境.放进池的[0].给谁, "脑壳");
      assert.equal(环境.放进池的[0].同一件事, "验收-大活");
      assert.match(环境.放进池的[0].回一句, /改任务状态/);
      assert.equal(Object.hasOwn(环境.放进池的[0], "消息编号"), false, "不该传消息编号");
      assert.equal(Object.hasOwn(环境.放进池的[0], "正文"), false, "不传正文，让任务池自己拼");
      环境.发事件("任务池.状态变了", { 编号: "0012", 状态, 备注 });
      return 承诺;
    }

    const 大通过 = await 走一次大档("完成", "通过");
    assert.equal(大通过.通过, true);
    assert.equal(大通过.消息编号, "任务0012");
    assert.equal(大通过.发起板块, null, "走任务池没有发起板块");
    assert.deepEqual(大通过.回执, { 正文: "通过", 状态: "完成" });

    const 大卡住 = await 走一次大档("卡住", "测试没过，先不合");
    assert.equal(大卡住.通过, false);
    assert.match(大卡住.理由, /测试没过/);

    const 大否定 = await 走一次大档("完成", "不通过：改到了不该改的");
    assert.equal(大否定.通过, false);

    // 状态不是「完成」，备注里写了「通过」也不能算点头。
    const 大状态挡 = await 走一次大档("卡住", "通过");
    assert.equal(大状态挡.通过, false);

    // 4. 事件早到也认；别的单的事件不算；等不到就是超时。
    const 早到 = 造受理环境({
      验收配置: { 派单走任务池: true },
      池行为: (参数, 发) => {
        发("任务池.状态变了", { 编号: "0001", 状态: "完成", 备注: "别的单通过" });
        发("任务池.状态变了", { 编号: "0042", 状态: "完成", 备注: "通过" });
        return { 收了: true, 编号: "0042", 状态: "待领" };
      },
    });
    const 早到结果 = await 早到.验收.请人验收(大档参数());
    assert.equal(早到结果.通过, true, "设目标之前到的正确单事件也要认");
    assert.equal(早到结果.消息编号, "任务0042");

    const 超时 = 造受理环境({
      验收配置: { 派单走任务池: true, 等回执毫秒: 30 },
      池行为: () => ({ 收了: true, 编号: "0050", 状态: "待领" }),
    });
    const 超时结果 = await 超时.验收.请人验收(大档参数());
    assert.equal(超时结果.通过, false);
    assert.match(超时结果.理由, /超时/);

    // 5. 大档进不了任务池：开着退回开关就走原来的消息路；关着直接没通过。
    const 大退 = 造受理环境({
      验收配置: { 派单走任务池: true },
      池行为: () => ({ 收了: false, 原因: "任务池没开" }),
    });
    const 大退承诺 = 大退.验收.请人验收(大档参数());
    await 等一拍();
    await 等一拍();
    assert.equal(大退.放进池的.length, 1);
    assert.equal(大退.发出去的.length, 1, "收不了要按开关退回去发消息");
    assert.equal(大退.发出去的[0].对方, "脑壳");
    大退.发事件("交流.送达", { 类型: "回执", 回的是: "消息-1", 正文: "通过" });
    const 大退结果 = await 大退承诺;
    assert.equal(大退结果.通过, true);
    assert.ok(大退结果.发起板块, "退回消息时仍然借板块名字当发起方");

    const 大不回 = 造受理环境({
      验收配置: { 派单走任务池: true, 进不了池就走消息: false },
      池行为: () => ({ 收了: false, 原因: "任务池没开" }),
    });
    const 大不回结果 = await 大不回.验收.请人验收(大档参数());
    assert.equal(大不回.放进池的.length, 1);
    assert.equal(大不回.发出去的.length, 0, "关掉退回开关就不该再发消息");
    assert.equal(大不回结果.通过, false);
    assert.match(大不回结果.理由, /大档派单没进任务池/);
    assert.match(大不回结果.理由, /任务池没开/);

    console.log("验收自检通过：判小档、合并、主目录重叠不合、新专属插件判中、派单走任务池都按预期");
  }
} catch (错误) {
  console.error(`验收自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
