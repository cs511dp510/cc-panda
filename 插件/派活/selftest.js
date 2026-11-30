// 派活自检：用临时目录和临时 git 仓库，真建副本、真跑假派活、真收事件。
// 正常：建副本、假派活在副本里提交、派活.干完 报退出码 0；缺项退回；同时开满 3 个就拒开；
//       到总时长上限就停掉（退出码 124、超时:true、日志有记录、进程真没了）；
//       上限 0 = 不限；上限之前干完不超时；超时算一次失败，连续两次后挂起；
//       干活进程真在副本里干活（cwd 和 PWD 都指副本，工具跟着 PWD 也跳不出副本）；
//       提示前面拼了「在副本干活、不许 cd 到主目录」；干活期间主目录多出改动 → 判不合并点出文件名；
//       坏值换回默认。
// 坏样本：仓库没忽略 .副本/ 必须拒绝；拿掉「到点停掉」那段（上限设 0），第 1 条必须失败；
//         拿掉「PWD 指到副本」那段（不修环境），工作目录那条必须失败。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建派活, 合设置, 读默认设置 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生派活自检-"));

// 假派活看到「睡 <秒>」就原地睡，不碰文件；专门用来测总时长上限。
const 睡提示 = "现象：干活工具一直在动但原地打转\n照哪做：睡 30 秒\n怎么验：看 data/插件/派活 里的日志";

function 跑git(目录, 参数) {
  return spawnSync("git", ["-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
  });
}

function 造仓库(名字 = "仓库", 忽略副本 = true) {
  const 仓库 = path.join(根, 名字);
  fs.mkdirSync(仓库, { recursive: true });
  const 初始化 = spawnSync("git", ["init", "-b", "main", 仓库], {
    encoding: "utf8",
    timeout: 60000,
  });
  if (初始化.status !== 0) throw new Error(`git init 失败：${初始化.stderr}`);
  if (忽略副本) fs.writeFileSync(path.join(仓库, ".gitignore"), ".副本/\n", "utf8");
  fs.writeFileSync(path.join(仓库, "说明.txt"), "原来\n", "utf8");
  跑git(仓库, ["add", "--", "."]);
  const 提交 = 跑git(仓库, [
    "-c",
    "user.name=叹生自检",
    "-c",
    "user.email=自检@example.invalid",
    "commit",
    "-m",
    "初始",
  ]);
  if (提交.status !== 0) throw new Error(`初始提交失败：${提交.stderr}`);
  return 仓库;
}

function 等事件(毫秒 = 10000) {
  let 解决;
  const 承诺 = new Promise((好) => {
    解决 = 好;
  });
  const 定时 = setTimeout(() => 解决(null), 毫秒);
  return {
    承诺,
    结束() {
      clearTimeout(定时);
    },
    收到(数据) {
      clearTimeout(定时);
      解决(数据);
    },
  };
}

function 起派活(覆盖 = {}, 测试用) {
  const 事件们 = [];
  const 派活 = 建派活({
    根,
    插件目录,
    配置: { 派活: { 默认工具: "假", ...覆盖 } },
    发事件: (名, 数据) => {
      if (名 === "派活.干完") 事件们.push(数据);
    },
    测试用,
  });
  return { 派活, 事件们 };
}

function 睡(毫秒) {
  return new Promise((解决) => setTimeout(解决, 毫秒));
}

async function 等条件(条件, 毫秒, 说明) {
  const 开始 = Date.now();
  while (Date.now() - 开始 < 毫秒) {
    if (条件()) return true;
    await 睡(20);
  }
  if (!条件()) console.error(`等超时：${说明}`);
  return 条件();
}

/** 等同一个名字的第 次数 个 派活.干完；等不到返回 null。 */
async function 等干完(事件们, 名字, 次数 = 1, 毫秒 = 15000) {
  const 开始 = Date.now();
  while (Date.now() - 开始 < 毫秒) {
    const 收到 = 事件们.filter((项) => 项.名字 === 名字);
    if (收到.length >= 次数) return 收到[次数 - 1];
    await 睡(20);
  }
  return null;
}

function 活着(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** 坏样本里第 1 条会故意失败，留着一个睡 30 秒的子进程；照 pid 补一刀。 */
function 刹车(pid文件) {
  let pid = 0;
  try {
    pid = Number(fs.readFileSync(pid文件, "utf8").trim());
  } catch {
    return;
  }
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // 已经没了。
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // 已经没了。
  }
}

/** 收掉副本和分支，模拟人工清理，好让同一个名字再派一次。 */
function 收掉副本(仓库, 名字) {
  const 副本 = path.join(仓库, ".副本", 名字);
  const 收 = 跑git(仓库, ["worktree", "remove", "--force", 副本]);
  if (收.status !== 0) {
    fs.rmSync(副本, { recursive: true, force: true });
    跑git(仓库, ["worktree", "prune"]);
  }
  跑git(仓库, ["branch", "-D", `派活/${名字}`]);
}

async function 跑基本检查() {
  const 仓库 = 造仓库();
  const 等 = 等事件();
  const 派活 = 建派活({
    根,
    插件目录,
    配置: { 派活: { 默认工具: "假" } },
    发事件: (名, 数据) => {
      if (名 === "派活.干完") 等.收到(数据);
    },
  });

  const 派 = await 派活.派({
    仓库,
    名字: "自检",
    提示: "改 结果.txt：派活自检",
    工具: "假",
    调用者: { 名字: "板块-锤子" },
  });
  assert.equal(派.名字, "自检");
  assert.equal(派.分支, "派活/自检");
  assert.ok(fs.existsSync(派.副本), "副本应该真的建出来");
  assert.ok(fs.existsSync(path.join(根, "data", "插件", "派活", "自检.log")), "日志应该写出来");

  const 事件 = await 等.承诺;
  等.结束();
  assert.ok(事件, "应该收到 派活.干完");
  assert.equal(事件.退出码, 0, `假派活应该成功：${JSON.stringify(事件)}`);
  assert.equal(事件.派的人, "锤子");
  assert.ok(!("超时" in 事件), "正常干完不该带 超时");

  const 提交数 = 跑git(派.副本, ["rev-list", "--count", "HEAD"]);
  assert.equal(Number(提交数.stdout.trim()), 2, "副本里应该多一个假派活的提交");
  assert.equal(fs.readFileSync(path.join(派.副本, "结果.txt"), "utf8"), "派活自检\n");
  assert.equal(跑git(仓库, ["rev-parse", "派活/自检"]).status, 0, "分支应该存在");

  // 缺「怎么验」的任务要退回，不建副本。
  let 缺项错误 = null;
  try {
    await 派活.派({
      仓库,
      名字: "缺项",
      提示: "现象：说明.txt 要改\n照哪做：改 说明.txt：好",
      工具: "假",
    });
  } catch (错误) {
    缺项错误 = 错误;
  }
  assert.ok(缺项错误, "缺「怎么验」应该退回");
  assert.match(String(缺项错误.message), /怎么验/);
  assert.ok(!fs.existsSync(path.join(仓库, ".副本", "缺项")), "缺项不该建副本");

  // 同时开 3 个：再派第 4 个要拒开，并报出开着的名字。
  fs.mkdirSync(path.join(仓库, ".副本", "占位甲"), { recursive: true });
  fs.mkdirSync(path.join(仓库, ".副本", "占位乙"), { recursive: true });
  let 并发错误 = null;
  try {
    await 派活.派({ 仓库, 名字: "第四件", 提示: "改 第四件.txt：好", 工具: "假" });
  } catch (错误) {
    并发错误 = 错误;
  }
  assert.ok(并发错误, "第 4 个活应该拒开");
  assert.match(String(并发错误.message), /占位甲/);
  assert.match(String(并发错误.message), /占位乙/);
  assert.match(String(并发错误.message), /先等一个干完/);
  assert.ok(!fs.existsSync(path.join(仓库, ".副本", "第四件")), "拒开时不该建副本");
}

/** 第 1 条：到总时长上限就停掉。坏样本会把上限设成 0（等于拿掉这段），这里必须失败。 */
async function 跑超时检查({
  上限分钟 = 90,
  用毫秒覆盖 = true,
  等毫秒 = 10000,
  名字 = "超时活",
  仓库名 = "仓库-超时",
} = {}) {
  const 仓库 = 造仓库(仓库名);
  const pid文件 = path.join(根, `${仓库名}.pid`);
  process.env.TANSHENG_FAKE_PID_FILE = pid文件;
  const { 派活, 事件们 } = 起派活(
    { 总时长上限分钟: 上限分钟, 停止等待秒: 1 },
    用毫秒覆盖 ? { 总时长毫秒: 800 } : null,
  );
  try {
    await 派活.派({ 仓库, 名字, 提示: 睡提示, 工具: "假" });
    const 事件 = await 等干完(事件们, 名字, 1, 等毫秒);
    assert.ok(事件, "到点应该停下来并发 派活.干完");
    assert.equal(事件.退出码, 124, `超时退出码应该是 124：${JSON.stringify(事件)}`);
    assert.equal(事件.超时, true, "超时事件要带 超时:true");
    assert.match(String(事件.错误), /超过总时长上限/);

    const 日志 = fs.readFileSync(path.join(根, "data", "插件", "派活", `${名字}.log`), "utf8");
    assert.match(日志, /超过总时长/);

    assert.ok(
      await 等条件(() => fs.existsSync(pid文件), 3000, "等假派活写下 pid"),
      "假派活应该写下 pid",
    );
    const pid = Number(fs.readFileSync(pid文件, "utf8").trim());
    assert.ok(Number.isInteger(pid) && pid > 0, `pid 应该是个正整数：${pid}`);
    assert.ok(
      await 等条件(() => !活着(pid), 3000, "等到点的进程真没了"),
      `到点后进程 ${pid} 不该还在`,
    );
  } finally {
    delete process.env.TANSHENG_FAKE_PID_FILE;
    刹车(pid文件);
  }
}

/** 第 2 条：上限设成 0 → 不起定时器，正常干完。 */
async function 跑不限检查() {
  const 仓库 = 造仓库("仓库-不限");
  const { 派活, 事件们 } = 起派活({ 总时长上限分钟: 0 });
  assert.equal(派活.设置.总时长上限分钟, 0, "设置里的 0（不限）要原样留着");

  await 派活.派({ 仓库, 名字: "不限活", 提示: "改 不限.txt：上限 0 也要正常干完", 工具: "假" });
  const 事件 = await 等干完(事件们, "不限活", 1, 15000);
  assert.ok(事件, "上限 0 时假派活应该正常干完");
  assert.equal(事件.退出码, 0, `上限 0 不该停：${JSON.stringify(事件)}`);
  assert.ok(!("超时" in 事件), "没有被总时长停掉，不该带 超时");
}

/** 第 3 条：上限之前正常结束 → 不触发超时。 */
async function 跑提前检查() {
  const 仓库 = 造仓库("仓库-提前");
  const { 派活, 事件们 } = 起派活(
    { 总时长上限分钟: 90, 停止等待秒: 1 },
    { 总时长毫秒: 8000 },
  );

  await 派活.派({ 仓库, 名字: "提前活", 提示: "改 提前.txt：在上限之前干完", 工具: "假" });
  const 事件 = await 等干完(事件们, "提前活", 1, 15000);
  assert.ok(事件, "假派活应该在上限之前干完");
  assert.equal(事件.退出码, 0, `提前干完不该被停：${JSON.stringify(事件)}`);
  assert.ok(!("超时" in 事件), "提前干完不该带 超时");
}

/** 第 4 条：被停掉的活算一次失败；连续两次超时后第三次直接挂起。 */
async function 跑挂起检查() {
  const 仓库 = 造仓库("仓库-挂起");
  const 名字 = "连续超时";
  const { 派活, 事件们 } = 起派活(
    { 总时长上限分钟: 90, 停止等待秒: 1, 同时最多开: 5 },
    { 总时长毫秒: 800 },
  );

  await 派活.派({ 仓库, 名字, 提示: 睡提示, 工具: "假" });
  const 第一次 = await 等干完(事件们, 名字, 1, 10000);
  assert.ok(第一次, "第一次超时应该报干完");
  assert.equal(第一次.退出码, 124);
  assert.equal(第一次.超时, true);
  assert.equal(第一次.连续失败, 1, "被总时长停掉要像失败一样记一次");
  assert.ok(!第一次.挂起, "只失败一次还不该挂起");
  收掉副本(仓库, 名字);

  await 派活.派({ 仓库, 名字, 提示: 睡提示, 工具: "假" });
  const 第二次 = await 等干完(事件们, 名字, 2, 10000);
  assert.ok(第二次, "第二次超时应该报干完");
  assert.equal(第二次.连续失败, 2);
  assert.equal(第二次.挂起, true, "连续两次超时要挂起");
  收掉副本(仓库, 名字);

  let 挂起错误 = null;
  try {
    await 派活.派({ 仓库, 名字, 提示: 睡提示, 工具: "假" });
  } catch (错误) {
    挂起错误 = 错误;
  }
  assert.ok(挂起错误, "挂起后再派同样的名字要拒开");
  assert.match(String(挂起错误.message), /已挂起/);
  assert.ok(!fs.existsSync(path.join(仓库, ".副本", 名字)), "挂起后再派不该建副本");
}

/** 第 6 条：干活进程得真在副本里干活——cwd 和 PWD 都要指副本。
 * opencode 启动时 `process.chdir(process.env.PWD ?? process.cwd())`；PWD 指错，它就跑回主目录去改
 * （派单 0101：日志里全是 `cd <主目录> && bin/test ...`，副本里什么都没落）。
 * 这里把自检进程的 PWD 设成临时仓库的主目录，模拟「派活自己是在主目录起的」。
 * 不修环境: 只给坏样本用，故意不把 PWD 指到副本，这条检查必须红。
 */
async function 跑工作目录检查({ 不修环境 = false, 仓库名 = "仓库-目录", 名字 = "目录活" } = {}) {
  const 仓库 = 造仓库(仓库名);
  const 旧PWD = process.env.PWD;
  process.env.PWD = 仓库;
  const { 派活, 事件们 } = 起派活({ 同时最多开: 5 }, 不修环境 ? { 不修环境: true } : null);
  const 提示 =
    "现象：干活工具会跑到主目录去改文件，副本里什么都没落\n" +
    "照哪做：学opencode跟PWD\n" +
    "怎么验：副本里要出现 跟PWD.txt，仓库主目录里不能有";
  try {
    await 派活.派({ 仓库, 名字, 提示, 工具: "假" });
    const 事件 = await 等干完(事件们, 名字, 1, 15000);
    assert.ok(事件, "假派活应该报干完");
    assert.equal(事件.退出码, 0, `假派活应该成功：${JSON.stringify(事件)}`);
    const 副本 = 事件.副本;
    assert.ok(
      fs.existsSync(path.join(副本, "跟PWD.txt")),
      `文件要落在副本里：${副本}/跟PWD.txt 不在，它大概跳回主目录了`,
    );
    assert.equal(
      fs.readFileSync(path.join(副本, "跟PWD.txt"), "utf8").trim(),
      副本,
      "干活工具以为的工作目录应该就是副本",
    );
    assert.ok(
      !fs.existsSync(path.join(仓库, "跟PWD.txt")),
      `不许把文件落在仓库主目录：${path.join(仓库, "跟PWD.txt")} 出现了`,
    );
    const 日志 = fs.readFileSync(path.join(根, "data", "插件", "派活", `${名字}.log`), "utf8");
    assert.match(日志, /干活目录：/, "日志头要写清干活目录是副本");
    return 事件;
  } finally {
    if (旧PWD === undefined) delete process.env.PWD;
    else process.env.PWD = 旧PWD;
  }
}

/** 第 5 条：坏值（负数、小数、字符串）换回默认，0 要留下。 */
function 跑坏值检查() {
  const 默认 = 读默认设置(插件目录);
  assert.equal(默认.总时长上限分钟, 90, "默认设置.json 里的总时长上限分钟应该是 90");
  assert.equal(默认.停止等待秒, 10, "默认设置.json 里的停止等待秒应该是 10");
  const 取 = (覆盖, 键) => 合设置(默认, 覆盖)[键];

  assert.equal(取({ 总时长上限分钟: -5 }, "总时长上限分钟"), 90, "负数要换回默认");
  assert.equal(取({ 总时长上限分钟: "abc" }, "总时长上限分钟"), 90, "字符串要换回默认");
  assert.equal(取({ 总时长上限分钟: 1.5 }, "总时长上限分钟"), 90, "小数要换回默认");
  assert.equal(取({ 总时长上限分钟: "30" }, "总时长上限分钟"), 90, "数字字符串也当坏值");
  assert.equal(取({ 总时长上限分钟: 0 }, "总时长上限分钟"), 0, "0 = 不限，要留下");
  assert.equal(取({ 总时长上限分钟: 30 }, "总时长上限分钟"), 30, "正常整数要收");

  assert.equal(取({ 停止等待秒: -1 }, "停止等待秒"), 10, "负数要换回默认");
  assert.equal(取({ 停止等待秒: "5" }, "停止等待秒"), 10, "字符串要换回默认");
  assert.equal(取({ 停止等待秒: 2.5 }, "停止等待秒"), 10, "小数要换回默认");
  assert.equal(取({ 停止等待秒: 0 }, "停止等待秒"), 0, "0 秒也要收");
  assert.equal(取({ 停止等待秒: 3 }, "停止等待秒"), 3, "正常整数要收");
}

/** 第 7 条：干活期间有人在主目录动了手 → 这条活判不合，并点出文件名。
 * 假派活拿到「越界写 <文件名>」就往仓库主目录写一个新文件；副本里照常提交，退出码 0。
 * 派活开跑前存了一份主目录基线，干完再取一次，多出来的条目就是这次冒出来的。
 */
async function 跑主目录检查() {
  const 仓库 = 造仓库("仓库-主目录");
  const { 派活, 事件们 } = 起派活({ 同时最多开: 5 });
  const 提示 =
    "现象：干活工具会跑到主目录去改文件\n" +
    "照哪做：越界写 越界.txt\n" +
    "怎么验：主目录里多出来的这个文件要被抓出来，这条活判不合";
  try {
    await 派活.派({ 仓库, 名字: "越界活", 提示, 工具: "假" });
    const 事件 = await 等干完(事件们, "越界活", 1, 15000);
    assert.ok(事件, "假派活应该报干完");
    assert.equal(事件.退出码, 0, `假派活自己没出错：${JSON.stringify(事件)}`);
    assert.equal(事件.不合, true, "主目录多出改动，这条活要判不合");
    assert.deepEqual(事件.主目录改动, ["越界.txt"], "要带出主目录多出来的文件名");
    assert.match(String(事件.不合理由), /越界\.txt/, "理由里要点名那个文件");

    const 日志 = fs.readFileSync(path.join(根, "data", "插件", "派活", "越界活.log"), "utf8");
    assert.match(日志, /不合：主目录多了改动 越界\.txt/, "日志里要记一行");

    const 范围文件 = path.join(根, "data", "插件", "派活", "范围", "越界活.json");
    const 范围 = JSON.parse(fs.readFileSync(范围文件, "utf8"));
    assert.equal(范围.不合, true, "范围文件（台账）里也要记下不合");
    assert.deepEqual(范围.主目录改动, ["越界.txt"], "范围文件里要带文件名");
  } finally {
    fs.rmSync(path.join(仓库, "越界.txt"), { force: true });
  }
}

/** 第 8 条：提示前面拼的那段「在副本干活、不许 cd 到主目录」真的传给了工具。
 * 用 TANSHENG_FAKE_ARGS_FILE 让假派活把收到的参数原样存一份，不去真起 opencode。
 */
async function 跑工作目录说明检查() {
  const 仓库 = 造仓库("仓库-说明");
  const 参数文件 = path.join(根, "说明-参数.json");
  process.env.TANSHENG_FAKE_ARGS_FILE = 参数文件;
  const { 派活, 事件们 } = 起派活({ 同时最多开: 5 });
  const 提示 =
    "现象：干活工具不知道该在哪干活\n" +
    "照哪做：改 说明.txt：好\n" +
    "怎么验：说明.txt 里是「好」";
  try {
    await 派活.派({ 仓库, 名字: "说明活", 提示, 工具: "假" });
    const 事件 = await 等干完(事件们, "说明活", 1, 15000);
    assert.ok(事件, "假派活应该报干完");
    assert.ok(
      fs.existsSync(参数文件),
      "假派活应该把收到的参数存下来（TANSHENG_FAKE_ARGS_FILE）",
    );
    const 参数们 = JSON.parse(fs.readFileSync(参数文件, "utf8"));
    const 收到 = 参数们.join("\n");
    assert.ok(收到.includes(事件.副本), `要递副本的绝对路径：${事件.副本}`);
    assert.ok(收到.includes(事件.仓库), "要点名主目录，告诉它不许去那儿");
    assert.match(收到, /工作目录是/, "要直接说「你的工作目录是……」");
    assert.match(收到, /不许/, "要有「不许去主目录」这类硬话");
    assert.match(收到, /cd/, "要直接管住 cd");
    assert.match(收到, /现象：/, "原来的任务单不能丢");
  } finally {
    delete process.env.TANSHENG_FAKE_ARGS_FILE;
  }
}

let 退出码 = 0;

try {
  if (是坏样本) {
    let 都抓住 = true;

    // 甲：仓库没忽略 .副本/，必须拒绝，不能偷偷改别人的仓库。
    const 仓库 = 造仓库("仓库-坏样本", false);
    const 派活 = 建派活({
      根,
      插件目录,
      配置: { 派活: { 默认工具: "假" } },
      发事件: () => {},
    });
    let 拒绝了 = false;
    try {
      await 派活.派({ 仓库, 名字: "坏样本", 提示: "改 说明.txt：好", 工具: "假" });
    } catch (错误) {
      拒绝了 = /\.副本/.test(String(错误?.message ?? 错误));
    }
    if (拒绝了) {
      console.error("派活坏样本按预期被抓住：没忽略 .副本/ 就拒绝");
    } else {
      console.error("派活坏样本居然放行了：没忽略 .副本/ 也能建副本");
      都抓住 = false;
    }

    // 乙：把「到点停掉」那段拿掉（上限设成 0 = 不限），第 1 条必须失败。
    try {
      await 跑超时检查({
        上限分钟: 0,
        用毫秒覆盖: false,
        等毫秒: 2500,
        名字: "坏超时",
        仓库名: "仓库-坏超时",
      });
      console.error("派活坏样本没抓住：到点没停掉，超时检查居然还过了");
      都抓住 = false;
    } catch (错误) {
      console.error(`派活坏样本按预期抓住：到点没停掉时超时检查失败（${错误?.message ?? 错误}）`);
    }

    // 丙：把「PWD 指到副本」那一步拿掉（不修环境），工作目录检查必须失败。
    // 这正是派单 0101 的现场：cwd 给了副本，PWD 还是主目录，opencode 一开就跳回主目录。
    try {
      await 跑工作目录检查({
        不修环境: true,
        仓库名: "仓库-坏样本-目录",
        名字: "坏目录",
      });
      console.error("派活坏样本没抓住：PWD 没指副本，工作目录检查居然还过了");
      都抓住 = false;
    } catch (错误) {
      console.error(
        `派活坏样本按预期抓住：PWD 没指副本时工作目录检查失败（${错误?.message ?? 错误}）`,
      );
    }

    退出码 = 都抓住 ? 1 : 0;
  } else {
    await 跑基本检查();
    await 跑超时检查();
    await 跑不限检查();
    await 跑提前检查();
    await 跑挂起检查();
    await 跑工作目录检查();
    await 跑主目录检查();
    await 跑工作目录说明检查();
    跑坏值检查();

    console.log(
      "派活自检通过：建副本、跑假派活、收干完事件、缺项退回、并发拒开、总时长上限、工作目录（PWD 跟着副本走）、主目录多出改动判不合、提示里带工作目录说明、坏值兜底都按预期",
    );
  }
} catch (错误) {
  console.error(`派活自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
