// 巡检要能把「硬盘开始坏、内存吃紧、出过崩溃」这几件事报出来。
// 2026-11-19 加：之前只看应用层，磁盘 SMART 坏了、panic 文件一堆都看不见。
// 反向验证：把 核心.mjs 里 机器健康 从 结果 里删掉，第一条红；把写区域那段删掉，第二条红。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { 建巡检 } from "../插件/巡检/核心.mjs";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 是mac = process.platform === "darwin";

function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生机器健康-"));
  fs.mkdirSync(path.join(根, "共享", "区域"), { recursive: true });
  // 巡检范围得是真目录：给它一个造出来的「信箱」当范围，不扫真家目录
  fs.mkdirSync(path.join(根, "待扫"), { recursive: true });
  return 根;
}

test("巡检结果里带机器健康（macOS 上要有 SMART 和 panic 数）", async () => {
  const 根 = 造根();
  const 巡检 = 建巡检({
    根,
    配置: { 巡检范围: [path.join(根, "待扫")], 备份目的地: "", 大户取前几: 3, 可再生产出上限: 5 },
  });
  const 结果 = await 巡检.跑({});
  assert.ok(Object.hasOwn(结果, "机器健康"), "结果里没有「机器健康」这一项");
  if (!是mac) {
    assert.equal(结果.机器健康, null, "非 macOS 应该是 null");
    return;
  }
  const 健康 = 结果.机器健康;
  assert.ok(健康 && typeof 健康 === "object", "macOS 上应该有机器健康");
  assert.ok("磁盘SMART" in 健康, "缺 磁盘SMART");
  assert.ok("内存空闲百分比" in 健康, "缺 内存空闲百分比");
  assert.ok("panic文件数" in 健康, "缺 panic文件数");
  // 值本身允许是 null（命令读不到时），但键必须在
});

test("共享/区域/版本之子.md 里能看到机器健康那一行", async () => {
  const 根 = 造根();
  const 巡检 = 建巡检({
    根,
    配置: { 巡检范围: [path.join(根, "待扫")], 备份目的地: "", 大户取前几: 3, 可再生产出上限: 5 },
  });
  await 巡检.跑({});
  const 区域 = fs.readFileSync(path.join(根, "共享", "区域", "版本之子.md"), "utf8");
  assert.match(区域, /机器健康/, `区域文件里没有机器健康那一行：${区域.slice(0, 200)}`);
});
