// 派活插件：在一个 git 仓库的副本里起一个干活工具，派完马上返回。
// 子进程干完后发「派活.干完」，验收插件订阅它。
// 这里不 import 任何别的插件的代码；跟 pi 无关。
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

/**
 * 同时最多开几件活：.副本/ 下已经有这么多目录时，再派就拒开，先等一个干完。
 * 默认 3，可以按设置「同时最多开」改；不是硬上限。
 */
export const 默认同时最多开 = 3;

/**
 * 同一个名字连续失败几次就挂起：到了这个数，再派同样的名字一律拒开。
 * 成功一次就清零；挂起后要人工处理，删掉 data/插件/派活/失败.json 里那一条再派。
 */
export const 连续失败挂起 = 2;

/** 任务单必须分开写的三样。 */
const 任务三样 = ["现象", "照哪做", "怎么验"];

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「派活」字段可以覆盖。 */
export const 默认设置 = {
  工具: {
    opencode: ["opencode", "run", "--standalone", "--auto", "-m", "{模型}", "{提示}"],
    假: ["node", "{插件目录}/假派活.mjs", "{提示}"],
  },
  默认工具: "opencode",
  默认模型: "opencode-go/deepseek-v4.1-flash",
  同时最多开: 3,
  总时长上限分钟: 90,
  停止等待秒: 10,
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

/**
 * 只认非负整数：0 有特别意思（不限），负数、小数、字符串、布尔都算坏值，
 * 坏值换回兜底，免得一句写错的设置把派活弄停。
 */
function 取非负整数(值, 兜底) {
  return typeof 值 === "number" && Number.isInteger(值) && 值 >= 0 ? 值 : 兜底;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录 = 本插件目录) {
  const 文件 = path.join(插件目录, "默认设置.json");
  if (!fs.existsSync(文件)) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch (错误) {
    throw new Error(`派活的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("派活的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「派活」字段覆盖；坏的工具模板丢掉，全丢了就用默认。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 结果 = structuredClone(默认);
  const 顶 = 是对象(覆盖) ? 覆盖 : {};

  const 工具输入 = 是对象(顶.工具) ? { ...(是对象(结果.工具) ? 结果.工具 : {}), ...顶.工具 } : 结果.工具;
  const 工具 = {};
  for (const [名字, 模板] of Object.entries(是对象(工具输入) ? 工具输入 : {})) {
    if (!Array.isArray(模板) || 模板.length === 0) continue;
    if (模板.some((项) => typeof 项 !== "string" || !项.trim())) continue;
    工具[名字] = 模板.map((项) => 项.trim());
  }

  const 默认工具 =
    typeof 顶.默认工具 === "string" && 顶.默认工具.trim()
      ? 顶.默认工具.trim()
      : typeof 结果.默认工具 === "string" && 结果.默认工具.trim()
        ? 结果.默认工具.trim()
        : "opencode";
  const 默认模型 =
    typeof 顶.默认模型 === "string" && 顶.默认模型.trim()
      ? 顶.默认模型.trim()
      : typeof 结果.默认模型 === "string" && 结果.默认模型.trim()
        ? 结果.默认模型.trim()
        : 默认设置.默认模型;

  const 同时最多开 =
    顶.同时最多开 !== undefined ? 顶.同时最多开 : 结果.同时最多开;

  // 坏值一律换回代码里的默认：负数、小数、字符串都不认。
  const 总时长上限分钟 = 取非负整数(
    顶.总时长上限分钟 !== undefined ? 顶.总时长上限分钟 : 结果.总时长上限分钟,
    默认设置.总时长上限分钟,
  );
  const 停止等待秒 = 取非负整数(
    顶.停止等待秒 !== undefined ? 顶.停止等待秒 : 结果.停止等待秒,
    默认设置.停止等待秒,
  );

  return {
    工具: Object.keys(工具).length > 0 ? 工具 : structuredClone(默认设置.工具),
    默认工具,
    默认模型,
    同时最多开:
      Number.isFinite(Number(同时最多开)) && Number(同时最多开) > 0
        ? Math.floor(Number(同时最多开))
        : 默认设置.同时最多开,
    总时长上限分钟,
    停止等待秒,
  };
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/派活 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(本插件目录, "..", "..");
}

/** 对话名、板块名变成板块自己的名字：板块-锤子 → 锤子；锤子-帮手-1 → 锤子。 */
export function 规整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

/** 名字要当分支名和文件夹名用，只许中文、字母、数字、点、下划线、横线。 */
export function 验证名字(名字) {
  const 结果 = String(名字 ?? "").trim();
  if (!结果) throw new Error("派活要写明「名字」");
  if (结果.length > 80) throw new Error("派活的名字太长（最多 80 个字）");
  if (结果 === "." || 结果 === "..") throw new Error(`派活的名字不能用「${结果}」`);
  if (!/^[\p{L}\p{N}._-]+$/u.test(结果)) {
    throw new Error("派活的名字只能用中文、字母、数字、点、下划线、横线，不能带斜杠或空格");
  }
  return 结果;
}

/**
 * 从提示里认「现象 / 照哪做 / 怎么验」三样。
 * 标签要单独出现（行首、换行后或分号后），支持 - 列表和 **加粗**；
 * 一个标签下面可以写多行，写到下一个标签为止。
 */
export function 解析任务三样(提示) {
  const 文本 = String(提示 ?? "");
  const 位置们 = [];
  const 正则 = /(^|[\n；;])\s*(?:[-*]\s*)?(?:\*\*)?(现象|照哪做|怎么验)(?:\*\*)?\s*[：:]/gu;
  let 匹配;
  while ((匹配 = 正则.exec(文本)) !== null) {
    位置们.push({
      键: 匹配[2],
      标签开始: 匹配.index,
      值开始: 匹配.index + 匹配[0].length,
    });
    正则.lastIndex = 匹配.index + 匹配[0].length;
  }

  const 字段 = {};
  for (let 序 = 0; 序 < 位置们.length; 序++) {
    const 当前 = 位置们[序];
    const 下个 = 位置们[序 + 1];
    const 值 = 文本
      .slice(当前.值开始, 下个 ? 下个.标签开始 : 文本.length)
      .replace(/[；;]\s*$/, "")
      .trim();
    if (值) 字段[当前.键] = 值;
  }
  return { 有标签: 位置们.length > 0, 字段 };
}

/**
 * 老式一行活：提示就是「改哪个文件」或「造哪个插件」，没有分开写三样。
 * 这种写法在旧任务和测试里还在用，目标明确，照旧收；新任务单请写三样。
 */
function 是老式一行活(提示) {
  const 去空 = String(提示 ?? "").trim();
  if (!去空) return false;
  return /^改\s+\S[\s\S]*?[：:]/.test(去空) || /^造插件\s+\S+\s*[：:]/.test(去空);
}

/**
 * 从任务单里找「只改 / 只动 / 改动范围」那一行，取出写了哪些文件。
 * 用途：验收时比对副本真改了哪些文件，超了就不合（会-1793723648891-01-8802 第四条）。
 * 没写这一行就返回空数组，意思是这一条不检查。
 */
export function 猜范围(提示) {
  const 文本 = typeof 提示 === "string" ? 提示 : "";
  const 结果 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!/只改|只动|改动范围|范围[:：]/.test(行)) continue;
    for (const 词 of 行.matchAll(/[A-Za-z0-9_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5/.-]*\.(?:mjs|js|json|md|txt|css|html)/g)) {
      结果.push(词[0].replace(/^[.、，,\s]+/, ""));
    }
  }
  return [...new Set(结果)];
}

/** 查任务单缺哪几样；不缺返回空数组。 */
export function 查任务缺项(提示) {
  const { 有标签, 字段 } = 解析任务三样(提示);
  if (!有标签) return 是老式一行活(提示) ? [] : [...任务三样];
  return 任务三样.filter((键) => !String(字段[键] ?? "").trim());
}

/**
 * 面板顶上要的那句人话：「现象：」后面那句（到第一个句号/叹号/问号/分号）；
 * 提示里没有「现象：」就用提示首行。存下来给界面接口用，这里只管存，不截字。
 */
export function 取这一件要做到什么(提示) {
  const { 字段 } = 解析任务三样(提示);
  const 源 = String(字段.现象 ?? "").trim() || String(提示 ?? "");
  const 首行 = 源.replace(/\r\n/g, "\n").split("\n").map((行) => 行.trim()).find(Boolean) ?? "";
  const 位置 = 首行.search(/[。！？；]/);
  const 句 = (位置 < 0 ? 首行 : 首行.slice(0, 位置 + 1)).trim();
  return 句.slice(0, 300);
}

/** 跑 git，返回 spawnSync 的结果；不改 shell，不经过管道。 */
function 跑git(目录, 参数, 选项 = {}) {
  return spawnSync("git", ["-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
    ...选项,
  });
}

function git输出(目录, 参数) {
  const 结果 = 跑git(目录, 参数);
  if (结果.status !== 0) {
    const 说明 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim();
    throw new Error(`git ${参数.join(" ")} 失败：${说明 || "没有输出"}`);
  }
  return String(结果.stdout ?? "").trim();
}

/** 仓库路径：相对项目根或绝对路径；必须是 git 仓库，返回真实的绝对路径。 */
export function 解析仓库(根, 仓库参数) {
  const 输入 = typeof 仓库参数 === "string" && 仓库参数.trim() ? 仓库参数.trim() : ".";
  const 候选 = path.isAbsolute(输入) ? path.normalize(输入) : path.resolve(根, 输入);
  let 状态;
  try {
    状态 = fs.statSync(候选);
  } catch {
    throw new Error(`找不到仓库：${输入}`);
  }
  if (!状态.isDirectory()) throw new Error(`仓库不是一个文件夹：${输入}`);

  const 顶 = 跑git(候选, ["rev-parse", "--show-toplevel"]);
  if (顶.status !== 0) {
    throw new Error(`不是 git 仓库：${输入}`);
  }
  const 真实 = String(顶.stdout ?? "").trim();
  if (!真实) throw new Error(`git 没给出仓库根目录：${输入}`);
  try {
    return fs.realpathSync(真实);
  } catch {
    return path.resolve(真实);
  }
}

/** 检查副本目录会不会被 git 看到；看不见才敢往里放 worktree。 */
function 检查副本被忽略(仓库, 名字) {
  const 结果 = 跑git(仓库, ["check-ignore", "-q", `.副本/${名字}`]);
  if (结果.status !== 0) {
    throw new Error(
      `仓库的 .gitignore 里没有 .副本/（或没有忽略这个副本），先把 .副本/ 加进 ${path.join(仓库, ".gitignore")}，我不自己改别人的仓库`,
    );
  }
}

function 写日志头(日志路径, 行们) {
  fs.mkdirSync(path.dirname(日志路径), { recursive: true });
  const 文件 = fs.openSync(日志路径, "a");
  try {
    fs.writeSync(文件, `${行们.join("\n")}\n`);
  } finally {
    fs.closeSync(文件);
  }
}

/**
 * 干活进程的环境变量。
 *
 * 光给 spawn 传 cwd 不够：spawn 不会顺手改 PWD，子进程接过的还是派活自己那份。
 * opencode 启动时会 `process.chdir(process.env.PWD ?? process.cwd())`
 * （v2.2.6 的命令行入口），所以 PWD 说主目录，它一开就跳回主目录，副本里什么都没落。
 * 这里把 PWD/OLDPWD 一起指到副本，让「cwd 是副本」这件事对子进程处处成立。
 *
 * @param {string} 副本 副本的绝对路径
 * @param {Record<string, string|undefined>} 父环境 现在这份环境（默认 process.env）
 */
export function 干活环境(副本, 父环境 = process.env) {
  return {
    ...父环境,
    PWD: 副本,
    OLDPWD: 副本,
    TANSHENG_DISPATCHING: "1",
  };
}

/**
 * 给干活工具的开场白：先说清在哪干活、别去主目录。
 * 这是兜底：PWD 那条治的是这次的真根因，这段是给以后换工具留的——
 * 世上不是每个工具都跟 PWD，但每个工具都会看提示。
 *
 * @param {string} 副本 副本的绝对路径（这次的项目根）
 * @param {string} 仓库 仓库主目录的绝对路径（不许碰的那个）
 */
export function 工作目录说明(副本, 仓库) {
  return [
    `【在哪干活】你的工作目录是 ${副本}，它就是这次的项目根，相对路径（包括 bin/test）都从这个目录算。`,
    `命令不要在开头 cd 到别的地方，也不许写、不许读到 ${仓库} 里面去，更不要在那边跑测试；测试一律用这个副本自己的 bin/test。`,
  ].join("\n");
}

/**
 * 主目录现在的样子：`git status --porcelain` 里的条目，路径 → 状态。
 * `.副本/` 是本插件自己建的，不算「有人动了手」，直接跳过。
 */
function 读主目录状态(仓库) {
  const 结果 = 跑git(仓库, ["status", "--porcelain=v1", "-z", "--untracked-files=normal"]);
  if (结果.status !== 0) {
    const 说明 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim();
    throw new Error(`看主目录状态失败：${说明 || "没有输出"}`);
  }
  const 段们 = String(结果.stdout ?? "").split("\0").filter(Boolean);
  const 表 = new Map();
  for (let 序 = 0; 序 < 段们.length; 序 += 1) {
    const 条 = 段们[序];
    if (条.length < 4) continue;
    const 状态 = 条.slice(0, 2);
    const 路径 = 条.slice(3);
    if (路径 === ".副本" || 路径.startsWith(".副本/")) continue;
    表.set(路径, 状态);
    // 改名/复制在 -z 里多一个原路径，一起算上。
    if (状态.includes("R") || 状态.includes("C")) {
      const 原路径 = 段们[序 + 1];
      if (原路径) 表.set(原路径, 状态);
      序 += 1;
    }
  }
  return 表;
}

/**
 * 干完再取一次，跟开跑前那份比：多出来的条目（新文件，或者同一文件状态变了）
 * 就是「干活期间有人在主目录动了手」。返回文件名，排好序。
 * 派单 0101 要的就是这条：副本里的改动和主目录的改动混在一起，验收拿到的就不是同一份。
 */
export function 主目录多出来的(基线, 现在) {
  const 多 = [];
  for (const [路径, 状态] of 现在) {
    if (!基线.has(路径) || 基线.get(路径) !== 状态) 多.push(路径);
  }
  return 多.sort();
}

/**
 * 建一个派活器。
 * 根：叹生自己的项目根（日志和 data 放这里，不是被派活的仓库根）。
 * 插件目录：默认工具里的 {插件目录} 用它。
 * 配置：整个 config/本机.json；里面「派活」字段覆盖默认设置。
 * 发事件：ctx.发事件。
 * 测试用：只给自检用，不读配置。现在有两个：
 *   {总时长毫秒}：把总时长上限缩到几秒；
 *   {不修环境: true}：坏样本专用，故意不把 PWD 指到副本，看「工作目录」那条检查会不会红。
 *   正常启动不传，一律按设置「总时长上限分钟」算。
 */
export function 建派活({ 根, 插件目录 = 本插件目录, 配置 = {}, 发事件, 测试用 } = {}) {
  if (!根) throw new Error("派活插件需要项目根");
  if (typeof 发事件 !== "function") throw new Error("派活插件需要发事件");

  const 设置 = 合设置(读默认设置(插件目录), 配置?.派活 ?? 配置);
  const 测试 = 是对象(测试用) ? 测试用 : {};
  const 数据目录 = path.join(根, "data", "插件", "派活");
  const 失败路径 = path.join(数据目录, "失败.json");
  const 待办路径 = path.join(根, "共享", "待办板.md");
  const 待办默认文本 =
    "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n";

  /**
   * 失败表是一个数组：[{名字, 连续失败, 挂起, 最近失败, 最近退出码}]。
   * 用数组不用对象：名字是用户输入的，不能让它撞上 __proto__ 这类键。
   */
  function 读失败表() {
    const 内容 = 读json(失败路径);
    if (Array.isArray(内容)) {
      return 内容.filter((项) => 是对象(项) && typeof 项.名字 === "string");
    }
    if (是对象(内容)) {
      return Object.entries(内容)
        .filter(([, 项]) => 是对象(项))
        .map(([名字, 项]) => ({ 名字, ...项 }));
    }
    return [];
  }

  function 写失败表(行们) {
    fs.mkdirSync(数据目录, { recursive: true });
    fs.writeFileSync(失败路径, `${JSON.stringify(行们, null, 2)}\n`, "utf8");
  }

  function 查挂起(名字) {
    const 项 = 读失败表().find((行) => 行.名字 === 名字);
    if (!项) return null;
    const 次数 = Math.max(0, Number(项.连续失败) || 0);
    if (项.挂起 === true || 次数 >= 连续失败挂起) {
      return { 次数: Math.max(次数, 连续失败挂起) };
    }
    return null;
  }

  function 记失败(名字, 退出码, 错误) {
    const 行们 = 读失败表();
    const 旧 = 行们.find((项) => 项.名字 === 名字);
    const 连续失败 = Math.max(0, Number(旧?.连续失败) || 0) + 1;
    const 新行 = {
      名字,
      连续失败,
      挂起: 连续失败 >= 连续失败挂起,
      最近失败: new Date().toISOString(),
      最近退出码: Number.isFinite(Number(退出码)) ? Number(退出码) : 1,
    };
    const 说明 = String(错误?.message ?? 错误 ?? "").trim();
    if (说明) 新行.最近错误 = 说明.slice(0, 300);
    const 新行们 = 旧 ? 行们.map((项) => (项 === 旧 ? 新行 : 项)) : [...行们, 新行];
    写失败表(新行们);
    return 新行;
  }

  function 记成功(名字) {
    const 行们 = 读失败表();
    const 新行们 = 行们.filter((项) => 项.名字 !== 名字);
    if (新行们.length !== 行们.length) 写失败表(新行们);
  }

  /** 在待办板标题下面加一行；同样的标记已经有了就不重复写。 */
  function 待办加一行(行, 标记) {
    let 文本 = 待办默认文本;
    try {
      文本 = fs.readFileSync(待办路径, "utf8");
    } catch {
      // 没有待办板就用默认文本起一份。
    }
    if (标记 && 文本.includes(标记)) return false;
    const 行们 = 文本.split(/\r?\n/);
    if (行们.some((项) => 项.trim() === 行.trim())) return false;
    const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
    if (标题位置 < 0) {
      行们.unshift(行);
    } else {
      let 插入 = 标题位置 + 1;
      while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
      行们.splice(插入, 0, 行);
    }
    fs.mkdirSync(path.dirname(待办路径), { recursive: true });
    fs.writeFileSync(待办路径, 行们.join("\n"), "utf8");
    return true;
  }

  function 记挂起待办(名字, 次数) {
    const 标记 = `派活「${名字}」连续失败`;
    待办加一行(
      `要主人处理：派活「${名字}」连续失败 ${次数} 次，已挂起；先看 data/插件/派活/${名字}.log`,
      标记,
    );
  }

  /**
   * 一个副本还算不算开着：目录在，而且分支还没合进当前 HEAD。
   * 刚建、还没提交时分支和 HEAD 一样，也算开着；合过的副本不算，免得旧副本把名额一直占满。
   */
  function 副本还开着(仓库, 名字) {
    const 分支 = `派活/${名字}`;
    const 分支结果 = 跑git(仓库, ["rev-parse", "--verify", "--quiet", `refs/heads/${分支}`]);
    if (分支结果.status !== 0) return true;
    const 头结果 = 跑git(仓库, ["rev-parse", "--verify", "--quiet", "HEAD"]);
    if (头结果.status !== 0) return true;
    const 分支号 = String(分支结果.stdout ?? "").trim();
    const 头号 = String(头结果.stdout ?? "").trim();
    if (!分支号 || !头号 || 分支号 === 头号) return true;
    return 跑git(仓库, ["merge-base", "--is-ancestor", 分支号, 头号]).status !== 0;
  }

  /** 已经开着的活：.副本/ 下还没合进当前 HEAD 的副本。 */
  function 读开着们(仓库) {
    const 目录 = path.join(仓库, ".副本");
    let 项们;
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      return [];
    }
    return 项们
      .filter((项) => 项.isDirectory())
      .map((项) => 项.name)
      .filter((名字) => 副本还开着(仓库, 名字))
      .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
  }

  async function 派(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    const 名字 = 验证名字(输入.名字);
    const 挂着 = 查挂起(名字);
    if (挂着) {
      try {
        // 第二次失败时已经记过；万一那行不在（比如状态是手改的），这里补上，已有就不重复。
        记挂起待办(名字, 挂着.次数);
      } catch {
        // 待办板写不上不影响拒开，下面错误里也会说清楚。
      }
      throw new Error(
        `派活「${名字}」已挂起：连续失败 ${挂着.次数} 次，先看 data/插件/派活/${名字}.log 和 共享/待办板.md；处理好了删掉 data/插件/派活/失败.json 里这一条再派`,
      );
    }
    const 提示 = typeof 输入.提示 === "string" ? 输入.提示 : "";
    if (!提示.trim()) throw new Error("派活要写明「提示」，告诉干活的一方做什么");
    const 缺失 = 查任务缺项(提示);
    if (缺失.length > 0) {
      throw new Error(
        `派活退回：任务缺「${缺失.join("、")}」；任务单要分开写「现象」「照哪做」「怎么验」三样，缺一样也不派，副本没建`,
      );
    }
    const 仓库 = 解析仓库(根, 输入.仓库 ?? ".");
    const 工具名 =
      typeof 输入.工具 === "string" && 输入.工具.trim() ? 输入.工具.trim() : 设置.默认工具;
    const 模板 = 设置.工具[工具名];
    if (!Array.isArray(模板)) {
      throw new Error(`没有这个派活工具：${工具名}（现有：${Object.keys(设置.工具).join("、")}）`);
    }
    const 模型 =
      typeof 输入.模型 === "string" && 输入.模型.trim() ? 输入.模型.trim() : 设置.默认模型;

    const 副本 = path.join(仓库, ".副本", 名字);
    if (fs.existsSync(副本)) throw new Error(`副本已经存在了：${副本}`);
    const 分支 = `派活/${名字}`;
    const 已有分支 = 跑git(仓库, ["show-ref", "--verify", "--quiet", `refs/heads/${分支}`]);
    if (已有分支.status === 0) throw new Error(`分支已经存在了：${分支}`);

    const 开着 = 读开着们(仓库);
    if (开着.length >= 设置.同时最多开) {
      throw new Error(
        `派活「${名字}」拒开：现在同时开着 ${开着.length} 个活（最多 ${设置.同时最多开} 个）：${开着.join("、")}；先等一个干完再派`,
      );
    }

    检查副本被忽略(仓库, 名字);

    // 开跑前先给主目录拍一张照：干完再取一次，多出来的就是「有人在主目录动了手」。
    const 主目录基线 = 读主目录状态(仓库);

    // 把「这次能改哪些文件」记下来，验收时拿它比对副本真改了什么。
    // 顺手把「这一件要做到什么」也存进同一份记录：面板顶上那一行就是它。
    const 范围 = 猜范围(提示);
    const 范围目录 = path.join(数据目录, "范围");
    fs.mkdirSync(范围目录, { recursive: true });
    fs.writeFileSync(
      path.join(范围目录, `${名字}.json`),
      `${JSON.stringify(
        {
          名字,
          分支,
          仓库,
          范围,
          这一件要做到什么: 取这一件要做到什么(提示),
          时间: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    fs.mkdirSync(path.join(仓库, ".副本"), { recursive: true });
    const 加副本 = 跑git(仓库, ["worktree", "add", "-b", 分支, 副本, "HEAD"]);
    if (加副本.status !== 0) {
      const 说明 = `${加副本.stdout ?? ""}\n${加副本.stderr ?? ""}`.trim();
      throw new Error(`建副本失败：${说明 || "git worktree add 没成功"}`);
    }

    // 提示前面拼一段固定的工作目录说明：PWD 管现在这个工具，这段管以后换来的工具。
    const 完整提示 = `${工作目录说明(副本, 仓库)}\n\n${提示}`;
    const 参数们 = 模板.map((项) =>
      项
        .replaceAll("{插件目录}", 插件目录)
        .replaceAll("{模型}", 模型)
        .replaceAll("{提示}", 完整提示),
    );
    if (!参数们[0]?.trim()) throw new Error(`派活工具「${工具名}」的命令是空的`);
    const 命令 = 参数们[0];
    const 命令参数 = 参数们.slice(1);

    const 日志路径 = path.join(数据目录, `${名字}.log`);
    写日志头(日志路径, [
      `===== ${new Date().toISOString()} 派活：${名字} =====`,
      `仓库：${仓库}`,
      `副本：${副本}`,
      `分支：${分支}`,
      `工具：${工具名}`,
      `模型：${模型}`,
      `命令：${[命令, ...命令参数].map((项) => JSON.stringify(项)).join(" ")}`,
      `干活目录：${副本}（PWD、OLDPWD 一起指过去，免得工具自己跳回主目录）`,
      "----- 下面是一方的输出 -----",
    ]);

    const 输出 = fs.openSync(日志路径, "a");
    let 子进程;
    try {
      子进程 = spawn(命令, 命令参数, {
        cwd: 副本,
        detached: true,
        stdio: ["ignore", 输出, 输出],
        // 坏样本要「把 PWD 覆盖拿掉」看测试会不会红，才留这个开关；正常一律传。
        env: 测试.不修环境 ? { ...process.env, TANSHENG_DISPATCHING: "1" } : 干活环境(副本),
      });
    } finally {
      fs.closeSync(输出);
    }

    const 上限毫秒 =
      typeof 测试.总时长毫秒 === "number" &&
      Number.isFinite(测试.总时长毫秒) &&
      测试.总时长毫秒 >= 0
        ? Math.floor(测试.总时长毫秒)
        : 设置.总时长上限分钟 * 60000;
    const 上限分钟数 = 上限毫秒 / 60000;
    const 上限说明 = String(Number(上限分钟数.toFixed(3)));
    const 停止等待毫秒 = 设置.停止等待秒 * 1000;
    const 超时错误 = new Error(`超过总时长上限 ${上限说明} 分钟，被停掉了`);

    let 报过 = false;
    let 超时了 = false;
    let 超时定时 = null;
    let 强杀定时 = null;

    function 清定时() {
      if (超时定时) {
        clearTimeout(超时定时);
        超时定时 = null;
      }
      if (强杀定时) {
        clearTimeout(强杀定时);
        强杀定时 = null;
      }
    }

    function 报干完(退出码, 错误, 超时 = false) {
      if (报过) return;
      报过 = true;
      // 子进程先结束、或者被别的方式停掉，这里把总时长定时器清干净，不留任何东西。
      清定时();
      // 干完（成功失败一样）再给主目录拍一张照：比开跑前多出来的条目，就是有人在外面动了手。
      let 主目录改动 = [];
      try {
        主目录改动 = 主目录多出来的(主目录基线, 读主目录状态(仓库));
      } catch {
        // 取不到就当没改动，不拖住报干完；下面日志里退出码还是真的。
      }
      const 失败 = Number(退出码) !== 0 || Boolean(错误);
      let 失败行 = null;
      try {
        if (失败) {
          失败行 = 记失败(名字, 退出码, 错误);
          if (失败行.挂起) 记挂起待办(名字, 失败行.连续失败);
        } else {
          记成功(名字);
        }
      } catch {
        // 状态记不上不影响子进程已经跑完；下面日志里还有退出码。
      }
      try {
        fs.appendFileSync(
          日志路径,
          `===== ${new Date().toISOString()} 结束：退出码 ${退出码}${
            失败行?.挂起 ? `；连续失败 ${失败行.连续失败} 次，已挂起` : ""
          } =====\n`,
          "utf8",
        );
      } catch {
        // 日志追加失败不改变干完这件事。
      }
      const 数据 = {
        名字,
        仓库,
        副本,
        分支,
        退出码,
        工具: 工具名,
        派的人: 规整名字(输入.调用者?.名字 ?? 输入.派的人 ?? ""),
      };
      if (失败行) {
        数据.连续失败 = 失败行.连续失败;
        if (失败行.挂起) 数据.挂起 = true;
      }
      if (错误) 数据.错误 = 错误?.message ?? String(错误);
      if (超时) 数据.超时 = true;
      if (主目录改动.length > 0) {
        // 副本里的改动和主目录的改动混在一起，验收拿到的就不是同一份——这条活直接判不合。
        数据.主目录改动 = 主目录改动;
        数据.不合 = true;
        数据.不合理由 = `干活期间主目录被动了手：${主目录改动.join("、")}`;
        try {
          fs.appendFileSync(
            日志路径,
            `===== ${new Date().toISOString()} 不合：主目录多了改动 ${主目录改动.join("、")} =====\n`,
            "utf8",
          );
        } catch {
          // 日志写不上不影响事件里带着这些文件名。
        }
        try {
          // 验收读的就是这份范围文件，把不合的缘由跟在里面，事后能查。
          const 范围路径 = path.join(数据目录, "范围", `${名字}.json`);
          const 旧 = 读json(范围路径);
          fs.writeFileSync(
            范围路径,
            `${JSON.stringify(
              { ...(是对象(旧) ? 旧 : {}), 名字, 仓库, 主目录改动, 不合: true },
              null,
              2,
            )}\n`,
            "utf8",
          );
        } catch {
          // 范围文件写不上不影响报干完。
        }
      }
      try {
        发事件("派活.干完", 数据);
      } catch {
        // 没人订阅或事件总线没接上，都不影响子进程已经跑起来。
      }
    }

    /** 停整个进程组：子进程是 detached 的，它自己是组长，负 pid 才是整组。 */
    function 杀进程组(信号) {
      const pid = 子进程.pid;
      if (!Number.isFinite(pid) || pid <= 0) return;
      try {
        process.kill(-pid, 信号);
      } catch {
        // 已经退出了，或者不是组长；停不掉也不影响下面报干完。
      }
    }

    if (上限毫秒 > 0) {
      超时定时 = setTimeout(() => {
        超时定时 = null;
        if (报过 || 子进程.exitCode !== null || 子进程.signalCode) return;
        超时了 = true;
        try {
          fs.appendFileSync(
            日志路径,
            `===== ${new Date().toISOString()} 超过总时长 ${上限说明} 分钟，停掉 =====\n`,
            "utf8",
          );
        } catch {
          // 日志写不上也照样停，退出码下面还会记。
        }
        杀进程组("SIGTERM");
        强杀定时 = setTimeout(() => {
          强杀定时 = null;
          杀进程组("SIGKILL");
          报干完(124, 超时错误, true);
        }, 停止等待毫秒);
        强杀定时.unref?.();
      }, 上限毫秒);
      // 不挡进程退出：父进程该走就走，到点也不拖住它。
      超时定时.unref?.();
    }

    子进程.once("error", (错误) => 报干完(1, 错误));
    子进程.once("exit", (码, 信号) => {
      if (超时了) {
        报干完(124, 超时错误, true);
      } else if (信号) {
        报干完(码 ?? 1, new Error(`子进程被信号 ${信号} 停掉了`));
      } else {
        报干完(码 ?? 1, null);
      }
    });
    // 让父进程先走；子进程自己跑完。
    子进程.unref?.();

    return { 名字, 副本, 分支 };
  }

  return {
    设置,
    数据目录,
    派,
    算项目根,
  };
}
