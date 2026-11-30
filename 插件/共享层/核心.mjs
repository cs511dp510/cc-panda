// 共享层：谁能读写哪个文件、启动时补齐空模板、体检单一真源。
// 只认文件，不认会话；权限表在 权限.json，路径按最长前缀匹配。
import fs from "node:fs";
import path from "node:path";
import { 认命令里的路径, 解析路径 } from "./认路径.mjs";

/** 权限表坏了或没写时用的兜底；跟 权限.json 的内容保持一致。 */
export const 默认权限 = {
  "个人层/": { 读: ["复盘"], 写: ["复盘"] },
  "共享/主人画像.md": { 读: "所有", 写: ["脑壳", "复盘"] },
  "共享/长期记忆.md": { 读: "所有", 写: ["脑壳"] },
  "共享/主人画像-参考.md": { 读: "所有", 写: "所有" },
  "共享/区域/": { 读: "所有", 写: "同名" },
  "共享/": { 读: "所有", 写: "所有" },
  "板块/": { 读: "所有", 写: "同名" },
  "宪法/": { 读: "所有", 写: [] },
};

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

function 写json(路径, 东西) {
  写文本(路径, `${JSON.stringify(东西, null, 2)}\n`);
}

/** 检查一张权限表的格式；坏了就抛错，让启动小结醒目提示。 */
function 检查权限表(表, 来源 = "共享层权限表") {
  if (!表 || typeof 表 !== "object" || Array.isArray(表)) {
    throw new Error(`${来源}得是一个 JSON 对象`);
  }
  for (const [键, 值] of Object.entries(表)) {
    if (!键.trim()) throw new Error(`${来源}里有空的路径`);
    if (!值 || typeof 值 !== "object" || Array.isArray(值)) {
      throw new Error(`${来源}里「${键}」的规则得是一个对象`);
    }
    for (const 动作 of ["读", "写"]) {
      const 规则 = 值[动作];
      const 合法 =
        规则 === "所有" ||
        规则 === "同名" ||
        (Array.isArray(规则) && 规则.every((项) => typeof 项 === "string"));
      if (!合法) {
        throw new Error(`${来源}里「${键}」的「${动作}」只能是「所有」「同名」或名字列表`);
      }
    }
  }
  return 表;
}

/**
 * 读权限表；文件不在就用代码里的兜底，坏了就抛错（让启动小结醒目提示）。
 * 权限.json 只是兜底表的覆盖，不是整张表：默认权限里每个键都先在，
 * 文件里写了哪个动作就换哪个动作；整行删掉 = 回落兜底规则，不再是「没规则 = 放行」。
 * 少键不能只靠回落（兜底里 共享/ 是最松的一条，回落过去还是放行），由 bin/check 逐键报红。
 */
export function 读权限表(文件) {
  const 文本 = 读文本(文件);
  if (文本 === null) return structuredClone(默认权限);
  let 表;
  try {
    表 = JSON.parse(文本);
  } catch (错误) {
    throw new Error(`共享层权限表不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!表 || typeof 表 !== "object" || Array.isArray(表)) {
    throw new Error("共享层权限表得是一个 JSON 对象");
  }
  // 复用 合权限表 的动作级合并，别另写一套——两处合并迟早起分叉。
  return 合权限表(默认权限, 表);
}

/**
 * 逐键比对：默认权限里的每个键都得在 权限.json 里出现，缺哪个报哪个。
 * 不按键数比——删一条加一条键数不变就漏报，正好漏掉「少了一条具体限制」这种最该抓的。
 * 返回问题列表（bin/check 用）；空数组 = 不缺。
 */
export function 检查权限表缺键(文件, 默认表 = 默认权限) {
  const 名字 = path.basename(文件);
  const 文本 = 读文本(文件);
  if (文本 === null) {
    return [{ 说明: `共享层权限表不在：${名字}（整张表没了就全靠兜底，得补回来）`, 级别: "错误" }];
  }
  let 表;
  try {
    表 = JSON.parse(文本);
  } catch (错误) {
    return [{ 说明: `共享层权限表不是合法 JSON：${错误?.message ?? 错误}`, 级别: "错误" }];
  }
  if (!表 || typeof 表 !== "object" || Array.isArray(表)) {
    return [{ 说明: "共享层权限表得是一个 JSON 对象", 级别: "错误" }];
  }

  const 问题 = [];
  const 缺 = Object.keys(默认表).filter(
    (键) => !Object.prototype.hasOwnProperty.call(表, 键),
  );
  if (缺.length > 0) {
    问题.push({
      说明: `共享层权限表 ${名字} 比兜底少了 ${缺.length} 个键，缺了：${缺
        .map((键) => `「${键}」`)
        .join("、")}（整行删掉会回落成兜底规则，可能就是静默放行，补回来）`,
      详情: 缺.map((键) => `缺键：${键}`),
      级别: "错误",
    });
  }

  // 顺手过一遍格式：坏了现在报，别等运行时才炸。
  try {
    检查权限表(表);
  } catch (错误) {
    问题.push({ 说明: `共享层权限表格式不对：${错误?.message ?? 错误}`, 级别: "错误" });
  }
  return 问题;
}

/**
 * 默认权限表 + 本机配置覆盖。
 * 同一个路径：本机写了哪个动作就换哪个动作，没写的动作还按默认；
 * 本机新加的路径直接加进来。最后整张表还要过一遍格式检查。
 */
export function 合权限表(默认表, 覆盖 = {}) {
  const 结果 = structuredClone(检查权限表(默认表, "默认权限表"));
  if (覆盖 === undefined || 覆盖 === null) return 结果;
  if (typeof 覆盖 !== "object" || Array.isArray(覆盖)) {
    throw new Error("本机配置里的「共享层权限」得是一个 JSON 对象");
  }
  for (const [键, 值] of Object.entries(覆盖)) {
    if (!键.trim()) throw new Error("本机配置的「共享层权限」里有空的路径");
    if (!值 || typeof 值 !== "object" || Array.isArray(值)) {
      throw new Error(`本机配置的「共享层权限」里「${键}」的规则得是一个对象`);
    }
    const 原来的 = 结果[键];
    结果[键] =
      原来的 && typeof 原来的 === "object" && !Array.isArray(原来的)
        ? { ...原来的, ...值 }
        : { ...值 };
  }
  return 检查权限表(结果, "合并后的共享层权限表");
}

/** 对话名字变成板块名：板块-锤子 → 锤子；锤子-帮手-1 → 锤子。 */
export function 规整板块名(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

/** 路径尽量变成真实路径；文件还不存在时，把存在的上一层解析掉。 */
function 尽量真实(路径) {
  let 当前 = path.resolve(路径);
  const 尾巴 = [];
  for (let 层 = 0; 层 < 50; 层++) {
    try {
      const 实 = fs.realpathSync.native(当前);
      return 尾巴.length > 0 ? path.join(实, ...尾巴.reverse()) : 实;
    } catch {
      const 父 = path.dirname(当前);
      if (父 === 当前) return path.resolve(路径);
      尾巴.push(path.basename(当前));
      当前 = 父;
    }
  }
  return path.resolve(路径);
}

function 转项目相对(真根, 真路径) {
  const 相对 = path.relative(真根, 真路径);
  if (!相对) return null;
  if (相对.startsWith("..") || path.isAbsolute(相对)) return null;
  return 相对.split(path.sep).join("/");
}

function 去尾(键) {
  return 键.replace(/[\\/]+$/, "");
}

function 找权限条目(表, 相对) {
  let 命中 = null;
  for (const [键, 值] of Object.entries(表)) {
    const 基 = 去尾(键);
    if (相对 === 基 || 相对.startsWith(键)) {
      if (!命中 || 键.length > 命中.键.length) 命中 = { 键, 值 };
    }
  }
  return 命中;
}

function 目标板块(相对) {
  if (相对.startsWith("板块/")) {
    const 段 = 相对.split("/");
    return 段[1] || null;
  }
  if (相对.startsWith("共享/区域/")) {
    const 尾 = 相对.slice("共享/区域/".length);
    const 第一段 = 尾.split("/")[0] ?? "";
    return 第一段.endsWith(".md") ? 第一段.slice(0, -3) : 第一段 || null;
  }
  return null;
}

function 允许吗(规则, 板块, 目标) {
  if (规则 === "所有") return true;
  if (规则 === "同名") return Boolean(板块) && 板块 === 目标;
  if (Array.isArray(规则)) return Boolean(板块) && 规则.includes(板块);
  return false;
}

function 谁们(规则) {
  if (规则 === "所有") return "所有板块";
  if (规则 === "同名") return "这个地盘的主人";
  if (Array.isArray(规则) && 规则.length > 0) return 规则.join("、");
  return "谁都";
}

function 造理由(键, 动作, 规则, 相对, 目标) {
  if (键 === "个人层/") {
    return "个人层只有复盘能碰";
  }
  if (键 === "共享/主人画像.md") {
    return "共享/主人画像.md 只有脑壳和复盘能改，你可以写 共享/主人画像-参考.md";
  }
  if (键 === "共享/长期记忆.md") {
    return "共享/长期记忆.md 只有脑壳能改";
  }
  if (键 === "宪法/") {
    return "宪法只有主人能改";
  }
  if (键 === "共享/区域/" && 动作 === "写") {
    return `共享/区域/${目标 ?? "别人的"}文件是${目标 ?? "别的板块"}的地盘，别的板块只能发请求，不能直接写`;
  }
  if (键 === "板块/" && 动作 === "写") {
    return "别的板块的地盘只能发请求，不能直接写";
  }
  if (动作 === "写") {
    return `${相对} 只有${谁们(规则)}能写`;
  }
  return `${相对} 只有${谁们(规则)}能读`;
}

/**
 * 建一个权限检查函数。
 * 返回 {放行: true} 或 {放行: false, 理由}。
 */
export function 建权限检查({ 根, 权限表 = 默认权限 } = {}) {
  if (!根) throw new Error("共享层权限检查需要项目根");
  const 真根 = 尽量真实(根);

  /** 查一个绝对路径。不在项目里、或表里没列到 → 放行。 */
  function 查路径(绝对路径, 动作, 板块) {
    const 相对 = 转项目相对(真根, 尽量真实(绝对路径));
    if (相对 === null) return { 放行: true };

    const 条目 = 找权限条目(权限表, 相对);
    if (!条目) return { 放行: true };

    const 目标 = 目标板块(相对);
    const 规则 = 条目.值[动作];
    if (允许吗(规则, 板块, 目标)) return { 放行: true };
    return { 放行: false, 理由: 造理由(条目.键, 动作, 规则, 相对, 目标) };
  }

  function 检查(参数 = {}) {
    const 工具名 = String(参数.工具名 ?? "");
    // 没传工具名是调用方的异常状态，跟注册表无关，一定能判：拒。
    // 正常调用（发动机那条路）工具名一定非空，走不到这行。
    if (!工具名.trim()) return { 放行: false, 理由: "没传工具名，权限检查拒绝" };
    const 板块 = 规整板块名(参数.名字);
    const 原始参数 =
      参数.参数 && typeof 参数.参数 === "object" && !Array.isArray(参数.参数) ? 参数.参数 : {};
    const 工作目录 =
      typeof 参数.工作目录 === "string" && 参数.工作目录.trim()
        ? path.isAbsolute(参数.工作目录)
          ? path.normalize(参数.工作目录)
          : path.resolve(根, 参数.工作目录)
        : 根;

    if (工具名 === "read" || 工具名 === "grep" || 工具名 === "find" || 工具名 === "ls") {
      const 给的路径 = 原始参数.path;
      if (typeof 给的路径 !== "string" || !给的路径.trim()) {
        return 查路径(工作目录, "读", 板块);
      }
      return 查路径(解析路径(给的路径, 工作目录), "读", 板块);
    }

    if (工具名 === "write" || 工具名 === "edit") {
      const 给的路径 = 原始参数.path;
      if (typeof 给的路径 !== "string" || !给的路径.trim()) {
        return { 放行: false, 理由: "参数不完整，权限检查拒绝" };
      }
      return 查路径(解析路径(给的路径, 工作目录), "写", 板块);
    }

    if (工具名 === "bash") {
      const 命令 = typeof 原始参数.command === "string" ? 原始参数.command : "";
      if (!命令.trim()) return { 放行: false, 理由: "参数不完整，权限检查拒绝" };

      const 起点 = 查路径(工作目录, "读", 板块);
      if (起点.放行 === false) return 起点;

      const { 读, 写 } = 认命令里的路径(命令, 工作目录);
      for (const 路径 of 读) {
        const 结果 = 查路径(路径, "读", 板块);
        if (结果.放行 === false) return 结果;
      }
      for (const 路径 of 写) {
        const 结果 = 查路径(路径, "写", 板块);
        if (结果.放行 === false) return 结果;
      }
      return { 放行: true };
    }

    // 别的工具（包括插件登记的工具）不在这张表管；硬底线和快照照样会过。
    return { 放行: true };
  }

  return { 检查, 查路径 };
}

// ---------- 共享层的空模板 ----------

const 模板 = {
  "主人画像.md": `这份文件回答：主人想成为一个什么样的人、喜欢怎么被对待、现在最在意什么。

# 主人画像（权威版）

> 只有脑壳和复盘能改；拿不准的先问主人。
`,
  "主人画像-参考.md": `这份文件回答：各板块看到的主人，可以随时补充，但不是权威版本。

# 主人画像（参考版）

> 谁都能写；和权威版冲突时，以 共享/主人画像.md 为准。
`,
  "通知板.md": `这份文件回答：最近发生了什么，最新的一条写在最上面。

# 通知板

`,
  "待办板.md": `这份文件回答：全局还有哪些事要做；同一件事只许占一行。

# 待办板

`,
  "最近定了什么.md": `这份文件回答：开会定下来的采纳项，谁去做、什么时候回来查。

# 最近定了什么

`,
  "能力更新记录.md": `这份文件回答：叹生这周长了什么新本事。

# 能力更新记录

`,
};

function 列板块文件夹(根) {
  const 板块根 = path.join(根, "板块");
  let 项们;
  try {
    项们 = fs.readdirSync(板块根, { withFileTypes: true });
  } catch {
    return [];
  }
  return 项们
    .filter(
      (项) =>
        项.isDirectory() &&
        项.name !== "_归档" &&
        !项.name.startsWith("_") &&
        !项.name.startsWith("."),
    )
    .map((项) => 项.name)
    .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

function 造总索引(根, 板块们) {
  const 行 = [
    "这份文件回答：东西都在哪（这里只放指针，不放内容）。",
    "",
    "# 总索引",
    "",
    "## 板块",
  ];
  let 有板块 = false;
  for (const 名字 of 板块们) {
    for (const 文件 of ["名片.md", "记忆/私有记忆.md", "技能/"]) {
      const 相对 = `板块/${名字}/${文件}`;
      if (fs.existsSync(path.join(根, 相对))) {
        行.push(`- \`${相对}\``);
        有板块 = true;
      }
    }
  }
  if (!有板块) 行.push("- （还没有板块）");

  行.push("", "## 共享层");
  // 只列真在的东西：刚克隆下来还没跑过、或者故意没进库的运行文件，不写成死条目。
  for (const 相对 of [
    "共享/项目清单.json",
    "共享/总索引.md",
    "共享/通知板.md",
    "共享/待办板.md",
    "共享/最近定了什么.md",
    "共享/能力更新记录.md",
    "共享/区域",
    "共享/台账",
  ]) {
    const 是目录 = 相对.endsWith("区域") || 相对.endsWith("台账");
    if (fs.existsSync(path.join(根, 相对))) 行.push(`- \`${相对}${是目录 ? "/" : ""}\``);
  }
  行.push(
    "",
    "## 个人层",
    "- 只有复盘能看，这里不放指针。",
    "",
    "## 项目",
    "- 项目归谁、项目记忆在哪，只写在 `共享/项目清单.json`。",
    "",
  );
  return 行.join("\n");
}

/**
 * 启动时把共享层缺的文件补上，已有的一个字都不动。
 * 返回这次新建了哪些（相对项目根）。
 */
export function 确保共享层(根) {
  const 共享 = path.join(根, "共享");
  const 新建 = [];

  function 缺就写(相对, 内容) {
    const 位置 = path.join(根, 相对);
    if (fs.existsSync(位置)) return;
    写文本(位置, 内容);
    新建.push(相对);
  }

  缺就写("共享/项目清单.json", `${JSON.stringify({ 项目: {} }, null, 2)}\n`);
  缺就写("共享/体检快照.json", "{}\n");

  for (const [文件名, 内容] of Object.entries(模板)) {
    缺就写(`共享/${文件名}`, 内容);
  }

  for (const 名字 of 列板块文件夹(根)) {
    缺就写(
      `共享/区域/${名字}.md`,
      `这份文件回答：${名字}对外公开的现状和跨板块结论。

# ${名字}的区域

> 只有${名字}能写，别的板块只能读。
`,
    );
  }

  const 台账 = path.join(共享, "台账");
  fs.mkdirSync(台账, { recursive: true });
  const 台账占位 = path.join(台账, ".gitkeep");
  if (!fs.existsSync(台账占位)) {
    写文本(台账占位, "");
    新建.push("共享/台账/.gitkeep");
  }

  // 个人层不进 git，所以不放 .gitkeep；启动时没有就建。
  fs.mkdirSync(path.join(根, "个人层"), { recursive: true });

  // 总索引最后建，这样里面列的板块文件都已经在了。
  缺就写("共享/总索引.md", 造总索引(根, 列板块文件夹(根)));

  return { 新建 };
}

// ---------- 体检：项目归属只认一份 ----------

function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return undefined;
  }
}

function 取板块名字(板块目录) {
  const 配置 = 读json(path.join(板块目录, "配置.json"));
  if (配置 && typeof 配置 === "object" && typeof 配置.名字 === "string" && 配置.名字.trim()) {
    return 配置.名字.trim();
  }
  return path.basename(板块目录);
}

/** 从 Markdown 某一节里取「项目 → 归谁」的声明。 */
export function 读项目声明(文本, 默认归属) {
  const 结果 = [];
  if (typeof 文本 !== "string") return 结果;

  const 行们 = 文本.split(/\r?\n/);
  let 在项目节 = false;
  let 级别 = 0;

  for (const 行 of 行们) {
    const 标题 = /^(#{1,6})\s+(.*?)\s*$/.exec(行);
    if (标题) {
      在项目节 = /负责的项目|项目/.test(标题[2]);
      级别 = 标题[1].length;
      continue;
    }
    if (!在项目节) continue;
    const 项目行 = /^\s*[-*+]\s+(.*)$/.exec(行);
    if (!项目行) continue;

    let 内容 = 项目行[1].trim();
    if (!内容 || /^[（(]/.test(内容) || /还没有|只写在|不放指针/.test(内容)) continue;

    let 归谁 = 默认归属;
    const 冒号归 = /^(.+?)\s*[：:]\s*归\s*([^\s，,；;、]+)/.exec(内容);
    const 括号归 = /^(.+?)\s*[（(]\s*归\s*([^\s）)]+)\s*[）)]/.exec(内容);
    if (冒号归) {
      内容 = 冒号归[1].trim();
      归谁 = 冒号归[2].trim();
    } else if (括号归) {
      内容 = 括号归[1].trim();
      归谁 = 括号归[2].trim();
    }

    // 去掉项目名后面的补充说明，只留项目名；但别把正常括号全吃掉。
    内容 = 内容.replace(/\s*[（(].*?[）)]\s*$/, "").trim();
    if (!内容) continue;
    结果.push({ 项目: 内容, 归谁 });
  }

  return 结果;
}

function 取项目清单(根) {
  const 路径 = path.join(根, "共享", "项目清单.json");
  const 内容 = 读json(路径);
  if (内容 === undefined) {
    return { 问题: "共享/项目清单.json 不是合法 JSON" };
  }
  if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) {
    return { 问题: "共享/项目清单.json 不在或不是一个对象" };
  }
  const 项目 = 内容.项目;
  if (!项目 || typeof 项目 !== "object" || Array.isArray(项目)) {
    return { 问题: "共享/项目清单.json 里的「项目」得是一个对象" };
  }
  return { 项目 };
}

function 取归谁(项) {
  if (typeof 项 === "string" && 项.trim()) return 项.trim();
  if (项 && typeof 项 === "object" && typeof 项.归谁 === "string" && 项.归谁.trim()) {
    return 项.归谁.trim();
  }
  return null;
}

function 取记忆(项) {
  if (!项 || typeof 项 !== "object") return null;
  // 项目清单里这项叫「项目记忆」；老数据写成「记忆」，两种都认。
  for (const 键 of ["项目记忆", "记忆"]) {
    if (typeof 项[键] === "string" && 项[键].trim()) return 项[键].trim();
  }
  return null;
}

/** bin/check 的一项：项目归属对不上、总索引有死条目，都报出来。 */
export function 体检共享层({ 根 } = {}) {
  if (!根) throw new Error("共享层体检需要项目根");
  const 问题 = [];
  const 共享目录 = path.join(根, "共享");

  // 还没用共享层（连文件夹都没有）的地方不报，免得把只跑板块的临时测试弄红。
  if (!fs.existsSync(共享目录)) return 问题;

  const 清单结果 = 取项目清单(根);
  if (清单结果.问题) {
    问题.push({ 说明: 清单结果.问题 });
    return 问题;
  }
  const 项目清单 = 清单结果.项目;

  const 板块们 = 列板块文件夹(根).map((名字) => {
    const 目录 = path.join(根, "板块", 名字);
    return { 名字: 取板块名字(目录), 文件夹: 名字, 目录 };
  });
  const 板块名集合 = new Set(板块们.flatMap((项) => [项.名字, 项.文件夹]));

  // 清单里的归属必须是真的板块；项目记忆指了路径就要指得到。
  for (const [项目名, 项] of Object.entries(项目清单)) {
    const 归谁 = 取归谁(项);
    if (!归谁) {
      问题.push({ 说明: `项目清单里「${项目名}」没写归谁` });
    } else if (!板块名集合.has(归谁)) {
      问题.push({ 说明: `项目清单里「${项目名}」归「${归谁}」，但没有这个板块` });
    }
    const 记忆 = 取记忆(项);
    if (记忆) {
      const 相对 = 记忆.split(path.sep).join("/");
      if (!fs.existsSync(path.resolve(根, 相对))) {
        问题.push({ 说明: `项目「${项目名}」的项目记忆指不到：${相对}` });
      }
    }
  }

  // 名片里写了项目归属，就要跟清单一致。
  for (const 板块 of 板块们) {
    const 文本 = 读文本(path.join(板块.目录, "名片.md")) ?? "";
    for (const 声明 of 读项目声明(文本, 板块.名字)) {
      const 清单项 = 项目清单[声明.项目];
      if (清单项 === undefined) {
        问题.push({
          说明: `名片里写了项目「${声明.项目}」，但 共享/项目清单.json 里没有；项目归属只写在清单里`,
        });
        continue;
      }
      const 清单归谁 = 取归谁(清单项);
      if (清单归谁 && 清单归谁 !== 声明.归谁) {
        问题.push({
          说明: `名片里说「${声明.项目}」归「${声明.归谁}」，项目清单里写的是「${清单归谁}」`,
        });
      }
    }
  }

  // 总索引：项目归属一致，所有反引号路径都指得到。
  const 索引路径 = path.join(共享目录, "总索引.md");
  const 索引 = 读文本(索引路径);
  if (索引 === null) {
    问题.push({ 说明: "共享/总索引.md 不在" });
  } else {
    for (const 声明 of 读项目声明(索引, null)) {
      const 清单项 = 项目清单[声明.项目];
      if (清单项 === undefined) {
        问题.push({
          说明: `总索引里写了项目「${声明.项目}」，但 共享/项目清单.json 里没有`,
        });
        continue;
      }
      const 清单归谁 = 取归谁(清单项);
      if (清单归谁 && 声明.归谁 && 清单归谁 !== 声明.归谁) {
        问题.push({
          说明: `总索引里说「${声明.项目}」归「${声明.归谁}」，项目清单里写的是「${清单归谁}」`,
        });
      }
    }

    const 指针们 = [...索引.matchAll(/`([^`\n]+)`/g)]
      .map((匹配) => 匹配[1].trim())
      .filter((项) => 项 && !项.includes("://") && !/[<>*…]/.test(项));
    for (const 指针 of 指针们) {
      const 相对 = 指针.split("\\").join("/");
      if (!fs.existsSync(path.resolve(根, 相对))) {
        问题.push({ 说明: `总索引里是死条目：\`${指针}\` 指不到真文件` });
      }
    }
  }

  return 问题;
}
