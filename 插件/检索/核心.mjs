// 检索核心：翻过去的对话记录，按关键词定位到哪次说过。
// 只读：不建索引、不写任何文件、不改对话记录。
import fs from "node:fs";
import path from "node:path";

const 默认设置 = {
  开: true,
  默认条数: 5,
  最多条数: 20,
  原句前后各取字: 40,
  跨消息算命中: true,
};

// 长期记忆（L2 按话找）的默认值。数字全可调，别写死在逻辑里（总宪法第 7 条）。
const 长期记忆默认 = {
  开: true,
  文件: "共享/长期记忆.md",
};
const 按话找默认 = {
  开: true,
  最多条数: 3,
  最多字数: 1500,
  最短触发字数: 6,
  最低分: 0.15,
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

/**
 * 起止参数 → Date。带 Z 或时区的按原样；不带时区的当北京时间。
 * 端 === "止" 且是裸日期（只有 YYYY-MM-DD）时，取「北京次日 00:00」：
 * 心里说「含 09 号」，程序得把 09 号一整天都收进来（比较处是 `排序时间 > 止` 就 continue）。
 * 起那头不传端，照旧。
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
  const 是裸日期 = /^\d{4}-\d{2}-\d{2}$/.test(文本);
  if (端 === "止" && 是裸日期) return new Date(毫秒 + 24 * 3600 * 1000);
  return new Date(毫秒);
}

function 合设置(基础, 配置) {
  const 源 = 是对象(配置) ? 配置 : {};
  const 局部 = 是对象(源.检索) ? 源.检索 : {};
  const 结果 = { ...基础, ...局部 };
  for (const 键 of Object.keys(基础)) {
    if (Object.hasOwn(源, 键)) 结果[键] = 源[键];
  }
  const 整数 = (值, 兜底, 下限, 上限) => {
    const 数 = Number(值);
    if (!Number.isFinite(数)) return 兜底;
    return Math.min(上限, Math.max(下限, Math.floor(数)));
  };
  // 长期记忆 / 按话找 两个小节：默认值 ← 默认设置.json ← config 顶层同名段 ← config 里「检索」段里的同名段。
  const 取段 = (兜底, 名) => {
    const 合 = { ...兜底 };
    if (是对象(基础[名])) Object.assign(合, 基础[名]);
    if (是对象(源[名])) Object.assign(合, 源[名]);
    if (是对象(局部[名])) Object.assign(合, 局部[名]);
    return 合;
  };
  const 长 = 取段(长期记忆默认, "长期记忆");
  const 按 = 取段(按话找默认, "按话找");
  const 小数 = (值, 兜底, 下限, 上限) => {
    const 数 = Number(值);
    if (!Number.isFinite(数)) return 兜底;
    return Math.min(上限, Math.max(下限, 数));
  };
  return {
    开: 结果.开 !== false,
    默认条数: 整数(结果.默认条数, 默认设置.默认条数, 1, 20),
    最多条数: 整数(结果.最多条数, 默认设置.最多条数, 1, 200),
    原句前后各取字: 整数(结果.原句前后各取字, 默认设置.原句前后各取字, 0, 5000),
    跨消息算命中: 结果.跨消息算命中 !== false,
    对话目录: typeof 结果.对话目录 === "string" && 结果.对话目录.trim() ? 结果.对话目录 : null,
    长期记忆: {
      开: 长.开 !== false,
      文件:
        typeof 长.文件 === "string" && 长.文件.trim()
          ? 长.文件.trim()
          : 长期记忆默认.文件,
    },
    按话找: {
      开: 按.开 !== false,
      最多条数: 整数(按.最多条数, 按话找默认.最多条数, 1, 50),
      最多字数: 整数(按.最多字数, 按话找默认.最多字数, 1, 100000),
      最短触发字数: 整数(按.最短触发字数, 按话找默认.最短触发字数, 0, 10000),
      最低分: 小数(按.最低分, 按话找默认.最低分, 0, 1),
    },
  };
}

/** 把一条消息的内容块里的文字块取出来（工具调用、工具结果、thinking 都不算）。 */
function 取文字块(内容) {
  if (typeof 内容 === "string") return [内容];
  if (!Array.isArray(内容)) return [];
  const 文字 = [];
  for (const 块 of 内容) {
    if (块 && 块.type === "text" && typeof 块.text === "string" && 块.text.trim()) 文字.push(块.text);
  }
  return 文字;
}

/** 一段文字里命中了哪几个词（去重，按词表顺序）。 */
function 命中词们(文字, 关键词们) {
  const 小写 = String(文字).toLowerCase();
  return 关键词们.filter((词) => 小写.includes(词));
}

/** 一段文字里，挑命中词数最多的那些文字块（平手都留，一次消息只回最全的那几块）。 */
function 取最全块(块们) {
  let 最多 = 0;
  for (const 块 of 块们) if (块.词们.length > 最多) 最多 = 块.词们.length;
  return 块们.filter((块) => 块.词们.length === 最多);
}

/** 取原句：按最早出现的那个命中词的位置，前后各留 `前后各取` 字。文字里一个词都没命中就返回 null。 */
function 取原句(文字, 关键词们, 前后各取) {
  const 小写 = String(文字).toLowerCase();
  let 位置 = -1;
  let 长度 = 0;
  for (const 词 of 关键词们) {
    const 找到 = 小写.indexOf(词);
    if (找到 === -1) continue;
    if (位置 === -1 || 找到 < 位置) {
      位置 = 找到;
      长度 = 词.length;
    }
  }
  if (位置 === -1) return null;
  const 起 = Math.max(0, 位置 - 前后各取);
  const 止 = Math.min(文字.length, 位置 + 长度 + 前后各取);
  const 前 = 起 > 0 ? "…" : "";
  const 后 = 止 < 文字.length ? "…" : "";
  return 前 + 文字.slice(起, 止).replace(/\s+/g, " ").trim() + 后;
}

// ---------- 长期记忆（L2 按话找） ----------
// 只读一个 md：`共享/长期记忆.md`。不用向量库、不调模型，就是「问句切 2 字滑窗 + 权重打分」。

const 正文起始 = /^##\s*[一二三四五六七八九十]+、/;
const 作废标记 = /^【作废/;

/** 问句切成连续的 2 个字片段（去空白、不分大小写）；不够 2 个字就一个片段都没有。 */
export function 切片段(问句) {
  const 净 = String(问句 ?? "")
    .toLowerCase()
    .replace(/\s+/g, "");
  const 片段 = new Set();
  for (let 位 = 0; 位 + 2 <= 净.length; 位 += 1) 片段.add(净.slice(位, 位 + 2));
  return [...片段];
}

/**
 * 解析长期记忆 md：只取正文区，一条 = `### ` 到下一个 `###` / `##`。
 * 不进查找的：`---` 之后、`## 待定`、`## …不进…`、标题带「【作废」。
 * 返回 [{ 标题, 关键词, 标题字, 其他字, 整条 }]。
 */
export function 解析长期记忆(文本) {
  const 行们 = String(文本 ?? "").split(/\r?\n/);
  const 起 = 行们.findIndex((行) => 正文起始.test(行.trim()));
  if (起 < 0) return [];

  const 条目们 = [];
  let 当前 = null;
  const 收 = () => {
    if (!当前) return;
    const 标题 = 当前.标题.trim();
    const 行们 = 当前.行们;
    const 关键词们 = [];
    const 其他们 = [];
    for (const 行 of 行们) {
      const 配 = /^-\s*关键词\s*[:：]\s*(.*)$/.exec(行.trim());
      if (配) {
        关键词们.push(配[1]);
        continue;
      }
      其他们.push(行);
    }
    const 整条 = [`### ${标题}`, ...行们].join("\n").replace(/\s+$/, "");
    if (!作废标记.test(标题)) {
      条目们.push({
        标题,
        关键词: 关键词们.join(" "),
        其他字: 其他们.join(" "),
        整条,
      });
    }
    当前 = null;
  };

  for (let 位 = 起; 位 < 行们.length; 位 += 1) {
    const 行 = 行们[位];
    const 修剪 = 行.trim();
    if (/^---+$/.test(修剪)) break; // 正文区到 --- 为止
    if (/^##\s/.test(修剪)) {
      收();
      // 章标题不在正文区里（待定 / 不进 / 别的），一律停；`## 一、` 这种章标题接着走。
      if (!正文起始.test(修剪)) break;
      continue;
    }
    if (/^###\s/.test(修剪)) {
      收();
      当前 = { 标题: 修剪.slice(3), 行们: [] };
      continue;
    }
    if (当前) 当前.行们.push(行);
  }
  收();
  return 条目们;
}

/** 一条的分数：命中片段的权重和 ÷ 问句片段个数 ÷ 3（关键词行 3、标题 2、其他 1），归一到 0~1。 */
export function 算分(片段们, 条) {
  if (片段们.length === 0) return 0;
  const 标题 = String(条.标题 ?? "").toLowerCase();
  const 关键词 = String(条.关键词 ?? "").toLowerCase();
  const 其他 = String(条.其他字 ?? "").toLowerCase();
  let 和 = 0;
  for (const 片 of 片段们) {
    if (关键词.includes(片)) 和 += 3;
    else if (标题.includes(片)) 和 += 2;
    else if (其他.includes(片)) 和 += 1;
  }
  return 和 / 片段们.length / 3;
}

const 记忆块头 = "【可能相关的长期记忆】";
const 原话标记 = "【主人说】";

/** 把命中的整条拼成一块文字（放在他原话前面）。行首不用「- 」，免得被界面当成「动静」画。 */
export function 拼记忆块(条目们) {
  const 行们 = [记忆块头];
  for (const 条 of 条目们) {
    const 该条 = String(条.文字 ?? 条.整条 ?? "").split(/\r?\n/);
    行们.push(`· ${String(该条[0] ?? "").replace(/^###\s*/, "")}`);
    for (const 行 of 该条.slice(1)) {
      if (行.trim()) 行们.push(`  ${行.trim().replace(/^[-*]\s*/, "")}`);
    }
  }
  return 行们.join("\n");
}

/** 把一块文字插在他原话前面：有【主人说】就插在它前面，没有就自己补一个。 */
export function 插在原话前(文字, 块) {
  const 原文 = String(文字 ?? "");
  const 位 = 原文.indexOf(`\n${原话标记}\n`);
  if (位 >= 0) {
    return `${原文.slice(0, 位 + 1)}${块}\n${原文.slice(位 + 1)}`;
  }
  return `${块}\n${原话标记}\n${原文}`;
}

/** 从一句（可能已经带着动静）里拆出他本人的原话。 */
export function 拆本人原话(文字) {
  const 原文 = String(文字 ?? "");
  const 位 = 原文.indexOf(`\n${原话标记}\n`);
  if (位 >= 0) return 原文.slice(位 + 原话标记.length + 2);
  return 原文;
}

export function 建检索({ 根, 基础设置, 配置 } = {}) {
  if (typeof 根 !== "string" || !根.trim()) throw new Error("检索：得给一个项目根");
  const 项目根 = path.resolve(根);

  function 设置() {
    return 合设置({ ...默认设置, ...(是对象(基础设置) ? 基础设置 : {}) }, 配置);
  }

  function 对话目录() {
    const 配置的 = 设置().对话目录;
    return 配置的 ? path.resolve(项目根, 配置的) : path.join(项目根, "data", "插件", "发动机", "对话");
  }

  function 归一关键词(关键词) {
    if (Array.isArray(关键词)) {
      return 关键词.map((词) => String(词 ?? "").trim().toLowerCase()).filter(Boolean);
    }
    if (typeof 关键词 !== "string" || !关键词.trim()) {
      throw new Error("检索.搜对话：关键词得是一个非空字符串（多个词用空格隔开）");
    }
    return 关键词
      .split(/\s+/)
      .map((词) => 词.trim().toLowerCase())
      .filter(Boolean);
  }

  /** 搜对话：关键词（空格分隔，全部命中才算）、条数（默认 5，上限 20）、起止（可选）。 */
  function 搜对话({ 关键词, 条数, 起止 } = {}) {
    const 档 = 设置();
    const 词们 = 归一关键词(关键词);
    if (词们.length === 0) return [];

    const 要几条 = (() => {
      if (条数 === undefined || 条数 === null) return Math.min(档.默认条数, 档.最多条数);
      const 数 = Number(条数);
      if (!Number.isFinite(数) || 数 <= 0) throw new Error("检索.搜对话：条数得是正整数");
      return Math.min(Math.floor(数), 档.最多条数);
    })();

    const 起 = 是对象(起止) ? 解析时刻(起止.起 ?? 起止.从) : null;
    const 止 = 是对象(起止) ? 解析时刻(起止.止 ?? 起止.到, "止") : null;

    let 目录;
    try {
      目录 = 对话目录();
      if (!fs.statSync(目录).isDirectory()) return [];
    } catch {
      return []; // 目录不存在就是没记录，不报错。
    }

    let 文件们;
    try {
      文件们 = fs
        .readdirSync(目录)
        .filter((名) => 名.endsWith(".jsonl"))
        .sort()
        .reverse(); // 文件名带时间戳，倒序就是新的先看。
    } catch {
      return [];
    }

    const 命中们 = [];
    for (const 文件 of 文件们) {
      const 对话编号 = 文件.replace(/\.jsonl$/, "");
      const 文件时间 = 文件名时间(文件);
      let 文本;
      try {
        文本 = fs.readFileSync(path.join(目录, 文件), "utf8");
      } catch {
        continue; // 单个文件读不了就跳过，不拖垮整次检索。
      }

      // 先把这次对话里过了角色/时间这些关的消息攒着：跨消息 AND 要看完整份文件才能判。
      const 候选 = [];
      const 见过的词 = new Set();
      for (const 行 of 文本.split(/\r?\n/)) {
        if (!行.trim()) continue;
        // 便宜的预筛：这一行连关键词（含 JSON 转义形式）都没有，就别 JSON.parse 了。
        if (!词们.some((词) => 行.toLowerCase().includes(词))) continue;
        let 记录;
        try {
          记录 = JSON.parse(行);
        } catch {
          continue; // 半截行（正在写的最后一行）跳过。
        }
        if (!是对象(记录) || 记录.type !== "message") continue;
        const 消息 = 记录.message;
        if (!是对象(消息)) continue;
        const 角色 = 消息.role;
        if (角色 !== "user" && 角色 !== "assistant") continue; // 工具结果、system 全跳过。
        if (记录.visible === false) continue;

        // 时间优先取这一行自己的 timestamp（UTC ISO，报的时候换北京时间），排序和筛起止也用它。
        // 没有这个字段（老记录 / 坏行）才退回文件名里的时间戳（对话开始那一刻）。
        const 行内时间 = typeof 记录.timestamp === "string" ? new Date(记录.timestamp) : null;
        const 有效行内时间 = 行内时间 && !Number.isNaN(行内时间.getTime()) ? 行内时间 : null;
        const 排序时间 = 有效行内时间 ?? 文件时间;
        if (起 && 排序时间 && 排序时间 < 起) continue;
        if (止 && 排序时间 && 排序时间 > 止) continue;

        const 块们 = [];
        for (const 块 of 取文字块(消息.content)) {
          const 中 = 命中词们(块, 词们);
          if (中.length > 0) 块们.push({ 文字: 块, 词们: 中 });
        }
        if (块们.length === 0) continue;
        const 词集 = new Set();
        for (const 块 of 块们) for (const 词 of 块.词们) 词集.add(词);
        for (const 词 of 词集) 见过的词.add(词);
        候选.push({ 角色, 排序时间, 词集, 块们 });
      }
      if (候选.length === 0) continue;

      const 收下 = (项, 块) => {
        const 原句 = 取原句(块.文字, 块.词们, 档.原句前后各取字);
        if (原句 === null) return;
        命中们.push({
          对话编号,
          时间: 北京时间(项.排序时间),
          角色: 项.角色,
          原句,
          _序: 项.排序时间 ? 项.排序时间.getTime() : 0,
        });
      };

      if (档.跨消息算命中) {
        // 跨消息 AND：同一次对话（一个 jsonl）里所有词都出现过就算命中，词分散在几条消息里也行。
        const 对话齐全 = 词们.every((词) => 见过的词.has(词));
        if (!对话齐全) continue;
        // 返回还是单条消息的原句：只留这次对话里命中最多的那些消息（平手都留）。
        let 最多 = 0;
        for (const 项 of 候选) if (项.词集.size > 最多) 最多 = 项.词集.size;
        for (const 项 of 候选) {
          if (项.词集.size !== 最多) continue;
          for (const 块 of 取最全块(项.块们)) 收下(项, 块);
        }
      } else {
        // 旧口径（关掉跨消息）：每个词都得落在同一条消息的同一个文字块里。
        for (const 项 of 候选) {
          for (const 块 of 项.块们) if (块.词们.length === 词们.length) 收下(项, 块);
        }
      }
    }

    命中们.sort((甲, 乙) => 乙._序 - 甲._序);
    return 命中们.slice(0, 要几条).map(({ _序, ...其余 }) => 其余);
  }

  function 记忆文件() {
    return path.resolve(项目根, 设置().长期记忆.文件);
  }

  /** 读并解析长期记忆。文件不在、读不了，都当空（不报错）。 */
  function 读条目们() {
    let 文本 = "";
    try {
      文本 = fs.readFileSync(记忆文件(), "utf8");
    } catch {
      return [];
    }
    return 解析长期记忆(文本);
  }

  /** 搜长期记忆：按问句找相关几条（整条取回，字数有预算）。 */
  function 搜长期记忆({ 问句, 条数, 最多字 } = {}) {
    const 档 = 设置();
    if (!档.长期记忆.开) return [];

    const 短句 = String(问句 ?? "").trim();
    if (!短句) throw new Error("检索.搜长期记忆：问句得是一个非空字符串");
    const 片段们 = 切片段(短句);
    if (片段们.length === 0) return [];

    const 要几条 = (() => {
      if (条数 === undefined || 条数 === null) return 档.按话找.最多条数;
      const 数 = Number(条数);
      if (!Number.isFinite(数) || 数 <= 0) throw new Error("检索.搜长期记忆：条数得是正整数");
      return Math.min(Math.floor(数), 50);
    })();
    const 字预算 = (() => {
      if (最多字 === undefined || 最多字 === null) return 档.按话找.最多字数;
      const 数 = Number(最多字);
      if (!Number.isFinite(数) || 数 <= 0) throw new Error("检索.搜长期记忆：最多字得是正整数");
      return Math.floor(数);
    })();

    const 打分们 = 读条目们()
      .map((条, 序) => ({ 条, 序, 分: 算分(片段们, 条) }))
      .filter((项) => 项.分 > 0 && 项.分 >= 档.按话找.最低分)
      .sort((甲, 乙) => 乙.分 - 甲.分 || 甲.序 - 乙.序)
      .slice(0, 要几条);

    // 整条取回；总字数不超预算。第一条就超的话截断它（剩个开头也比什么都没有强）。
    const 结果 = [];
    let 已用 = 0;
    for (const 项 of 打分们) {
      const 文字 = 项.条.整条;
      const 分隔 = 结果.length > 0 ? 1 : 0;
      const 剩 = 字预算 - 已用 - 分隔;
      if (剩 <= 1) break;
      const 记 = { 标题: 项.条.标题, 分数: Math.round(项.分 * 1000) / 1000 };
      if (文字.length <= 剩) {
        结果.push({ ...记, 文字 });
        已用 += 分隔 + 文字.length;
      } else if (结果.length === 0) {
        结果.push({ ...记, 文字: `${文字.slice(0, 剩 - 1)}…`, 截断: true });
        break;
      } else {
        break;
      }
    }
    return 结果;
  }

  /**
   * 把找到的贴到他这句话前面。只在他本人发话时贴：别的来路（醒一醒 / 板块互发 / 分身交回 / 话题）原话照发。
   * 关着、话太短、找不到，都返回原样，不报错。
   */
  function 附长期记忆({ 文字, 来源 } = {}) {
    const 原文 = typeof 文字 === "string" ? 文字 : "";
    if (!原文.trim()) return 原文;
    const 档 = 设置();
    if (!档.长期记忆.开 || !档.按话找.开) return 原文;
    if (来源 !== "主人发话") return 原文;

    const 原话 = 拆本人原话(原文);
    const 净 = 原话.replace(/\s+/g, "");
    if (净.length < 档.按话找.最短触发字数) return 原文;

    const 找到 = 搜长期记忆({ 问句: 原话 });
    if (找到.length === 0) return 原文;
    return 插在原话前(原文, 拼记忆块(找到));
  }

  return { 搜对话, 搜长期记忆, 附长期记忆, 设置, 对话目录, 记忆文件 };
}
