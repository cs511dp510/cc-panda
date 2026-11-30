// 发消息：所有对外消息的唯一出口。
// 飞书只发本人私聊：配置里的 飞书.接收人 拆出来是唯一 chat_id、且命中本人前缀 → 放行，内容不拦；
//   接收人是别人或群 → 一律拒（不进待发），并记 data/插件/发消息/拒.jsonl。
// 频控默认「只记不拦」（防刷屏只记账）：一分钟一条 / 一天上限，超了照发、台账写「本次超频 N 条」；
//   改成 频控只记不拦: false 才挡下进待发。本人私聊真发失败也进待发（内容不丢）。
// 「出口」仍认「待发/飞书」：默认「待发」走只发本人的闸门；显式「飞书」保留老的手动直发出口（兼容旧用法）。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const 默认设置 = {
  待发目录: "共享/待发",
  台账: "共享/台账/对外消息.jsonl",
  出口: "待发",
  飞书: {
    开: false,
    app_id: "",
    app_secret: "",
    接收人: "",
    允许其他人: false,
    接口地址: "https://open.feishu.cn",
    超时毫秒: 10000,
  },
  直发: {
    开: true,
    本人前缀: "oc_self",
    一分钟一条: 1,
    一天上限: 20,
    超限攒批条数: 5,
    // 默认只记不拦：超频照发，台账留一句「本次超频 N 条」；改成 false 才落待发。
    频控只记不拦: true,
  },
  图片: {
    最大字节: 10 * 1024 * 1024,
    支持扩展名: ["png", "jpg", "jpeg", "webp"],
    上传超时毫秒: 30000,
    上传接口路径: "/open-apis/im/v1/images",
  },
};

const 支持的出口 = ["待发", "飞书"];

/** 秘钥兜底文件：data/ 不进 git，app_secret 写这里比写 config/本机.json 稳。 */
export const 密钥文件位置 = "data/插件/发消息/飞书密钥.json";

function 去空白文本(值, 兜底 = "") {
  const 文本 = typeof 值 === "string" ? 值.trim() : "";
  return 文本 || 兜底;
}

function 正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 飞书配置归整：坏值按默认算，不因为配置写错就崩。 */
function 归整飞书(原) {
  const 源 = 是对象(原) ? 原 : {};
  const 超时 = Number(源.超时毫秒);
  return {
    开: 源.开 === true,
    app_id: 去空白文本(源.app_id),
    app_secret: 去空白文本(源.app_secret),
    接收人: 去空白文本(源.接收人),
    // 以后真要发群/别人再打开；默认 false，飞书只发本人。
    允许其他人: 源.允许其他人 === true,
    接口地址: 去空白文本(源.接口地址, "https://open.feishu.cn").replace(/\/+$/, ""),
    超时毫秒: Number.isFinite(超时) && 超时 > 0 ? 超时 : 10000,
  };
}

/** 直发阈值归整：坏值按兜底默认算；开/频控只记不拦 默认 true，只有显式 false 才关。 */
function 归整直发(原) {
  const 源 = 是对象(原) ? 原 : {};
  return {
    开: 源.开 !== false,
    本人前缀: 去空白文本(源.本人前缀, "oc_self"),
    一分钟一条: 正整数(源.一分钟一条, 1),
    一天上限: 正整数(源.一天上限, 20),
    超限攒批条数: 正整数(源.超限攒批条数, 5),
    频控只记不拦: 源.频控只记不拦 !== false,
  };
}

/** 发图的数字/白名单归整：坏值按兜底默认算，扩展名统一小写去点。 */
function 归整图片(原, 兜底 = 默认设置.图片) {
  const 源 = 是对象(原) ? 原 : {};
  const 最大字节 = Number(源.最大字节);
  const 上传超时 = Number(源.上传超时毫秒);
  const 扩展名们 = Array.isArray(源.支持扩展名)
    ? 源.支持扩展名
        .map((项) => String(项 ?? "").trim().replace(/^\.+/, "").toLowerCase())
        .filter(Boolean)
    : [];
  const 上传路径 = 去空白文本(源.上传接口路径);
  return {
    最大字节: Number.isFinite(最大字节) && 最大字节 > 0 ? Math.floor(最大字节) : 兜底.最大字节,
    支持扩展名: 扩展名们.length ? 扩展名们 : [...兜底.支持扩展名],
    上传超时毫秒: Number.isFinite(上传超时) && 上传超时 > 0 ? 上传超时 : 兜底.上传超时毫秒,
    上传接口路径: (上传路径 || 兜底.上传接口路径).startsWith("/")
      ? 上传路径 || 兜底.上传接口路径
      : `/${上传路径}`,
  };
}

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`发消息的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("发消息的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

/** 默认设置 + config/本机.json 里的「发消息」对象或同名字段，后者覆盖前者。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.发消息) ? 源.发消息 : 源;
  const 结果 = { ...默认 };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(局部, 键)) 结果[键] = 局部[键];
  }
  const 出口原文 = 去空白文本(结果.出口, 默认.出口 || "待发");
  const 飞书默认 = 是对象(默认.飞书) ? 默认.飞书 : 默认设置.飞书;
  const 直发默认 = 是对象(默认.直发) ? 默认.直发 : 默认设置.直发;
  return {
    待发目录:
      typeof 结果.待发目录 === "string" && 结果.待发目录.trim()
        ? 结果.待发目录.trim()
        : 默认.待发目录,
    台账:
      typeof 结果.台账 === "string" && 结果.台账.trim() ? 结果.台账.trim() : 默认.台账,
    // 写了不认识的出口就按「待发」算：宁可多等主人一次，也不许悄悄真发出去。
    出口: 支持的出口.includes(出口原文) ? 出口原文 : "待发",
    飞书: 归整飞书(
      // 本机只写了一个字段（比如只改超时）也照旧保住其他默认值。
      是对象(结果.飞书) ? { ...飞书默认, ...结果.飞书 } : 飞书默认,
    ),
    直发: 归整直发(
      // 阈值只认 config/本机.json → 发消息.直发，这里把缺的字段用兜底补齐。
      是对象(结果.直发) ? { ...直发默认, ...结果.直发 } : 直发默认,
    ),
    图片: 归整图片(
      // 发图的数字/白名单也只认 config/本机.json → 发消息.图片。
      是对象(结果.图片) ? { ...(默认.图片 ?? 默认设置.图片), ...结果.图片 } : 默认.图片 ?? 默认设置.图片,
    ),
  };
}

function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
  } catch {
    return null;
  }
}

function 写文本(路径, 文本) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 文本, "utf8");
}

// 密钥规则照 插件/硬底线/ 的密钥规则抄一份。不 import 硬底线的代码，插件之间只按名字说话。
const 密钥规则 = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "私钥"],
  [/sk-ant-[A-Za-z0-9_-]{10,}/, "Anthropic 密钥"],
  [/sk-[A-Za-z0-9_-]{16,}/, "sk- 密钥"],
  [/ghp_[A-Za-z0-9]{20,}/, "GitHub 密钥"],
  [/github_pat_[A-Za-z0-9_]{20,}/, "GitHub 密钥"],
  [/AKIA[0-9A-Z]{16}/, "AWS 密钥"],
  [/xox[bp]-[A-Za-z0-9-]{10,}/, "Slack 密钥"],
  [/Bearer\s+[A-Za-z0-9._~+\/=-]{20,}/i, "Bearer token"],
];

const 登录信息规则 = [
  [/\b(password|passwd|pwd|passcode|secret|token|api[_-]?key|cookie|session(?:[_-]?id)?)\s*[:：=]\s*\S+/i, "登录信息"],
  [/(密码|口令|验证码|登录名|账号|账户|用户名|密钥|令牌)\s*[:：=]\s*\S+/, "登录信息"],
  [/\bAuthorization\s*:/i, "登录信息"],
];

const 手机号规则 = /(?:^|[^\d])1[3-9]\d{9}(?!\d)/;

/** 查内容能不能进待发。返回 null 表示能，返回字符串表示拒的理由。 */
export function 检查内容(内容) {
  const 文本 = String(内容 ?? "");
  for (const [规则, 说明] of 密钥规则) {
    if (规则.test(文本)) return `内容里有${说明}，不能发`;
  }
  for (const [规则, 说明] of 登录信息规则) {
    if (规则.test(文本)) return `内容里有${说明}，不能发`;
  }
  if (手机号规则.test(文本)) return "内容里有手机号，不能发";
  if (文本.includes("个人层")) return "内容里有个人层的东西，不能发";
  return null;
}

/**
 * 本人私聊放行时，内容本来会被拦下的，台账里留一句人话：
 * 「含密钥，已发本人」「含个人层，已发本人」……干净内容返回空字符串。
 */
function 本人放行备注(内容) {
  const 文本 = String(内容 ?? "");
  for (const [规则] of 密钥规则) {
    if (规则.test(文本)) return "含密钥，已发本人";
  }
  for (const [规则] of 登录信息规则) {
    if (规则.test(文本)) return "含登录信息，已发本人";
  }
  if (手机号规则.test(文本)) return "含手机号，已发本人";
  if (文本.includes("个人层")) return "含个人层，已发本人";
  return "";
}

/** 留痕只留摘要：sha256 前 8 位 + 原文字数，绝不落原文。 */
function 内容摘要(内容) {
  const 文本 = String(内容 ?? "");
  const 哈希 = crypto.createHash("sha256").update(文本, "utf8").digest("hex").slice(0, 8);
  return `${哈希}/${[...文本].length}字`;
}

function 补两位(数) {
  return String(数).padStart(2, "0");
}

function 时间戳(日期 = new Date()) {
  return `${日期.getFullYear()}${补两位(日期.getMonth() + 1)}${补两位(日期.getDate())}-${补两位(
    日期.getHours(),
  )}${补两位(日期.getMinutes())}${补两位(日期.getSeconds())}`;
}

function 安全文件名(文本) {
  return String(文本 ?? "")
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "未知平台";
}

function 项目相对(根, 绝对) {
  return path.relative(根, 绝对).split(path.sep).join("/");
}

function 取字段(文本, 名) {
  const 匹配 = new RegExp(`^${名}：(.*)$`, "m").exec(文本 ?? "");
  return 匹配 ? 匹配[1].trim() : "";
}

function 取内容(文本) {
  const 位置 = String(文本 ?? "").indexOf("内容：");
  if (位置 < 0) return "";
  return String(文本).slice(位置 + "内容：".length).replace(/^\r?\n/, "").trim();
}

/** 从 data/插件/发消息/飞书密钥.json 读密钥；文件不在就是空对象。 */
function 读密钥文件(根) {
  const 文本 = 读文本(path.join(根, 密钥文件位置));
  if (文本 === null) return {};
  try {
    const 内容 = JSON.parse(文本);
    return 是对象(内容) ? 内容 : {};
  } catch {
    return {};
  }
}

/** 一条配置算不算齐：开、app_id、app_secret、接收人 缺一样都算没齐。 */
function 配置齐不齐(飞书) {
  return Boolean(飞书.开 && 飞书.app_id && 飞书.app_secret && 飞书.接收人);
}

/**
 * 接收人写法：oc_ 开头当 chat_id，ou_ 开头当 open_id；也认 chat_id:xxx / open_id:xxx。
 * 多个值（逗号/分号/空白拼起来）只标出来，绝不当成一个接收人用。
 */
function 拆接收人(接收人) {
  const 原文 = String(接收人 ?? "").trim();
  if (!原文) return { 类型: "open_id", 值: "", 多个: false };
  const 带前缀 = /^(chat_id|open_id|email|user_id|union_id)\s*[:：]\s*(.*)$/i.exec(原文);
  let 类型;
  let 值;
  if (带前缀) {
    类型 = 带前缀[1].toLowerCase();
    值 = 带前缀[2].trim();
  } else {
    值 = 原文;
    类型 = 值.startsWith("oc_") ? "chat_id" : "open_id";
  }
  const 多个 = /[,，;；\s]/.test(值);
  return { 类型, 值, 多个 };
}

/**
 * 全文件唯一一处判「是不是私聊本人」。
 * 判的是真正发出去的 receive_id（配置里的 飞书.接收人），不是「给谁」字段。
 * 要求：拆出来结果唯一、且是 chat_id、且前缀命中；多值一律不算。
 */
function 是不是私聊本人(飞书, 直发 = {}) {
  const { 类型, 值, 多个 } = 拆接收人(飞书?.接收人);
  if (多个) return false;
  if (类型 !== "chat_id") return false;
  const 前缀 = String(直发?.本人前缀 ?? "").trim();
  if (!前缀) return false;
  return 值.startsWith(前缀);
}

function 解析待发(根, 文件, 文本) {
  return {
    编号: path.basename(文件),
    文件: 项目相对(根, 文件),
    状态: 取字段(文本, "状态"),
    平台: 取字段(文本, "平台"),
    发给谁: 取字段(文本, "发给谁"),
    时间: 取字段(文本, "时间"),
    内容: 取内容(文本),
  };
}

/** 建一个发消息核心。 */
export function 建发消息({ 根, 配置 = {}, 基础设置 = 默认设置, 日志 } = {}) {
  if (!根) throw new Error("发消息需要项目根");
  const 设置 = 合设置(基础设置, 配置);
  const 待发目录 = path.resolve(根, 设置.待发目录);
  const 台账 = path.resolve(根, 设置.台账);
  const 拒的日志 = path.join(根, "data", "插件", "发消息", "拒.jsonl");

  function 记拒绝(平台, 给谁, 原因, 类型, 内容) {
    try {
      fs.mkdirSync(path.dirname(拒的日志), { recursive: true });
      fs.appendFileSync(
        拒的日志,
        `${JSON.stringify({
          时间: new Date().toISOString(),
          类型,
          平台,
          给谁,
          原因,
          摘要: 内容摘要(内容),
        })}\n`,
        "utf8",
      );
    } catch {
      // 记拒收日志失败不影响拒。
    }
    日志?.("拒", 原因, { 平台, 给谁, 类型 });
  }

  /** 从 data/插件/发消息/飞书密钥.json 补齐 app_secret（config 里没写的时候才用）。 */
  function 补齐飞书密钥(飞书) {
    if (飞书.app_secret) return 飞书;
    const 密钥 = 读密钥文件(根);
    return {
      ...飞书,
      app_id: 飞书.app_id || 去空白文本(密钥.app_id),
      app_secret: 去空白文本(密钥.app_secret),
    };
  }

  /** 打一下就跑，网络错/超时都换成说人话的错，错误里不带密钥。 */
  async function 打一下(地址, 选项, 超时, 阶段) {
    try {
      return await fetch(地址, 选项);
    } catch (错误) {
      const 名 = String(错误?.name ?? "");
      const 文本 = String(错误?.message ?? 错误);
      if (名 === "TimeoutError" || 名 === "AbortError" || /abort|timeout/i.test(文本)) {
        throw new Error(`${阶段}超时（${超时}毫秒）`);
      }
      throw new Error(`${阶段}失败：${文本}`);
    }
  }

  /** 拿 tenant_access_token。失败就抛，错误里不带密钥。 */
  async function 取飞书令牌(飞书) {
    const 超时 = 飞书.超时毫秒;

    const 取令牌 = await 打一下(
      `${飞书.接口地址}/open-apis/auth/v3/tenant_access_token/internal`,
      {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ app_id: 飞书.app_id, app_secret: 飞书.app_secret }),
        signal: AbortSignal.timeout(超时),
      },
      超时,
      "拿 tenant_access_token",
    );
    let 令牌体 = null;
    try {
      令牌体 = await 取令牌.json();
    } catch {
      令牌体 = null;
    }
    if (!取令牌.ok) {
      throw new Error(
        `拿 tenant_access_token 失败：HTTP ${取令牌.status}${令牌体?.msg ? ` ${令牌体.msg}` : ""}`,
      );
    }
    const 令牌 = 去空白文本(令牌体?.tenant_access_token);
    if (!令牌) {
      throw new Error(`拿 tenant_access_token 失败：${令牌体?.msg || `code ${令牌体?.code ?? "未知"}`}`);
    }
    return 令牌;
  }

  /** 真发一条消息体（文字或图片）。失败就抛，错误里不带密钥。返回 { message_id }。 */
  async function 发消息体(令牌, 拆, 消息体, 飞书, 阶段) {
    const 超时 = 飞书.超时毫秒;
    const 发出 = await 打一下(
      `${飞书.接口地址}/open-apis/im/v1/messages?receive_id_type=${encodeURIComponent(拆.类型)}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json; charset=utf-8",
          authorization: `Bearer ${令牌}`,
        },
        body: JSON.stringify({ receive_id: 拆.值, ...消息体 }),
        signal: AbortSignal.timeout(超时),
      },
      超时,
      阶段,
    );
    let 发送体 = null;
    try {
      发送体 = await 发出.json();
    } catch {
      发送体 = null;
    }
    if (!发出.ok) {
      throw new Error(`${阶段}失败：HTTP ${发出.status}${发送体?.msg ? ` ${发送体.msg}` : ""}`);
    }
    if (发送体 && 发送体.code !== undefined && 发送体.code !== 0) {
      throw new Error(`${阶段}失败：code ${发送体.code} ${发送体.msg ?? ""}`.trim());
    }
    return { message_id: 发送体?.data?.message_id ?? "" };
  }

  /** 真发一条文字。失败就抛，错误里不带密钥。返回 { message_id }。 */
  async function 发飞书(内容, 飞书) {
    const 拆 = 拆接收人(飞书.接收人);
    if (拆.多个) throw new Error("接收人是多值（逗号/分号/空白分隔），不能当一个人发");
    const 令牌 = await 取飞书令牌(飞书);
    return 发消息体(
      令牌,
      拆,
      { msg_type: "text", content: JSON.stringify({ text: 内容 }) },
      飞书,
      "飞书发消息",
    );
  }

  /**
   * 真发一张图：照飞书官方两步——先 POST im/v1/images（multipart, image_type=message）拿 image_key，
   * 再发 msg_type="image"、content={"image_key":"..."}。文字非空就先发文字，内容不丢。
   * 返回 { message_id（图片那条）, image_key, 文字消息编号 }。
   */
  async function 发飞书图(内容, 图片, 飞书) {
    const 拆 = 拆接收人(飞书.接收人);
    if (拆.多个) throw new Error("接收人是多值（逗号/分号/空白分隔），不能当一个人发");
    const 令牌 = await 取飞书令牌(飞书);
    let 文字消息编号 = "";
    if (String(内容 ?? "").trim()) {
      const 文字回 = await 发消息体(
        令牌,
        拆,
        { msg_type: "text", content: JSON.stringify({ text: 内容 }) },
        飞书,
        "飞书发消息",
      );
      文字消息编号 = 文字回.message_id;
    }
    const image_key = await 上传图片(令牌, 图片, 飞书);
    const 图表回 = await 发消息体(
      令牌,
      拆,
      { msg_type: "image", content: JSON.stringify({ image_key }) },
      飞书,
      "飞书发图片",
    );
    return { message_id: 图表回.message_id, image_key, 文字消息编号 };
  }

  /** 上传一张图拿 image_key。失败就抛，错误里不带密钥。 */
  async function 上传图片(令牌, 图片, 飞书) {
    const 缓冲 = fs.readFileSync(图片.绝对);
    const 类型表 = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
    const 表单 = new FormData();
    表单.append("image_type", "message");
    表单.append(
      "image",
      new Blob([缓冲], { type: 类型表[图片.扩展名] ?? "application/octet-stream" }),
      path.basename(图片.绝对),
    );
    const 超时 = 设置.图片.上传超时毫秒;
    const 回应 = await 打一下(
      `${飞书.接口地址}${设置.图片.上传接口路径}`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${令牌}` },
        body: 表单,
        signal: AbortSignal.timeout(超时),
      },
      超时,
      "上传图片",
    );
    let 体 = null;
    try {
      体 = await 回应.json();
    } catch {
      体 = null;
    }
    if (!回应.ok) {
      throw new Error(`上传图片失败：HTTP ${回应.status}${体?.msg ? ` ${体.msg}` : ""}`);
    }
    if (体 && 体.code !== undefined && 体.code !== 0) {
      throw new Error(`上传图片失败：code ${体.code} ${体.msg ?? ""}`.trim());
    }
    const key = 去空白文本(体?.data?.image_key);
    if (!key) throw new Error("上传图片失败：没拿到 image_key");
    return key;
  }

  function 记对外台账(记录) {
    try {
      fs.mkdirSync(path.dirname(台账), { recursive: true });
      fs.appendFileSync(台账, `${JSON.stringify(记录)}\n`, "utf8");
    } catch {
      // 台账写不进去不能挡住放行/撤回本身。
    }
  }

  /** 频控只认一处账：共享/台账/对外消息.jsonl 里 出口=直发 且 状态=已发 的行。 */
  function 读台账行() {
    const 文本 = 读文本(台账);
    if (!文本) return [];
    return 文本
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => {
        try {
          return JSON.parse(行);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  function 数直发(行们, 毫秒) {
    const 起点 = Date.now() - 毫秒;
    return 行们.filter((行) => {
      if (行.出口 !== "直发" || 行.状态 !== "已发") return false;
      const 时间 = Date.parse(行.时间);
      return Number.isFinite(时间) && 时间 >= 起点;
    }).length;
  }

  /** 已经因为「一天到上限」攒在待发里的条数（只用来提示够不够一批，不另存状态）。 */
  function 数攒批待发() {
    try {
      return fs
        .readdirSync(待发目录, { withFileTypes: true })
        .filter((项) => 项.isFile() && 项.name.endsWith(".md"))
        .map((项) => 读文本(path.join(待发目录, 项.name)) ?? "")
        .filter((文本) => /^状态：待发/m.test(文本) && 文本.includes("一天到上限")).length;
    } catch {
      return 0;
    }
  }

  /**
   * 频控判定。只从 共享/台账/对外消息.jsonl 数 出口=直发 且 状态=已发 的行，不另存状态。
   * 超几条 = 这回是第几条超出来的（已发数 - 阈值 + 1），台账里写「本次超频 N 条」用它。
   */
  function 频控判定() {
    const 行们 = 读台账行();
    const 一分钟数 = 数直发(行们, 60 * 1000);
    if (一分钟数 >= 设置.直发.一分钟一条) {
      return {
        挡: true,
        原因: "一分钟内已发过",
        标记: "一分钟内已发过",
        超几条: 一分钟数 - 设置.直发.一分钟一条 + 1,
      };
    }
    const 一天数 = 数直发(行们, 24 * 60 * 60 * 1000);
    if (一天数 >= 设置.直发.一天上限) {
      const 已攒 = 数攒批待发() + 1;
      const 够一批 = 已攒 >= 设置.直发.超限攒批条数;
      return {
        挡: true,
        原因: "一天到上限",
        标记: 够一批
          ? `一天到上限，已攒 ${已攒} 条，够一批了，等主人一次看`
          : `一天到上限，已攒 ${已攒} 条`,
        超几条: 一天数 - 设置.直发.一天上限 + 1,
      };
    }
    return { 挡: false };
  }

  /** 写一条待发；备注用来标「为什么没当场发」（一分钟内已发过、一天到上限、发送失败先留等）。 */
  function 写待发({ 平台, 给谁, 内容, 备注, 图片 }) {
    const 基础名 = `${时间戳()}-${安全文件名(平台)}`;
    fs.mkdirSync(待发目录, { recursive: true });
    let 文件 = path.join(待发目录, `${基础名}.md`);
    let 序号 = 2;
    while (fs.existsSync(文件)) {
      文件 = path.join(待发目录, `${基础名}-${序号}.md`);
      序号 += 1;
    }

    const 行们 = [
      "状态：待发",
      `发给谁：${给谁}`,
      `平台：${平台}`,
      `时间：${new Date().toISOString()}`,
    ];
    if (备注) 行们.push(`备注：${备注}`);
    if (图片) 行们.push(`图片：${图片}`);
    行们.push("内容：", 内容, "");
    写文本(文件, 行们.join("\n"));

    return {
      结果: "已进待发，等主人看",
      待发: true,
      文件: 项目相对(根, 文件),
      平台,
      给谁,
      出口: "待发",
      ...(备注 ? { 备注 } : {}),
      ...(图片 ? { 图片 } : {}),
    };
  }

  /**
   * 发图前先验：路径在不在、是不是文件、扩展名白名单、字节上限。
   * 通过返回 { 好:true, 绝对, 字节数, 扩展名 }；不过返回 { 好:false, 原因 }（原因要说人话）。
   */
  function 图片校验(路径原文) {
    const 输入 = String(路径原文 ?? "").trim();
    if (!输入) return { 好: false, 原因: "图片路径是空的" };
    const 绝对 = path.isAbsolute(输入) ? path.normalize(输入) : path.resolve(根, 输入);
    let 状态 = null;
    try {
      状态 = fs.statSync(绝对);
    } catch {
      return { 好: false, 原因: `图片路径不存在：${输入}` };
    }
    if (!状态.isFile()) return { 好: false, 原因: `图片路径不是个文件：${输入}` };
    const 扩展名 = path.extname(绝对).slice(1).toLowerCase();
    const 白名单 = 设置.图片.支持扩展名;
    if (!扩展名 || !白名单.includes(扩展名)) {
      return {
        好: false,
        原因: `不是支持的图片格式（只认 ${白名单.join("/")}）：${输入}`,
      };
    }
    if (状态.size > 设置.图片.最大字节) {
      return {
        好: false,
        原因: `图片太大（${状态.size} 字节，上限 ${设置.图片.最大字节} 字节）：${输入}`,
      };
    }
    return { 好: true, 绝对, 字节数: 状态.size, 扩展名 };
  }

  async function 发(参数 = {}) {
    const 平台 = String(参数.平台 ?? "").trim();
    const 给谁 = String(参数.给谁 ?? "").trim();
    const 内容 = String(参数.内容 ?? "");
    const 图片原文 = typeof 参数.图片 === "string" ? 参数.图片.trim() : "";
    if (!平台) throw new Error("要写明发到哪个平台");
    if (!给谁) throw new Error("要写明发给谁");
    if (!内容.trim() && !图片原文) throw new Error("内容不能是空的（文字和图片至少给一样）");

    // 图片先验，验不过带着具体理由进待发（内容不丢），同时记一行拒。
    const 图片 = 图片原文 ? 图片校验(图片原文) : null;
    const 图片坏 = Boolean(图片 && !图片.好);
    const 图片拒 = () => {
      const 原因 = `图片没能发：${图片.原因}`;
      记拒绝(平台, 给谁, 原因, "图片", 内容 || 图片原文);
      return {
        ...写待发({ 平台, 给谁, 内容, 备注: 原因, 图片: 图片原文 }),
        已发: false,
        原因,
      };
    };

    const 飞书 = 补齐飞书密钥(设置.飞书);
    const 齐 = 配置齐不齐(飞书);
    const 拆 = 拆接收人(飞书.接收人);
    // 全文件唯一一处判「是不是私聊本人」；只认配置里的 receive_id，不认「给谁」。
    const 是本人 = 是不是私聊本人(飞书, 设置.直发);
    // 本人私聊内容不拦；真发出去时在台账里留一句「含密钥，已发本人」这种话。
    const 放行备注 = 是本人 ? 本人放行备注(内容) : "";

    // 显式「飞书」出口：保留老的手动直发（兼容旧用法）。
    // 接收人的硬闸门在下面的「待发」自动出口；这里仍先过内容检查，多值也不许当一个人发。
    if (设置.出口 === "飞书" && 齐) {
      if (!是本人) {
        const 原因 = 检查内容(内容);
        if (原因) {
          记拒绝(平台, 给谁, 原因, "内容", 内容);
          return { 结果: `已拒: ${原因}`, 待发: false, 原因 };
        }
      }
      if (拆.多个) {
        return 写待发({ 平台, 给谁, 内容, 备注: "接收人是多值，不能直发", 图片: 图片原文 });
      }
      if (图片坏) return 图片拒();
      try {
        const 回 = 图片 ? await 发飞书图(内容, 图片, 飞书) : await 发飞书(内容, 飞书);
        const 备注串 = [放行备注, 回.文字消息编号 ? `文字消息编号=${回.文字消息编号}` : ""]
          .filter(Boolean)
          .join("；");
        记对外台账({
          时间: new Date().toISOString(),
          平台,
          给谁,
          内容,
          ...(回.image_key ? { 图片: 项目相对(根, 图片.绝对), image_key: 回.image_key } : {}),
          出口: "飞书",
          消息编号: 回.message_id,
          状态: "已发",
          ...(备注串 ? { 备注: 备注串 } : {}),
        });
        return {
          结果: "已发",
          已发: true,
          待发: false,
          出口: "飞书",
          消息编号: 回.message_id,
          ...(回.image_key ? { image_key: 回.image_key } : {}),
        };
      } catch (错误) {
        const 说明 = String(错误?.message ?? 错误);
        记对外台账({
          时间: new Date().toISOString(),
          平台,
          给谁,
          内容,
          ...(图片 ? { 图片: 项目相对(根, 图片.绝对) } : {}),
          出口: "飞书",
          状态: "发送失败",
          原因: 说明,
        });
        return 图片
          ? {
              ...写待发({ 平台, 给谁, 内容, 备注: `发送失败，先留待发：${说明}`, 图片: 图片原文 }),
              已发: false,
              原因: 说明,
            }
          : { 结果: `发送失败: ${说明}`, 已发: false, 待发: false, 出口: "飞书", 原因: 说明 };
      }
    }

    // 默认「待发」出口：只发本人私聊。飞书没开/没配齐/直发关掉就照旧进待发。
    if (设置.出口 === "待发" && 设置.直发.开 && 齐) {
      // 接收人不是本人私聊（别人、群、多值拼接）→ 默认一律拒，不进待发。
      // 只有显式把 飞书.允许其他人 打开，才走「非本人 + 内容检查」的老路。
      if (!是本人 && !设置.飞书.允许其他人) {
        const 原因 = "飞书只发本人";
        记拒绝(平台, 给谁, 原因, "接收人", 内容);
        return { 结果: `已拒：${原因}`, 已拒: true, 待发: false, 出口: "待发", 原因 };
      }
      if (!是本人) {
        const 原因 = 检查内容(内容);
        if (原因) {
          记拒绝(平台, 给谁, 原因, "内容", 内容);
          return { 结果: `已拒: ${原因}`, 待发: false, 原因 };
        }
      }

      // 图片验不过（路径/格式/大小）：带具体理由进待发，内容不丢，同时记一行拒。
      if (图片坏) return 图片拒();

      // 频控：防刷屏。阈值只认 config/本机.json → 发消息.直发，代码里只有兜底默认。
      // 默认「只记不拦」：超频照发，台账写「本次超频 N 条」；改成 false 才挡下进待发。
      const 频 = 频控判定();
      const 超频备注 = 频.挡 ? `本次超频 ${频.超几条} 条` : "";
      if (频.挡 && !设置.直发.频控只记不拦) {
        记拒绝(平台, 给谁, 频.原因, "频控", 内容);
        return 写待发({ 平台, 给谁, 内容, 备注: 频.标记 });
      }

      // 本人私聊 + 频控过了（或只记不拦）：真发，内容里的密钥/个人层也照发，台账留一句。
      const 备注 = [放行备注, 超频备注].filter(Boolean).join("；");
      try {
        const 回 = 图片 ? await 发飞书图(内容, 图片, 飞书) : await 发飞书(内容, 飞书);
        const 文字备注 = 回.文字消息编号 ? `文字消息编号=${回.文字消息编号}` : "";
        记对外台账({
          时间: new Date().toISOString(),
          平台,
          给谁,
          内容,
          ...(回.image_key ? { 图片: 项目相对(根, 图片.绝对), image_key: 回.image_key } : {}),
          出口: "直发",
          消息编号: 回.message_id,
          状态: "已发",
          ...(备注 || 文字备注
            ? { 备注: [备注, 文字备注].filter(Boolean).join("；") }
            : {}),
        });
        return {
          结果: "已发",
          已发: true,
          待发: false,
          出口: "直发",
          消息编号: 回.message_id,
          ...(回.image_key ? { image_key: 回.image_key } : {}),
        };
      } catch (错误) {
        const 说明 = String(错误?.message ?? 错误);
        记对外台账({
          时间: new Date().toISOString(),
          平台,
          给谁,
          内容,
          ...(图片 ? { 图片: 项目相对(根, 图片.绝对) } : {}),
          出口: "直发",
          状态: "发送失败",
          原因: 说明,
        });
        // 本人私聊但真发失败：唯一还会进待发的情况，内容不丢。
        return {
          ...写待发({ 平台, 给谁, 内容, 备注: `发送失败，先留待发：${说明}`, 图片: 图片原文 }),
          已发: false,
          原因: 说明,
        };
      }
    }

    // 其它情况（飞书没开/没配齐/直发关掉/不认识的出口）：照旧先查内容，再进待发。
    const 原因 = 检查内容(内容);
    if (原因) {
      记拒绝(平台, 给谁, 原因, "内容", 内容);
      return { 结果: `已拒: ${原因}`, 待发: false, 原因 };
    }

    return 写待发({ 平台, 给谁, 内容, 图片: 图片原文 });
  }

  function 列待发() {
    let 项们 = [];
    try {
      项们 = fs.readdirSync(待发目录, { withFileTypes: true });
    } catch {
      return [];
    }
    return 项们
      .filter((项) => 项.isFile() && 项.name.endsWith(".md"))
      .map((项) => path.join(待发目录, 项.name))
      .map((文件) => {
        const 文本 = 读文本(文件) ?? "";
        return 解析待发(根, 文件, 文本);
      })
      .filter((项) => 项.状态 === "待发")
      .sort((甲, 乙) => 乙.编号.localeCompare(甲.编号, "zh"));
  }

  /** 只认 共享/待发/ 里的文件；外面的路径一律拒绝。 */
  function 找待发文件(值) {
    if (typeof 值 !== "string" || !值.trim()) throw new Error("要写明待发文件");
    const 输入 = 值.trim();
    const 候选 = [];
    if (path.isAbsolute(输入)) {
      候选.push(path.normalize(输入));
    } else {
      候选.push(path.resolve(根, 输入));
      候选.push(path.resolve(待发目录, 输入));
    }
    const 待发真 = fs.existsSync(待发目录) ? fs.realpathSync(待发目录) : path.resolve(待发目录);
    for (const 文件 of 候选) {
      if (!fs.existsSync(文件)) continue;
      const 真 = fs.realpathSync(文件);
      if (!(真 === 待发真 || 真.startsWith(待发真 + path.sep))) {
        throw new Error(`只能处理 共享/待发/ 里的文件：${值}`);
      }
      return 真;
    }
    throw new Error(`找不到待发文件：${值}`);
  }

  /** 改状态：第一行是「状态：...」。文件不删、不挪。 */
  function 改状态(文件, 旧状态, 新状态) {
    const 文本 = 读文本(文件) ?? "";
    const 行们 = 文本.split(/\r?\n/);
    if (行们[0]?.trim() !== `状态：${旧状态}`) {
      throw new Error(`这条状态不是「${旧状态}」，先不动：${行们[0] ?? "（空文件）"}`);
    }
    行们[0] = `状态：${新状态}`;
    写文本(文件, 行们.join("\n"));
    return 解析待发(根, 文件, 行们.join("\n"));
  }

  function 放行(参数 = {}) {
    const 文件 = 找待发文件(参数.文件);
    const 条 = 改状态(文件, "待发", "主人同意发");
    记对外台账({
      时间: new Date().toISOString(),
      文件: 条.文件,
      平台: 条.平台,
      给谁: 条.发给谁,
      内容: 条.内容,
      状态: "已同意，通道未接",
    });
    return { 放行了: true, 文件: 条.文件 };
  }

  function 撤回(参数 = {}) {
    const 文件 = 找待发文件(参数.文件);
    const 条 = 改状态(文件, "待发", "已撤回");
    记对外台账({
      时间: new Date().toISOString(),
      文件: 条.文件,
      平台: 条.平台,
      给谁: 条.发给谁,
      内容: 条.内容,
      状态: "已撤回",
    });
    return { 撤回了: true, 文件: 条.文件 };
  }

  return { 设置, 待发目录, 台账, 发, 列待发, 放行, 撤回, 找待发文件 };
}
