// 给主人：板块主动给主人发消息。消息统一写进一份文件、一行信箱，并广播一个事件。
// 以后的飞书、网页窗口都做成「出口」插件，只订阅 给主人.新消息，不读别人的文件。
// 这里不 import 别的插件，只按能力名说话。
import fs from "node:fs";
import path from "node:path";

/** 消息只能四选一。 */
export const 四种种类 = ["发现", "想法", "要你定", "日报"];

/** 跟 默认设置.json 保持一致；config/本机.json 的「给主人」字段可以覆盖。 */
export const 默认设置 = {
  开: false,
  内容最长字数: 1000,
  文件: "共享/给主人.md",
  回话发进对话: true,
};

const 文件默认 = "这份文件回答：板块想跟主人说的话，最新的一条写在最上面。\n\n# 给主人\n\n";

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
      // 坏一行跳过；不能让一行坏数据把整个信箱弄停。
    }
  }
  return 结果;
}

function 写jsonl(路径, 行们) {
  写文本安全(路径, 行们.map((行) => JSON.stringify(行)).join("\n") + (行们.length > 0 ? "\n" : ""));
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

/** 给人看的本地时间，形如 2026-11-07 14:03:22。 */
function 本地时间(日期) {
  return `${日期.getFullYear()}-${补零(日期.getMonth() + 1)}-${补零(日期.getDate())} ${补零(
    日期.getHours(),
  )}:${补零(日期.getMinutes())}:${补零(日期.getSeconds())}`;
}

/** 放进编号里的时间，形如 20261107-140322。 */
function 编号时间(日期) {
  return `${日期.getFullYear()}${补零(日期.getMonth() + 1)}${补零(日期.getDate())}-${补零(
    日期.getHours(),
  )}${补零(日期.getMinutes())}${补零(日期.getSeconds())}`;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`给主人的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("给主人的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

/** 默认设置 + config/本机.json 里的「给主人」对象或同名字段，后者覆盖前者。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.给主人) ? 源.给主人 : 源;

  return {
    开: typeof 局部.开 === "boolean" ? 局部.开 : 默认.开,
    内容最长字数: 取正整数(局部.内容最长字数, 默认.内容最长字数),
    文件:
      typeof 局部.文件 === "string" && 局部.文件.trim() ? 局部.文件.trim() : 默认.文件,
    回话发进对话:
      typeof 局部.回话发进对话 === "boolean" ? 局部.回话发进对话 : 默认.回话发进对话,
  };
}

/** 板块名要当「谁说的」用，只许中文、字母、数字、点、下划线、横线。 */
export function 检查板块名(值) {
  // 工具调用带来的是对话名（「板块-锤子」、帮手是「锤子-帮手-3」），去掉前后缀才是板块名。
  let 名 = String(值 ?? "").trim();
  if (名.startsWith("板块-")) 名 = 名.slice("板块-".length);
  const 帮手位置 = 名.indexOf("-帮手-");
  if (帮手位置 >= 0) 名 = 名.slice(0, 帮手位置);
  名 = 名.trim();
  if (!名) {
    throw new Error("认不出是谁说的：工具调用要带「调用者.名字」，直接调能力要写明「板块」");
  }
  if (名 === "." || 名 === ".." || !/^[\p{L}\p{N}._-]+$/u.test(名)) {
    throw new Error(`板块名「${名}」不能用：只能用中文、字母、数字、点、下划线、横线`);
  }
  return 名;
}

/** 在 Markdown 标题下面插一整块；标题不在就插在最前面。最新的一条永远在最上面。 */
export function 文件顶部插一块(文件, 块, { 默认文本 = 文件默认 } = {}) {
  const 文本 = 读文本(文件) ?? 默认文本;
  const 行们 = 文本.split(/\r?\n/);
  const 块行 = 块.split(/\r?\n/);
  const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
  if (标题位置 < 0) {
    行们.unshift(...块行, "");
  } else {
    // 标题后面先留一个空行，再把新块放在所有旧内容前面。
    行们.splice(标题位置 + 1, 0, "", ...块行);
  }
  写文本安全(文件, 行们.join("\n"));
}

/**
 * 建一个「给主人」。
 * 取能力、发事件跟内核 ctx 一样；测试可以直接传假的发事件、取能力和「现在」。
 */
export function 建给主人({
  根,
  配置 = {},
  基础设置 = 默认设置,
  发事件,
  取能力,
  日志,
  现在,
} = {}) {
  if (!根) throw new Error("给主人需要项目根");

  const 设置 = 合设置(基础设置, 配置);
  const 数据目录 = path.join(根, "data", "插件", "给主人");
  const 信箱 = path.join(数据目录, "信箱.jsonl");
  const 给人看的文件 = path.resolve(根, 设置.文件);
  if (!(给人看的文件 === 根 || 给人看的文件.startsWith(根 + path.sep))) {
    throw new Error(`「文件」只能写在项目文件夹里：${设置.文件}`);
  }
  const 取现在 = typeof 现在 === "function" ? 现在 : () => new Date();

  function 记日志(消息, 数据) {
    try {
      日志?.(消息, 数据);
    } catch {
      // 记日志失败不能盖住原来的事。
    }
  }

  /** 编号：给主人-<时间戳>-<序号>；同一秒里再来一条，序号往上加。 */
  function 生成编号(时间戳) {
    const 前缀 = `给主人-${时间戳}`;
    let 最大 = 0;
    for (const 行 of 读jsonl(信箱)) {
      const 编号 = String(行?.编号 ?? "");
      if (!编号.startsWith(`${前缀}-`)) continue;
      const 数 = Number(编号.slice(前缀.length + 1));
      if (Number.isInteger(数) && 数 > 最大) 最大 = 数;
    }
    return `${前缀}-${String(最大 + 1).padStart(4, "0")}`;
  }

  function 找一条(编号) {
    const 要的 = String(编号 ?? "").trim();
    if (!要的) throw new Error("要写明消息编号");
    const 行们 = 读jsonl(信箱);
    const 位置 = 行们.findIndex((行) => 是对象(行) && 行.编号 === 要的);
    if (位置 < 0) throw new Error(`找不到这条消息：${要的}`);
    return { 行们, 位置 };
  }

  /** 给主人.说：校验 → 写文件 → 记信箱 → 发事件。 */
  function 说(参数 = {}) {
    if (!设置.开) return "给主人发消息的开关关着，先记进心声";

    const 种类 = typeof 参数.种类 === "string" ? 参数.种类.trim() : "";
    if (!四种种类.includes(种类)) {
      throw new Error(
        `「种类」只能是 ${四种种类.join(" / ")} 里的一个，收到的是「${种类 || "（空）"}」`,
      );
    }

    const 内容 = 参数.内容 === undefined || 参数.内容 === null ? "" : String(参数.内容);
    if (!内容.trim()) throw new Error("「内容」不能是空的：要跟主人说什么，写清楚");
    if (内容.length > 设置.内容最长字数) {
      throw new Error(
        `「内容」最多 ${设置.内容最长字数} 个字，这条写了 ${内容.length} 个字，请写短一点`,
      );
    }

    const 谁 = 检查板块名(参数.调用者?.名字 ?? 参数.谁 ?? 参数.板块);

    const 现在日期 = 取现在();
    if (!(现在日期 instanceof Date) || Number.isNaN(现在日期.getTime())) {
      throw new Error("现在的钟不对，记不了给主人的消息");
    }
    const 时间 = 现在日期.toISOString();
    const 编号 = 生成编号(编号时间(现在日期));

    const 块 = [
      `## ${本地时间(现在日期)} · ${谁} · ${种类}　${编号}`,
      内容,
    ].join("\n");
    文件顶部插一块(给人看的文件, 块);

    fs.mkdirSync(数据目录, { recursive: true });
    fs.appendFileSync(
      信箱,
      `${JSON.stringify({ 编号, 时间, 谁, 种类, 内容, 状态: "未读", 回话: [] })}\n`,
      "utf8",
    );

    try {
      发事件?.("给主人.新消息", { 编号, 时间, 谁, 种类, 内容 });
    } catch {
      // 事件发不出去，消息已经记下了，不能因此让「说」失败。
    }

    return { 编号, 时间 };
  }

  /** 给主人.列：信箱里的消息，最新在前。 */
  function 列(参数 = {}) {
    let 行们 = 读jsonl(信箱).filter(是对象);
    if (参数.只看未读 === true) 行们 = 行们.filter((行) => 行.状态 === "未读");
    行们.reverse();

    if (参数.条数 !== undefined && 参数.条数 !== null && 参数.条数 !== "") {
      const 条数 = 取正整数(参数.条数, null, "条数");
      行们 = 行们.slice(0, 条数);
    }
    return 行们;
  }

  /** 给主人.已读：把一条的状态改成「已读」。 */
  function 已读(参数 = {}) {
    const { 行们, 位置 } = 找一条(参数.编号);
    行们[位置].状态 = "已读";
    写jsonl(信箱, 行们);
    return { 已读: true, 编号: 行们[位置].编号, 状态: "已读" };
  }

  /** 给主人.回话：追加回话、状态改「已回」，再发进说话那个板块的主对话。 */
  async function 回话(参数 = {}) {
    const 内容 = 参数.内容 === undefined || 参数.内容 === null ? "" : String(参数.内容);
    if (!内容.trim()) throw new Error("「内容」不能是空的：主人回了什么，写清楚");
    const 从哪 =
      typeof 参数.从哪 === "string" && 参数.从哪.trim() ? 参数.从哪.trim() : "界面";

    const { 行们, 位置 } = 找一条(参数.编号);
    const 一条 = 行们[位置];
    if (!Array.isArray(一条.回话)) 一条.回话 = [];

    const 时间 = 取现在().toISOString();
    一条.回话.push({ 时间, 内容, 从哪 });
    一条.状态 = "已回";
    写jsonl(信箱, 行们);

    try {
      发事件?.("给主人.回话了", {
        编号: 一条.编号,
        时间,
        谁: 一条.谁,
        内容,
        从哪,
      });
    } catch {
      // 事件发不出去不影响回话已经记下。
    }

    let 发进对话 = false;
    let 说明 = "";
    if (设置.回话发进对话) {
      try {
        const 查对话 = await 取能力("板块.对话编号");
        const 查到 = await 查对话({ 名字: 一条.谁 });
        const 对话编号 = typeof 查到?.对话编号 === "string" ? 查到.对话编号 : "";
        if (!对话编号) {
          说明 = `板块「${一条.谁}」现在没有主对话`;
        } else {
          const 发一句 = await 取能力("发动机.发一句话");
          await 发一句({
            对话编号,
            文字: `主人回你（关于 ${一条.编号}）：${内容}`,
          });
          发进对话 = true;
        }
      } catch (错误) {
        说明 = 错误?.message ?? String(错误);
      }
      if (!发进对话) 记日志("回话发不进板块对话", { 编号: 一条.编号, 原因: 说明 });
    }

    return {
      回话了: true,
      编号: 一条.编号,
      状态: "已回",
      发进对话,
      ...(说明 ? { 说明 } : {}),
    };
  }

  return {
    设置,
    数据目录,
    信箱,
    文件: 给人看的文件,
    说,
    列,
    已读,
    回话,
  };
}
