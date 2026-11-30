// bin/check 的一项：看门狗的事件文件、动作文件能解析；起过的看门狗现在还在跑。
// 没起过（没有 运行.json）不报：开发、测试时没起看门狗是正常的。
import fs from "node:fs";
import path from "node:path";
import { 读jsonl } from "./读台账.mjs";
import { 读json } from "./小工具.mjs";

export async function 体检({ 根 } = {}) {
  if (!根) throw new Error("看门狗体检需要项目根");
  const 问题 = [];
  const 数据 = path.join(根, "data", "插件", "看门狗");

  for (const [文件名, 称呼] of [
    ["事件.jsonl", "事件文件"],
    ["动作.jsonl", "动作文件"],
  ]) {
    const 文件 = path.join(数据, 文件名);
    if (!fs.existsSync(文件)) continue;
    const { 坏行们 } = 读jsonl(文件);
    for (const 坏 of 坏行们) {
      问题.push(`看门狗的${称呼} ${文件名} 第 ${坏.行} 行不是合法 JSON：${坏.原因}`);
    }
  }

  const 运行路径 = path.join(数据, "运行.json");
  if (fs.existsSync(运行路径)) {
    const 运行 = 读json(运行路径);
    if (!运行 || typeof 运行 !== "object" || Array.isArray(运行)) {
      问题.push("看门狗的 运行.json 不是合法 JSON 对象");
      return 问题;
    }

    const pid = Number(运行.pid);
    if (!Number.isInteger(pid) || pid <= 0) {
      问题.push("看门狗的 运行.json 里没有可用的 pid");
      return 问题;
    }

    let 活着 = true;
    try {
      process.kill(pid, 0);
    } catch (错误) {
      // EPERM 说明进程还在，只是没权限发信号；ESRCH 才是真不在了。
      活着 = 错误?.code === "EPERM";
    }
    if (!活着) {
      问题.push(`看门狗没在跑（运行.json 里的进程 ${pid} 不在了）`);
      return 问题;
    }

    const 间隔秒 = Number(运行.间隔秒);
    const 最近 = Date.parse(运行.最近扫描);
    if (!Number.isFinite(间隔秒) || 间隔秒 <= 0 || !Number.isFinite(最近)) {
      问题.push("看门狗的 运行.json 里没有可用的「间隔秒」或「最近扫描」");
      return 问题;
    }
    const 允许毫秒 = Math.max(间隔秒 * 3, 120) * 1000;
    if (Date.now() - 最近 > 允许毫秒) {
      问题.push(
        `看门狗心跳停了（上次扫描 ${运行.最近扫描}，已经超过 ${Math.round(允许毫秒 / 1000)} 秒）`,
      );
    }
  }

  return 问题;
}
