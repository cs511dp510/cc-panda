// bin/密钥 的验收测试：不碰真的凭据文件，全在临时根里造。
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 脚本 = path.join(项目根, "bin", "密钥");
const 假key = "sk-test-假的-key-1234567890";
const 原来的openCodeGo = "sk-existing-opencode-go-keep-me";

// 造一个临时根，里面放一份已经有 opencode-go 的 auth.json。
function 造临时根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "密钥测试-"));
  const 凭据 = path.join(根, "data", "插件", "发动机", "pi", "auth.json");
  fs.mkdirSync(path.dirname(凭据), { recursive: true });
  fs.writeFileSync(
    凭据,
    `${JSON.stringify(
      {
        "opencode-go": { type: "api_key", key: 原来的openCodeGo },
        openai: { type: "oauth", access: "a", refresh: "r", expires: 1 },
      },
      null,
      2,
    )}\n`,
    { mode: 0o644 },
  );
  return { 根, 凭据 };
}

// 跑脚本，把 输入 喂进 stdin；收齐 stdout / stderr / 退出码。
function 跑脚本(参数, 输入) {
  return new Promise((解决) => {
    const 子 = spawn(process.execPath, [脚本, ...参数], { cwd: 项目根 });
    let 出 = "";
    let 错 = "";
    子.stdout.on("data", (段) => {
      出 += 段.toString();
    });
    子.stderr.on("data", (段) => {
      错 += 段.toString();
    });
    子.on("close", (码) => {
      解决({ 码, 出, 错 });
    });
    子.stdin.end(输入 ?? "");
  });
}

test("填 deepseek：加进去、原来的 opencode-go 不动、屏幕上没有 key", async () => {
  const { 根, 凭据 } = 造临时根();

  const 结果 = await 跑脚本(["deepseek", "--根", 根], `${假key}\n`);
  assert.equal(结果.码, 0, `脚本没跑通：${结果.错}`);

  const 写后 = JSON.parse(fs.readFileSync(凭据, "utf8"));

  // ① 多了 deepseek，key 等于喂进去的假值
  assert.equal(写后.deepseek?.type, "api_key");
  assert.equal(写后.deepseek?.key, 假key);

  // ② 原来那条还在、没被改
  assert.equal(写后["opencode-go"]?.key, 原来的openCodeGo);
  assert.equal(写后["opencode-go"]?.type, "api_key");
  assert.equal(写后.openai?.type, "oauth");
  assert.equal(写后.openai?.refresh, "r");

  // ③ 屏幕上（含报错）不许出现那个 key
  assert.ok(!结果.出.includes(假key), "stdout 里泄露了 key");
  assert.ok(!结果.错.includes(假key), "stderr 里泄露了 key");

  // 附带：文件权限 600
  const 权限 = fs.statSync(凭据).mode & 0o777;
  assert.equal(权限, 0o600, `文件权限是 ${权限.toString(8)}，应当是 600`);

  fs.rmSync(根, { recursive: true, force: true });
});

test("换同一个提供方：旧值被覆盖，新旧 key 都不上屏", async () => {
  const { 根, 凭据 } = 造临时根();
  const 新key = "sk-test-换过的-0987654321";

  const 结果 = await 跑脚本(["opencode-go", "--根", 根], `${新key}\n`);
  assert.equal(结果.码, 0, `脚本没跑通：${结果.错}`);

  const 写后 = JSON.parse(fs.readFileSync(凭据, "utf8"));
  assert.equal(写后["opencode-go"].key, 新key);
  assert.ok(!结果.出.includes(新key));
  assert.ok(!结果.错.includes(新key));

  fs.rmSync(根, { recursive: true, force: true });
});

test("没有这个提供方：给用法、退出码 2、文件不动", async () => {
  const { 根, 凭据 } = 造临时根();
  const 改前 = fs.readFileSync(凭据, "utf8");

  const 结果 = await 跑脚本(["没这个提供方", "--根", 根], `${假key}\n`);
  assert.equal(结果.码, 2);
  assert.match(结果.错, /没有这个提供方/);
  assert.match(结果.错, /用法/);
  assert.equal(fs.readFileSync(凭据, "utf8"), 改前, "不该动凭据文件");

  fs.rmSync(根, { recursive: true, force: true });
});

test("不带参数：打用法、退出码 0、列出四个提供方", async () => {
  const 结果 = await 跑脚本([], "");
  assert.equal(结果.码, 0);
  assert.match(结果.出, /用法/);
  for (const 名字 of ["deepseek", "openai", "anthropic", "opencode-go"]) {
    assert.ok(结果.出.includes(名字), `用法里没列出 ${名字}`);
  }
});
