// MCP 插件的核心：读配置、连外部 MCP 服务器（stdio）、列工具、调工具、把结构化结果存成文件。
// 这里不碰注册表、不碰内核，也不 import 任何 pi 的包（规矩：只有发动机碰 pi）；
// MCP 的 stdio 客户端就自己写一个最小的，够 initialize / tools/list / tools/call 三件事用。
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** 代码里的兜底设置；默认设置.json 在就用那份。默认关，一个服务器都不连。 */
export const 默认设置 = {
  开关: false,
  连接超时毫秒: 20000,
  调用超时毫秒: 120000,
  工具名最长: 64,
  工具名前缀: "mcp",
  结果目录: "data/插件/MCP/结果",
  文字上限字节: 20000,
  服务器: [],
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

function 字符串数组(值, 兜底 = []) {
  if (!Array.isArray(值)) return [...兜底];
  return 值.map((项) => (typeof 项 === "string" ? 项.trim() : "")).filter((项) => 项);
}

function 正数(值, 兜底) {
  return typeof 值 === "number" && Number.isFinite(值) && 值 > 0 ? Math.floor(值) : 兜底;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录) {
  const 文本 = 读文本(path.join(插件目录, "默认设置.json"));
  if (文本 === null) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`MCP 的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("MCP 的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

/** 一个服务器条目的样子；名字或命令缺了就不算数（返回 null）。 */
export function 规整服务器(项) {
  if (!是对象(项)) return null;
  const 名字 = typeof 项.名字 === "string" ? 项.名字.trim() : "";
  const 命令 = typeof 项.命令 === "string" ? 项.命令.trim() : "";
  if (!名字 || !命令) return null;
  const 环境变量 = {};
  if (是对象(项.环境变量)) {
    for (const [键, 值] of Object.entries(项.环境变量)) {
      if (typeof 值 === "string" || typeof 值 === "number" || typeof 值 === "boolean") {
        环境变量[键] = String(值);
      }
    }
  }
  return {
    名字,
    命令,
    参数: 字符串数组(项.参数),
    环境变量,
    工作目录: typeof 项.工作目录 === "string" && 项.工作目录.trim() ? 项.工作目录.trim() : null,
    允许的板块: 字符串数组(项.允许的板块),
    允许的工具: 字符串数组(项.允许的工具, ["*"]).length > 0 ? 字符串数组(项.允许的工具, ["*"]) : ["*"],
    开: 项.开 === true,
  };
}

/**
 * 默认设置 + config/本机.json 里的「MCP」对象（或同名字段），后者覆盖前者。
 * 「服务器」只认数组，每项过一遍 规整服务器；坏条目丢掉，不让它把启动搞崩。
 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.MCP) ? 源.MCP : 源;
  const 结果 = { ...默认, ...局部 };
  return {
    开关: 结果.开关 === true,
    连接超时毫秒: 正数(结果.连接超时毫秒, 默认.连接超时毫秒),
    调用超时毫秒: 正数(结果.调用超时毫秒, 默认.调用超时毫秒),
    工具名最长: 正数(结果.工具名最长, 默认.工具名最长),
    工具名前缀:
      typeof 结果.工具名前缀 === "string" && 结果.工具名前缀.trim()
        ? 结果.工具名前缀.trim()
        : 默认.工具名前缀,
    结果目录:
      typeof 结果.结果目录 === "string" && 结果.结果目录.trim()
        ? 结果.结果目录.trim().replace(/\/+$/, "")
        : 默认.结果目录,
    文字上限字节: 正数(结果.文字上限字节, 默认.文字上限字节),
    服务器: (Array.isArray(结果.服务器) ? 结果.服务器 : []).map(规整服务器).filter(Boolean),
  };
}

// 模型那头的工具名只认字母、数字、下划线、横线；太长的按 pi 的做法加指纹截短。
const 名字里能用 = /[^A-Za-z0-9_]/g;

/** `mcp_<服务器>_<工具>`；有非法字符换下划线（丢了信息的段加 6 位指纹防撞），太长截短加 8 位指纹。 */
export function 造工具名({ 前缀 = 默认设置.工具名前缀, 服务器, 工具, 最长 = 默认设置.工具名最长 } = {}) {
  const 指纹 = (值) => createHash("sha256").update(String(值 ?? "")).digest("hex").slice(0, 6);
  const 干净 = (值, 兜底) => {
    const 原文 = String(值 ?? "");
    const 洗过 = 原文.replace(名字里能用, "_").replace(/^_+|_+$/g, "");
    if (!洗过) return `${兜底}_${指纹(原文)}`;
    // 中文、点号这些换掉以后就认不出是谁了，补一个指纹，两个服务器才不会撞名。
    return 洗过 === 原文 ? 洗过 : `${洗过}_${指纹(原文)}`;
  };
  const 基础 = `${干净(前缀, "mcp")}_${干净(服务器, "server")}_${干净(工具, "tool")}`;
  const 上限 = 正数(最长, 默认设置.工具名最长);
  if (基础.length <= 上限) return 基础;
  const 长指纹 = createHash("sha256").update(`${服务器}\0${工具}`).digest("hex").slice(0, 8);
  const 留 = Math.max(1, 上限 - 长指纹.length - 1);
  return `${基础.slice(0, 留)}_${长指纹}`;
}

/** 允许的工具名单：支持 `*` 通配；空名单按「全都要」算。 */
export function 工具被允许(名单, 工具名) {
  const 列 = Array.isArray(名单) && 名单.length > 0 ? 名单 : ["*"];
  return 列.some((项) => {
    if (项 === "*") return true;
    const 源 = String(项)
      .split("*")
      .map((段) => 段.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    return new RegExp(`^${源}$`).test(工具名);
  });
}

/** 板块有没有资格用这个服务器：名单空 = 装了 MCP 的板块都能用。 */
export function 板块被允许(名单, 板块名) {
  const 列 = Array.isArray(名单) ? 名单 : [];
  if (列.length === 0) return true;
  return typeof 板块名 === "string" && 列.includes(板块名);
}

/**
 * 发动机给的「调用者」→ 真实板块名。
 * 调用者形如 `{ 对话编号, 名字 }`，其中「名字」是**对话名**（`板块-研究`），
 * 而白名单写的是**板块名**（`研究`），两者不能直接比。
 * 权威映射在「板块.找」：先用对话编号查最准，查不到再按名字查（板块.找 也认文件夹名）；
 * 查不到就退回原来的名字——它要是本身就是板块名，白名单照样能判；要是对话名，自然还是被拒（不越权）。
 */
export async function 取真实板块名(调用者, 找板块 = null) {
  const 编号 = typeof 调用者?.对话编号 === "string" ? 调用者.对话编号.trim() : "";
  const 原名 = typeof 调用者?.名字 === "string" ? 调用者.名字.trim() : "";
  if (typeof 找板块 === "function") {
    for (const 查 of [编号 ? { 对话编号: 编号 } : null, 原名 ? { 名字: 原名 } : null]) {
      if (!查) continue;
      try {
        const 板块 = await 找板块(查);
        if (板块 && typeof 板块.名字 === "string" && 板块.名字.trim()) return 板块.名字.trim();
      } catch {
        // 查不到就换下一个查法，别把一次调用搞崩。
      }
    }
  }
  return 原名 || null;
}

/**
 * 造一个 MCP 工具的调用处理：把调用者归一成真实板块名，再交给池子调。
 * 单独抽出来是为了能测「对话名带前缀时也认得对板块」这条（改回直接用调用者名字必须红）。
 */
export function 造调用处理({ 池, 服务器, 工具, 取找板块 = null, 日志 = () => {} }) {
  return async function 调用MCP工具(参数 = {}) {
    const { 调用者, ...远程参数 } = 参数 ?? {};
    const 找 = typeof 取找板块 === "function" ? await 取找板块() : null;
    const 板块名 = await 取真实板块名(调用者, typeof 找 === "function" ? 找 : null);
    const 结果 = await 池.调用({
      服务器,
      工具,
      参数: 远程参数,
      板块: 板块名,
    });
    if (结果.文件) {
      日志("调用成功", `MCP ${服务器}/${工具} 成功，结果存在 ${结果.文件}`, {
        服务器,
        工具,
        文件: 结果.文件,
      });
    }
    return 结果.文字;
  };
}

/** 把 MCP 的 content 各块拼成一段给模型看的文字。 */
export function 内容转文字(内容) {
  if (!Array.isArray(内容)) return "";
  const 段 = [];
  for (const 块 of 内容) {
    if (!块 || typeof 块 !== "object") continue;
    if (块.type === "text" && typeof 块.text === "string") 段.push(块.text);
    else if (块.type === "image") 段.push(`（一张图片，${块.mimeType ?? "未知类型"}）`);
    else if (块.type === "resource_link") 段.push(`（资源：${块.uri ?? "没有地址"}）`);
    else if (块.type === "resource") 段.push(`（内嵌资源：${块.resource?.uri ?? "没有地址"}）`);
    else 段.push(`（${块.type ?? "未知"} 内容）`);
  }
  return 段.join("\n");
}

/** 太长的文字掐中间，留下头尾，并说明全文在哪。 */
export function 掐中间(文字, 上限字节, 提示 = "") {
  const 原文 = String(文字 ?? "");
  if (Buffer.byteLength(原文, "utf8") <= 上限字节) return 原文;
  const 头 = 原文.slice(0, Math.floor(上限字节 / 2));
  const 尾 = 原文.slice(-Math.floor(上限字节 / 2));
  return `${头}\n…\n（中间省略，原文 ${Buffer.byteLength(原文, "utf8")} 字节${提示})…\n${尾}`;
}

/** 结果给模型看的那一句话：失败照实说，成功优先给结构化结果。 */
export function 结果转文字(结果, { 文字上限字节 = 默认设置.文字上限字节, 文件 = null } = {}) {
  const 文字 = 内容转文字(结果?.content);
  const 有结构 = 结果?.structuredContent !== undefined && 结果?.structuredContent !== null;
  let 正文;
  if (有结构) {
    正文 = `结构化结果：${JSON.stringify(结果.structuredContent)}`;
    if (文字) 正文 += `\n\n说明：${文字}`;
  } else {
    正文 = 文字;
  }
  if (结果?.isError === true) {
    return `服务器说这次调用失败了：${正文 || "（服务器没给原因）"}`;
  }
  const 提示 = 文件 ? `，全文在 ${文件}` : "";
  return 掐中间(正文 || "（服务器没返回内容）", 文字上限字节, 提示);
}

/**
 * 最小的 MCP stdio 客户端：换行分隔的 JSON-RPC，只做三件事。
 * 协议版本照 MCP 官方；服务器不认也照样回它自己的版本，我们不挑。
 */
class 会说话的服务器 {
  constructor({ 命令, 参数 = [], 环境变量 = {}, 工作目录 = null, 默认超时毫秒 = 20000 }) {
    this.命令 = 命令;
    this.参数 = 参数;
    this.环境变量 = 环境变量;
    this.工作目录 = 工作目录;
    this.默认超时毫秒 = 默认超时毫秒;
    this.子进程 = null;
    this.下一个编号 = 1;
    this.等着 = new Map();
    this.缓冲 = "";
    this.吐出来的错 = "";
    this.关了 = false;
  }

  get 服务器输出() {
    return this.吐出来的错;
  }

  async 连({ 超时毫秒 = this.默认超时毫秒 } = {}) {
    const 子进程 = spawn(this.命令, this.参数, {
      cwd: this.工作目录 ?? undefined,
      env: { ...process.env, ...this.环境变量 },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.子进程 = 子进程;
    // 拉起来本身也要有硬超时：命令卡在 fork 那一步时 spawn/error 一个都不来，不能无限等。
    await new Promise((解决, 拒绝) => {
      const 定时 = setTimeout(() => {
        try {
          子进程.kill("SIGKILL");
        } catch {
          // 已经走了。
        }
        拒绝(new Error(`连接超时（拉起进程 ${超时毫秒} 毫秒还没起来）`));
      }, 超时毫秒);
      const 收尾 = (动作) => (值) => {
        clearTimeout(定时);
        动作(值);
      };
      子进程.once("spawn", 收尾(解决));
      子进程.once("error", 收尾(拒绝));
    });
    子进程.stdout.setEncoding("utf8");
    子进程.stdout.on("data", (块) => this.收字(块));
    子进程.stderr.setEncoding("utf8");
    子进程.stderr.on("data", (块) => {
      this.吐出来的错 = `${this.吐出来的错}${块}`.slice(-2000);
    });
    子进程.on("exit", () => this.全挂掉(new Error("MCP 服务器退出了")));
    子进程.on("error", (错误) => this.全挂掉(错误));

    try {
      await this.请求(
        "initialize",
        {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "tansheng-mcp", version: "0.1.0" },
        },
        { 超时毫秒 },
      );
      this.通知("notifications/initialized");
    } catch (错误) {
      await this.关();
      const 尾 = this.服务器输出.trim().slice(0, 300);
      let 消息 = String(错误?.message ?? 错误);
      if (!/连接超时/.test(消息) && /超时/.test(消息)) 消息 = `连接超时（${消息}）`;
      throw new Error(`${消息}${尾 ? `（服务器输出：${尾}）` : ""}`);
    }
    return this;
  }

  收字(块) {
    this.缓冲 += 块;
    let 换行 = this.缓冲.indexOf("\n");
    while (换行 >= 0) {
      const 行 = this.缓冲.slice(0, 换行).trim();
      this.缓冲 = this.缓冲.slice(换行 + 1);
      if (行) this.收到一条(行);
      换行 = this.缓冲.indexOf("\n");
    }
  }

  收到一条(行) {
    let 消息;
    try {
      消息 = JSON.parse(行);
    } catch {
      // 服务器往 stdout 打了非 JSON 的东西，跳过，不让它把客户端搞崩。
      return;
    }
    if (!消息 || typeof 消息 !== "object") return;
    if (消息.id === undefined || 消息.id === null) return;
    const 等着 = this.等着.get(消息.id);
    if (!等着) return;
    this.等着.delete(消息.id);
    clearTimeout(等着.定时);
    if (消息.error) 等着.拒绝(new Error(`服务器报错：${消息.error.message ?? JSON.stringify(消息.error)}`));
    else 等着.解决(消息.result);
  }

  发(东西) {
    if (!this.子进程 || this.关了) throw new Error("MCP 服务器已经关了");
    this.子进程.stdin.write(`${JSON.stringify(东西)}\n`);
  }

  请求(方法, 参数 = {}, { 超时毫秒 = this.默认超时毫秒 } = {}) {
    const 编号 = this.下一个编号++;
    return new Promise((解决, 拒绝) => {
      const 定时 = setTimeout(() => {
        this.等着.delete(编号);
        拒绝(new Error(`${方法} 超时（${超时毫秒} 毫秒）`));
      }, 超时毫秒);
      this.等着.set(编号, { 解决, 拒绝, 定时 });
      try {
        this.发({ jsonrpc: "2.0", id: 编号, method: 方法, params: 参数 });
      } catch (错误) {
        clearTimeout(定时);
        this.等着.delete(编号);
        拒绝(错误);
      }
    });
  }

  通知(方法, 参数 = {}) {
    try {
      this.发({ jsonrpc: "2.0", method: 方法, params: 参数 });
    } catch {
      // 通知丢了不影响主流程。
    }
  }

  全挂掉(错误) {
    for (const [, 等着] of this.等着) {
      clearTimeout(等着.定时);
      等着.拒绝(错误);
    }
    this.等着.clear();
  }

  async 列表工具({ 超时毫秒 = this.默认超时毫秒 } = {}) {
    const 结果 = await this.请求("tools/list", {}, { 超时毫秒 });
    return Array.isArray(结果?.tools) ? 结果.tools : [];
  }

  async 调工具(名字, 参数 = {}, { 超时毫秒 = this.默认超时毫秒 } = {}) {
    let 结果;
    try {
      结果 = await this.请求("tools/call", { name: 名字, arguments: 参数 }, { 超时毫秒 });
    } catch (错误) {
      // 超时要说清楚「等的是谁、等了多久、怎么调」，别把裸的 timed out 抛给模型。
      const 消息 = String(错误?.message ?? 错误);
      if (/超时/.test(消息)) {
        throw new Error(
          `调用工具 ${名字} 超时（等满 ${超时毫秒} 毫秒没回）；` +
            `要更久就调大设置里的「调用超时毫秒」，慢分析工具再看服务器自己的分析超时参数`,
        );
      }
      throw 错误;
    }
    if (结果 && typeof 结果 === "object") return 结果;
    return { content: [{ type: "text", text: String(结果 ?? "") }] };
  }

  async 关() {
    if (this.关了) return;
    this.关了 = true;
    this.全挂掉(new Error("MCP 客户端关掉了"));
    const 子进程 = this.子进程;
    if (!子进程) return;
    // 已经自己走了的，不用再等。
    if (子进程.exitCode !== null || 子进程.signalCode !== null) return;
    await new Promise((解决) => {
      const 定时 = setTimeout(() => {
        try {
          子进程.kill("SIGKILL");
        } catch {
          // 已经走了。
        }
        解决();
      }, 2000);
      子进程.once("exit", () => {
        clearTimeout(定时);
        解决();
      });
      try {
        子进程.stdin.end();
        子进程.kill("SIGTERM");
      } catch {
        clearTimeout(定时);
        解决();
      }
    });
  }
}

/** 连一个 stdio 服务器；连不上就抛错，由调用方记日志跳过。 */
export async function 连上一个({ 服务器, 连接超时毫秒 = 默认设置.连接超时毫秒 } = {}) {
  const 客户端 = new 会说话的服务器({
    命令: 服务器.命令,
    参数: 服务器.参数,
    环境变量: 服务器.环境变量,
    工作目录: 服务器.工作目录,
    默认超时毫秒: 连接超时毫秒,
  });
  return 客户端.连({ 超时毫秒: 连接超时毫秒 });
}

/**
 * 按设置连一批服务器。
 * 任何一台连不上、列不出工具，都只记进「服务器们」里，跳过它，绝不抛错。
 * 返回的对象：
 *   { 设置, 服务器们, 工具们, 调用(...), 关() }
 */
export async function 起({ 设置, 日志 = () => {}, 写文件 = null } = {}) {
  const 池 = new Map();
  const 服务器们 = [];
  const 工具们 = [];
  const 用过的工具名 = new Set();

  for (const 服务器 of 设置.服务器) {
    if (!服务器.开) {
      服务器们.push({ 名字: 服务器.名字, 状态: "跳过", 原因: "配置里 开: false" });
      日志("跳过", `MCP 服务器「${服务器.名字}」没开，跳过`);
      continue;
    }
    let 客户端;
    try {
      客户端 = await 连上一个({ 服务器, 连接超时毫秒: 设置.连接超时毫秒 });
    } catch (错误) {
      服务器们.push({ 名字: 服务器.名字, 状态: "连不上", 原因: 错误?.message ?? String(错误) });
      日志("连不上", `MCP 服务器「${服务器.名字}」连不上：${错误?.message ?? 错误}`, { 服务器: 服务器.名字 });
      continue;
    }
    let 列;
    try {
      列 = await 客户端.列表工具({ 超时毫秒: 设置.连接超时毫秒 });
    } catch (错误) {
      服务器们.push({ 名字: 服务器.名字, 状态: "连不上", 原因: `列工具失败：${错误?.message ?? 错误}` });
      日志("连不上", `MCP 服务器「${服务器.名字}」列不出工具：${错误?.message ?? 错误}`, { 服务器: 服务器.名字 });
      try {
        await 客户端.关();
      } catch {
        // 关不掉不影响。
      }
      continue;
    }
    池.set(服务器.名字, { 客户端, 服务器 });
    const 这台 = [];
    for (const 工具 of Array.isArray(列) ? 列 : []) {
      const 原名 = typeof 工具?.name === "string" ? 工具.name : "";
      if (!原名 || !工具被允许(服务器.允许的工具, 原名)) continue;
      const 工具名 = 造工具名({
        前缀: 设置.工具名前缀,
        服务器: 服务器.名字,
        工具: 原名,
        最长: 设置.工具名最长,
      });
      if (用过的工具名.has(工具名)) {
        日志("跳过", `工具名「${工具名}」重了，跳过 ${服务器.名字}/${原名}`);
        continue;
      }
      用过的工具名.add(工具名);
      这台.push(工具名);
      工具们.push({
        服务器: 服务器.名字,
        原名,
        工具名,
        说明: typeof 工具?.description === "string" ? 工具.description : "",
        参数格式: 是对象(工具?.inputSchema) ? 工具.inputSchema : { type: "object", properties: {} },
      });
    }
    服务器们.push({ 名字: 服务器.名字, 状态: "连上", 工具名们: 这台 });
    日志("连上", `MCP 服务器「${服务器.名字}」连上了，登记 ${这台.length} 个工具`);
  }

  /**
   * 调一个工具。走过的路：权限 → 超时 → 结果存文件 → 给模型一段文字。
   * 出错一律抛出去，由发动机那头包成「工具出错」，不会把内核带崩。
   */
  async function 调用({ 服务器, 工具, 参数 = {}, 板块 = null } = {}) {
    const 项 = 池.get(服务器);
    if (!项) throw new Error(`MCP 服务器「${服务器}」没连上，先看日志`);
    if (!板块被允许(项.服务器.允许的板块, 板块)) {
      const 名单 = 项.服务器.允许的板块.join("、") || "（空）";
      throw new Error(`板块「${板块 ?? "未知"}」没有 MCP 服务器「${服务器}」的权限（允许的板块：${名单}）`);
    }
    const 结果 = await 项.客户端.调工具(工具, 参数, { 超时毫秒: 设置.调用超时毫秒 });
    let 文件 = null;
    const 有结构 = 结果?.structuredContent !== undefined && 结果?.structuredContent !== null;
    if (写文件 && 有结构) {
      const 时间 = new Date().toISOString().replace(/[:.]/g, "-");
      const 相对 = `${设置.结果目录}/${时间}-${服务器}-${工具}.json`;
      try {
        写文件(相对, JSON.stringify({ 服务器, 工具, 参数, 结果 }, null, 2));
        文件 = 相对;
      } catch (错误) {
        日志("存不了", `MCP 结果存不下来：${错误?.message ?? 错误}`);
      }
    }
    return {
      文字: 结果转文字(结果, { 文字上限字节: 设置.文字上限字节, 文件 }),
      文件,
      出错: 结果?.isError === true,
    };
  }

  async function 关() {
    for (const [名字, 项] of 池) {
      try {
        await 项.客户端.关();
      } catch (错误) {
        日志("关不掉", `MCP 服务器「${名字}」关的时候出错：${错误?.message ?? 错误}`);
      }
    }
    池.clear();
  }

  return { 设置, 服务器们, 工具们, 调用, 关 };
}
