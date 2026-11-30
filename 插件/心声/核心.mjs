// 心声：接住板块醒来后的回报，记一行心声，按结果决定推不推给人。
// 不 import 别的插件的代码，只按能力名和事件说话。
import fs from "node:fs";
import path from "node:path";

/** 醒来回报只能五选一。 */
export const 五种结果 = ["没事", "有进展", "做完", "卡住", "要主人"];

/** 结果能推到哪。 */
const 三种去处 = ["待办板", "通知板", "给主人", "不推"];

/** 跟 默认设置.json 保持一致；config/本机.json 的「心声」字段可以覆盖。 */
export const 默认设置 = {
  开: true,
  推到哪: {
    要主人: "待办板",
    卡住: "通知板",
    做完: "通知板",
    有进展: "不推",
    没事: "不推",
  },
  一句话最长字数: 200,
  每个板块留几条: 500,
  看心声默认条数: 20,
};

const 待办板默认 = "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n";
const 通知板默认 = "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n";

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
      结果.push(JSON.parse(行));
    } catch {
      // 坏一行跳过；不能让一行坏数据把整个心声弄停。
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

function 补零(数) {
  return String(数).padStart(2, "0");
}

/** 本地日期，形如 2026-11-07。 */
function 本地日期(日期) {
  return `${日期.getFullYear()}-${补零(日期.getMonth() + 1)}-${补零(日期.getDate())}`;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`心声的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("心声的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

/** 默认设置 + config/本机.json 里的「心声」对象或同名字段，后者覆盖前者。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.心声) ? 源.心声 : 源;

  const 推来源 = 是对象(局部.推到哪) ? { ...默认.推到哪, ...局部.推到哪 } : 默认.推到哪;
  const 推到哪 = {};
  for (const 结果 of 五种结果) {
    推到哪[结果] = 三种去处.includes(推来源[结果]) ? 推来源[结果] : 默认.推到哪[结果];
  }

  return {
    开: typeof 局部.开 === "boolean" ? 局部.开 : 默认.开,
    推到哪,
    一句话最长字数: 取正整数(局部.一句话最长字数, 默认.一句话最长字数),
    每个板块留几条: 取正整数(局部.每个板块留几条, 默认.每个板块留几条),
    看心声默认条数: 取正整数(局部.看心声默认条数, 默认.看心声默认条数),
  };
}

/** 板块名要当文件名用，只许中文、字母、数字、点、下划线、横线。 */
export function 检查板块名(值) {
  // 工具调用带来的是对话名（「板块-锤子」、帮手是「锤子-帮手-3」），去掉前后缀才是板块名。
  let 名 = String(值 ?? "").trim();
  if (名.startsWith("板块-")) 名 = 名.slice("板块-".length);
  const 帮手位置 = 名.indexOf("-帮手-");
  if (帮手位置 >= 0) 名 = 名.slice(0, 帮手位置);
  名 = 名.trim();
  if (!名) {
    throw new Error("认不出是哪个板块：工具调用要带「调用者.名字」，直接调能力要写明「板块」");
  }
  if (名 === "." || 名 === ".." || !/^[\p{L}\p{N}._-]+$/u.test(名)) {
    throw new Error(`板块名「${名}」不能用：只能用中文、字母、数字、点、下划线、横线`);
  }
  return 名;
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

/**
 * 建一个心声。
 * 取能力、发事件跟内核 ctx 一样；测试可以直接传假的发事件和「现在」。
 */
export function 建心声({
  根,
  配置 = {},
  基础设置 = 默认设置,
  发事件,
  取能力,
  现在,
} = {}) {
  if (!根) throw new Error("心声需要项目根");

  const 设置 = 合设置(基础设置, 配置);
  const 数据目录 = path.join(根, "data", "插件", "心声");
  const 取现在 = typeof 现在 === "function" ? 现在 : () => new Date();

  function 板块文件(板块) {
    return path.join(数据目录, `${板块}.jsonl`);
  }

  function 归档文件(板块) {
    return path.join(数据目录, `${板块}-归档.jsonl`);
  }

  /** 追加一行心声；超过「每个板块留几条」的挪进归档，不删。 */
  function 记一行(板块, 行) {
    fs.mkdirSync(数据目录, { recursive: true });
    const 文件 = 板块文件(板块);
    fs.appendFileSync(文件, `${JSON.stringify(行)}\n`, "utf8");

    const 文本 = 读文本(文件) ?? "";
    const 原始行们 = 文本.split(/\r?\n/).filter((项) => 项.trim() !== "");
    const 留几条 = 设置.每个板块留几条;
    if (原始行们.length <= 留几条) return;

    const 切点 = 原始行们.length - 留几条;
    const 要归档 = 原始行们.slice(0, 切点);
    const 留下 = 原始行们.slice(切点);
    fs.appendFileSync(归档文件(板块), `${要归档.join("\n")}\n`, "utf8");
    写文本安全(文件, `${留下.join("\n")}\n`);
  }

  /** 退回写待办板：同一行不重复。 */
  function 写待办板(板块, 一句话) {
    板顶加一行(
      path.join(根, "共享", "待办板.md"),
      `要主人处理：${板块}：${一句话}`,
      { 去重: true, 默认文本: 待办板默认 },
    );
  }

  /** 按结果推到人：待办板加一行（同一行不重复），通知板在最上面加一行，或者交给「给主人」。 */
  function 推给人(板块, 结果, 一句话, 时间) {
    const 去处 = 设置.推到哪[结果] ?? "不推";
    if (!设置.开) return "没推（总开关关了）";
    if (去处 === "待办板") {
      写待办板(板块, 一句话);
      return "待办板";
    }
    if (去处 === "通知板") {
      板顶加一行(
        path.join(根, "共享", "通知板.md"),
        `${时间} · ${板块} · ${结果}：${一句话}`,
        { 默认文本: 通知板默认 },
      );
      return "通知板";
    }
    if (去处 === "给主人") {
      // 按名字调 给主人.说；能力不在或者调用失败，就退回写待办板。
      let 承诺;
      try {
        承诺 = 取能力?.("给主人.说");
      } catch {
        写待办板(板块, 一句话);
        return "待办板";
      }
      Promise.resolve(承诺)
        .then((说) => {
          if (typeof 说 !== "function") throw new Error("取不到 给主人.说");
          return 说({
            种类: 结果 === "要主人" ? "要你定" : "发现",
            内容: 一句话,
            调用者: { 名字: 板块 },
          });
        })
        .catch(() => {
          try {
            写待办板(板块, 一句话);
          } catch {
            // 退回也写不进去，不能让心声回报失败。
          }
        });
      return "给主人";
    }
    return "不推";
  }

  /** 醒来回报：校验 → 记一行 → 推给人 → 发事件。 */
  function 回报(参数 = {}) {
    const 板块 = 检查板块名(参数.调用者?.名字 ?? 参数.板块);

    const 结果 = typeof 参数.结果 === "string" ? 参数.结果.trim() : "";
    if (!五种结果.includes(结果)) {
      throw new Error(
        `「结果」只能是 ${五种结果.join(" / ")} 里的一个，收到的是「${结果 || "（空）"}」`,
      );
    }

    const 原话 = 参数.一句话 === undefined || 参数.一句话 === null ? "" : String(参数.一句话);
    const 一句话 = 原话.replace(/\s+/g, " ").trim();
    if (结果 !== "没事" && !一句话) {
      throw new Error(`结果是「${结果}」，得写一句「一句话」说清是什么；实在没事才选「没事」`);
    }
    if (一句话.length > 设置.一句话最长字数) {
      throw new Error(
        `「一句话」最多 ${设置.一句话最长字数} 个字，这条写了 ${一句话.length} 个字，请写短一点`,
      );
    }

    let 分钟 = null;
    const 原分钟 = 参数.下次几分钟后醒;
    if (原分钟 !== undefined && 原分钟 !== null && 原分钟 !== "") {
      分钟 = 取正整数(原分钟, null, "下次几分钟后醒");
    }

    const 现在日期 = 取现在();
    if (!(现在日期 instanceof Date) || Number.isNaN(现在日期.getTime())) {
      throw new Error("现在的钟不对，记不了心声");
    }
    const 时间 = 现在日期.toISOString();
    const 下次醒 =
      分钟 === null ? null : new Date(现在日期.getTime() + 分钟 * 60 * 1000).toISOString();

    const 行 = { 时间, 结果, 一句话, 下次醒 };
    记一行(板块, 行);

    if (设置.开) {
      try {
        发事件?.("心声.回报", { 板块, 结果, 一句话, 时间, 下次醒 });
      } catch {
        // 事件发不出去，心声已经记下了，不能因此让回报失败。
      }
    }

    const 推到 = 推给人(板块, 结果, 一句话, 时间);
    return { 记下了: true, 板块, 结果, 一句话, 时间, 下次醒, 推到 };
  }

  /** 心声.最近：最近一条结果不是「没事」的心声，加上最近一条的「下次醒」。 */
  function 最近(参数 = {}) {
    const 板块 = 检查板块名(参数.板块 ?? 参数.调用者?.名字);
    const 行们 = 读jsonl(板块文件(板块));

    let 上次结果 = null;
    for (let 序 = 行们.length - 1; 序 >= 0; 序--) {
      const 行 = 行们[序];
      if (!是对象(行)) continue;
      if (行.结果 === "没事") continue;
      上次结果 = {
        结果: String(行.结果 ?? ""),
        一句话: String(行.一句话 ?? ""),
        时间: String(行.时间 ?? ""),
      };
      break;
    }

    let 下次醒 = null;
    const 最后一行 = 行们.length > 0 ? 行们[行们.length - 1] : null;
    if (是对象(最后一行) && typeof 最后一行.下次醒 === "string" && 最后一行.下次醒.trim()) {
      下次醒 = 最后一行.下次醒.trim();
    }

    return { 上次结果, 下次醒 };
  }

  /** 心声.看：只能看自己板块的，最近 N 条，最新的在前。 */
  function 看(参数 = {}) {
    const 板块 = 检查板块名(参数.调用者?.名字 ?? 参数.板块);

    let 条数 = 设置.看心声默认条数;
    if (参数.条数 !== undefined && 参数.条数 !== null && 参数.条数 !== "") {
      条数 = 取正整数(参数.条数, 默认设置.看心声默认条数, "条数");
    }
    const 只看今天 = 参数.只看今天 === true;

    const 今天 = 本地日期(取现在());
    let 行们 = 读jsonl(板块文件(板块)).filter(是对象);
    if (只看今天) {
      行们 = 行们.filter((行) => {
        const 时间 = Date.parse(String(行.时间 ?? ""));
        return Number.isFinite(时间) && 本地日期(new Date(时间)) === 今天;
      });
    }

    return 行们
      .slice(-条数)
      .reverse()
      .map((行) => ({
        时间: String(行.时间 ?? ""),
        结果: String(行.结果 ?? ""),
        一句话: String(行.一句话 ?? ""),
        下次醒: typeof 行.下次醒 === "string" && 行.下次醒 ? 行.下次醒 : null,
      }));
  }

  return {
    设置,
    数据目录,
    回报,
    最近,
    看,
    文件: { 板块: 板块文件, 归档: 归档文件 },
  };
}
