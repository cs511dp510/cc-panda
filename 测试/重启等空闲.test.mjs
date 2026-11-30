// bin/重启 的「等到没人忙再动手」长等模式（--等 <分钟>）。
// 2026-11-10 的问题：为了等空闲，人工挂了 6 次盯空闲脚本，每次 3 分钟超时再重挂。
// 这里一律用 --试 + TANSHENG_RESTART_BUSY_CMD 假数据，绝不真重启、绝不碰真进程。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";

const 重启 = path.join(项目根, "bin", "重启");

/** 造一个「列对话」的替身脚本：stdout 就是发动机.列对话 的 JSON。 */
function 造列对话(根, 名字, 脚本体) {
  const 文件 = path.join(根, `${名字}.sh`);
  fs.writeFileSync(文件, `#!/bin/bash\n${脚本体}\n`, "utf8");
  fs.chmodSync(文件, 0o755);
  return 文件;
}

function 跑重启(参数, 选项 = {}) {
  return spawnSync("bash", [重启, ...参数], {
    cwd: 项目根,
    encoding: "utf8",
    timeout: 30000,
    env: {
      ...process.env,
      ME: "板块-锤子",
      TANSHENG_RESTART_POLL_SEC: "1",
      ...(选项.env ?? {}),
    },
  });
}

/** 一直忙：只有一个板块-脑壳在忙。 */
function 一直忙(根) {
  return 造列对话(
    根,
    "一直忙",
    `echo '[{"名字":"板块-脑壳","忙":true},{"名字":"板块-复盘","忙":false}]'`,
  );
}

/** 不忙。 */
function 一直空(根) {
  return 造列对话(根, "一直空", `echo '[]'`);
}

/** 第一次说忙，之后说空（模拟「等到一半它说完了」）。 */
function 忙一次就空(根) {
  const 计数 = path.join(根, "查了几次.txt");
  return 造列对话(
    根,
    "忙一次就空",
    [
      `f="${计数}"`,
      `if [ -f "$f" ]; then echo '[]'; else echo 'x' > "$f"; echo '[{"名字":"板块-脑壳","忙":true}]'; fi`,
    ].join("\n"),
  );
}

function 临时根() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "重启等空闲-"));
}

test("不传 --等：忙就退，跟以前一模一样", () => {
  const 根 = 临时根();
  const 结果 = 跑重启(["--试"], { env: { TANSHENG_RESTART_BUSY_CMD: 一直忙(根) } });
  assert.equal(结果.status, 1, "忙的时候必须是退出码 1（被杀掉/挂住都算没过）");
  assert.match(结果.stdout, /有别的对话正在忙：板块-脑壳/);
  assert.match(结果.stdout, /宪法第 6 条/);
  assert.doesNotMatch(结果.stdout, /试运行/, "忙的时候不许抢跑去做试运行");
  fs.rmSync(根, { recursive: true, force: true });
});

test("不传 --等：不忙就照原流程重启（用 --试 验）", () => {
  const 根 = 临时根();
  const 结果 = 跑重启(["--试"], { env: { TANSHENG_RESTART_BUSY_CMD: 一直空(根) } });
  assert.equal(结果.status, 0, `应该退出 0，实际 ${结果.status}：${结果.stdout}${结果.stderr}`);
  assert.match(结果.stdout, /试运行：没有别的对话在忙/);
  assert.match(结果.stdout, /延迟 8 秒再动手/);
  fs.rmSync(根, { recursive: true, force: true });
});

test("--等 到点还忙：退出非 0，说清等了多久、是谁在忙", () => {
  const 根 = 临时根();
  const 结果 = 跑重启(["--等", "0.05", "--试"], {
    env: { TANSHENG_RESTART_BUSY_CMD: 一直忙(根) },
  });
  assert.equal(结果.status, 1, "等超时有人忙必须退出码 1（被杀掉/挂住都算没过）");
  assert.match(结果.stdout, /等了 0\.05 分钟仍有人忙：板块-脑壳/);
  assert.match(结果.stdout, /宪法第 6 条/);
  // 等的时候不许抢跑：超时这一路不许出现「试运行 / 要重启」
  assert.doesNotMatch(结果.stdout, /试运行/);
  assert.doesNotMatch(结果.stdout, /秒后重启/);
  // 等的过程要看得见：至少要打印过「第 1 次检查，还忙」
  assert.match(结果.stdout, /第 1 次检查，还忙：板块-脑壳，再等 1 秒/);
  assert.match(结果.stdout, /第 3 次检查/, "3 秒、每秒查一次，应该查过至少 3 次");
  fs.rmSync(根, { recursive: true, force: true });
});

test("--等 中途变空闲：会走重启流程（用 --试 验，不真重启）", () => {
  const 根 = 临时根();
  const 结果 = 跑重启(["--等", "0.05", "--试"], {
    env: { TANSHENG_RESTART_BUSY_CMD: 忙一次就空(根) },
  });
  assert.equal(结果.status, 0, `应该退出 0，实际 ${结果.status}：${结果.stdout}${结果.stderr}`);
  assert.match(结果.stdout, /第 1 次检查，还忙：板块-脑壳/);
  assert.match(结果.stdout, /等到没人忙了（查了 2 次，等了 1 秒）/);
  assert.match(结果.stdout, /试运行/, "空闲后必须走到「决定重启」这一步");
  assert.match(结果.stdout, /延迟 8 秒再动手/);
  fs.rmSync(根, { recursive: true, force: true });
});

test("--等 和延迟秒数能一起用：延迟以数字参数为准", () => {
  const 根 = 临时根();
  const 结果 = 跑重启(["20", "--等", "0.05", "--试"], {
    env: { TANSHENG_RESTART_BUSY_CMD: 一直空(根) },
  });
  assert.equal(结果.status, 0);
  assert.match(结果.stdout, /延迟 20 秒再动手/);
  fs.rmSync(根, { recursive: true, force: true });
});

test("忙的是自己：不算别人在干活，不用等", () => {
  const 根 = 临时根();
  const 列对话 = 造列对话(
    根,
    "自己忙",
    `echo '[{"名字":"板块-锤子","忙":true},{"名字":"板块-脑壳","忙":false}]'`,
  );
  const 结果 = 跑重启(["--等", "1", "--试"], { env: { TANSHENG_RESTART_BUSY_CMD: 列对话 } });
  assert.equal(结果.status, 0, `自己忙不该拦，实际 ${结果.status}：${结果.stdout}${结果.stderr}`);
  assert.match(结果.stdout, /试运行：没有别的对话在忙/);
  assert.doesNotMatch(结果.stdout, /第 1 次检查/, "没人忙就不该进等待循环");
  fs.rmSync(根, { recursive: true, force: true });
});

test("--等 没跟数字：直接说清楚怎么用，退出非 0", () => {
  const 根 = 临时根();
  const 结果 = 跑重启(["--等"], { env: { TANSHENG_RESTART_BUSY_CMD: 一直空(根) } });
  assert.equal(结果.status, 2);
  assert.match(结果.stdout + 结果.stderr, /--等 后面要跟分钟数/);
  fs.rmSync(根, { recursive: true, force: true });
});
