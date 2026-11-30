// 派单脚本 bin/dispatch 的测试：在临时 git 仓库里造各种副本，用 --check 只走「检查 + 合并」那一段；
// 重试和通知的测试则放一个假的 opencode 在前面，走完整的派活流程。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 派单脚本 = path.join(项目根, "bin", "dispatch");
const 通知脚本 = path.join(项目根, "bin", "notify");

// 测试用临时 HOME，git 没有用户名，提交时现给。
// 通知一律设成 0：测试跑的时候不弹真窗口，也不往输出里混通知行。
const git环境 = {
  ...process.env,
  GIT_AUTHOR_NAME: "测试", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "测试", GIT_COMMITTER_EMAIL: "t@t",
  TANSHENG_NOTIFY: "0",
  TANSHENG_CHECK_SEC: "0.1",
};
// 外层派单会把这个变量带进测试进程；除了专门测「干活的一方自己调派单」，
// 别的派单测试都要把它清掉，否则会被当成正在派单而拒绝。
delete git环境.TANSHENG_DISPATCHING;

function 跑(命令, 参数, 目录, 额外环境 = {}) {
  const r = spawnSync(命令, 参数, { cwd: 目录, env: { ...git环境, ...额外环境 }, encoding: "utf8" });
  return { 码: r.status, 输出: (r.stdout ?? "") + (r.stderr ?? "") };
}
function git(目录, ...参数) {
  const r = 跑("git", 参数, 目录);
  if (r.码 !== 0) throw new Error(`git ${参数.join(" ")} 失败：${r.输出}`);
  return r.输出;
}
function 写(目录, 相对, 内容, 可执行 = false) {
  const p = path.join(目录, 相对);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 内容);
  if (可执行) fs.chmodSync(p, 0o755);
}
const 好测试 = "#!/usr/bin/env bash\necho 跑了 1 条\necho 全部通过\n";
const 坏测试 = "#!/usr/bin/env bash\necho 有 1 条没过\nexit 1\n";

// 造一个临时仓库，带派单脚本、通知脚本和一张假任务单
function 造仓库() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "派单测试-"));
  git(根, "init", "-q", "-b", "main");
  写(根, "bin/dispatch", fs.readFileSync(派单脚本, "utf8"), true);
  写(根, "bin/notify", fs.readFileSync(通知脚本, "utf8"), true);
  写(根, ".gitignore", "data/\n.副本/\n");
  写(根, "AGENTS.md", "规矩\n");
  写(根, "任务/99-试.md", "# 假任务\n");
  git(根, "add", ".");
  git(根, "commit", "-qm", "开头");
  return 根;
}
// 建副本，在里面做 改动(副本目录)，提交
function 造副本(根, 改动, 提交 = true) {
  const 副本 = path.join(根, ".副本", "99-试");
  git(根, "worktree", "add", "-q", "-b", "任务/99-试", 副本, "HEAD");
  改动(副本);
  if (提交) {
    git(副本, "add", "-A");
    git(副本, "commit", "-qm", "干活");
  }
  return 副本;
}
const 派 = (根, 额外环境) => 跑(path.join(根, "bin", "dispatch"), ["任务/99-试.md", "--check"], 根, 额外环境);

// 造一个假的 opencode 脚本，返回（存放目录, 计数文件）。计数文件放在仓库外，免得算成没提交的改动。
function 造假opencode(脚本) {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "假opencode-"));
  const 命令 = path.join(目录, "opencode");
  fs.writeFileSync(命令, 脚本);
  fs.chmodSync(命令, 0o755);
  const 状态目录 = fs.mkdtempSync(path.join(os.tmpdir(), "假opencode次数-"));
  return { 目录, 状态: path.join(状态目录, "次数") };
}
const 假环境 = (假, 额外 = {}) => ({
  PATH: `${假.目录}${path.delimiter}${process.env.PATH ?? ""}`,
  FAKE_STATE: 假.状态,
  ...额外,
});
function 读次数(假) {
  return fs.existsSync(假.状态) ? Number(fs.readFileSync(假.状态, "utf8").trim()) : 0;
}
function 读日志(根) {
  const 目录 = path.join(根, "data", "派单");
  const 文件 = fs.readdirSync(目录).filter((名字) => 名字.endsWith(".log")).sort().pop();
  return fs.readFileSync(path.join(目录, 文件), "utf8");
}

// 假 opencode：第一次说断线，第二次正常提交。
const 断线一次再干完 = `#!/usr/bin/env bash
set -uo pipefail
n=$(cat "$FAKE_STATE" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$FAKE_STATE"
if [ "$n" -eq 1 ]; then
  echo "error: socket connection was closed"
  exit 1
fi
echo "第 $n 次开始干活"
echo 产物 >> 产物.txt
printf '#!/usr/bin/env bash\\necho 跑了 1 条\\necho 全部通过\\n' > bin/test
chmod +x bin/test
git add 产物.txt bin/test
git commit -qm "假 opencode 第二次提交"
echo 全部通过
`;

// 假 opencode：正常干完，一次提交。
const 正常干完 = `#!/usr/bin/env bash
set -uo pipefail
n=$(cat "$FAKE_STATE" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$FAKE_STATE"
echo "假 opencode 干活"
echo 产物 >> 产物.txt
printf '#!/usr/bin/env bash\\necho 跑了 1 条\\necho 全部通过\\n' > bin/test
chmod +x bin/test
git add 产物.txt bin/test
git commit -qm "假 opencode 干完"
echo 全部通过
`;

// 假 opencode：起来后一直不输出，等派单判卡住。
const 一直不动 = `#!/usr/bin/env bash
set -uo pipefail
n=$(cat "$FAKE_STATE" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$FAKE_STATE"
exec sleep 30
`;

test("派单：测试全过、没碰受保护文件 → 自动合回主目录，副本收掉", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => 写(副本, "bin/test", 好测试, true));
  const r = 派(根);
  assert.equal(r.码, 0, r.输出);
  assert.match(git(根, "log", "--oneline", "-1"), /自动合/);
  assert.ok(fs.existsSync(path.join(根, "bin", "test")));
  assert.ok(!fs.existsSync(path.join(根, ".副本", "99-试")));
  assert.doesNotMatch(r.输出, /\[通知\]/, "TANSHENG_NOTIFY=0 时不该打通知");
});

test("派单：改了 AGENTS.md → 停下，不合", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => { 写(副本, "bin/test", 好测试, true); 写(副本, "AGENTS.md", "被改了\n"); });
  const r = 派(根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /受保护.*AGENTS\.md/);
  assert.doesNotMatch(git(根, "log", "--oneline", "-1"), /自动合/);
});

test("派单：碰了底座文件夹（插件/快照/）→ 停下，不合", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => { 写(副本, "bin/test", 好测试, true); 写(副本, "插件/快照/index.js", "export function setup() {}\n"); });
  const r = 派(根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /受保护.*插件\/快照\//);
});

test("派单：测试没过 → 停下，不合", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => 写(副本, "bin/test", 坏测试, true));
  const r = 派(根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /测试没过/);
});

test("派单：副本里有没提交的改动 → 停下", () => {
  const 根 = 造仓库();
  const 副本 = 造副本(根, (副本) => 写(副本, "bin/test", 好测试, true));
  写(副本, "漏提交.txt", "x\n");
  const r = 派(根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /没提交的改动/);
});

test("派单：副本里没有新提交 → 停下", () => {
  const 根 = 造仓库();
  造副本(根, () => {}, false);
  const r = 派(根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /没有新提交/);
});

test("派单：干活的一方自己调派单脚本 → 直接拒绝", () => {
  const 根 = 造仓库();
  const r = 派(根, { TANSHENG_DISPATCHING: "1" });
  assert.equal(r.码, 3);
  assert.match(r.输出, /拒绝/);
});

test("派单：已经合过的单再派 → 停下，不复用旧分支", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => 写(副本, "bin/test", 好测试, true));
  assert.equal(派(根).码, 0);
  const r = 跑(path.join(根, "bin", "dispatch"), ["任务/99-试.md"], 根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /已经合过了/);
});

test("派单重试：opencode 正常干完 → 只跑 1 次", () => {
  const 根 = 造仓库();
  const 假 = 造假opencode(正常干完);
  const r = 跑(path.join(根, "bin", "dispatch"), ["任务/99-试.md"], 根, 假环境(假));
  assert.equal(r.码, 0, r.输出);
  assert.equal(读次数(假), 1);
  const 日志 = 读日志(根);
  assert.match(日志, /===== 第 1 次（原因：首次）=====/);
  assert.doesNotMatch(日志, /第 2 次/);
  assert.match(git(根, "log", "--oneline", "-1"), /自动合/);
});

test("派单重试：第一次断线、第二次干完 → 接着原副本重试，合并成功", () => {
  const 根 = 造仓库();
  const 假 = 造假opencode(断线一次再干完);
  const r = 跑(path.join(根, "bin", "dispatch"), ["任务/99-试.md"], 根, 假环境(假));
  assert.equal(r.码, 0, r.输出);
  assert.equal(读次数(假), 2);
  const 日志 = 读日志(根);
  assert.match(日志, /===== 第 2 次（原因：断线）=====/);
  assert.doesNotMatch(日志, /第 3 次/);
  assert.match(git(根, "log", "--oneline", "-1"), /自动合/);
});

test("派单重试：一直不动 → 判卡住、重试，3 次后停下", () => {
  const 根 = 造仓库();
  const 假 = 造假opencode(一直不动);
  // 卡住阈值给 3 秒：机器忙的时候，假 opencode 光启动就可能超过 1 秒，
  // 太短会在它还没把次数写下来时就杀掉，测试会假失败（不是派单逻辑的问题）。
  const r = 跑(path.join(根, "bin", "dispatch"), ["任务/99-试.md"], 根, 假环境(假, {
    TANSHENG_STALL_MIN: "0.05",
    TANSHENG_CHECK_SEC: "0.1",
  }));
  assert.equal(r.码, 1, r.输出);
  assert.match(r.输出, /opencode 连续 3 次中断/);
  assert.equal(读次数(假), 3);
  const 日志 = 读日志(根);
  assert.match(日志, /===== 第 2 次（原因：卡住）=====/);
  assert.match(日志, /===== 第 3 次（原因：卡住）=====/);
  assert.doesNotMatch(日志, /自动合/);
});

test("通知：打印模式，合入成功打一行", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => 写(副本, "bin/test", 好测试, true));
  const r = 派(根, { TANSHENG_NOTIFY: "print" });
  assert.equal(r.码, 0, r.输出);
  const 通知行 = r.输出.split("\n").filter((行) => 行.startsWith("[通知]"));
  assert.equal(通知行.length, 1, r.输出);
  assert.match(通知行[0], /99 已合入，测试全过/);
});

test("通知：打印模式，停下等审打一行", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => 写(副本, "bin/test", 坏测试, true));
  const r = 派(根, { TANSHENG_NOTIFY: "print" });
  assert.equal(r.码, 1);
  const 通知行 = r.输出.split("\n").filter((行) => 行.startsWith("[通知]"));
  assert.equal(通知行.length, 1, r.输出);
  assert.match(通知行[0], /99 停下了：测试没过/);
});

test("通知：打印模式，意外退出也有一条兜底", () => {
  const 根 = 造仓库();
  const r = 跑(path.join(根, "bin", "dispatch"), [], 根, { TANSHENG_NOTIFY: "print" });
  assert.equal(r.码, 2);
  const 通知行 = r.输出.split("\n").filter((行) => 行.startsWith("[通知]"));
  assert.equal(通知行.length, 1, r.输出);
  assert.match(通知行[0], /意外退出/);
});

test("通知：bin/notify 打印模式一行，0 模式不出声", () => {
  const 根 = 造仓库();
  const 打 = 跑(path.join(根, "bin", "notify"), ["标题", "内容"], 根, { TANSHENG_NOTIFY: "print" });
  assert.equal(打.码, 0);
  assert.equal(打.输出.trim(), "[通知] 标题：内容");
  const 关 = 跑(path.join(根, "bin", "notify"), ["标题", "内容"], 根, { TANSHENG_NOTIFY: "0" });
  assert.equal(关.码, 0);
  assert.equal(关.输出.trim(), "");
});

test("派单：改了界面程序（界面/面板/）→ 停下，提示截图给主人看", () => {
  const 根 = 造仓库();
  造副本(根, (副本) => { 写(副本, "bin/test", 好测试, true); 写(副本, "界面/面板/对话/index.js", "export default () => () => {};\n"); });
  const r = 派(根);
  assert.equal(r.码, 1);
  assert.match(r.输出, /改了界面程序.*截图给主人看/);
  assert.doesNotMatch(git(根, "log", "--oneline", "-1"), /自动合/);
});
