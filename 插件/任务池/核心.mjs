// 任务池：一张单一个 Markdown 文件，放在 共享/任务池/<编号>.md。
// 三种能力：放（建单）、列（看单）、改（改状态）；判紧急和空位提醒都在后台做，不挡发起的人。
// 这里不 import 别的插件的代码，用到的能力都按名字去要。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

// 同一个进程里只让最后建起来的池子跑兜底定时器：插件重装时，旧池子的定时器会自己停。
let 最近建的池 = null;

/** 状态只有这六种。 */
export const 状态们 = ["待领", "在做", "待合", "完成", "卡住", "撤了"];

/** 判紧急的标准；文件不在就照这份建。 */
export const 紧急标准全文 = [
  "判断这张单紧不紧急。紧急：是 bug；或者是急需的改动。其余都是普通。",
  "回答第一行只写『紧急』或『普通』，第二行一句话说理由。",
].join("\n");

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「任务池」字段可以覆盖。 */
export const 默认设置 = {
  开: true,
  哪些板块: ["锤子"],
  同时干几个: 3,
  判紧急: true,
  判紧急模型: { 提供方: "opencode-go", 型号: "deepseek-v4.1-flash" },
  判紧急超时毫秒: 120000,
  空位提醒: true,
  自动回执: true,
  哪些状态发回执: ["完成", "卡住", "撤了"],
  四件事不全: "提醒",
  超长: "提醒",
  派单上限字: 200,
  额度用完不收单: true,
  发新单事件: true,
  发状态变了事件: true,
  无消息编号直接通知: true,
  通知方式: "排队",
  目录: "共享/任务池",
  进池就叫醒: true,
  忙时提醒方式: "不发",
  紧急忙时提醒方式: "不发",
  提醒带什么: "摘要",
  摘要最长字: 60,
  提醒合并毫秒: 3000,
  兜底提醒分钟: 10,
  兜底检查间隔秒: 60,
  限制提醒次数: true,
  最多提醒几次: 3,
  提醒最小间隔分钟: 5,
  撤了真撤: true,
  同一件事最多几张: 3,
  同一件事超张数: "提醒",
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

const 补两位 = (数) => String(数).padStart(2, "0");

/**
 * 时间值 → 北京时间字符串 `YYYY-MM-DD HH:mm:ss`（UTC+8，不受本机时区影响）。
 * 存的是 UTC ISO；这里先加 8 小时再用 getUTC* 拼，绝不用 toLocaleString。
 * 空值 / 认不出的给 null，不回 "Invalid Date"。
 * 只给出口用：原值（仍带 Z）不动，另给一份北京时间兄弟字段。
 */
function 北京时间(值) {
  if (!值) return null;
  const 时间 = 值 instanceof Date ? 值 : new Date(值);
  if (Number.isNaN(时间.getTime())) return null;
  const t = new Date(时间.getTime() + 8 * 3600 * 1000);
  return (
    `${t.getUTCFullYear()}-${补两位(t.getUTCMonth() + 1)}-${补两位(t.getUTCDate())}` +
    ` ${补两位(t.getUTCHours())}:${补两位(t.getUTCMinutes())}:${补两位(t.getUTCSeconds())}`
  );
}

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 0 也算数（例如 兜底提醒分钟=0 表示不兜底）。 */
function 取非负整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 兜底;
}

/** 只认名单里的选项，写错了按默认。 */
function 取选项(值, 选项们, 兜底) {
  const 文本 = typeof 值 === "string" ? 值.trim() : "";
  return 选项们.includes(文本) ? 文本 : 兜底;
}

function 取开关(值, 兜底) {
  if (值 === undefined || 值 === null) return 兜底;
  return 值 !== false;
}

function 取名单(值, 兜底) {
  if (!Array.isArray(值)) return [...兜底];
  const 结果 = 值
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
  return 结果.length > 0 ? [...new Set(结果)] : [...兜底];
}

/** 模型写成「提供方/型号」或 {提供方, 型号} 都认。 */
export function 取模型(值) {
  if (值 === null || 值 === undefined || 值 === "") return null;
  if (typeof 值 === "string" && 值.trim()) {
    const 部分 = 值.split("/").map((项) => 项.trim()).filter(Boolean);
    if (部分.length >= 2) return { 提供方: 部分[0], 型号: 部分.slice(1).join("/") };
    return null;
  }
  if (是对象(值)) {
    const 提供方 = typeof 值.提供方 === "string" ? 值.提供方.trim() : "";
    const 型号 = typeof 值.型号 === "string" ? 值.型号.trim() : "";
    if (提供方 || 型号) return { 提供方, 型号 };
  }
  return null;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录 = 本插件目录) {
  const 文件 = path.join(插件目录, "默认设置.json");
  if (!fs.existsSync(文件)) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch (错误) {
    throw new Error(`任务池的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("任务池的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「任务池」字段覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.任务池) ? 源.任务池 : 源;
  const 结果 = { ...structuredClone(默认) };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(局部, 键)) 结果[键] = 局部[键];
  }

  const 目录 =
    typeof 结果.目录 === "string" && 结果.目录.trim()
      ? 结果.目录.trim()
      : 默认.目录;

  return {
    开: 取开关(结果.开, 默认.开),
    哪些板块: 取名单(结果.哪些板块, 默认.哪些板块),
    同时干几个: 取正整数(结果.同时干几个, 默认.同时干几个),
    判紧急: 取开关(结果.判紧急, 默认.判紧急),
    判紧急模型: 取模型(结果.判紧急模型),
    判紧急超时毫秒: 取正整数(结果.判紧急超时毫秒, 默认.判紧急超时毫秒),
    空位提醒: 取开关(结果.空位提醒, 默认.空位提醒),
    自动回执: 取开关(结果.自动回执, 默认.自动回执),
    哪些状态发回执: 取名单(结果.哪些状态发回执, 默认.哪些状态发回执).filter((项) =>
      状态们.includes(项),
    ),
    四件事不全: 取选项(结果.四件事不全, ["提醒", "关", "拒绝"], 默认.四件事不全),
    超长: 取选项(结果.超长, ["提醒", "关", "拒绝"], 默认.超长),
    派单上限字: 取正整数(结果.派单上限字, 默认.派单上限字),
    额度用完不收单: 取开关(结果.额度用完不收单, 默认.额度用完不收单),
    发新单事件: 取开关(结果.发新单事件, 默认.发新单事件),
    发状态变了事件: 取开关(结果.发状态变了事件, 默认.发状态变了事件),
    无消息编号直接通知: 取开关(结果.无消息编号直接通知, 默认.无消息编号直接通知),
    通知方式: 取选项(结果.通知方式, ["排队", "插话", "不发"], 默认.通知方式),
    目录,
    进池就叫醒: 取开关(结果.进池就叫醒, 默认.进池就叫醒),
    忙时提醒方式: 取选项(结果.忙时提醒方式, ["不发", "排队", "插话"], 默认.忙时提醒方式),
    紧急忙时提醒方式: 取选项(
      结果.紧急忙时提醒方式,
      ["不发", "排队", "插话"],
      默认.紧急忙时提醒方式,
    ),
    提醒带什么: 取选项(结果.提醒带什么, ["摘要", "全文"], 默认.提醒带什么),
    摘要最长字: 取正整数(结果.摘要最长字, 默认.摘要最长字),
    提醒合并毫秒: 取非负整数(结果.提醒合并毫秒, 默认.提醒合并毫秒),
    兜底提醒分钟: 取非负整数(结果.兜底提醒分钟, 默认.兜底提醒分钟),
    兜底检查间隔秒: 取正整数(结果.兜底检查间隔秒, 默认.兜底检查间隔秒),
    限制提醒次数: 取开关(结果.限制提醒次数, 默认.限制提醒次数),
    最多提醒几次: 取正整数(结果.最多提醒几次, 默认.最多提醒几次),
    提醒最小间隔分钟: 取非负整数(结果.提醒最小间隔分钟, 默认.提醒最小间隔分钟),
    撤了真撤: 取开关(结果.撤了真撤, 默认.撤了真撤),
    同一件事最多几张: 取正整数(结果.同一件事最多几张, 默认.同一件事最多几张),
    同一件事超张数: 取选项(
      结果.同一件事超张数,
      ["提醒", "拒绝", "关"],
      默认.同一件事超张数,
    ),
  };
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/任务池 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(本插件目录, "..", "..");
}

/** 对话名、板块名变成板块自己的名字：板块-锤子 → 锤子；锤子-帮手-1 → 锤子。 */
function 规整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

function 读文本(文件) {
  try {
    return fs.readFileSync(文件, "utf8");
  } catch {
    return null;
  }
}

function 写文本(文件, 文本) {
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 文本, "utf8");
}

function 取一句话(值) {
  return String(值 ?? "").replace(/\s+/g, " ").trim();
}

/** 按人眼看到的字算长度，不按字节；emoji 也只算一个字。 */
function 数字数(文字) {
  return [...String(文字 ?? "")].length;
}

/** 单子正文的第一行，拿来当摘要。 */
function 取摘要(正文, 最长 = 60) {
  const 行 = String(正文 ?? "")
    .split(/\r?\n/)
    .map((项) => 项.replace(/^现象[:：]\s*/u, "").trim())
    .find(Boolean);
  if (!行) return "（空）";
  return 行.length > 最长 ? `${行.slice(0, 最长)}…` : 行;
}

/** 最后动静：备注最后一行的开头时间；没有备注（或时间认不出）就用单子的「时间」。 */
function 最后动静时间(单) {
  const 行们 = Array.isArray(单?.备注行) ? 单.备注行 : [];
  const 最后 = 行们.length > 0 ? String(行们[行们.length - 1] ?? "") : "";
  const 时间 = 最后.split("·")[0].trim();
  if (时间 && Number.isFinite(Date.parse(时间))) return 时间;
  return String(单?.时间 ?? "");
}

/** 备注行里说明部分以「提醒第」开头的，就是提醒记录。 */
function 是提醒行(行) {
  const 部分 = String(行 ?? "").split("·", 4);
  return (部分[3] ?? "").trim().startsWith("提醒第");
}

/** 把单子文件解析成对象；认不出的字段留空。 */
function 解析单(文本) {
  const 字段 = {};
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
    const 匹配 = /^-\s*([^:：]+)[:：]\s*(.*)$/u.exec(行);
    if (匹配) 字段[匹配[1].trim()] = 匹配[2].trim();
  }
  const 正文匹配 = /##\s*派单原文\s*\n([\s\S]*?)(?:\n##\s*备注|$)/u.exec(String(文本 ?? ""));
  const 备注匹配 = /##\s*备注\s*\n([\s\S]*)$/u.exec(String(文本 ?? ""));
  const 备注行 = (备注匹配?.[1] ?? "")
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean);
  const 提醒行们 = 备注行.filter(是提醒行);
  return {
    编号: 字段.编号 ?? "",
    消息编号: 字段.消息编号 ?? "",
    谁派的: 字段.谁派的 ?? "",
    给谁: 字段.给谁 ?? "",
    同一件事: 字段.同一件事 ?? "",
    时间: 字段.时间 ?? "",
    紧急: 字段.紧急 ?? "没判",
    紧急理由: 字段.紧急理由 ?? "",
    状态: 字段.状态 ?? "待领",
    谁在做: 字段.谁在做 ?? "",
    正文: (正文匹配?.[1] ?? "").trim(),
    备注行,
    提醒次数: 提醒行们.length,
    上次提醒时间:
      提醒行们.length > 0
        ? String(提醒行们[提醒行们.length - 1]).split("·")[0].trim()
        : "",
  };
}

function 拼单(单) {
  const 行们 = [
    `# 任务 ${单.编号}`,
    "",
    `- 编号: ${单.编号}`,
    `- 消息编号: ${单.消息编号}`,
    `- 谁派的: ${单.谁派的}`,
    `- 给谁: ${单.给谁}`,
    `- 同一件事: ${单.同一件事 ?? ""}`,
    `- 时间: ${单.时间}`,
    `- 紧急: ${单.紧急}`,
    `- 紧急理由: ${单.紧急理由}`,
    `- 状态: ${单.状态}`,
    `- 谁在做: ${单.谁在做}`,
    "",
    "## 派单原文",
    "",
    单.正文,
    "",
    "## 备注",
    "",
    ...单.备注行,
    "",
  ];
  return 行们.join("\n");
}

/** 等一个事件；到点还没来就算超时。 */
function 造等事件({ 订阅, 名, 判断, 毫秒, 说明 }) {
  let 结束 = false;
  let 定时 = null;
  let 取消 = null;
  let 解决;
  let 拒绝;
  const 承诺 = new Promise((好, 坏) => {
    解决 = 好;
    拒绝 = 坏;
  });

  function 收工(函数, 值) {
    if (结束) return;
    结束 = true;
    if (定时) clearTimeout(定时);
    try {
      取消?.();
    } catch {
      // 取消失败不影响结果。
    }
    函数(值);
  }

  try {
    取消 = 订阅(名, (数据) => {
      try {
        if (判断(数据)) 收工(解决, 数据);
      } catch {
        // 判断出错不算匹配。
      }
    });
  } catch (错误) {
    收工(拒绝, 错误);
  }
  定时 = setTimeout(
    () => 收工(拒绝, new Error(说明 ?? `等「${名}」超时（${毫秒} 毫秒）`)),
    毫秒,
  );

  return {
    承诺,
    撤() {
      收工(解决, null);
    },
  };
}

/**
 * 读判紧急的回答：只看第一行。
 * 先看「普通 / 不紧急 / 不急」，有一个就算普通；再看「紧急」。
 * 这样「不紧急」不会被当成紧急。都没提到就是「没判」。
 */
export function 读紧急回答(第一行) {
  const 行 = String(第一行 ?? "").trim();
  if (行.includes("普通") || 行.includes("不紧急") || 行.includes("不急")) return "普通";
  if (行.includes("紧急")) return "紧急";
  return "没判";
}

/**
 * 建一个任务池。
 * 根：叹生自己的项目根。
 * 插件目录：读 默认设置.json 用。
 * 配置：整个 config/本机.json，里面「任务池」字段覆盖默认设置。
 * 取能力、订阅、发事件：跟 ctx 一样。
 */
export function 建任务池({
  根,
  插件目录 = 本插件目录,
  配置 = {},
  取能力,
  订阅 = () => () => {},
  发事件 = () => {},
} = {}) {
  if (!根) throw new Error("任务池需要项目根");
  if (typeof 取能力 !== "function") throw new Error("任务池需要取能力");

  const 设置 = 合设置(读默认设置(插件目录), 配置?.任务池 ?? 配置);
  const 目录 = path.resolve(根, 设置.目录);
  const 台账路径 = path.join(根, "共享", "台账", "消息.jsonl");
  const 上次提醒 = new Map();
  const 待提醒 = new Map(); // 板块 → { 编号们, 定时 }：进池后等合并窗口
  let 兜底定时器 = null;
  let 已关 = false;

  async function 拿能力(名) {
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  function 相对路径(文件) {
    const 相对 = path.relative(根, 文件);
    if (!相对 || 相对.startsWith("..")) return 文件;
    return 相对.split(path.sep).join("/");
  }

  function 读台账() {
    const 文本 = 读文本(台账路径);
    if (!文本) return [];
    const 结果 = [];
    for (const 行 of 文本.split(/\r?\n/)) {
      if (!行.trim()) continue;
      try {
        const 条 = JSON.parse(行);
        if (是对象(条)) 结果.push(条);
      } catch {
        // 坏行跳过。
      }
    }
    return 结果;
  }

  function 已销账(消息编号) {
    if (!消息编号) return false;
    return 读台账().some((行) => 行.编号 === 消息编号 && 行.动作 === "销账");
  }

  function 列文件() {
    let 文件们;
    try {
      文件们 = fs.readdirSync(目录);
    } catch {
      return [];
    }
    return 文件们
      .filter((名) => /^\d+\.md$/u.test(名))
      .sort((甲, 乙) => 甲.localeCompare(乙, "zh"))
      .map((名) => path.join(目录, 名));
  }

  function 读单(编号) {
    const 文件 = path.join(目录, `${编号}.md`);
    const 文本 = 读文本(文件);
    if (文本 === null) throw new Error(`找不到任务：${编号}`);
    return 解析单(文本);
  }

  function 写单(单) {
    写文本(path.join(目录, `${单.编号}.md`), 拼单(单));
  }

  function 取下个编号() {
    fs.mkdirSync(目录, { recursive: true });
    let 最大 = 0;
    for (const 名 of fs.readdirSync(目录)) {
      const 匹配 = /^(\d+)\.md$/u.exec(名);
      if (匹配) 最大 = Math.max(最大, Number(匹配[1]));
    }
    let 编号 = String(最大 + 1).padStart(4, "0");
    while (fs.existsSync(path.join(目录, `${编号}.md`))) {
      编号 = String(Number(编号) + 1).padStart(4, "0");
    }
    return 编号;
  }

  function 读或建紧急标准() {
    const 文件 = path.join(目录, "紧急标准.md");
    const 已有 = 读文本(文件);
    if (已有 !== null && 已有.trim()) return 已有.trim();
    写文本(文件, `${紧急标准全文}\n`);
    return 紧急标准全文;
  }

  function 加备注(编号, 谁, 状态, 说明) {
    let 单;
    try {
      单 = 读单(编号);
    } catch {
      return;
    }
    单.备注行.push(`${new Date().toISOString()} · ${谁} · ${状态} · ${说明}`);
    写单(单);
  }

  /** 记一次提醒：按契约在备注里追加一行；不改状态、不发事件。 */
  function 记提醒(编号, 谁, 说明) {
    const 号 = String(编号 ?? "")
      .trim()
      .replace(/\.md$/u, "");
    if (!号) throw new Error("任务池.记提醒 要写「编号」");
    const 单 = 读单(号);
    const 次数 = (单.提醒次数 ?? 0) + 1;
    const 共 = 设置.最多提醒几次;
    const 隔 = 设置.提醒最小间隔分钟;
    const 谁记的 = 规整名字(谁) || "任务池";
    const 话 = 取一句话(说明) || "（没写）";
    加备注(号, 谁记的, 单.状态, `提醒第${次数}次/共${共}次/隔${隔}分钟：${话}`);
    return { 次数, 共 };
  }

  /** 提醒闸门：次数没到上限、也过了最小间隔的才放行；总开关关着就全放。 */
  function 能提醒的(单们) {
    const 列表 = Array.isArray(单们) ? 单们 : [];
    if (设置.限制提醒次数 !== true) return 列表;
    const 现在 = Date.now();
    return 列表.filter((项) => {
      if ((项.提醒次数 ?? 0) >= 设置.最多提醒几次) return false;
      const 上次 = Date.parse(项.上次提醒时间);
      if (Number.isFinite(上次) && 现在 - 上次 < 设置.提醒最小间隔分钟 * 60000) {
        return false;
      }
      return true;
    });
  }

  /** 判紧急：开一条不带工具的对话，把标准当开场，发单子原文，读前两行。 */
  async function 判紧急一张(编号) {
    try {
      const 单 = 读单(编号);
      const 标准 = 读或建紧急标准();
      const 开 = await 拿能力("发动机.开对话");
      const 发 = await 拿能力("发动机.发一句话");
      const 关 = await 拿能力("发动机.关对话");
      if (!开 || !发) {
        await 记判结果(编号, "没判", "发动机没装，判不了");
        return;
      }

      const 对话编号 = `任务池-判紧急-${编号}`;
      let 开结果;
      try {
        开结果 = await 开({
          名字: "任务池-判紧急",
          开场提示词: 标准,
          对话编号,
          工具: [],
          ...(设置.判紧急模型 ? { 模型: 设置.判紧急模型 } : {}),
        });
      } catch (错误) {
        await 记判结果(编号, "没判", `开不了对话：${错误?.message ?? 错误}`);
        return;
      }

      const 实际编号 = 开结果?.对话编号 ?? 对话编号;
      const 等 = 造等事件({
        订阅,
        名: "对话.说完了",
        判断: (数据) => 数据?.对话编号 === 实际编号,
        毫秒: 设置.判紧急超时毫秒,
        说明: "等判紧急回话超时",
      });

      try {
        await 发({ 对话编号: 实际编号, 文字: 单.正文 });
      } catch (错误) {
        等.撤();
        await 记判结果(编号, "没判", `发不出去：${错误?.message ?? 错误}`);
        try {
          await 关?.({ 对话编号: 实际编号 });
        } catch {
          // 关不掉不影响判的结果。
        }
        return;
      }

      let 回复 = null;
      let 错 = null;
      try {
        回复 = await 等.承诺;
      } catch (错误) {
        错 = 错误;
      } finally {
        等.撤();
        try {
          await 关?.({ 对话编号: 实际编号 });
        } catch {
          // 关对话失败不影响判的结果。
        }
      }

      if (错 || !回复) {
        await 记判结果(编号, "没判", `没判出来：${错?.message ?? "没有回复"}`);
        return;
      }

      const 行们 = String(回复?.回复 ?? "")
        .split(/\r?\n/)
        .map((行) => 行.trim())
        .filter(Boolean);
      const 第一行 = 行们[0] ?? "";
      const 紧急 = 读紧急回答(第一行);
      const 理由 =
        紧急 === "没判"
          ? `回答看不懂：${第一行.slice(0, 80) || "（空）"}`
          : 行们[1] ?? "（没写）";
      await 记判结果(编号, 紧急, 理由);
      if (紧急 === "紧急" && 设置.进池就叫醒 === true) {
        void 紧急补一次(编号).catch(() => {});
      }
    } catch (错误) {
      await 记判结果(编号, "没判", `判紧急出错：${错误?.message ?? 错误}`);
    }
  }

  async function 记判结果(编号, 紧急, 理由) {
    let 单;
    try {
      单 = 读单(编号);
    } catch {
      return;
    }
    单.紧急 = 紧急;
    单.紧急理由 = 理由;
    写单(单);
  }

  /** 任务池.放：建一张单；判紧急在后台，不等它。 */
  async function 放(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    if (设置.开 !== true) return { 收了: false, 原因: "任务池没开" };

    // 额度用完就不收新单（交流那边也有一份同样的判断，两边各管各的）。
    if (设置.额度用完不收单 === true) {
      if (fs.existsSync(path.join(根, "data", "插件", "总钟", "余额停"))) {
        return { 收了: false, 原因: "额度用完，先停" };
      }
    }

    const 给谁 = 规整名字(输入.给谁);
    if (!给谁) throw new Error("任务池.放 要写「给谁」");
    if (!设置.哪些板块.includes(给谁)) {
      return { 收了: false, 原因: `${给谁} 不在任务池的板块名单里` };
    }

    const 警告 = [];
    let 正文 = String(输入.正文 ?? "").trim();
    // 没传「正文」才用四样拼；传了就照旧直接用，不检查、不拼。
    if (!正文) {
      const 四件 = [
        ["现象", "现象"],
        ["照哪做", "照哪做"],
        ["怎么验", "怎么验"],
        ["回一句", "回一句"],
      ];
      const 有值 = (键) => typeof 输入[键] === "string" && 输入[键].trim().length > 0;
      const 缺 = 四件.filter(([键]) => !有值(键)).map(([键]) => 键);
      if (缺.length > 0 && 设置.四件事不全 === "拒绝") {
        return {
          收了: false,
          被拒: true,
          原因: `派单缺：${缺.join("、")}；四件事要分开写，各一句`,
        };
      }
      正文 = 四件
        .map(([键, 标签]) => {
          const 值 = 有值(键) ? 输入[键].trim() : "";
          return `${标签}：${值 || (设置.四件事不全 === "提醒" ? "（没写）" : "")}`;
        })
        .join("\n");
      if (缺.length > 0 && 设置.四件事不全 === "提醒") {
        警告.push(`派单缺：${缺.join("、")}；缺的写了「（没写）」，照样收`);
      }

      const 字 = 数字数(正文);
      if (字 > 设置.派单上限字) {
        const 原因 = `正文 ${字} 字，超过 ${设置.派单上限字} 字上限；细节写进文件，消息里只放路径`;
        if (设置.超长 === "拒绝") {
          return { 收了: false, 被拒: true, 原因 };
        }
        if (设置.超长 === "提醒") 警告.push(原因);
      }
    }

    const 同一件事 = typeof 输入.同一件事 === "string" ? 输入.同一件事.trim() : "";
    // 同一件事的单子太多时按开关办；没传「同一件事」就不数，任何状态都算。
    if (同一件事 && 设置.同一件事超张数 !== "关") {
      const 已有 = 列({}).filter((项) => 项.同一件事 === 同一件事).length;
      if (已有 >= 设置.同一件事最多几张) {
        const 话 = `同一件事「${同一件事}」已经有 ${已有} 张单，最多建议 ${设置.同一件事最多几张} 张`;
        if (设置.同一件事超张数 === "拒绝") {
          return { 收了: false, 被拒: true, 原因: 话 };
        }
        警告.push(话);
      }
    }

    const 消息编号 = String(输入.消息编号 ?? "").trim();
    const 谁派的 = 规整名字(输入.谁派的) || "未知";
    const 时间 = new Date().toISOString();
    const 编号 = 取下个编号();

    const 单 = {
      编号,
      消息编号,
      谁派的,
      给谁,
      同一件事,
      时间,
      紧急: "没判",
      紧急理由: "",
      状态: "待领",
      谁在做: "",
      正文,
      备注行: [`${时间} · ${谁派的} · 待领 · 进池`],
    };
    写单(单);

    // 新单事件在判紧急、进池叫醒之前发；订阅方看到的「紧急」还没判，属于正常。
    广播新单(单);

    // 后台判：不 await，也不因为它出错挡住建单。
    if (设置.判紧急) {
      void 判紧急一张(编号).catch(() => {});
    }

    // 进池就叫醒：先在队列里攒一下，后台叫，不挡住建单。
    if (设置.进池就叫醒 === true) {
      排进队列(给谁, 编号);
    }

    const 结果 = {
      收了: true,
      编号,
      消息编号,
      文件: 相对路径(path.join(目录, `${编号}.md`)),
      状态: "待领",
    };
    if (警告.length > 0) 结果.警告 = 警告.join("；");
    return 结果;
  }

  /**
   * 任务池.列：按编号、给谁、状态筛单子。别的插件要单子内容就问这里，别自己解析文件。
   * 编号：只返回那一张（不带 .md）；找不到返回空数组。
   * 详细：true 时每项再多 正文、最后动静时间、备注们。
   */
  function 列(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    const 给谁 = 输入.给谁 ? 规整名字(输入.给谁) : "";
    const 状态 = typeof 输入.状态 === "string" ? 输入.状态.trim() : "";
    const 编号 = String(输入.编号 ?? "")
      .trim()
      .replace(/\.md$/u, "");
    const 详细 = 输入.详细 === true;

    const 结果 = [];
    for (const 文件 of 列文件()) {
      let 单;
      try {
        单 = 解析单(读文本(文件) ?? "");
      } catch {
        continue;
      }
      if (!单.编号) continue;
      if (编号 && 单.编号 !== 编号) continue;
      if (给谁 && 单.给谁 !== 给谁) continue;
      if (状态 && 单.状态 !== 状态) continue;
      const 项 = {
        编号: 单.编号,
        消息编号: 单.消息编号,
        谁派的: 单.谁派的,
        给谁: 单.给谁,
        同一件事: 单.同一件事,
        时间: 单.时间,
        时间北京: 北京时间(单.时间),
        紧急: 单.紧急,
        紧急理由: 单.紧急理由,
        状态: 单.状态,
        谁在做: 单.谁在做,
        摘要: 取摘要(单.正文),
        提醒次数: 单.提醒次数,
        上次提醒时间: 单.上次提醒时间,
        上次提醒时间北京: 北京时间(单.上次提醒时间),
        文件: 相对路径(文件),
      };
      if (详细) {
        项.正文 = 单.正文;
        项.最后动静时间 = 最后动静时间(单);
        项.最后动静时间北京 = 北京时间(项.最后动静时间);
        项.备注们 = [...单.备注行];
      }
      结果.push(项);
    }
    return 结果;
  }

  /** 改成完成/卡住/撤了时，替干活的板块给派单的人发回执。 */
  async function 发回执(单, 证据) {
    if (!单.消息编号) {
      // 新派的单没有消息编号：到了要回执的状态就直接通知派单的板块。
      if (
        设置.无消息编号直接通知 === true &&
        设置.哪些状态发回执.includes(单.状态)
      ) {
        return 直接通知派单人(单, 证据);
      }
      加备注(单.编号, "任务池", 单.状态, "没发回执：这张单没有消息编号");
      return { 发了: false, 原因: "没有消息编号" };
    }
    if (已销账(单.消息编号)) {
      加备注(单.编号, "任务池", 单.状态, "没发回执：这张单已经销账了");
      return { 发了: false, 原因: "已经销账了" };
    }

    const 发 = await 拿能力("交流.发");
    if (!发) {
      加备注(单.编号, "任务池", 单.状态, "没发回执：交流插件没装");
      return { 发了: false, 原因: "交流插件没装" };
    }

    try {
      const 结果 = await 发({
        对方: 单.谁派的,
        类型: "回执",
        回的是: 单.消息编号,
        调用者: { 名字: 单.给谁 },
        结论: 单.状态,
        证据: 证据 || "（没写）",
        放在哪: 相对路径(path.join(目录, `${单.编号}.md`)),
        还差什么: "（没写）",
      });
      const 成功 = 结果?.结果 === "已送达";
      const 说明 = 成功
        ? "回执已发"
        : `回执没发：${结果?.结果 ?? "没有结果"}`;
      加备注(单.编号, "任务池", 单.状态, 说明);
      return { 发了: 成功, 结果 };
    } catch (错误) {
      const 原因 = 错误?.message ?? String(错误);
      加备注(单.编号, "任务池", 单.状态, `回执没发：${原因}`);
      return { 发了: false, 原因 };
    }
  }

  /** 没有消息编号的单到了终态：直接给派单的板块主对话说一声。 */
  async function 直接通知派单人(单, 证据) {
    if (设置.通知方式 === "不发") {
      加备注(单.编号, "任务池", 单.状态, "没通知：通知方式是不发");
      return { 发了: false, 原因: "通知方式是不发" };
    }

    const 主对话 = await 主对话编号(单.谁派的);
    if (!主对话) {
      const 原因 = `找不到「${单.谁派的 || "未知"}」的主对话`;
      加备注(单.编号, "任务池", 单.状态, `没通知：${原因}`);
      return { 发了: false, 原因 };
    }

    const 发 = await 拿能力("发动机.发一句话");
    if (!发) {
      加备注(单.编号, "任务池", 单.状态, "没通知：发动机没装");
      return { 发了: false, 原因: "发动机没装" };
    }

    const 文字 = `任务池：${单.编号} ${单.状态}（${单.给谁}）：${
      证据 || "（没写）"
    }。单子在 ${相对路径(path.join(目录, `${单.编号}.md`))}`;
    try {
      await 发({ 对话编号: 主对话, 文字, 方式: 设置.通知方式 });
      加备注(单.编号, "任务池", 单.状态, "已通知派单人");
      return { 发了: true, 对话编号: 主对话, 方式: 设置.通知方式 };
    } catch (错误) {
      const 原因 = 错误?.message ?? String(错误);
      加备注(单.编号, "任务池", 单.状态, `没通知：${原因}`);
      return { 发了: false, 原因 };
    }
  }

  /** 建成新单后广播一下；发不出去也不能挡住放、判紧急、叫醒。 */
  function 广播新单(单) {
    if (设置.发新单事件 !== true) return;
    try {
      const 结果 = 发事件("任务池.新单", {
        编号: 单.编号,
        消息编号: 单.消息编号,
        谁派的: 单.谁派的,
        给谁: 单.给谁,
        同一件事: 单.同一件事,
        正文: 单.正文,
      });
      if (结果 && typeof 结果.then === "function") 结果.catch(() => {});
    } catch {
      // 事件发不出去不能挡住建单。
    }
  }

  /** 状态写完之后广播一下；发不出去也不能挡住改状态。 */
  function 发状态变了事件({ 编号, 旧状态, 单, 谁, 备注 }) {
    if (设置.发状态变了事件 !== true) return;
    try {
      发事件("任务池.状态变了", {
        编号,
        旧状态,
        状态: 单.状态,
        消息编号: 单.消息编号,
        谁派的: 单.谁派的,
        给谁: 单.给谁,
        同一件事: 单.同一件事,
        谁,
        备注,
      });
    } catch {
      // 事件发不出去不能挡住改。
    }
  }

  /**
   * 撤了真撤：从「给谁」的主对话排队里拿掉这张单的提醒；
   * 拿不掉但对方正在做这张单，就插一句叫停。
   * 返回 {从排队拿掉, 叫停了, 说明}；出错只写备注，不抛。
   */
  async function 真撤排队(单, 旧状态) {
    const 结果 = { 从排队拿掉: 0, 叫停了: false, 说明: "" };
    if (设置.撤了真撤 !== true) return null;

    try {
      const 对话编号 = await 主对话编号(单.给谁);
      if (!对话编号) {
        加备注(单.编号, "任务池", "撤了", "撤了，但找不到主对话");
        return { ...结果, 说明: "撤了，但找不到主对话" };
      }

      const 看 = await 拿能力("发动机.看排队");
      const 清 = await 拿能力("发动机.清排队");
      if (!看 || !清) {
        加备注(单.编号, "任务池", "撤了", "撤了，但发动机还不能看排队");
        return { ...结果, 说明: "撤了，但发动机还不能看排队" };
      }

      let 排队;
      try {
        排队 = await 看({ 对话编号 });
      } catch (错误) {
        const 原因 = `撤了，但看不了排队：${错误?.message ?? 错误}`;
        加备注(单.编号, "任务池", "撤了", 原因);
        return { ...结果, 说明: 原因 };
      }

      const 含编号 = (项) => typeof 项 === "string" && 项.includes(单.编号);
      const 插话们 = Array.isArray(排队?.插话) ? 排队.插话 : [];
      const 排队们 = Array.isArray(排队?.排队) ? 排队.排队 : [];
      const 要拿掉 = 插话们.filter(含编号).length + 排队们.filter(含编号).length;

      if (要拿掉 > 0) {
        const 留下 = [
          ...插话们.filter((项) => !含编号(项)),
          ...排队们.filter((项) => !含编号(项)),
        ];
        try {
          await 清({ 对话编号, 留下 });
        } catch (错误) {
          const 原因 = `撤了，但清排队没成：${错误?.message ?? 错误}`;
          加备注(单.编号, "任务池", "撤了", 原因);
          return { ...结果, 说明: 原因 };
        }
        const 说明 = `撤了：从排队拿掉 ${要拿掉} 条`;
        加备注(单.编号, "任务池", "撤了", 说明);
        return { ...结果, 从排队拿掉: 要拿掉, 说明 };
      }

      if (旧状态 === "在做" && 排队?.忙 === true) {
        const 发 = await 拿能力("发动机.发一句话");
        if (发) {
          try {
            await 发({
              对话编号,
              文字: `任务池 ${单.编号} 撤了，别做了。`,
              方式: "插话",
            });
            加备注(单.编号, "任务池", "撤了", "撤了：已叫停");
            return { ...结果, 叫停了: true, 说明: "撤了：已叫停" };
          } catch (错误) {
            const 原因 = `撤了，但插话没成：${错误?.message ?? 错误}`;
            加备注(单.编号, "任务池", "撤了", 原因);
            return { ...结果, 说明: 原因 };
          }
        }
        加备注(单.编号, "任务池", "撤了", "撤了，但发动机不能发一句话");
        return { ...结果, 说明: "撤了，但发动机不能发一句话" };
      }

      加备注(单.编号, "任务池", "撤了", "撤了：没什么要撤的");
      return { ...结果, 说明: "撤了：没什么要撤的" };
    } catch (错误) {
      const 原因 = `撤了，但真撤出错：${错误?.message ?? 错误}`;
      加备注(单.编号, "任务池", "撤了", 原因);
      return { ...结果, 说明: 原因 };
    }
  }

  /** 任务池.改：改状态、追加一行备注；该发回执就发。 */
  async function 改(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    const 编号 = String(输入.编号 ?? "")
      .trim()
      .replace(/\.md$/u, "");
    if (!编号) throw new Error("任务池.改 要写「编号」");

    const 单 = 读单(编号);
    const 状态输入 = typeof 输入.状态 === "string" ? 输入.状态.trim() : "";
    const 状态 = 状态输入 || "在做";
    if (!状态们.includes(状态)) {
      throw new Error(`状态只能是：${状态们.join(" / ")}`);
    }

    const 谁 = 规整名字(输入.谁 ?? 输入.调用者?.名字 ?? "");
    const 谁在做 = 谁 || "未知";
    const 备注 = typeof 输入.备注 === "string" ? 输入.备注.trim() : "";

    const 旧状态 = 单.状态;
    单.状态 = 状态;
    if (状态 === "在做" && 谁) 单.谁在做 = 谁;
    单.备注行.push(
      `${new Date().toISOString()} · ${谁在做} · ${状态} · ${备注 || "（没写）"}`,
    );
    写单(单);

    发状态变了事件({ 编号, 旧状态, 单, 谁: 谁在做, 备注 });

    // 只在「待领 / 在做」改成「撤了」这一刻做一次；已经是撤了再改不重复做。
    let 真撤 = null;
    if (状态 === "撤了" && (旧状态 === "待领" || 旧状态 === "在做")) {
      真撤 = await 真撤排队(单, 旧状态);
    }

    let 回执 = null;
    if (设置.自动回执 && 设置.哪些状态发回执.includes(状态)) {
      回执 = await 发回执(单, 备注);
    }

    return {
      编号,
      状态,
      谁在做: 单.谁在做,
      文件: 相对路径(path.join(目录, `${编号}.md`)),
      回执,
      ...(真撤 ? { 真撤 } : {}),
    };
  }

  /** 主对话编号；板块插件不在就按默认叫法猜。 */
  async function 主对话编号(板块) {
    const 找 = await 拿能力("板块.对话编号");
    if (!找) return `板块-${板块}`;
    try {
      const 结果 = await 找({ 名字: 板块 });
      const 编号 = typeof 结果?.对话编号 === "string" ? 结果.对话编号.trim() : "";
      return 编号 || null;
    } catch {
      return null;
    }
  }

  /** 这个板块正忙吗？能力不存在或报错就当「闲」。 */
  async function 板块忙不忙(对话编号) {
    try {
      const 看 = await 拿能力("发动机.看排队");
      if (!看) return false;
      const 结果 = await 看({ 对话编号 });
      return 结果?.忙 === true;
    } catch {
      return false;
    }
  }

  /**
   * 和空位提醒共用：同一批待领算「提醒过了」。
   * 只看待领编号——「在做」是随时会变的量，放进来会让同一批待领反复重发。
   */
  function 提醒键(待领) {
    return `${待领.map((项) => 项.编号).sort().join(",")}`;
  }

  /** 单张的写法；「提醒带什么」是全文就贴单子正文。 */
  function 单张文字(单) {
    const 内容 =
      设置.提醒带什么 === "全文"
        ? 取一句话(单.正文) || "（空）"
        : 取摘要(单.正文, 设置.摘要最长字);
    return `任务池来了新单 ${单.编号}（${单.紧急}）：${内容}。用 看任务池 / 领任务。`;
  }

  /** 多张的写法，和空位提醒一致。 */
  function 多张文字(待领, 在做) {
    const 紧急数 = 待领.filter((项) => 项.紧急 === "紧急").length;
    return `任务池有 ${待领.length} 张待领（紧急 ${紧急数} 张），你在做 ${在做} 张，最多 ${设置.同时干几个} 张。用 看任务池 / 领任务。`;
  }

  /**
   * 按池子现在的样子叫醒一个板块。
   * 模式：「进池」刚进单（闲着才叫，忙了看 忙时提醒方式）；「紧急」判出紧急再补一次；
   * 「兜底」等太久再催一次（闲忙都催，但同一批只催一次）。
   * 真发出去返回 true。
   */
  async function 叫醒板块(板块, { 这批 = [], 模式 = "进池" } = {}) {
    if (设置.进池就叫醒 !== true) return false;
    if (!设置.哪些板块.includes(板块)) return false;

    const 主对话 = await 主对话编号(板块);
    if (!主对话) return false;

    const 单们 = 列({ 给谁: 板块 });
    const 待领 = 单们.filter((项) => 项.状态 === "待领");
    if (待领.length === 0) return false;

    // 提醒闸门：到上限、或离上次提醒还不够久的不催；一张都催不了就不发。
    const 可提醒 = 能提醒的(待领);
    if (可提醒.length === 0) return false;

    const 在做 = 单们.filter((项) => 项.状态 === "在做").length;
    const 键 = 提醒键(待领);

    // 兜底同一批待领不重复催；闲着的板块前面提醒过也不再重复。
    if (模式 === "兜底" && 上次提醒.get(板块) === 键) return false;

    const 忙 = await 板块忙不忙(主对话);
    let 方式 = "";
    if (忙) {
      方式 = 模式 === "紧急" ? 设置.紧急忙时提醒方式 : 设置.忙时提醒方式;
      if (方式 === "不发") return false;
    } else {
      if (在做 >= 设置.同时干几个) return false;
      if (上次提醒.get(板块) === 键) return false;
    }

    const 新单们 = 这批.filter((编号) => 可提醒.some((项) => 项.编号 === 编号));
    let 文字;
    if (新单们.length === 1) {
      let 单;
      try {
        单 = 读单(新单们[0]);
      } catch {
        return false;
      }
      文字 = 单张文字(单);
    } else {
      文字 = 多张文字(待领, 在做);
    }

    const 发 = await 拿能力("发动机.发一句话");
    if (!发) return false;
    try {
      await 发({ 对话编号: 主对话, 文字, ...(方式 ? { 方式 } : {}) });
      上次提醒.set(板块, 键);
      const 来源说明 =
        模式 === "紧急" ? "紧急补一次" : 模式 === "兜底" ? "兜底" : "进池叫醒";
      for (const 项 of 可提醒) {
        try {
          记提醒(项.编号, "任务池", 来源说明);
        } catch {
          // 记账失败不影响这次提醒已经发出去。
        }
      }
      return true;
    } catch {
      // 发不出去就下次再说，不算提醒过。
      return false;
    }
  }

  /** 进池后先在队列里攒一会儿，同一个板块窗口内的几张合成一条。 */
  function 排进队列(板块, 编号) {
    if (设置.进池就叫醒 !== true) return;
    let 项 = 待提醒.get(板块);
    if (!项) {
      项 = { 编号们: [], 定时: null };
      待提醒.set(板块, 项);
    }
    项.编号们.push(编号);
    if (项.定时) return;
    项.定时 = setTimeout(() => {
      项.定时 = null;
      const 这批 = 项.编号们.splice(0);
      void 叫醒板块(板块, { 这批, 模式: "进池" }).catch(() => {});
    }, 设置.提醒合并毫秒);
    if (typeof 项.定时.unref === "function") 项.定时.unref();
  }

  /** 判出紧急：这张单还在待领，就再补一次（忙的话看 紧急忙时提醒方式）。 */
  async function 紧急补一次(编号) {
    let 单;
    try {
      单 = 读单(编号);
    } catch {
      return;
    }
    if (单.状态 !== "待领") return;
    await 叫醒板块(单.给谁, { 这批: [编号], 模式: "紧急" });
  }

  function 停兜底() {
    if (兜底定时器) {
      clearInterval(兜底定时器);
      兜底定时器 = null;
    }
  }

  /** 兜底：待领等太久了还没人领，就再叫一次；同一批待领只催一次。 */
  async function 兜底扫一遍(句柄) {
    if (已关 || 最近建的池 !== 句柄) {
      停兜底();
      return;
    }
    // 插件被卸掉了：能力表里已经没有「任务池.放」，把定时器清掉。
    try {
      await 取能力("任务池.放");
    } catch {
      停兜底();
      return;
    }
    if (设置.进池就叫醒 !== true || 设置.兜底提醒分钟 <= 0) {
      停兜底();
      return;
    }

    const 限 = Date.now() - 设置.兜底提醒分钟 * 60000;
    for (const 板块 of 设置.哪些板块) {
      const 单们 = 列({ 给谁: 板块 });
      const 待领 = 单们.filter((项) => 项.状态 === "待领");
      const 等太久 = 待领.some((项) => {
        const 时 = Date.parse(项.时间);
        return Number.isFinite(时) && 时 <= 限;
      });
      if (!等太久) continue;
      await 叫醒板块(板块, { 这批: 待领.map((项) => 项.编号), 模式: "兜底" });
    }
  }

  /** 关掉这个池子：清掉等合并的定时器和兜底定时器。 */
  function 关() {
    已关 = true;
    for (const 项 of 待提醒.values()) {
      if (项.定时) clearTimeout(项.定时);
      项.定时 = null;
      项.编号们.length = 0;
    }
    待提醒.clear();
    停兜底();
  }

  /** 一个板块说完一轮：池里有待领、它又没干满，就提醒一句；状态没变就不重复提醒。 */
  async function 空位提醒(数据 = {}) {
    if (设置.空位提醒 !== true) return;
    const 对话编号 = typeof 数据.对话编号 === "string" ? 数据.对话编号.trim() : "";
    if (!对话编号) return;

    for (const 板块 of 设置.哪些板块) {
      const 主对话 = await 主对话编号(板块);
      if (!主对话 || 主对话 !== 对话编号) continue;

      const 单们 = 列({ 给谁: 板块 });
      const 待领 = 单们.filter((项) => 项.状态 === "待领");
      const 在做 = 单们.filter((项) => 项.状态 === "在做").length;
      if (待领.length === 0) continue;
      if (在做 >= 设置.同时干几个) continue;

      // 提醒闸门：一张都催不了就不发，也不动「上次提醒」。
      const 可提醒 = 能提醒的(待领);
      if (可提醒.length === 0) continue;

      const 键 = 提醒键(待领);
      if (上次提醒.get(板块) === 键) continue;

      const 文字 = 多张文字(待领, 在做);
      const 发 = await 拿能力("发动机.发一句话");
      if (!发) continue;
      try {
        await 发({ 对话编号: 主对话, 文字 });
        上次提醒.set(板块, 键);
        for (const 项 of 可提醒) {
          try {
            记提醒(项.编号, "任务池", "空位提醒");
          } catch {
            // 记账失败不影响这次提醒已经发出去。
          }
        }
      } catch {
        // 发不出去就下次再说，不算提醒过。
      }
    }
  }

  if (typeof 订阅 === "function" && 设置.空位提醒) {
    订阅("对话.说完了", (数据) => {
      void 空位提醒(数据).catch(() => {});
    });
  }

  const 句柄 = {
    设置,
    目录,
    放,
    列,
    改,
    记提醒,
    空位提醒,
    关,
  };

  // 兜底：开了「进池就叫醒」、分钟数又大于 0 才起定时器；unref，不挡退出。
  if (设置.进池就叫醒 === true && 设置.兜底提醒分钟 > 0) {
    兜底定时器 = setInterval(() => {
      void 兜底扫一遍(句柄).catch(() => {});
    }, 设置.兜底检查间隔秒 * 1000);
    if (typeof 兜底定时器.unref === "function") 兜底定时器.unref();
  }
  最近建的池 = 句柄;
  return 句柄;
}
