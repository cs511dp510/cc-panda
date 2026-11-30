// 回收站的核心：删东西先挪进回收站，能找回；每删一样记一行台账。
// 只碰自己文件夹里的运行数据；共享台账和板块记忆按任务单要求写。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 移进系统废纸篓 as 默认系统废纸篓 } from "./系统-mac.mjs";

const 库名 = "个人笔记";
const 库配置键 = 库名 + "库";

function 补零(数, 宽 = 2) {
  return String(数).padStart(宽, "0");
}

/** 文件夹名用的时间：20261103-041530-123。 */
export function 时间戳(日期 = new Date()) {
  return [
    `${日期.getFullYear()}${补零(日期.getMonth() + 1)}${补零(日期.getDate())}`,
    `${补零(日期.getHours())}${补零(日期.getMinutes())}${补零(日期.getSeconds())}`,
    `${补零(日期.getMilliseconds(), 3)}`,
  ].join("-");
}

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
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

/** 配置里的路径按项目根解析。 */
export function 解析路径(根, 文本) {
  if (typeof 文本 !== "string" || !文本.trim()) return null;
  const 展开 = 展开家目录(文本);
  return path.isAbsolute(展开) ? path.normalize(展开) : path.resolve(根, 展开);
}

/** 尽量拿到真实路径；文件还不存在时退回普通解析，防符号链接绕路。 */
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

function 规整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

function 取调用者名字(调用者) {
  if (typeof 调用者 === "string") return 规整名字(调用者);
  if (调用者 && typeof 调用者 === "object") return 规整名字(调用者.名字 ?? 调用者.谁);
  return "";
}

/** 配置里的库路径，可能是字符串数组；按项目根和 ~ 解析。 */
export function 读库路径们(配置, 根) {
  const 库 = 配置 && typeof 配置 === "object" ? 配置[库配置键] : null;
  const 路径们 = 库 && typeof 库 === "object" && Array.isArray(库.路径) ? 库.路径 : [];
  return 路径们
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 解析路径(根, 项.trim()))
    .filter(Boolean);
}

function 用du算KB(路径, 超时毫秒) {
  try {
    const 输出 = execFileSync("du", ["-sk", 路径], {
      encoding: "utf8",
      timeout: 超时毫秒,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const 数 = Number(String(输出).trim().split(/\s+/)[0]);
    return Number.isFinite(数) && 数 >= 0 ? 数 : 0;
  } catch {
    return 0;
  }
}

/** 算大小：文件按字节换算，文件夹用 du -sk。 */
export function 算大小KB(路径, 超时毫秒 = 15000) {
  try {
    const 状态 = fs.lstatSync(路径);
    if (状态.isFile() || 状态.isSymbolicLink()) {
      return Math.max(0, Math.ceil(状态.size / 1024));
    }
  } catch {
    return 0;
  }
  return 用du算KB(路径, 超时毫秒);
}

function 找不重名(目标) {
  if (!fs.existsSync(目标)) return 目标;
  const 目录 = path.dirname(目标);
  const 后缀 = path.extname(目标);
  const 基 = path.basename(目标, 后缀);
  for (let 序 = 2; 序 < 10000; 序++) {
    const 候选 = path.join(目录, `${基}-${序}${后缀}`);
    if (!fs.existsSync(候选)) return 候选;
  }
  throw new Error(`回收站里同名文件太多，放不下：${目标}`);
}

function 读台账(路径) {
  let 文本 = "";
  try {
    文本 = fs.readFileSync(路径, "utf8");
  } catch {
    return [];
  }
  const 行们 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (条 && typeof 条 === "object" && !Array.isArray(条)) 行们.push(条);
    } catch {
      // 坏行跳过：不能因为一行坏掉就找不回别的东西。
    }
  }
  return 行们;
}

function 追台账(路径, 行) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.appendFileSync(路径, `${JSON.stringify(行)}\n`, "utf8");
}

function 复制再删(源, 目标) {
  const 状态 = fs.lstatSync(源);
  if (状态.isDirectory()) {
    fs.cpSync(源, 目标, { recursive: true, preserveTimestamps: true, force: true });
  } else {
    fs.copyFileSync(源, 目标);
  }
  fs.rmSync(源, { recursive: true, force: true });
}

function 挪过去(源, 目标) {
  fs.mkdirSync(path.dirname(目标), { recursive: true });
  try {
    fs.renameSync(源, 目标);
  } catch {
    // 跨磁盘（EXDEV）或者别的挪不动：先完整复制过去，再删原件。
    复制再删(源, 目标);
  }
}

/** 兜底目录里的相对位置：项目里的用项目相对路径，外面的去掉开头斜杠。 */
function 兜底相对位置(根, 绝对) {
  if (绝对 === 根 || 绝对.startsWith(根 + path.sep)) {
    return path.relative(根, 绝对);
  }
  return 绝对.replace(/^[\\/]+/, "");
}

/**
 * 建一个回收站。
 * 配置里的「回收站」不是「项目内」就用系统废纸篓；测试一律设成「项目内」。
 */
export function 建回收站({
  根,
  配置 = {},
  取能力,
  系统废纸篓 = 默认系统废纸篓,
} = {}) {
  if (!根) throw new Error("回收站需要项目根");

  const 个人层 = path.join(根, "个人层");
  const 回收站根 = path.join(根, "data", "回收站");
  const 台账路径 = path.join(根, "共享", "台账", "清理.jsonl");
  const 库路径们 = 读库路径们(配置, 根);
  const du超时毫秒 = (() => {
    const 数 = Number(配置?.du超时毫秒);
    return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 15000;
  })();

  async function 拿能力(名) {
    if (typeof 取能力 !== "function") return null;
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  function 造编号() {
    const 用过 = new Set(
      读台账(台账路径)
        .map((条) => 条.编号)
        .filter((项) => typeof 项 === "string" && 项.trim()),
    );
    for (let 次 = 0; 次 < 1000; 次++) {
      const 编号 = `清-${时间戳()}-${补零(Math.floor(Math.random() * 10000), 4)}`;
      if (!用过.has(编号)) return 编号;
    }
    throw new Error("造不出不重复的清理编号");
  }

  /** 检查这条路径能不能删；能删就返回 null，不能删就抛错说明理由。 */
  function 查拒绝(绝对) {
    const 真目标 = 尽量真实(绝对);
    const 真根 = 尽量真实(根);

    if (真目标 === path.parse(真目标).root) {
      throw new Error(`不能删磁盘根：${绝对}`);
    }
    if (真目标 === 真根 || 真根.startsWith(真目标 + path.sep)) {
      throw new Error(`不能删项目根或它的上级：${绝对}`);
    }

    for (const 基 of [个人层, ...库路径们]) {
      if (在下列(绝对, 基)) {
        if (基 === 个人层) throw new Error(`个人层不在清理范围，拒删：${绝对}`);
        throw new Error(`原来的 Obsidian 库不在清理范围，拒删：${绝对}`);
      }
      const 真基 = 尽量真实(基);
      if (真基.startsWith(真目标 + path.sep)) {
        throw new Error(`这个文件夹里有不能清理的地方（${基}），拒删：${绝对}`);
      }
    }

    if (在下列(绝对, 回收站根)) {
      throw new Error(`回收站自己不能删：${绝对}`);
    }
  }

  async function 删(参数 = {}) {
    const 输入 = 参数 && typeof 参数 === "object" ? 参数 : {};
    const 原路径 = typeof 输入.路径 === "string" ? 输入.路径.trim() : "";
    if (!原路径) throw new Error("回收站.删 要写「路径」");

    const 绝对 = 解析路径(根, 原路径);
    if (!绝对) throw new Error("回收站.删 的「路径」是空的");

    let 状态;
    try {
      状态 = fs.lstatSync(绝对);
    } catch {
      throw new Error(`要删的东西不存在：${绝对}`);
    }

    查拒绝(绝对);

    const 为什么 =
      typeof 输入.为什么 === "string" && 输入.为什么.trim()
        ? 输入.为什么.trim()
        : "（没写为什么）";
    const 谁要删的 =
      规整名字(输入.谁要删的) || 取调用者名字(输入.调用者) || "未知";
    const 多大KB = 算大小KB(绝对, du超时毫秒);
    const 编号 = 造编号();

    let 现在在哪 = null;
    let 方式 = null;

    // 默认走系统废纸篓；测试或拿不到系统废纸篓时，挪进 data/回收站/。
    if (配置?.回收站 !== "项目内") {
      const 结果 = 系统废纸篓(绝对, 状态);
      if (结果?.成功) {
        现在在哪 = "系统废纸篓";
        方式 = "系统废纸篓";
      }
    }

    if (!现在在哪) {
      const 兜底根 = path.join(回收站根, 时间戳());
      const 目标 = 找不重名(path.join(兜底根, 兜底相对位置(根, 绝对)));
      挪过去(绝对, 目标);
      现在在哪 = 目标;
      方式 = "项目内兜底";
    }

    const 行 = {
      编号,
      时间: new Date().toISOString(),
      什么: path.basename(绝对) || 绝对,
      原位置: 绝对,
      现在在哪,
      多大KB,
      为什么,
      谁要删的,
      方式,
    };
    追台账(台账路径, 行);

    return {
      删了: true,
      编号,
      现在在哪,
      多大KB,
      方式,
    };
  }

  async function 找回(参数 = {}) {
    const 输入 = 参数 && typeof 参数 === "object" ? 参数 : {};
    const 编号 = typeof 输入.编号 === "string" ? 输入.编号.trim() : "";
    const 原位置输入 =
      typeof 输入.原位置 === "string" ? 输入.原位置.trim() : "";

    if (!编号 && !原位置输入) {
      throw new Error("回收站.找回 要写「编号」或「原位置」");
    }

    const 行们 = 读台账(台账路径);
    let 行 = null;

    if (编号) {
      行 = [...行们].reverse().find((条) => 条.编号 === 编号) ?? null;
    } else {
      const 绝对 = 解析路径(根, 原位置输入);
      if (!绝对) throw new Error("回收站.找回 的「原位置」是空的");
      行 = [...行们].reverse().find((条) => 条.原位置 === 绝对) ?? null;
    }

    if (!行) {
      throw new Error(
        编号
          ? `清理台账里找不到编号：${编号}`
          : `清理台账里找不到这个原位置：${原位置输入}`,
      );
    }

    if (行.方式 !== "项目内兜底") {
      return {
        找回了: false,
        编号: 行.编号,
        原因: "这条在系统废纸篓里，程序没法自动放回，请到废纸篓里拖回来",
      };
    }

    const 现在 = 行.现在在哪;
    if (typeof 现在 !== "string" || !在下列(现在, 回收站根)) {
      throw new Error(`这条记的回收站位置不对，不能自动找回：${现在}`);
    }
    if (!fs.existsSync(现在)) {
      throw new Error(`回收站里找不到它了：${现在}`);
    }

    const 原 = 行.原位置;
    if (fs.existsSync(原)) {
      return {
        找回了: false,
        编号: 行.编号,
        原因: `原位置已经有东西，不覆盖：${原}`,
      };
    }

    挪过去(现在, 原);
    return {
      找回了: true,
      编号: 行.编号,
      从: 现在,
      到: 原,
    };
  }

  return {
    删,
    找回,
    台账路径,
    回收站根,
    库路径们,
  };
}
