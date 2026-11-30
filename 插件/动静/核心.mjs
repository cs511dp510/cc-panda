// 动静：把「某个时间之后」叹生里发生的事收成一串，给脑壳当秘书用。
// 只读别处的东西；读不到的那处跳过，不报错。不 import 别的插件代码，只按能力名说话。
import fs from "node:fs";
import path from "node:path";

/** 能收的几处。 */
export const 默认来源 = ["心声", "给主人", "通知板", "待办板", "任务池"];

/** 跟 默认设置.json 保持一致；config/本机.json 的「动静」字段可以覆盖。 */
export const 默认设置 = {
  最多几条: 30,
  每条最多几个字: 200,
  来源: 默认来源,
};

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

/** 先写临时文件再改名，写到一半断电也不会把整份文件弄坏。 */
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

function 读jsonl(路径) {
  const 文本 = 读文本(路径);
  if (!文本) return [];
  const 结果 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 内容 = JSON.parse(行);
      if (是对象(内容)) 结果.push(内容);
    } catch {
      // 坏一行跳过；不能让一行坏数据把整个动静弄停。
    }
  }
  return 结果;
}

function 取正整数(值, 兜底, 名字) {
  const 数 = typeof 值 === "boolean" ? NaN : Number(值);
  if (!Number.isFinite(数) || !Number.isInteger(数) || 数 <= 0) {
    if (名字) throw new Error(`「${名字}」要填正整数，收到的是「${值}」`);
    return 兜底;
  }
  return 数;
}

/** 时间统一成 ISO；认不出返回 null。 */
function 时间文字(值) {
  if (typeof 值 === "number" && Number.isFinite(值)) return new Date(值).toISOString();
  const 文字 = typeof 值 === "string" ? 值.trim() : "";
  if (!文字) return null;
  const 时间 = Date.parse(文字);
  return Number.isFinite(时间) ? new Date(时间).toISOString() : null;
}

/** 一条内容压成一行，太长的截到上限；换行会破坏「一条一行」的格式。 */
function 规整内容(值, 最长) {
  const 文字 = String(值 ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return [...文字].slice(0, 最长).join("");
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`动静的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("动静的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

/** 默认设置 + config/本机.json 里的「动静」对象或同名字段，后者覆盖前者。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.动静) ? 源.动静 : 源;

  let 来源 = 默认.来源;
  if (Array.isArray(局部.来源)) {
    来源 = [...new Set(局部.来源.filter((项) => 默认来源.includes(项)))];
  }

  return {
    最多几条: 取正整数(局部.最多几条, 默认.最多几条),
    每条最多几个字: 取正整数(局部.每条最多几个字, 默认.每条最多几个字),
    来源,
  };
}

/** 待办板：去掉空行和标题，剩下的每一条算一件事；同一行只认一次。 */
function 解析待办板(文本) {
  const 结果 = [];
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
    const 内容 = 行.trim();
    if (!内容) continue;
    if (内容.startsWith("#") || 内容.startsWith("这份文件回答")) continue;
    结果.push(内容);
  }
  return 结果;
}

/** 通知板的行：<ISO 时间> · <谁> · <内容>；只有两段的，谁记成「通知板」。 */
function 解析通知行(行) {
  const 匹配 = /^(\d{4}-\d{2}-\d{2}[T ]\S+)\s*·\s*(.+)$/u.exec(行.trim());
  if (!匹配) return null;
  const 时间 = 时间文字(匹配[1]);
  if (!时间) return null;
  const 后面 = 匹配[2].trim();
  const 位置 = 后面.indexOf(" · ");
  if (位置 >= 0) {
    return {
      时间,
      谁: 后面.slice(0, 位置).trim(),
      内容: 后面.slice(位置 + 3).trim(),
    };
  }
  return { 时间, 谁: "通知板", 内容: 后面 };
}

/**
 * 建一个动静。
 * 取能力跟内核 ctx 一样；测试可以直接传假的取能力和「现在」。
 */
export function 建动静({ 根, 配置 = {}, 基础设置 = 默认设置, 取能力, 日志, 现在 } = {}) {
  if (!根) throw new Error("动静需要项目根");

  const 设置 = 合设置(基础设置, 配置);
  const 数据目录 = path.join(根, "data", "插件", "动静");
  const 待办板状态 = path.join(数据目录, "待办板.json");
  const 取现在 = typeof 现在 === "function" ? 现在 : () => new Date();

  function 记日志(消息, 数据) {
    try {
      日志?.(消息, 数据);
    } catch {
      // 记日志失败不能盖住原来的事。
    }
  }

  /** 按名字要能力；没装、报错都当没有。 */
  async function 要能力(名) {
    try {
      const 能力 = await 取能力?.(名);
      return typeof 能力 === "function" ? 能力 : null;
    } catch {
      return null;
    }
  }

  /** 心声：data/插件/心声/<板块>.jsonl，跳过归档。 */
  function 收心声() {
    const 目录 = path.join(根, "data", "插件", "心声");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      return [];
    }
    const 条们 = [];
    for (const 项 of 项们) {
      if (!项.isFile() || !项.name.endsWith(".jsonl")) continue;
      if (项.name.endsWith("-归档.jsonl")) continue;
      const 板块 = 项.name.slice(0, -".jsonl".length);
      for (const 行 of 读jsonl(path.join(目录, 项.name))) {
        const 时间 = 时间文字(行.时间);
        if (!时间) continue;
        const 结果 = String(行.结果 ?? "").trim();
        const 一句话 = String(行.一句话 ?? "").trim();
        条们.push({
          时间,
          来源: "心声",
          谁: 板块,
          内容: 一句话 ? `${结果}：${一句话}` : 结果,
        });
      }
    }
    return 条们;
  }

  /** 给主人：按名字问「给主人.列」要；没装就跳过。 */
  async function 收给主人() {
    const 列 = await 要能力("给主人.列");
    if (!列) return [];
    let 行们;
    try {
      行们 = await 列({ 条数: 1000000 });
    } catch (错误) {
      记日志("动静收不到给主人的消息", { 原因: 错误?.message ?? String(错误) });
      return [];
    }
    if (!Array.isArray(行们)) return [];
    const 条们 = [];
    for (const 行 of 行们) {
      if (!是对象(行)) continue;
      const 时间 = 时间文字(行.时间);
      if (!时间) continue;
      const 种类 = String(行.种类 ?? "").trim();
      const 内容 = String(行.内容 ?? "").trim();
      条们.push({
        时间,
        来源: "给主人",
        谁: String(行.谁 ?? "").trim(),
        内容: 种类 ? `${种类}：${内容}` : 内容,
      });
    }
    return 条们;
  }

  /** 通知板：以 ISO 时间开头的行。 */
  function 收通知板() {
    const 文本 = 读文本(path.join(根, "共享", "通知板.md"));
    if (文本 === null) return [];
    const 条们 = [];
    for (const 行 of 文本.split(/\r?\n/)) {
      const 一条 = 解析通知行(行);
      if (!一条) continue;
      条们.push({ ...一条, 来源: "通知板" });
    }
    return 条们;
  }

  /**
   * 待办板：没有时间，只好自己记着上次看到哪些行。
   * 新出现的行算一条动静，时间记成这次发现的时间；被划掉/删掉的行也记一条。
   */
  function 收待办板(发现时间) {
    const 文本 = 读文本(path.join(根, "共享", "待办板.md"));
    if (文本 === null) return [];
    const 现在行们 = 解析待办板(文本);

    let 上次行们 = null;
    const 状态文本 = 读文本(待办板状态);
    if (状态文本 !== null) {
      try {
        const 状态 = JSON.parse(状态文本);
        if (是对象(状态) && Array.isArray(状态.行们)) {
          上次行们 = 状态.行们.map((项) => String(项));
        }
      } catch {
        // 状态坏了就当第一次看，重新记基线。
      }
    }

    const 条们 = [];
    if (上次行们) {
      const 旧集 = new Set(上次行们);
      const 新集 = new Set(现在行们);
      for (const 行 of 现在行们) {
        if (旧集.has(行)) continue;
        条们.push({ 时间: 发现时间, 来源: "待办板", 谁: "待办板", 内容: 行 });
      }
      for (const 行 of 上次行们) {
        if (新集.has(行)) continue;
        条们.push({
          时间: 发现时间,
          来源: "待办板",
          谁: "待办板",
          内容: `待办板去掉了：${行}`,
        });
      }
    }

    try {
      写文本安全(待办板状态, `${JSON.stringify({ 行们: 现在行们, 看到时间: 发现时间 }, null, 2)}\n`);
    } catch (错误) {
      记日志("动静记不住待办板", { 原因: 错误?.message ?? String(错误) });
    }
    return 条们;
  }

  /** 任务池：按名字问「任务池.列」要详细单子；没装就跳过。 */
  async function 收任务池() {
    const 列 = await 要能力("任务池.列");
    if (!列) return [];
    let 单们;
    try {
      单们 = await 列({ 详细: true });
    } catch (错误) {
      记日志("动静收不到任务池的单子", { 原因: 错误?.message ?? String(错误) });
      return [];
    }
    if (!Array.isArray(单们)) return [];
    const 条们 = [];
    for (const 单 of 单们) {
      if (!是对象(单)) continue;
      const 时间 = 时间文字(单.最后动静时间 ?? 单.时间);
      if (!时间) continue;
      const 编号 = String(单.编号 ?? "").trim();
      const 状态 = String(单.状态 ?? "").trim();
      const 摘要 = String(单.摘要 ?? "").trim();
      条们.push({
        时间,
        来源: "任务池",
        谁: String(单.谁派的 ?? "").trim(),
        内容: `${编号} ${状态}：${摘要}`.trim(),
      });
    }
    return 条们;
  }

  /**
   * 动静.自从：收「自从」到「到」之间的事，按时间先后返回。
   * 最多几条 只留最新的，截掉 记被截掉的条数；每条内容截到 每条最多几个字。
   */
  async function 自从(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};

    const 自从日期 = new Date(Date.parse(String(输入.自从 ?? "")));
    if (!Number.isFinite(自从日期.getTime())) {
      throw new Error("「自从」要写 ISO 时间，例如 2026-11-07T12:00:00.000Z");
    }

    const 现在日期 = 取现在();
    if (!(现在日期 instanceof Date) || Number.isNaN(现在日期.getTime())) {
      throw new Error("现在的钟不对，收不了动静");
    }

    let 到日期 = 现在日期;
    if (输入.到 !== undefined && 输入.到 !== null && 输入.到 !== "") {
      到日期 = new Date(Date.parse(String(输入.到)));
      if (!Number.isFinite(到日期.getTime())) {
        throw new Error("「到」要写 ISO 时间，例如 2026-11-07T12:00:00.000Z");
      }
    }

    const 自从毫秒 = 自从日期.getTime();
    const 到毫秒 = 到日期.getTime();
    const 最多几条 =
      输入.最多几条 === undefined || 输入.最多几条 === null || 输入.最多几条 === ""
        ? 设置.最多几条
        : 取正整数(输入.最多几条, 设置.最多几条, "最多几条");

    if (自从毫秒 > 到毫秒) {
      return { 条们: [], 一共: 0, 截掉: 0 };
    }

    const 来源们 = 设置.来源;
    let 条们 = [];

    if (来源们.includes("心声")) {
      try {
        条们.push(...收心声());
      } catch (错误) {
        记日志("动静收不到心声", { 原因: 错误?.message ?? String(错误) });
      }
    }
    if (来源们.includes("通知板")) {
      try {
        条们.push(...收通知板());
      } catch (错误) {
        记日志("动静收不到通知板", { 原因: 错误?.message ?? String(错误) });
      }
    }
    if (来源们.includes("待办板")) {
      try {
        条们.push(...收待办板(现在日期.toISOString()));
      } catch (错误) {
        记日志("动静收不到待办板", { 原因: 错误?.message ?? String(错误) });
      }
    }

    const 异步来源 = [];
    if (来源们.includes("给主人")) 异步来源.push(收给主人());
    if (来源们.includes("任务池")) 异步来源.push(收任务池());
    if (异步来源.length > 0) {
      const 结果们 = await Promise.allSettled(异步来源);
      for (const 结果 of 结果们) {
        if (结果.status === "fulfilled" && Array.isArray(结果.value)) 条们.push(...结果.value);
      }
    }

    条们 = 条们.filter((项) => {
      const 时间 = Date.parse(项.时间);
      return Number.isFinite(时间) && 时间 >= 自从毫秒 && 时间 <= 到毫秒;
    });

    条们.sort((甲, 乙) => Date.parse(甲.时间) - Date.parse(乙.时间));

    const 一共 = 条们.length;
    const 截掉 = Math.max(0, 一共 - 最多几条);
    const 留下 = 截掉 > 0 ? 条们.slice(-最多几条) : 条们;

    return {
      条们: 留下.map((项) => ({
        时间: 项.时间,
        来源: 项.来源,
        谁: 项.谁,
        内容: 规整内容(项.内容, 设置.每条最多几个字),
      })),
      一共,
      截掉,
    };
  }

  return {
    设置,
    数据目录,
    待办板状态,
    自从,
  };
}
