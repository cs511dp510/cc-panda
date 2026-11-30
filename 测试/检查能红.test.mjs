// 周会 会-1794139286178-0279 采纳项 4/5/6：这三处检查必须能被故意弄红。
// 之前备份坏了全绿、Tailscale 找不到二进制静默跳过、plist 没登记也绿——绿了说明不了任何事。
// 全部用临时目录和环境变量覆盖，不碰真机器上的 LaunchAgents 和真 Tailscale。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 体检 as 备份体检 } from "../插件/备份/体检.js";
import { 体检 as 巡检体检 } from "../插件/巡检/体检.js";

function 临时目录() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "体检能红-"));
}

function 写(路径, 内容 = "x") {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

/** 造一个装了备份插件的临时根：配置指到临时目的地，昨天/今天两份快照。 */
function 造备份现场({ 缺源 = null, 缺文件 = false, 清单写错日期 = false } = {}) {
  const 根 = 临时目录();
  const 目的地 = path.join(根, "备份");
  const 每日 = path.join(目的地, "叹生备份", "每日");
  fs.mkdirSync(path.join(根, "config"), { recursive: true });
  fs.writeFileSync(
    path.join(根, "config", "本机.json"),
    JSON.stringify({ 备份目的地: 目的地 }),
    "utf8",
  );
  // 让备份插件被认为「装了」，否则体检会当成临时测试根放过。
  fs.mkdirSync(path.join(根, "插件", "备份"), { recursive: true });
  fs.writeFileSync(path.join(根, "插件", "备份", "plugin.json"), "{}", "utf8");
  fs.mkdirSync(path.join(根, "data", "插件", "备份"), { recursive: true });
  fs.writeFileSync(
    path.join(根, "data", "插件", "备份", "上次.json"),
    JSON.stringify({
      时间: new Date().toISOString(),
      目的地,
      每日快照: { 路径: path.join(每日, "2026-01-02"), 保留天数: 14, 清掉了: [] },
    }),
    "utf8",
  );

  const 源们 = ["板块", "共享", "宪法", "个人层"];
  for (const 源 of 源们) {
    写(path.join(每日, "2026-01-01", 源, `${源}.md`));
    写(path.join(每日, "2026-01-02", 源, `${源}.md`));
  }
  if (缺源) fs.rmSync(path.join(每日, "2026-01-02", 缺源), { recursive: true, force: true });
  if (缺文件) fs.rmSync(path.join(每日, "2026-01-02", "板块", "板块.md"), { force: true });

  const 清单路径 = path.join(目的地, "叹生备份", "清单-2026-01-02.json");
  fs.writeFileSync(
    清单路径,
    JSON.stringify({
      时间: "2026-01-02T00:00:00.000Z",
      目的地,
      复制: 1,
      跳过: 0,
      每日快照: {
        路径: path.join(每日, 清单写错日期 ? "2026-01-03" : "2026-01-02"),
        保留天数: 14,
        清掉了: [],
      },
    }),
    "utf8",
  );
  return { 根, 目的地, 每日 };
}

test("备份：快照完整时是绿", async () => {
  const { 根 } = 造备份现场();
  assert.deepEqual(await 备份体检({ 根 }), []);
});

test("备份：缺源目录必红，并点名是哪个", async () => {
  const { 根 } = 造备份现场({ 缺源: "个人层" });
  const 问题 = await 备份体检({ 根 });
  assert.ok(问题.length > 0, "缺了源目录必须报，不能绿");
  assert.ok(
    问题.some((条) => 条.includes("个人层")),
    `要点名缺的是「个人层」，实际：${JSON.stringify(问题)}`,
  );
});

test("备份：今天少一个昨天的文件必红（超集）", async () => {
  const { 根 } = 造备份现场({ 缺文件: true });
  const 问题 = await 备份体检({ 根 });
  assert.ok(
    问题.some((条) => 条.includes("不含")),
    `要报「不含上一份的文件」，实际：${JSON.stringify(问题)}`,
  );
});

test("备份：清单里写的日期跟目录对不上必红", async () => {
  const { 根 } = 造备份现场({ 清单写错日期: true });
  const 问题 = await 备份体检({ 根 });
  assert.ok(
    问题.some((条) => 条.includes("对不上")),
    `要报清单路径对不上，实际：${JSON.stringify(问题)}`,
  );
});

test("Tailscale：配置要了但二进制不存在必红", async () => {
  const 根 = 临时目录();
  fs.mkdirSync(path.join(根, "config"), { recursive: true });
  fs.writeFileSync(path.join(根, "config", "本机.json"), JSON.stringify({ 要Tailscale: true }), "utf8");
  const 旧 = process.env.TANSHENG_TAILSCALE;
  process.env.TANSHENG_TAILSCALE = path.join(根, "没有这个文件");
  try {
    const 问题 = await 巡检体检({ 根 });
    assert.ok(
      问题.some((条) => 条.includes("找不到 Tailscale 二进制")),
      `要报找不到二进制，实际：${JSON.stringify(问题)}`,
    );
  } finally {
    if (旧 === undefined) delete process.env.TANSHENG_TAILSCALE;
    else process.env.TANSHENG_TAILSCALE = 旧;
  }
});

test("Tailscale：没配要、也没装时不许静默——要留「未启用」痕迹", async () => {
  const 根 = 临时目录();
  fs.mkdirSync(path.join(根, "config"), { recursive: true });
  fs.writeFileSync(path.join(根, "config", "本机.json"), "{}", "utf8");
  const 旧 = process.env.TANSHENG_TAILSCALE;
  process.env.TANSHENG_TAILSCALE = path.join(根, "没有这个文件");
  try {
    const 问题 = await 巡检体检({ 根 });
    assert.deepEqual(问题, [], "没配要就不该报红");
    const 痕迹 = path.join(根, "data", "插件", "巡检", "Tailscale-未启用.txt");
    assert.ok(fs.existsSync(痕迹), "必须留「未启用」痕迹，否则等于静默跳过");
  } finally {
    if (旧 === undefined) delete process.env.TANSHENG_TAILSCALE;
    else process.env.TANSHENG_TAILSCALE = 旧;
  }
});

test("开机自启：plist 在、launchctl 里没有它必红", async () => {
  const 根 = 临时目录();
  const 自启目录 = path.join(根, "LaunchAgents");
  fs.mkdirSync(自启目录, { recursive: true });
  fs.writeFileSync(path.join(自启目录, "com.tansheng.deadbeef01.plist"), "<plist/>", "utf8");
  const 列表 = path.join(根, "launchctl.txt");
  fs.writeFileSync(列表, "PID\tStatus\tLabel\n1114\t0\tcom.tansheng.别的东西\n", "utf8");

  const 旧目录 = process.env.TANSHENG_LAUNCHAGENTS;
  const 旧列表 = process.env.TANSHENG_LAUNCHCTL_LIST;
  process.env.TANSHENG_LAUNCHAGENTS = 自启目录;
  process.env.TANSHENG_LAUNCHCTL_LIST = 列表;
  try {
    const 问题 = await 巡检体检({ 根 });
    assert.ok(
      问题.some((条) => 条.includes("com.tansheng.deadbeef01")),
      `要点名没登记的 plist，实际：${JSON.stringify(问题)}`,
    );
  } finally {
    if (旧目录 === undefined) delete process.env.TANSHENG_LAUNCHAGENTS;
    else process.env.TANSHENG_LAUNCHAGENTS = 旧目录;
    if (旧列表 === undefined) delete process.env.TANSHENG_LAUNCHCTL_LIST;
    else process.env.TANSHENG_LAUNCHCTL_LIST = 旧列表;
  }
});

test("开机自启：plist 在、launchctl 里也有 → 绿", async () => {
  const 根 = 临时目录();
  const 自启目录 = path.join(根, "LaunchAgents");
  fs.mkdirSync(自启目录, { recursive: true });
  fs.writeFileSync(path.join(自启目录, "com.tansheng.aabbccdd11.plist"), "<plist/>", "utf8");
  const 列表 = path.join(根, "launchctl.txt");
  fs.writeFileSync(列表, "PID\tStatus\tLabel\n33580\t0\tcom.tansheng.aabbccdd11\n", "utf8");

  const 旧目录 = process.env.TANSHENG_LAUNCHAGENTS;
  const 旧列表 = process.env.TANSHENG_LAUNCHCTL_LIST;
  process.env.TANSHENG_LAUNCHAGENTS = 自启目录;
  process.env.TANSHENG_LAUNCHCTL_LIST = 列表;
  try {
    const 问题 = await 巡检体检({ 根 });
    assert.deepEqual(
      问题.filter((条) => 条.includes("开机自启")),
      [],
      `登记了就不该报，实际：${JSON.stringify(问题)}`,
    );
  } finally {
    if (旧目录 === undefined) delete process.env.TANSHENG_LAUNCHAGENTS;
    else process.env.TANSHENG_LAUNCHAGENTS = 旧目录;
    if (旧列表 === undefined) delete process.env.TANSHENG_LAUNCHCTL_LIST;
    else process.env.TANSHENG_LAUNCHCTL_LIST = 旧列表;
  }
});

test("开机自启：系统登记失败必须抛错，不许假装装好了", async () => {
  const { 登记plist } = await import("../插件/开机自启/launchd.mjs");
  assert.throws(
    () => 登记plist({ 文件: "/tmp/这个文件不存在-登记必失败.plist" }),
    /系统登记失败/,
    "登记失败必须抛错，否则又是「写了文件就算装好」",
  );
});
