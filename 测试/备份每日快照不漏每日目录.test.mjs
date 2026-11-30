// 每日快照不许漏掉「叫每日的目录」。
// 起因（2026-11-18 恢复演练时发现）：三个板块的 记忆/每日/ 从来没进过每日快照。
// 原因是 核心.mjs 抄到每日() 里按目录名排 `basename === "每日"`，本意只想排掉备份自己的 每日根，
// 结果把 板块/脑壳/记忆/每日、板块/复盘/记忆/每日、板块/研究/记忆/每日 一起排掉了；
// 增量镜像那边没有这条判断，所以镜像里有、快照里没有——同一份数据两种结果。
//
// 反向验证：把 `if (在下列(源, 每日根)) return;` 改回 `if (path.basename(源) === "每日" || …)`，本条测试必须红。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 建备份 } from "../插件/备份/核心.mjs";

function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生每日快照-"));
  const 目的地 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生每日到-"));
  fs.mkdirSync(path.join(根, "config"), { recursive: true });
  fs.writeFileSync(
    path.join(根, "config", "本机.json"),
    `${JSON.stringify({ 备份目的地: 目的地 }, null, 2)}\n`,
    "utf8",
  );
  // 一个板块，里面有个叫「每日」的记忆目录
  const 每日 = path.join(根, "板块", "甲", "记忆", "每日");
  fs.mkdirSync(每日, { recursive: true });
  fs.writeFileSync(path.join(每日, "2026-11-18.md"), "# 今天的笔记\n", "utf8");
  fs.mkdirSync(path.join(根, "共享"), { recursive: true });
  fs.writeFileSync(path.join(根, "共享", "待办板.md"), "# 待办板\n", "utf8");
  return { 根, 目的地 };
}

test("板块自己的 记忆/每日/ 必须进每日快照", async () => {
  const { 根, 目的地 } = 造根();
  const 备份 = 建备份({ 根, 配置: { 备份目的地: 目的地 } });
  const 结果 = await 备份.跑();
  assert.equal(结果.错误, undefined, "备份不该报错");

  const 快照 = 结果.每日快照?.路径;
  assert.ok(快照 && fs.existsSync(快照), `快照没生成：${JSON.stringify(结果.每日快照)}`);
  const 该在的 = path.join(快照, "板块", "甲", "记忆", "每日", "2026-11-18.md");
  assert.ok(
    fs.existsSync(该在的),
    `每日期刊笔记没进快照：${path.relative(快照, 该在的)} 不存在（目录里有：${JSON.stringify(
      fs.readdirSync(path.join(快照, "板块", "甲", "记忆")),
    )}）`,
  );

  // 备份自己的 每日根 当然不许被抄进去（不然无限套娃）
  assert.ok(
    !fs.existsSync(path.join(快照, "每日")),
    "备份自己的 每日 根不该出现在快照里",
  );
});
