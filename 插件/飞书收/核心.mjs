// 飞书收：用飞书官方 SDK 的长连接（WebSocket）收消息，记一行台账、回一句。
// 不 import 别的插件，也不碰别的板块：只认能力名、事件和设置。
// 凭证从 data/插件/发消息/飞书密钥.json 读，永不打印、不写日志。
//
// 三样本事（参考 Hermes 的 feishu adapter，但按单实例简化）：
//   1. 消息去重：同一条 message_id 只处理一次，重启后仍认得（见过.json + 锁文件 + 只留最近 N 条）。
//   2. 回复回退：reply 撞上 230011（被撤回）/ 231003（找不到）就改成 create 发新消息。
//   3. 类型归一：text / post / merge_forward / share_chat / interactive / image 都归一成同一结构。
//   4. 表情回应：处理中在用户消息上挂 Typing；答完摘掉 Typing，成功挂 DONE、失败挂 CrossMark，
//      这两个挂上就常驻不摘（开关 表情回应.常驻，默认开；关掉回到旧行为：成功不另挂）。
import fs from "node:fs";
import path from "node:path";

// 语音转写在同目录的子模块里。跟 index.js 导入 核心 一样带版本号：热换插件时子模块不再命中旧缓存。
const 语音模块 = await import(`./语音转写.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

/** 跟 默认设置.json 保持一致；config/本机.json 的「飞书收」字段可以覆盖。 */
export const 默认设置 = {
  开: false,
  收到就回: "收到，我在。",
  台账: "data/插件/飞书收/收到.jsonl",
  连接日志: "data/插件/飞书收/日志.jsonl",
  密钥: "data/插件/发消息/飞书密钥.json",
  文字摘要最长: 120,
  // 专用对话：飞书本人的私聊只进这一条，不跟板块常驻对话挤在一起。
  // 对话编号写在这（空就用 对话名）；对话名 默认「飞书-脑壳」。
  对话编号: "",
  对话名: "飞书-脑壳",
  // 等回答多久：飞书是手机上说话，本来慢，单独设，跟聊天那套 90 秒不共用。
  等回答秒: 270,
  // 审计只记不拦：谁、何时、说了什么、回了什么，各写一行；不进台账、不挡消息。
  审计: { 开: true, 文件: "data/插件/飞书收/审计.jsonl", 每行最多字: 2000 },
  // 同一条 message_id 只处理一次；记哪几条、记多少由这里定。
  去重: { 开: true, 最多记几条: 500, 文件: "data/插件/飞书收/见过.json" },
  // 消息合并：同一会话连着来的几条，等一小会儿合成一批再往下送（回一次、问脑壳一次）。
  // 延迟毫秒 设 0 或 开=false 就回到逐条处理；批里保留每条的时间和顺序。
  合并: { 开: true, 延迟毫秒: 800, 最多条数: 6, 总字数: 2000 },
  // reply 目标被撤回 / 找不到时，改成往同一个 chat 发新消息。
  回复回退: { 开: true },
  // 收到就在用户消息上挂表情：处理中 Typing；答完摘掉 Typing，成功挂 DONE、失败挂 CrossMark。
  // 常驻=true（默认）时 DONE / CrossMark 挂上就不摘，留着当「连接是通的」的凭证；
  // 设成 false 回到旧行为：成功不另挂，挂上的失败表情也只在缓存里等着被摘。
  表情回应: {
    开: true,
    常驻: true,
    收到表情: "Typing",
    成功表情: "DONE",
    失败表情: "CrossMark",
    最多记几条: 1024,
  },
  // 语音转写：飞书 audio 消息（按住说话）先转成文字再往下走；任何一步失败都回退成原来的 [audio] 文件名。
  // 命令、模型、目录全从设置来，代码里不写死；关掉就根本不下载。
  语音转写: true,
  语音转写超时毫秒: 60000,
  whisper命令: "whisper-cli",
  whisper模型: "~/.local/share/whisper/ggml-small.bin",
  语音目录: "data/插件/飞书收/语音",
  ffmpeg命令: "ffmpeg",
  // whisper 的 --prompt：不带会被转成繁体、人名写歪。默认那句只写在 语音转写.mjs 的 默认语音设置
  // （同一笔账一处权威），这里只是转引，别另写一份字面量。
  语音提示词: 语音模块.默认语音设置.语音提示词,
  // 接脑壳：本人私聊转给「专用对话」（默认 飞书-脑壳），答完再发回飞书。默认关，打开才接管。
  接脑壳: {
    开: false,
    对方板块: "脑壳",
    给谁: "主人",
    本人前缀: "oc_self",
    队列上限: 20,
    截断字数: 4000,
    超时台词: "这条我还没答上来",
    失败台词: "没接上脑壳，稍后再试",
  },
};

/** 飞书「回复目标没了」的两个错误码：消息被撤回 / 找不到。 */
export const 回复回退码 = new Set([230011, 231003]);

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

function 文本值(值) {
  return typeof 值 === "string" ? 值.trim() : "";
}

function 非空文本(值, 兜底) {
  return typeof 值 === "string" && 值.trim() ? 值.trim() : 兜底;
}

function 正整数(值, 兜底) {
  return Number.isInteger(值) && 值 > 0 ? 值 : 兜底;
}

function 非负整数(值, 兜底) {
  return Number.isInteger(值) && 值 >= 0 ? 值 : 兜底;
}

/** 一条消息占几个字（按字符数算，中文一个字算一个）。 */
function 数字数(文字) {
  return Array.from(String(文字 ?? "")).length;
}

/** 时刻写成 HH:MM:SS（本地时区），合并时贴在每条前面，用来保留时间。 */
function 格式时刻(日期) {
  const 时 = String(日期.getHours()).padStart(2, "0");
  const 分 = String(日期.getMinutes()).padStart(2, "0");
  const 秒 = String(日期.getSeconds()).padStart(2, "0");
  return `${时}:${分}:${秒}`;
}

function 布尔(值, 兜底) {
  return typeof 值 === "boolean" ? 值 : 兜底;
}

/** 同步睡一小会儿：抢文件锁时用，不引第三方依赖。 */
function 睡毫秒(毫秒) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 毫秒);
  } catch {
    // 极端情况下退化成忙等一次的间隔。
  }
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`飞书收的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("飞书收的 默认设置.json 得是一个 JSON 对象");
  // 嵌套的那几项要逐键合，不然只给一个「去重.开」会把 最多记几条 整块冲掉。
  const 结果 = { ...默认设置 };
  for (const 键 of Object.keys(默认设置)) {
    if (是对象(默认设置[键])) 结果[键] = { ...默认设置[键], ...(是对象(内容[键]) ? 内容[键] : {}) };
    else if (Object.hasOwn(内容, 键)) 结果[键] = 内容[键];
  }
  return 结果;
}

/** 默认设置 + config/本机.json 里的「飞书收」对象或同名字段，后者覆盖前者。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.飞书收) ? 源.飞书收 : 源;
  const 结果 = { ...默认 };
  for (const 键 of Object.keys(默认)) {
    if (!Object.hasOwn(局部, 键)) continue;
    if (是对象(默认[键])) {
      const 局部子 = 是对象(局部[键]) ? 局部[键] : {};
      结果[键] = { ...默认[键], ...局部子 };
    } else {
      结果[键] = 局部[键];
    }
  }
  const 去重 = 是对象(结果.去重) ? 结果.去重 : {};
  const 合并 = 是对象(结果.合并) ? 结果.合并 : {};
  const 回复回退 = 是对象(结果.回复回退) ? 结果.回复回退 : {};
  const 表情回应 = 是对象(结果.表情回应) ? 结果.表情回应 : {};
  const 审计 = 是对象(结果.审计) ? 结果.审计 : {};
  const 接脑壳 = 是对象(结果.接脑壳) ? 结果.接脑壳 : {};
  // 嵌套项的兜底一律回代码里的 默认设置：只覆盖一个子键（比如 表情回应:{开:false}）
  // 不能把 常驻 / 收到表情 / 成功表情 / 失败表情 / 最多记几条 一起弄丢。
  const 底 = 默认设置;
  return {
    开: 布尔(结果.开, 默认.开),
    收到就回: typeof 结果.收到就回 === "string" ? 结果.收到就回 : 默认.收到就回,
    台账: 非空文本(结果.台账, 默认.台账),
    连接日志: 非空文本(结果.连接日志, 默认.连接日志),
    密钥: 非空文本(结果.密钥, 默认.密钥),
    文字摘要最长: 正整数(结果.文字摘要最长, 默认.文字摘要最长),
    // 对话编号允许留空：空着就按 对话名 找/开那条专用对话。
    对话编号: typeof 结果.对话编号 === "string" ? 结果.对话编号.trim() : 默认.对话编号,
    对话名: 非空文本(结果.对话名, 默认.对话名),
    等回答秒: 正整数(结果.等回答秒, 默认.等回答秒),
    审计: {
      开: 布尔(审计.开, 底.审计.开),
      文件: 非空文本(审计.文件, 底.审计.文件),
      每行最多字: 正整数(审计.每行最多字, 底.审计.每行最多字),
    },
    去重: {
      开: 布尔(去重.开, 底.去重.开),
      最多记几条: 正整数(去重.最多记几条, 底.去重.最多记几条),
      文件: 非空文本(去重.文件, 底.去重.文件),
    },
    合并: {
      开: 布尔(合并.开, 底.合并.开),
      延迟毫秒: 非负整数(合并.延迟毫秒, 底.合并.延迟毫秒),
      最多条数: 正整数(合并.最多条数, 底.合并.最多条数),
      总字数: 正整数(合并.总字数, 底.合并.总字数),
    },
    回复回退: { 开: 布尔(回复回退.开, 底.回复回退.开) },
    表情回应: {
      开: 布尔(表情回应.开, 底.表情回应.开),
      常驻: 布尔(表情回应.常驻, 底.表情回应.常驻),
      收到表情: 非空文本(表情回应.收到表情, 底.表情回应.收到表情),
      成功表情: 非空文本(表情回应.成功表情, 底.表情回应.成功表情),
      失败表情: 非空文本(表情回应.失败表情, 底.表情回应.失败表情),
      最多记几条: 正整数(表情回应.最多记几条, 底.表情回应.最多记几条),
    },
    语音转写: 布尔(结果.语音转写, 默认.语音转写),
    语音转写超时毫秒: 正整数(结果.语音转写超时毫秒, 默认.语音转写超时毫秒),
    whisper命令: 非空文本(结果.whisper命令, 默认.whisper命令),
    whisper模型: 非空文本(结果.whisper模型, 默认.whisper模型),
    语音目录: 非空文本(结果.语音目录, 默认.语音目录),
    ffmpeg命令: 非空文本(结果.ffmpeg命令, 默认.ffmpeg命令),
    语音提示词: 非空文本(结果.语音提示词, 默认.语音提示词),
    接脑壳: {
      开: 布尔(接脑壳.开, 底.接脑壳.开),
      对方板块: 非空文本(接脑壳.对方板块, 底.接脑壳.对方板块),
      给谁: 非空文本(接脑壳.给谁, 底.接脑壳.给谁),
      本人前缀: 非空文本(接脑壳.本人前缀, 底.接脑壳.本人前缀),
      队列上限: 正整数(接脑壳.队列上限, 底.接脑壳.队列上限),
      截断字数: 正整数(接脑壳.截断字数, 底.接脑壳.截断字数),
      超时台词: 非空文本(接脑壳.超时台词, 底.接脑壳.超时台词),
      失败台词: 非空文本(接脑壳.失败台词, 底.接脑壳.失败台词),
    },
  };
}

/** 读一个 JSON 文件；不在或坏掉都返回 null（不抛）。 */
function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return null;
  }
}

/** 写一个 JSON 文件；目录不在就建。写不了（比如磁盘满）由调用方接住。 */
function 写json(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, `${JSON.stringify(内容, null, 2)}\n`, "utf8");
}

/** 板块文件夹名：只许一层，带路径的一律不认，免得读到项目外面去。 */
function 干净文件夹(名) {
  const 文本 = typeof 名 === "string" ? 名.trim() : "";
  if (!文本 || 文本.includes("/") || 文本.includes("\\") || 文本.includes("..")) return null;
  return 文本;
}

/** 板块配置里的模型，跟板块插件一个口径：{提供方, 型号} 或 "提供方/型号"，没有就 null。 */
function 规整模型(模型) {
  if (模型 && typeof 模型 === "object" && !Array.isArray(模型)) {
    const 提供方 = 文本值(模型.提供方);
    const 型号 = 文本值(模型.型号);
    if (!提供方 && !型号) return null;
    return { ...(提供方 ? { 提供方 } : {}), ...(型号 ? { 型号 } : {}) };
  }
  if (typeof 模型 === "string" && 模型.trim()) {
    const 部分 = 模型.split(/\s*\/\s*/).filter((项) => 项.trim());
    if (部分.length >= 2) return { 提供方: 部分[0].trim(), 型号: 部分.slice(1).join("/").trim() };
    return { 提供方: 部分[0].trim() };
  }
  return null;
}

/** 从密钥文件读 app_id / app_secret；文件不在或坏掉就返回 null（不抛、不回显内容）。 */
export function 读密钥(文件) {
  const 文本 = 读文本(文件);
  if (文本 === null) return null;
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch {
    return null;
  }
  if (!是对象(内容)) return null;
  return { app_id: 文本值(内容.app_id), app_secret: 文本值(内容.app_secret) };
}

/** 消息的 content 可能是 JSON 字符串、对象，或干脆是一段裸文本。 */
function 解析内容(原文) {
  if (是对象(原文)) return 原文;
  const 文本 = typeof 原文 === "string" ? 原文.trim() : "";
  if (!文本) return {};
  try {
    const 内容 = JSON.parse(文本);
    return 是对象(内容) ? 内容 : { text: 文本 };
  } catch {
    return { text: 文本 };
  }
}

const 文字键 = ["text", "title", "content", "name", "summary", "preview", "description"];

/** 递归把一个富文本/卡片节点里能读的文字段收进 出（图片收成 [图片]，@ 收成 @某人）。 */
function 收片段(节点, 出, 深度 = 0) {
  if (深度 > 8 || 节点 === null || 节点 === undefined) return;
  if (Array.isArray(节点)) {
    for (const 项 of 节点) 收片段(项, 出, 深度 + 1);
    return;
  }
  if (!是对象(节点)) return;
  const 标签 = String(节点.tag ?? 节点.type ?? "").trim().toLowerCase();
  if (标签 === "img" || 标签 === "image" || 标签 === "media" || 标签 === "video") 出.push("[图片]");
  else if (标签 === "at") {
    const 谁 = 文本值(节点.user_id) || 文本值(节点.name);
    if (谁) 出.push(`@${谁}`);
  }
  for (const 键 of 文字键) {
    if (!Object.hasOwn(节点, 键)) continue;
    const 值 = 节点[键];
    if (typeof 值 === "string") {
      if (值.trim()) 出.push(值.trim());
    } else if (是对象(值) || Array.isArray(值)) {
      收片段(值, 出, 深度 + 1);
    }
  }
  for (const [键, 值] of Object.entries(节点)) {
    if (文字键.includes(键)) continue;
    if (是对象(值) || Array.isArray(值)) 收片段(值, 出, 深度 + 1);
  }
}

/** 把收来的片段拼成一行可读文字：去相邻重复、压成一行。 */
function 拼片段(片段们, 兜底) {
  const 结果 = [];
  for (const 段 of 片段们) {
    const 干净 = String(段 ?? "").replace(/\s+/g, " ").trim();
    if (!干净) continue;
    if (结果[结果.length - 1] === 干净) continue;
    结果.push(干净);
  }
  const 拼 = 结果.join(" ").trim();
  return 拼 || 兜底;
}

/**
 * 消息类型归一：任何一条飞书消息 → { 类型, 文字, 摘要, message_id, chat_id }。
 * 认 text / post / merge_forward / share_chat / interactive(card) / image，别的退成 [类型]。
 */
export function 归一消息(消息, 最长 = 120) {
  const 类型 = 文本值(消息?.message_type).toLowerCase() || "未知";
  const 内容 = 解析内容(消息?.content);
  const 片段 = [];
  let 文字 = "";

  switch (类型) {
    case "text":
      片段.push(文本值(内容.text) || "");
      文字 = 拼片段(片段, "[文本]");
      break;
    case "post": {
      // 富文本：{ title, content: [[{tag:"text",text:"..."},{tag:"a",...},{tag:"img"}]] }
      if (文本值(内容.title)) 片段.push(文本值(内容.title));
      收片段(内容.content, 片段);
      文字 = 拼片段(片段, "[富文本]");
      break;
    }
    case "merge_forward": {
      // 合并转发：{ title, message_list|messages|items: [{ sender_name, ... }] }
      if (文本值(内容.title)) 片段.push(文本值(内容.title));
      const 列表 = [内容.message_list, 内容.messages, 内容.items, 内容.content].find((值) => Array.isArray(值)) ?? [];
      for (const 项 of 列表.slice(0, 5)) {
        const 小片 = [];
        收片段(项, 小片);
        const 摘 = 拼片段(小片, "");
        if (摘) 片段.push(摘);
      }
      文字 = 拼片段(片段, "[合并转发]");
      if (列表.length > 5) 文字 = `${文字} 等 ${列表.length} 条`;
      break;
    }
    case "share_chat": {
      const 群名 = 文本值(内容.chat_name) || 文本值(内容.name) || 文本值(内容.title);
      const 群号 = 文本值(内容.chat_id) || 文本值(内容.open_chat_id) || 文本值(内容.share_chat_id);
      if (群名) 片段.push(`群名片：${群名}`);
      if (群号) 片段.push(`群号：${群号}`);
      文字 = 拼片段(片段, 群号 ? `[群名片] ${群号}` : "[群名片]");
      break;
    }
    case "interactive":
    case "card": {
      // 卡片：{ card: { header: {...}, elements: [...] } } 或直接就是卡片体。
      收片段(是对象(内容.card) ? 内容.card : 内容, 片段);
      文字 = 拼片段(片段, "[卡片]");
      break;
    }
    case "image": {
      const 说明 = 文本值(内容.text) || 文本值(内容.alt);
      文字 = 说明 ? `[图片] ${说明}` : "[图片]";
      break;
    }
    case "file":
    case "audio":
    case "media":
    case "video":
    case "sticker": {
      const 名字 = 文本值(内容.file_name) || 文本值(内容.file_key);
      文字 = 名字 ? `[${类型}] ${名字}` : `[${类型}]`;
      break;
    }
    default: {
      收片段(内容, 片段);
      文字 = 拼片段(片段, `[${类型}]`);
    }
  }

  return {
    类型,
    文字,
    摘要: 摘要(文字, 最长),
    message_id: 文本值(消息?.message_id),
    chat_id: 文本值(消息?.chat_id),
    chat_type: 文本值(消息?.chat_type),
    // 语音/文件下载要这两样：file_key 是飞书那边的钥匙，文件名留着给「对账」用。
    文件键: 文本值(内容?.file_key) || 文本值(内容?.image_key),
    文件名: 文本值(内容?.file_name),
  };
}

/** 从飞书消息里尽量取出一段可读文字；非文本消息按类型归一（图片给 [图片]）。 */
export function 取文字(消息) {
  return 归一消息(消息).文字;
}

/** 摘要：去掉换行、压成一行、按字数截断（默认按句子边界收，这里是简单按长度）。 */
export function 摘要(文字, 最长 = 120) {
  const 一行 = String(文字 ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (一行.length <= 最长) return 一行;
  return `${一行.slice(0, 最长)}…`;
}

function 写台账文件(路径, 行) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.appendFileSync(路径, `${JSON.stringify(行)}\n`, "utf8");
}

/**
 * 见过哪些 message_id：一个 JSON 文件 + 一个 lock 文件，谁先抢到锁谁改。
 * 只留最近「最多记几条」条，超了从最老的丢。
 * 进程重启后照样认得（文件还在）；文件坏了就当空的，不影响收消息。
 */
export function 建去重({ 文件, 最多记几条 = 500, 日志 = () => {} }) {
  const 锁文件 = `${文件}.lock`;
  const 最多 = 正整数(最多记几条, 500);

  function 加锁(最长等 = 2000) {
    const 开始 = Date.now();
    for (;;) {
      try {
        const 句柄 = fs.openSync(锁文件, "wx");
        fs.writeSync(句柄, String(process.pid));
        fs.closeSync(句柄);
        return () => {
          try {
            fs.unlinkSync(锁文件);
          } catch {
            // 锁已经没了就算了。
          }
        };
      } catch (错误) {
        if (错误?.code !== "EEXIST") throw 错误;
        // 上个进程崩了留下的死锁：超过 10 秒算它作废。
        try {
          const 信息 = fs.statSync(锁文件);
          if (Date.now() - 信息.mtimeMs > 10_000) {
            fs.unlinkSync(锁文件);
            continue;
          }
        } catch {
          continue;
        }
        if (Date.now() - 开始 > 最长等) throw new Error("等飞书收见过文件锁超时");
        睡毫秒(20);
      }
    }
  }

  function 读() {
    const 文本 = 读文本(文件);
    if (文本 === null) return [];
    let 内容;
    try {
      内容 = JSON.parse(文本);
    } catch {
      return [];
    }
    if (Array.isArray(内容)) return 内容.map(文本值).filter(Boolean); // 老的纯数组格式
    if (!是对象(内容)) return [];
    const 名单 = Array.isArray(内容.ids) ? 内容.ids : Array.isArray(内容.message_ids) ? 内容.message_ids : [];
    return 名单.map(文本值).filter(Boolean);
  }

  function 写(名单) {
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    const 临时 = `${文件}.${process.pid}.tmp`;
    fs.writeFileSync(临时, JSON.stringify({ ids: 名单.slice(-最多), 更新时间: new Date().toISOString() }), "utf8");
    fs.renameSync(临时, 文件);
  }

  /** 只查不记：这条 message_id 见过没。 */
  function 查过(message_id) {
    if (!message_id) return false;
    try {
      return 读().includes(message_id);
    } catch (错误) {
      日志("错误", "读飞书收见过文件失败，按没见过处理", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
      return false;
    }
  }

  /** 记下这条 message_id（带锁重读一遍再写，避免两个进程互相覆盖）。 */
  function 记下(message_id) {
    if (!message_id) return false;
    let 放锁 = null;
    try {
      fs.mkdirSync(path.dirname(文件), { recursive: true });
      放锁 = 加锁();
      const 名单 = 读().filter((项) => 项 !== message_id);
      名单.push(message_id);
      写(名单);
      return true;
    } catch (错误) {
      日志("错误", "记飞书收见过文件失败，下次可能重复处理", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
      return false;
    } finally {
      if (放锁) 放锁();
    }
  }

  return { 文件, 最多记几条: 最多, 查过, 记下, 读 };
}

/**
 * 断因分类：给「断了」行的 原因 用，主动 / 非主动一眼分得清。
 * 版本之子体检按「最近 24 小时 主动=false 的断了行」数次数，所以这里必须写准：
 *   - 主动断开：只有 收.停()（含插件卸载）才这么写。
 *   - 网络断开：SDK 报重连、连接被 reset / 超时 / DNS 挂了。
 *   - 服务端关闭：飞书侧关闭连接、踢掉会话（1006/1011 之类）。
 *   - 重连用尽：SDK 自己放弃重连。
 *   - 连接失败：第一次就没连上。
 *   - 连接异常：认不出来的，也要把原文带上，别当成主动断开。
 */
export function 判定断因(文本) {
  const 原文 = String(文本 ?? "").toLowerCase();
  if (!原文) return "连接异常";
  if (/重连(次数)?(已经)?用尽|重连失败|retry(?:ing)? exhausted|max(?:imum)? retr|giving up|reconnect.*(?:exhaust|fail)/i.test(原文)) {
    return "重连用尽";
  }
  if (/server.*(?:clos|shut|terminat)|服务端(?:关闭|断开)|被踢|踢下线|kicked|session.*(?:invalid|expired)|1006|1011|1012/i.test(原文)) {
    return "服务端关闭";
  }
  if (/econn(reset|refused)|etimedout|enotfound|eai_again|socket hang up|network|timeout|网络|断网|连接被重置/.test(原文)) {
    return "网络断开";
  }
  return "连接异常";
}

/**
 * 把「连接日志」的几种吃法归一成同一份行数组：jsonl 文本、行数组都认。
 * 纯函数：不读文件、不碰网络、不看现在几点。坏行（解析不出来、不是对象）直接跳过，
 * 因为一行脏数据不该把整段日志判成「未知」。
 */
export function 解析连接日志(行们) {
  const 原文们 = typeof 行们 === "string" ? 行们.split(/\r?\n/) : Array.isArray(行们) ? 行们 : [];
  const 结果 = [];
  for (const 原文 of 原文们) {
    if (原文 == null) continue;
    let 条;
    if (typeof 原文 === "string") {
      const 文本 = 原文.trim();
      if (!文本) continue;
      try {
        条 = JSON.parse(文本);
      } catch {
        continue;
      }
    } else {
      条 = 原文;
    }
    if (!条 || typeof 条 !== "object") continue;
    结果.push(条);
  }
  return 结果;
}

/** 一条「断了」是不是我们自己停的（主动断开）；三种写法都认。 */
export function 是主动断开(条) {
  if (!条 || typeof 条 !== "object") return false;
  if (条.主动 === true) return true;
  if (String(条.类别 ?? "") === "主动断开") return true;
  return String(条.原因 ?? "").includes("主动");
}

/**
 * 成对判断（「从日志判断连接状态」里唯一一处配对规则，单独写、单独能删）：
 * 一次「断了」要和它之后最近的那一条「连上」配对；配上的算恢复，配不上的算「未恢复的断开」。
 * 主动断开也照样等一个「连上」，只是带着 主动: true 交出去——报不报由用的人决定。
 * 连着断两次而中间没连上：后一次的断开把前一次顶成「未恢复」（同一段时间里连接一直没回来）。
 * 吃解析好的行（解析连接日志 的产物）。
 */
export function 成对判断(行们) {
  const 未恢复的断开 = [];
  const 已恢复 = [];
  let 挂着 = null; // 还没等到「连上」的那次断开
  let 恢复过几次 = 0;
  let 重连过几次 = 0;
  let 最后事件 = "";
  for (const 条 of Array.isArray(行们) ? 行们 : []) {
    const 事件 = String(条?.事件 ?? "");
    if (事件 === "断了") {
      const 断开 = {
        时间: 条.时间 ?? null,
        原因: String(条.原因 ?? "") || "（没写原因）",
        主动: 是主动断开(条),
      };
      if (挂着) 未恢复的断开.push(挂着); // 上次断还没连上又断了：上次那条算没恢复
      挂着 = 断开;
      最后事件 = "断了";
      continue;
    }
    if (事件 === "连上") {
      if (挂着) {
        恢复过几次 += 1;
        已恢复.push(挂着);
      }
      挂着 = null;
      最后事件 = "连上";
      continue;
    }
    // 「重连」只是「正在重试」，不是连上也不是断开：不改当前状态，也不算恢复。
    if (事件 === "重连") 重连过几次 += 1;
  }
  if (挂着) 未恢复的断开.push(挂着);
  return { 未恢复的断开, 已恢复, 恢复过几次, 重连过几次, 最后事件 };
}

/**
 * 从一段连接日志判断连接状态（纯函数：不读文件、不碰网络、不依赖时间）。
 * 吐 { 当前: "连着"|"断着"|"未知", 未恢复的断开: [{时间,原因,主动}], 已恢复: 同上, 恢复过几次, 重连过几次 }。
 * 「当前」只看最后一条连接事件；末尾没有连接事件（或全是坏行）就是「未知」。
 */
export function 判断连接状态(行们) {
  const 行 = 解析连接日志(行们);
  // 这里的两行是「配对」的唯一入口：把成对判断那行删掉，所有断开都不再被配对，
  // 夹具④（只有断开、没有连上）会立刻红——这就是验收要的那条。
  let 配对 = { 未恢复的断开: [], 已恢复: [], 恢复过几次: 0, 重连过几次: 0, 最后事件: "" };
  配对 = 成对判断(行);
  const 当前 =
    配对.最后事件 === "断了" ? "断着" : 配对.最后事件 === "连上" ? "连着" : "未知";
  return {
    当前,
    未恢复的断开: 配对.未恢复的断开,
    已恢复: 配对.已恢复,
    恢复过几次: 配对.恢复过几次,
    重连过几次: 配对.重连过几次,
  };
}

/**
 * message_id → reaction_id 缓存：删表情要用 reaction_id，得记住。
 * 上限可调（默认 1024），超了先丢最老的，防「删失败」把内存顶爆。
 */
export function 建表情缓存({ 最多记几条 = 1024 } = {}) {
  const 上限 = 正整数(最多记几条, 1024);
  const 表 = new Map();
  return {
    最多记几条: 上限,
    记(message_id, reaction_id) {
      if (!message_id || !reaction_id) return;
      表.delete(message_id); // 重新插一遍，排到最新
      表.set(message_id, reaction_id);
      while (表.size > 上限) 表.delete(表.keys().next().value);
    },
    取(message_id) {
      return 表.get(message_id) ?? null;
    },
    删(message_id) {
      表.delete(message_id);
    },
    get 条数() {
      return 表.size;
    },
  };
}

/**
 * 消息合并器：同一个键（一般是一个 chat_id）连着来的几条先攒着，等 延迟毫秒 再整批交出去。
 *
 * 三条闸：延迟（从这一批第一条算）、最多条数、总字数。后两条一到就立刻冲，不等延迟；
 * 总字数装不下时先冲旧的、这条起新批（所以一批里永远装得下单条）。
 * 冲完才调 处理(项们, 键)，处理结果再回给 收() 的调用者（同一批每条拿到同一份结果）。
 * 延迟 0 时上游直接不走这里（逐条处理），这里不做特例。
 */
export function 建合并器({
  延迟毫秒 = 800,
  最多条数 = 6,
  总字数 = 2000,
  定时器 = (函数, 毫秒) => setTimeout(函数, 毫秒),
  清定时器 = (句柄) => clearTimeout(句柄),
  处理 = async () => null,
  日志 = () => {},
} = {}) {
  const 延迟 = 非负整数(延迟毫秒, 800);
  const 条上限 = 正整数(最多条数, 6);
  const 字数上限 = 正整数(总字数, 2000);
  // 键 → 一批：{ 项们, 字数, 句柄, 等们, 在跑 }
  const 组 = new Map();

  function 建组(键) {
    const 批 = { 项们: [], 字数: 0, 句柄: null, 等们: [], 在跑: null };
    组.set(键, 批);
    return 批;
  }

  /** 占个位子：本批处理完（成或败）再回一个结果给调用者。 */
  function 排队等(批) {
    let 解 = () => {};
    let 拒 = () => {};
    const 承诺 = new Promise((回, 拒掉) => {
      解 = 回;
      拒 = 拒掉;
    });
    const 等 = { 承诺, 解, 拒 };
    批.等们.push(等);
    return 等;
  }

  /** 把当前这一批从表里摘掉（后面再来的进新批），整批交给 处理。 */
  function 冲(键) {
    const 批 = 组.get(键);
    if (!批) return Promise.resolve(null);
    if (批.在跑) return 批.在跑;
    组.delete(键);
    if (批.句柄) {
      清定时器(批.句柄);
      批.句柄 = null;
    }
    批.在跑 = (async () => {
      let 结果 = null;
      try {
        结果 = await 处理(批.项们, 键);
      } catch (错误) {
        日志("错误", "飞书收合并的一批处理失败", {
          键,
          条数: 批.项们.length,
          错误: String(错误?.message ?? 错误).slice(0, 200),
        });
        for (const 等 of 批.等们) 等.拒(错误);
        return null;
      }
      for (const 等 of 批.等们) 等.解(结果);
      return 结果;
    })();
    return 批.在跑;
  }

  /** 收一条：进当前批；到条数/字数就立刻冲，否则等延迟到点再冲。 */
  function 收(键, 项) {
    let 批 = 组.get(键);
    if (!批) 批 = 建组(键);
    const 本字 = 数字数(项?.归一?.文字);
    // 总字数装不下：先把旧的冲掉，这条起新批。
    if (批.项们.length > 0 && 批.字数 + 本字 > 字数上限) {
      const 旧等 = 排队等(批);
      冲(键);
      批 = 建组(键);
      批.等们.push(旧等);
    }
    const 等 = 排队等(批);
    批.项们.push(项);
    批.字数 += 本字;
    if (!批.句柄) 批.句柄 = 定时器(() => void 冲(键), 延迟);
    if (批.项们.length >= 条上限 || 批.字数 >= 字数上限) 冲(键);
    return 等.承诺;
  }

  /** 剩下的全冲（停插件时用，别把攒着的几条丢了）。 */
  function 冲全部() {
    const 键们 = [...组.keys()];
    return Promise.all(键们.map((键) => 冲(键)));
  }

  function 状态() {
    const 结果 = {};
    for (const [键, 批] of 组) 结果[键] = { 条数: 批.项们.length, 字数: 批.字数 };
    return 结果;
  }

  return { 延迟毫秒: 延迟, 最多条数: 条上限, 总字数: 字数上限, 收, 冲, 冲全部, 状态 };
}

/** 从 reply 的失败里挖出飞书错误码：抛错、返回值里带 code 都认。 */
export function 取错误码(错误) {
  const 候选 = [错误?.code, 错误?.错误码, 错误?.response?.data?.code, 错误?.response?.code, 错误?.data?.code];
  for (const 值 of 候选) {
    const 数 = Number(值);
    if (Number.isInteger(数) && 数 > 0) return 数;
  }
  const 匹配 = String(错误?.message ?? "").match(/(?:code|错误码)\D{0,6}(\d{5,6})/i);
  return 匹配 ? Number(匹配[1]) : null;
}

/**
 * 造一个「飞书收」。依赖都能注入，测试不用连真飞书：
 * - SDK：默认 @larksuiteoapi/node-sdk，测试可传假的。
 * - 日志(级别, 消息, 数据)：断线、连不上、回复失败都从这里出；默认不做事。
 */
export function 建飞书收({
  根,
  基础设置 = 默认设置,
  配置 = {},
  SDK = null,
  日志 = () => {},
  时钟 = () => new Date(),
  取能力 = null,
  订阅 = null,
  定时器 = (函数, 毫秒) => setTimeout(函数, 毫秒),
  清定时器 = (句柄) => clearTimeout(句柄),
  转写器 = null,
} = {}) {
  if (!根) throw new Error("飞书收需要项目根");

  let 连接 = null;
  let 客户端 = null;
  let 连着 = false;
  let 重连次数 = 0;
  let 曾连上 = false;
  let 当前密钥 = null;
  // 同一进程里正在处理的那几条：防止同一条被同时投两遍时两边都往下走。
  const 正在处理 = new Set();
  // message_id → reaction_id：删 Typing 要用；上限按设置来，超了丢最老的。
  const 表情缓存 = 建表情缓存({ 最多记几条: 合设置(基础设置, 配置).表情回应.最多记几条 });

  // 接脑壳的运行时状态：队列 + 在途（同一时间只有一条）+ 序号 + 订阅。
  const 接脑壳状态 = {
    就绪: false,
    订阅取消: null,
    队列: [],
    在途: null,
    序号: 0,
  };

  // 专用对话：飞书本人的私聊只进这一条；编号和记录文件开好后存盘，重启接着聊。
  const 专用对话状态 = { 编号: null, 记录文件: null };

  // 消息合并：同一会话连着来的几条先攒着，到点整批交出去。参数在建立时从设置取一次。
  const 合并设置 = 合设置(基础设置, 配置).合并;
  const 合并器 = 建合并器({
    延迟毫秒: 合并设置.延迟毫秒,
    最多条数: 合并设置.最多条数,
    总字数: 合并设置.总字数,
    定时器,
    清定时器,
    日志,
    处理: (项们) => 处理一批(项们),
  });

  // 语音转写器：「下载 + 转码 + 转写」全在里面，只认设置、不碰别的插件。
  // 自检注入假的（成功 / 超时 / 非零退出 / 命令不存在）；默认是真的那份（见 语音转写.mjs）。
  const 语音转写器 = 转写器 ?? 语音模块.建语音转写器({ 根, 日志 });

  function 设置() {
    return 合设置(基础设置, 配置);
  }

  function 取绝对(相对或绝对) {
    return path.isAbsolute(相对或绝对) ? 相对或绝对 : path.join(根, 相对或绝对);
  }

  /** 把可能带出来的密钥从文本里抹掉；密钥一律不进日志。 */
  function 去敏(文本) {
    let 结果 = String(文本 ?? "");
    for (const 值 of [当前密钥?.app_id, 当前密钥?.app_secret]) {
      if (值) 结果 = 结果.split(值).join("[已隐藏]");
    }
    return 结果.slice(0, 200);
  }

  /** 记一行连接日志：连上 / 断了 / 重连。密钥已去敏。 */
  function 记连接事件(事件, 附加 = {}) {
    const 设置值 = 设置();
    const 行 = { 时间: 时钟().toISOString(), 事件, ...附加 };
    if (行.原因) 行.原因 = 去敏(行.原因);
    if (行.细节) 行.细节 = 去敏(行.细节);
    // 「断了」必须能分清主动还是非主动：没给就按非主动算（宁多数一次，别漏体检）。
    if (事件 === "断了") {
      if (typeof 行.主动 !== "boolean") 行.主动 = false;
      if (!行.类别) 行.类别 = 行.主动 ? "主动断开" : 判定断因(行.原因);
    }
    try {
      写台账文件(取绝对(设置值.连接日志), 行);
    } catch (错误) {
      日志("错误", "记飞书收连接日志失败，没崩", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
    }
  }

  function 去重器(设置值) {
    return 建去重({
      文件: 取绝对(设置值.去重.文件),
      最多记几条: 设置值.去重.最多记几条,
      日志,
    });
  }

  /** 一条日志行（进 日志.jsonl）：加/删表情失败用它留痕，不吞整条消息。 */
  function 记表情事件(事件, message_id, 附加 = {}) {
    try {
      记连接事件(事件, { message_id, ...附加 });
    } catch {
      // 连日志都写不了就算，至少别把消息处理带崩。
    }
  }

  /** 在用户那条消息上挂一个表情；返回 reaction_id（删要用），失败返回 null。 */
  async function 挂表情({ 设置值, message_id, emoji_type, 缓存 }) {
    const 表情 = 客户端?.im?.v1?.message?.reaction;
    if (!表情?.create || !message_id || !emoji_type) return null;
    try {
      const 应答 = await 表情.create({
        path: { message_id },
        data: { reaction_type: { emoji_type } },
      });
      const reaction_id = 应答?.data?.reaction_id ?? null;
      if (reaction_id) 缓存?.记(message_id, reaction_id);
      return reaction_id;
    } catch (错误) {
      日志("错误", "飞书收加表情失败，不影响收消息", { 表情: emoji_type, 错误: 去敏(错误?.message ?? 错误) });
      记表情事件("表情失败", message_id, { 操作: "加", 表情: emoji_type, 原因: 去敏(错误?.message ?? 错误) });
      return null;
    }
  }

  /** 把挂过的表情摘掉（用缓存里的 reaction_id）；删失败只记日志、不影响消息处理。 */
  async function 摘表情({ message_id, 缓存 }) {
    const 表情 = 客户端?.im?.v1?.message?.reaction;
    const reaction_id = 缓存?.取(message_id);
    if (!表情?.delete || !message_id || !reaction_id) {
      if (message_id) 缓存?.删(message_id);
      return false;
    }
    try {
      await 表情.delete({ path: { message_id, reaction_id } });
      缓存?.删(message_id);
      return true;
    } catch (错误) {
      缓存?.删(message_id);
      日志("错误", "飞书收删表情失败，不影响收消息", { 错误: 去敏(错误?.message ?? 错误) });
      记表情事件("表情失败", message_id, { 操作: "删", 原因: 去敏(错误?.message ?? 错误) });
      return false;
    }
  }

  /**
   * 摘掉处理中的 Typing，改挂结果表情。
   * 常驻时（默认）挂上就不摘，所以不记进缓存（记了只白占位置）；
   * 常驻关着时维持旧行为，挂上的失败表情照旧记缓存。
   */
  async function 换常驻表情({ 设置值, message_id, emoji_type, 缓存 }) {
    const 表情设置 = (设置值 ?? 设置()).表情回应;
    await 摘表情({ message_id, 缓存 });
    if (!emoji_type) return null;
    return 挂表情({ 设置值, message_id, emoji_type, 缓存: 表情设置.常驻 ? null : 缓存 });
  }

  /** 处理完一条：摘 Typing，按成功/失败改挂结果表情（常驻开关决定要不要留）。 */
  async function 改挂结果表情({ 设置值, message_id, 成功 }) {
    const 表情设置 = (设置值 ?? 设置()).表情回应;
    const 要挂的 = 成功 ? (表情设置.常驻 ? 表情设置.成功表情 : null) : 表情设置.失败表情;
    return 换常驻表情({ 设置值, message_id, emoji_type: 要挂的, 缓存: 表情缓存 });
  }

  /**
   * 回一句：先 reply 原消息；撞上「被撤回 / 找不到」且开关打开时，
   * 改成往同一个 chat 发一条新消息（im.v1.message.create），别的错误码照旧记错。
   */
  async function 回消息({ 设置值, message_id, chat_id, 文字 }) {
    const 结果 = { 回了: null, 回退: false, 错误码: null, 成功: false };
    try {
      const 应答 = await 客户端.im.v1.message.reply({
        path: { message_id },
        data: { msg_type: "text", content: JSON.stringify({ text: 文字 }) },
      });
      // 飞书 SDK 有的版本不抛错，直接在返回值里给非零 code。
      const 码 = Number(应答?.code ?? 应答?.data?.code ?? 0);
      if (码 && 码 !== 0) {
        const 错 = new Error(`飞书回复返回错误码 ${码}`);
        错.code = 码;
        throw 错;
      }
      结果.回了 = 应答?.data?.message_id ?? null;
      结果.成功 = true;
      return 结果;
    } catch (错误) {
      const 码 = 取错误码(错误);
      结果.错误码 = 码;
      const 能回退 = 设置值.回复回退.开 && 回复回退码.has(码) && chat_id && 客户端?.im?.v1?.message?.create;
      if (!能回退) {
        日志("错误", "飞书收回复失败", { 错误: 去敏(错误?.message ?? 错误), 错误码: 码 });
        return 结果;
      }
      try {
        const 应答 = await 客户端.im.v1.message.create({
          params: { receive_id_type: "chat_id" },
          data: {
            receive_id: chat_id,
            msg_type: "text",
            content: JSON.stringify({ text: 文字 }),
          },
        });
        结果.回了 = 应答?.data?.message_id ?? null;
        结果.回退 = true;
        结果.成功 = true;
        日志("信息", "飞书回复目标被撤回或找不到，改发新消息", { 错误码: 码, chat_id });
      } catch (错误2) {
        日志("错误", "飞书收发新消息也失败", { 错误: 去敏(错误2?.message ?? 错误2), 错误码: 取错误码(错误2), 原错误码: 码 });
      }
      return 结果;
    }
  }

  /** 接脑壳的一条日志：进 日志.jsonl，跟连接日志同一个文件，失败不吞。 */
  function 记接脑壳事件(事件, 附加 = {}) {
    const 行 = { 时间: 时钟().toISOString(), 事件, ...附加 };
    try {
      写台账文件(取绝对(设置().连接日志), 行);
    } catch (错误) {
      日志("错误", "记飞书收接脑壳日志失败", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
    }
  }

  /**
   * 审计：只记不拦。飞书这条专线上「谁、什么时候、说了什么、回了什么」各写一行，
   * 落在飞书收自己的文件里；不进台账、不做可查的本子、不挡消息、不要人工放行。
   * 写不进去只记一条日志，消息照走。
   */
  function 记审计(方向, 任务, 内容) {
    const 设置值 = 设置();
    if (!设置值.审计.开) return;
    const 文字 = typeof 内容 === "string" ? 内容 : String(内容 ?? "");
    const 行 = {
      时间: 时钟().toISOString(),
      方向, // 问 / 答 / 超时 / 失败
      序号: 任务?.序号 ?? null,
      谁: 设置值.接脑壳.给谁,
      chat_id: 任务?.chat_id ?? null,
      message_id: 任务?.message_id ?? null,
      对话编号: 任务?.对话编号 ?? null,
      内容: 截断(文字, 设置值.审计.每行最多字),
    };
    try {
      写台账文件(取绝对(设置值.审计.文件), 行);
    } catch (错误) {
      日志("错误", "记飞书收审计日志失败，不拦消息", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
    }
  }

  /** 专用对话的存档文件：开出来的编号和记录文件放这，重启后接着那条聊。 */
  function 专用对话存档() {
    return 取绝对("data/插件/飞书收/专用对话.json");
  }

  /** 读板块配置（模型、思考、工具、专属插件）：专线对话照板块常驻对话那一套来。 */
  function 读板块配置(文件夹) {
    const 干净 = 干净文件夹(文件夹);
    if (!干净) return {};
    const 内容 = 读json(path.join(根, "板块", 干净, "配置.json"));
    return 是对象(内容) ? 内容 : {};
  }

  /** 对话要装哪些工具：板块配置写的那些 + 登记的公共工具 + 本板块专属工具。 */
  async function 算专用对话工具(板块配置) {
    const 默认基础 = ["read", "write", "edit", "bash", "grep", "find", "ls"];
    const 配的工具 = Array.isArray(板块配置.工具)
      ? 板块配置.工具.filter((名) => typeof 名 === "string" && 名.trim()).map((名) => 名.trim())
      : 默认基础;
    const 工具 = [...配的工具];
    const 专属 = Array.isArray(板块配置.专属插件)
      ? 板块配置.专属插件.filter((名) => typeof 名 === "string" && 名.trim()).map((名) => 名.trim())
      : [];
    try {
      const 列 = await 取能力("发动机.工具列表");
      const 登记们 = await 列();
      for (const 项 of Array.isArray(登记们) ? 登记们 : []) {
        if (!项 || typeof 项.工具名 !== "string" || !项.工具名.trim()) continue;
        if (项.类型 === "公共" || (项.类型 === "专属" && 专属.includes(项.来源插件))) {
          工具.push(项.工具名.trim());
        }
      }
    } catch {
      // 列不出来就先只给基础工具，不因为缺能力就开不了对话。
    }
    return [...new Set(工具)];
  }

  /**
   * 拿（没有就开）飞书这条专线对话。
   * 编号从设置来（`飞书收.对话编号`，空着就用 `飞书收.对话名`，默认「飞书-脑壳」），不写死在代码里；
   * 身份/开场提示词照对方板块现取，每轮重读，跟板块常驻对话一个口径。
   */
  async function 确保专用对话() {
    if (专用对话状态.编号) return 专用对话状态.编号;
    const 设置值 = 设置();
    const 接 = 设置值.接脑壳;
    const 名字 = 设置值.对话名;
    const 想要的编号 = 文本值(设置值.对话编号) || 名字;
    if (typeof 取能力 !== "function") throw new Error("没有能力通道，开不了专用对话");

    const 存档 = 读json(专用对话存档());
    const 上次记录文件 =
      typeof 存档?.记录文件 === "string" && 存档.记录文件.trim() ? 存档.记录文件.trim() : null;

    let 板块 = null;
    try {
      const 找 = await 取能力("板块.找");
      板块 = await 找({ 名字: 接.对方板块 });
    } catch {
      // 板块插件没装或找不到：下面按名字兜底。
    }
    const 文件夹 = 干净文件夹(板块?.文件夹) ?? 干净文件夹(接.对方板块) ?? null;
    const 板块配置 = 读板块配置(文件夹);

    let 开场提示词 = "";
    try {
      const 取 = await 取能力("板块.开场提示词");
      开场提示词 = String((await 取({ 名字: 接.对方板块 })) ?? "");
    } catch {
      开场提示词 = "";
    }
    if (!开场提示词.trim()) {
      开场提示词 = `你是「${接.对方板块}」。这条对话是专门跟主人在飞书私聊用的：他说什么，你就照板块里的规矩答。`;
    }

    const 参数 = {
      名字,
      开场提示词,
      对话编号: 想要的编号,
      工具: await 算专用对话工具(板块配置),
    };
    if (上次记录文件) 参数.记录文件 = 上次记录文件;
    const 模型 = 规整模型(板块配置.模型);
    if (模型) 参数.模型 = 模型;
    if (typeof 板块配置.思考 === "string" && 板块配置.思考.trim()) 参数.思考 = 板块配置.思考.trim();
    // 每轮开始重读一遍板块开场：身份、交接、技能清单改了下一轮就生效。
    参数.每轮重读能力 = "板块.开场提示词";
    参数.每轮重读参数 = { 名字: 接.对方板块 };

    const 开 = await 取能力("发动机.开对话");
    const 结果 = await 开(参数);
    const 编号 = 文本值(结果?.对话编号) || 想要的编号;
    专用对话状态.编号 = 编号;
    专用对话状态.记录文件 = 文本值(结果?.记录文件) || 上次记录文件;
    try {
      写json(专用对话存档(), {
        对话编号: 编号,
        对话名: 名字,
        记录文件: 专用对话状态.记录文件,
        时间: 时钟().toISOString(),
      });
    } catch (错误) {
      日志("错误", "记飞书收专用对话存档失败，下次会新开一条", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
    }
    记接脑壳事件("接脑壳开对话", {
      对话编号: 编号,
      名字,
      记录文件: 上次记录文件,
      工具数: 参数.工具.length,
    });
    return 编号;
  }

  /** 按字数裁一段文本，超了在末尾注明；飞书文本上限先按可调字数卡。 */
  function 截断(文字, 上限) {
    const 原 = String(文字 ?? "");
    const 字符们 = Array.from(原);
    if (字符们.length <= 上限) return 原;
    return `${字符们.slice(0, Math.max(0, 上限 - 12)).join("")}…（太长，截断了）`;
  }

  /** 这条消息要不要转给脑壳：开关开着、是本人私聊、有可读文字。 */
  function 要接脑壳(归一, 设置值) {
    const 接 = 设置值.接脑壳;
    if (!接.开) return false;
    if (String(归一.chat_id ?? "").startsWith(接.本人前缀) === false) return false;
    return Boolean(String(归一.文字 ?? "").trim());
  }

  /** 只订一次 对话.说完了；开关关着时也订着，收到事件先看开关。 */
  function 确保接脑壳订阅() {
    if (接脑壳状态.就绪) return;
    接脑壳状态.就绪 = true;
    if (typeof 订阅 !== "function") return;
    try {
      const 取消 = 订阅("对话.说完了", (数据) => {
        收到说完(数据).catch((错误) => {
          日志("错误", "飞书收接脑壳处理回答出错", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
          记接脑壳事件("接脑壳失败", { 阶段: "说完了", 错误: String(错误?.message ?? 错误).slice(0, 200) });
        });
      });
      if (typeof 取消 === "function") 接脑壳状态.订阅取消 = 取消;
    } catch (错误) {
      日志("错误", "飞书收订阅 对话.说完了 失败", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
      记接脑壳事件("接脑壳失败", { 阶段: "订阅", 错误: String(错误?.message ?? 错误).slice(0, 200) });
    }
  }

  /** 发动机给每条消息排的轮次号（发一句话时回给我们；没给就是 null）。 */
  function 取轮次(数据) {
    for (const 值 of [数据?.轮次, 数据?.消息轮次]) {
      const 数 = Number(值);
      if (Number.isInteger(数) && 数 > 0) return 数;
    }
    return null;
  }

  /** 把一段文字发回飞书：走「发消息」链，只发本人；失败记日志、不吞。 */
  async function 发回飞书(任务, 文字) {
    const 设置值 = 设置();
    const 接 = 设置值.接脑壳;
    const 内容 = 截断(文字, 接.截断字数);
    try {
      if (typeof 取能力 !== "function") throw new Error("没有能力通道，发不回去");
      const 发 = await 取能力("发消息.发");
      const 结果 = await 发({ 平台: "飞书", 给谁: 接.给谁, 内容 });
      记接脑壳事件("接脑壳回复", { 序号: 任务.序号, 字数: Array.from(内容).length, 结果: 结果?.结果 ?? null });
      return true;
    } catch (错误) {
      日志("错误", "飞书收接脑壳发回失败", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
      记接脑壳事件("接脑壳失败", { 序号: 任务.序号, 阶段: "发回飞书", 错误: String(错误?.message ?? 错误).slice(0, 200) });
      return false;
    }
  }

  /** 一条在途答完（或超时 / 放弃）：清定时器、释放，再拉下一条。 */
  function 收尾(任务) {
    if (任务.超时句柄) 清定时器(任务.超时句柄);
    任务.超时句柄 = null;
    if (接脑壳状态.在途 === 任务) 接脑壳状态.在途 = null;
  }

  async function 摘掉这条的表情(任务, 成功 = false) {
    if (!任务?.message_id) return;
    const 设置值 = 设置();
    if (!设置值.表情回应.开) return;
    return 改挂结果表情({ 设置值, message_id: 任务.message_id, 成功 });
  }

  /**
   * 收到 对话.说完了：要同时对上三样才发回飞书——
   *   ① 对话编号是我们的专用对话（板块常驻对话的回答不归我们管）；
   *   ② 那条回答自己的来源是「飞书」（板块的活混进来也不发回去）；
   *   ③ 轮次对得上在途那条（同一轮板里先答了别的，也不会串）。
   */
  async function 收到说完(数据) {
    const 设置值 = 设置();
    if (!设置值.接脑壳.开) return { 跳过: true, 原因: "接脑壳开关关着" };
    const 在途 = 接脑壳状态.在途;
    if (!在途) return { 跳过: true, 原因: "没有在途消息" };
    const 对话编号 = String(数据?.对话编号 ?? 数据?.对话?.对话编号 ?? "");
    if (!对话编号 || 对话编号 !== String(在途.对话编号 ?? "")) {
      return { 跳过: true, 原因: "对话编号对不上" };
    }
    const 来源 = 文本值(数据?.消息来源);
    if (来源 !== "飞书") {
      // 来源不是飞书的回答，一律不回飞书；留一行证据，别悄悄丢。
      记接脑壳事件("接脑壳丢弃", {
        序号: 在途.序号,
        轮次: 取轮次(数据),
        来源: 来源 || null,
        原因: "来源不是飞书",
      });
      return { 跳过: true, 原因: "来源不是飞书" };
    }
    const 轮次 = 取轮次(数据);
    // 一侧拿不到轮次也算「对不上」：宽松放行会把别的对话的回答塞给飞书那条（复核对 0107 提的第①条）。
    if (轮次 === null || 在途.轮次 === null || 在途.轮次 === undefined || 轮次 !== 在途.轮次) {
      // 轮次对不上：不是这条的回答，扔掉，别把别的回答塞给它。
      记接脑壳事件("接脑壳丢弃", { 序号: 在途.序号, 轮次, 在途轮次: 在途.轮次, 原因: "轮次对不上" });
      return { 跳过: true, 原因: "轮次对不上" };
    }
    const 回复 = 数据?.回复 ?? 取回复文本(数据);
    收尾(在途);
    if (!String(回复 ?? "").trim()) {
      记接脑壳事件("接脑壳失败", { 序号: 在途.序号, 阶段: "回答", 错误: "回复是空的" });
      记审计("失败", 在途, "（回答是空的）");
      await 摘掉这条的表情(在途, false);
      处理下一条();
      return { 跳过: true, 原因: "回复是空的" };
    }
    记审计("答", 在途, String(回复));
    const 发出 = await 发回飞书(在途, String(回复));
    await 摘掉这条的表情(在途, 发出 !== false);
    处理下一条();
    return { 回了: true, 序号: 在途.序号 };
  }

  /** 兼容不同事件字段名：回复 / 回答 / 文本。 */
  function 取回复文本(数据) {
    return 数据?.回答 ?? 数据?.文本 ?? "";
  }

  /**
   * 等回答超时：回一句「这条我还没答上来」，不静默丢，然后放行下一条。
   * 秒数用 `飞书收.等回答秒`（默认 270），跟聊天那套 90 秒不共用。
   */
  async function 超时(任务) {
    if (接脑壳状态.在途 !== 任务 || 任务.已催) return;
    任务.已催 = true;
    const 设置值 = 设置();
    const 秒 = 设置值.等回答秒;
    记接脑壳事件("接脑壳超时", { 序号: 任务.序号, 秒, 轮次: 任务.轮次 ?? null });
    日志("错误", "飞书收接脑壳等太久，回一句再放行下一条", { 序号: 任务.序号, 秒 });
    记审计("超时", 任务, 设置值.接脑壳.超时台词);
    await 发回飞书(任务, 设置值.接脑壳.超时台词);
    收尾(任务);
    await 摘掉这条的表情(任务, false);
    处理下一条();
  }

  /** 发到专用对话（默认 飞书-脑壳）；对话编号从设置来，不写死。 */
  async function 处理下一条() {
    if (接脑壳状态.在途 || 接脑壳状态.队列.length === 0) return;
    const 任务 = 接脑壳状态.队列.shift();
    接脑壳状态.在途 = 任务;
    const 设置值 = 设置();
    const 接 = 设置值.接脑壳;
    // 从开始处理就算超时：哪怕 开对话 / 发一句话 卡住，也要能回一句「这条我还没答上来」。
    任务.超时句柄 = 定时器(() => 超时(任务), 设置值.等回答秒 * 1000);
    try {
      if (typeof 取能力 !== "function") throw new Error("没有能力通道，发不到专用对话");
      const 对话编号 = await 确保专用对话();
      任务.对话编号 = String(对话编号);
      const 发 = await 取能力("发动机.发一句话");
      // 每条消息自带来源：这条是飞书进来的，回答才回飞书。
      const 结果 = await 发({ 对话编号: 任务.对话编号, 文字: 任务.文字, 来源: "飞书" });
      if (接脑壳状态.在途 !== 任务) return; // 发的过程中已经被回收了，别再记账
      任务.轮次 = 取轮次(结果);
      记接脑壳事件("接脑壳发问", {
        序号: 任务.序号,
        对话编号: 任务.对话编号,
        轮次: 任务.轮次,
        字数: Array.from(任务.文字).length,
      });
      记审计("问", 任务, 任务.文字);
    } catch (错误) {
      const 原因 = String(错误?.message ?? 错误).slice(0, 200);
      日志("错误", "飞书收接脑壳发到专用对话失败", { 错误: 原因 });
      记接脑壳事件("接脑壳失败", { 序号: 任务.序号, 阶段: "发到专用对话", 错误: 原因 });
      记审计("失败", 任务, 接.失败台词);
      await 发回飞书(任务, 接.失败台词);
      收尾(任务);
      await 摘掉这条的表情(任务);
      处理下一条();
    }
  }

  /** 收到本人私聊：排进队列，不做等待；回答靠 对话.说完了 回来。 */
  function 入队接脑壳(归一, 附加 = {}) {
    确保接脑壳订阅();
    const 接 = 设置().接脑壳;
    接脑壳状态.序号 += 1;
    const 任务 = {
      序号: 接脑壳状态.序号,
      文字: 归一.文字,
      chat_id: 归一.chat_id,
      message_id: 归一.message_id,
      已催: false,
      超时句柄: null,
      轮次: null,
      ...附加,
    };
    if (接脑壳状态.队列.length >= 接.队列上限) {
      const 丢 = 接脑壳状态.队列.shift();
      记接脑壳事件("接脑壳丢弃", { 序号: 丢?.序号 ?? null, 原因: "队列满了" });
    }
    接脑壳状态.队列.push(任务);
    处理下一条();
    return 任务;
  }

  /**
   * 语音转写：把 [audio] 文件名 换成转出来的话。
   * 成功 → 换正文，日志/日志.jsonl 都记「语音转写 成功 N 字 用时 Xms」；
   * 失败（超时 / ffmpeg 挂 / whisper 报错 / 命令或模型不在 / 下载失败 / 转写器自己抛错）
   *   → **一律回退**：正文还是原来的 [audio] 文件名，只记原因，不抛、不丢。
   */
  async function 试转写语音(归一) {
    const 设置值 = 设置();
    if (设置值.语音转写 !== true) return { 归一, 语音: null };
    let 结果;
    try {
      结果 = await 语音转写器({
        message_id: 归一.message_id,
        file_key: 归一.文件键,
        file_name: 归一.文件名,
        客户端,
        设置值,
      });
    } catch (错误) {
      // 转写器自己崩了也算失败：回退，别让一条语音把整条消息带崩。
      结果 = { 成功: false, 阶段: "转写器抛错", 错误: String(错误?.message ?? 错误) };
    }
    const 用时毫秒 = Number.isFinite(结果?.用时毫秒) ? 结果.用时毫秒 : null;
    const 文字 = 结果?.成功 ? 文本值(结果.文字) : "";
    if (文字) {
      const 字数 = Array.from(文字).length;
      日志("信息", `语音转写 成功 ${字数} 字 用时 ${用时毫秒 ?? "?"}ms`, { message_id: 归一.message_id });
      记连接事件("语音转写", { message_id: 归一.message_id, 成功: true, 字数, 用时毫秒 });
      return {
        归一: { ...归一, 文字, 摘要: 摘要(文字, 设置值.文字摘要最长) },
        语音: { 成功: true, 字数, 用时毫秒 },
      };
    }
    const 阶段 = 文本值(结果?.阶段) || "转写";
    const 原因 = (文本值(结果?.错误) || "转出来是空的").slice(0, 200);
    日志("错误", `语音转写失败（${阶段}），这条回退成原来的文件名`, { 阶段, 错误: 原因 });
    记连接事件("语音转写", { message_id: 归一.message_id, 成功: false, 阶段, 错误: 原因, 用时毫秒 });
    return { 归一, 语音: { 成功: false, 阶段, 错误: 原因, 用时毫秒 } };
  }

  async function 处理消息(数据) {
    const 设置值 = 设置();
    const 消息 = 数据?.message ?? 数据?.event?.message ?? {};
    let 归一 = 归一消息(消息, 设置值.文字摘要最长);
    const { chat_id, message_id, 类型 } = 归一;

    // 语音：先转成文字再往下走。转不了就把原来的 [audio] 文件名留着，绝不吞消息。
    // 放在台账前面：转成功的，台账摘要就是「他说的话」，还多带一个 语音转写: true。
    let 语音 = null;
    if (类型 === "audio") {
      const 转 = await 试转写语音(归一);
      归一 = 转.归一;
      语音 = 转.语音;
    }

    // 去重：见过就整条跳过（不记台账、不回复）。开关关着就照旧都处理。
    const 去重 = 设置值.去重.开 ? 去重器(设置值) : null;
    if (去重 && message_id) {
      if (正在处理.has(message_id) || 去重.查过(message_id)) {
        return { code: 0, 跳过: true, 原因: "同一条消息已经处理过", message_id };
      }
      正在处理.add(message_id);
    }

    try {
      // 先记台账，不管回复成不成，收到的这一条都要留痕。
      try {
        写台账文件(取绝对(设置值.台账), {
          时间: 时钟().toISOString(),
          chat_id,
          message_id,
          类型,
          文字摘要: 归一.摘要,
          ...(语音?.成功 ? { 语音转写: true } : {}),
        });
      } catch (错误) {
        日志("错误", "记飞书收台账失败", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
      }

      const 表情设置 = 设置值.表情回应;
      const 要挂表情 = 表情设置.开 && Boolean(message_id) && Boolean(客户端?.im?.v1?.message?.reaction);

      // 接脑壳：本人私聊 → 排进队列发给脑壳，这条不立刻回固定句。
      // Typing 先挂着，等脑壳的回答回来（或超时）再摘。
      if (要接脑壳(归一, 设置值)) {
        if (要挂表情) {
          if (表情缓存.取(message_id)) await 摘表情({ message_id, 缓存: 表情缓存 });
          await 挂表情({ 设置值, message_id, emoji_type: 表情设置.收到表情, 缓存: 表情缓存 });
        }
        const 任务 = 入队接脑壳(归一);
        return { code: 0, 记了: true, 接脑壳: true, 排队序号: 任务.序号, 类型, message_id, ...(语音 ? { 语音 } : {}) };
      }

      // 1) 收到、去重也通过了，才挂 Typing（跳过的那条在函数开头就 return 了，不会走到这儿）。
      if (要挂表情) {
        // 上一轮没摘干净的（去重关着时可能重复投递）：先清掉，别留一堆永消不掉的 Typing。
        if (表情缓存.取(message_id)) await 摘表情({ message_id, 缓存: 表情缓存 });
        await 挂表情({ 设置值, message_id, emoji_type: 表情设置.收到表情, 缓存: 表情缓存 });
      }

      let 回了 = null;
      let 回退 = false;
      let 成功 = true;
      const 要回 = 文本值(设置值.收到就回);
      if (要回 && message_id && 客户端) {
        const 回的结果 = await 回消息({ 设置值, message_id, chat_id, 文字: 要回 });
        回了 = 回的结果.回了;
        回退 = 回的结果.回退;
        成功 = 回的结果.成功 === true;
      }

      // 2) 摘掉处理中的 Typing；3) 再按结果挂结果表情：
      //    成功 → 成功表情（默认 DONE，常驻不摘）；失败 → 失败表情（常驻不摘）；
      //    常驻=false 时回到旧行为：成功什么都不挂、失败挂 CrossMark。
      if (要挂表情) {
        await 改挂结果表情({ 设置值, message_id, 成功 });
      }

      return { code: 0, 记了: true, 回了, 回退, 成功, 类型, message_id, ...(语音 ? { 语音 } : {}) };
    } finally {
      // 处理完（不管成没成）才记进「见过」，半路崩掉下次还能再处理一遍。
      if (去重) {
        if (message_id) 去重.记下(message_id);
        正在处理.delete(message_id);
      }
    }
  }

  /**
   * 合并后的一批：每条都照样记一行台账、记一条「见过」（时间、顺序各留各的），
   * 但只回一次、只问脑壳一次，回的那次挂在最后一条上（reply 得有具体目标）。
   * 合并后的文字每行前面带 [HH:MM:SS]，所以往下送的人仍然知道每条是什么时候来的。
   */
  async function 处理一批(项们) {
    const 设置值 = 设置();
    const 去重 = 设置值.去重.开 ? 去重器(设置值) : null;
    const 通过 = [];
    for (const 项 of 项们) {
      const 编号 = 项?.归一?.message_id;
      if (去重 && 编号 && (正在处理.has(编号) || 去重.查过(编号))) continue;
      if (去重 && 编号) 正在处理.add(编号);
      通过.push(项);
    }

    // 语音：合并开着时消息走这里（默认就是这条路），所以每条 audio 也得先转。
    // 转不了就用原来的 [audio] 文件名，整批照旧往下走。
    const 语音表 = new Map();
    for (const 项 of 通过) {
      if (项?.归一?.类型 !== "audio") continue;
      try {
        const 转 = await 试转写语音(项.归一);
        项.归一 = 转.归一;
        if (转.语音) 语音表.set(项, 转.语音);
      } catch (错误) {
        // 试转写语音 自己已经兵不血刃了；这里再抦一层，只防它哪天变回会抛。
        日志("错误", "语音转写没接住，这条用原文件名", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
      }
    }

    try {
      if (通过.length === 0) return { code: 0, 跳过: true, 原因: "这一批都处理过" };

      // 台账：每条一行，用自己的时间（同一批共一个「合并条数」）。
      for (const 项 of 通过) {
        try {
          写台账文件(取绝对(设置值.台账), {
            时间: 项.时间.toISOString(),
            chat_id: 项.归一.chat_id,
            message_id: 项.归一.message_id,
            类型: 项.归一.类型,
            文字摘要: 项.归一.摘要,
            合并条数: 通过.length,
            ...(语音表.get(项)?.成功 ? { 语音转写: true } : {}),
          });
        } catch (错误) {
          日志("错误", "记飞书收台账失败", { 错误: String(错误?.message ?? 错误).slice(0, 200) });
        }
      }

      const 末项 = 通过[通过.length - 1];
      const 合并文字 = 通过.map((项) => `[${格式时刻(项.时间)}] ${项.归一.文字}`).join("\n");
      const 合并归一 = {
        ...末项.归一,
        文字: 合并文字,
        摘要: 摘要(合并文字, 设置值.文字摘要最长),
      };
      const { chat_id, message_id, 类型 } = 合并归一;
      const 表情设置 = 设置值.表情回应;
      const 要挂表情 = 表情设置.开 && Boolean(message_id) && Boolean(客户端?.im?.v1?.message?.reaction);

      // 接脑壳：整批当成一条问（文字里保留每条的时间和顺序），Typing 挂在最后一条上。
      if (要接脑壳(合并归一, 设置值)) {
        if (要挂表情) {
          if (表情缓存.取(message_id)) await 摘表情({ message_id, 缓存: 表情缓存 });
          await 挂表情({ 设置值, message_id, emoji_type: 表情设置.收到表情, 缓存: 表情缓存 });
        }
        const 任务 = 入队接脑壳(合并归一, { 条数: 通过.length, 时间们: 通过.map((项) => 项.时间.toISOString()) });
        return {
          code: 0,
          记了: true,
          合并了: 通过.length,
          接脑壳: true,
          排队序号: 任务.序号,
          类型,
          message_id,
          ...(语音表.size ? { 语音: [...语音表.values()] } : {}),
        };
      }

      if (要挂表情) {
        if (表情缓存.取(message_id)) await 摘表情({ message_id, 缓存: 表情缓存 });
        await 挂表情({ 设置值, message_id, emoji_type: 表情设置.收到表情, 缓存: 表情缓存 });
      }

      let 回了 = null;
      let 回退 = false;
      let 成功 = true;
      const 要回 = 文本值(设置值.收到就回);
      if (要回 && message_id && 客户端) {
        const 回的结果 = await 回消息({ 设置值, message_id, chat_id, 文字: 要回 });
        回了 = 回的结果.回了;
        回退 = 回的结果.回退;
        成功 = 回的结果.成功 === true;
      }

      if (要挂表情) await 改挂结果表情({ 设置值, message_id, 成功 });

      return {
        code: 0,
        记了: true,
        合并了: 通过.length,
        回了,
        回退,
        成功,
        类型,
        message_id,
        ...(语音表.size ? { 语音: [...语音表.values()] } : {}),
      };
    } finally {
      // 跟逐条那条路一样：处理完才记进「见过」，半路崩掉下次还能再来一遍。
      if (去重) {
        for (const 项 of 通过) {
          if (项?.归一?.message_id) 去重.记下(项.归一.message_id);
          正在处理.delete(项?.归一?.message_id);
        }
      }
    }
  }

  /**
   * 长连接入口：先把同一会话连着来的几条攒成一批（延迟可配），到点整批交出去。
   * 合并关着、或 延迟毫秒=0 时，直接逐条走 处理消息（老行为，一条回一次）。
   */
  function 收消息(数据) {
    const 合并 = 设置().合并;
    if (!合并.开 || 合并.延迟毫秒 <= 0) return 处理消息(数据);
    const 消息 = 数据?.message ?? 数据?.event?.message ?? {};
    const 归一 = 归一消息(消息, 设置().文字摘要最长);
    const 键 = 归一.chat_id || "默认";
    return 合并器.收(键, { 数据, 归一, 时间: 时钟() });
  }

  async function 起() {
    if (连着) return { 连上了: true, 原因: "已经在连着" };
    const 设置值 = 设置();
    if (!设置值.开) return { 连上了: false, 原因: "开关关着，没连" };

    const 密钥 = 读密钥(取绝对(设置值.密钥));
    if (!密钥 || !密钥.app_id || !密钥.app_secret) {
      日志("错误", "飞书密钥缺失或读不到，没连", { 文件: 设置值.密钥 });
      return { 连上了: false, 原因: "飞书密钥缺失或读不到" };
    }
    当前密钥 = 密钥;
    重连次数 = 0;
    曾连上 = false;

    try {
      const sdk = SDK ?? (await import("@larksuiteoapi/node-sdk"));
      客户端 = new sdk.Client({ appId: 密钥.app_id, appSecret: 密钥.app_secret });

      // 真实 SDK 的 WSClient 不是 EventEmitter：连接状态从构造时的回调来。
      //   onReady        第一次连上
      //   onReconnecting 断开、开始重连
      //   onReconnected  重连成功
      //   onError        致命错误（初次连不上 / 重连次数用尽）
      // 断线/出错只记日志、不崩；重连交给 SDK 自己。密钥一律不进日志。
      const ws = new sdk.WSClient({
        appId: 密钥.app_id,
        appSecret: 密钥.app_secret,
        loggerLevel: sdk.LoggerLevel?.info ?? 2,
        onReady: () => {
          曾连上 = true;
          连着 = true;
          记连接事件("连上");
          日志("信息", "飞书长连接已就绪");
        },
        onReconnecting: () => {
          连着 = false;
          记连接事件("断了", { 原因: "网络断开", 类别: "网络断开", 主动: false, 细节: "长连接断开，SDK 开始重连" });
          重连次数 += 1;
          记连接事件("重连", { 第几次: 重连次数 });
          日志("信息", `飞书长连接断开，开始第 ${重连次数} 次重连`);
        },
        onReconnected: () => {
          连着 = true;
          日志("信息", "飞书长连接重连成功");
          // 断过就要有「连上」这一行，不然 日志.jsonl 里只有「断了」、人看会以为一直断着
          // （2026-11-10 版本之子就因此误判过一次；它的体检也只数「断了」，网络抖几下就红得不明不白）。
          记连接事件("连上", { 重连成功: true });
        },
        onError: (错误) => {
          const 原因 = 去敏(错误?.message ?? 错误);
          日志("错误", "飞书长连接出错", { 错误: 原因 });
          if (连着) {
            连着 = false;
            const 类别 = 判定断因(原因);
            记连接事件("断了", {
              原因: 原因 ? `${类别}：${原因}` : 类别,
              类别,
              主动: false,
              细节: 原因 || "长连接出错",
            });
          } else if (!曾连上) {
            // 第一次就没连上：也留一行，写清原因。
            记连接事件("断了", { 原因: `连接失败：${原因 || "未知原因"}`, 类别: "连接失败", 主动: false });
          }
        },
      });
      连接 = ws;

      // EventDispatcher 必须传一个对象，否则 SDK 内部 destructure 会崩：
      // Cannot destructure property 'encryptKey' of 'params' as it is undefined.
      const 分发器 = new sdk.EventDispatcher({}).register({
        "im.message.receive_v1": (数据) => 收消息(数据),
      });
      ws.start({ eventDispatcher: 分发器 });
      日志("信息", "飞书长连接已启动，等待就绪（onReady 里记连上）");
      return { 连上了: true };
    } catch (错误) {
      连着 = false;
      连接 = null;
      客户端 = null;
      const 原因 = 去敏(错误?.message ?? 错误);
      日志("错误", "飞书长连接启动失败，没崩", { 错误: 原因 });
      return { 连上了: false, 原因: `启动失败：${原因}` };
    }
  }

  async function 停() {
    if (连着) 记连接事件("断了", { 原因: "主动断开（停了插件）", 类别: "主动断开", 主动: true });
    try {
      接脑壳状态.订阅取消?.();
    } catch {
      // 取消订阅失败不影响停插件。
    }
    接脑壳状态.订阅取消 = null;
    接脑壳状态.就绪 = false;
    连着 = false;
    try {
      连接?.close?.();
    } catch (错误) {
      日志("错误", "断开飞书长连接出错", { 错误: 去敏(错误?.message ?? 错误) });
    }
    连接 = null;
    当前密钥 = null;
    曾连上 = false;
    // 攒着还没到点的那几条不能丢：停之前先整批处理掉（客户端等它们回完再撑）。
    try {
      await 合并器.冲全部();
    } catch {
      // 冲失败只影响还没处理的几条，不影响停插件。
    }
    客户端 = null;
  }

  function 状态() {
    return { 连着, 设置开: 设置().开 };
  }

  // 接脑壳开着就先订上 对话.说完了（设置 setup 时读一次，改开关要重启/热换）。
  if (设置().接脑壳.开) 确保接脑壳订阅();

  // 表情缓存也交出去：验收要查「删完有没有从表里去掉」，也方便测试看上限。
  // 接脑壳 交出去给测试直接喂事件、看队列。
  return {
    起,
    停,
    处理消息,
    收消息,
    状态,
    设置,
    表情缓存,
    合并: {
      收: (键, 项) => 合并器.收(键, 项),
      冲: (键) => 合并器.冲(键),
      冲全部: () => 合并器.冲全部(),
      状态: () => 合并器.状态(),
    },
    接脑壳: {
      收到说完,
      确保专用对话,
      状态() {
        return {
          队列长: 接脑壳状态.队列.length,
          在途: 接脑壳状态.在途 ? { ...接脑壳状态.在途, 超时句柄: undefined } : null,
          序号: 接脑壳状态.序号,
          专用对话: { ...专用对话状态 },
        };
      },
    },
  };
}
