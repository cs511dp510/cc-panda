// 换会话：让板块先把交接写新鲜，检查过关，再开新对话、归档旧对话、写回 .对话.json、体检。
// 默认只打印计划，加 --go 才动；看门狗自动换时也走这一份。
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { 建叫能力 } from "./叫能力.mjs";
import {
  读文本,
  读json,
  写json,
  追加文本,
  字节数,
  取节,
  板顶加一行,
  时间戳,
  待办板默认文本,
  通知板默认文本,
} from "./小工具.mjs";
import { 默认设置, 规整设置 } from "./设置.mjs";

export const 交接小节名 = ["上次交接", "当前项目", "记忆变更", "下一步与卡点", "全貌"];
export const 交接上限字节 = 4 * 1024;
const 默认基础工具 = ["read", "write", "edit", "bash", "grep", "find", "ls"];

function 读配置(板块目录) {
  const 配置 = 读json(path.join(板块目录, "配置.json"));
  if (!配置 || typeof 配置 !== "object" || Array.isArray(配置)) return {};
  return 配置;
}

/** 板块配置里的模型：支持对象和「提供方 / 型号」字符串。 */
function 取模型(配置) {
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

function 专属插件名字(配置) {
  if (!Array.isArray(配置?.专属插件)) return [];
  return 配置.专属插件
    .map((项) => (typeof 项 === "string" ? 项 : 项 && typeof 项 === "object" ? 项.名字 : null))
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
}

function 读对话文件(板块目录) {
  const 内容 = 读json(path.join(板块目录, ".对话.json"));
  if (typeof 内容 === "string" && 内容.trim()) return { 对话编号: 内容.trim(), 记录文件: null };
  if (内容 && typeof 内容 === "object" && !Array.isArray(内容)) {
    const 编号 =
      typeof 内容.对话编号 === "string" && 内容.对话编号.trim()
        ? 内容.对话编号.trim()
        : typeof 内容.编号 === "string" && 内容.编号.trim()
          ? 内容.编号.trim()
          : null;
    const 记录 =
      typeof 内容.记录文件 === "string" && 内容.记录文件.trim()
        ? 内容.记录文件.trim()
        : null;
    return { 对话编号: 编号, 记录文件: 记录 };
  }
  return { 对话编号: null, 记录文件: null };
}

function 转项目相对(根, 文件) {
  if (typeof 文件 !== "string" || !文件.trim()) return null;
  const 绝对 = path.isAbsolute(文件) ? path.normalize(文件) : path.resolve(根, 文件);
  const 相对 = path.relative(根, 绝对);
  if (!相对 || 相对 === "") return ".";
  if (相对.startsWith("..") || path.isAbsolute(相对)) return 文件;
  return 相对.split(path.sep).join("/");
}

function 取上次交接时间(交接, 文件mtime) {
  const 行们 = String(交接 ?? "").split(/\r?\n/);
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 行 = 行们[序];
    if (!行.includes("上次交接")) continue;
    const 匹配 = /上次交接\s*[:：]\s*(.+)/.exec(行);
    const 候选 = 匹配
      ? [匹配[1]]
      : [行.replace(/^#{1,6}\s*/, ""), 行们[序 + 1]];
    for (const 文本 of 候选) {
      const 毫秒 = Date.parse(String(文本 ?? "").trim());
      if (Number.isFinite(毫秒)) return 毫秒;
    }
  }
  return 文件mtime;
}

export function 检查交接(交接) {
  const 问题 = [];
  const 字节 = 字节数(交接);
  if (字节 > 交接上限字节) {
    问题.push(`§〇 有 ${字节} 字节，超过上限 ${交接上限字节} 字节`);
  }
  const 缺 = 交接小节名.filter((名) => !String(交接 ?? "").includes(名));
  if (缺.length > 0) 问题.push(`§〇 缺这几小节：${缺.join("、")}`);
  return { 通过: 问题.length === 0, 问题, 字节 };
}

function 造新编号(名字, 旧编号) {
  const 随机 = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
  let 编号 = `板块-${名字}-${时间戳()}-${随机}`;
  if (编号 === 旧编号) 编号 = `${编号}-新`;
  return 编号;
}

function 睡眠(秒) {
  const 毫秒 = Math.max(10, Number(秒) * 1000);
  return new Promise((解决) => setTimeout(解决, 毫秒));
}

async function 等变化({ 文件, 旧文本, 旧mtime, 等待秒, 检查秒 }) {
  const 截止 = Date.now() + Math.max(0, Number(等待秒) || 0) * 1000;
  do {
    await 睡眠(检查秒);
    const 文本 = 读文本(文件) ?? "";
    let mtime = 0;
    try {
      mtime = fs.statSync(文件).mtimeMs;
    } catch {
      mtime = 0;
    }
    if (文本 !== 旧文本 || mtime !== 旧mtime) return true;
  } while (Date.now() < 截止);
  return false;
}

function 跑检查({ 代码根, 根, 写, 超时秒 }) {
  const 参数 = [
    path.join(代码根, "bin", "check"),
    ...(写 ? ["--写"] : []),
    "--根",
    根,
  ];
  const 结果 = spawnSync(process.execPath, 参数, {
    cwd: 代码根,
    encoding: "utf8",
    timeout: Math.max(1, Number(超时秒) || 120) * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });
  const 输出 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim();
  if (结果.error) return { 成功: false, 输出, 错误: 结果.error.message };
  return { 成功: 结果.status === 0, 输出, 错误: 结果.status === 0 ? "" : 输出 };
}

function 短一点(文本, 最长 = 300) {
  const 一行 = String(文本 ?? "").replace(/\r?\n/g, " ").trim();
  return 一行.length > 最长 ? `${一行.slice(0, 最长)}…` : 一行;
}

/** 换完会话后，只看这个板块自己的身份卡：程序生成标记在、常驻对话是新编号、这次真写过。 */
function 检查换后身份卡({ 板块目录, 新编号, 开始毫秒 }) {
  const 文本 = 读文本(path.join(板块目录, "身份卡.md"));
  if (文本 === null) return { 通过: false, 原因: "身份卡.md 不见了" };
  const 行们 = 文本.split(/\r?\n/).map((行) => 行.trim());
  if (!行们.includes("程序生成，手改无效")) {
    return { 通过: false, 原因: "身份卡第一行不是「程序生成，手改无效」" };
  }
  if (!行们.includes(`- 常驻对话：${新编号}`)) {
    return { 通过: false, 原因: `身份卡里的常驻对话不是新编号 ${新编号}` };
  }
  let mtime = 0;
  try {
    mtime = fs.statSync(path.join(板块目录, "身份卡.md")).mtimeMs;
  } catch {
    mtime = 0;
  }
  if (mtime < 开始毫秒 - 1000) {
    return { 通过: false, 原因: "身份卡没有在这次换会话时重新生成" };
  }
  return { 通过: true, 原因: "" };
}

/** bin/check 的输出里有没有点名这个板块身份卡的问题；有就带上后面的差异。 */
function 体检说身份卡不对(输出, 名字) {
  const 行们 = String(输出 ?? "").split(/\r?\n/);
  const 结果 = [];
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 行 = 行们[序].trim();
    if (!(行.startsWith("- ") && 行.includes(`「${名字}」`) && 行.includes("身份卡"))) continue;
    const 块 = [行];
    for (let 下 = 序 + 1; 下 < 行们.length; 下++) {
      const 内容 = 行们[下].trim();
      if (内容.startsWith("- ")) break;
      if (内容) 块.push(内容);
    }
    结果.push(块.join(" "));
  }
  return 结果.join("；");
}

/** 从 bin/check 的输出里数几项不对、抓一小段摘要；给待办板用。 */
function 数体检问题(输出) {
  const 文本 = String(输出 ?? "");
  const 匹配 = /有\s*(\d+)\s*项不对/.exec(文本);
  const 问题行们 = 文本
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter((行) => 行.startsWith("- "))
    .map((行) => 行.slice(2).trim())
    .filter(Boolean);
  const 数 = 匹配 ? Number(匹配[1]) : Math.max(1, 问题行们.length);
  return { 数, 摘要: 问题行们.slice(0, 2).join("；") };
}

async function 取对话编号({ 叫, 板块, 旧对话 }) {
  const 找 = await 叫("板块.对话编号", { 名字: 板块 });
  if (找.成功 && 找.结果 && typeof 找.结果.对话编号 === "string" && 找.结果.对话编号.trim()) {
    return 找.结果.对话编号.trim();
  }
  if (找.没在跑) throw new Error("叹生没在跑，换不了会话");
  return 旧对话.对话编号;
}

async function 等闲({ 叫, 对话编号, 设置, 日志 }) {
  const 截止 = Date.now() + 设置.忙等待秒 * 1000;
  let 等过 = false;
  while (true) {
    const 看 = await 叫("发动机.看对话", { 对话编号 });
    if (!看.成功) {
      if (看.没在跑) throw new Error("叹生没在跑，换不了会话");
      // 找不到对话：可能已经关了，就当它不忙。
      return;
    }
    if (!看.结果?.忙) return;
    if (Date.now() >= 截止) {
      throw new Error(`板块还在忙，等了 ${设置.忙等待秒} 秒还没闲下来，先不换`);
    }
    if (!等过) {
      日志("[等] 还在回答，等这一轮完……");
      等过 = true;
    }
    await 睡眠(设置.忙检查秒);
  }
}

async function 取工具({ 叫, 配置, 代码根 }) {
  const 板块默认 = 读json(path.join(代码根, "插件", "板块", "默认设置.json"));
  const 基础 =
    Array.isArray(板块默认?.默认基础工具) && 板块默认.默认基础工具.length > 0
      ? 板块默认.默认基础工具
      : 默认基础工具;
  const 配置工具 = Array.isArray(配置.工具)
    ? 配置.工具.filter((名) => typeof 名 === "string" && 名.trim()).map((名) => 名.trim())
    : 基础;

  const 工具 = [...配置工具];
  const 列 = await 叫("发动机.工具列表");
  if (列.成功 && Array.isArray(列.结果)) {
    const 专属 = 专属插件名字(配置);
    for (const 项 of 列.结果) {
      if (!项 || typeof 项.工具名 !== "string" || !项.工具名.trim()) continue;
      if (项.类型 === "公共" || (项.类型 === "专属" && 专属.includes(项.来源插件))) {
        工具.push(项.工具名.trim());
      }
    }
  }
  return [...new Set(工具)];
}

function 补写提示词(名字) {
  return [
    `先写交接：干到哪 / 下一步 / 卡在哪。`,
    `写进 板块/${名字}/记忆/私有记忆.md 的 §〇 当前交接。`,
    `五小节都要有：上次交接 / 当前项目 / 记忆变更 / 下一步与卡点 / 全貌。`,
    `不超过 4 KB。写完回一句「交接写好了」。`,
  ].join("\n");
}

function 重写提示词(名字, 问题们) {
  return [
    `交接检查没过：${问题们.join("；")}。`,
    `请重写 板块/${名字}/记忆/私有记忆.md 的 §〇 当前交接。`,
    `五小节都要有：上次交接 / 当前项目 / 记忆变更 / 下一步与卡点 / 全貌。`,
    `不超过 4 KB。写完回一句「交接写好了」。`,
  ].join("\n");
}

/**
 * 换一个板块的会话。
 * 返回 {码, 已换, 新对话编号, 计划, 错误?}。
 */
export async function 换会话({
  板块,
  go = false,
  force = false,
  根,
  代码根,
  配置路径,
  设置 = {},
  现在 = new Date(),
  日志 = console.log,
  错误日志 = console.error,
  叫能力,
} = {}) {
  if (!根) throw new Error("换会话需要项目根");
  if (!代码根) throw new Error("换会话需要代码根");
  const 设置们 = 规整设置({ ...默认设置, ...设置 });
  const 名字 = String(板块 ?? "").trim();
  if (!名字 || 名字 === "." || 名字 === ".." || 名字.includes("/") || 名字.includes("\\")) {
    throw new Error(`板块名字不对：${板块}`);
  }

  const 板块目录 = path.join(根, "板块", 名字);
  let 状态;
  try {
    状态 = fs.statSync(板块目录);
  } catch {
    throw new Error(`找不到板块「${名字}」`);
  }
  if (!状态.isDirectory()) throw new Error(`板块「${名字}」不是一个文件夹`);

  const 记忆路径 = path.join(板块目录, "记忆", "私有记忆.md");
  let 私有 = 读文本(记忆路径);
  if (私有 === null) throw new Error(`板块「${名字}」还没有 记忆/私有记忆.md`);

  let mtime = 0;
  try {
    mtime = fs.statSync(记忆路径).mtimeMs;
  } catch {
    mtime = 0;
  }

  const 现在日期 = 现在 instanceof Date ? 现在 : new Date(现在);
  const 现在毫秒 = Number.isFinite(现在日期.getTime()) ? 现在日期.getTime() : Date.now();
  const 现在ISO = new Date(现在毫秒).toISOString();
  const 旧对话 = 读对话文件(板块目录);

  let 交接 = 取节(私有, ["§〇 当前交接", "§〇", "当前交接"]);
  let 上次毫秒 = 取上次交接时间(交接, mtime);
  let 太旧 = 现在毫秒 - 上次毫秒 > 设置们.交接最旧小时 * 60 * 60 * 1000;
  let 检查 = 检查交接(交接);
  const 计划 = [];

  计划.push(`板块：${名字}`);
  计划.push(`交接：${转项目相对(根, 记忆路径)}（上次交接 ${new Date(上次毫秒).toISOString()}）`);
  计划.push(
    太旧
      ? `交接超过 ${设置们.交接最旧小时} 小时没更新；${
          force ? "有 --force，跳过补写" : "会先让它补写交接"
        }`
      : "交接是新鲜的",
  );
  计划.push(
    检查.通过
      ? `交接检查通过（五小节齐，${检查.字节} 字节）`
      : `交接检查不过：${检查.问题.join("；")}；会要求它重写一次`,
  );
  计划.push(`旧对话：${旧对话.对话编号 ?? "（.对话.json 里没有）"}；加 --go 时再看忙不忙`);
  计划.push("会开一条新对话，开场注入交接");
  计划.push("会关掉旧对话（只停不删，标「已归档」），旧记录文件留着");
  计划.push(`会写回 板块/${名字}/.对话.json`);
  计划.push("会跑 bin/check --写 和 bin/check");
  计划.push(`会在通知板记一行「${名字}换了会话」`);

  if (!go) {
    for (const 一行 of 计划) 日志(`[计划] ${一行}`);
    日志("什么都没动。加 --go 才执行。");
    return { 码: 0, 已换: false, 新对话编号: null, 计划 };
  }

  let 对话编号 = 旧对话.对话编号;
  let 已换 = false;
  let 新编号 = null;

  try {
    const 叫 =
      叫能力 ??
      建叫能力({
        代码根,
        根,
        配置路径,
        超时秒: 设置们.叫能力超时秒,
      });

    对话编号 = await 取对话编号({ 叫, 板块: 名字, 旧对话 });
    if (!对话编号) throw new Error(`板块「${名字}」没有常驻对话，先让叹生起来`);

    // 1. 交接太旧：先让它补写；--force 才跳过。
    if (太旧 && !force) {
      日志(`[做] 交接超过 ${设置们.交接最旧小时} 小时没更新，先让它补写……`);
      const 发 = await 叫("发动机.发一句话", {
        对话编号,
        文字: 补写提示词(名字),
      });
      if (!发.成功) {
        throw new Error(
          `让它补写交接失败：${发.没在跑 ? "叹生没在跑" : 短一点(发.错误)}`,
        );
      }
      const 变了 = await 等变化({
        文件: 记忆路径,
        旧文本: 私有,
        旧mtime: mtime,
        等待秒: 设置们.补写等待秒,
        检查秒: 设置们.补写检查秒,
      });
      if (!变了) {
        throw new Error(
          `交接超过 ${设置们.交接最旧小时} 小时没更新；已经让它补写，但没等到。先停下（--force 才硬来）`,
        );
      }
      私有 = 读文本(记忆路径) ?? 私有;
      try {
        mtime = fs.statSync(记忆路径).mtimeMs;
      } catch {
        mtime = 0;
      }
      交接 = 取节(私有, ["§〇 当前交接", "§〇", "当前交接"]);
      检查 = 检查交接(交接);
      日志("[做] 交接更新了");
    } else if (太旧 && force) {
      日志(`[做] 交接超过 ${设置们.交接最旧小时} 小时没更新，有 --force，跳过补写`);
    }

    // 2. 交接不合格：让它重写一次，再不合格就停。
    if (!检查.通过) {
      日志(`[做] 交接不合格：${检查.问题.join("；")}，让它重写一次……`);
      const 发 = await 叫("发动机.发一句话", {
        对话编号,
        文字: 重写提示词(名字, 检查.问题),
      });
      if (!发.成功) {
        throw new Error(
          `让它重写交接失败：${发.没在跑 ? "叹生没在跑" : 短一点(发.错误)}`,
        );
      }
      const 变了 = await 等变化({
        文件: 记忆路径,
        旧文本: 私有,
        旧mtime: mtime,
        等待秒: 设置们.补写等待秒,
        检查秒: 设置们.补写检查秒,
      });
      if (!变了) {
        throw new Error(`交接不合格：${检查.问题.join("；")}；已经让它重写，但没等到。先停下`);
      }
      私有 = 读文本(记忆路径) ?? 私有;
      try {
        mtime = fs.statSync(记忆路径).mtimeMs;
      } catch {
        mtime = 0;
      }
      交接 = 取节(私有, ["§〇 当前交接", "§〇", "当前交接"]);
      检查 = 检查交接(交接);
      if (!检查.通过) {
        throw new Error(
          `交接检查不过：${检查.问题.join("；")}；已经让它重写一次，还是不合格，先停下`,
        );
      }
      日志("[做] 交接重写后检查通过");
    }

    // 3. 正在回答就等这一轮完。
    await 等闲({ 叫, 对话编号, 设置: 设置们, 日志 });

    // 4. 准备新对话：开场提示词用板块插件现造的那一份（里面有最新的交接）。
    const 找 = await 叫("板块.找", { 名字 });
    if (!找.成功 || !找.结果) {
      throw new Error(`找不到板块「${名字}」：${找.没在跑 ? "叹生没在跑" : 短一点(找.错误)}`);
    }
    let 开场提示词 = 找.结果.开场提示词;
    if (typeof 开场提示词 !== "string" || !开场提示词.trim()) {
      throw new Error("板块.找 没给开场提示词，先停下");
    }

    新编号 = 造新编号(名字, 对话编号);
    // 身份卡里还写着旧对话编号；先换成新编号，新对话开场看到的自己才是对的。
    开场提示词 = 开场提示词.replace(/(- 常驻对话：).*$/m, `$1${新编号}`);
    const 缺小节 = 交接小节名.filter((名) => !开场提示词.includes(名));
    if (缺小节.length > 0) {
      throw new Error(`开场提示词里没有「${缺小节.join("、")}」，先停下`);
    }

    const 配置 = 读配置(板块目录);
    const 模型 = 取模型(配置);
    const 看旧 = await 叫("发动机.看对话", { 对话编号 });
    let 工具 = null;
    if (看旧.成功 && Array.isArray(看旧.结果?.工具)) 工具 = 看旧.结果.工具;
    if (!工具) 工具 = await 取工具({ 叫, 配置, 代码根 });

    const 开参数 = {
      名字: `板块-${名字}`,
      对话编号: 新编号,
      开场提示词,
      工具,
    };
    if (模型) 开参数.模型 = 模型;

    let 开 = await 叫("发动机.开对话", 开参数);
    if (!开.成功 && /没登记过|用不了/.test(开.错误 ?? "")) {
      开参数.工具 = await 取工具({ 叫, 配置, 代码根 });
      开 = await 叫("发动机.开对话", 开参数);
    }
    if (!开.成功) throw new Error(`开新对话失败：${短一点(开.错误)}`);
    if (开.结果?.已存在) throw new Error(`新对话编号「${新编号}」已经开着了，先停下`);

    已换 = true;
    日志(`【已换】新对话编号=${新编号}`);
    日志(`[做] 新对话 ${新编号} 已开，开场注入交接（五小节都在）`);

    // 5. 旧的真归档：只停不删。
    const 关 = await 叫("发动机.关对话", { 对话编号 });
    if (!关.成功) {
      日志(`[提示] 旧对话 ${对话编号} 没关成（可能已经关了）：${短一点(关.错误)}`);
    }

    const 旧记录 = 转项目相对(根, 看旧.成功 ? 看旧.结果?.记录文件 : 旧对话.记录文件);
    const 新记录 = 转项目相对(根, 开.结果?.记录文件 ?? null);

    // 6. 写回 .对话.json。
    写json(path.join(板块目录, ".对话.json"), {
      对话编号: 新编号,
      记录文件: 新记录,
    });

    // 6.5 让板块自己认领新对话：它会重新开一次（发现已开着就直接用）、重新生成身份卡。
    // 先让它认领完，后面 bin/check --写 生成的身份卡才不会被它马上又覆盖，
    // 体检也就不会误报「身份卡被手改过」。认领不了只提示，照样往下走，最后由身份卡检查兜底。
    const 认领 = await 叫("板块.对话编号", { 名字 });
    if (认领.成功 && 认领.结果?.对话编号 === 新编号) {
      日志("[做] 板块已经认领新对话");
    } else {
      日志(
        `[提示] 板块还没认领新对话${认领.成功 ? "" : `：${短一点(认领.错误)}`}`,
      );
    }

    // 7. 归档标记写进板块自己的归档，原文留着，只记一笔。
    fs.mkdirSync(path.join(板块目录, "记忆", "归档"), { recursive: true });
    const 归档行 = {
      时间: 现在ISO,
      板块: 名字,
      文件夹: path.basename(板块目录),
      旧对话编号: 对话编号,
      旧记录文件: 旧记录,
      新对话编号: 新编号,
      新记录文件: 新记录,
      状态: "已归档",
      开场提示词,
    };
    追加文本(
      path.join(板块目录, "记忆", "归档", "会话归档.jsonl"),
      `${JSON.stringify(归档行)}\n`,
    );

    // 8. 通知板记一行。
    板顶加一行(path.join(根, "共享", "通知板.md"), `${现在ISO} · ${名字}换了会话`, {
      默认文本: 通知板默认文本,
    });

    // 9. 重新生成身份卡，再体检。换会话的成败只看这个板块自己的身份卡；
    //    体检里别的项不对（例如备份目的地没配）只往待办板记一行，不算换会话失败。
    const 重生成前毫秒 = Date.now();
    const 写检查 = 跑检查({ 代码根, 根, 写: true, 超时秒: 设置们.检查超时秒 });
    const 查 = 跑检查({ 代码根, 根, 写: false, 超时秒: 设置们.检查超时秒 });
    const 身份 = 检查换后身份卡({
      板块目录,
      新编号,
      开始毫秒: 重生成前毫秒,
    });
    const 身份卡被点名 = 体检说身份卡不对(写检查.输出, 名字);
    if (!身份.通过 || 身份卡被点名) {
      const 原因们 = [];
      if (!身份.通过) 原因们.push(身份.原因);
      if (身份卡被点名) 原因们.push(`bin/check 说这个板块的身份卡不对：${短一点(身份卡被点名)}`);
      const 行 = `要主人处理：${名字}换会话后重新生成身份卡失败：${短一点(原因们.join("；"))}`;
      板顶加一行(path.join(根, "共享", "待办板.md"), 行, {
        去重: true,
        默认文本: 待办板默认文本,
      });
      日志(`[坏] ${行}`);
      return { 码: 1, 已换: true, 新对话编号: 新编号, 计划, 错误: 原因们.join("；") };
    }

    if (!查.成功) {
      const { 数, 摘要 } = 数体检问题(查.错误);
      const 行 = `要主人处理：${名字}换会话后体检有 ${数} 项不对${摘要 ? `：${摘要}` : ""}`;
      板顶加一行(path.join(根, "共享", "待办板.md"), 行, {
        去重包含: `${名字}换会话后体检有`,
        默认文本: 待办板默认文本,
      });
      日志(`[提示] ${行}`);
    } else {
      日志(
        写检查.成功
          ? "[做] bin/check --写 通过，bin/check 通过"
          : "[做] bin/check 通过（--写 那次有错，换会话不受影响）",
      );
    }

    日志(`[做] 通知板记了一行：${名字}换了会话`);
    日志(`换会话完成：${名字} → ${新编号}`);
    return { 码: 0, 已换: true, 新对话编号: 新编号, 计划 };
  } catch (错误) {
    const 文本 = 错误?.message ?? String(错误);
    错误日志(`换会话没做成：${文本}`);
    return { 码: 1, 已换, 新对话编号: 新编号, 计划, 错误: 文本 };
  }
}
