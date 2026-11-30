// 发动机插件：全项目唯一碰 pi 的地方。
// 把 pi 的会话包装成「发动机.*」能力，把 pi 的事件翻译成叹生自己的事件。
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { defineTool, compact } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { 造回答 } from "./假回答.mjs";
import { 是卡死 } from "./判断.mjs";
import { 算占用 } from "./换算.mjs";
import {
  压缩默认值,
  合压缩配置,
  折叠旧工具结果,
  读板块压缩 as 读板块压缩配置,
  写压缩落点 as 写落点,
  用便宜模型压 as 调便宜模型压,
} from "./压缩.mjs";
import {
  造假模型,
  开pi会话,
  建模型运行时,
  取回答文字,
  取支持思考档位,
  模型能看图,
} from "./pi接线.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** pi 自带、板块随时能用的基础工具。 */
export const 基础工具名 = ["read", "write", "edit", "bash", "grep", "find", "ls"];

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「发动机」字段可以覆盖。 */
export const 默认设置 = {
  基础工具: 基础工具名,
  保护超时毫秒: 5000,
  可选模型: [
    { 提供方: "opencode-go", 型号: "deepseek-v4.1-flash" },
    { 提供方: "opencode-go", 型号: "glm-5.3-flash" },
    { 提供方: "opencode-go", 型号: "glm-5.3" },
    { 提供方: "openai", 型号: "gpt-6.1-sol" },
    { 提供方: "openai", 型号: "gpt-6.1-terra" },
    { 提供方: "deepseek", 型号: "deepseek-flash" },
    { 提供方: "deepseek", 型号: "deepseek-v4-pro" },
  ],
  图片上限: 4,
  图片最大字节: 10 * 1024 * 1024,
  压缩: 压缩默认值,
};

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 摘要只留前面这么多字，太长的用省略号收尾。 */
function 截字(值, 上限) {
  const 文 = String(值 ?? "");
  return 文.length > 上限 ? `${文.slice(0, 上限)}…` : 文;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置() {
  let 文本;
  try {
    文本 = fs.readFileSync(path.join(插件目录, "默认设置.json"), "utf8");
  } catch {
    return structuredClone(默认设置);
  }
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`发动机的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) {
    throw new Error("发动机的 默认设置.json 得是一个 JSON 对象");
  }
  return 内容;
}

/** 默认设置 + 本机配置（ctx.配置.发动机）覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 结果 = { ...默认 };
  if (覆盖 && typeof 覆盖 === "object" && !Array.isArray(覆盖)) {
    for (const [键, 值] of Object.entries(覆盖)) {
      if (值 !== undefined) 结果[键] = 值;
    }
  }

  const 工具 = Array.isArray(结果.基础工具)
    ? 结果.基础工具
        .filter((名) => typeof 名 === "string" && 名.trim())
        .map((名) => 名.trim())
    : [];
  const 可选模型 = Array.isArray(结果.可选模型)
    ? 结果.可选模型
        .map((项) => {
          if (typeof 项 === "string") {
            const 部分 = 项.split(/\s*\/\s*/);
            return 部分.length >= 2
              ? { 提供方: 部分[0].trim(), 型号: 部分.slice(1).join("/").trim() }
              : null;
          }
          if (项 && typeof 项 === "object" && !Array.isArray(项)) {
            const 提供方 = typeof 项.提供方 === "string" ? 项.提供方.trim() : "";
            const 型号 = typeof 项.型号 === "string" ? 项.型号.trim() : "";
            const 显示名 = typeof 项.显示名 === "string" && 项.显示名.trim() ? 项.显示名.trim() : undefined;
            return 提供方 && 型号 ? { 提供方, 型号, ...(显示名 ? { 显示名 } : {}) } : null;
          }
          return null;
        })
        .filter(Boolean)
    : [];
  return {
    基础工具: 工具.length > 0 ? [...new Set(工具)] : [...默认.基础工具],
    保护超时毫秒: 取正整数(结果.保护超时毫秒, 默认.保护超时毫秒),
    可选模型: 可选模型.length > 0 ? 可选模型 : structuredClone(默认.可选模型 ?? []),
    图片上限: 取正整数(结果.图片上限, 默认.图片上限),
    图片最大字节: 取正整数(结果.图片最大字节, 默认.图片最大字节),
  };
}

/** 从 pi 的助手消息里取出思考原文；有几段拼几段。 */
export function 取回答思考(消息) {
  const 内容 = 消息?.content;
  if (!Array.isArray(内容)) return "";
  return 内容
    .filter((块) => 块 && 块.type === "thinking" && typeof 块.thinking === "string")
    .map((块) => 块.thinking)
    .join("\n")
    .trim();
}

/** 把界面发来的图片整理成 pi 要的 {type,data,mimeType}；坏的直接说清楚。 */
export function 规整图片(图片们, { 上限 = 4, 最大字节 = 10 * 1024 * 1024 } = {}) {
  if (图片们 === undefined || 图片们 === null) return [];
  if (!Array.isArray(图片们)) throw new Error("「图片」得是一个列表");
  if (图片们.length > 上限) throw new Error(`一次最多发 ${上限} 张图`);
  return 图片们.map((项, 序) => {
    if (!项 || typeof 项 !== "object" || Array.isArray(项)) {
      throw new Error(`第 ${序 + 1} 张图格式不对`);
    }
    let 数据 = typeof 项.数据 === "string" ? 项.数据 : typeof 项.data === "string" ? 项.data : "";
    let 媒体类型 =
      typeof 项.媒体类型 === "string"
        ? 项.媒体类型
        : typeof 项.mimeType === "string"
          ? 项.mimeType
          : "";
    if (!数据.trim()) throw new Error(`第 ${序 + 1} 张图没有内容`);
    数据 = 数据.replace(/^data:[^;,]*;base64,/i, "").replace(/\s+/g, "");
    if (!媒体类型) {
      const 匹配 = /^data:([^;,]+);base64,/i.exec(String(项.数据 ?? 项.data ?? ""));
      媒体类型 = 匹配?.[1] ?? "image/png";
    }
    const 字节 = Math.floor((数据.length * 3) / 4);
    if (字节 > 最大字节) {
      throw new Error(`第 ${序 + 1} 张图太大（约 ${Math.round(字节 / 1024 / 1024)} MB），上限 ${Math.round(最大字节 / 1024 / 1024)} MB`);
    }
    return { type: "image", data: 数据, mimeType: 媒体类型 };
  });
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/发动机 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

/** pi 给的占用换算成叹生的话；测不出就明说，不瞎估。 */
export const 换算占用 = 算占用;

function 验证名字(名字) {
  if (typeof 名字 !== "string" || !名字.trim()) throw new Error("对话名字得是一个非空字符串");
  return 名字.trim();
}

function 验证文字(文字) {
  if (typeof 文字 !== "string" || !文字.trim()) throw new Error("要说的文字得是一个非空字符串");
  return 文字;
}

/**
 * 每条消息自带的「来源」：飞书进来的写 飞书，板块自己的活写 板块。
 * 回答按「触发这一轮的那条消息」的来源走，不按最后一条消息从哪来猜。
 * 不写就是 板块（板块这边发进来的都算板块的活）。
 */
export function 规整来源(来源) {
  const 原 = typeof 来源 === "string" ? 来源.replace(/[\r\n\t]+/g, " ").trim() : "";
  const 干净 = Array.from(原).slice(0, 20).join("");
  return 干净 || "板块";
}

/** 发到对话里的原文长这样：第一行写清来源，换行后才是要说的话。 */
export function 带来源文字(来源, 文字) {
  return `来源: ${规整来源(来源)}\n${文字}`;
}

/**
 * 模型那头的工具接口只认英文字母、数字、下划线做参数名，中文参数名会被弄丢（2026-11-04 脑壳：记对齐、发消息给板块全收不到参数）。
 * 给模型看时把参数名换成 a1、a2 这样的代号（说明里写上中文原名），模型调回来再翻回中文。嵌套的对象和数组里也一样换。
 */
export function 换成英文参数(格式) {
  if (!格式 || typeof 格式 !== "object" || Array.isArray(格式)) return { 格式, 还原: (值) => 值 };
  const 新 = { ...格式 };
  let 还原子项 = null;
  const 还原表 = {};
  if (格式.properties && typeof 格式.properties === "object") {
    新.properties = {};
    let 序 = 0;
    const 对照 = {};
    for (const [名, 子] of Object.entries(格式.properties)) {
      序 += 1;
      const 代号 = /^[A-Za-z_][A-Za-z0-9_]*$/.test(名) ? 名 : `a${序}`;
      对照[名] = 代号;
      const 转 = 换成英文参数(子);
      const 原说明 = 子 && typeof 子 === "object" && typeof 子.description === "string" ? 子.description : "";
      const 必填 = Array.isArray(格式.required) && 格式.required.includes(名) ? "（必填）" : "";
      新.properties[代号] = {
        ...转.格式,
        ...(代号 !== 名 ? { description: `「${名}」${必填}${原说明 ? `：${原说明}` : ""}` } : {}),
      };
      还原表[代号] = { 名, 还原: 转.还原 };
    }
    // 「必填」只写进说明，不让 pi 先挡：缺没缺由插件自己报（它们本来就会说「缺 项目」）。
    // 这样模型用代号或者直接用中文名发都收得到。
    if (Object.values(对照).some((代号, 序) => 代号 !== Object.keys(对照)[序])) {
      delete 新.required;
      新.additionalProperties = true;
    } else if (Array.isArray(格式.required)) {
      新.required = 格式.required;
    }
  }
  if (格式.items && typeof 格式.items === "object") {
    const 转 = 换成英文参数(格式.items);
    新.items = 转.格式;
    还原子项 = 转.还原;
  }
  const 还原 = (值) => {
    if (Array.isArray(值)) return 还原子项 ? 值.map((项) => 还原子项(项)) : 值;
    if (!值 || typeof 值 !== "object") return 值;
    const 出 = {};
    for (const [键, 子值] of Object.entries(值)) {
      const 表项 = 还原表[键];
      if (表项) 出[表项.名] = 表项.还原(子值);
      else 出[键] = 子值;
    }
    return 出;
  };
  return { 格式: 新, 还原 };
}

/**
 * 工具名同理：模型那头的工具接口只认英文字母、数字、下划线、横线（2026-11-04：帮手连报 4 次 400，一句话说不出来）。
 * 给模型看时换成英文名，说明里写上中文原名；记日志、台账时再翻回中文。
 */
const 工具英文名 = new Map();
const 工具中文名 = new Map();
const 手写英文名 = {
  发对外消息: "send_outside_message",
  记对齐: "record_alignment",
  拆活: "split_work",
  派活: "dispatch_work",
  开帮手: "open_helper",
  组合结论: "combine_result",
  备份: "run_backup",
  申请改页面: "request_page",
  申请装面板: "request_panel",
  申请改开场: "request_opening",
  提议改进: "propose_improvement",
  开会: "open_meeting",
  删进回收站: "delete_to_trash",
  发消息给板块: "message_board",
  巡检: "run_inspection",
  换会话: "switch_session",
};

/**
 * 没手写英文名的工具，按中文名算一个固定代号：同名同号，跟注册顺序无关。
 * （2026-11-10：以前是 `tool_${已注册数量+1}`，重启或换加载顺序同一个号就指到别的工具，
 *  研究 09:33 的 tool_16 到 11:03 变成了「追加决策」。）
 */
function 按名字取代号(名) {
  return "t_" + createHash("sha1").update(名, "utf8").digest("hex").slice(0, 8);
}

/** 中文工具名换成给模型看的英文名；本来就是英文的照原样。 */
export function 换成英文工具名(工具名) {
  const 名 = String(工具名 ?? "");
  if (/^[a-zA-Z0-9_-]+$/.test(名)) return 名;
  const 已定 = 工具英文名.get(名);
  if (已定) return 已定;
  const 备选 = 手写英文名[名] ?? 按名字取代号(名);
  let 代号 = 备选;
  let 序 = 1;
  while (工具中文名.has(代号) && 工具中文名.get(代号) !== 名) {
    序 += 1;
    代号 = `${备选}_${序}`;
  }
  工具英文名.set(名, 代号);
  工具中文名.set(代号, 名);
  return 代号;
}

/** 英文名换回中文原名，给日志和台账看。 */
export function 换回中文工具名(工具名) {
  const 名 = String(工具名 ?? "");
  return 工具中文名.get(名) ?? 名;
}

/**
 * 每一轮开始前的钩子：调一次能力拿新的开场文字，把系统提示里上一次的开场整段换掉。
 * 只换这一段，pi 自己加的工具说明不动；拿失败或找不到上一次的开场，就什么都不改。
 * 状态.上次 记着这一轮用的开场，下一轮拿它去找、去换。
 */
export function 造每轮重读钩子({ 取能力, 能力名, 参数, 状态, 调用者 } = {}) {
  const 名字 = String(能力名 ?? "").trim();
  if (!名字) throw new Error("每轮重读要写明能力名");
  const 记 = 状态 && typeof 状态 === "object" ? 状态 : { 上次: "" };
  const 固定参数 = 参数 && typeof 参数 === "object" && !Array.isArray(参数) ? 参数 : {};

  return async function 每轮开始(事件 = {}) {
    const 当前 = 事件?.systemPrompt;
    if (typeof 当前 !== "string" || !当前) return undefined;
    const 上次 = typeof 记.上次 === "string" ? 记.上次 : "";
    if (!上次) return undefined;
    const 位置 = 当前.indexOf(上次);
    if (位置 < 0) return undefined;

    let 新文字;
    try {
      const 能力 = await 取能力(名字);
      if (typeof 能力 !== "function") return undefined;
      新文字 = await 能力({
        ...固定参数,
        ...(调用者 && typeof 调用者 === "object" ? { 调用者 } : {}),
      });
    } catch {
      return undefined;
    }
    if (typeof 新文字 !== "string" || !新文字) return undefined;
    记.上次 = 新文字;
    if (新文字 === 上次) return undefined;
    return {
      systemPrompt: `${当前.slice(0, 位置)}${新文字}${当前.slice(位置 + 上次.length)}`,
    };
  };
}

export async function setup(ctx) {
  const 配置 = ctx.配置 ?? {};
  const 设置 = 合设置(读默认设置(), 配置.发动机);
  const 基础工具 = 设置.基础工具;
  const 根 = 算项目根();
  const 数据目录 = path.join(根, "data", "插件", "发动机");
  const agentDir = path.join(数据目录, "pi");
  const authPath = path.join(agentDir, "auth.json");
  const 对话目录 = path.join(数据目录, "对话");

  let rt;
  try {
    rt = await 建模型运行时({ agentDir, authPath });
  } catch (错误) {
    throw new Error(`发动机起不来：pi 的模型运行时建不了（${错误?.message ?? 错误}）`);
  }

  const 对话表 = new Map();
  // 已经用过的编号不再自动发出去；显式传编号时可以复用（就是「接着用那一条」）。
  const 用过的编号 = new Set();
  let 下一个编号 = 0;

  // 保护插件的超时：默认看 默认设置.json，config/本机.json 顶层的「保护超时毫秒」优先。
  const 保护超时毫秒 = 取正整数(配置.保护超时毫秒, 设置.保护超时毫秒);
  const 图片上限 = 设置.图片上限;
  const 图片最大字节 = 设置.图片最大字节;

  // 每条对话第一次用工具、又发现底座没装时，只提醒一次（启动时已经醒目提示过）。
  const 提醒过没装的对话 = new Set();
  // 共享层权限插件没装时，每条对话只提醒一次。
  const 提醒过没权限的对话 = new Set();

  // 插件登记的工具：工具名 → {工具名, 说明, 参数格式, 能力名, 来源插件, 类型}。
  // 放内存里；同名再登记就覆盖，给以后热加载留路。
  const 登记的工具 = new Map();

  async function 取底座能力(名) {
    try {
      return await ctx.取能力(名);
    } catch {
      return null;
    }
  }

  /** 等保护插件做完，最多等这么多毫秒；超时就当它出错，拦下这次工具调用。 */
  function 限时做完(函数, 说明) {
    let 定时 = null;
    const 超时 = new Promise((_, 拒绝) => {
      定时 = setTimeout(() => {
        拒绝(new Error(`保护插件超时（${保护超时毫秒} 毫秒）：${说明}`));
      }, 保护超时毫秒);
    });
    const 干活 = Promise.resolve().then(函数);
    return Promise.race([干活, 超时]).finally(() => {
      if (定时) clearTimeout(定时);
    });
  }

  function 记底座出错({ 对话编号, 名字 }, 插件, 工具名, 错误) {
    ctx.发事件("底座.出错", {
      对话编号,
      名字,
      插件,
      工具名,
      错误: 错误?.message ?? String(错误),
    });
  }

  /**
   * 工具执行前的钩子：先问硬底线，再问共享层权限，最后给写文件存快照，都过了才放行。
   * 三种情况分清：没装就照常执行但提醒；装了却出错/超时就拦；快照没存上也拦。
   */
  async function 检查工具调用({ 对话编号, 名字, 工作目录, 事件 }) {
    // 模型看到的是英文名，保护和日志认的是中文原名。
    const 工具名 = 换回中文工具名(事件?.toolName);
    const 工具参数 = 事件?.input && typeof 事件.input === "object" ? 事件.input : {};
    const 要写文件 = 工具名 === "write" || 工具名 === "edit";

    const 硬底线 = await 取底座能力("硬底线.检查");
    const 权限 = await 取底座能力("共享层.检查权限");
    const 快照 = 要写文件 ? await 取底座能力("快照.存") : null;

    const 缺 = [];
    if (要写文件 && !快照) 缺.push("快照");
    if (!硬底线) 缺.push("硬底线");
    if (缺.length > 0 && !提醒过没装的对话.has(对话编号)) {
      提醒过没装的对话.add(对话编号);
      ctx.发事件("底座.没装", {
        对话编号,
        名字,
        缺,
        说明: `当前没有保护（缺 ${缺.join(" / ")}），工具照常执行`,
      });
    }
    if (!权限 && !提醒过没权限的对话.has(对话编号)) {
      提醒过没权限的对话.add(对话编号);
      ctx.发事件("共享层.没装", {
        对话编号,
        名字,
        说明: "共享层权限没装，板块之间没有隔离",
      });
    }

    if (硬底线) {
      let 结果;
      try {
        结果 = await 限时做完(
          () => 硬底线({ 对话编号, 名字, 工具名, 参数: 工具参数, 工作目录 }),
          "硬底线.检查",
        );
      } catch (错误) {
        记底座出错({ 对话编号, 名字 }, "硬底线", 工具名, 错误);
        return { block: true, reason: `保护插件出错，先不执行：${错误?.message ?? 错误}` };
      }
      if (!结果 || typeof 结果 !== "object" || typeof 结果.放行 !== "boolean") {
        const 错误 = new Error("硬底线没给「放行: true/false」");
        记底座出错({ 对话编号, 名字 }, "硬底线", 工具名, 错误);
        return { block: true, reason: `保护插件出错，先不执行：${错误.message}` };
      }
      if (结果.放行 === false) {
        return { block: true, reason: 结果.理由 || "硬底线拦下了这次操作" };
      }
    }

    // 再问共享层：个人层、别人地盘、共享层里只许某几家写的文件，都在这道钩子里拦。
    if (权限) {
      let 结果;
      try {
        结果 = await 限时做完(
          () =>
            权限({
              对话编号,
              名字,
              工具名,
              参数: 工具参数,
              工作目录,
            }),
          "共享层.检查权限",
        );
      } catch (错误) {
        记底座出错({ 对话编号, 名字 }, "共享层", 工具名, 错误);
        return { block: true, reason: `保护插件出错，先不执行：${错误?.message ?? 错误}` };
      }
      if (!结果 || typeof 结果 !== "object" || typeof 结果.放行 !== "boolean") {
        const 错误 = new Error("共享层.检查权限 没给「放行: true/false」");
        记底座出错({ 对话编号, 名字 }, "共享层", 工具名, 错误);
        return { block: true, reason: `保护插件出错，先不执行：${错误.message}` };
      }
      if (结果.放行 === false) {
        return { block: true, reason: 结果.理由 || "共享层权限拦下了这次操作" };
      }
    }

    if (要写文件 && 快照) {
      const 原路径 = typeof 工具参数.path === "string" ? 工具参数.path : "";
      const 绝对路径 = 原路径.trim()
        ? path.isAbsolute(原路径)
          ? path.normalize(原路径)
          : path.resolve(工作目录, 原路径)
        : "";

      let 结果;
      try {
        if (!绝对路径) throw new Error("要写的文件没给路径");
        结果 = await 限时做完(
          () => 快照({ 对话编号, 名字, 路径: 绝对路径 }),
          "快照.存",
        );
      } catch (错误) {
        记底座出错({ 对话编号, 名字 }, "快照", 工具名, 错误);
        return { block: true, reason: "快照没存上，先不改，免得退不回" };
      }
      if (!结果 || typeof 结果.快照编号 !== "string" || !结果.快照编号.trim()) {
        const 错误 = new Error("快照.存 没返回快照编号");
        记底座出错({ 对话编号, 名字 }, "快照", 工具名, 错误);
        return { block: true, reason: "快照没存上，先不改，免得退不回" };
      }
    }

    return undefined;
  }

  function 取记录(对话编号) {
    const 记录 = 对话表.get(对话编号);
    if (!记录) throw new Error(`找不到对话：${对话编号}`);
    return 记录;
  }

  /** 这一轮没走到正常说完就结束了（例如被停下）：照实发一个事件，别让等它的人干等。 */
  function 报一轮停(记录, 原因) {
    if (记录.正在关) return;
    ctx.发事件("对话.停了", {
      对话编号: 记录.编号,
      名字: 记录.名字,
      原因,
    });
  }

  function 报错(记录, 错误) {
    if (记录.正在关) return;
    ctx.发事件("对话.出错", {
      对话编号: 记录.编号,
      名字: 记录.名字,
      错误: 错误?.message ?? String(错误),
    });
  }

  function 忙不忙(记录) {
    return Boolean(记录.忙 || 记录.会话.isStreaming || 记录.会话.isCompacting);
  }

  /** pi 的事件翻译成叹生的事件。这里抛错也不许把内核带崩。 */
  function 处理pi事件(记录, 事件) {
    if (!事件 || typeof 事件 !== "object") return;

    // 用户那条消息进来了：认领它自己的轮次和来源（发一句话时排的队，按先来后到配）。
    // 后面的助手回答都跟着这一条走，直到下一条用户消息进来。
    if (事件.type === "message_start" && 事件.message?.role === "user") {
      const 项 = 记录.待认领.shift() ?? null;
      记录.当前轮次 = 项?.轮次 ?? null;
      记录.当前来源 = 项?.消息来源 ?? null;
      return;
    }

    if (事件.type === "message_start" && 事件.message?.role === "assistant") {
      记录.消息序号 += 1;
      记录.当前消息编号 = 记录.消息序号;
      记录.思考开始毫秒 = Date.now();
      记录.本轮思考秒数 = null;
      return;
    }

    if (事件.type === "message_update") {
      const 内 = 事件.assistantMessageEvent;
      if (内?.type === "text_delta" || 内?.type === "thinking_delta") {
        // 压缩时模型写的摘要不是给用户看的回答，别当成回答往外吐。
        if (记录.压缩中) return;
        if (typeof 内.delta !== "string" || !内.delta) return;
        ctx.发事件("对话.片段", {
          对话编号: 记录.编号,
          消息编号: 记录.当前消息编号,
          类型: 内.type === "text_delta" ? "字" : "思考",
          增量: 内.delta,
        });
        return;
      }
      if (内?.type === "thinking_end") {
        if (记录.思考开始毫秒) {
          const 毫秒 = Date.now() - 记录.思考开始毫秒;
          记录.本轮思考秒数 = Math.max(1, Math.round(毫秒 / 1000));
        }
        return;
      }
      return;
    }

    if (事件.type === "message_end" && 事件.message?.role === "assistant") {
      // 压缩时 pi 会让模型写摘要，那个也是 assistant 消息，但不是给用户看的回答，别算进去。
      if (记录.压缩中) return;
      // 带工具调用的消息只是中间步骤，等最后那条回答。
      if (事件.message.stopReason === "toolUse") return;
      记录.本轮回答.push({
        消息: 事件.message,
        消息编号: 记录.当前消息编号,
        轮次: 记录.当前轮次,
        消息来源: 记录.当前来源,
      });
      return;
    }

    if (事件.type === "compaction_start") {
      记录.压缩中 = true;
      记录.压缩开始毫秒 = Date.now();
      记录.压缩多花调用 = 0;
      记录.压缩用模型 = null;
      ctx.发事件("对话.压缩开始", {
        对话编号: 记录.编号,
        原因: 事件.reason,
        会重试: null,
      });
      return;
    }

    if (事件.type === "compaction_end") {
      记录.压缩中 = false;
      const 结果 = 事件.result && typeof 事件.result === "object" ? 事件.result : {};
      const 开始 = 记录.压缩开始毫秒;
      const 耗时毫秒 = 开始 ? Date.now() - 开始 : null;
      // 一行一笔账：这一次压缩前后多少 token、花了多久、用的哪条模型、多花了多少钱。
      // 单独一条事件名（发动机.压缩完成），就是方便试点后从 data/日志 直接汇总，不混在总量里。
      ctx.发事件("发动机.压缩完成", {
        对话编号: 记录.编号,
        名字: 记录.名字,
        原因: 事件.reason ?? null,
        压缩前token: Number.isFinite(结果.tokensBefore) ? 结果.tokensBefore : null,
        压缩后token: Number.isFinite(结果.estimatedTokensAfter) ? 结果.estimatedTokensAfter : null,
        耗时毫秒,
        用的模型: 记录.压缩用模型 ?? "会话自己的模型",
        多花调用次数: 记录.压缩多花调用 ?? 0,
        这次花费: Number.isFinite(结果.usage?.cost?.total) ? 结果.usage.cost.total : null,
      });
      记录.压缩开始毫秒 = 0;
      ctx.发事件("对话.压缩结束", {
        对话编号: 记录.编号,
        原因: 事件.reason,
        会重试: Boolean(事件.willRetry),
      });
      if (是卡死(事件)) {
        记录.刚卡死 = true;
        ctx.发事件("对话.卡死", {
          对话编号: 记录.编号,
          名字: 记录.名字,
          原因: 事件.errorMessage,
        });
      } else if (事件.errorMessage) {
        报错(记录, new Error(事件.errorMessage));
      }
      return;
    }

    if (事件.type === "agent_settled") {
      if (记录.正在关) return;
      记录.忙 = false;
      记录.压缩中 = false;
      const 回答们 = 记录.本轮回答;
      记录.本轮回答 = [];
      if (记录.刚卡死) {
        记录.刚卡死 = false;
        return;
      }
      if (回答们.length === 0) {
        // 空轮也要告诉外面「这一轮结束了」：被停下时换会话的安排不能一直挂着。
        if (事件.aborted) 报一轮停(记录, "被停下（这一轮没有回答）");
        记录.思考开始毫秒 = 0;
        记录.本轮思考秒数 = null;
        return;
      }

      const 最后 = 回答们[回答们.length - 1]?.消息;
      if (事件.aborted || 最后.stopReason === "aborted") {
        if (记录.主动停) {
          记录.主动停 = false;
        } else {
          报错(记录, new Error("对话被停下了"));
        }
        报一轮停(记录, "被停下");
        记录.思考开始毫秒 = 0;
        记录.本轮思考秒数 = null;
        return;
      }
      if (最后.stopReason === "error" || 最后.stopReason === "length") {
        const 原因 =
          最后.stopReason === "length"
            ? "回答被截断了"
            : 最后.errorMessage || "模型报错了（没给原因）";
        报错(记录, new Error(原因));
        return;
      }
      if (最后.stopReason !== "stop") {
        报错(记录, new Error(`模型停下的原因不认识：${最后.stopReason}`));
        return;
      }

      // 最后一条是好的：这一轮里成功回答的，按顺序都报出去。
      // 中途失败、后来被 pi 自动救回来的，不报成错误。
      for (const { 消息: 回答, 消息编号, 轮次, 消息来源 } of 回答们) {
        if (回答.stopReason !== "stop") continue;
        const 思考 = 取回答思考(回答);
        ctx.发事件("对话.说完了", {
          对话编号: 记录.编号,
          名字: 记录.名字,
          消息编号,
          // 这条回答是回哪一条消息的：轮次 + 消息来源都是那条消息自己带的，不用外面猜。
          轮次: 轮次 ?? null,
          // 字段叫「消息来源」，不叫「来源」：界面接口拿「来源」当事件名，撞上会把事件名冲掉。
          消息来源: 消息来源 ?? null,
          回复: 取回答文字(回答),
          思考: 思考 || null,
          思考秒数: 思考 ? 记录.本轮思考秒数 : null,
        });
      }
      记录.思考开始毫秒 = 0;
      记录.本轮思考秒数 = null;
    }
  }

  function 取指定编号(值) {
    if (值 === undefined || 值 === null) return null;
    if (typeof 值 !== "string" || !值.trim()) throw new Error("「对话编号」得是一个非空字符串");
    return 值.trim();
  }

  function 找恢复文件(值) {
    if (typeof 值 !== "string" || !值.trim()) return null;
    const 候选 = path.isAbsolute(值) ? path.normalize(值) : path.resolve(根, 值);
    if (!(候选 === 根 || 候选.startsWith(根 + path.sep))) {
      throw new Error(`对话记录文件只能在项目文件夹里：${值}`);
    }
    try {
      return fs.statSync(候选).isFile() ? 候选 : null;
    } catch {
      return null;
    }
  }

  /** 登记一个工具：别的插件按名字装进来，模型就能直接调。 */
  function 登记工具(参数 = {}) {
    const 工具名 = typeof 参数.工具名 === "string" ? 参数.工具名.trim() : "";
    if (!工具名) throw new Error("登记工具要写明「工具名」");
    if (基础工具.includes(工具名)) {
      throw new Error(`「${工具名}」是 pi 自带的基础工具，不能拿登记的工具顶替它`);
    }
    const 说明 = typeof 参数.说明 === "string" ? 参数.说明.trim() : "";
    if (!说明) throw new Error(`登记工具「${工具名}」要写一句「说明」，让模型知道什么时候用它`);
    const 参数格式 = 参数.参数格式;
    if (!参数格式 || typeof 参数格式 !== "object" || Array.isArray(参数格式)) {
      throw new Error(`登记工具「${工具名}」的「参数格式」得是一个 JSON Schema 对象`);
    }
    if (参数格式.type !== "object") {
      throw new Error(`登记工具「${工具名}」的「参数格式」type 得是 "object"`);
    }
    // 两种登记法：给「能力名」让发动机按名字去要能力；或者直接给「处理函数」。
    // 后者是给「一个插件要登记一堆来路不明的工具」用的：能力名表里不可能提前有它们。
    const 处理函数 = typeof 参数.处理函数 === "function" ? 参数.处理函数 : null;
    const 能力名 = typeof 参数.能力名 === "string" ? 参数.能力名.trim() : "";
    if (!处理函数 && !能力名) {
      throw new Error(`登记工具「${工具名}」要么写「能力名」，要么给「处理函数」`);
    }
    const 来源插件 = typeof 参数.来源插件 === "string" ? 参数.来源插件.trim() : "";
    if (!来源插件) throw new Error(`登记工具「${工具名}」要写明「来源插件」`);
    const 类型 = 参数.类型;
    if (类型 !== "公共" && 类型 !== "专属") {
      throw new Error(`登记工具「${工具名}」的「类型」只能是「公共」或「专属」`);
    }

    登记的工具.set(工具名, {
      工具名,
      说明,
      参数格式: structuredClone(参数格式),
      能力名,
      处理函数,
      来源插件,
      类型,
    });
    return { 登记了: true, 工具名 };
  }

  /** 列出现在登记了哪些工具，给板块插件决定装哪些。 */
  function 工具列表() {
    return [...登记的工具.values()]
      .map((项) => ({ 工具名: 项.工具名, 来源插件: 项.来源插件, 类型: 项.类型 }))
      .sort((甲, 乙) => 甲.工具名.localeCompare(乙.工具名, "zh"));
  }

  /** 把一个登记项变成 pi 的工具定义；模型调它时转手去要能力名。 */
  function 建工具定义(项, 对话编号, 名字) {
    const 英文 = 换成英文参数(项.参数格式);
    const 英文名 = 换成英文工具名(项.工具名);
    return defineTool({
      name: 英文名,
      label: 项.工具名,
      description: 英文名 === 项.工具名 ? 项.说明 : `「${项.工具名}」：${项.说明}`,
      parameters: Type.Unsafe(英文.格式),
      async execute(_工具调用编号, 模型给的参数) {
        try {
          const 中文参数 = 英文.还原(模型给的参数);
          const 入参 = {
            ...(中文参数 && typeof 中文参数 === "object" ? 中文参数 : {}),
            调用者: { 对话编号, 名字 },
          };
          const 结果 = 项.处理函数
            ? await 项.处理函数(入参)
            : await (await ctx.取能力(项.能力名))(入参);
          let 文字;
          if (typeof 结果 === "string") 文字 = 结果;
          else if (结果 === undefined) 文字 = "（没有返回内容）";
          else 文字 = JSON.stringify(结果);
          return { content: [{ type: "text", text: 文字 }], details: undefined };
        } catch (错误) {
          return {
            content: [
              {
                type: "text",
                text: `工具「${项.工具名}」出错：${错误?.message ?? String(错误)}`,
              },
            ],
            details: undefined,
            isError: true,
          };
        }
      },
    });
  }

  async function 开对话(参数 = {}) {
    const 指定编号 = 取指定编号(参数.对话编号);

    // 同一条对话已经开着：直接还回去，不再开第二条。
    if (指定编号 && 对话表.has(指定编号)) {
      const 已有 = 对话表.get(指定编号);
      return { 对话编号: 指定编号, 记录文件: 已有.记录文件 ?? null, 已存在: true };
    }

    const 名字 = 验证名字(参数.名字 ?? 指定编号 ?? `对话-${下一个编号 + 1}`);
    const 开场提示词 = 参数.开场提示词 ?? "";
    if (typeof 开场提示词 !== "string") throw new Error("开场提示词得是字符串");

    const 每轮重读能力 =
      typeof 参数.每轮重读能力 === "string" ? 参数.每轮重读能力.trim() : "";
    const 每轮重读参数 =
      参数.每轮重读参数 && typeof 参数.每轮重读参数 === "object" && !Array.isArray(参数.每轮重读参数)
        ? 参数.每轮重读参数
        : {};

    const 工具 = 参数.工具 ?? [];
    if (!Array.isArray(工具) || 工具.some((名) => typeof 名 !== "string" || !名.trim())) {
      throw new Error('「工具」得是一个名字列表，例如 ["read","write","edit","bash"]');
    }
    const 工具名们 = [...new Set(工具.map((名) => 名.trim()))];
    const 没登记 = 工具名们.filter((名) => !基础工具.includes(名) && !登记的工具.has(名));
    if (没登记.length > 0) {
      throw new Error(`这些工具没登记过，用不了：${没登记.join("、")}`);
    }
    // 给模型的那一份必须是英文名；弄错了模型那头直接 400，一句话都说不出来。
    const 给模型的工具名们 = 工具名们.map((名) => 换成英文工具名(名));
    const 不合规 = 给模型的工具名们.filter((名) => !/^[a-zA-Z0-9_-]+$/.test(名));
    if (不合规.length > 0) {
      throw new Error(`给模型的工具名只能用字母、数字、下划线、横线：${不合规.join("、")}`);
    }

    const 工作目录参数 = 参数.工作目录 ?? ".";
    if (typeof 工作目录参数 !== "string" || !工作目录参数.trim()) {
      throw new Error("「工作目录」得是一个非空字符串，相对项目根");
    }
    const 工作目录 = path.resolve(根, 工作目录参数);
    if (!(工作目录 === 根 || 工作目录.startsWith(根 + path.sep))) {
      throw new Error(`工作目录只能在项目文件夹里：${工作目录参数}`);
    }

    const 默认 = 配置.默认模型 ?? {};
    const 选的 = 参数.模型 ? { ...默认, ...参数.模型 } : 默认;
    const 提供方 = 选的.提供方 ?? "";
    const 型号 = 选的.型号 ?? "";
    const 用假模型 = 提供方 === "假";
    let 思考 = typeof 参数.思考 === "string" && 参数.思考.trim() ? 参数.思考.trim() : "";
    if (!思考) {
      // 板块重开对话时可能只传了名字（例如看门狗换会话），照着板块配置里的思考档位开。
      const 文件夹 = 名字.startsWith("板块-") ? 名字.slice("板块-".length) : "";
      if (文件夹) {
        try {
          const 板块配置 = JSON.parse(
            fs.readFileSync(path.join(根, "板块", 文件夹, "配置.json"), "utf8"),
          );
          if (typeof 板块配置?.思考 === "string" && 板块配置.思考.trim()) {
            思考 = 板块配置.思考.trim();
          }
        } catch {
          // 没配置就按 off 开，不拦着对话起来。
        }
      }
    }
    if (!思考) 思考 = "off";

    if (用假模型 && 配置.允许假模型 !== true) {
      throw new Error("配置里没允许假模型，开不了这条对话");
    }
    if (!提供方) throw new Error("没写模型提供方（config/本机.json 的默认模型）");
    if (!用假模型 && !型号) throw new Error("没写模型型号（config/本机.json 的默认模型）");

    let 编号;
    if (指定编号) {
      编号 = 指定编号;
    } else {
      do {
        下一个编号 += 1;
        编号 = `对话-${下一个编号}`;
      } while (对话表.has(编号) || 用过的编号.has(编号));
    }

    const 恢复文件 = 找恢复文件(参数.记录文件);
    let 假 = null;
    let 模型;

    // 每一轮开始前重新读开场：状态里记着上一轮用的那一整段，下一轮拿它去换。
    const 重读状态 = { 上次: 开场提示词 };
    const 每轮开始钩子 = 每轮重读能力
      ? 造每轮重读钩子({
          取能力: (名) => ctx.取能力(名),
          能力名: 每轮重读能力,
          参数: 每轮重读参数,
          状态: 重读状态,
          调用者: { 对话编号: 编号, 名字 },
        })
      : undefined;

    // 压缩：通用开关在配置里（本机.json 顶层 压缩 与 发动机.压缩 都认），
    // 板块开关在板块配置的「压缩.开」，两个都开才生效。
    // 压缩配置只认一处：config/本机.json 顶层的「压缩」（默认值的唯一权威是
    // 默认设置.json 的「压缩」节，压缩.mjs 的 压缩默认值 只是把它读出来）。
    const 板块压缩 = 读板块压缩(名字);
    const 压缩配置 = 合压缩配置(配置.压缩 ?? {}, 板块压缩.压缩);
    let 记录;
    const 压缩钩子 = 造压缩钩子({
      编号,
      名字,
      压缩配置,
      取记录: () => 记录,
    });
    ctx.发事件("发动机.压缩设置", {
      对话编号: 编号,
      名字,
      说明: 压缩配置.生效 ? "压缩开着" : "压缩关着",
      启用: 压缩配置.启用,
      板块开: 压缩配置.开,
      生效: 压缩配置.生效,
      目标触发线: 压缩配置.目标触发线,
      保留: 压缩配置.保留,
      压缩模型: `${压缩配置.压缩模型.提供方}/${压缩配置.压缩模型.型号}`,
    });

    try {
      if (用假模型) {
        const 假选项 = 参数.假模型 && typeof 参数.假模型 === "object" ? 参数.假模型 : {};
        const 结果 = 造假模型(rt, { 能看图: 假选项.能看图 });
        假 = 结果;
        await rt.setRuntimeApiKey(结果.提供方, "x");
        模型 = 结果.模型;
      } else {
        模型 = rt.getModel(提供方, 型号);
        if (!模型) {
          throw new Error(`模型目录里找不到「${提供方}/${型号}」，检查 config/本机.json 的默认模型`);
        }
      }

      const session = await 开pi会话({
        cwd: 根,
        agentDir,
        rt,
        模型,
        开场提示词,
        对话目录,
        配置: {
          ...配置,
          压缩: {
            ...压缩配置,
            记日志: (行) => ctx.发事件("发动机.压缩设置", { 对话编号: 编号, 说明: String(行) }),
          },
        },
        思考,
        工具: 给模型的工具名们,
        自定义工具: 工具名们
          .filter((名) => 登记的工具.has(名))
          .map((名) => 建工具定义(登记的工具.get(名), 编号, 名字)),
        工作目录,
        工具钩子: (事件) =>
          检查工具调用({ 对话编号: 编号, 名字, 工作目录, 事件 }),
        每轮开始钩子,
        压缩钩子,
        记录文件: 恢复文件,
      });
      session.setSessionName(名字);

      用过的编号.add(编号);
      记录 = {
        编号,
        名字,
        会话: session,
        工作目录,
        记录文件: session.sessionManager.getSessionFile() ?? 恢复文件 ?? null,
        忙: false,
        本轮回答: [],
        消息序号: 0,
        当前消息编号: 0,
        压缩中: false,
        压缩开始毫秒: 0,
        压缩多花调用: 0,
        压缩用模型: null,
        刚卡死: false,
        正在关: false,
        主动停: false,
        思考开始毫秒: 0,
        本轮思考秒数: null,
        假,
        // 来源/轮次：每条发进来的消息都排一个号，配到它触发的那一轮回答上。
        轮次序号: 0,
        待认领: [],
        当前轮次: null,
        当前来源: null,
        每轮重读能力,
        每轮重读参数,
        重读状态,
        取消订阅: null,
      };
      记录.取消订阅 = session.subscribe((事件) => {
        try {
          处理pi事件(记录, 事件);
        } catch (错误) {
          报错(记录, 错误);
        }
      });
      对话表.set(编号, 记录);
      return { 对话编号: 编号, 记录文件: 记录.记录文件 ?? null };
    } catch (错误) {
      if (假) {
        try {
          rt.unregisterProvider(假.提供方);
        } catch {
          // 卸不掉也不影响报原来的错。
        }
      }
      throw 错误;
    }
  }

  async function 发一句话(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    const 图片 = 规整图片(参数.图片, { 上限: 图片上限, 最大字节: 图片最大字节 });
    const 文字原样 = typeof 参数.文字 === "string" ? 参数.文字 : "";
    if (!文字原样.trim() && 图片.length === 0) {
      throw new Error("要说的文字得是一个非空字符串");
    }
    const 来源 = 规整来源(参数.来源);
    const 文字 = 带来源文字(来源, 文字原样.trim() || "（发来图片）");
    // 先排队再发：pi 一进来用户消息就会来认领，编号是这时定下的。
    记录.轮次序号 += 1;
    const 轮次 = 记录.轮次序号;
    记录.待认领.push({ 轮次, 消息来源: 来源 });
    if (记录.待认领.length > 100) 记录.待认领.splice(0, 记录.待认领.length - 100);
    const 方式 = 参数.方式 ?? "排队";
    if (方式 !== "排队" && 方式 !== "插话") {
      throw new Error(`方式只能是「排队」或「插话」，收到：${方式}`);
    }

    const 退回认领 = () => {
      // 没发出去：把刚排的那个号撤掉，免得下一条消息认错来源。
      const 位置 = 记录.待认领.findIndex((项) => 项.轮次 === 轮次);
      if (位置 >= 0) 记录.待认领.splice(位置, 1);
    };

    if (图片.length > 0 && !模型能看图(记录.会话.model)) {
      退回认领();
      return {
        已收下: false,
        对方忙: 忙不忙(记录),
        图片没发: true,
        说明: `当前模型「${记录.会话.model?.name ?? "未知"}」看不了图，没发`,
      };
    }

    const 对方忙 = 忙不忙(记录);
    if (对方忙) {
      const 用插话 = 方式 === "插话";
      try {
        const 结果 = 用插话
          ? 记录.会话.steer(文字, 图片)
          : 记录.会话.followUp(文字, 图片);
        Promise.resolve(结果).catch((错误) => 报错(记录, 错误));
      } catch (错误) {
        退回认领();
        throw 错误;
      }
      return {
        已收下: true,
        对方忙: true,
        ...(参数.方式 === undefined ? {} : { 方式: 用插话 ? "插话" : "排队" }),
        轮次,
        消息来源: 来源,
      };
    }

    // 先把「忙」立起来：prompt 是异步开跑的，不立的话紧接着再发一句会撞上。
    记录.忙 = true;
    let 结果;
    try {
      结果 = 记录.会话.prompt(文字, { images: 图片.length > 0 ? 图片 : undefined });
    } catch (错误) {
      记录.忙 = false;
      退回认领();
      throw 错误;
    }
    Promise.resolve(结果).catch((错误) => {
      记录.忙 = false;
      if (!记录.主动停) 报错(记录, 错误);
    });
    return {
      已收下: true,
      对方忙: false,
      ...(参数.方式 === undefined ? {} : { 方式: "直接" }),
      轮次,
      消息来源: 来源,
    };
  }

  function 模型摘要(模型, 记录 = null) {
    if (!模型) return null;
    // 假模型对界面仍叫「假 / 假」，配置写回去下次才认得出来。
    const 是假 = Boolean(记录?.假 && 模型.provider === 记录.假.提供方);
    return {
      提供方: 是假 ? "假" : 模型.provider,
      型号: 是假 ? "假" : 模型.id,
      名字:
        设置.可选模型.find((项) => 项.提供方 === 模型.provider && 项.型号 === 模型.id)?.显示名 ??
        模型.name ??
        模型.id,
      能看图: 模型能看图(模型),
      思考档位: 取支持思考档位(模型),
    };
  }

  /* ----------------------------- 上下文压缩 ----------------------------- */

  // 换算、折叠、落盘、换模型都在 ./压缩.mjs 里（纯函数，能单独测）；这里只把项目的根、
  // 模型运行时和事件总线接上去，别在这里再写第二套。

  function 读板块压缩(名字) {
    return 读板块压缩配置(根, 名字);
  }

  function 写压缩落点({ 编号, 名字, 事件, 压缩配置 }) {
    return 写落点({
      根,
      名字,
      对话编号: 编号,
      事件,
      压缩配置,
      发事件: (名, 数据) => ctx.发事件(名, 数据),
    });
  }

  /** 压缩的两个钩子；没开就返回 undefined（pi 那边不做任何额外事）。 */
  function 造压缩钩子({ 编号, 名字, 压缩配置, 取记录 }) {
    if (压缩配置?.生效 !== true) return undefined;
    return {
      上下文(事件) {
        try {
          const 折叠后 = 折叠旧工具结果(事件?.messages, {
            保留轮数: 压缩配置.旧工具结果保留轮数,
          });
          return 折叠后 === 事件?.messages ? undefined : { messages: 折叠后 };
        } catch (错误) {
          ctx.发事件("发动机.压缩设置", {
            对话编号: 编号,
            说明: `折叠旧工具结果失败（不影响对话）：${错误?.message ?? 错误}`,
          });
          return undefined;
        }
      },
      async 压前(事件) {
        // 先落盘（失败只记日志），再换便宜模型压；两步都不挡压缩。
        写压缩落点({ 编号, 名字, 事件, 压缩配置 });
        const 记录 = 取记录?.();
        const 结果 = await 调便宜模型压({
          压缩配置,
          事件,
          对话编号: 编号,
          取模型: (配置模型) => rt.getModel(配置模型.提供方, 配置模型.型号),
          取认证: (模型) => rt.getAuth(模型, { signal: 事件?.signal }),
          压: compact,
          取重试设置: () => 记录?.会话?.settingsManager?.getRetrySettings?.(),
          发事件: (名, 数据) => ctx.发事件(名, 数据),
        });
        if (记录) {
          if (结果?.compaction) {
            记录.压缩多花调用 = 1;
            记录.压缩用模型 = `${压缩配置.压缩模型.提供方}/${压缩配置.压缩模型.型号}`;
          } else {
            记录.压缩多花调用 = 0;
            记录.压缩用模型 = null;
          }
        }
        return 结果;
      },
    };
  }


  /** 这条对话是哪个板块的；找不到就返回 null，只换当前对话、不写配置。 */
  async function 找板块(记录) {
    try {
      const 找 = await ctx.取能力("板块.找");
      if (找) {
        const 找到 = await 找({ 对话编号: 记录.编号 });
        if (找到 && typeof 找到.文件夹 === "string" && 找到.文件夹.trim()) return 找到;
      }
    } catch {
      // 板块插件没装或找不了，下面按名字兜底。
    }
    const 文件夹 = 记录.名字.startsWith("板块-") ? 记录.名字.slice("板块-".length) : "";
    if (!文件夹 || 文件夹.includes("/") || 文件夹.includes("\\")) return null;
    try {
      if (fs.statSync(path.join(根, "板块", 文件夹)).isDirectory()) {
        return { 名字: 文件夹, 文件夹 };
      }
    } catch {
      return null;
    }
    return null;
  }

  /** 把换好的模型和思考写回板块配置；写前先存快照。 */
  async function 写回板块配置(记录, 模型, 思考) {
    const 板块 = await 找板块(记录);
    if (!板块) return { 写回了: false, 说明: "没找到这个板块，只换了当前对话" };
    const 文件 = path.join(根, "板块", 板块.文件夹, "配置.json");
    let 旧 = {};
    try {
      旧 = JSON.parse(fs.readFileSync(文件, "utf8"));
      if (!旧 || typeof 旧 !== "object" || Array.isArray(旧)) 旧 = {};
    } catch {
      旧 = {};
    }

    let 快照;
    try {
      快照 = await ctx.取能力("快照.存");
    } catch {
      快照 = null;
    }
    if (!快照) return { 写回了: false, 说明: "快照插件没装，配置没写" };

    let 快照结果;
    try {
      快照结果 = await 快照({ 对话编号: 记录.编号, 名字: 记录.名字, 路径: 文件 });
    } catch (错误) {
      return { 写回了: false, 说明: `快照没存上，配置没写：${错误?.message ?? 错误}` };
    }
    if (!快照结果 || typeof 快照结果.快照编号 !== "string" || !快照结果.快照编号.trim()) {
      return { 写回了: false, 说明: "快照没存上，配置没写" };
    }

    const 存模型 = 记录.假
      ? { 提供方: "假", 型号: "假" }
      : { 提供方: 模型.provider, 型号: 模型.id };
    const 新 = {
      ...旧,
      模型: 存模型,
      思考,
    };
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    fs.writeFileSync(文件, `${JSON.stringify(新, null, 2)}\n`, "utf8");
    return {
      写回了: true,
      文件: path.relative(根, 文件).split(path.sep).join("/"),
      快照编号: 快照结果.快照编号,
    };
  }

  /** 可选模型清单：名字、能不能看图、思考档位、登录没登录，都从 pi 现取。 */
  async function 可选模型() {
    const 结果 = [];
    for (const 项 of 设置.可选模型) {
      let 登录了 = false;
      try {
        // getProviderAuthStatus 在没刷新时总是 configured:false；checkAuth 会真去看存的登录信息。
        登录了 = Boolean(await rt.checkAuth(项.提供方));
      } catch {
        登录了 = false;
      }
      const 模型 = rt.getModel(项.提供方, 项.型号);
      if (!模型) {
        结果.push({
          提供方: 项.提供方,
          型号: 项.型号,
          名字: 项.显示名 ?? 项.型号,
          存在: false,
          能看图: false,
          思考档位: ["off"],
          登录了,
          说明: "pi 的模型目录里没有这一个",
        });
        continue;
      }
      结果.push({
        提供方: 项.提供方,
        型号: 项.型号,
        名字: 项.显示名 ?? 模型.name ?? 项.型号,
        存在: true,
        能看图: 模型能看图(模型),
        思考档位: 取支持思考档位(模型),
        登录了,
      });
    }
    return 结果;
  }

  /** 换模型和思考档位；干活中换也行，pi 从下一次调模型开始用新的。 */
  async function 换模型(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    const 提供方 = typeof 参数.提供方 === "string" ? 参数.提供方.trim() : "";
    const 型号 = typeof 参数.型号 === "string" ? 参数.型号.trim() : "";
    if (!提供方) throw new Error("换模型要写明「提供方」");

    let 模型;
    if (提供方 === "假") {
      if (!记录.假) throw new Error("这条对话不是假模型，换不了假模型");
      模型 = 记录.假.模型;
    } else {
      if (!型号) throw new Error("换模型要写明「型号」");
      模型 = rt.getModel(提供方, 型号);
      if (!模型) throw new Error(`模型目录里找不到「${提供方}/${型号}」`);
    }

    await 记录.会话.setModel(模型);
    if (typeof 参数.思考 === "string" && 参数.思考.trim()) {
      记录.会话.setThinkingLevel(参数.思考.trim());
    }
    const 实际模型 = 记录.会话.model ?? 模型;
    const 思考 = 记录.会话.thinkingLevel;
    // 总钟叫醒那一轮只是临时换模型，说完要换回，所以可以不写进板块配置。
    const 要写回 = 参数.写回 === undefined || 参数.写回 === null ? true : Boolean(参数.写回);
    if (!要写回) {
      return {
        已换: true,
        模型: 模型摘要(实际模型, 记录),
        思考,
        写回了: false,
        文件: null,
        说明: "临时换，不写回配置",
      };
    }
    const 写回 = await 写回板块配置(记录, 实际模型, 思考);
    return {
      已换: true,
      模型: 模型摘要(实际模型, 记录),
      思考,
      写回了: Boolean(写回.写回了),
      文件: 写回.文件 ?? null,
      说明: 写回.说明 ?? null,
    };
  }

  /** 停下这一轮。没在干活就照实说，不算错。 */
  async function 停(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    if (!忙不忙(记录)) return { 已停: false, 说明: "没在干活" };
    记录.主动停 = true;
    try {
      await 记录.会话.abort();
    } catch (错误) {
      记录.主动停 = false;
      throw 错误;
    }
    记录.忙 = false;
    ctx.发事件("对话.停了", { 对话编号: 记录.编号, 名字: 记录.名字 });
    return { 已停: true };
  }

  /** 看排队：这条对话还没处理的消息，插话（steer）和排队（followUp）分开列。 */
  /** 排队里存的是带「来源: xxx」的原文；给人看时把那一行摘掉，只留说的话。 */
  function 去来源(文字) {
    const 原文 = String(文字 ?? "");
    const 匹配 = /^来源: [^\n]*\n/.exec(原文);
    return 匹配 ? 原文.slice(匹配[0].length) : 原文;
  }

  async function 看排队(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    return {
      对话编号: 记录.编号,
      忙: 忙不忙(记录),
      插话: [...记录.会话.getSteeringMessages()].map(去来源),
      排队: [...记录.会话.getFollowUpMessages()].map(去来源),
    };
  }

  /**
   * 清排队：把排队里的消息全拿出来，含「留下」里任一项的按原方式放回去，别的丢掉。
   * 撤单要的是「真从排队里拿掉」，所以不能只改台账。
   */
  async function 清排队(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    const 留下原样 = 参数.留下;
    if (留下原样 !== undefined && 留下原样 !== null && !Array.isArray(留下原样)) {
      throw new Error("「留下」得是一个字符串列表");
    }
    const 留下 = (留下原样 ?? [])
      .filter((项) => typeof 项 === "string" && 项.trim())
      .map((项) => 项.trim());
    const 该留 = (文字) => 留下.some((项) => 文字.includes(项));

    const 全部 = 记录.会话.clearQueue();
    const 清掉 = { 插话: 0, 排队: 0 };
    const 放回 = { 插话: 0, 排队: 0 };

    for (const 文字 of 全部?.steering ?? []) {
      if (typeof 文字 !== "string") continue;
      if (!该留(文字)) {
        清掉.插话 += 1;
        continue;
      }
      // 放回跟发一句话一样：异步排队，出错报事件，不等它。
      Promise.resolve(记录.会话.steer(文字)).catch((错误) => 报错(记录, 错误));
      放回.插话 += 1;
    }

    for (const 文字 of 全部?.followUp ?? []) {
      if (typeof 文字 !== "string") continue;
      if (!该留(文字)) {
        清掉.排队 += 1;
        continue;
      }
      Promise.resolve(记录.会话.followUp(文字)).catch((错误) => 报错(记录, 错误));
      放回.排队 += 1;
    }

    return { 对话编号: 记录.编号, 清掉, 放回 };
  }

  async function 看对话(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    记录.记录文件 = 记录.会话.sessionManager.getSessionFile() ?? 记录.记录文件 ?? null;
    return {
      名字: 记录.名字,
      忙: 忙不忙(记录),
      占用: 换算占用(记录.会话.getContextUsage()),
      记录文件: 记录.记录文件,
      // 模型看到的是英文名；这里给人看，翻回中文原名。
      工具: 记录.会话.getActiveToolNames().map((名) => 换回中文工具名(名)),
      模型: 模型摘要(记录.会话.model, 记录),
      思考: 记录.会话.thinkingLevel,
    };
  }

  async function 列对话() {
    return [...对话表.values()].map((记录) => ({
      对话编号: 记录.编号,
      名字: 记录.名字,
      忙: 忙不忙(记录),
      记录文件: 记录.记录文件 ?? null,
    }));
  }

  // 一条消息里的内容块翻译成给人看的一步：工具调用取 name + 参数，回答取原文。
  function 取步骤摘要(块) {
    if (!块 || typeof 块 !== "object") return null;
    if (块.type === "toolCall") {
      let 参数文字 = "{}";
      try {
        参数文字 = JSON.stringify(块.arguments ?? {});
      } catch {
        参数文字 = "{}";
      }
      return { 类型: "工具", 摘要: 截字(`${块.name ?? ""} ${参数文字}`.trim(), 80) };
    }
    if (块.type === "text" && typeof 块.text === "string" && 块.text.trim()) {
      return { 类型: "回答", 摘要: 截字(块.text.trim(), 80) };
    }
    return null;
  }

  async function 看进度(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    const 条数 = Math.min(10, Math.max(1, 取正整数(参数.条数, 3)));
    const 文件 = 记录.记录文件 ?? 记录.会话.sessionManager?.getSessionFile?.() ?? null;
    if (文件) 记录.记录文件 = 文件;

    const 步骤 = [];
    let 行们 = [];
    if (文件) {
      try {
        行们 = fs.readFileSync(文件, "utf8").split("\n");
      } catch {
        行们 = [];
      }
    }

    // 从末尾往前扫，取最近「条数」条 assistant 消息；就近的放前面。
    // 只看 assistant：用户自己说的话不算「做到哪一步」，单看步骤会乱。
    let 收了几条 = 0;
    for (let 序 = 行们.length - 1; 序 >= 0 && 收了几条 < 条数; 序--) {
      const 行 = 行们[序].trim();
      if (!行) continue;
      let 项;
      try {
        项 = JSON.parse(行);
      } catch {
        continue;
      }
      if (!项 || 项.type !== "message") continue;
      if (项.message?.role !== "assistant") continue;
      收了几条 += 1;
      const 内容 = 项.message?.content;
      if (!Array.isArray(内容)) continue;
      const 这一条的步骤 = 内容.map(取步骤摘要).filter(Boolean);
      // 一条消息里也倒着放：最后的动作在前。
      for (let 内 = 这一条的步骤.length - 1; 内 >= 0; 内--) {
        步骤.push({ 时间: 项.timestamp ?? null, ...这一条的步骤[内] });
      }
    }

    return { 对话编号: 记录.编号, 忙: 忙不忙(记录), 步骤 };
  }

  async function 关对话(参数 = {}) {
    const 记录 = 取记录(参数.对话编号);
    记录.正在关 = true;
    记录.忙 = false;
    try {
      记录.取消订阅?.();
    } catch {
      // 订阅已经没了也不影响关对话。
    }
    try {
      记录.会话.dispose();
    } catch {
      // pi 自己要报错就让它报，记录文件不删。
    }
    对话表.delete(记录.编号);
    // 谁关心谁订阅：帮手靠这个把「分身已经关了」记下来。
    ctx.发事件("对话.关了", { 对话编号: 记录.编号, 名字: 记录.名字 });
    if (记录.假) {
      try {
        rt.unregisterProvider(记录.假.提供方);
      } catch {
        // 假模型卸不掉也不影响关对话。
      }
    }
    return { 已关闭: true };
  }

  async function 排回答(参数 = {}) {
    if (配置.允许假模型 !== true) throw new Error("配置里没允许假模型");
    const 记录 = 取记录(参数.对话编号);
    if (!记录.假) throw new Error(`对话「${记录.编号}」不是假模型，排不了回答`);
    if (!Array.isArray(参数.回答)) throw new Error("回答得是一个数组");
    // 测试写的是中文工具名；真模型看到的是英文名，这里先翻一遍，两边对得上。
    const 步骤 = 参数.回答.map((项) => {
      if (项 && typeof 项 === "object" && !Array.isArray(项) && typeof 项.工具 === "string") {
        return 造回答({ ...项, 工具: 换成英文工具名(项.工具) });
      }
      return 造回答(项);
    });
    记录.假.假.setResponses(步骤);
    return { 排好了: true, 条数: 步骤.length };
  }

  const 清理 = () => {
    for (const 记录 of [...对话表.values()]) {
      记录.正在关 = true;
      记录.忙 = false;
      try {
        记录.取消订阅?.();
      } catch {
        // 忽略
      }
      try {
        记录.会话.dispose();
      } catch {
        // 忽略
      }
      if (记录.假) {
        try {
          rt.unregisterProvider(记录.假.提供方);
        } catch {
          // 忽略
        }
      }
    }
    对话表.clear();
  };

  ctx.注册能力("发动机.开对话", 开对话);
  ctx.注册能力("发动机.发一句话", 发一句话);
  ctx.注册能力("发动机.看排队", 看排队);
  ctx.注册能力("发动机.清排队", 清排队);
  ctx.注册能力("发动机.看对话", 看对话);
  ctx.注册能力("发动机.列对话", 列对话);
  ctx.注册能力("发动机.看进度", 看进度);
  ctx.注册能力("发动机.关对话", 关对话);
  ctx.注册能力("发动机.可选模型", 可选模型);
  ctx.注册能力("发动机.换模型", 换模型);
  ctx.注册能力("发动机.停", 停);
  ctx.注册能力("发动机.登记工具", 登记工具);
  ctx.注册能力("发动机.工具列表", 工具列表);
  if (配置.允许假模型 === true) {
    ctx.注册能力("发动机.假模型.排回答", 排回答);
  }

  return 清理;
}
