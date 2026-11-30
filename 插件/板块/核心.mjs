// 板块管家：扫 板块/，给每个板块起一条常驻对话，管宪法指纹和改动台账。
// 不 import 别的插件的代码；发动机、身份、内核都按能力名字说话。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const 归档文件夹名 = "_归档";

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

function 写文本(路径, 文本) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 文本, "utf8");
}

function 写json(路径, 东西) {
  写文本(路径, `${JSON.stringify(东西, null, 2)}\n`);
}

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「板块」字段可以覆盖。
 *  技能清单那几个开关的默认值只在 默认设置.json 里，这里用 技能兜底 接住没读到的情况。 */
export const 默认设置 = {
  默认基础工具: ["read", "write", "edit", "bash", "grep", "find", "ls"],
  刷新防抖毫秒: 120,
  定时刷新毫秒: 1000,
  换会话交接最旧分钟: 5,
  交接上限字节: 4096,
  开场文件夹: true,
  // 开场加一段【主人最近在意】：从 共享/主人画像.md 的「三、你现在在意什么」摘一段。
  // 开关和字数都可调（总宪法第 7 条）。
  开场带最近在意: true,
  画像摘录最多字: 120,
  共用开场目录: "开场",
  板块开场目录: "开场",
  跳过下划线开头: true,
  单个开场文件上限字: 4000,
  开场总上限字: 12000,
  每轮重读开场: true,
  // 开场常驻记忆（任务 0064）：画像节、纠正汇总、§五 最近 N 条。数字都可调，不写死；
  // 正式默认在 默认设置.json 的「开场」里，这里只放兜底（见 常驻兜底）。
  开场: {
    常驻画像节: true,
    常驻纠正汇总: true,
    常驻最多字数: 4000,
    "§五最近条数": 3,
    "§五最多字数": 2000,
  },
};

/** 技能清单的兜底默认；正式默认在 默认设置.json。 */
const 技能兜底 = {
  开场带技能清单: true,
  技能目录: "技能",
  清单带共用技能: true,
  清单带板块技能: true,
  清单带插件说明: true,
  共用技能目录: "技能",
  技能清单最多几条: 30,
  每条说明最多几个字: 200,
};

function 取正文字(值, 兜底) {
  return typeof 值 === "string" && 值.trim() ? 值.trim() : 兜底;
}

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`板块的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) {
    throw new Error("板块的 默认设置.json 得是一个 JSON 对象");
  }
  return 内容;
}

/** 常驻记忆的兜底默认；正式默认在 默认设置.json 的「开场」里。 */
const 常驻兜底 = {
  "§五最近条数": 3,
  "§五最多字数": 2000,
  常驻画像节: true,
  常驻纠正汇总: true,
  常驻最多字数: 4000,
};

/** 默认设置 + 本机配置（ctx.配置.板块）覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 结果 = { ...默认 };
  if (覆盖 && typeof 覆盖 === "object" && !Array.isArray(覆盖)) {
    for (const [键, 值] of Object.entries(覆盖)) {
      if (值 !== undefined) 结果[键] = 值;
    }
  }

  const 工具 = Array.isArray(结果.默认基础工具)
    ? 结果.默认基础工具
        .filter((名) => typeof 名 === "string" && 名.trim())
        .map((名) => 名.trim())
    : [];
  // 「开场」是对象，局部配置一覆盖不能把没写的项丢了。
  const 常驻源 = 结果.开场 && typeof 结果.开场 === "object" && !Array.isArray(结果.开场) ? 结果.开场 : {};
  const 常驻默认源 =
    默认.开场 && typeof 默认.开场 === "object" && !Array.isArray(默认.开场) ? 默认.开场 : 常驻兜底;
  // 0 是合法的「关掉」，所以条数取非负整数，别让 0 被兜底顶掉。
  const 取非负整数 = (值, 兜底) => {
    const 数 = Number(值);
    return Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 兜底;
  };
  const 取开关原样 = (值, 兜底) => (typeof 值 === "boolean" ? 值 : 兜底);
  const 开场 = {
    "§五最近条数": 取非负整数(
      常驻源["§五最近条数"],
      取非负整数(常驻默认源["§五最近条数"], 常驻兜底["§五最近条数"]),
    ),
    "§五最多字数": 取正整数(
      常驻源["§五最多字数"],
      取正整数(常驻默认源["§五最多字数"], 常驻兜底["§五最多字数"]),
    ),
    常驻画像节: 取开关原样(
      常驻源.常驻画像节,
      取开关原样(常驻默认源.常驻画像节, 常驻兜底.常驻画像节),
    ),
    常驻纠正汇总: 取开关原样(
      常驻源.常驻纠正汇总,
      取开关原样(常驻默认源.常驻纠正汇总, 常驻兜底.常驻纠正汇总),
    ),
    常驻最多字数: 取正整数(
      常驻源.常驻最多字数,
      取正整数(常驻默认源.常驻最多字数, 常驻兜底.常驻最多字数),
    ),
  };

  return {
    ...结果,
    开场,
    默认基础工具: 工具.length > 0 ? [...new Set(工具)] : [...默认.默认基础工具],
    刷新防抖毫秒: 取正整数(结果.刷新防抖毫秒, 默认.刷新防抖毫秒),
    定时刷新毫秒: 取正整数(结果.定时刷新毫秒, 默认.定时刷新毫秒),
    换会话交接最旧分钟: 取正整数(结果.换会话交接最旧分钟, 默认.换会话交接最旧分钟),
    交接上限字节: 取正整数(结果.交接上限字节, 默认.交接上限字节),
    开场文件夹: 结果.开场文件夹 !== false,
    开场带最近在意: 结果.开场带最近在意 !== false,
    画像摘录最多字: 取正整数(结果.画像摘录最多字, 默认.画像摘录最多字 ?? 120),
    共用开场目录: 取正文字(结果.共用开场目录, 默认.共用开场目录),
    板块开场目录: 取正文字(结果.板块开场目录, 默认.板块开场目录),
    跳过下划线开头: 结果.跳过下划线开头 !== false,
    单个开场文件上限字: 取正整数(结果.单个开场文件上限字, 默认.单个开场文件上限字),
    开场总上限字: 取正整数(结果.开场总上限字, 默认.开场总上限字),
    每轮重读开场: 结果.每轮重读开场 !== false,
  };
}

/** 配置里的「专属插件」可能是名字，也可能是 {名字} 对象。 */
function 专属插件名字(配置) {
  if (!Array.isArray(配置?.专属插件)) return [];
  return 配置.专属插件
    .map((项) => (typeof 项 === "string" ? 项 : 项 && typeof 项 === "object" ? 项.名字 : null))
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
}

/** 开对话要装的工具：配置里的基础工具 + 全部公共登记工具 + 本板块专属插件登记的工具。 */
async function 取要装的工具(板块配置, 拿能力, 默认工具) {
  const 配置的工具 = Array.isArray(板块配置.工具)
    ? 板块配置.工具.filter((名) => typeof 名 === "string" && 名.trim()).map((名) => 名.trim())
    : 默认工具;

  const 工具 = [...配置的工具];
  const 列 = await 拿能力("发动机.工具列表");
  if (列) {
    const 专属 = 专属插件名字(板块配置);
    let 登记们 = [];
    try {
      登记们 = await 列();
    } catch {
      登记们 = [];
    }
    for (const 项 of Array.isArray(登记们) ? 登记们 : []) {
      if (!项 || typeof 项.工具名 !== "string" || !项.工具名.trim()) continue;
      if (项.类型 === "公共" || (项.类型 === "专属" && 专属.includes(项.来源插件))) {
        工具.push(项.工具名.trim());
      }
    }
  }
  return [...new Set(工具)];
}

/** 运行数据里存项目相对路径，换机器搬走也能用；外面的路径原样留着。 */
function 转项目相对(根, 文件) {
  if (typeof 文件 !== "string" || !文件.trim()) return null;
  const 绝对 = path.isAbsolute(文件) ? path.normalize(文件) : path.resolve(根, 文件);
  const 相对 = path.relative(根, 绝对);
  if (!相对 || 相对.startsWith("..") || path.isAbsolute(相对)) return 文件;
  return 相对.split(path.sep).join("/");
}

/** 宪法内容指纹：sha256，前缀写清楚算法，方便人看。 */
export function 算指纹(文本) {
  return `sha256:${crypto.createHash("sha256").update(String(文本 ?? ""), "utf8").digest("hex")}`;
}

/** 列 板块/ 下的板块文件夹；跳过 _归档、隐藏文件夹和文件。 */
export function 列板块目录(根) {
  const 板块根 = path.join(根, "板块");
  let 项们;
  try {
    项们 = fs.readdirSync(板块根, { withFileTypes: true });
  } catch {
    return [];
  }
  return 项们
    .filter(
      (项) =>
        项.isDirectory() &&
        项.name !== 归档文件夹名 &&
        !项.name.startsWith("_") &&
        !项.name.startsWith("."),
    )
    .map((项) => path.join(板块根, 项.name))
    .sort((甲, 乙) => path.basename(甲).localeCompare(path.basename(乙), "zh"));
}

export function 读板块配置(板块目录) {
  const 配置 = 读json(path.join(板块目录, "配置.json"));
  if (!配置 || typeof 配置 !== "object" || Array.isArray(配置)) return {};
  return 配置;
}

export function 取板块名字(板块目录, 配置 = 读板块配置(板块目录)) {
  if (typeof 配置.名字 === "string" && 配置.名字.trim()) return 配置.名字.trim();
  return path.basename(板块目录);
}

/** 读 .对话.json；兼容直接写字符串和写成对象两种。 */
export function 读对话文件(板块目录) {
  const 内容 = 读json(path.join(板块目录, ".对话.json"));
  if (typeof 内容 === "string" && 内容.trim()) return { 对话编号: 内容.trim(), 记录文件: null };
  if (内容 && typeof 内容 === "object" && !Array.isArray(内容)) {
    const 编号键 = ["对话编号", "编号"].find(
      (键) => typeof 内容[键] === "string" && 内容[键].trim(),
    );
    const 记录 =
      typeof 内容.记录文件 === "string" && 内容.记录文件.trim() ? 内容.记录文件.trim() : null;
    return { 对话编号: 编号键 ? 内容[编号键].trim() : null, 记录文件: 记录 };
  }
  return { 对话编号: null, 记录文件: null };
}

export function 写对话文件(板块目录, { 对话编号, 记录文件 = null }) {
  if (typeof 对话编号 !== "string" || !对话编号.trim()) {
    throw new Error("写 .对话.json 需要一个非空的对话编号");
  }
  写json(path.join(板块目录, ".对话.json"), {
    对话编号: 对话编号.trim(),
    记录文件: 记录文件 ?? null,
  });
}

/** 从 Markdown 里取一节的内容（不含节标题），到同级或更高级标题为止。 */
export function 取节(文本, 关键字们) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 关键字 = (Array.isArray(关键字们) ? 关键字们 : [关键字们]).filter(Boolean);
  if (关键字.length === 0) return "";

  const 行们 = 文本.split(/\r?\n/);
  let 开始 = -1;
  let 级别 = 0;
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+(.*?)\s*$/.exec(行们[序]);
    if (!匹配) continue;
    if (关键字.some((词) => 匹配[2].includes(词))) {
      开始 = 序;
      级别 = 匹配[1].length;
      break;
    }
  }
  if (开始 < 0) return "";

  let 结尾 = 行们.length;
  for (let 序 = 开始 + 1; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+/.exec(行们[序]);
    if (匹配 && 匹配[1].length <= 级别) {
      结尾 = 序;
      break;
    }
  }
  return 行们.slice(开始 + 1, 结尾).join("\n").trim();
}

/** 板块配置里的模型：支持对象和「提供方 / 型号」字符串。 */
export function 取模型(配置) {
  const 模型 = 配置?.模型;
  if (模型 && typeof 模型 === "object" && !Array.isArray(模型)) {
    const 提供方 = typeof 模型.提供方 === "string" ? 模型.提供方.trim() : "";
    const 型号 = typeof 模型.型号 === "string" ? 模型.型号.trim() : "";
    if (提供方 || 型号) {
      const 结果 = {};
      if (提供方) 结果.提供方 = 提供方;
      if (型号) 结果.型号 = 型号;
      return 结果;
    }
    return null;
  }
  if (typeof 模型 === "string" && 模型.trim()) {
    const 部分 = 模型.split(/\s*\/\s*/).filter((项) => 项.trim());
    if (部分.length >= 2) return { 提供方: 部分[0].trim(), 型号: 部分.slice(1).join("/").trim() };
    return { 提供方: 部分[0]?.trim() };
  }
  return null;
}

/** 列一个开场文件夹里的 .md，按文件名排序；下划线开头的按开关跳过。 */
export function 列开场文件(目录, 跳过下划线 = true) {
  let 项们;
  try {
    项们 = fs.readdirSync(目录, { withFileTypes: true });
  } catch {
    return [];
  }
  return 项们
    .filter((项) => 项.isFile() && 项.name.toLowerCase().endsWith(".md"))
    .filter((项) => !(跳过下划线 && 项.name.startsWith("_")))
    .map((项) => 项.name)
    .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

function 原文位置(根, 文件) {
  const 相对 = path.relative(根, 文件);
  if (!相对 || 相对.startsWith("..") || path.isAbsolute(相对)) return 文件;
  return 相对.split(path.sep).join("/");
}

/**
 * 读 开场/ 和 板块目录/开场/ 里的 .md，拼成开场里的几节。
 * 单个文件超上限就截断；加起来超总上限，后面的只留一行说明。
 */
export function 造开场段落(根, 板块目录, 设置 = 默认设置) {
  const 配置 = 合设置(默认设置, 设置);
  if (!配置.开场文件夹) return [];

  const 目录们 = [
    path.join(根, 配置.共用开场目录),
    path.join(板块目录, 配置.板块开场目录),
  ];
  const 结果 = [];
  let 已用 = 0;

  for (const 目录 of 目录们) {
    for (const 文件名 of 列开场文件(目录, 配置.跳过下划线开头)) {
      const 文件 = path.join(目录, 文件名);
      const 原文 = 读文本(文件);
      if (原文 === null) continue;
      const 内容 = 原文.trim();
      if (!内容) continue;

      let 用 = 内容;
      if (用.length > 配置.单个开场文件上限字) {
        用 = `${用.slice(0, 配置.单个开场文件上限字)}\n（后面截掉了，原文见 ${原文位置(根, 文件)}）`;
      }
      if (已用 + 用.length > 配置.开场总上限字) {
        结果.push(`（${文件名} 没放进来：超过总上限）`);
        continue;
      }
      已用 += 用.length;
      结果.push(`【开场 · ${文件名}】\n${用}`);
    }
  }
  return 结果;
}

/** 技能文件开头用 --- 包着的头；没有就返回空头和全文。 */
function 拆技能头(文本) {
  const 行们 = String(文本 ?? "").split(/\r?\n/);
  if (行们[0]?.trim() !== "---") return { 头: {}, 正文行们: 行们 };
  let 结尾 = -1;
  for (let 序 = 1; 序 < 行们.length; 序++) {
    if (行们[序].trim() === "---") {
      结尾 = 序;
      break;
    }
  }
  if (结尾 < 0) return { 头: {}, 正文行们: 行们 };
  const 头 = {};
  const 头行们 = 行们.slice(1, 结尾);
  for (let 序 = 0; 序 < 头行们.length; 序++) {
    // 只认顶格的键；缩进的行是上一个键的续行或子项。
    const 匹配 = /^([A-Za-z0-9_-]+)\s*[:：]\s*(.*)$/.exec(头行们[序]);
    if (!匹配) continue;
    let 值 = 匹配[2].trim();
    // 多行写法（description: > 或 |，或者冒号后面空着）：把下面缩进的行接起来。
    if (/^[>|][+-]?$/.test(值) || 值 === "") {
      const 续 = [];
      while (序 + 1 < 头行们.length && /^\s+\S/.test(头行们[序 + 1])) {
        续.push(头行们[++序].trim());
      }
      值 = 续.join(" ");
    }
    值 = 值.replace(/^(["'])(.*)\1$/, "$2");
    头[匹配[1].toLowerCase()] = 值;
  }
  return { 头, 正文行们: 行们.slice(结尾 + 1) };
}

/** 从技能正文里取名字和说明：头里有就用头的，没有就用第一个 # 标题和它下面第一行正文。 */
function 取技能信息(文本, 兜底名) {
  const { 头, 正文行们 } = 拆技能头(文本);
  let 名字 = typeof 头.name === "string" ? 头.name.trim() : "";
  let 说明 = typeof 头.description === "string" ? 头.description.trim() : "";

  const 标题序 = 正文行们.findIndex((行) => /^#{1,6}\s+/.test(行.trim()));
  if (!名字 && 标题序 >= 0) {
    名字 = 正文行们[标题序]
      .trim()
      .replace(/^#{1,6}\s+/, "")
      .replace(/（[^）]*）/g, "")
      .replace(/\([^)]*\)/g, "")
      .trim();
  }
  if (!说明 && 标题序 >= 0) {
    for (const 行 of 正文行们.slice(标题序 + 1)) {
      const 干净 = 行.trim();
      if (!干净 || 干净 === "---" || /^#{1,6}\s+/.test(干净)) continue;
      说明 = 干净;
      break;
    }
  }
  if (!名字) 名字 = 兜底名;
  return { 名字, 说明 };
}

/** 只读 板块目录/<技能目录>/：直接放着的 .md，和子文件夹里的 SKILL.md（一个子文件夹算一条）。 */
function 列技能文件(技能目录) {
  let 项们;
  try {
    项们 = fs.readdirSync(技能目录, { withFileTypes: true });
  } catch {
    return [];
  }
  const 结果 = [];
  for (const 项 of 项们) {
    if (项.name.startsWith("_") || 项.name.startsWith(".")) continue;
    if (项.isFile() && 项.name.toLowerCase().endsWith(".md")) {
      结果.push({ 排序键: 项.name, 文件: path.join(技能目录, 项.name), 兜底名: 项.name.replace(/\.md$/i, "") });
      continue;
    }
    if (!项.isDirectory()) continue;
    const 技能文件 = path.join(技能目录, 项.name, "SKILL.md");
    if (fs.existsSync(技能文件)) {
      结果.push({ 排序键: 项.name, 文件: 技能文件, 兜底名: 项.name });
    }
  }
  return 结果.sort((甲, 乙) => 甲.排序键.localeCompare(乙.排序键, "zh"));
}

/** 介绍超长时，从最后一个句子边界（。；？. 空格）切开再补「…」；找不到边界才硬切。 */
const 介绍边界 = new Set(["。", "；", "？", ".", " "]);

function 截介绍(一句, 说明上限) {
  if (一句.length <= 说明上限) return 一句;
  const 头 = 一句.slice(0, 说明上限);
  let 切点 = -1;
  for (let 序号 = 头.length - 1; 序号 > 0; 序号 -= 1) {
    if (介绍边界.has(头[序号])) {
      切点 = 序号;
      break;
    }
  }
  if (切点 <= 0) return `${头}…`;
  // 切在空格上时，前一个字后面挂着的逗号、冒号不该留到「…」前面。
  const 尾 = 头.slice(0, 切点 + 1).trimEnd().replace(/[，,、：:]+$/u, "");
  return `${尾}…`;
}

/** 把一条技能排成一行：名字、一句话说明、文件在哪。 */
function 排技能行(根, 文件, 名字, 说明, 说明上限) {
  // SKILL.md 的 description 可能是多行的（> 折叠），压成一行再截，不然会断成两截。
  const 一句 = 截介绍(String(说明 ?? "").replace(/\s+/g, " ").trim(), 说明上限);
  const 位置 = 原文位置(根, 文件);
  return 一句 ? `- ${名字}：${一句} → ${位置}` : `- ${名字} → ${位置}`;
}

/** 一个技能文件夹里的全部技能，排好序、排成条目：名字留着去重，行尾标上来源。 */
function 列技能条目(根, 技能目录, 说明上限, 来源) {
  const 条目们 = [];
  for (const 项 of 列技能文件(技能目录)) {
    const 原文 = 读文本(项.文件);
    if (原文 === null) continue;
    const { 名字, 说明 } = 取技能信息(原文, 项.兜底名);
    条目们.push({ 名字, 行: `${排技能行(根, 项.文件, 名字, 说明, 说明上限)}（${来源}）` });
  }
  return 条目们;
}

/**
 * 这个板块装了哪些插件：所有 plugin.json 里类型是「公共」的，加上 配置.json 里「专属插件」列的。
 * 只读文件，不 import 别的插件。
 */
function 列装了插件(根, 板块目录) {
  const 专属 = 专属插件名字(读板块配置(板块目录));
  let 项们;
  try {
    项们 = fs.readdirSync(path.join(根, "插件"), { withFileTypes: true });
  } catch {
    return [];
  }
  const 结果 = [];
  for (const 项 of 项们) {
    if (!项.isDirectory() || 项.name.startsWith("_") || 项.name.startsWith(".")) continue;
    const 信息 = 读json(path.join(根, "插件", 项.name, "plugin.json"));
    if (!信息 || typeof 信息 !== "object" || Array.isArray(信息)) continue;
    const 名字 = typeof 信息.名字 === "string" && 信息.名字.trim() ? 信息.名字.trim() : 项.name;
    const 装了 = 信息.类型 === "公共" || 专属.includes(名字) || 专属.includes(项.name);
    if (!装了) continue;
    const 文件 = path.join(根, "插件", 项.name, "使用说明.md");
    if (!fs.existsSync(文件)) continue;
    结果.push({ 文件, 文件夹: 项.name, 插件名: 名字 });
  }
  return 结果.sort((甲, 乙) => 甲.文件夹.localeCompare(乙.文件夹, "zh"));
}

/** 插件使用说明排成条目：名字取头里的 name，没有就用「<插件名>怎么用」，行尾标来源。 */
function 列插件说明条目(根, 板块目录, 说明上限, 来源) {
  const 条目们 = [];
  for (const 项 of 列装了插件(根, 板块目录)) {
    const 原文 = 读文本(项.文件);
    if (原文 === null) continue;
    const { 头 } = 拆技能头(原文);
    const 名字 =
      typeof 头.name === "string" && 头.name.trim() ? 头.name.trim() : `${项.插件名}怎么用`;
    const { 说明 } = 取技能信息(原文, 名字);
    条目们.push({ 名字, 行: `${排技能行(根, 项.文件, 名字, 说明, 说明上限)}（${来源}）` });
  }
  return 条目们;
}

/**
 * 造开场里的「我会的技能」清单：一条一行，名字、什么时候用、文件在哪。
 * 三种来源按顺序拼：共用技能、本板块技能、装了的插件的使用说明；三种合计同一个上限。
 * 同名技能只留先出来的那条，行尾标上是哪来的（共用 / 板块 / 插件）。
 * 没有技能、或者开关关掉，就返回空字符串。只读文件，不碰别的板块和个人目录。
 */
export function 造技能清单(根, 板块目录, 设置 = 默认设置) {
  const 合过 = 合设置(默认设置, 设置);
  if (合过.开场带技能清单 === false) return "";

  const 技能目录名 = 取正文字(合过.技能目录, 技能兜底.技能目录);
  const 共用目录名 = 取正文字(合过.共用技能目录, 技能兜底.共用技能目录);
  const 最多 = 取正整数(合过.技能清单最多几条, 技能兜底.技能清单最多几条);
  const 说明上限 = 取正整数(合过.每条说明最多几个字, 技能兜底.每条说明最多几个字);

  const 条目们 = [];
  // 1. 项目根的共用技能，所有板块都列。
  if (合过.清单带共用技能 !== false) {
    条目们.push(...列技能条目(根, path.join(根, 共用目录名), 说明上限, "共用"));
  }
  // 2. 本板块自己的技能。
  if (合过.清单带板块技能 !== false) {
    条目们.push(...列技能条目(根, path.join(板块目录, 技能目录名), 说明上限, "板块"));
  }
  // 3. 这个板块装了的插件的使用说明。
  if (合过.清单带插件说明 !== false) {
    条目们.push(...列插件说明条目(根, 板块目录, 说明上限, "插件"));
  }
  if (条目们.length === 0) return "";

  // 同名技能只留先出来的那条（共用在前、板块次之、插件最后）。去重要在 slice 之前，不然上限被重复项吃掉。
  const 见过 = new Set();
  const 去重后 = [];
  for (const 项 of 条目们) {
    if (见过.has(项.名字)) continue;
    见过.add(项.名字);
    去重后.push(项.行);
  }

  const 行们 = ["【我会的技能】", ...去重后.slice(0, 最多)];
  if (去重后.length > 最多) {
    行们.push(`（还有 ${去重后.length - 最多} 个没列，见 ${技能目录名}/ 文件夹）`);
  }
  行们.push("碰上这类活，先用 read 读那份技能的全文再动手。");
  return 行们.join("\n");
}

/** 按「字数」（看字符，不按字节）截，返回截过的文本和有没有截。 */
function 按字数截(文本, 上限) {
  const 字们 = Array.from(String(文本 ?? ""));
  if (字们.length <= 上限) return { 文本: String(文本 ?? ""), 截了: false };
  return { 文本: 字们.slice(0, 上限).join(""), 截了: true };
}

/**
 * 从 私有记忆 的「§五」里取最近的几条决策：一条 = 以「- YYYY-MM-DD」开头的行，
 * 连同它下面的续行（到下一个这样的行为止）。按日期降序；同一天的取文件里靠后的
 * （追加决策是往尾部加的）。条数给 0 就不取。
 */
export function 取最近决策条目(私有记忆, 条数) {
  const 要几条 = Number(条数);
  if (!Number.isFinite(要几条) || 要几条 <= 0) return [];
  const 节 = 取节(私有记忆, ["§五"]);
  if (!节) return [];

  const 条目们 = [];
  let 当前 = null;
  for (const 行 of 节.split(/\r?\n/)) {
    const 标记 = /^-\s+(\d{4}-\d{2}-\d{2})/.exec(行);
    if (标记) {
      if (当前) 条目们.push(当前);
      当前 = { 日期: 标记[1], 序: 条目们.length, 行们: [行.trimEnd()] };
      continue;
    }
    if (!当前) continue;
    if (行.trim() === "") continue;
    当前.行们.push(行.trimEnd());
  }
  if (当前) 条目们.push(当前);

  return 条目们
    .sort((甲, 乙) => (甲.日期 === 乙.日期 ? 乙.序 - 甲.序 : 甲.日期 < 乙.日期 ? 1 : -1))
    .slice(0, Math.floor(要几条))
    .map((项) => 项.行们.join("\n"));
}

/** 从 共享/主人画像.md 取「二、你要我怎么干活」这一节全文；文件或这节没有就返回空串。 */
export function 取常驻画像节(根) {
  const 画像 = 读文本(path.join(根, "共享", "主人画像.md"));
  if (!画像) return "";
  return 取节(画像, ["你要我怎么干活"]).trim();
}

/** 去 Markdown 标记（小标题、列表符、加粗、反引号），把多行压成一段。 */
function 压成一段(文本) {
  const 块们 = [];
  for (const 原行 of String(文本 ?? "").split(/\r?\n/)) {
    const 行 = 原行.trim();
    if (!行) continue;
    // 小标题只留内容，不留标题本身。
    if (/^#{1,6}\s+/.test(行)) continue;
    const 干净 = 行
      .replace(/^[-*+]\s+/, "")
      .replace(/\*\*/g, "")
      .replace(/`/g, "")
      .trim();
    if (干净) 块们.push(干净);
  }
  return 块们.join(" ").replace(/\s+/g, " ").trim();
}

/**
 * 取 共享/主人画像.md 的「三、你现在在意什么」一节，压成一段，最多 设置.画像摘录最多字 个字。
 * 文件没有、没这节、节为空、开关关掉 → 返回空串（开场不出现这一段，也不报错）。
 */
export function 取最近在意段(根, 设置 = 默认设置) {
  const 合过 = 合设置(默认设置, 设置);
  if (合过.开场带最近在意 === false) return "";
  const 画像 = 读文本(path.join(根, "共享", "主人画像.md"));
  if (!画像) return "";
  const 节 = 取节(画像, ["你现在在意什么"]);
  if (!节.trim()) return "";
  const 段 = 压成一段(节);
  if (!段) return "";

  const 上限 = 合过.画像摘录最多字;
  const 字们 = Array.from(段);
  if (字们.length <= 上限) return 段;
  // 截断时留一个「…」占位，总数照样不超过上限。
  return `${字们.slice(0, Math.max(0, 上限 - 1)).join("").trimEnd()}…`;
}

/** 取这个板块最新一份 纠正记录-YYYY-MM.md 里的「汇总（按类）」表；没有就返回空串。 */
export function 取常驻纠正汇总(板块目录) {
  const 记忆目录 = path.join(板块目录, "记忆");
  let 项们;
  try {
    项们 = fs.readdirSync(记忆目录, { withFileTypes: true });
  } catch {
    return "";
  }
  const 文件名们 = 项们
    .filter((项) => 项.isFile() && /^纠正记录-\d{4}-\d{2}\.md$/.test(项.name))
    .map((项) => 项.name)
    .sort();
  for (let 序 = 文件名们.length - 1; 序 >= 0; 序--) {
    const 文本 = 读文本(path.join(记忆目录, 文件名们[序]));
    if (!文本) continue;
    const 表 = 取节(文本, ["汇总（按类）", "汇总"]).trim();
    if (表) return 表;
  }
  return "";
}

/**
 * 开场里常驻的几节（任务 0064）：画像节、纠正汇总、§五 最近 N 条。
 * 顺序固定：画像节 → 纠正汇总 → §五（§〇 当前交接夹在纠正汇总和 §五 中间，由调用方插）。
 * 字数上限只算这三样；超了先砍 §五 整节，再砍画像节末尾。
 */
function 造常驻记忆段(根, 板块目录, 私有记忆, 设置) {
  const 常驻 = 设置.开场 ?? 常驻兜底;
  const 画像原文 = 常驻.常驻画像节 === false ? "" : 取常驻画像节(根);
  const 纠正原文 = 常驻.常驻纠正汇总 === false ? "" : 取常驻纠正汇总(板块目录);

  let 画像段 = 画像原文 ? `【你要我怎么干活】\n${画像原文}` : "";
  const 纠正段 = 纠正原文 ? `【我被纠正过什么】\n${纠正原文}` : "";

  let 五段 = "";
  const 条目们 = 取最近决策条目(私有记忆, 常驻["§五最近条数"]);
  if (条目们.length > 0) {
    const 限 = 按字数截(条目们.join("\n\n"), 常驻["§五最多字数"]);
    五段 = `【§五 最近 ${条目们.length} 条】\n${限.文本}`;
    if (限.截了) 五段 += "\n（后面还有，去读私有记忆 §五）";
  }

  const 字数 = (文本) => Array.from(文本).length;
  const 上限 = 常驻.常驻最多字数;
  if (字数(画像段) + 字数(纠正段) + 字数(五段) > 上限) {
    // 先砍 §五 最近 N 条。
    五段 = "";
  }
  const 剩给画像 = 上限 - 字数(纠正段);
  if (画像段 && 字数(画像段) > 剩给画像) {
    // 再砍画像节末尾；纠正汇总和 §〇 交接不动（它们短、且是干活要用的）。
    const 尾巴 = "\n（后面还有，去读原文件）";
    const 截 = 按字数截(画像段, Math.max(0, 剩给画像 - 字数(尾巴)));
    画像段 = 截.文本 + 尾巴;
  }

  return { 画像段, 纠正段, 五段 };
}

/**
 * 开场只注入这几样：身份卡、名片、总宪法、开场文件、技能清单、板块宪法、核心职责、
 * 常驻记忆（画像节、纠正汇总、§五 最近 N 条）、§〇 当前交接（标题带字节数）。
 * 别的记忆（§一、§二、归档）一律不塞进来。
 */
export function 造开场提示词(根, 板块目录, 设置 = 默认设置) {
  const 身份卡 = 读文本(path.join(板块目录, "身份卡.md")) ?? "（身份卡还没生成）";
  const 名片 = 读文本(path.join(板块目录, "名片.md")) ?? "（名片还没写）";
  const 总宪法 = 读文本(path.join(根, "宪法", "总宪法.md")) ?? "（总宪法还没建）";
  const 板块宪法 = 读文本(path.join(板块目录, "宪法.md")) ?? "（板块宪法还没写）";
  const 私有记忆 = 读文本(path.join(板块目录, "记忆", "私有记忆.md")) ?? "";
  const 核心职责 = 取节(私有记忆, "核心职责") || "（还没写核心职责）";
  const 交接 =
    取节(私有记忆, ["§〇 当前交接", "§〇", "当前交接"]) || "（还没有交接）";

  const 开场块 = [];
  for (const 一节 of 造开场段落(根, 板块目录, 设置)) {
    开场块.push(一节, "");
  }
  const 技能段 = 造技能清单(根, 板块目录, 设置);
  if (技能段) 开场块.push(技能段, "");

  // 任务 0067：【主人最近在意】放在【我会的技能】之后、【板块宪法】之前。
  const 在意段 = 取最近在意段(根, 设置);
  if (在意段) 开场块.push(`【主人最近在意】\n${在意段}`, "");

  const 合过 = 合设置(默认设置, 设置);
  const 常驻 = 造常驻记忆段(根, 板块目录, 私有记忆, 合过);
  const 交接字节 = Buffer.byteLength(交接, "utf8");

  return [
    "【身份卡】",
    身份卡.trim(),
    "",
    "【名片】",
    名片.trim(),
    "",
    "【总宪法】",
    总宪法.trim(),
    "",
    ...开场块,
    "【板块宪法】",
    板块宪法.trim(),
    "",
    "【核心职责】",
    核心职责,
    "",
    ...(常驻.画像段 ? [常驻.画像段, ""] : []),
    ...(常驻.纠正段 ? [常驻.纠正段, ""] : []),
    `【§〇 当前交接（${交接字节}/${合过.交接上限字节} 字节）】`,
    交接,
    "",
    ...(常驻.五段 ? [常驻.五段, ""] : []),
  ].join("\n");
}

/**
 * 建一个板块管家。
 * 取能力：async (能力名) => 函数，跟内核 ctx.取能力 一样。
 * 发事件：ctx.发事件。
 */
export function 建板块管家({ 根, 配置 = {}, 取能力, 发事件, 日志 } = {}) {
  if (!根) throw new Error("板块管家需要项目根");
  if (typeof 取能力 !== "function") throw new Error("板块管家需要取能力");
  if (typeof 发事件 !== "function") throw new Error("板块管家需要发事件");

  const 设置 = 合设置(默认设置, 配置);
  const 板块根 = path.join(根, "板块");
  const 数据目录 = path.join(根, "data", "插件", "板块");
  const 指纹路径 = path.join(数据目录, "宪法指纹.json");
  const 台账路径 = path.join(根, "共享", "台账", "宪法改动.jsonl");
  const 日志路径 = path.join(数据目录, "运行.jsonl");

  let 指纹表 = 读json(指纹路径);
  if (!指纹表 || typeof 指纹表 !== "object" || Array.isArray(指纹表)) 指纹表 = {};

  // 文件夹绝对路径 → {名字, 对话编号, 记录文件, 状态, 错误}
  const 板块表 = new Map();

  let 定时器 = null;
  let 监听器 = null;
  let 防抖 = null;
  let 已清理 = false;
  let 正在刷新 = null;
  let 要再刷 = false;

  function 记日志(级别, 消息, 数据) {
    const 行 = { 时间: new Date().toISOString(), 级别, 消息: String(消息) };
    if (数据 !== undefined) 行.数据 = 数据;
    try {
      fs.mkdirSync(path.dirname(日志路径), { recursive: true });
      fs.appendFileSync(日志路径, `${JSON.stringify(行)}\n`, "utf8");
    } catch {
      // 记日志失败不影响正事。
    }
    日志?.写?.(级别, 消息, 数据);
  }

  async function 拿能力(名) {
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  /** 内核.看状态 里已经装的 + 这个根里默认开的公共插件（启动有先后，别的插件可能还没轮到）。 */
  async function 取插件清单() {
    const 结果 = new Map();
    const 看状态 = await 拿能力("内核.看状态");
    if (看状态) {
      try {
        const 状态 = await 看状态();
        for (const 项 of Array.isArray(状态?.插件) ? 状态.插件 : []) {
          if (项 && typeof 项.名字 === "string" && 项.名字.trim()) {
            结果.set(项.名字.trim(), {
              名字: 项.名字.trim(),
              类型: typeof 项.类型 === "string" ? 项.类型 : "未知",
            });
          }
        }
      } catch {
        // 看状态失败就只靠下面扫到的公共插件。
      }
    }

    let 插件文件夹们 = [];
    try {
      插件文件夹们 = fs.readdirSync(path.join(根, "插件"), { withFileTypes: true });
    } catch {
      插件文件夹们 = [];
    }
    for (const 项 of 插件文件夹们) {
      if (!项.isDirectory()) continue;
      const 信息 = 读json(path.join(根, "插件", 项.name, "plugin.json"));
      if (!信息 || 信息.类型 !== "公共" || 信息.默认开 === false) continue;
      const 名字 = typeof 信息.名字 === "string" && 信息.名字.trim() ? 信息.名字.trim() : 项.name;
      if (!结果.has(名字)) 结果.set(名字, { 名字, 类型: "公共" });
    }

    return [...结果.values()].sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
  }

  async function 重新生成身份(板块目录, 对话编号) {
    const 生成 = await 拿能力("身份.生成");
    if (!生成) {
      记日志("警告", "身份插件没装，身份卡和画像这次没重新生成", { 板块目录 });
      return false;
    }
    const 插件清单 = await 取插件清单();
    const 结果 = await 生成({ 板块目录, 插件清单, 对话编号 });
    if (!结果 || typeof 结果.身份卡 !== "string" || typeof 结果.板块画像 !== "string") {
      throw new Error("身份.生成 没返回身份卡和板块画像文本");
    }
    写文本(path.join(板块目录, "身份卡.md"), 结果.身份卡);
    写文本(path.join(板块目录, "板块画像.md"), 结果.板块画像);
    return true;
  }

  async function 关对话(记录) {
    if (!记录?.对话编号) return;
    const 关 = await 拿能力("发动机.关对话");
    if (!关) return;
    try {
      await 关({ 对话编号: 记录.对话编号 });
    } catch (错误) {
      记日志("警告", `关对话「${记录.对话编号}」没关成`, { 错误: 错误?.message ?? String(错误) });
    }
  }

  async function 启动对话(板块目录, 名字, 对话文件) {
    const 对话编号 = 对话文件.对话编号 || `板块-${名字}`;
    await 重新生成身份(板块目录, 对话编号);

    const 开 = await 拿能力("发动机.开对话");
    if (!开) throw new Error("发动机插件没装，开不了常驻对话");

    const 开场提示词 = 造开场提示词(根, 板块目录, 设置);
    const 板块配置 = 读板块配置(板块目录);
    const 模型 = 取模型(板块配置);
    const 思考 =
      typeof 板块配置.思考 === "string" && 板块配置.思考.trim()
        ? 板块配置.思考.trim()
        : "";
    const 工具 = await 取要装的工具(板块配置, 拿能力, 设置.默认基础工具);
    const 参数 = {
      名字: `板块-${名字}`,
      开场提示词,
      对话编号,
      工具,
    };
    if (对话文件.记录文件) 参数.记录文件 = 对话文件.记录文件;
    if (模型) 参数.模型 = 模型;
    if (思考) 参数.思考 = 思考;
    // 每一轮开始前重新读一遍 开场/，改完下一轮就生效；关掉就还是开会话时读一次。
    if (设置.每轮重读开场) {
      参数.每轮重读能力 = "板块.开场提示词";
      参数.每轮重读参数 = { 名字 };
    }

    const 结果 = await 开(参数);
    const 实际编号 = 结果?.对话编号 ?? 对话编号;
    const 记录文件 = 转项目相对(根, 结果?.记录文件 ?? 对话文件.记录文件 ?? null);
    写对话文件(板块目录, { 对话编号: 实际编号, 记录文件 });
    return { 对话编号: 实际编号, 记录文件, 工具 };
  }

  function 追台账(行) {
    try {
      fs.mkdirSync(path.dirname(台账路径), { recursive: true });
      fs.appendFileSync(台账路径, `${JSON.stringify(行)}\n`, "utf8");
    } catch (错误) {
      记日志("错误", "宪法改动台账没写进去", { 错误: 错误?.message ?? String(错误) });
    }
  }

  function 报宪法改动(名字, 文件夹, 改前, 改后) {
    const 时间 = new Date().toISOString();
    const 数据 = { 板块: 名字, 文件夹, 时间, 改前, 改后 };
    try {
      发事件("宪法.板块改了", 数据);
    } catch (错误) {
      记日志("错误", "「宪法.板块改了」事件没发出去", { 错误: 错误?.message ?? String(错误) });
    }
    追台账({ 时间, 板块: 名字, 文件夹, 谁: `板块-${名字}`, 改前, 改后 });
    记日志("信息", `板块「${名字}」的宪法改了`, { 改前, 改后 });
  }

  async function 刷一遍() {
    if (已清理) return;
    // 板块/ 如果是启动后才建出来的，下一次扫的时候把监听补上。
    if (!监听器) 开监听();
    const 目录们 = 列板块目录(根);
    const 现有 = new Set(目录们);
    const 新指纹表 = { ...指纹表 };

    for (const 板块目录 of 目录们) {
      const 文件夹 = path.basename(板块目录);
      const 名字 = 取板块名字(板块目录);
      const 对话文件 = 读对话文件(板块目录);
      const 想要编号 = 对话文件.对话编号 || `板块-${名字}`;
      const 记录 = 板块表.get(板块目录);

      if (记录 && 记录.对话编号 === 想要编号 && 记录.状态 === "在") {
        // 对话已经开着：顺手把对话记录文件的新位置写回 .对话.json。
        let 对方忙 = false;
        const 看 = await 拿能力("发动机.看对话");
        if (看) {
          try {
            const 信息 = await 看({ 对话编号: 记录.对话编号 });
            对方忙 = Boolean(信息?.忙);
            const 新记录文件 = 转项目相对(根, 信息?.记录文件);
            if (新记录文件 && 新记录文件 !== 对话文件.记录文件) {
              写对话文件(板块目录, { 对话编号: 记录.对话编号, 记录文件: 新记录文件 });
              记录.记录文件 = 新记录文件;
            }
          } catch (错误) {
            记日志("警告", `看对话「${记录.对话编号}」失败`, { 错误: 错误?.message ?? String(错误) });
          }
        }

        // 公共工具可能比板块晚装上来：工具一变，等这轮干完就把对话重开，带上新工具。
        let 工具变了 = false;
        if (记录.工具 !== undefined) {
          try {
            const 想要工具 = await 取要装的工具(
              读板块配置(板块目录),
              拿能力,
              设置.默认基础工具,
            );
            if (JSON.stringify(想要工具) !== JSON.stringify(记录.工具)) 工具变了 = true;
          } catch {
            // 取不到工具列表就下次再试，不打断正在跑的对话。
          }
        }

        if (工具变了 && !对方忙) {
          await 关对话(记录);
          try {
            const 结果 = await 启动对话(板块目录, 名字, 对话文件);
            板块表.set(板块目录, {
              名字,
              对话编号: 结果.对话编号,
              记录文件: 结果.记录文件,
              工具: 结果.工具,
              状态: "在",
            });
            记日志("信息", `板块「${名字}」的工具变了，常驻对话已重开`, {
              对话编号: 结果.对话编号,
              工具: 结果.工具,
            });
          } catch (错误) {
            板块表.set(板块目录, {
              名字,
              对话编号: null,
              记录文件: null,
              状态: "对话没起来",
              错误: 错误?.message ?? String(错误),
            });
            记日志("错误", `板块「${名字}」换工具后对话没起来`, {
              错误: 错误?.message ?? String(错误),
            });
          }
        }
      } else {
        if (记录) await 关对话(记录);
        try {
          const 结果 = await 启动对话(板块目录, 名字, 对话文件);
          板块表.set(板块目录, {
            名字,
            对话编号: 结果.对话编号,
            记录文件: 结果.记录文件,
            工具: 结果.工具,
            状态: "在",
          });
          记日志("信息", `板块「${名字}」的常驻对话起好了`, { 对话编号: 结果.对话编号 });
        } catch (错误) {
          板块表.set(板块目录, {
            名字,
            对话编号: null,
            记录文件: null,
            工具: undefined,
            状态: "对话没起来",
            错误: 错误?.message ?? String(错误),
          });
          记日志("错误", `板块「${名字}」的常驻对话没起来`, {
            错误: 错误?.message ?? String(错误),
          });
        }
      }

      const 宪法 = 读文本(path.join(板块目录, "宪法.md")) ?? "";
      const 现在 = 算指纹(宪法);
      const 改前 = 指纹表[文件夹];
      if (typeof 改前 === "string" && 改前 !== 现在) {
        报宪法改动(名字, 文件夹, 改前, 现在);
      }
      if (改前 !== 现在) 新指纹表[文件夹] = 现在;
    }

    for (const [板块目录, 记录] of [...板块表]) {
      if (现有.has(板块目录)) continue;
      await 关对话(记录);
      板块表.delete(板块目录);
      记日志("信息", `板块「${记录.名字}」不在 板块/ 里了，常驻对话已关（记录文件没删）`);
    }

    if (JSON.stringify(新指纹表) !== JSON.stringify(指纹表)) {
      指纹表 = 新指纹表;
      写json(指纹路径, 指纹表);
    }
  }

  async function 刷新() {
    if (已清理) return;
    if (正在刷新) {
      要再刷 = true;
      return 正在刷新;
    }
    正在刷新 = (async () => {
      do {
        要再刷 = false;
        await 刷一遍();
      } while (要再刷 && !已清理);
    })();
    try {
      await 正在刷新;
    } finally {
      正在刷新 = null;
    }
  }

  function 安排刷新() {
    if (已清理) return;
    if (防抖) clearTimeout(防抖);
    防抖 = setTimeout(() => {
      防抖 = null;
      void 刷新().catch((错误) => {
        记日志("错误", "监听触发的刷新失败", { 错误: 错误?.message ?? String(错误) });
      });
    }, 设置.刷新防抖毫秒);
    if (typeof 防抖.unref === "function") 防抖.unref();
  }

  function 开监听() {
    if (监听器 || !fs.existsSync(板块根)) return;
    try {
      监听器 = fs.watch(板块根, { recursive: true }, 安排刷新);
      监听器.on("error", (错误) => {
        记日志("警告", "板块文件夹监听出错，后面靠定时扫", {
          错误: 错误?.message ?? String(错误),
        });
        try {
          监听器?.close();
        } catch {
          // 已经坏了就算了。
        }
        监听器 = null;
      });
    } catch (错误) {
      记日志("警告", "板块文件夹监听开不了，后面靠定时扫", {
        错误: 错误?.message ?? String(错误),
      });
      监听器 = null;
    }
  }

  async function 找(参数 = {}) {
    const 名字参数 =
      typeof 参数 === "string" ? 参数 : 参数.名字 ?? 参数.板块 ?? 参数.文件夹;
    const 按编号 = typeof 参数 === "object" && 参数 ? 参数.对话编号 : null;
    if (!名字参数 && !按编号) throw new Error("板块.找 要写明名字或对话编号");

    await 刷新();
    for (const [板块目录, 记录] of 板块表) {
      const 文件夹 = path.basename(板块目录);
      if (按编号) {
        if (记录.对话编号 === 按编号) {
          return {
            名字: 记录.名字,
            文件夹,
            对话编号: 记录.对话编号,
            状态: 记录.状态,
            开场提示词: 造开场提示词(根, 板块目录, 设置),
          };
        }
        continue;
      }
      if (记录.名字 === 名字参数 || 文件夹 === 名字参数) {
        return {
          名字: 记录.名字,
          文件夹,
          对话编号: 记录.对话编号,
          状态: 记录.状态,
          开场提示词: 造开场提示词(根, 板块目录, 设置),
        };
      }
    }
    return null;
  }

  async function 列表() {
    await 刷新();
    return [...板块表.entries()].map(([板块目录, 记录]) => ({
      名字: 记录.名字,
      文件夹: path.basename(板块目录),
      对话编号: 记录.对话编号,
      状态: 记录.状态,
    }));
  }

  async function 对话编号(参数 = {}) {
    const 项 = await 找(参数);
    return {
      名字: 项?.名字 ?? (typeof 参数 === "string" ? 参数 : 参数.名字 ?? 参数.板块 ?? null),
      对话编号: 项?.对话编号 ?? null,
    };
  }

  function 清理() {
    if (已清理) return;
    已清理 = true;
    if (定时器) clearInterval(定时器);
    if (防抖) clearTimeout(防抖);
    定时器 = null;
    防抖 = null;
    try {
      监听器?.close();
    } catch {
      // 监听已经坏了就算了。
    }
    监听器 = null;
    const 记录们 = [...板块表.values()];
    板块表.clear();
    // 关对话是异步的；卸载时先发出去，不等它，免得卡住整个退出。
    for (const 记录 of 记录们) void 关对话(记录);
  }

  return {
    刷新,
    列表,
    找,
    对话编号,
    清理,
    开监听,
    启动定时: () => {
      if (定时器 || 已清理) return;
      定时器 = setInterval(() => {
        void 刷新().catch((错误) => {
          记日志("错误", "定时刷新失败", { 错误: 错误?.message ?? String(错误) });
        });
      }, 设置.定时刷新毫秒);
      if (typeof 定时器.unref === "function") 定时器.unref();
    },
  };
}
