// 自进化：盯着叹生自己的合并，把新插件热装上；出问题自动退回；记能力更新记录。
// 不 import 别的插件的代码，只按能力名和事件说话。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 默认设置：跟 默认设置.json 保持一致；config/本机.json 的「自进化」字段可以覆盖。 */
export const 默认设置 = {
  连续出错几次退回: 3,
  技能沉淀提醒: false,
  技能沉淀几次: 3,
  技能沉淀检查间隔毫秒: 24 * 60 * 60 * 1000,
  技能沉淀首次延迟毫秒: 60 * 1000,
  技能提醒冷却毫秒: 30 * 24 * 60 * 60 * 1000,
  缺口有效毫秒: 24 * 60 * 60 * 1000,
  自检超时毫秒: 60 * 1000,
  自动退回: true,
  退回后派修复单: true,
  通知板开关: true,
  能力更新记录开关: true,
  装插件后刷新身份卡: true,
  修复单走任务池: false,
  进不了池就走消息: true,
  认任务池新单: true,
  技能沉淀也数任务池: true,
};

const 四件套 = ["plugin.json", "index.js", "README.md", "selftest.js"];

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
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

function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return null;
  }
}

function 写json安全(路径, 东西) {
  写文本安全(路径, `${JSON.stringify(东西, null, 2)}\n`);
}

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 兜底;
}

function 取正毫秒(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录 = 本插件目录) {
  const 文件 = path.join(插件目录, "默认设置.json");
  if (!fs.existsSync(文件)) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch (错误) {
    throw new Error(`自进化的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("自进化的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「自进化」字段覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 顶 = 是对象(覆盖) ? 覆盖 : {};
  const 自己的 = 是对象(顶.自进化) ? 顶.自进化 : {};
  const 结果 = structuredClone(默认);

  for (const 键 of Object.keys(默认设置)) {
    if (Object.hasOwn(自己的, 键)) 结果[键] = 自己的[键];
    else if (Object.hasOwn(顶, 键)) 结果[键] = 顶[键];
  }

  return {
    连续出错几次退回: Math.max(1, 取正整数(结果.连续出错几次退回, 默认.连续出错几次退回)),
    技能沉淀提醒: 结果.技能沉淀提醒 === true,
    技能沉淀几次: Math.max(1, 取正整数(结果.技能沉淀几次, 默认.技能沉淀几次)),
    技能沉淀检查间隔毫秒: 取正整数(
      结果.技能沉淀检查间隔毫秒,
      默认.技能沉淀检查间隔毫秒,
    ),
    技能沉淀首次延迟毫秒: 取正整数(
      结果.技能沉淀首次延迟毫秒,
      默认.技能沉淀首次延迟毫秒,
    ),
    技能提醒冷却毫秒: 取正整数(结果.技能提醒冷却毫秒, 默认.技能提醒冷却毫秒),
    缺口有效毫秒: 取正整数(结果.缺口有效毫秒, 默认.缺口有效毫秒),
    自检超时毫秒: 取正毫秒(结果.自检超时毫秒, 默认.自检超时毫秒),
    自动退回: 结果.自动退回 !== false,
    退回后派修复单: 结果.退回后派修复单 !== false,
    通知板开关: 结果.通知板开关 !== false,
    能力更新记录开关: 结果.能力更新记录开关 !== false,
    装插件后刷新身份卡: 结果.装插件后刷新身份卡 !== false,
    修复单走任务池: 结果.修复单走任务池 === true,
    进不了池就走消息: 结果.进不了池就走消息 !== false,
    认任务池新单: 结果.认任务池新单 !== false,
    技能沉淀也数任务池: 结果.技能沉淀也数任务池 !== false,
  };
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/自进化 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(本插件目录, "..", "..");
}

/** 板块对话名变成板块名：板块-锤子 → 锤子；锤子-帮手-1 → 锤子。 */
export function 规整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

/** 插件名要当文件夹名用，只许中文、字母、数字、点、下划线、横线。 */
export function 检查插件名(名字) {
  const 结果 = String(名字 ?? "").trim();
  if (!结果) throw new Error("要写明插件名字");
  if (结果 === "." || 结果 === "..") throw new Error(`插件名不能用「${结果}」`);
  if (!/^[\p{L}\p{N}._-]+$/u.test(结果)) {
    throw new Error("插件名只能用中文、字母、数字、点、下划线、横线");
  }
  return 结果;
}

/** 本地日期，形如 2026-11-03。 */
export function 今天() {
  const 现在 = new Date();
  const 补零 = (数) => String(数).padStart(2, "0");
  return `${现在.getFullYear()}-${补零(现在.getMonth() + 1)}-${补零(现在.getDate())}`;
}

function 跑git(目录, 参数) {
  return spawnSync("git", ["-c", "core.quotepath=false", "-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 20 * 1024 * 1024,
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

/** 提交还在不在主分支上。 */
export function 是祖先(仓库, 提交) {
  if (!提交) return false;
  return 跑git(仓库, ["merge-base", "--is-ancestor", 提交, "HEAD"]).status === 0;
}

/** 退回一次合并。返回 {成功, 退回提交} 或 {成功:false, 原因}。 */
export function 退回合并(仓库, 合并提交) {
  const 结果 = 跑git(仓库, [
    "-c",
    "user.name=自进化",
    "-c",
    "user.email=自进化@example.invalid",
    "revert",
    "-m",
    "1",
    "--no-edit",
    合并提交,
  ]);
  if (结果.status !== 0) {
    跑git(仓库, ["revert", "--abort"]);
    const 说明 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim();
    return { 成功: false, 原因: 说明 || "git revert 没成功" };
  }
  return { 成功: true, 退回提交: git输出(仓库, ["rev-parse", "HEAD"]) };
}

/** 看一次合并改了哪些文件（相对第一个父提交）。 */
export function 列合并改动(仓库, 合并提交) {
  let 结果 = 跑git(仓库, [
    "diff",
    "--name-only",
    "--no-renames",
    `${合并提交}^1`,
    合并提交,
  ]);
  if (结果.status !== 0) {
    结果 = 跑git(仓库, ["diff", "--name-only", "--no-renames", `${合并提交}^`, 合并提交]);
  }
  if (结果.status !== 0) {
    const 说明 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim();
    throw new Error(`看合并改动失败：${说明 || "没有输出"}`);
  }
  return String(结果.stdout ?? "")
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean)
    .map((文件) => 文件.split(path.sep).join("/"));
}

/** 改动里出现了哪些插件文件夹。 */
export function 找改到的插件(文件们) {
  const 结果 = new Set();
  for (const 文件 of Array.isArray(文件们) ? 文件们 : []) {
    const 匹配 = /^插件\/([^/]+)\//.exec(String(文件));
    if (匹配) 结果.add(匹配[1]);
  }
  return [...结果].sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

/** 读一个插件的 plugin.json；不在或坏了返回 null。 */
export function 读插件信息(根, 文件夹) {
  const 名字 = 检查插件名(文件夹);
  const 内容 = 读json(path.join(根, "插件", 名字, "plugin.json"));
  return 是对象(内容) ? 内容 : null;
}

/** 四件套缺了哪些。 */
export function 检查四件套(目录) {
  return 四件套.filter((名) => !fs.existsSync(path.join(目录, 名)));
}

/** 跑一次插件自检；坏样本传 true。 */
export function 跑自检(目录, 坏样本 = false, 超时 = 默认设置.自检超时毫秒) {
  const 参数 = [path.join(目录, "selftest.js"), ...(坏样本 ? ["--坏样本"] : [])];
  const 结果 = spawnSync(process.execPath, 参数, {
    cwd: 目录,
    encoding: "utf8",
    timeout: 超时,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env },
  });
  const 尾巴 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim().slice(-400);
  return {
    退出码: 结果.status,
    输出: 尾巴,
    说明:
      结果.error
        ? `自检没跑起来：${结果.error.message}`
        : `退出码 ${结果.status}${尾巴 ? `：${尾巴}` : ""}`,
  };
}

/** 正常自检必须 0；--坏样本 必须非 0。 */
export function 检查自检(目录, 超时 = 默认设置.自检超时毫秒) {
  const 正常 = 跑自检(目录, false, 超时);
  if (正常.退出码 !== 0) {
    return { 通过: false, 原因: `自检没过（${正常.说明}）` };
  }
  const 坏 = 跑自检(目录, true, 超时);
  if (坏.退出码 === null || 坏.退出码 === 0) {
    return {
      通过: false,
      原因: `--坏样本 没有真报错（${坏.说明}），自检不算数`,
    };
  }
  return { 通过: true };
}

/** 解析派单正文里的四件事。 */
export function 解析派单正文(正文) {
  const 结果 = {};
  for (const 行 of String(正文 ?? "").split(/\r?\n/)) {
    const 匹配 = /^(现象|照哪做|怎么验|回一句)[：:]\s*(.*)$/.exec(行.trim());
    if (匹配) 结果[匹配[1]] = 匹配[2].trim();
  }
  return 结果;
}

function 读jsonl(路径) {
  const 文本 = 读文本(路径);
  if (!文本) return [];
  const 行们 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      行们.push(JSON.parse(行));
    } catch {
      // 坏行跳过；台账坏一行不能把自进化弄停。
    }
  }
  return 行们;
}

/** 读验收台账里跟这次合并对应的一行。 */
export function 读验收行(根, 合并提交) {
  if (!合并提交) return null;
  const 行们 = 读jsonl(path.join(根, "共享", "台账", "验收.jsonl"));
  let 找到 = null;
  for (const 行 of 行们) {
    if (行 && 行.合并提交 === 合并提交) 找到 = 行;
  }
  return 找到;
}

/** 在 Markdown 标题下面加一行；标题不在就加在最前面。 */
export function 板顶加一行(文件, 行, { 去重 = false, 默认文本 = "" } = {}) {
  const 文本 = 读文本(文件) ?? 默认文本;
  const 行们 = 文本.split(/\r?\n/);
  if (去重 && 行们.some((项) => 项.trim() === 行.trim())) return;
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

const 通知板默认 = "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n";
const 待办板默认 = "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n";
const 能力更新默认 = "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n";

/** 技能文件名的安全化：太长、带路径分隔符的名字都不行。 */
export function 安全名字(值) {
  const 结果 = String(值 ?? "")
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  return 结果 || "这类活";
}

/**
 * 看消息台账和任务池给的单子：同一个板块、同一个「照哪做」满几次。
 * 任务单们由调用方问 任务池.列 要来，这里不自己读单子文件。
 * 返回需要提醒的列表；已提醒过且还在冷却里的不再提醒。
 */
export function 算技能提醒({ 根, 设置 = 默认设置, 已提醒 = {}, 任务单们 = [] } = {}) {
  const 消息库 = new Map();
  for (const 条 of 读jsonl(path.join(根, "data", "插件", "交流", "消息.jsonl"))) {
    if (条 && typeof 条.编号 === "string") 消息库.set(条.编号, 条);
  }

  const 组 = new Map();
  const 见过原消息 = new Set();
  for (const 行 of 读jsonl(path.join(根, "共享", "台账", "消息.jsonl"))) {
    if (!行 || 行.动作 !== "回执" || !行.回的是) continue;
    if (见过原消息.has(行.回的是)) continue;
    const 原 = 消息库.get(行.回的是);
    if (!原 || 原.类型 !== "派单") continue;
    见过原消息.add(行.回的是);

    const 四件 = 解析派单正文(原.正文);
    const 照哪做 = String(四件.照哪做 ?? "").trim();
    const 板块 = String(原.给谁 ?? "").trim();
    if (!照哪做 || !板块) continue;

    const 键 = `${板块}\u0000${照哪做}`;
    const 现在 = 组.get(键) ?? { 板块, 照哪做, 次数: 0, 键 };
    现在.次数 += 1;
    组.set(键, 现在);
  }

  // 任务池里已经完成的单子也算数；和回执行各算各的，不互相抵消。
  // 任务单们是调用方问 任务池.列 要来的，这里只用传进来的。
  if (设置.技能沉淀也数任务池 !== false) {
    for (const 单 of Array.isArray(任务单们) ? 任务单们 : []) {
      if (!单 || typeof 单 !== "object") continue;
      if (String(单.状态 ?? "").trim() !== "完成") continue;
      const 四件 = 解析派单正文(单.正文);
      const 给谁 = String(单.给谁 ?? "").trim();
      const 照哪做 = String(四件.照哪做 ?? "").trim();
      if (!给谁 || !照哪做) continue;
      const 键 = `${给谁}\u0000${照哪做}`;
      const 现在 = 组.get(键) ?? { 板块: 给谁, 照哪做, 次数: 0, 键 };
      现在.次数 += 1;
      组.set(键, 现在);
    }
  }

  const 现在时间 = Date.now();
  const 提醒表 = 是对象(已提醒) ? 已提醒 : {};
  const 结果 = [];
  for (const 项 of 组.values()) {
    if (项.次数 < 设置.技能沉淀几次) continue;
    const 上次 = 提醒表[项.键];
    if (上次) {
      const 时间 = Date.parse(上次);
      if (Number.isFinite(时间) && 现在时间 - 时间 < 设置.技能提醒冷却毫秒) continue;
    }
    结果.push({
      ...项,
      文件: `技能/${安全名字(项.照哪做)}.md`,
    });
  }
  return 结果.sort((甲, 乙) => 甲.键.localeCompare(乙.键, "zh"));
}

/** 仓库是不是叹生自己；仓库参数相对项目根或绝对路径。 */
export function 是叹生自己(根, 仓库) {
  const 输入 =
    typeof 仓库 === "string" && 仓库.trim() ? 仓库.trim() : ".";
  try {
    const 目标 = fs.realpathSync(path.isAbsolute(输入) ? 输入 : path.resolve(根, 输入));
    const 自己 = fs.realpathSync(根);
    return 目标 === 自己;
  } catch {
    return false;
  }
}

/**
 * 建一个自进化器。
 * 根：叹生自己的项目根。
 * 取能力、订阅、发事件：跟 ctx 一样。
 */
export function 建自进化({
  根,
  插件目录 = 本插件目录,
  配置 = {},
  取能力,
  订阅 = () => () => {},
  发事件 = () => {},
} = {}) {
  if (!根) throw new Error("自进化插件需要项目根");
  if (typeof 取能力 !== "function") throw new Error("自进化插件需要取能力");

  const 设置 = 合设置(读默认设置(插件目录), 配置?.自进化 ?? 配置);
  const 数据目录 = path.join(根, "data", "插件", "自进化");
  const 热加载路径 = path.join(数据目录, "热加载.json");
  const 缺口路径 = path.join(数据目录, "缺口.jsonl");
  const 技能提醒路径 = path.join(数据目录, "技能提醒.json");
  const 日志路径 = path.join(数据目录, "自进化.log");

  let 队列 = Promise.resolve();
  const 错误计数 = new Map();
  const 定时们 = [];

  function 记日志(文字, 数据) {
    try {
      fs.mkdirSync(数据目录, { recursive: true });
      const 尾巴 = 数据 === undefined ? "" : ` ${JSON.stringify(数据)}`;
      fs.appendFileSync(
        日志路径,
        `${new Date().toISOString()} ${String(文字)}${尾巴}\n`,
        "utf8",
      );
    } catch {
      // 自己的日志写不进去也不能把主流程弄停。
    }
  }

  async function 拿能力(名) {
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  async function 试能力(名, 参数) {
    const 函数 = await 拿能力(名);
    if (!函数) return { 成功: false, 原因: `没装能力：${名}` };
    try {
      return { 成功: true, 结果: await 函数(参数) };
    } catch (错误) {
      return { 成功: false, 原因: 错误?.message ?? String(错误) };
    }
  }

  function 发(名, 数据) {
    try {
      发事件(名, 数据);
    } catch {
      // 没人订阅不影响自进化。
    }
  }

  /** 装、换、卸插件成功以后，重新生成身份卡和板块画像；身份插件没装就跳过。 */
  async function 刷新身份卡(说明) {
    if (!设置.装插件后刷新身份卡) return false;
    const 结果 = await 试能力("身份.刷新", {});
    if (!结果.成功) {
      记日志("身份卡没刷新", { 说明, 原因: 结果.原因 });
      return false;
    }
    return true;
  }

  function 排队(活) {
    const 这 = 队列.then(活, 活);
    队列 = 这.catch(() => {});
    return 这;
  }

  function 读热加载() {
    const 内容 = 读json(热加载路径);
    return 是对象(内容) ? 内容 : {};
  }

  /** 事件没带合并提交时，从验收台账里找最近一条已合。 */
  function 最近已合行() {
    const 行们 = 读jsonl(path.join(根, "共享", "台账", "验收.jsonl"));
    for (const 行 of [...行们].reverse()) {
      if (行?.结果 === "已合" && typeof 行.合并提交 === "string" && 行.合并提交.trim()) {
        return 行;
      }
    }
    return null;
  }

  function 写热加载(表) {
    写json安全(热加载路径, 表);
  }

  function 记热加载(记录) {
    const 表 = 读热加载();
    表[记录.名字] = 记录;
    写热加载(表);
    错误计数.delete(记录.名字);
  }

  function 读技能提醒() {
    const 内容 = 读json(技能提醒路径);
    return 是对象(内容) ? 内容 : {};
  }

  function 写技能提醒(表) {
    写json安全(技能提醒路径, 表);
  }

  /** 记一个缺口；同一件事、缺什么都一样就跳过，不记两遍。 */
  function 记缺口(记录) {
    try {
      const 已有 = 读jsonl(缺口路径).some(
        (行) =>
          行 &&
          String(行.同一件事 ?? "").trim() === String(记录.同一件事 ?? "").trim() &&
          String(行.缺什么 ?? "").trim() === String(记录.缺什么 ?? "").trim(),
      );
      if (已有) return false;
      fs.mkdirSync(数据目录, { recursive: true });
      fs.appendFileSync(缺口路径, `${JSON.stringify(记录)}\n`, "utf8");
      return true;
    } catch (错误) {
      记日志("缺口写不进去", { 错误: 错误?.message ?? String(错误) });
      return false;
    }
  }

  function 最近缺口() {
    const 现在 = Date.now();
    const 行们 = 读jsonl(缺口路径).filter((行) => {
      const 时间 = Date.parse(行?.时间 ?? "");
      return Number.isFinite(时间) && 现在 - 时间 <= 设置.缺口有效毫秒;
    });
    const 最后 = 行们.at(-1);
    return typeof 最后?.缺什么 === "string" && 最后.缺什么.trim()
      ? 最后.缺什么.trim()
      : null;
  }

  function 写能力更新(文字) {
    if (!设置.能力更新记录开关) return;
    板顶加一行(
      path.join(根, "共享", "能力更新记录.md"),
      `${今天()} · ${String(文字).replace(/\s+/g, " ").trim()}`,
      { 默认文本: 能力更新默认 },
    );
  }

  function 写通知(文字) {
    if (!设置.通知板开关) return;
    板顶加一行(
      path.join(根, "共享", "通知板.md"),
      `${new Date().toISOString()} · 自进化 · ${String(文字).replace(/\s+/g, " ").trim()}`,
      { 默认文本: 通知板默认 },
    );
  }

  function 写待办(文字) {
    板顶加一行(path.join(根, "共享", "待办板.md"), String(文字).trim(), {
      去重: true,
      默认文本: 待办板默认,
    });
  }

  async function 记坑(文字) {
    const 结果 = await 试能力("记忆.追加决策", {
      板块: "锤子",
      内容: `自进化退回：${String(文字).replace(/\s+/g, " ").slice(0, 180)}`,
      调用者: "锤子",
    });
    if (!结果.成功) 记日志("坑本没记上", { 原因: 结果.原因, 文字 });
    return 结果.成功;
  }

  async function 派修复单({ 名字, 原因, 分支 }) {
    if (!设置.退回后派修复单) return false;
    const 四样 = {
      现象: `插件「${名字}」${String(原因).replace(/\s+/g, " ")}`.slice(0, 60),
      照哪做:
        "补四件套和真会失败的自检；能力名只用能力名表里已有的；副本里改，测试全过再提交".slice(
          0,
          50,
        ),
      怎么验: "node 插件/<名>/selftest.js 要 0；--坏样本 要非 0",
      回一句: "改完回执：结论、证据、放在哪、还差什么",
    };

    // 开关开着：修复单先放进任务池；任务池收不了再按开关退回发消息。
    if (设置.修复单走任务池 === true) {
      let 池结果 = null;
      let 出错 = "";
      try {
        // 用到才取：没装任务池的机器照样能退回。
        const 放 = await 拿能力("任务池.放");
        if (!放) throw new Error("没装能力：任务池.放");
        池结果 = await 放({
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: `修复-${名字}`,
          ...四样,
          // 不传消息编号和正文：任务池自己用四样拼正文。
        });
      } catch (错误) {
        // 抛错当成「收不了」处理。
        出错 = String(错误?.message ?? 错误);
      }

      if (出错) {
        记日志("修复单进不了任务池", { 原因: 出错, 名字, 分支 });
        if (设置.进不了池就走消息 !== true) return false;
      } else if (池结果?.被拒 === true) {
        记日志("修复单被任务池拒了", {
          原因: String(池结果.原因 ?? "任务池拒了"),
          名字,
          分支,
        });
        return false;
      } else if (池结果?.收了 === true) {
        记日志("修复单进了任务池", { 编号: 池结果.编号, 名字 });
        return true;
      } else {
        记日志("修复单进不了任务池", {
          原因: String(池结果?.原因 ?? "任务池没收"),
          名字,
          分支,
        });
        if (设置.进不了池就走消息 !== true) return false;
      }
    }

    const 结果 = await 试能力("交流.发", {
      对方: "锤子",
      类型: "派单",
      ...四样,
      // 自进化不是板块，回执没人收；用脑壳的名字发，回执落在脑壳名下。
      调用者: { 名字: "脑壳" },
    });
    if (!结果.成功) {
      记日志("修复单没发出去", { 原因: 结果.原因, 名字, 分支 });
      return false;
    }
    return 结果.结果?.结果 === "已送达";
  }

  async function 列已装() {
    const 结果 = await 试能力("内核.看状态", {});
    if (!结果.成功 || !Array.isArray(结果.结果?.插件)) return [];
    return 结果.结果.插件;
  }

  /**
   * 把这次合并装上的东西全部退回去：先 git revert（已经退过就跳过），
   * 再把热加载的插件卸掉或换回旧版，然后记账、记坑、通知。
   */
  async function 整批退回({ 合并提交, 分支, 档, 原因, 名字, 已经退回 = false }) {
    if (!设置.自动退回) {
      记日志("配置里关了自动退回，只记账", { 原因, 名字 });
      写能力更新(`发现问题但没退回：${名字 ?? "插件"} · ${原因} · 自进化`);
      写通知(`发现问题但没退回：${名字 ?? "插件"} · ${原因}`);
      return { 退回了: false, 原因: "配置里关了自动退回" };
    }

    let 退回结果 = { 成功: true, 退回提交: null };
    if (!已经退回) {
      退回结果 = 退回合并(根, 合并提交);
      if (!退回结果.成功) {
        记日志("退回失败", { 合并提交, 原因: 退回结果.原因 });
        写能力更新(`退回失败：${名字 ?? "插件"} · ${退回结果.原因} · 自进化`);
        写通知(`退回失败：${名字 ?? "插件"} · ${退回结果.原因}`);
        return { 退回了: false, 原因: 退回结果.原因 };
      }
    }

    const 表 = 读热加载();
    const 这条 = Object.values(表)
      .filter((记录) => 记录 && 记录.合并提交 === 合并提交)
      .sort((甲, 乙) => String(甲.名字).localeCompare(String(乙.名字), "zh"));
    const 名字们 = 这条.map((记录) => 记录.名字);
    const 有这个名字的记录 = Boolean(名字 && 名字们.includes(名字));

    for (const 记录 of 这条.reverse()) {
      if (记录.方式 === "装") {
        const 卸了 = await 试能力("内核.卸插件", { 名字: 记录.名字 });
        if (卸了.成功 && 卸了.结果?.卸了 === true) await 刷新身份卡(`卸插件：${记录.名字}`);
      } else {
        const 换回 = await 试能力("内核.换插件", {
          名字: 记录.名字,
          文件夹: path.join(根, "插件", 记录.名字),
        });
        if (!换回.成功 || 换回.结果?.换好了 !== true) {
          记日志("换回旧版失败", {
            名字: 记录.名字,
            原因: 换回.原因 ?? 换回.结果?.原因 ?? "没有结果",
          });
        } else {
          await 刷新身份卡(`换回插件：${记录.名字}`);
        }
      }
      delete 表[记录.名字];
      写能力更新(
        `退回：${记录.名字} · ${原因} · 自进化 · 自动退回`,
      );
    }
    写热加载(表);

    if (名字 && !有这个名字的记录) {
      写能力更新(`退回（没装）：${名字} · ${原因} · 自进化 · 自动退回`);
    }

    const 坑文字 = `${名字 ?? 名字们.join("、") ?? "插件"} · ${原因}`;
    await 记坑(坑文字);
    写通知(`退回${名字 ? `「${名字}」` : 名字们.length ? `「${名字们.join("、")}」` : ""}：${原因}`);

    if (!已经退回) {
      await 派修复单({ 名字: 名字 ?? 名字们.join("、") ?? "插件", 原因, 分支 });
    }

    记日志("已退回", { 合并提交, 原因, 名字: 名字 ?? 名字们 });
    return {
      退回了: true,
      名字们,
      退回提交: 退回结果.退回提交,
    };
  }

  /** 认一个派单是不是缺口；是就记下缺什么。交流.送达和任务池.新单都走这里。 */
  function 记缺口派单({ 给谁, 同一件事, 正文 } = {}) {
    try {
      if (给谁 !== "锤子") {
        return { 记录了: false, 原因: "不是给锤子的派单" };
      }
      const 事 = String(同一件事 ?? "").trim();
      const 四件 = 解析派单正文(正文);
      const 现象 = String(四件.现象 ?? "").trim();
      const 是缺口 =
        /缺口\d+$/.test(事) ||
        /^缺口[-_]/.test(事) ||
        现象.startsWith("缺能力：") ||
        现象.startsWith("缺能力:");
      if (!是缺口) return { 记录了: false, 原因: "不是缺口派单" };

      const 缺什么 = 现象.replace(/^缺能力[：:]\s*/, "").trim() || "缺能力";
      const 写了 = 记缺口({
        时间: new Date().toISOString(),
        同一件事: 事,
        缺什么,
      });
      if (!写了) {
        记日志("缺口已经记过，跳过", { 同一件事: 事, 缺什么 });
        return { 记录了: false, 原因: "同一个缺口已经记过", 缺什么 };
      }
      记日志("记下一个缺口", { 同一件事: 事, 缺什么 });
      return { 记录了: true, 缺什么 };
    } catch (错误) {
      记日志("处理缺口派单出错", { 错误: 错误?.message ?? String(错误) });
      return { 记录了: false, 原因: 错误?.message ?? String(错误) };
    }
  }

  function 处理送达(数据 = {}) {
    if (!数据 || 数据.类型 !== "派单") {
      return { 记录了: false, 原因: "不是给锤子的派单" };
    }
    return 记缺口派单(数据);
  }

  /** 任务池.新单：单子里的数据本来就有给谁、同一件事、正文，直接当派单看。 */
  function 处理新单(数据 = {}) {
    return 记缺口派单(数据);
  }

  // 任务池建了新单就看看是不是缺口；开关关着不订阅。
  if (设置.认任务池新单 === true && typeof 订阅 === "function") {
    订阅("任务池.新单", (数据) => 处理新单(数据));
  }

  async function 装这次合并(数据, 合并提交) {
    if (!是祖先(根, 合并提交)) {
      return { 处理了: false, 原因: "这个合并已经不在主分支上了" };
    }

    const 文件们 = 列合并改动(根, 合并提交);
    const 文件夹们 = 找改到的插件(文件们);
    if (文件夹们.length === 0) {
      return { 处理了: false, 原因: "这次合并没改插件" };
    }

    const 验收行 = 读验收行(根, 合并提交);
    const 档 = String(验收行?.档 ?? 数据?.档 ?? "").trim();
    const 分支 = String(数据?.分支 ?? 验收行?.分支 ?? "").trim();
    const 准备 = [];

    for (const 文件夹 of 文件夹们) {
      if (文件夹 === "自进化") {
        记日志("自进化插件自己改了，等下次重启再生效", { 合并提交 });
        continue;
      }

      const 目录 = path.join(根, "插件", 文件夹);
      const 信息 = 读插件信息(根, 文件夹);
      if (!信息) {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 文件夹,
          原因: `插件「${文件夹}」的 plugin.json 不见了或读不了`,
        });
      }
      if (信息.类型 === "底座") {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 文件夹,
          原因: `插件「${文件夹}」是底座，不能自动装`,
        });
      }
      if (信息.类型 !== "公共" && 信息.类型 !== "专属") {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 文件夹,
          原因: `插件「${文件夹}」的类型不认识：${信息.类型}`,
        });
      }
      if (信息.类型 === "公共" && 档 !== "大") {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 文件夹,
          原因: `公共插件「${文件夹}」没走大档验收，先不装`,
        });
      }
      if (信息.默认开 === false) {
        记日志("插件默认关，不自动装", { 文件夹 });
        continue;
      }

      const 缺 = 检查四件套(目录);
      if (缺.length > 0) {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 文件夹,
          原因: `插件「${文件夹}」缺 ${缺.join("、")}`,
        });
      }

      const 自检 = 检查自检(目录, 设置.自检超时毫秒);
      if (!自检.通过) {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 文件夹,
          原因: `插件「${文件夹}」${自检.原因}`,
        });
      }

      准备.push({ 文件夹, 目录, 信息 });
    }

    if (准备.length === 0) {
      return { 处理了: false, 原因: "没有需要装的插件" };
    }

    const 已装 = await 列已装();
    const 装好 = [];
    for (const 项 of 准备) {
      const 已有 = 已装.find((一条) => 一条.名字 === 项.信息.名字);
      if (!已有 && 档 === "小") {
        return 整批退回({
          合并提交,
          分支,
          档,
          名字: 项.信息.名字,
          原因: `新插件「${项.信息.名字}」应该是中档或大档，不能按小档装`,
        });
      }
      let 结果;
      if (已有) {
        结果 = await 试能力("内核.换插件", {
          名字: 项.信息.名字,
          文件夹: 项.目录,
        });
        if (!结果.成功 || 结果.结果?.换好了 !== true) {
          return 整批退回({
            合并提交,
            分支,
            档,
            名字: 项.信息.名字,
            原因: `热换插件「${项.信息.名字}」失败：${结果.原因 ?? 结果.结果?.原因 ?? "没有结果"}`,
          });
        }
        记热加载({
          名字: 项.信息.名字,
          方式: "换",
          合并提交,
          分支,
          档,
          旧版本: 已有.版本 ?? null,
          新版本: 项.信息.版本 ?? null,
          时间: new Date().toISOString(),
        });
        await 刷新身份卡(`换插件：${项.信息.名字}`);
      } else {
        结果 = await 试能力("内核.装插件", { 文件夹: 项.目录 });
        if (!结果.成功 || 结果.结果?.装好了 !== true) {
          return 整批退回({
            合并提交,
            分支,
            档,
            名字: 项.信息.名字,
            原因: `热装插件「${项.信息.名字}」失败：${结果.原因 ?? 结果.结果?.原因 ?? "没有结果"}`,
          });
        }
        记热加载({
          名字: 项.信息.名字,
          方式: "装",
          合并提交,
          分支,
          档,
          旧版本: null,
          新版本: 项.信息.版本 ?? null,
          时间: new Date().toISOString(),
        });
        await 刷新身份卡(`装插件：${项.信息.名字}`);
      }

      装好.push(项);
      const 本事 = Array.isArray(项.信息.提供) ? 项.信息.提供.join("、") : "";
      写能力更新(
        `${已有 ? "改进" : "新本事"}：${项.信息.名字}${本事 ? `（${本事}）` : ""} · 为什么加：${
          最近缺口() ?? "自进化：发现缺能力"
        } · 锤子 · ${档 ? `${档}档验收` : "验收"}`,
      );
    }

    if (装好.length > 0) {
      写通知(
        `装上${装好.map((项) => `「${项.信息.名字}」`).join("、")}${
          档 ? `（${档}档验收）` : ""
        }`,
      );
    }

    return {
      处理了: true,
      装了: 装好.map((项) => 项.信息.名字),
      档,
      合并提交,
    };
  }

  async function 处理已合(数据 = {}) {
    let 合并提交 =
      typeof 数据?.合并提交 === "string" ? 数据.合并提交.trim() : "";
    let 输入 = 数据;
    if (!合并提交) {
      const 行 = 最近已合行();
      if (!行) return { 处理了: false, 原因: "没有合并提交，验收台账里也没有已合" };
      合并提交 = 行.合并提交.trim();
      输入 = {
        ...数据,
        档: 数据?.档 ?? 行.档,
        分支: 数据?.分支 ?? 行.分支,
      };
    }
    if (!是叹生自己(根, 数据?.仓库)) {
      return { 处理了: false, 原因: "不是叹生自己的仓库" };
    }
    if (数据?.结果 !== undefined && 数据.结果 !== "已合") {
      return { 处理了: false, 原因: `验收结果不是已合：${数据.结果}` };
    }

    return 排队(async () => {
      try {
        return await 装这次合并(输入, 合并提交);
      } catch (错误) {
        const 原因 = 错误?.message ?? String(错误);
        记日志("处理已合出错", { 合并提交, 原因 });
        写通知(`处理合并出错：${原因}`);
        return { 处理了: false, 原因 };
      }
    });
  }

  async function 处理退回(数据 = {}) {
    const 合并提交 =
      typeof 数据?.合并提交 === "string" ? 数据.合并提交.trim() : "";
    if (!合并提交) return { 处理了: false, 原因: "没有合并提交" };
    if (!是叹生自己(根, 数据?.仓库)) {
      return { 处理了: false, 原因: "不是叹生自己的仓库" };
    }

    return 排队(async () => {
      const 有记录 = Object.values(读热加载()).some(
        (记录) => 记录 && 记录.合并提交 === 合并提交,
      );
      if (!有记录) return { 处理了: false, 原因: "这次合并没热加载过插件" };
      const 原因 = `后台审核没过：${String(数据?.回复 ?? "")
        .replace(/\s+/g, " ")
        .slice(0, 100) || "验收退回"}`;
      return 整批退回({
        合并提交,
        分支: String(数据?.分支 ?? ""),
        档: "",
        原因,
        名字: null,
        // 验收插件已经先 revert 过了，这里只把热加载换回去。
        已经退回: true,
      });
    });
  }

  async function 处理退回失败(数据 = {}) {
    const 合并提交 =
      typeof 数据?.合并提交 === "string" ? 数据.合并提交.trim() : "";
    if (!合并提交) return { 处理了: false, 原因: "没有合并提交" };
    if (!是叹生自己(根, 数据?.仓库)) {
      return { 处理了: false, 原因: "不是叹生自己的仓库" };
    }

    return 排队(async () => {
      const 有记录 = Object.values(读热加载()).some(
        (记录) => 记录 && 记录.合并提交 === 合并提交,
      );
      if (!有记录) return { 处理了: false, 原因: "这次合并没热加载过插件" };
      const 原因 = `后台审核没过，验收退回也失败了：${String(数据?.回复 ?? "")
        .replace(/\s+/g, " ")
        .slice(0, 80) || "没有说明"}`;
      return 整批退回({
        合并提交,
        分支: String(数据?.分支 ?? ""),
        档: "",
        原因,
        名字: null,
        已经退回: false,
      });
    });
  }

  async function 处理能力出错(数据 = {}) {
    const 名字 = String(数据?.插件 ?? "").trim();
    if (!名字) return { 计数: 0 };
    const 记录 = 读热加载()[名字];
    if (!记录) return { 计数: 0, 原因: "这个插件不是热加载装上的" };

    const 次数 = (错误计数.get(名字) ?? 0) + 1;
    错误计数.set(名字, 次数);
    if (次数 < 设置.连续出错几次退回) {
      return { 计数: 次数 };
    }

    错误计数.delete(名字);
    return 排队(async () => {
      const 现在 = 读热加载()[名字];
      if (!现在) return { 处理了: false, 原因: "记录已经没了" };
      const 原因 = `连续 ${设置.连续出错几次退回} 次报错：${String(
        数据?.错误 ?? "",
      )
        .replace(/\s+/g, " ")
        .slice(0, 100)}`;
      return 整批退回({
        合并提交: 现在.合并提交,
        分支: 现在.分支 ?? "",
        档: 现在.档 ?? "",
        原因,
        名字,
        已经退回: false,
      });
    });
  }

  async function 查技能沉淀() {
    const 已提醒 = 读技能提醒();

    // 技能沉淀也数任务池时，问任务池要「完成」的单子；取不到能力或抛错就当没有。
    let 任务单们 = [];
    if (设置.技能沉淀也数任务池 !== false) {
      const 列 = await 拿能力("任务池.列");
      if (列) {
        try {
          const 结果 = await 列({ 状态: "完成", 详细: true });
          if (Array.isArray(结果)) 任务单们 = 结果;
        } catch (错误) {
          记日志("任务池.列 没要到完成单", { 错误: 错误?.message ?? String(错误) });
        }
      }
    }

    const 提醒们 = 算技能提醒({ 根, 设置, 已提醒, 任务单们 });
    const 提醒了 = [];

    for (const 项 of 提醒们) {
      const 结果 = await 试能力("交流.发", {
        对方: 项.板块,
        类型: "纠正",
        正文: `这类活做满 ${项.次数} 次了，把做法写进 ${项.文件}`,
        // 自进化不是板块，回执没人收；用脑壳的名字发，回执落在脑壳名下。
        调用者: { 名字: "脑壳" },
      });
      if (结果.成功 && String(结果.结果?.结果 ?? "").startsWith("已送达")) {
        已提醒[项.键] = new Date().toISOString();
        提醒了.push({
          板块: 项.板块,
          照哪做: 项.照哪做,
          次数: 项.次数,
          文件: 项.文件,
        });
        记日志("提醒技能沉淀", 项);
      } else {
        写待办(`技能沉淀：${项.板块}这类活做满 ${项.次数} 次，把做法写进 ${项.文件}`);
        记日志("技能提醒没送到，记待办板", { 原因: 结果.原因, 项 });
      }
    }

    if (提醒了.length > 0) 写技能提醒(已提醒);
    return { 提醒了 };
  }

  async function 提议改进(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    const 插件 = 检查插件名(输入.插件);
    const 改什么 = String(输入.改什么 ?? "").trim();
    const 为什么 = String(输入.为什么 ?? "").trim();
    if (!改什么 || !为什么) throw new Error("要写「改什么」和「为什么」");

    const 信息 = 读插件信息(根, 插件);
    if (!信息) throw new Error(`找不到插件：${插件}`);
    if (信息.类型 !== "公共") {
      throw new Error(`「${插件}」不是公共插件，不能走公共插件改进提议`);
    }

    const 谁 = 规整名字(输入.谁 ?? 输入.调用者?.名字 ?? "") || "未知";
    const 数据 = {
      插件,
      改什么: 改什么.replace(/\s+/g, " ").trim(),
      为什么: 为什么.replace(/\s+/g, " ").trim(),
      谁,
      时间: new Date().toISOString(),
    };
    发("开会.提议", 数据);
    写待办(`开会提议：改进公共插件「${插件}」——${数据.改什么}（${谁}）`);
    记日志("提了一个公共插件改进提议", 数据);
    return { 提了: true, 事件: "开会.提议" };
  }

  function 开始定时() {
    if (定时们.length > 0) return;
    // 技能沉淀提醒默认关：留给每晚整理时板块自己反思；手动查照常用 自进化.查技能沉淀。
    if (设置.技能沉淀提醒 !== true) return;

    const 首次 = setTimeout(() => {
      void 查技能沉淀().catch((错误) => {
        记日志("第一次技能沉淀检查出错", { 错误: 错误?.message ?? String(错误) });
      });
    }, 设置.技能沉淀首次延迟毫秒);
    首次.unref?.();
    定时们.push(首次);

    if (设置.技能沉淀检查间隔毫秒 > 0) {
      const 周期 = setInterval(() => {
        void 查技能沉淀().catch((错误) => {
          记日志("定时技能沉淀检查出错", { 错误: 错误?.message ?? String(错误) });
        });
      }, 设置.技能沉淀检查间隔毫秒);
      周期.unref?.();
      定时们.push(周期);
    }
  }

  function 清理() {
    for (const 定时 of 定时们.splice(0)) {
      clearTimeout(定时);
      clearInterval(定时);
    }
  }

  return {
    设置,
    数据目录,
    处理送达,
    处理新单,
    派修复单,
    处理已合,
    处理退回,
    处理退回失败,
    处理能力出错,
    查技能沉淀,
    提议改进,
    开始定时,
    清理,
    读热加载,
    最近缺口,
  };
}
