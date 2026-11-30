// 远程执行核心：在清单里的机器上跑命令（走 ssh），外加看每台机器在不在。
// 只有 config/本机.json 的「远程执行.机器」里写了的机器能连，清单外一律拒。
// 开关和数字都在 默认设置.json 里，config/本机.json 的「远程执行」段可覆盖（总宪法第 7 条）。
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** 看机器用的轻命令：对方是 Arch，可能没装 hostname（inetutils），所以用 uname -n / /etc/hostname 一路。 */
const 默认轻命令 = "uname -n; uptime | head -1; df -h / | tail -1";

/** 数字：正数才收，否则用兜底。 */
function 取正数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? 数 : 兜底;
}

/** 谁调的：「板块-脑壳」「板块-锤子-帮手-xxx」这类对话名，规则化成板块名。 */
export function 归整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

/** 机器清单：只收 {名字, 别名} 都写全的条目；写坏的不进去，宁可不连。 */
function 规整机器(原) {
  if (!Array.isArray(原)) return [];
  const 结果 = [];
  for (const 项 of 原) {
    if (!项 || typeof 项 !== "object" || Array.isArray(项)) continue;
    const 名字 = typeof 项.名字 === "string" ? 项.名字.trim() : "";
    const 别名 = typeof 项.别名 === "string" ? 项.别名.trim() : "";
    if (!名字 || !别名) continue;
    结果.push({ 名字, 别名 });
  }
  return 结果;
}

/** 默认设置 + config/本机.json 的「远程执行」段；配置没写的退回默认。 */
export function 合设置(默认设置 = {}, 配置 = {}) {
  const 默认 = 默认设置 && typeof 默认设置 === "object" ? 默认设置 : {};
  const 段 =
    配置 && typeof 配置 === "object" && 配置.远程执行 && typeof 配置.远程执行 === "object"
      ? 配置.远程执行
      : {};

  return {
    开: typeof 段.开 === "boolean" ? 段.开 : 默认.开 !== false,
    超时秒: 取正数(段.超时秒, 取正数(默认.超时秒, 15)),
    输出最多字: 取正数(段.输出最多字, 取正数(默认.输出最多字, 4000)),
    ssh程序:
      typeof 段.ssh程序 === "string" && 段.ssh程序.trim()
        ? 段.ssh程序.trim()
        : typeof 默认.ssh程序 === "string" && 默认.ssh程序.trim()
          ? 默认.ssh程序.trim()
          : "ssh",
    轻命令:
      typeof 段.轻命令 === "string" && 段.轻命令.trim()
        ? 段.轻命令.trim()
        : typeof 默认.轻命令 === "string" && 默认.轻命令.trim()
          ? 默认.轻命令.trim()
          : 默认轻命令,
    机器: 规整机器(Array.isArray(段.机器) ? 段.机器 : 默认.机器),
  };
}

/**
 * 真跑一条 ssh：固定 BatchMode=yes（不弹密码）和 ConnectTimeout=5（连接最多等 5 秒），
 * 对方要跑的命令原样交给 ssh 的远端 shell。
 * 超时就杀掉子进程，返回 { 退出码: 124, 超时: true }，不抛异常（看机器要靠这个）。
 */
function 跑命令({ ssh程序, 别名, 命令, 超时毫秒, 输出最多字 }) {
  return new Promise((解决) => {
    let 子;
    try {
      子 = spawn(ssh程序, ["-o", "BatchMode=yes", "-o", "ConnectTimeout=5", 别名, "--", 命令], {
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (错误) {
      解决({ 退出码: 127, 输出: `起不来：${错误?.message ?? 错误}`, 超时: false, 是否截断: false });
      return;
    }

    let 输出 = "";
    let 超长 = false;
    let 已解决 = false;
    let 超时了 = false;
    let 定时 = null;

    function 加(段) {
      if (超长) return;
      const 文本 = 段.toString("utf8");
      if (输出.length + 文本.length > 输出最多字) {
        输出 += 文本.slice(0, Math.max(0, 输出最多字 - 输出.length));
        超长 = true;
        return;
      }
      输出 += 文本;
    }

    function 收尾(结果) {
      if (已解决) return;
      已解决 = true;
      if (定时) {
        clearTimeout(定时);
        定时 = null;
      }
      const 最终输出 = 超长 ? `${输出}\n…（输出超过 ${输出最多字} 字，已截断）` : 输出;
      解决({ ...结果, 输出: 最终输出, 是否截断: 超长 });
    }

    if (超时毫秒 > 0) {
      定时 = setTimeout(() => {
        超时了 = true;
        try {
          子.kill("SIGKILL");
        } catch {
          // 已经退了就退，不影响下面报超时。
        }
        收尾({ 退出码: 124, 超时: true });
      }, 超时毫秒);
      定时.unref?.();
    }

    子.stdout?.on("data", 加);
    子.stderr?.on("data", 加);
    子.once("error", (错误) => 收尾({ 退出码: 127, 输出: `起不来：${错误?.message ?? 错误}`, 超时: false }));
    子.once("close", (码, 信号) => {
      收尾({
        退出码: 超时了 ? 124 : Number.isInteger(码) ? 码 : 1,
        超时: 超时了,
        信号: 信号 ?? null,
      });
    });
  });
}

/**
 * 建一份远程执行。
 * @param {object} 选项
 * @param {string} 选项.根 项目根（日志写 根/data/插件/远程执行/日志.jsonl）
 * @param {object} 选项.配置 config/本机.json 的内容
 * @param {object} 选项.默认设置 插件自带的 默认设置.json
 */
export function 建远程({ 根, 配置 = {}, 默认设置 = {} } = {}) {
  if (!根) throw new Error("远程执行要项目根");

  const 设置 = 合设置(默认设置, 配置);

  function 记日志({ 机器, 命令, 退出码, 用时, 调用者 }) {
    try {
      const 文件 = path.join(根, "data", "插件", "远程执行", "日志.jsonl");
      fs.mkdirSync(path.dirname(文件), { recursive: true });
      const 行 = {
        时间: new Date().toISOString(),
        谁调的: 归整名字(调用者?.名字 ?? 调用者 ?? "") || "未知",
        机器,
        命令: String(命令 ?? "").slice(0, 200),
        退出码,
        用时,
      };
      fs.appendFileSync(文件, `${JSON.stringify(行)}\n`, "utf8");
    } catch {
      // 日志写不下去不能挡住跑命令。
    }
  }

  function 找机器(名字) {
    return 设置.机器.find((条) => 条.名字 === 名字 || 条.别名 === 名字) ?? null;
  }

  function 算用时毫秒(开始) {
    return Math.round((Date.now() - 开始) / 10) / 100;
  }

  /** 远程.跑：在清单里的一台机器上跑一条命令。 */
  async function 跑(参数 = {}) {
    if (!设置.开) throw new Error("远程执行的开关关着");
    const 机器名 = typeof 参数.机器 === "string" ? 参数.机器.trim() : "";
    if (!机器名) throw new Error("要写「机器」，例如 机器甲");
    const 命令 = typeof 参数.命令 === "string" ? 参数.命令.trim() : "";
    if (!命令) throw new Error("要写「命令」");

    const 条目 = 找机器(机器名);
    if (!条目) throw new Error(`「${机器名}」不在远程清单里，只有清单里的机器能连`);

    const 超时毫秒 = 取正数(参数.超时秒, 设置.超时秒) * 1000;
    const 开始 = Date.now();
    const 结果 = await 跑命令({
      ssh程序: 设置.ssh程序,
      别名: 条目.别名,
      命令,
      超时毫秒,
      输出最多字: 设置.输出最多字,
    });
    const 用时 = 算用时毫秒(开始);

    记日志({ 机器: 条目.名字, 命令, 退出码: 结果.退出码, 用时, 调用者: 参数.调用者 });

    const 回 = { 退出码: 结果.退出码, 输出: 结果.输出, 用时, 是否截断: 结果.是否截断 };
    if (结果.超时) 回.超时 = true;
    return 回;
  }

  /** 远程.看机器：对清单里每台机器跑一条轻命令，连不上标「连不上」，不抛异常。 */
  async function 看机器(参数 = {}) {
    if (!设置.开) throw new Error("远程执行的开关关着");
    const 超时毫秒 = 取正数(参数?.超时秒, 设置.超时秒) * 1000;
    const 机器们 = [];

    for (const 条目 of 设置.机器) {
      const 开始 = Date.now();
      const 结果 = await 跑命令({
        ssh程序: 设置.ssh程序,
        别名: 条目.别名,
        命令: 设置.轻命令,
        超时毫秒,
        输出最多字: 设置.输出最多字,
      });
      const 用时 = 算用时毫秒(开始);
      记日志({ 机器: 条目.名字, 命令: 设置.轻命令, 退出码: 结果.退出码, 用时, 调用者: 参数?.调用者 });

      let 在线 = false;
      let 摘要;
      if (结果.超时) {
        摘要 = "连不上（超时）";
      } else if (结果.退出码 === 0) {
        在线 = true;
        摘要 = 结果.输出.replace(/\s+/g, " ").trim() || "（没有输出）";
      } else if (结果.退出码 === 255 || 结果.退出码 === 127) {
        摘要 = "连不上";
      } else {
        在线 = true;
        摘要 = `命令出错了（退出码 ${结果.退出码}）`;
      }
      机器们.push({ 机器: 条目.名字, 在线, 用时, 摘要 });
    }

    return {
      机器们,
      一共: 机器们.length,
      在线: 机器们.filter((条) => 条.在线).length,
    };
  }

  return { 设置, 跑, 看机器 };
}
