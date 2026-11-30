// 发动机的内部接线：整个项目只有这个文件夹碰 pi。
// 别的插件一律通过「发动机.*」能力说话，不认识 pi。
import fs from "node:fs";
import path from "node:path";
import { fauxProvider, getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import {
  ModelRuntime,
  SessionManager,
  SettingsManager,
  createAgentSession,
  createExtensionRuntime,
  createSyntheticSourceInfo,
} from "@earendil-works/pi-coding-agent";

import { 算压缩设置 } from "./压缩.mjs";

/** 完全自己喂开场提示词，关掉 pi 的自动发现（不去读 AGENTS.md、~/.pi 里的扩展和技能）。 */
export function 造资源加载器(开场提示词, 扩展们 = []) {
  // 扩展要跟会话共用一个 runtime；没有扩展时也建一个，形状保持一致。
  const 运行时 = createExtensionRuntime();
  return {
    getExtensions: () => ({ extensions: 扩展们, errors: [], runtime: 运行时 }),
    getSkills: () => ({ skills: [], diagnostics: [] }),
    getPrompts: () => ({ prompts: [], diagnostics: [] }),
    getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPrompt: () => 开场提示词,
    getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [],
    getAppendSystemPromptSources: () => [],
    extendResources() {},
    reload: async () => {},
  };
}

/**
 * 把「工具执行前先问一声」和「每一轮开始前换开场」挂成 pi 的内联扩展。
 * pi 的 tool_call 事件会等处理函数做完；返回 {block:true, reason} 就能拦下。
 * before_agent_start 返回 {systemPrompt} 就能换掉这一轮的系统提示。
 * 其余 里可以再挂两个（压缩功能用）：
 *   上下文(事件)：每次调模型前改消息（只改这一份发给模型的，不碰磁盘），返回 {messages}。
 *   压前(事件)：pi 开始压缩之前 await 它；返回 {compaction} 就用自己的摘要。
 */
export function 造工具钩子扩展(处理函数, 每轮开始钩子, 其余 = {}) {
  const 上下文钩子 = 其余?.上下文;
  const 压前钩子 = 其余?.压前;
  const 有一个 = [处理函数, 每轮开始钩子, 上下文钩子, 压前钩子].some((项) => typeof 项 === "function");
  if (!有一个) {
    throw new Error("工具钩子得是一个函数");
  }
  if (每轮开始钩子 !== undefined && typeof 每轮开始钩子 !== "function") {
    throw new Error("每轮开始钩子得是一个函数");
  }
  if (上下文钩子 !== undefined && typeof 上下文钩子 !== "function") {
    throw new Error("上下文钩子得是一个函数");
  }
  if (压前钩子 !== undefined && typeof 压前钩子 !== "function") {
    throw new Error("压前钩子得是一个函数");
  }
  const handlers = new Map();
  if (typeof 处理函数 === "function") handlers.set("tool_call", [处理函数]);
  if (typeof 每轮开始钩子 === "function") handlers.set("before_agent_start", [每轮开始钩子]);
  if (typeof 上下文钩子 === "function") handlers.set("context", [上下文钩子]);
  if (typeof 压前钩子 === "function") handlers.set("session_before_compact", [压前钩子]);
  return {
    path: "<叹生工具钩子>",
    resolvedPath: "<叹生工具钩子>",
    sourceInfo: createSyntheticSourceInfo("<叹生工具钩子>", { source: "inline" }),
    handlers,
    tools: new Map(),
    messageRenderers: new Map(),
    entryRenderers: new Map(),
    commands: new Map(),
    flags: new Map(),
    shortcuts: new Map(),
  };
}

/** 模型支持哪些思考档位；不支持的档位 pi 会自己掐掉，这里照它给的结果列。 */
export function 取支持思考档位(模型) {
  if (!模型) return ["off"];
  try {
    return getSupportedThinkingLevels(模型);
  } catch {
    return ["off"];
  }
}

/** 这个模型看不看得懂图。 */
export function 模型能看图(模型) {
  return Boolean(模型 && Array.isArray(模型.input) && 模型.input.includes("image"));
}

/** 建模型运行时。登录信息放项目自己的 data/，不读 ~/.pi，也不联网拉模型目录。 */
export async function 建模型运行时({ agentDir, authPath }) {
  fs.mkdirSync(path.dirname(authPath), { recursive: true });
  fs.mkdirSync(agentDir, { recursive: true });
  return ModelRuntime.create({
    authPath,
    modelsPath: null,
    refreshOnCreate: false,
  });
}

let 假模型序号 = 0;

/**
 * 一条对话一个自己的假模型：共用一个会串台，几条对话同时跑时回答就乱了。
 * 每秒 50 个 token 是故意放慢一点，好让「发完马上返回」和「忙不忙」测得出来。
 */
export function 造假模型(rt, 选项 = {}) {
  假模型序号 += 1;
  const 提供方 = `假-${假模型序号}`;
  const 假 = fauxProvider({ provider: 提供方, tokensPerSecond: 50 });
  const 模型 = 假.getModel();
  // 测试「看不了图的模型」时，把假模型的眼睛摘掉；只在允许假模型时能走到这里。
  if (选项.能看图 === false && 模型 && Array.isArray(模型.input)) {
    模型.input = ["text"];
  }
  rt.registerNativeProvider(假.provider);
  return { 假, 提供方, 模型 };
}

/**
 * 会话设置：压缩开着时按模型窗口现算触发线（绝对 token，不是百分比）；
 * 关着时什么都不覆盖，跟从前一样（pi 默认）。
 */
export function 造会话设置(配置, 模型, 记日志) {
  const 压缩 = 配置?.压缩;
  if (压缩?.生效 === true) {
    const 算 = 算压缩设置({
      窗口: 模型?.contextWindow,
      目标触发线: 压缩.目标触发线,
      保留: 压缩.保留,
      记日志,
    });
    return SettingsManager.inMemory({
      compaction: {
        enabled: true,
        reserveTokens: 算.reserveTokens,
        keepRecentTokens: 算.keepRecentTokens,
      },
    });
  }
  // 没开：保持从前的行为（只透传老写法的两个值，不自己算触发线）。
  const 覆盖 = {};
  if (Number.isInteger(压缩?.保留最近token) && 压缩.保留最近token >= 0) {
    覆盖.compaction = { keepRecentTokens: 压缩.保留最近token };
  }
  if (Number.isInteger(压缩?.预留token) && 压缩.预留token >= 0) {
    覆盖.compaction = { ...(覆盖.compaction ?? {}), reserveTokens: 压缩.预留token };
  }
  return SettingsManager.inMemory(覆盖);
}

/** 开一条真正的 pi 会话。 */
export async function 开pi会话({
  cwd,
  agentDir,
  rt,
  模型,
  开场提示词,
  对话目录,
  配置,
  思考 = "off",
  工具 = [],
  自定义工具 = [],
  工作目录,
  工具钩子,
  每轮开始钩子,
  压缩钩子,
  记录文件,
}) {
  fs.mkdirSync(对话目录, { recursive: true });
  const 要挂钩子 = 工具钩子 || 每轮开始钩子 || 压缩钩子?.上下文 || 压缩钩子?.压前;
  const 扩展们 = 要挂钩子 ? [造工具钩子扩展(工具钩子, 每轮开始钩子, 压缩钩子)] : [];
  // 有旧记录就接着用；没有就开一条新的。两种都落到同一个对话目录。
  const 会话管理 = 记录文件
    ? SessionManager.open(记录文件, 对话目录, cwd)
    : SessionManager.create(cwd, 对话目录);
  const { session } = await createAgentSession({
    cwd: 工作目录 ?? cwd,
    agentDir,
    model: 模型,
    thinkingLevel: 思考,
    modelRuntime: rt,
    resourceLoader: 造资源加载器(开场提示词, 扩展们),
    tools: 工具,
    // 插件登记的工具：跟 pi 自带工具一样交给模型，走同一份执行前钩子。
    customTools: 自定义工具,
    // 对话记录落到 data/插件/发动机/对话/，关对话也不删。
    sessionManager: 会话管理,
    settingsManager: 造会话设置(配置, 模型, 配置?.压缩?.记日志),
  });
  return session;
}

/** 从 pi 的助手消息里取出文字。 */
export function 取回答文字(消息) {
  const 内容 = 消息?.content;
  if (typeof 内容 === "string") return 内容;
  if (Array.isArray(内容)) {
    return 内容
      .filter((块) => 块 && 块.type === "text")
      .map((块) => 块.text)
      .join("");
  }
  return "";
}
