// 记忆插件：读写板块私有记忆、项目记忆，超红线就拒，不截断。
// 搬归档前存快照，搬完逐行核对；核对不过就退回。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

// 存储总量默认不限（0 = 不限）：主人 2026-11-10 原话「我不喜欢这种方式，就是给记忆设容量上限」。
// 想开就填回字节数；数字仍可调，不写死。
// 交接上限字节（4096）必须留着：它限的是每轮往开场放多少，不是记忆能存多少。
export const 默认红线 = {
  私有记忆上限字节: 0,
  交接上限字节: 4 * 1024,
  项目记忆上限字节: 0,
  一次写回最多行: 10,
  一次写回最多字节: 2 * 1024,
};

const 空私有记忆模板 = `# 私有记忆

## 核心职责

## §〇 当前交接

## §一 职责边界

## §二 现状与接口

## §五 决策与坑
`;

function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
  } catch {
    return null;
  }
}

function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return null;
  }
}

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

export function 字节数(文本) {
  return Buffer.byteLength(String(文本 ?? ""), "utf8");
}

export function 非空行数(文本) {
  return String(文本 ?? "")
    .split(/\r?\n/)
    .filter((行) => 行.trim()).length;
}

/** 默认红线文件；坏了就用代码里的同一份默认值。 */
export function 读默认红线(插件目录 = 本插件目录) {
  const 文件 = 读json(path.join(插件目录, "默认红线.json"));
  if (!文件 || typeof 文件 !== "object" || Array.isArray(文件)) return { ...默认红线 };
  const 结果 = { ...默认红线 };
  for (const 键 of Object.keys(默认红线)) {
    const 值 = 文件[键];
    if (typeof 值 === "number" && Number.isFinite(值) && 值 >= 0) 结果[键] = 值;
  }
  return 结果;
}

/** config/本机.json 里可以用「记忆红线」对象覆盖；同名字段直接写在顶层也行。 */
export function 合红线(配置 = {}, 基础 = 默认红线) {
  const 结果 = { ...基础 };
  const 覆盖 = 配置?.记忆红线;
  for (const 键 of Object.keys(默认红线)) {
    if (覆盖 && typeof 覆盖 === "object" && typeof 覆盖[键] === "number") {
      结果[键] = 覆盖[键];
    } else if (typeof 配置?.[键] === "number") {
      结果[键] = 配置[键];
    }
  }
  return 结果;
}

/** 从 Markdown 里取一节的内容（不含节标题），到同级或更高级标题为止。 */
export function 取节(文本, 关键字们) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 关键字 = (Array.isArray(关键字们) ? 关键字们 : [关键字们]).filter(Boolean);
  if (关键字.length === 0) return "";
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 关键字);
  if (!范围) return "";
  return 行们.slice(范围.开始 + 1, 范围.结尾).join("\n").trim();
}

function 找节范围(行们, 关键字们) {
  let 开始 = -1;
  let 级别 = 0;
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+(.*?)\s*$/.exec(行们[序]);
    if (!匹配) continue;
    if (关键字们.some((词) => 匹配[2].includes(词))) {
      开始 = 序;
      级别 = 匹配[1].length;
      break;
    }
  }
  if (开始 < 0) return null;

  let 结尾 = 行们.length;
  for (let 序 = 开始 + 1; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+/.exec(行们[序]);
    if (匹配 && 匹配[1].length <= 级别) {
      结尾 = 序;
      break;
    }
  }
  return { 开始, 结尾, 级别 };
}

function 替换节(原文, 关键字们, 新内容) {
  const 文本 = typeof 原文 === "string" && 原文 ? 原文 : 空私有记忆模板;
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 关键字们);
  if (!范围) {
    const 尾巴 = 文本.endsWith("\n") ? "" : "\n";
    return `${文本}${尾巴}\n## ${关键字们[0]}\n\n${String(新内容).trim()}\n`;
  }
  const 前 = 行们.slice(0, 范围.开始 + 1);
  const 后 = 行们.slice(范围.结尾);
  return [...前, "", String(新内容).trim(), "", ...后].join("\n");
}

function 追加到节(原文, 关键字们, 新内容) {
  const 文本 = typeof 原文 === "string" && 原文 ? 原文 : 空私有记忆模板;
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 关键字们);
  const 内容行 = String(新内容).trim().split(/\r?\n/);
  if (!范围) {
    const 尾巴 = 文本.endsWith("\n") ? "" : "\n";
    return `${文本}${尾巴}\n## ${关键字们[0]}\n\n${内容行.join("\n")}\n`;
  }

  const 前 = 行们.slice(0, 范围.结尾);
  while (前.length > 0 && 前[前.length - 1].trim() === "") 前.pop();
  const 后 = 行们.slice(范围.结尾);
  return [...前, "", ...内容行, "", ...后].join("\n");
}

function 安全名字(名字) {
  return String(名字 ?? "")
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "归档";
}

function 项目文件名(项目) {
  if (typeof 项目 !== "string" || !项目.trim()) throw new Error("要写明项目名字");
  const 名字 = 项目.trim();
  if (名字 === "." || 名字 === ".." || 名字.includes("/") || 名字.includes("\\")) {
    throw new Error(`项目名字里不能有路径分隔符：${项目}`);
  }
  return 名字.endsWith(".md") ? 名字 : `${名字}.md`;
}

function 板块目录(根, 板块) {
  if (typeof 板块 !== "string" || !板块.trim()) throw new Error("要写明板块名字");
  const 名字 = 板块.trim();
  if (名字 === "." || 名字 === ".." || 名字.includes("/") || 名字.includes("\\")) {
    throw new Error(`板块名字里不能有路径分隔符：${板块}`);
  }
  const 目录 = path.join(根, "板块", 名字);
  let 状态;
  try {
    状态 = fs.statSync(目录);
  } catch {
    throw new Error(`找不到板块「${名字}」`);
  }
  if (!状态.isDirectory()) throw new Error(`板块「${名字}」不是一个文件夹`);
  return 目录;
}

function 记忆目录(根, 板块) {
  return path.join(板块目录(根, 板块), "记忆");
}

function 私有记忆路径(根, 板块) {
  return path.join(记忆目录(根, 板块), "私有记忆.md");
}

function 项目记忆路径(根, 板块, 项目) {
  return path.join(记忆目录(根, 板块), "项目记忆", 项目文件名(项目));
}

function 记忆里相对路径(相对) {
  if (typeof 相对 !== "string" || !相对.trim()) throw new Error("文件路径不能是空的");
  if (path.isAbsolute(相对)) throw new Error(`只能写记忆文件夹里的相对路径：${相对}`);
  return 相对.trim();
}

function 解析记忆文件(根, 板块, 相对) {
  const 记忆 = 记忆目录(根, 板块);
  const 目标 = path.resolve(记忆, 记忆里相对路径(相对));
  if (!(目标 === 记忆 || 目标.startsWith(记忆 + path.sep))) {
    throw new Error(`文件必须在板块自己的 记忆/ 文件夹里：${相对}`);
  }
  return 目标;
}

function 项目相对(根, 绝对) {
  return path.relative(根, 绝对).split(path.sep).join("/");
}

function 检查写回(内容, 红线, 说明 = "一次写回") {
  if (typeof 内容 !== "string" || !内容.trim()) throw new Error("要写的内容不能是空的");
  const 行 = 非空行数(内容);
  if (行 > 红线.一次写回最多行) {
    throw new Error(
      `${说明}最多 ${红线.一次写回最多行} 行，这次 ${行} 行，超过上限，拒写（不截断）；请分几次写`,
    );
  }
  const 字节 = 字节数(内容);
  if (字节 > 红线.一次写回最多字节) {
    throw new Error(
      `${说明}最多 ${红线.一次写回最多字节} 字节，这次 ${字节} 字节，超过上限，拒写（不截断）；请分几次写`,
    );
  }
}

function 检查文件大小(文本, 上限, 名称) {
  // 0 = 不限：不数总量，只受「一次写回」的红线管。
  if (!(上限 > 0)) return;
  const 字节 = 字节数(文本);
  if (字节 > 上限) {
    throw new Error(`${名称}现在 ${字节} 字节，超过上限 ${上限} 字节，拒写（不截断）；先把旧的搬进 归档/`);
  }
}

function 行计数(文本) {
  const 结果 = new Map();
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
    const 内容 = 行.trim();
    if (!内容) continue;
    结果.set(内容, (结果.get(内容) ?? 0) + 1);
  }
  return 结果;
}

/** 核对原文里的每个非空行在归档文本里都还在（重复行按次数算）。 */
export function 核对行(原文, 归档文本) {
  const 原 = 行计数(原文);
  const 归 = 行计数(归档文本);
  const 缺 = [];
  for (const [行, 次数] of 原) {
    const 有 = 归.get(行) ?? 0;
    if (有 < 次数) 缺.push(次数 > 1 ? `${行}（少 ${次数 - 有} 行）` : 行);
  }
  return 缺;
}

function 时间戳() {
  const 日期 = new Date();
  const 补零 = (数, 宽 = 2) => String(数).padStart(宽, "0");
  return `${日期.getFullYear()}${补零(日期.getMonth() + 1)}${补零(日期.getDate())}-${补零(
    日期.getHours(),
  )}${补零(日期.getMinutes())}${补零(日期.getSeconds())}`;
}

export function 建记忆({ 根, 配置 = {}, 取能力, 插件目录 = 本插件目录 } = {}) {
  if (!根) throw new Error("记忆插件需要项目根");
  if (typeof 取能力 !== "function") throw new Error("记忆插件需要取能力");

  const 红线 = 合红线(配置, 读默认红线(插件目录));
  const 审计路径 = path.join(根, "data", "插件", "记忆", "审计.jsonl");

  async function 拿能力(名) {
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  function 记审计(谁, 文件, 动作) {
    try {
      fs.mkdirSync(path.dirname(审计路径), { recursive: true });
      fs.appendFileSync(
        审计路径,
        `${JSON.stringify({ 时间: new Date().toISOString(), 谁, 文件, 动作 })}\n`,
        "utf8",
      );
    } catch {
      // 审计写不进去不能把正在干的活弄停。
    }
  }

  async function 尽量存快照(参数) {
    const 存 = await 拿能力("快照.存");
    if (!存) return null;
    try {
      return await 存(参数);
    } catch {
      return null;
    }
  }

  async function 查调用者(参数 = {}) {
    const 目标 = String(参数.板块 ?? 参数.调用者 ?? "").trim();
    if (!目标) throw new Error("要写明板块");
    let 谁 = String(参数.调用者 ?? 参数.谁 ?? "").trim() || null;

    if (!谁 && 参数.对话编号) {
      const 找 = await 拿能力("板块.找");
      if (找) {
        try {
          const 项 = await 找({ 对话编号: 参数.对话编号 });
          if (项?.名字) 谁 = 项.名字;
        } catch {
          // 板块插件没装或找不到，就按调用方明确写的来。
        }
      }
    }

    if (谁 && 谁 !== 目标) {
      throw new Error(`只能写自己板块的记忆，不能代写「${目标}」的；发现别人记错了请发纠正。`);
    }
    return { 目标, 谁: 谁 ?? 目标 };
  }

  async function 读(参数 = {}) {
    const 板块 = 参数.板块 ?? 参数.调用者;
    if (!板块) throw new Error("要写明板块");
    let 目标;
    if (参数.项目 !== undefined) {
      目标 = 项目记忆路径(根, 板块, 参数.项目);
    } else if (参数.文件 !== undefined) {
      目标 = 解析记忆文件(根, 板块, 参数.文件);
    } else {
      目标 = 私有记忆路径(根, 板块);
    }
    const 内容 = 读文本(目标);
    return {
      板块,
      文件: 项目相对(根, 目标),
      存在: 内容 !== null,
      内容: 内容 ?? "",
    };
  }

  async function 写交接(参数 = {}) {
    const { 目标, 谁 } = await 查调用者(参数);
    const 内容 = 参数.内容 ?? 参数.文字;
    const 交接字节 = 字节数(内容);
    if (交接字节 > 红线.交接上限字节) {
      throw new Error(
        `§〇 交接现在 ${交接字节} 字节，超过上限 ${红线.交接上限字节} 字节，拒写（不截断）；请精简后再写`,
      );
    }
    检查写回(内容, 红线, "§〇 交接一次写回");

    const 路径 = 私有记忆路径(根, 目标);
    const 原文 = 读文本(路径) ?? 空私有记忆模板;
    const 新文本 = 替换节(原文, ["§〇 当前交接", "§〇", "当前交接"], 内容);
    检查文件大小(新文本, 红线.私有记忆上限字节, "私有记忆");

    await 尽量存快照({
      对话编号: 参数.对话编号,
      名字: 谁,
      路径,
    });
    写文本安全(路径, 新文本);
    记审计(谁, 项目相对(根, 路径), "覆盖写 §〇 交接");
    return { 写好了: true, 文件: 项目相对(根, 路径), 字节: 交接字节 };
  }

  async function 追加决策(参数 = {}) {
    const { 目标, 谁 } = await 查调用者(参数);
    const 原始 = 参数.内容 ?? 参数.文字;
    if (typeof 原始 !== "string" || !原始.trim()) throw new Error("要写的内容不能是空的");

    const 今天 = new Date();
    const 日期 = `${今天.getFullYear()}-${String(今天.getMonth() + 1).padStart(2, "0")}-${String(
      今天.getDate(),
    ).padStart(2, "0")}`;
    const 内容 = 原始
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => (/^-?\s*\d{4}-\d{2}-\d{2}/.test(行.trim()) ? 行 : `- ${日期}：${行.trim()}`))
      .join("\n");
    检查写回(内容, 红线, "§五 追加一次");

    const 路径 = 私有记忆路径(根, 目标);
    const 原文 = 读文本(路径) ?? 空私有记忆模板;
    const 新文本 = 追加到节(原文, ["§五 决策与坑", "§五"], 内容);
    检查文件大小(新文本, 红线.私有记忆上限字节, "私有记忆");

    await 尽量存快照({ 对话编号: 参数.对话编号, 名字: 谁, 路径 });
    写文本安全(路径, 新文本);
    记审计(谁, 项目相对(根, 路径), "追加 §五 决策与坑");
    return { 写好了: true, 文件: 项目相对(根, 路径), 行: 非空行数(内容) };
  }

  async function 读项目(参数 = {}) {
    const 板块 = 参数.板块 ?? 参数.调用者;
    if (!板块) throw new Error("要写明板块");
    const 路径 = 项目记忆路径(根, 板块, 参数.项目);
    const 内容 = 读文本(路径);
    return {
      板块,
      文件: 项目相对(根, 路径),
      存在: 内容 !== null,
      内容: 内容 ?? "",
    };
  }

  // 写项目记忆：整份覆盖写（不再限 10 行），或者只换一节（按节写）。
  // 按节写时红线按「这一节的内容」算，不是整个文件（0069，主人不喜欢给记忆设容量上限）。
  async function 写项目(参数 = {}) {
    const { 目标, 谁 } = await 查调用者(参数);
    const 路径 = 项目记忆路径(根, 目标, 参数.项目);

    if (参数.节 !== undefined) {
      const 节 = String(参数.节 ?? "").trim();
      if (!节) throw new Error("按节写要写明节的名字，例如 成果证据");
      const 内容 = 参数.内容 ?? 参数.文字;
      检查写回(内容, 红线, `项目记忆「${节}」一次写回`);
      const 原文 = 读文本(路径);
      if (原文 === null) {
        throw new Error(`项目记忆还不存在：${项目相对(根, 路径)}；先用整份覆盖写建一份`);
      }
      const 新文本 = 替换节(原文, [节], 内容);
      检查文件大小(新文本, 红线.项目记忆上限字节, "项目记忆");

      await 尽量存快照({ 对话编号: 参数.对话编号, 名字: 谁, 路径 });
      写文本安全(路径, 新文本.endsWith("\n") ? 新文本 : `${新文本}\n`);
      记审计(谁, 项目相对(根, 路径), `按节写项目记忆：${节}`);
      return { 写好了: true, 文件: 项目相对(根, 路径), 节, 行: 非空行数(内容) };
    }

    const 内容 = 参数.内容 ?? 参数.文字;
    if (typeof 内容 !== "string" || !内容.trim()) throw new Error("要写的内容不能是空的");
    // 整份覆盖写不再数行数（0069）：现有项目记忆本来就有 20~40 行，只补一节也会被拒。
    // 按节写走上面的分支，红线按这一节的内容算。
    检查文件大小(内容, 红线.项目记忆上限字节, "项目记忆");

    await 尽量存快照({ 对话编号: 参数.对话编号, 名字: 谁, 路径 });
    写文本安全(路径, 内容.endsWith("\n") ? 内容 : `${内容}\n`);
    记审计(谁, 项目相对(根, 路径), "覆盖写项目记忆");
    return { 写好了: true, 文件: 项目相对(根, 路径), 字节: 字节数(内容) };
  }

  async function 搬归档(参数 = {}) {
    const { 目标, 谁 } = await 查调用者(参数);
    const 文件 = 参数.文件 ?? "私有记忆.md";
    const 源路径 = 解析记忆文件(根, 目标, 文件);
    const 原文 = 读文本(源路径);
    if (原文 === null) throw new Error(`要搬的文件不存在：${项目相对(根, 源路径)}`);

    const 段 = String(参数.段 ?? 参数.节 ?? "").trim();
    let 搬走文本;
    let 段名 = "";
    let 默认归档名;

    if (段) {
      const 行们 = 原文.split(/\r?\n/);
      const 范围 = 找节范围(行们, [段]);
      if (!范围) throw new Error(`原文里找不到「${段}」这一节`);
      搬走文本 = 行们.slice(范围.开始, 范围.结尾).join("\n");
      段名 = 行们[范围.开始].replace(/^#{1,6}\s*/, "").trim();
      默认归档名 = `${path.basename(源路径, ".md")}-${安全名字(段名)}.md`;
    } else {
      搬走文本 = 原文;
      默认归档名 = `${path.basename(源路径, ".md")}-${时间戳()}.md`;
    }

    // 先把归档文件名定下来（重名就加 -2、-3），再写原位置里的指针，免得指错。
    const 归档目录 = path.join(记忆目录(根, 目标), "归档");
    let 归档名 = 安全名字(参数.归档名 ?? 默认归档名);
    if (!归档名.endsWith(".md")) 归档名 += ".md";
    let 归档路径 = path.join(归档目录, 归档名);
    let 序号 = 2;
    while (fs.existsSync(归档路径)) {
      归档路径 = path.join(归档目录, `${path.basename(归档名, ".md")}-${序号}.md`);
      序号 += 1;
    }
    归档名 = path.basename(归档路径);

    let 新源文本;
    if (段) {
      const 行们 = 原文.split(/\r?\n/);
      const 范围 = 找节范围(行们, [段]);
      const 首行 = 行们[范围.开始];
      const 前 = 行们.slice(0, 范围.开始);
      const 后 = 行们.slice(范围.结尾);
      const 指针 = `> 要查「${段名}」时，读 归档/${归档名}`;
      新源文本 = [...前, 首行, "", 指针, "", ...后].join("\n");
    } else {
      新源文本 = `> 要查「${path.basename(源路径)}」时，读 归档/${归档名}\n`;
    }

    // 没有快照就不搬：搬坏了退不回。
    const 存 = await 拿能力("快照.存");
    if (!存) throw new Error("没有快照，搬了退不回");
    let 快照编号;
    try {
      const 结果 = await 存({
        对话编号: 参数.对话编号,
        名字: 谁,
        路径: 源路径,
      });
      快照编号 = 结果?.快照编号;
    } catch (错误) {
      throw new Error(`没有快照，搬了退不回：${错误?.message ?? String(错误)}`);
    }
    if (!快照编号) throw new Error("没有快照，搬了退不回：快照.存 没给编号");

    let 归档写了 = false;
    try {
      fs.mkdirSync(归档目录, { recursive: true });
      write文本(归档路径, 搬走文本.endsWith("\n") ? 搬走文本 : `${搬走文本}\n`);
      归档写了 = true;
      记审计(谁, 项目相对(根, 归档路径), `搬进归档（从 ${项目相对(根, 源路径)}）`);

      write文本(源路径, 新源文本.endsWith("\n") ? 新源文本 : `${新源文本}\n`);
      记审计(谁, 项目相对(根, 源路径), `搬走内容到 归档/${归档名}`);

      // 测试用：故意从归档里丢掉一行，验证「核对不过会自动退回」。
      if (参数.__测试丢行 === true) {
        const 行们 = (读文本(归档路径) ?? "").split(/\r?\n/);
        const 位置 = 行们.findIndex((行) => 行.trim());
        if (位置 >= 0) 行们.splice(位置, 1);
        write文本(归档路径, 行们.join("\n"));
      }

      const 归档文本 = 读文本(归档路径) ?? "";
      const 缺 = 核对行(搬走文本, 归档文本);
      if (缺.length > 0) {
        throw new Error(`搬完核对不过，少了这些行：${缺.slice(0, 5).join(" / ")}`);
      }

      return {
        搬了: true,
        从: 项目相对(根, 源路径),
        到: 项目相对(根, 归档路径),
        核对: "通过",
      };
    } catch (错误) {
      let 退回说明 = "";
      const 退 = await 拿能力("快照.退回");
      if (退) {
        try {
          await 退({ 快照编号 });
          退回说明 = "已经自动退回";
        } catch (退回错误) {
          退回说明 = `自动退回也失败了：${退回错误?.message ?? String(退回错误)}`;
        }
      } else {
        退回说明 = "快照退回能力不在，没法自动退回";
      }

      if (归档写了) {
        try {
          const 失败目录 = path.join(根, "data", "归档", "记忆搬归档失败", 时间戳());
          fs.mkdirSync(失败目录, { recursive: true });
          let 坏归档 = path.join(失败目录, 归档名);
          if (fs.existsSync(坏归档)) {
            坏归档 = path.join(失败目录, `${path.basename(归档名, ".md")}-${process.pid}.md`);
          }
          fs.renameSync(归档路径, 坏归档);
        } catch {
          // 坏归档挪不动就留在原地，至少源文件已经退回了。
        }
      }

      throw new Error(`搬归档失败：${错误?.message ?? String(错误)}；${退回说明}`);
    }
  }

  function write文本(路径, 文本) {
    写文本安全(路径, 文本);
  }

  return {
    红线,
    读,
    写交接,
    追加决策,
    读项目,
    写项目,
    搬归档,
    审计路径,
  };
}
