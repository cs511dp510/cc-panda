// 命令行接口的验收测试：起一个带假模型的叹生，bin/call 能叫能力；没在跑时说清楚。
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import test from "node:test";
import {
  复制插件,
  找空闲端口,
  等异步,
  跑叫能力,
  造临时根,
  项目根,
} from "./工具.mjs";

function 起叹生(根, 配置路径) {
  const 子 = spawn("bash", [path.join(项目根, "bin", "start"), "--根", 根, "--配置", 配置路径], {
    cwd: 项目根,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let 输出 = "";
  子.stdout.on("data", (段) => {
    输出 += 段.toString();
  });
  子.stderr.on("data", (段) => {
    输出 += 段.toString();
  });
  return {
    子,
    取输出: () => 输出,
  };
}

function 停叹生(叹生) {
  return new Promise((解决) => {
    if (叹生.子.exitCode !== null) {
      解决();
      return;
    }
    const 定时 = setTimeout(() => {
      try {
        叹生.子.kill("SIGKILL");
      } catch {
        // 已经退了。
      }
    }, 5000);
    叹生.子.once("exit", () => {
      clearTimeout(定时);
      解决();
    });
    try {
      叹生.子.kill("SIGTERM");
    } catch {
      clearTimeout(定时);
      解决();
    }
  });
}

test("17. 命令行：叹生在跑时 bin/call 能拿到结果；没在跑时说「叹生没在跑」", async () => {
  const 临时 = await 造临时根();
  复制插件(临时.根, "发动机");
  复制插件(临时.根, "命令行");
  const 叹生 = 起叹生(临时.根, 临时.配置路径);
  try {
    await 等异步(
      async () => {
        try {
          const 响应 = await fetch(`http://127.0.0.1:${临时.端口}/状态`);
          return 响应.ok;
        } catch {
          return false;
        }
      },
      15000,
      "叹生的命令行接口起来",
    );

    const 开 = 跑叫能力(
      "发动机.开对话",
      JSON.stringify({
        名字: "命令行测试",
        开场提示词: "你好。",
        模型: { 提供方: "假", 型号: "假" },
      }),
      临时.配置路径,
    );
    assert.equal(开.status, 0, `bin/call 开对话应该成功：\n${开.stdout}\n${开.stderr}\n叹生输出：\n${叹生.取输出()}`);
    const { 对话编号 } = JSON.parse(开.stdout);
    assert.ok(对话编号, "开对话应该返回对话编号");

    const 结果 = 跑叫能力("发动机.列对话", "{}", 临时.配置路径);
    assert.equal(结果.status, 0, `bin/call 应该成功：\n${结果.stdout}\n${结果.stderr}\n叹生输出：\n${叹生.取输出()}`);
    const 列表 = JSON.parse(结果.stdout);
    assert.ok(Array.isArray(列表), "列对话应该返回数组");
    assert.equal(列表.length, 1);
    assert.equal(列表[0].名字, "命令行测试");

    const 关 = 跑叫能力("发动机.关对话", JSON.stringify({ 对话编号 }), 临时.配置路径);
    assert.equal(关.status, 0, `bin/call 关对话应该成功：\n${关.stdout}\n${关.stderr}`);
    assert.deepEqual(JSON.parse(关.stdout), { 已关闭: true });
  } finally {
    await 停叹生(叹生);
    临时.清理();
  }
});

test("17b. 叹生没在跑：bin/call 给出「叹生没在跑，先 bin/start」", async () => {
  const 端口 = await 找空闲端口();
  const 临时 = await 造临时根({ 端口 });
  try {
    const 结果 = 跑叫能力("发动机.列对话", "{}", 临时.配置路径);
    assert.notEqual(结果.status, 0);
    assert.match(结果.stderr, /叹生没在跑，先 bin\/start/);
  } finally {
    临时.清理();
  }
});
