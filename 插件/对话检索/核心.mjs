// 对话检索核心：只读关键词检索长对话历史。
// 只做「查」：不调模型、不建索引、不写任何文件、不改对话记录。
// 大文件流式按行读；文件按改动时间倒序扫，够条数就停（扫描上限可调）。
// **只查调用板块自己的对话**：别的板块的文件、归属不明的文件，一个字都不带出来（只给计数）。
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

// 默认值都在这儿，别写死在逻辑里（总宪法第 7 条：数字一律可调）。
export const 默认设置 = {
  开: true,
  默认条数: 20,
  条数上限: 50,
  摘录最多字: 200,
  上下文最多字: 80,
  扫描最多文件: 80,
  登记工具给板块: true,
  对话目录: "", // 空 = data/插件/发动机/对话
  归属判定最多读行: 40, // 认归属时最多往文件里读几行去找 preamble
  板块表: null, // null = 自动读 <项目根>/板块 下的目录名；也可以给一组名字（测试、换根时用）
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

const 补两位 = (数) => String(数).padStart(2, "0");

/** 文件名里的 UTC 时间戳，例如 2026-11-09T06-00-00-341Z_xxx.jsonl → Date（UTC）。解析不出就 null。 */
export function 文件名时间(名) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})(?:-(\d{3}))?Z?/.exec(名);
  if (!m) return null;
  const 时间 = new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5] ?? "000"}Z`);
  return Number.isNaN(时间.getTime()) ? null : 时间;
}

/** Date → 北京时间字符串 `YYYY-MM-DD HH:mm:ss`（UTC+8，不受本机时区影响）。 */
export function 北京时间(时间) {
  if (!(时间 instanceof Date) || Number.isNaN(时间.getTime())) return null;
  const t = new Date(时间.getTime() + 8 * 3600 * 1000);
  return (
    `${t.getUTCFullYear()}-${补两位(t.getUTCMonth() + 1)}-${补两位(t.getUTCDate())}` +
    ` ${补两位(t.getUTCHours())}:${补两位(t.getUTCMinutes())}:${补两位(t.getUTCSeconds())}`
  );
}

/** 是不是裸日期（只有 YYYY-MM-DD，没带时间）。 */
export function 是裸日期(值) {
  return typeof 值 === "string" && /^\d{4}-\d{2}-\d{2}$/.test(值.trim());
}

/**
 * 起止参数 → Date。带 Z 或时区的按原样；不带时区的当北京时间。
 * 端 === "止" 且是裸日期时，取「北京次日 00:00」：心里说「含 09 号」，得把 09 号一整天都收进来
 * （比较处对裸日期用严格的 `<`，所以次日 00:00 那一下不会被算进来）。起那头不传端，照旧。
 * 跟 检索/核心.mjs 的 764dd0e 同一套改法。
 */
export function 解析时刻(值, 端) {
  if (值 instanceof Date) return 值;
  if (typeof 值 !== "string" || !值.trim()) return null;
  const 文本 = 值.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(文本)) {
    const 直接 = new Date(文本);
    return Number.isNaN(直接.getTime()) ? null : 直接;
  }
  const 北京 = new Date(`${文本.replace(" ", "T")}Z`);
  if (Number.isNaN(北京.getTime())) return null;
  const 毫秒 = 北京.getTime() - 8 * 3600 * 1000;
  if (端 === "止" && 是裸日期(文本)) return new Date(毫秒 + 24 * 3600 * 1000);
  return new Date(毫秒);
}

function 合设置(配置) {
  const 源 = 是对象(配置) ? 配置 : {};
  const 段 = 是对象(源.对话检索) ? 源.对话检索 : {};
  const 合 = { ...默认设置, ...段 };
  for (const 键 of Object.keys(默认设置)) {
    if (Object.hasOwn(源, 键)) 合[键] = 源[键];
  }
  const 整数 = (值, 兜底, 下限, 上限) => {
    const 数 = Number(值);
    if (!Number.isFinite(数)) return 兜底;
    return Math.min(上限, Math.max(下限, Math.floor(数)));
  };
  合.条数上限 = 整数(合.条数上限, 默认设置.条数上限, 1, 10000);
  合.默认条数 = 整数(合.默认条数, 默认设置.默认条数, 1, 合.条数上限);
  合.摘录最多字 = 整数(合.摘录最多字, 默认设置.摘录最多字, 8, 100000);
  合.上下文最多字 = 整数(合.上下文最多字, 默认设置.上下文最多字, 8, 100000);
  合.扫描最多文件 = 整数(合.扫描最多文件, 默认设置.扫描最多文件, 1, 100000);
  合.归属判定最多读行 = 整数(合.归属判定最多读行, 默认设置.归属判定最多读行, 1, 10000);
  if (!Array.isArray(合.板块表)) 合.板块表 = null;
  if (typeof 合.开 !== "boolean") 合.开 = 默认设置.开;
  if (typeof 合.登记工具给板块 !== "boolean") 合.登记工具给板块 = 默认设置.登记工具给板块;
  if (typeof 合.对话目录 !== "string") 合.对话目录 = 默认设置.对话目录;
  return 合;
}

function 转义正则(文字) {
  return 文字.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 把一段话里出现的词都套上【】标出来。 */
function 标词(片段, 词们) {
  if (!片段) return 片段;
  const 式 = [...词们].sort((甲, 乙) => 乙.length - 甲.length).map(转义正则).join("|");
  if (!式) return 片段;
  return 片段.replace(new RegExp(式, "gi"), (命中的) => `【${命中的}】`);
}

/** 一条消息的正文块：只认 text / thinking，别的（toolCall、工具结果）跳过。 */
function 取块们(内容) {
  if (typeof 内容 === "string") return [{ 类型: "text", 文字: 内容 }];
  if (!Array.isArray(内容)) return [];
  const 块们 = [];
  for (const 块 of 内容) {
    if (!是对象(块)) continue;
    if (块.type === "text" && typeof 块.text === "string") 块们.push({ 类型: "text", 文字: 块.text });
    else if (块.type === "thinking" && typeof 块.thinking === "string") 块们.push({ 类型: "thinking", 文字: 块.thinking });
  }
  return 块们;
}

/** 摘录：从第一个命中位置附近开始截，最多 上限 个字（含【】标记），两头截断处补 …。 */
function 做摘录(文字, 词们, 上限, 首位) {
  const 前留 = Math.max(0, Math.min(首位, Math.floor(上限 / 4)));
  const 起点 = Math.max(0, 首位 - 前留);
  const 有前 = 起点 > 0;
  // 前后省略号最多占两个字，先把位置留出来，免得把【】或关键词截掉。
  let 预算 = 上限 - (有前 ? 1 : 0) - 1;
  if (预算 < 8) 预算 = Math.max(1, 上限);
  for (let 趟 = 0; 趟 < 8; 趟++) {
    const 片段 = 文字.slice(起点, 起点 + 预算);
    const 标 = 标词(片段, 词们);
    const 有后 = 起点 + 片段.length < 文字.length;
    const 全长 = (有前 ? 1 : 0) + 标.length + (有后 ? 1 : 0);
    if (全长 <= 上限) return `${有前 ? "…" : ""}${标}${有后 ? "…" : ""}`;
    预算 -= 全长 - 上限;
    if (预算 < 8) break;
  }
  // 极端情况（词太密、上限太小）：硬截到上限，保证长度不算超。
  const 片段 = 文字.slice(起点, 起点 + Math.max(1, 上限 - (有前 ? 1 : 0) - 1));
  const 有后 = 起点 + 片段.length < 文字.length;
  return `${有前 ? "…" : ""}${标词(片段, 词们)}${有后 ? "…" : ""}`.slice(0, 上限);
}

/** 上下文用的一条消息摘要（只看正文，不展开 thinking 的全文）。 */
function 摘要(消息, 上限) {
  if (!消息) return null;
  const 块 = 消息.块们.find((一) => 一.类型 === "text") ?? 消息.块们[0];
  const 原文 = 块 ? 块.文字.replace(/\s+/g, " ").trim() : "";
  const 摘录 = 原文.length > 上限 ? `${原文.slice(0, 上限)}…` : 原文;
  return { 时间: 消息.时间文本, 角色: 消息.角色, 摘录 };
}

/** 一行 JSON → 消息；不是 message 行、坏行都返回 null。 */
function 解析行(行, 文件时间, 文件名) {
  const 修剪 = 行.trim();
  if (!修剪) return null;
  let 项;
  try {
    项 = JSON.parse(修剪);
  } catch {
    return null;
  }
  if (!是对象(项) || 项.type !== "message" || !是对象(项.message)) return null;
  const 角色 = typeof 项.message.role === "string" ? 项.message.role : "";
  if (!角色) return null;
  const 行内 = typeof 项.timestamp === "string" ? 解析时刻(项.timestamp) : null;
  const 时间 = 行内 ?? 文件时间;
  return {
    角色,
    块们: 取块们(项.message.content),
    时间,
    时间文本: 北京时间(时间),
    文件时间: 文件名,
  };
}

/** 流式逐行读一个文件（大文件不许整个读进内存）。 */
async function* 逐行(文件) {
  const 流 = fs.createReadStream(文件, { encoding: "utf8" });
  const 接口 = readline.createInterface({ input: 流, crlfDelay: Infinity });
  try {
    for await (const 行 of 接口) yield 行;
  } finally {
    接口.close();
    流.destroy();
  }
}

/** 读 <项目根>/板块 下的目录名 → 板块表；读不到就 null（不校验成员）。 */
function 读板块表(根) {
  try {
    const 名们 = fs.readdirSync(path.join(根, "板块"), { withFileTypes: true });
    const 表 = new Set();
    for (const 项 of 名们) if (项.isDirectory()) 表.add(项.name);
    return 表.size ? 表 : null;
  } catch {
    return null;
  }
}

function 对得上(名, 板块表) {
  if (typeof 名 !== "string") return false;
  const 净 = 名.trim();
  if (!净) return false;
  if (!板块表) return true;
  if (typeof 板块表.has === "function") return 板块表.has(净);
  if (Array.isArray(板块表)) return 板块表.includes(净);
  return false;
}

/** 从对话编号认板块：`板块-锤子-2026…` / `锤子-帮手-143` → 锤子。认不出返回 null。 */
export function 从对话编号认板块(编号, 板块表 = null) {
  if (typeof 编号 !== "string" || !编号.trim()) return null;
  const 净 = 编号.trim().replace(/^板块-/, "");
  const 头 = 净.split("-")[0];
  return 对得上(头, 板块表) ? 头.trim() : null;
}

/** 从一段文字（preamble / 身份卡原文）里认板块名。认不出返回 null。 */
export function 从文本认板块(文本, 板块表 = null) {
  if (typeof 文本 !== "string" || !文本.trim()) return null;
  const 候选 = [];
  // 「你是 锤子 的分身」「你是 研究 的帮手」
  const 分身 = /你是\s*([^\s，,。、的]{1,12}?)\s*的(?:分身|帮手)/.exec(文本);
  if (分身) 候选.push(分身[1]);
  // 身份卡里的「- 名字：锤子」
  const 名字 = /(?:^|\n)\s*[-*]?\s*名字[：:]\s*([^\s，,。]{1,12})/.exec(文本);
  if (名字) 候选.push(名字[1]);
  for (const 名 of 候选) if (对得上(名, 板块表)) return 名.trim();
  return null;
}

/** 流式读文件开头的若干行，取第一条 message 的 preamble（没有就用 content 字符串）。 */
async function 读前言文字(文件, 最多行) {
  let 序号 = 0;
  try {
    for await (const 行 of 逐行(文件)) {
      序号 += 1;
      if (序号 > 最多行) break;
      let 项;
      try {
        项 = JSON.parse(行);
      } catch {
        continue;
      }
      if (!是对象(项) || 项.type !== "message" || !是对象(项.message)) continue;
      const 段 = 项.message.sections;
      if (是对象(段) && typeof 段.preamble === "string" && 段.preamble.trim()) return 段.preamble;
      if (typeof 项.message.content === "string" && 项.message.content.trim()) return 项.message.content;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * 判归属：这份记录文件是哪个板块的。认不出就是 null（不明）。
 * 优先级：
 *   一（主依据）上下文.归属表：发动机.列对话 给的「记录文件 → 对话编号」，取编号前缀（板块-锤子-… → 锤子）。
 *   二（兜底）文件里第一条 message 的 preamble：「你是 X 的分身 / 帮手」或身份卡「名字：X」。这是文本判定。
 *   三 都认不出 → null，调用方只记个数、不带内容。
 */
export async function 判归属(文件路径, 上下文 = {}) {
  const 文件名 = path.basename(文件路径);
  const 板块表 = 上下文.板块表 ?? null;

  const 归属表 = 上下文.归属表;
  if (归属表 && typeof 归属表.get === "function") {
    const 编号 = 归属表.get(文件名) ?? 归属表.get(文件路径);
    const 板 = 从对话编号认板块(编号, 板块表);
    if (板) return 板;
  }

  const 读前言 =
    typeof 上下文.读前言 === "function"
      ? 上下文.读前言
      : (文件) => 读前言文字(文件, 上下文.最多读行 ?? 默认设置.归属判定最多读行);
  const 文本 = await 读前言(文件路径, 文件名);
  return 从文本认板块(文本, 板块表);
}

/** 对话目录里的 jsonl，按改动时间倒序（新的先扫）。 */
function 列文件(目录) {
  let 名们;
  try {
    名们 = fs.readdirSync(目录);
  } catch {
    return [];
  }
  const 文件们 = [];
  for (const 名 of 名们) {
    if (!名.endsWith(".jsonl")) continue;
    const 绝对 = path.join(目录, 名);
    try {
      const 信息 = fs.statSync(绝对);
      if (!信息.isFile()) continue;
      文件们.push({ 名, 绝对, 改动: 信息.mtimeMs });
    } catch {
      continue;
    }
  }
  // 改动时间新的在前；改动时间一样时按名字倒序，保证顺序稳定。
  return 文件们.sort((甲, 乙) => 乙.改动 - 甲.改动 || (甲.名 < 乙.名 ? 1 : 甲.名 > 乙.名 ? -1 : 0));
}

export function 建对话检索({ 根, 配置, 钩子, 允许自报板块 = false } = {}) {
  const 设置 = 合设置(配置);
  const 项目根 = 根 ? path.resolve(根) : process.cwd();
  const 板块表 = 设置.板块表 ? new Set(设置.板块表) : 读板块表(项目根);
  // 钩子（测试用）：每读一个文件就记一笔，用来看「开关关掉时真的一个文件都没扫」。
  const 记一笔 = (种类, 文件) => {
    try {
      if (钩子 && typeof 钩子.读了一个文件 === "function") 钩子.读了一个文件({ 种类, 文件 });
    } catch {
      // 钩子自己报错不影响检索。
    }
  };
  const 目录 = 设置.对话目录
    ? path.isAbsolute(设置.对话目录)
      ? 设置.对话目录
      : path.join(项目根, 设置.对话目录)
    : path.join(项目根, "data", "插件", "发动机", "对话");

  /**
   * 调用方板块：**只信「调用者」**（发动机自动带上，模型改不了）。
   * 认不出就拒绝，绝不回退用入参的 板块（否则飞书/手机那种认不出板块的会话，
   * 只要在参数里写 板块: "研究" 就能查别人的记录）。
   * 返回 { 板块, 来源 } 或 { 拒: 理由 }。
   * 「完全没有调用者」这条路默认关着：只有建档时显式传 `允许自报板块: true` 才认入参，
   * 那时结果里带 来源: "入参"（说明这条没经过身份认证）。这条只给核心层测试用；
   * 线上能力层（index.js）根本没有这条路，没调用者直接拒。
   */
  function 定板块(入) {
    const 调用者 = 是对象(入.调用者) ? 入.调用者 : null;
    const 声明 = typeof 入.板块 === "string" ? 入.板块.trim() : "";

    if (调用者) {
      const 认 =
        从对话编号认板块(调用者.对话编号, 板块表) ?? 从对话编号认板块(调用者.名字, 板块表);
      if (认 && 声明 && 声明 !== 认) {
        return { 拒: `声明板块与调用身份不一致：入参说「${声明}」，调用身份是「${认}」` };
      }
      if (认) return { 板块: 认, 来源: "调用者" };
      // 有调用者但认不出（飞书、手机、未知会话）：直接拒，绝不回退用入参的板块。
      const 给的 = [调用者.对话编号, 调用者.名字].filter((一) => typeof 一 === "string" && 一.trim());
      return {
        拒: `这个会话认不出属于哪个板块（${给的.length ? 给的.join(" / ") : "调用者没给对话编号和名字"}），不能查`,
      };
    }

    // 完全没有调用者：默认一律拒（想自报板块，建档时必须显式 允许自报板块: true）。
    if (允许自报板块 !== true) {
      return {
        拒: "没有调用者：这个能力只能从对话里调（要带调用者），不能自报板块",
      };
    }

    // 开了 允许自报板块（只有测试用）：只接受入参的板块，而且它得是 板块表 里认得出的板块。
    if (!声明) {
      throw new Error("板块 必填：调用方板块名（在对话里调时由发动机的「调用者」自动带上，不用自己填）");
    }
    if (!对得上(声明, 板块表)) {
      return { 拒: `板块 认不出来：${声明}（没有调用者时，入参的板块必须在 板块/ 目录里存在）` };
    }
    return { 板块: 声明, 来源: "入参" };
  }

  async function 查(参数 = {}) {
    const 入 = 是对象(参数) ? 参数 : {};

    // 设置里的「开」关掉：直接拒，一个文件都不扫。
    if (设置.开 === false) {
      return {
        命中条数: 0,
        扫描文件数: 0,
        结果: [],
        关着: true,
        说明: "检索关着（设置里的「开」是 false），一个文件都没扫",
      };
    }

    const 定的 = 定板块(入);
    // 身份不成立：一个文件都不许扫，直接拒。
    if (定的.拒) {
      return {
        命中条数: 0,
        扫描文件数: 0,
        结果: [],
        拒绝: true,
        说明: 定的.拒,
      };
    }
    const 板块 = 定的.板块;
    const 身份来源 = 定的.来源;

    // 关键词：字符串，或字符串数组（数组要全都出现）。
    // 字符串还要再看一眼是不是「被序列化过的数组」：上层（发动机的 换成英文参数）只把中文参数名换成 a1…a5、
    // 不解析值，所以传进来的数组会变成 '["甲","乙"]' 这样的字符串——不还原就会拿这十几个字面字符去全文找。
    // 规则：以 [ 开头且能 JSON.parse 成数组 → 还原成多词（元素一律 String().trim()）；
    //       解析失败或不是数组（例如单个词「[坑]」）→ 照旧当字面串；整体成空就不还原，交给下面按「必填」报错。
    let 词们;
    if (typeof 入.关键词 === "string") {
      const 原文 = 入.关键词.trim();
      let 解 = null;
      let 是数组 = false;
      if (原文.startsWith("[")) {
        try {
          解 = JSON.parse(原文);
          是数组 = Array.isArray(解);
        } catch {
          // 不是 JSON：照旧当字面串。
        }
      }
      词们 = 是数组 ? 解.map((一) => String(一 ?? "").trim()) : [原文];
    } else if (Array.isArray(入.关键词)) 词们 = 入.关键词.map((一) => String(一 ?? "").trim());
    else 词们 = [];
    词们 = 词们.filter(Boolean);
    if (词们.length === 0) throw new Error("关键词 必填：一个词，或者一组词（都要出现）");
    const 小词们 = 词们.map((词) => 词.toLowerCase());

    let 条数 = 入.条数 === undefined || 入.条数 === null ? 设置.默认条数 : Number(入.条数);
    if (!Number.isFinite(条数) || 条数 < 1 || !Number.isInteger(条数)) throw new Error("条数 要是正整数");
    条数 = Math.min(条数, 设置.条数上限);
    if (入.条数 !== undefined && Number(入.条数) > 设置.条数上限) {
      // 走设置的上限，不报错——对外只说回了几条。
    }

    let 角色 = null;
    if (入.角色 !== undefined && 入.角色 !== null && 入.角色 !== "") {
      if (入.角色 !== "user" && 入.角色 !== "assistant") {
        throw new Error("角色 只能是 user 或 assistant");
      }
      角色 = 入.角色;
    }

    const 最早 = 入.最早 === undefined || 入.最早 === null ? null : 解析时刻(入.最早);
    const 最晚 = 入.最晚 === undefined || 入.最晚 === null ? null : 解析时刻(入.最晚, "止");
    // 裸日期的「最晚」已挪到次日 00:00，比较要用严格的小于，不然次日 00:00:00.000 那一下会串天。
    const 最晚用严格小于 = 是裸日期(入.最晚);
    if (入.最早 && !最早) throw new Error("最早 认不出来，写 2026-11-09 或 ISO 时间");
    if (入.最晚 && !最晚) throw new Error("最晚 认不出来，写 2026-11-09 或 ISO 时间");

    const 结果 = [];
    const 文件们 = 列文件(目录).slice(0, 设置.扫描最多文件);
    let 扫了几个文件 = 0;
    let 别的板块跳过 = 0;
    let 归属不明文件数 = 0;
    const 归属表 = 入.归属表 && typeof 入.归属表.get === "function" ? 入.归属表 : null;

    for (const 文件 of 文件们) {
      if (结果.length >= 条数) break;

      // 先认归属：不是本板块的、认不出的，一个字节也不带出来。
      const 归属 = await 判归属(文件.绝对, {
        归属表,
        板块表,
        最多读行: 设置.归属判定最多读行,
        读前言: async (路径) => {
          记一笔("前言", 路径);
          return 读前言文字(路径, 设置.归属判定最多读行);
        },
      });
      if (!归属) {
        归属不明文件数 += 1;
        continue;
      }
      if (归属 !== 板块) {
        别的板块跳过 += 1;
        continue;
      }

      扫了几个文件 += 1;
      记一笔("正文", 文件.绝对);
      const 文件时间 = 文件名时间(文件.名);
      let 上一条 = null;
      let 待填 = []; // 已经命中、等着后面那条消息当「下一条」的条目

      for await (const 行 of 逐行(文件.绝对)) {
        const 消息 = 解析行(行, 文件时间, 文件.名);
        if (!消息) continue;

        // 先给前面命中的条目补「下一条」。
        for (const 条 of 待填) {
          if (!条.上下文[1]) 条.上下文[1] = 摘要(消息, 设置.上下文最多字);
        }
        待填 = 待填.filter((条) => !条.上下文[1]);

        // 角色：默认只看 user / assistant；指定角色就只留那一个。
        if (角色 ? 消息.角色 === 角色 : 消息.角色 === "user" || 消息.角色 === "assistant") {
          const 时间合格 =
            消息.时间 instanceof Date &&
            !Number.isNaN(消息.时间.getTime()) &&
            (!最早 || 消息.时间.getTime() >= 最早.getTime()) &&
            (!最晚 ||
              (最晚用严格小于
                ? 消息.时间.getTime() < 最晚.getTime()
                : 消息.时间.getTime() <= 最晚.getTime()));

          if (时间合格) {
            for (const 块 of 消息.块们) {
              // 空白先压平：算命中位置、截摘录都用同一份文字，否则位置会错位、摘录里看不到关键词。
              const 正文 = 块.文字.replace(/\s+/g, " ");
              const 低 = 正文.toLowerCase();
              let 首位 = -1;
              let 全中 = true;
              for (const 词 of 小词们) {
                const 位置 = 低.indexOf(词);
                if (位置 < 0) {
                  全中 = false;
                  break;
                }
                if (首位 < 0 || 位置 < 首位) 首位 = 位置;
              }
              if (!全中) continue;

              const 条 = {
                对话编号: 文件.名.replace(/\.jsonl$/, ""),
                文件名: 文件.名,
                时间: 消息.时间文本,
                角色: 消息.角色,
                块类型: 块.类型,
                摘录: 做摘录(正文, 词们, 设置.摘录最多字, 首位),
                上下文: [摘要(上一条, 设置.上下文最多字), null],
              };
              结果.push(条);
              待填.push(条);
              break; // 一条消息只回一条（先命中的那个块）
            }
          }
        }

        上一条 = 消息;

        // 够条数、也没有条目还在等「下一条」，就不用再读了。
        if (结果.length >= 条数 && 待填.length === 0) break;
      }

      if (结果.length >= 条数 && 待填.length === 0) break;
    }

    const 结果们 = 结果.slice(0, 条数);
    return {
      命中条数: 结果们.length,
      扫描文件数: 扫了几个文件,
      结果: 结果们.map((条) => ({
        ...条,
        上下文: 条.上下文.map((一) => 一 ?? null),
      })),
      别的板块跳过,
      归属不明: {
        文件数: 归属不明文件数,
        已跳过: true,
        说明: `归属不明 ${归属不明文件数} 个文件已跳过`,
      },
      // 身份是怎么定的："调用者" = 发动机认证过的调用身份；"入参" = 没有调用者，只认了入参（脚本/测试直调）。
      来源: 身份来源,
    };
  }

  return { 查, 设置, 目录, 板块表, 判归属: (文件, 上下文 = {}) => 判归属(文件, { 归属表: null, 板块表, ...上下文 }) };
}
