// 快照的核心：存、退回、列表、清理。
// 插件本身和 bin/undo 都走这一份代码；叹生没在跑时 bin/undo 直接调这里。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/快照 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(本文件), "..", "..");
}

function 补零(数, 宽 = 2) {
  return String(数).padStart(宽, "0");
}

/** 文件夹名用的时间：20261103-021530-123。 */
function 时间戳(日期) {
  return [
    `${日期.getFullYear()}${补零(日期.getMonth() + 1)}${补零(日期.getDate())}`,
    `${补零(日期.getHours())}${补零(日期.getMinutes())}${补零(日期.getSeconds())}`,
    补零(日期.getMilliseconds(), 3),
  ].join("-");
}

/** 对话名前面的「板块-」去掉：板块-锤子 → 锤子；锤子-帮手-3、界面、脑壳 保持原样。 */
export function 去板块前缀(名字) {
  const 文本 = String(名字 ?? "").trim();
  return 文本.startsWith("板块-") ? 文本.slice("板块-".length).trim() || 文本 : 文本;
}

/** 台账里的「谁」认成板块：板块-锤子、锤子-帮手-3、锤子 都算「锤子」。 */
export function 板块名(名字) {
  const 干净 = 去板块前缀(名字);
  const 位置 = 干净.indexOf("-帮手-");
  return (位置 > 0 ? 干净.slice(0, 位置) : 干净).trim();
}

/**
 * 按名字找人时，台账里的这一行算不算要找的那个人。
 * 统一名字开着：找板块名（锤子）就连「板块-锤子」「锤子-帮手-3」一起找到；
 * 找某个帮手（锤子-帮手-3）就只找它；关掉就是一字不差才算。
 */
export function 是这个人(行里的谁, 要找的, 统一 = true) {
  const 行谁 = String(行里的谁 ?? "");
  const 要 = String(要找的 ?? "");
  if (!统一) return 行谁 === 要;
  const 去了前缀 = 去板块前缀(要);
  if (去了前缀.includes("-帮手-")) return 去板块前缀(行谁) === 去了前缀;
  return 板块名(行谁) === 去了前缀;
}

/** 谁的名字要放进文件夹，去掉路径分隔符和奇怪的字符。 */
function 安全名字(名字) {
  const 文本 = String(名字 ?? "").trim();
  const 干净 = 文本.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "");
  return 干净.slice(0, 40) || "未知";
}

function 绝对路径(根, 路径) {
  if (typeof 路径 !== "string" || !路径.trim()) throw new Error("路径得是一个非空字符串");
  return path.isAbsolute(路径) ? path.normalize(路径) : path.resolve(根, 路径);
}

function 项目相对(根, 绝对) {
  const 相对 = path.relative(根, 绝对);
  if (!相对 || 相对 === "") return ".";
  if (相对.startsWith("..") || path.isAbsolute(相对)) {
    throw new Error(`路径不在项目里：${绝对}`);
  }
  return 相对.split(path.sep).join("/");
}

function 是文件(路径) {
  try {
    return fs.statSync(路径).isFile();
  } catch {
    return false;
  }
}

function 读台账(台账路径) {
  if (!fs.existsSync(台账路径)) return [];
  const 行们 = [];
  for (const 一行 of fs.readFileSync(台账路径, "utf8").split("\n")) {
    if (!一行.trim()) continue;
    try {
      行们.push(JSON.parse(一行));
    } catch {
      // 坏行跳过，不因为一行坏掉就退不了别的。
    }
  }
  return 行们;
}

function 追台账(台账路径, 行) {
  fs.mkdirSync(path.dirname(台账路径), { recursive: true });
  fs.appendFileSync(台账路径, JSON.stringify(行) + "\n", "utf8");
}

/**
 * 建一套快照工具。
 * 根：项目根；配置：config/本机.json 合并后的对象（用「快照保留天数」「统一名字」）。
 */
export function 建快照({ 根 = 算项目根(), 配置 = {} } = {}) {
  const 快照根 = path.join(根, "data", "插件", "快照");
  const 台账路径 = path.join(快照根, "台账.jsonl");
  const 归档快照 = path.join(根, "data", "归档", "快照");
  const 归档退回 = path.join(根, "data", "归档", "快照退回");

  const 保留天数 = (() => {
    const 数 = Number(配置?.快照保留天数);
    return Number.isFinite(数) && 数 >= 0 ? 数 : 30;
  })();

  // 统一名字：写进台账的「谁」去掉「板块-」前缀，按名字找人时认旧写法。默认开。
  const 统一名字 = 配置?.统一名字 !== false;

  let 序号 = 0;

  function 造编号(时间) {
    序号 += 1;
    return `快照-${时间戳(时间)}-${补零(序号, 3)}`;
  }

  function 能退(行) {
    if (!行 || typeof 行 !== "object") return false;
    if (行.新建) {
      try {
        return 是文件(绝对路径(根, 行.路径));
      } catch {
        return false;
      }
    }
    if (!行.快照位置) return false;
    try {
      return 是文件(绝对路径(根, 行.快照位置));
    } catch {
      return false;
    }
  }

  function 公开的(行) {
    return {
      编号: 行.编号,
      时间: 行.时间,
      谁: 行.谁,
      对话编号: 行.对话编号 ?? "",
      路径: 行.路径,
      新建: Boolean(行.新建),
      快照位置: 行.快照位置 ?? null,
    };
  }

  /** 把超过保留天数的快照文件挪进 data/归档/快照/，不删。 */
  function 清理() {
    if (保留天数 < 0) return [];
    const 截止 = Date.now() - 保留天数 * 24 * 60 * 60 * 1000;
    const 搬了 = [];
    for (const 行 of 读台账(台账路径)) {
      if (!行.快照位置) continue;
      const 时间 = Date.parse(行.时间);
      if (!Number.isFinite(时间) || 时间 >= 截止) continue;

      let 源;
      let 相对;
      try {
        源 = 绝对路径(根, 行.快照位置);
        相对 = 项目相对(快照根, 源);
      } catch {
        continue;
      }
      if (!是文件(源)) continue;

      const 目标 = path.join(归档快照, 相对);
      if (fs.existsSync(目标)) continue;
      try {
        fs.mkdirSync(path.dirname(目标), { recursive: true });
        fs.renameSync(源, 目标);
        搬了.push({ 编号: 行.编号, 归档位置: 项目相对(根, 目标) });
      } catch {
        // 搬不动就留在原地，下次再试；不许因此把快照弄没。
      }
    }
    return 搬了;
  }

  /** 存一份快照。文件原来不存在就记「新建」，退回时挪进归档，不删。 */
  function 存(参数 = {}) {
    const 路径 = 参数.路径 ?? 参数.文件;
    const 目标 = 绝对路径(根, 路径);
    const 相对 = 项目相对(根, 目标);
    const 存在 = fs.existsSync(目标);
    if (存在 && !是文件(目标)) throw new Error(`只能给文件存快照，这个是文件夹：${相对}`);

    const 时间 = new Date();
    const 编号 = 造编号(时间);
    const 原名字 =
      typeof 参数.名字 === "string" && 参数.名字.trim() ? 参数.名字.trim() : "未知";
    const 谁 = 安全名字(原名字);
    let 快照文件夹 = path.join(快照根, `${时间戳(时间)}-${谁}`);
    if (fs.existsSync(快照文件夹)) {
      快照文件夹 = path.join(快照根, `${时间戳(时间)}-${谁}-${序号}`);
    }
    const 快照位置 = 存在 ? path.join(快照文件夹, 相对) : null;

    if (存在) {
      fs.mkdirSync(path.dirname(快照位置), { recursive: true });
      fs.copyFileSync(目标, 快照位置);
    }

    const 行 = {
      编号,
      时间: 时间.toISOString(),
      谁: 统一名字 ? 去板块前缀(原名字) : 原名字,
      对话编号: 参数.对话编号 ?? "",
      路径: 相对,
      快照位置: 快照位置 ? 项目相对(根, 快照位置) : null,
      新建: !存在,
    };
    追台账(台账路径, 行);
    清理();
    return { 快照编号: 编号 };
  }

  /** 最近能退回的改动，新的在前。 */
  function 列表(参数 = {}) {
    const 数量数 = Number(参数.数量);
    const 数量 = Number.isInteger(数量数) && 数量数 > 0 ? 数量数 : 20;
    let 目标 = null;
    const 路径 = 参数.路径 ?? 参数.文件;
    if (路径 !== undefined) {
      目标 = 项目相对(根, 绝对路径(根, 路径));
    }

    const 结果 = [];
    const 行们 = 读台账(台账路径);
    for (let 序 = 行们.length - 1; 序 >= 0; 序--) {
      const 行 = 行们[序];
      if (目标 !== null && 行.路径 !== 目标) continue;
      if (!能退(行)) continue;
      结果.push(公开的(行));
      if (结果.length >= 数量) break;
    }
    return 结果;
  }

  function 退回一行(行) {
    const 目标 = 绝对路径(根, 行.路径);
    const 存在 = fs.existsSync(目标);

    if (行.新建) {
      if (!存在) {
        return { 编号: 行.编号, 动作: "文件已经不在了，不用退回", 路径: 行.路径 };
      }
      // 先给当前版本存一份，退回本身也能再退回。
      存({ 对话编号: 行.编号, 名字: "退回前", 路径: 目标 });
      const 归档位置 = path.join(归档退回, 行.编号, 行.路径);
      fs.mkdirSync(path.dirname(归档位置), { recursive: true });
      fs.renameSync(目标, 归档位置);
      return {
        编号: 行.编号,
        动作: "新建的文件挪进归档（没删）",
        路径: 行.路径,
        归档位置: 项目相对(根, 归档位置),
      };
    }

    const 快照文件 = 绝对路径(根, 行.快照位置);
    if (!是文件(快照文件)) {
      throw new Error(`快照「${行.编号}」退不了：快照文件不在了`);
    }
    // 退回前把当前版本也存一份，退回本身也能再退回。
    if (存在) 存({ 对话编号: 行.编号, 名字: "退回前", 路径: 目标 });
    fs.mkdirSync(path.dirname(目标), { recursive: true });
    fs.copyFileSync(快照文件, 目标);
    return { 编号: 行.编号, 动作: "用快照写回", 路径: 行.路径 };
  }

  /**
   * 退回。参数三选一：
   * - {快照编号}
   * - {路径}
   * - {谁, 之后}：某个板块某个时间之后的全部改动
   */
  function 退回(参数 = {}) {
    const 编号参数 = 参数.快照编号 ?? 参数.编号;
    const 路径参数 = 参数.路径 ?? 参数.文件;
    const 谁参数 = 参数.谁 ?? 参数.板块 ?? 参数.名字;
    const 之后参数 = 参数.之后 ?? 参数.时间;

    if (编号参数 !== undefined) {
      const 编号 = String(编号参数);
      const 行 = 读台账(台账路径).find((项) => 项.编号 === 编号);
      if (!行) throw new Error(`找不到快照：${编号}`);
      if (!能退(行)) throw new Error(`快照「${编号}」退不了：快照文件不在了`);
      return { 退回了: [退回一行(行)] };
    }

    if (路径参数 !== undefined) {
      const 目标 = 项目相对(根, 绝对路径(根, 路径参数));
      const 行们 = 读台账(台账路径);
      let 找到 = null;
      for (let 序 = 行们.length - 1; 序 >= 0; 序--) {
        if (行们[序].路径 === 目标 && 能退(行们[序])) {
          找到 = 行们[序];
          break;
        }
      }
      if (!找到) throw new Error(`这个文件没有能退回的快照：${目标}`);
      return { 退回了: [退回一行(找到)] };
    }

    if (谁参数 !== undefined && 之后参数 !== undefined) {
      const 谁 = String(谁参数);
      const 起点 = new Date(之后参数);
      if (!Number.isFinite(起点.getTime())) {
        throw new Error(`「之后」不是能看懂的时间：${之后参数}`);
      }
      const 行们 = 读台账(台账路径)
        .filter((行) => 是这个人(行.谁, 谁, 统一名字))
        .filter((行) => {
          const 时间 = Date.parse(行.时间);
          return Number.isFinite(时间) && 时间 >= 起点.getTime();
        })
        .filter(能退);
      // 新的先退，最后留下的就是最早那一版。
      行们.sort((甲, 乙) => Date.parse(乙.时间) - Date.parse(甲.时间));
      return { 退回了: 行们.map(退回一行) };
    }

    throw new Error("要指明退哪个：快照编号 / 路径 / 谁+之后");
  }

  return { 存, 退回, 列表, 清理, 台账路径, 快照根 };
}
