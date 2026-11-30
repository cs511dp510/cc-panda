// 备份的核心：把不可再生的部分增量复制到备份目的地；目标里多出来的不删。
// 每次写一份清单；上次什么时候跑的记在 data/插件/备份/上次.json，给 bin/check 用。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function 补零(数) {
  return String(数).padStart(2, "0");
}

/** 本地日期，形如 2026-11-03。 */
export function 今天(日期 = new Date()) {
  return `${日期.getFullYear()}-${补零(日期.getMonth() + 1)}-${补零(日期.getDate())}`;
}

/** 把 ~、$HOME、${HOME} 换成家目录；别的原样返回。 */
export function 展开家目录(文本) {
  const 干净 = String(文本 ?? "").trim();
  if (!干净) return 干净;
  if (干净 === "~") return os.homedir();
  if (干净.startsWith("~/")) return path.join(os.homedir(), 干净.slice(2));
  if (干净 === "$HOME" || 干净 === "${HOME}") return os.homedir();
  if (干净.startsWith("$HOME/")) return path.join(os.homedir(), 干净.slice(6));
  if (干净.startsWith("${HOME}/")) return path.join(os.homedir(), 干净.slice(8));
  return 干净;
}

export function 解析路径(根, 文本) {
  if (typeof 文本 !== "string" || !文本.trim()) return null;
  const 展开 = 展开家目录(文本);
  return path.isAbsolute(展开) ? path.normalize(展开) : path.resolve(根, 展开);
}

function 尽量真实(路径) {
  try {
    return fs.realpathSync.native(路径);
  } catch {
    return path.resolve(路径);
  }
}

function 在下列(目标, 基) {
  const 真目标 = 尽量真实(目标);
  const 真基 = 尽量真实(基);
  return 真目标 === 真基 || 真目标.startsWith(真基 + path.sep);
}

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

function 写json(路径, 东西) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, `${JSON.stringify(东西, null, 2)}\n`, "utf8");
}

function 板顶加一行(文件, 行) {
  let 文本 =
    "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n";
  try {
    文本 = fs.readFileSync(文件, "utf8");
  } catch {
    // 板还没建，用默认文本。
  }
  const 行们 = 文本.split(/\r?\n/);
  if (行们.some((项) => 项.trim() === 行.trim())) return;
  const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
  if (标题位置 < 0) {
    行们.unshift(行);
  } else {
    let 插入 = 标题位置 + 1;
    while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
    行们.splice(插入, 0, 行);
  }
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 行们.join("\n"), "utf8");
}

/** 排除名单：默认设置里是正则字符串数组，config/本机.json 可覆盖。坏正则跳过，不拦备份。 */
const 默认排除名单 = ["\\.DS_Store$"];

export function 取排除规则(配置 = {}) {
  // 没配就用默认（.DS_Store 这类系统垃圾不备）；显式给了空数组才算「什么都备份」。
  const 名单 = Array.isArray(配置?.备份排除) ? 配置.备份排除 : 默认排除名单;
  const 结果 = [];
  for (const 项 of 名单) {
    if (typeof 项 !== "string" || !项.trim()) continue;
    try {
      结果.push(new RegExp(项));
    } catch {
      // 写错的正则不理它，宁可多备份，不少备份。
    }
  }
  return 结果;
}

/** 兼容 / 反斜杠统一，方便正则匹配。 */
function 命中排除(相对, 规则们) {
  const 看 = String(相对).split(path.sep).join("/");
  return 规则们.some((规则) => 规则.test(看));
}

/** 保留天数：默认 14，config/本机.json 的「备份保留天数」可覆盖；坏值按默认。 */
export function 取保留天数(配置 = {}) {
  const 数 = Number(配置?.备份保留天数);
  return Number.isFinite(数) && 数 >= 1 ? Math.floor(数) : 14;
}

function 数文件(目录) {
  let 数 = 0;
  const 栈 = [目录];
  while (栈.length > 0) {
    const 当前 = 栈.pop();
    let 项们;
    try {
      项们 = fs.readdirSync(当前, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const 项 of 项们) {
      const 位置 = path.join(当前, 项.name);
      if (项.isDirectory()) 栈.push(位置);
      else 数 += 1;
    }
  }
  return 数;
}

/**
 * 「这次该备份哪些源」——唯一权威。
 * 备份和体检都问这一处，别再各算各的：不存在的源不该备，也不该被要求出现在快照里。
 * 返回绝对路径；顺序固定。
 */
export function 该备份的源(根) {
  const 候选 = [
    path.join(根, "板块"),
    path.join(根, "共享"),
    path.join(根, "个人层"),
    path.join(根, "宪法"),
    path.join(根, "data", "插件", "快照", "台账.jsonl"),
  ];
  // 「有内容」才算这次的源：不存在、空目录、空台账文件都不算——没东西可备，也不该要求它出现在快照里。
  return 候选.filter((项) => 源里有文件(项));
}

/** 这个源里有没有真文件；空目录/不存在都算没有。体检用它放过「空源」。 */
export function 源里有文件(路径) {
  try {
    const 状态 = fs.statSync(路径);
    if (状态.isFile()) return true;
    if (!状态.isDirectory()) return false;
    const 队列 = [路径];
    while (队列.length > 0) {
      const 当前 = 队列.pop();
      for (const 项 of fs.readdirSync(当前, { withFileTypes: true })) {
        const 子 = path.join(当前, 项.name);
        if (项.isFile()) return true;
        if (项.isDirectory()) 队列.push(子);
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * 建一个备份器。
 * 配置里的「备份目的地」没配就不自己挑地方，只报出来。
 */
export function 建备份({ 根, 配置 = {} } = {}) {
  if (!根) throw new Error("备份需要项目根");

  const 上次路径 = path.join(根, "data", "插件", "备份", "上次.json");
  const 日志路径 = path.join(根, "data", "插件", "备份", "日志.jsonl");
  const 排除规则 = 取排除规则(配置);
  const 保留天数 = 取保留天数(配置);
  const 待办路径 = path.join(根, "共享", "待办板.md");
  const 目的地文本 =
    typeof 配置?.备份目的地 === "string" ? 配置.备份目的地.trim() : "";
  const 目的地 = 解析路径(根, 目的地文本);

  function 加待办() {
    板顶加一行(待办路径, "要主人定：备份放哪");
  }

  function 列源们() {
    return 该备份的源(根);
  }

  async function 跑() {
    if (!目的地) {
      加待办();
      return {
        错误: "备份目的地没配",
        待办: "要主人定：备份放哪",
      };
    }

    const 备份根 = path.join(目的地, "叹生备份");
    try {
      fs.mkdirSync(备份根, { recursive: true });
    } catch (错误) {
      return {
        错误: `备份目的地用不了：${错误?.message ?? String(错误)}`,
        目的地,
      };
    }

    const 开始 = Date.now();
    const 复制 = [];
    let 跳过 = 0;
    let 排除 = 0;

    function 要跳过(位置) {
      // 只跳过真正的备份输出目录；目的地本身如果放在某个源里面，别的文件照常备份。
      return 在下列(位置, 备份根);
    }

    function 处理文件(文件, 状态) {
      if (要跳过(文件)) return;
      const 相对 = path.relative(根, 文件).split(path.sep).join("/");
      // 排除名单里的（默认 .DS_Store 这种垃圾）：不复制，也不算跳过，单独计一个「排除」。
      if (命中排除(相对, 排除规则)) {
        排除 += 1;
        return;
      }
      const 目标 = path.join(备份根, 相对);

      let 旧 = null;
      try {
        旧 = fs.statSync(目标);
      } catch {
        旧 = null;
      }

      const 变了 =
        !旧 ||
        旧.size !== 状态.size ||
        Math.abs(旧.mtimeMs - 状态.mtimeMs) > 1;

      if (!变了) {
        跳过 += 1;
        return;
      }

      fs.mkdirSync(path.dirname(目标), { recursive: true });
      fs.copyFileSync(文件, 目标);
      fs.utimesSync(目标, 状态.atime, 状态.mtime);
      复制.push({
        从: 相对,
        到: 目标,
        字节: 状态.size,
      });
    }

    function 走(源) {
      if (要跳过(源)) return;
      let 状态;
      try {
        状态 = fs.lstatSync(源);
      } catch {
        return;
      }
      if (状态.isSymbolicLink()) return;
      if (状态.isDirectory()) {
        let 项们;
        try {
          项们 = fs.readdirSync(源, { withFileTypes: true });
        } catch {
          return;
        }
        for (const 项 of 项们) 走(path.join(源, 项.name));
        return;
      }
      if (状态.isFile()) 处理文件(源, 状态);
    }

    for (const 源 of 列源们()) 走(源);

    // 每日快照：四个源目录整份抄到 <备份根>/每日/<今天>/，当天再跑就覆盖式更新。
    const 每日根 = path.join(备份根, "每日");
    const 日期 = 今天();
    const 每日路径 = path.join(每日根, 日期);
    let 每日复制 = 0;
    function 抄到每日(源, 相对) {
      let 状态;
      try {
        状态 = fs.lstatSync(源);
      } catch {
        return;
      }
      if (状态.isSymbolicLink()) return;
      if (状态.isDirectory()) {
        // 只排除「备份自己的每日根」，不能按名字排：板块自己也有 记忆/每日/
        // （2026-11-18 发现：按名字排会把三个板块的每日笔记全漏在快照外）。
        if (在下列(源, 每日根)) return;
        let 项们;
        try {
          项们 = fs.readdirSync(源, { withFileTypes: true });
        } catch {
          return;
        }
        for (const 项 of 项们) 抄到每日(path.join(源, 项.name), 相对 ? `${相对}/${项.name}` : 项.name);
        return;
      }
      if (!状态.isFile()) return;
      if (命中排除(相对, 排除规则)) return;
      if (/^清单-.*\.json$/.test(path.basename(相对))) return;
      const 目标 = path.join(每日路径, 相对);
      fs.mkdirSync(path.dirname(目标), { recursive: true });
      fs.copyFileSync(源, 目标);
      每日复制 += 1;
    }
    for (const 目录名 of ["板块", "共享", "个人层", "宪法"]) {
      const 源 = path.join(根, 目录名);
      if (!fs.existsSync(源)) continue;
      抄到每日(源, 目录名);
    }

    // 过期清理：只清 每日/ 下面过期的日期目录，镜像本体和别的目录一概不碰。
    const 清掉了 = [];
    let 日期目录们 = [];
    try {
      日期目录们 = fs
        .readdirSync(每日根, { withFileTypes: true })
        .filter((项) => 项.isDirectory())
        .map((项) => 项.name);
    } catch {
      日期目录们 = [];
    }
    const 现在毫秒 = Date.now();
    for (const 名 of 日期目录们) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(名)) continue;
      const 那天 = new Date(`${名}T00:00:00`).getTime();
      if (!Number.isFinite(那天)) continue;
      const 差天 = Math.floor((现在毫秒 - 那天) / 86400000);
      if (差天 <= 保留天数) continue;
      const 位置 = path.join(每日根, 名);
      const 文件数 = 数文件(位置);
      try {
        fs.mkdirSync(path.dirname(日志路径), { recursive: true });
        fs.appendFileSync(
          日志路径,
          `${JSON.stringify({
            时间: new Date().toISOString(),
            动作: "清掉每日",
            目录: 名,
            文件数,
            保留天数,
          })}\n`,
          "utf8",
        );
      } catch {
        // 日志写不上也得清，不然备份盘会一直涨。
      }
      try {
        fs.rmSync(位置, { recursive: true, force: true });
        清掉了.push({ 目录: 名, 文件数 });
      } catch {
        // 清不掉下轮再说。
      }
    }
    const 每日快照 = { 路径: 每日路径, 保留天数, 清掉了 };

    const 用时毫秒 = Date.now() - 开始;
    const 时间 = new Date().toISOString();
    const 清单路径 = path.join(备份根, `清单-${今天()}.json`);
    const 清单 = {
      时间,
      目的地,
      源: 列源们().map((项) => path.relative(根, 项).split(path.sep).join("/")),
      复制,
      跳过,
      排除,
      复制了几样: 复制.length,
      每日快照,
      用时毫秒,
    };
    写json(清单路径, 清单);

    const 上次 = {
      时间,
      目的地,
      复制数: 复制.length,
      跳过数: 跳过,
      排除数: 排除,
      每日快照: 每日快照.路径,
      用时毫秒,
      清单: 清单路径,
    };
    写json(上次路径, 上次);

    return {
      备份了: true,
      目的地,
      复制: 复制.length,
      跳过,
      排除,
      每日快照,
      用时毫秒,
      清单: 清单路径,
    };
  }

  return {
    跑,
    上次路径,
    待办路径,
    目的地,
  };
}
