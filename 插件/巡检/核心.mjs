// 巡检的核心：看磁盘、最大的文件夹、可再生的垃圾；结果写共享层，垃圾直接删进回收站。
// 认机器：记下这是哪台机器；换了机器就把旧机器的知识搬进归档，再重新巡检。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const 库名 = "个人笔记";
const 库配置键 = 库名 + "库";

const 可再生目录名 = new Set([
  "node_modules",
  ".cache",
  "dist",
  "build",
  "__pycache__",
  ".pytest_cache",
]);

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

function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
  } catch {
    return null;
  }
}

function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return null;
  }
}

function 写文本安全(路径, 文本) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  const 临时 = `${路径}.临时-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(临时, 文本, "utf8");
    fs.renameSync(临时, 路径);
  } catch (错误) {
    try {
      fs.rmSync(临时, { force: true });
    } catch {
      // 临时文件删不掉不影响报原来的错。
    }
    throw 错误;
  }
}

function 写json(路径, 东西) {
  写文本安全(路径, `${JSON.stringify(东西, null, 2)}\n`);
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

function 解析路径(根, 文本) {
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

function 同路径(甲, 乙) {
  return path.resolve(甲) === path.resolve(乙);
}

/** 配置里的库路径，可能是字符串数组；按项目根和 ~ 解析。 */
function 读库路径们(配置, 根) {
  const 库 = 配置 && typeof 配置 === "object" ? 配置[库配置键] : null;
  const 路径们 = 库 && typeof 库 === "object" && Array.isArray(库.路径) ? 库.路径 : [];
  return 路径们
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 解析路径(根, 项.trim()))
    .filter(Boolean);
}

/** 从 Markdown 里取一节的内容（不含节标题），到同级或更高级标题为止。 */
function 找节范围(行们, 关键字们) {
  let 开始 = -1;
  let 级别 = 0;
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+(.*?)\s*$/.exec(行们[序]);
    if (!匹配) continue;
    if (关键字们.some((词) => 匹配[2].includes(词))) {
      开始 = 序;
      级别 = 匹配[1].length;
      break;
    }
  }
  if (开始 < 0) return null;

  let 结尾 = 行们.length;
  for (let 序 = 开始 + 1; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+/.exec(行们[序]);
    if (匹配 && 匹配[1].length <= 级别) {
      结尾 = 序;
      break;
    }
  }
  return { 开始, 结尾 };
}

export function 取节(文本, 关键字们) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 关键字们);
  if (!范围) return "";
  return 行们.slice(范围.开始 + 1, 范围.结尾).join("\n").trim();
}

function 替换节(原文, 关键字们, 新内容, 默认标题 = 关键字们[0]) {
  const 文本 = typeof 原文 === "string" && 原文 ? 原文 : "";
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 关键字们);
  if (!范围) {
    const 尾巴 = 文本.endsWith("\n") ? "" : "\n";
    return `${文本}${尾巴}\n## ${默认标题}\n\n${String(新内容).trim()}\n`;
  }
  const 前 = 行们.slice(0, 范围.开始 + 1);
  const 后 = 行们.slice(范围.结尾);
  return [...前, "", String(新内容).trim(), "", ...后].join("\n");
}

function 板顶加一行(文件, 行, { 默认文本 = "" } = {}) {
  let 文本 = 默认文本;
  try {
    文本 = fs.readFileSync(文件, "utf8");
  } catch {
    // 板还没建，用默认文本。
  }
  const 行们 = 文本.split(/\r?\n/);
  const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
  if (标题位置 < 0) {
    行们.unshift(行);
  } else {
    let 插入 = 标题位置 + 1;
    while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
    行们.splice(插入, 0, 行);
  }
  写文本安全(文件, 行们.join("\n"));
}

/** 把 KB 说成人能看懂的大小。 */
export function 格式大小KB(数) {
  const KB = Number(数);
  if (!Number.isFinite(KB) || KB <= 0) return "0 KB";
  if (KB >= 1024 * 1024) return `${(KB / 1024 / 1024).toFixed(1)} GB`;
  if (KB >= 1024) return `${(KB / 1024).toFixed(1)} MB`;
  return `${Math.round(KB)} KB`;
}

function 安全名字(名字) {
  const 干净 = String(名字 ?? "")
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return 干净.slice(0, 60) || "旧机器";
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
  throw new Error(`归档里同名文件太多，放不下：${目标}`);
}

function 算大小KB(路径, 超时毫秒) {
  try {
    const 状态 = fs.lstatSync(路径);
    if (状态.isFile() || 状态.isSymbolicLink()) {
      return Math.max(0, Math.ceil(状态.size / 1024));
    }
  } catch {
    return 0;
  }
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

/**
 * 机器健康：磁盘 SMART、内存压力、热压力、崩溃痕迹。
 * 全是 macOS 自带命令，零安装，每条几毫秒。非 macOS 就整体跳过。
 * 2026-11-19 加：体检以前只看应用层，硬盘开始坏、内存吃紧都看不出来。
 */
function 取机器健康(超时毫秒 = 5000) {
  if (process.platform !== "darwin") return null;
  const 跑 = (命令, 参数) => {
    try {
      return String(
        execFileSync(命令, 参数, {
          encoding: "utf8",
          timeout: 超时毫秒,
          stdio: ["ignore", "pipe", "ignore"],
        }),
      ).trim();
    } catch {
      return null;
    }
  };
  const 健康 = { 检查时间: new Date().toISOString() };

  // ① 磁盘 SMART：Verified 才算好
  const 盘信息 = 跑("diskutil", ["info", "disk0"]);
  const 盘匹配 = 盘信息 ? /SMART Status:\s*(.+)/.exec(盘信息) : null;
  健康.磁盘SMART = 盘匹配 ? 盘匹配[1].trim() : null;

  // ② 内存：系统级空闲百分比 + swap 用量
  const 内存 = 跑("memory_pressure", []);
  const 内存匹配 = 内存 ? /System-wide memory free percentage:\s*(\d+)%/.exec(内存) : null;
  健康.内存空闲百分比 = 内存匹配 ? Number(内存匹配[1]) : null;
  const swap = 跑("sysctl", ["-n", "vm.swapusage"]);
  const swap匹配 = swap ? /used = ([\d.]+)M/.exec(swap) : null;
  健康.swap已用MB = swap匹配 ? Number(swap匹配[1]) : null;

  // ③ 热压力：有 warning 才记，没有就是 null（正常）
  const 热 = 跑("pmset", ["-g", "therm"]);
  const 热警告 = 热 ? /(CPU_Speed_Limit|thermal warning level[^\n]*)/i.exec(热) : null;
  const 有警告 = 热 ? !/No thermal warning level has been recorded/i.test(热) : false;
  健康.热警告 = 有警告 ? (热警告 ? 热警告[1].slice(0, 80) : "有记录，未细看") : null;

  // ④ 崩溃痕迹：panic 文件个数
  try {
    const 崩溃目录 = "/Library/Logs/DiagnosticReports";
    健康.panic文件数 = fs
      .readdirSync(崩溃目录)
      .filter((名) => 名.endsWith(".panic")).length;
  } catch {
    健康.panic文件数 = null;
  }
  return 健康;
}

function 取磁盘(根, 超时毫秒) {
  try {
    const 输出 = execFileSync("df", ["-kP", 根], {
      encoding: "utf8",
      timeout: 超时毫秒,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const 行们 = String(输出).trim().split(/\r?\n/).filter((行) => 行.trim());
    const 部分 = 行们.at(-1).trim().split(/\s+/);
    const 总量KB = Number(部分[1]);
    const 已用KB = Number(部分[2]);
    const 剩余KB = Number(部分[3]);
    if (![总量KB, 已用KB, 剩余KB].every((数) => Number.isFinite(数))) {
      throw new Error("df 的输出看不懂");
    }
    return {
      文件系统: 部分[0] ?? "",
      总量KB,
      已用KB,
      剩余KB,
      已用百分比: 部分[4] ?? "",
      挂载点: 部分.slice(5).join(" ") || 根,
    };
  } catch (错误) {
    return {
      错误: `磁盘信息没读出来：${错误?.message ?? 错误}`,
      总量KB: 0,
      已用KB: 0,
      剩余KB: 0,
      已用百分比: "",
    };
  }
}

function 造排除项(根, 配置) {
  return {
    根,
    个人层: path.join(根, "个人层"),
    回收站: path.join(根, "data", "回收站"),
    归档: path.join(根, "data", "归档"),
    库路径们: 读库路径们(配置, 根),
  };
}

function 是排除(位置, 排除项, 范围根) {
  if (!同路径(位置, 范围根) && 同路径(位置, 排除项.根)) return true;
  for (const 基 of [排除项.个人层, 排除项.回收站, 排除项.归档, ...排除项.库路径们]) {
    if (在下列(位置, 基)) return true;
  }
  const 名 = path.basename(位置);
  return 名 === ".git" || 名 === ".Trash" || 名 === ".Trashes";
}

function 是再生(项) {
  const 名 = 项.name;
  if (项.isDirectory() && 可再生目录名.has(名)) return true;
  if (项.isFile() && (名 === ".DS_Store" || /\.log$/i.test(名) || /\.tmp$/i.test(名))) {
    return true;
  }
  return false;
}

function 取大户(范围们, 排除项, 设置) {
  const 结果 = [];
  const 见过 = new Set();
  for (const 范围 of 范围们) {
    let 项们;
    try {
      项们 = fs.readdirSync(范围, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const 项 of 项们) {
      if (!项.isDirectory() || 项.isSymbolicLink()) continue;
      const 位置 = path.join(范围, 项.name);
      if (是排除(位置, 排除项, 范围) || 见过.has(位置)) continue;
      见过.add(位置);
      结果.push({ 路径: 位置, 大小KB: 算大小KB(位置, 设置.du超时毫秒) });
    }
  }
  return 结果
    .sort((甲, 乙) => 乙.大小KB - 甲.大小KB)
    .slice(0, 设置.大户取前几);
}

function 找可再生(范围们, 排除项, 设置) {
  const 结果 = [];
  const 见过 = new Set();
  const 开始 = Date.now();
  let 截断 = false;

  for (const 范围 of 范围们) {
    if (是排除(范围, 排除项, 范围)) continue;
    const 队 = [{ 路径: 范围, 深度: 0 }];
    for (let 头 = 0; 头 < 队.length; 头++) {
      if (Date.now() - 开始 > 设置.扫描时间上限毫秒) {
        截断 = true;
        break;
      }
      const { 路径: 当前, 深度 } = 队[头];
      let 项们;
      try {
        项们 = fs.readdirSync(当前, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const 项 of 项们) {
        if (项.isSymbolicLink()) continue;
        const 位置 = path.join(当前, 项.name);
        if (是排除(位置, 排除项, 范围) || 见过.has(位置)) continue;

        if (是再生(项)) {
          见过.add(位置);
          结果.push({
            路径: 位置,
            名称: 项.name,
            类型: 项.isDirectory() ? "目录" : "文件",
            大小KB: 算大小KB(位置, 设置.du超时毫秒),
            已清: false,
          });
          if (结果.length >= 设置.可再生产出上限) {
            截断 = true;
            break;
          }
          continue;
        }

        if (项.isDirectory() && 深度 < 设置.巡检深度) {
          队.push({ 路径: 位置, 深度: 深度 + 1 });
        }
      }

      if (截断) break;
    }
    if (截断) break;
  }

  return {
    列表: 结果.sort((甲, 乙) => 乙.大小KB - 甲.大小KB),
    截断,
  };
}

function 造现状文本(结果) {
  const 行们 = [`- 巡检时间：${结果.时间}`];
  const 磁盘 = 结果.磁盘;

  if (磁盘?.错误) {
    行们.push(`- 磁盘：${磁盘.错误}`);
  } else {
    行们.push(
      `- 磁盘：共 ${格式大小KB(磁盘.总量KB)}，已用 ${格式大小KB(磁盘.已用KB)}（${磁盘.已用百分比 || "占比没取到"}），剩余 ${格式大小KB(磁盘.剩余KB)}`,
    );
  }

  const 健康 = 结果.机器健康;
  if (健康) {
    const 健康行 = [];
    if (健康.磁盘SMART) 健康行.push(`SMART ${健康.磁盘SMART}`);
    if (健康.内存空闲百分比 !== null && 健康.内存空闲百分比 !== undefined)
      健康行.push(`内存空闲 ${健康.内存空闲百分比}%`);
    if (健康.swap已用MB !== null && 健康.swap已用MB !== undefined)
      健康行.push(`swap ${健康.swap已用MB} MB`);
    if (健康.热警告) 健康行.push(`热警告：${健康.热警告}`);
    if (健康.panic文件数 !== null && 健康.panic文件数 !== undefined)
      健康行.push(`panic 文件 ${健康.panic文件数} 个`);
    if (健康行.length > 0) 行们.push(`- 机器健康：${健康行.join("；")}`);
  }

  if (结果.大户.length === 0) {
    行们.push("- 大户：没找到");
  } else {
    行们.push(`- 大户（前 ${结果.大户.length}）：`);
    for (const 项 of 结果.大户) {
      行们.push(`  - ${项.路径}：${格式大小KB(项.大小KB)}`);
    }
  }

  if (结果.可再生.length === 0) {
    行们.push("- 可再生的垃圾：没有");
  } else {
    const 总共 = 结果.可再生.reduce((和, 项) => 和 + 项.大小KB, 0);
    行们.push(`- 可再生的垃圾：${结果.可再生.length} 样，共 ${格式大小KB(总共)}`);
    for (const 项 of 结果.可再生) {
      行们.push(`  - ${项.路径}：${格式大小KB(项.大小KB)}${项.已清 ? "（已清）" : ""}`);
    }
    if (结果.可再生截断) 行们.push("  - 太多了，这次只列了一部分");
  }

  if (结果.清理.清了几样 > 0) {
    行们.push(`- 这次清了：${结果.清理.清了几样} 样，共 ${格式大小KB(结果.清理.共多大KB)}`);
  }

  return 行们.join("\n");
}

function 写区域(根, 结果) {
  const 文件 = path.join(根, "共享", "区域", "版本之子.md");
  let 原文 = 读文本(文件);
  if (原文 === null) {
    原文 =
      "这份文件回答：版本之子对外公开的现状和跨板块结论。\n\n# 版本之子的区域\n\n> 只有版本之子能写，别的板块只能读。\n";
  }
  写文本安全(文件, 替换节(原文, ["现状"], 造现状文本(结果), "现状"));
}

function 写快照(根, 结果) {
  const 文件 = path.join(根, "共享", "体检快照.json");
  写json(文件, {
    时间: 结果.时间,
    磁盘: 结果.磁盘,
    大户: 结果.大户,
    可再生: 结果.可再生,
  });
}

function 写通知(根, 正文) {
  const 文件 = path.join(根, "共享", "通知板.md");
  板顶加一行(
    文件,
    `${new Date().toISOString()} · 版本之子 · ${String(正文 ?? "").replace(/\r?\n/g, " ").trim()}`,
    {
      默认文本: "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
    },
  );
}

/** 这台机器是谁：机器名优先用环境变量覆盖（测试用），磁盘标识只在 macOS 上取。 */
export function 取机器信息() {
  const 覆盖 = String(process.env["叹生_机器名"] ?? "").trim();
  const 机器名 = 覆盖 || os.hostname();
  let 磁盘标识 = "";

  if (process.platform === "darwin") {
    try {
      const 输出 = execFileSync("diskutil", ["info", "/"], {
        encoding: "utf8",
        timeout: 10000,
        stdio: ["ignore", "pipe", "ignore"],
      });
      const 匹配 = /Volume UUID:\s*(.+)/i.exec(输出);
      if (匹配) 磁盘标识 = 匹配[1].trim();
    } catch {
      // 拿不到就空着，不影响认机器。
    }
  }

  return { 机器名, 磁盘标识 };
}

/**
 * 建一个巡检器。
 * 配置里的「巡检范围」「巡检深度」等都可以在 config/本机.json 覆盖。
 */
export function 建巡检({ 根, 配置 = {}, 取能力, 日志 } = {}) {
  if (!根) throw new Error("巡检需要项目根");

  const 机器路径 = path.join(根, "data", "插件", "巡检", "机器.json");
  const 记忆路径 = path.join(根, "板块", "版本之子", "记忆", "私有记忆.md");
  const 设置 = {
    // 没写就用 ["~"]；写坏了原样留着，跑的时候报错，不能悄悄扫整个家目录。
    巡检范围: 配置?.巡检范围 === undefined ? ["~"] : 配置.巡检范围,
    巡检深度: Number.isInteger(配置?.巡检深度) && 配置.巡检深度 >= 0 ? 配置.巡检深度 : 4,
    扫描时间上限毫秒:
      Number.isFinite(Number(配置?.扫描时间上限毫秒)) && Number(配置.扫描时间上限毫秒) > 0
        ? Math.floor(Number(配置.扫描时间上限毫秒))
        : 20000,
    大户取前几:
      Number.isFinite(Number(配置?.大户取前几)) && Number(配置.大户取前几) > 0
        ? Math.floor(Number(配置.大户取前几))
        : 10,
    可再生产出上限:
      Number.isFinite(Number(配置?.可再生产出上限)) && Number(配置.可再生产出上限) > 0
        ? Math.floor(Number(配置.可再生产出上限))
        : 200,
    主动删: 配置?.主动删 === true,
    du超时毫秒:
      Number.isFinite(Number(配置?.du超时毫秒)) && Number(配置.du超时毫秒) > 0
        ? Math.floor(Number(配置.du超时毫秒))
        : 15000,
  };

  async function 拿能力(名) {
    if (typeof 取能力 !== "function") return null;
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  function 记日志(级别, 消息, 数据) {
    try {
      const 行 = { 时间: new Date().toISOString(), 级别, 消息: String(消息) };
      if (数据 !== undefined) 行.数据 = 数据;
      const 文件 = path.join(根, "data", "插件", "巡检", "运行.jsonl");
      fs.mkdirSync(path.dirname(文件), { recursive: true });
      fs.appendFileSync(文件, `${JSON.stringify(行)}\n`, "utf8");
    } catch {
      // 记日志失败不影响巡检。
    }
    日志?.写?.(级别, 消息, 数据);
  }

  function 读机器() {
    const 内容 = 读json(机器路径);
    return 内容 && typeof 内容 === "object" && !Array.isArray(内容) ? 内容 : null;
  }

  function 写机器(机器) {
    写json(机器路径, 机器);
  }

  async function 尽量存快照(路径) {
    const 存 = await 拿能力("快照.存");
    if (!存) return null;
    try {
      return await 存({ 名字: "版本之子", 路径 });
    } catch {
      return null;
    }
  }

  function 机器行(机器) {
    const 磁盘 = 机器.磁盘标识 ? `（磁盘标识：${机器.磁盘标识}）` : "";
    return `- 这是哪台机器：${机器.机器名}${磁盘}`;
  }

  /** 把「这是哪台机器」写进版本之子私有记忆 §二；别的行保留。 */
  async function 写机器记忆(机器) {
    const 原文 = 读文本(记忆路径);
    if (原文 === null) return false;

    const 旧内容 = 取节(原文, ["§二 现状与接口", "§二"]);
    const 行们 = 旧内容
      .split(/\r?\n/)
      .map((行) => 行.trim())
      .filter(Boolean);
    const 其他 = 行们.filter((行) => !行.includes("这是哪台机器"));
    const 指针 = 其他.filter((行) => 行.startsWith(">"));
    const 其余 = 其他.filter((行) => !行.startsWith(">"));
    const 新内容 = [机器行(机器), ...其余, ...指针].filter(Boolean).join("\n");
    const 新文本 = 替换节(原文, ["§二 现状与接口", "§二"], 新内容, "§二 现状与接口");
    if (新文本 === 原文) return false;

    await 尽量存快照(记忆路径);
    写文本安全(记忆路径, 新文本);
    return true;
  }

  /** 记忆插件不在时，直接按同样格式把 §二 搬进归档，留一行指针。 */
  async function 直接搬旧知识(旧机器名) {
    const 原文 = 读文本(记忆路径);
    if (原文 === null) return { 搬了: false, 方式: "直接搬", 原因: "没有私有记忆" };
    const 内容 = 取节(原文, ["§二 现状与接口", "§二"]);
    if (!内容.trim()) return { 搬了: false, 方式: "直接搬", 原因: "§二 没有内容" };

    const 归档目录 = path.join(path.dirname(记忆路径), "归档");
    const 归档路径 = 找不重名(
      path.join(归档目录, `机器-${安全名字(旧机器名)}-${时间戳()}.md`),
    );
    const 归档名 = path.basename(归档路径);
    fs.mkdirSync(归档目录, { recursive: true });
    fs.writeFileSync(归档路径, `${内容.trim()}\n`, "utf8");

    const 指针 = `> 要查「§二 现状与接口」时，读 归档/${归档名}`;
    const 新文本 = 替换节(原文, ["§二 现状与接口", "§二"], 指针, "§二 现状与接口");
    await 尽量存快照(记忆路径);
    写文本安全(记忆路径, 新文本);
    return { 搬了: true, 方式: "直接搬", 到: 归档路径 };
  }

  /** 换机器时先把旧 §二 搬进归档，优先用记忆插件的搬归档能力。 */
  async function 搬旧机器知识(旧机器名) {
    const 搬 = await 拿能力("记忆.搬归档");
    if (搬) {
      try {
        const 结果 = await 搬({
          板块: "版本之子",
          调用者: "版本之子",
          文件: "私有记忆.md",
          段: "§二",
          归档名: `机器-${安全名字(旧机器名)}-${时间戳()}.md`,
        });
        return { 搬了: true, 方式: "记忆.搬归档", 到: 结果?.到 ?? null };
      } catch (错误) {
        记日志("警告", `用记忆插件搬旧机器知识失败，改用直接搬：${错误?.message ?? 错误}`);
      }
    }
    return 直接搬旧知识(旧机器名);
  }

  async function 认机器() {
    const 新 = 取机器信息();
    const 旧 = 读机器();
    const 现在 = new Date().toISOString();

    if (!旧 || typeof 旧.机器名 !== "string" || !旧.机器名.trim()) {
      await 写机器记忆(新);
      写机器({ ...新, 第一次见: 现在, 最近见: 现在 });
      return { 变了: false, 第一次: true, 机器: 新 };
    }

    if (旧.机器名 === 新.机器名) {
      await 写机器记忆(新);
      写机器({ ...旧, ...新, 第一次见: 旧.第一次见 ?? 现在, 最近见: 现在 });
      return { 变了: false, 机器: 新 };
    }

    const 搬 = await 搬旧机器知识(旧.机器名);
    await 写机器记忆(新);
    写机器({ ...新, 第一次见: 现在, 最近见: 现在 });
    写通知(根, `发现换了机器：${旧.机器名} → ${新.机器名}`);

    const 扫描 = 跑({ 主动删: false }).catch((错误) => {
      记日志("错误", `换机器后重新巡检失败：${错误?.message ?? 错误}`);
      return null;
    });

    return { 变了: true, 旧: 旧.机器名, 新: 新.机器名, 搬, 扫描 };
  }

  async function 跑(参数 = {}) {
    const 输入 = 参数 && typeof 参数 === "object" ? 参数 : {};
    if (!Array.isArray(设置.巡检范围) || 设置.巡检范围.length === 0) {
      throw new Error("巡检范围得是一个非空目录列表");
    }
    const 范围们 = 设置.巡检范围
      .filter((项) => typeof 项 === "string" && 项.trim())
      .map((项) => 解析路径(根, 项))
      .filter((项) => {
        if (!项) return false;
        try {
          return fs.statSync(项).isDirectory();
        } catch {
          return false;
        }
      });

    const 排除项 = 造排除项(根, 配置);
    const 磁盘 = 取磁盘(根, 设置.du超时毫秒);
    const 机器健康 = 取机器健康();
    const 大户 = 取大户(范围们, 排除项, 设置);
    const { 列表: 可再生, 截断 } = 找可再生(范围们, 排除项, 设置);

    const 主动删 =
      输入.主动删 === undefined ? 设置.主动删 === true : 输入.主动删 === true;
    const 清理 = { 清了几样: 0, 共多大KB: 0, 失败: [] };

    if (主动删 && 可再生.length > 0) {
      const 删 = await 拿能力("回收站.删");
      if (!删) {
        清理.失败.push({ 路径: "（全部）", 原因: "回收站插件没装" });
      } else {
        for (const 项 of 可再生) {
          try {
            await 删({
              路径: 项.路径,
              为什么: "巡检：可再生的垃圾",
              谁要删的: "版本之子",
            });
            项.已清 = true;
            清理.清了几样 += 1;
            清理.共多大KB += 项.大小KB;
          } catch (错误) {
            清理.失败.push({
              路径: 项.路径,
              原因: 错误?.message ?? String(错误),
            });
          }
        }
      }
    }

    const 时间 = new Date().toISOString();
    const 结果 = {
      时间,
      磁盘,
      机器健康,
      大户,
      可再生,
      可再生截断: 截断,
      清理,
    };

    写区域(根, 结果);
    写快照(根, 结果);
    if (清理.清了几样 > 0) {
      写通知(根, `清了 ${清理.清了几样} 样，共 ${格式大小KB(清理.共多大KB)}`);
    }

    return 结果;
  }

  return {
    跑,
    认机器,
    取机器信息,
    写机器记忆,
    搬旧机器知识,
    设置,
    机器路径,
    记忆路径,
  };
}
