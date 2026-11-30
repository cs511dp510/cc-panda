// 0117：压缩花销汇总脚本的回归测试。
//
// 抓的是一个真犯过的错：日志里 `数据.数据` 是**字符串**（事件被序列化过一次），
// 脚本却当成对象读，结果明明有 $0.0039 的记录，汇总却报「0/6 次报了数、合计 0 次多花调用」。
// 这条测试喂一份「真日志格式」（字符串），要求把数读出来；把脚本里的 JSON.parse 拿掉，它必须红。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 脚本 = path.join(项目根, "任务", "0117-压缩花销汇总.mjs");

// 一条真日志长这样：数据.数据 是字符串。数值故意取得不像整十，方便断言。
function 造真格式日志(目录) {
  const 事件体 = {
    对话编号: "板块-锤子-20261110-051250-8527",
    名字: "板块-锤子",
    原因: "threshold",
    压缩前token: 60571,
    压缩后token: 28440,
    耗时毫秒: 51128,
    用的模型: "opencode-go/glm-5.3-flash",
    多花调用次数: 1,
    这次花费: 0.00466075,
  };
  const 行 = {
    时间: "2026-11-18T10:35:49.283Z",
    级别: "事件",
    消息: "发动机.压缩完成",
    数据: { 谁: "发动机", 事件: "发动机.压缩完成", 数据: JSON.stringify(事件体) },
  };
  fs.writeFileSync(path.join(目录, "2026-11-18.jsonl"), JSON.stringify(行) + "\n");
}

function 跑汇总(目录) {
  return execFileSync(process.execPath, [脚本, "--目录", 目录], { encoding: "utf8" });
}

test("真日志格式（数据.数据 是字符串）读得出多花调用与花费", () => {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "压缩花销-"));
  try {
    造真格式日志(目录);
    const 输出 = 跑汇总(目录);
    assert.match(输出, /压缩次数：1/, `应认出 1 次压缩，实际输出：${输出}`);
    assert.match(输出, /多花调用次数合计：1/, "多花调用应读出 1 次，读成 0 说明没解析字符串");
    assert.match(输出, /\$0\.004661/, "花费应读出 0.004661（四舍五入到 6 位）");
    assert.match(输出, /glm-5\.3-flash/, "用的模型应读出来，读成「未知」说明字段没解析出来");
  } finally {
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("空目录不炸，老实说没有记录", () => {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "压缩花销空-"));
  try {
    const 输出 = 跑汇总(目录);
    assert.match(输出, /还没有「发动机\.压缩完成」记录/);
  } finally {
    fs.rmSync(目录, { recursive: true, force: true });
  }
});
