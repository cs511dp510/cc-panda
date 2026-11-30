// 远程执行：多机通讯第一块（任务 0087，施工说明 共享/多机通讯-施工说明.md）。
// 只测这几件看得见的事：清单外拒、超时、截断、连不上不抛异常、每次调用日志一行、开关关了不登记，
// 外加「装得上」和「只给脑壳、版本之子」两件配置事实；真跑机器甲不放在测试里（机器不一定在）。
// 反向验证：跑 selftest.js --坏样本，拿掉「只允许清单里的机器」那段必须红。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { 项目根 } from "./工具.mjs";

const 插件目录 = path.join(项目根, "插件", "远程执行");

// 一个假 ssh：按主机别名决定在不在，按最后那个参数（命令）决定说什么。
const 假ssh = `#!/bin/sh
host="$5"
cmd=""
for a in "$@"; do cmd="$a"; done
case "$host" in
  offline*) echo "ssh: connect to host $host: No route to host" >&2; exit 255 ;;
  slow*) sleep 5; echo 迟到 ;;
esac
case "$cmd" in
  *超长*) i=0; while [ $i -lt 5000 ]; do printf 'x'; i=$((i+1)); done; echo ;;
  *uname*) echo "远端主机"; echo " 10:00:00 up 1 day, 2 users, load average: 0.10, 0.20, 0.30"; echo "/dev/sda1 100G 40G 60G 40% /" ;;
  *) echo "hi" ;;
esac
`;

function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生远程执行测试-"));
  const 脚本 = path.join(根, "假ssh.sh");
  fs.writeFileSync(脚本, 假ssh, "utf8");
  fs.chmodSync(脚本, 0o755);
  return { 根, 脚本 };
}

function 造配置(脚本, 额外 = {}) {
  return {
    远程执行: {
      开: true,
      ssh程序: 脚本,
      超时秒: 5,
      输出最多字: 4000,
      机器: [
        { 名字: "在线机", 别名: "online" },
        { 名字: "离线机", 别名: "offline1" },
        { 名字: "慢机", 别名: "slow1" },
      ],
      ...额外,
    },
  };
}

async function 建远程(根, 配置) {
  const { 建远程: 建 } = await import("../插件/远程执行/核心.mjs");
  return 建({ 根, 配置, 默认设置: {} });
}

function 读日志(根) {
  const 文件 = path.join(根, "data", "插件", "远程执行", "日志.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

test("1. 装得上：能力名表里有两条；本机配置的清单先只有机器甲", () => {
  const 名表 = JSON.parse(fs.readFileSync(path.join(项目根, "内核", "能力名表.json"), "utf8"));
  for (const 名 of ["远程.跑", "远程.看机器"]) {
    assert.ok(Object.hasOwn(名表, 名), `能力名表里缺「${名}」，插件会被内核跳过`);
  }
  // config/本机.json 是每台机器自己的（不进 git），没有就跳过这一段。
  const 配置路径 = path.join(项目根, "config", "本机.json");
  if (!fs.existsSync(配置路径)) return;
  const 配置 = JSON.parse(fs.readFileSync(配置路径, "utf8"));
  if (!配置.远程执行) return;
  assert.deepEqual(
    配置.远程执行.机器,
    [{ 名字: "机器甲", 别名: "machine-a" }],
    "机器清单先只放机器甲",
  );
  assert.equal(配置.远程执行.开, true, "开关默认开");
});

test("2. 专属工具只给脑壳和版本之子", () => {
  const 读 = (名) =>
    JSON.parse(fs.readFileSync(path.join(项目根, "板块", 名, "配置.json"), "utf8")).专属插件 ?? [];
  assert.ok(读("脑壳").includes("远程执行"), "脑壳该有远程执行");
  assert.ok(读("版本之子").includes("远程执行"), "版本之子该有远程执行");
  for (const 别的 of ["复盘", "研究", "锤子"]) {
    assert.ok(!读(别的).includes("远程执行"), `${别的}不该有远程执行`);
  }
});

test("3. 清单外的机器一律拒", async () => {
  const { 根, 脚本 } = 造根();
  const 远程 = await 建远程(根, 造配置(脚本));
  await assert.rejects(() => 远程.跑({ 机器: "别人家", 命令: "echo hi" }), /不在远程清单里/);
  fs.rmSync(根, { recursive: true, force: true });
});

test("4. 超时：按超时处理、退出码 124，不抛异常", async () => {
  const { 根, 脚本 } = 造根();
  const 远程 = await 建远程(根, 造配置(脚本));
  const 结果 = await 远程.跑({ 机器: "慢机", 命令: "echo hi", 超时秒: 1 });
  assert.equal(结果.超时, true);
  assert.equal(结果.退出码, 124);
  assert.ok(结果.用时 < 3, `超时 1 秒该很快回来，实际 ${结果.用时}`);
  fs.rmSync(根, { recursive: true, force: true });
});

test("5. 输出超长：截断并标出来", async () => {
  const { 根, 脚本 } = 造根();
  const 远程 = await 建远程(根, 造配置(脚本));
  const 结果 = await 远程.跑({ 机器: "在线机", 命令: "打一段#超长" });
  assert.equal(结果.是否截断, true);
  assert.match(结果.输出, /已截断/);
  assert.ok(结果.输出.length < 4100, "截断后的文本不该还留着全部 5000 字");
  fs.rmSync(根, { recursive: true, force: true });
});

test("6. 连不上：看机器标「连不上」、按台报超时，都不抛异常", async () => {
  const { 根, 脚本 } = 造根();
  const 远程 = await 建远程(根, 造配置(脚本));
  const 汇总 = await 远程.看机器({ 超时秒: 1 });
  assert.equal(汇总.一共, 3);
  assert.equal(汇总.在线, 1);
  const 在线 = 汇总.机器们.find((条) => 条.机器 === "在线机");
  assert.equal(在线.在线, true);
  assert.match(在线.摘要, /远端主机/);
  assert.match(在线.摘要, /\/dev\/sda1/, "摘要要带磁盘");
  const 离线 = 汇总.机器们.find((条) => 条.机器 === "离线机");
  assert.equal(离线.在线, false);
  assert.equal(离线.摘要, "连不上");
  const 慢 = 汇总.机器们.find((条) => 条.机器 === "慢机");
  assert.equal(慢.在线, false);
  assert.match(慢.摘要, /超时/);
  fs.rmSync(根, { recursive: true, force: true });
});

test("7. 日志：每次调用一行，命令只留前 200 字，不记输出，谁调的归整成板块名", async () => {
  const { 根, 脚本 } = 造根();
  const 远程 = await 建远程(根, 造配置(脚本));
  const 前 = 读日志(根).length;
  await 远程.跑({ 机器: "在线机", 命令: "a".repeat(300), 调用者: { 名字: "板块-脑壳" } });
  const 行们 = 读日志(根);
  assert.equal(行们.length, 前 + 1);
  const 末 = 行们[行们.length - 1];
  assert.equal(末.谁调的, "脑壳");
  assert.equal(末.机器, "在线机");
  assert.equal(末.命令.length, 200);
  assert.ok(!("输出" in 末), "日志不许记输出");
  assert.equal(typeof 末.退出码, "number");
  assert.equal(typeof 末.用时, "number");
  assert.match(末.时间, /T/);
  fs.rmSync(根, { recursive: true, force: true });
});

test("8. 开关关了：能力和工具都不登记", async () => {
  const { 根, 脚本 } = 造根();
  const { setup } = await import("../插件/远程执行/index.js");
  const 能力们 = [];
  const 工具们 = [];
  await setup({
    插件名: "远程执行",
    配置: { 远程执行: { 开: false, ssh程序: 脚本 } },
    发事件() {},
    订阅() {
      return () => {};
    },
    注册能力(名) {
      能力们.push(名);
    },
    async 取能力(名) {
      if (名 === "发动机.登记工具") return async (项) => 工具们.push(项);
      throw new Error(`测试没准备这个能力：${名}`);
    },
  });
  assert.deepEqual(能力们, []);
  assert.deepEqual(工具们, []);
  fs.rmSync(根, { recursive: true, force: true });
});

test("9. 反向验证：拿掉「只允许清单里的机器」，自检必须红", () => {
  const 跑 = spawnSync(process.execPath, [path.join(插件目录, "selftest.js"), "--坏样本"], {
    encoding: "utf8",
  });
  assert.notEqual(跑.status, 0, "坏样本没红，说明这条测试骗人");
  assert.match(`${跑.stdout}${跑.stderr}`, /坏样本按预期被抓住/);
});
