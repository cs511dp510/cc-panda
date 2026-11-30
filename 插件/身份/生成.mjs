// 身份卡和板块画像：纯函数。
// 输入一个板块文件夹 + 外面传进来的信息（装了哪些插件、对话编号），输出文本。
// 不取能力、不写文件、不写当前时间；同样的输入必须生成一模一样的内容，体检才不会误报。
import fs from "node:fs";
import path from "node:path";

export const 生成标记 = "程序生成，手改无效";
export const 身份卡文件名 = "身份卡.md";
export const 板块画像文件名 = "板块画像.md";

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

/** 读板块的配置.json；没有或坏了就当空配置，生成时用兜底文字。 */
export function 读配置(板块目录) {
  const 配置 = 读json(path.join(板块目录, "配置.json"));
  if (!配置 || typeof 配置 !== "object" || Array.isArray(配置)) return {};
  return 配置;
}

/** 板块叫什么：配置里写了就用配置的，没写就用文件夹名。 */
export function 取板块名字(板块目录, 配置 = 读配置(板块目录)) {
  if (typeof 配置.名字 === "string" && 配置.名字.trim()) return 配置.名字.trim();
  return path.basename(板块目录);
}

function 模型文本(配置) {
  const 模型 = 配置.模型;
  if (模型 === null) return "默认模型（config/本机.json）";
  if (typeof 模型 === "string" && 模型.trim()) return 模型.trim();
  if (模型 && typeof 模型 === "object" && !Array.isArray(模型)) {
    const 提供方 = typeof 模型.提供方 === "string" ? 模型.提供方.trim() : "";
    const 型号 = typeof 模型.型号 === "string" ? 模型.型号.trim() : "";
    if (提供方 && 型号) return `${提供方} / ${型号}`;
    if (提供方 || 型号) return 提供方 || 型号;
  }
  return "没写";
}

/** 从总宪法头部读版本号；没写或读不出来就是「没写」。 */
export function 读总宪法版本(根) {
  const 文本 = 读文本(path.join(根, "宪法", "总宪法.md"));
  if (文本 === null) return "没写";
  const 匹配 = /^版本\s*[:：]\s*(\d+)\s*$/m.exec(文本);
  return 匹配 ? Number(匹配[1]) : "没写";
}

function 版本文本(版本) {
  if (typeof 版本 === "number" && Number.isInteger(版本)) return `第 ${版本} 版`;
  if (typeof 版本 === "string" && 版本.trim()) return 版本.trim();
  return "没写";
}

/** 读 .对话.json 里的对话编号；兼容直接写字符串和写成对象两种。 */
export function 读对话编号(板块目录) {
  const 内容 = 读json(path.join(板块目录, ".对话.json"));
  if (typeof 内容 === "string" && 内容.trim()) return 内容.trim();
  if (内容 && typeof 内容 === "object" && !Array.isArray(内容)) {
    for (const 键 of ["对话编号", "编号"]) {
      if (typeof 内容[键] === "string" && 内容[键].trim()) return 内容[键].trim();
    }
  }
  return null;
}

function 规整一个插件(项) {
  if (typeof 项 === "string" && 项.trim()) return { 名字: 项.trim(), 类型: "未知" };
  if (项 && typeof 项 === "object" && typeof 项.名字 === "string" && 项.名字.trim()) {
    return {
      名字: 项.名字.trim(),
      类型: typeof 项.类型 === "string" && 项.类型.trim() ? 项.类型.trim() : "未知",
    };
  }
  return null;
}

function 规整列表(列表) {
  if (!Array.isArray(列表)) return [];
  const 见过 = new Set();
  const 结果 = [];
  for (const 项 of 列表) {
    const 规整 = 规整一个插件(项);
    if (!规整) continue;
    const 键 = `${规整.类型}\u0000${规整.名字}`;
    if (见过.has(键)) continue;
    见过.add(键);
    结果.push(规整);
  }
  return 结果.sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
}

/**
 * 把外面传进来的插件信息分成公共 / 专属。
 * 支持三种写法（可以混用）：
 *   - 插件清单: [{名字, 类型}, "命令行"]
 *   - 公共插件: ["发动机"]
 *   - 专属插件: ["写代码"]
 * 没传清单和专属插件时，专属从板块配置.json 的「专属插件」读。
 */
export function 分插件(信息 = {}, 配置 = {}) {
  const 清单给了 = Array.isArray(信息.插件清单);
  let 公共 = [];
  let 专属 = [];

  if (清单给了) {
    for (const 项 of 规整列表(信息.插件清单)) {
      if (项.类型 === "专属") 专属.push(项);
      else if (项.类型 !== "底座") 公共.push({ ...项, 类型: "公共" });
    }
  }

  if (Array.isArray(信息.公共插件)) {
    公共 = 规整列表(信息.公共插件).map((项) => ({ ...项, 类型: "公共" }));
  }

  if (Array.isArray(信息.专属插件)) {
    专属 = 规整列表(信息.专属插件).map((项) => ({ ...项, 类型: "专属" }));
  } else if (!清单给了 && Array.isArray(配置.专属插件)) {
    专属 = 规整列表(配置.专属插件).map((项) => ({ ...项, 类型: "专属" }));
  } else if (清单给了 && Array.isArray(配置.专属插件)) {
    // 清单里是整个叹生装了的插件；专属的只算这个板块配置里写了的，不然别的板块的专属插件也会算到它头上。
    const 要的 = new Set(规整列表(配置.专属插件).map((项) => 项.名字));
    专属 = 专属.filter((项) => 要的.has(项.名字));
  }

  return {
    公共: 规整列表(公共),
    专属: 规整列表(专属),
  };
}

function 插件名字们(列表) {
  if (列表.length === 0) return "（没有）";
  return 列表.map((项) => 项.名字).join("、");
}

/** 生成身份卡文本。信息：{总宪法版本, 对话编号, 插件清单, 公共插件, 专属插件}。 */
export function 生成身份卡(板块目录, 信息 = {}) {
  const 配置 = 读配置(板块目录);
  const 名字 = 取板块名字(板块目录, 配置);
  const 板块根 = path.dirname(板块目录);
  const 根 = path.dirname(板块根);
  const 版本 = 信息.总宪法版本 ?? 读总宪法版本(根);
  const 对话 = 信息.对话编号 === undefined ? 读对话编号(板块目录) : 信息.对话编号;
  const 插件 = 分插件(信息, 配置);

  return [
    生成标记,
    "",
    "# 身份卡",
    "",
    `- 名字：${名字}`,
    `- 模型：${模型文本(配置)}`,
    `- 总宪法版本：${版本文本(版本)}`,
    `- 常驻对话：${typeof 对话 === "string" && 对话.trim() ? 对话.trim() : "还没有常驻对话"}`,
    `- 公共插件：${插件名字们(插件.公共)}`,
    `- 专属插件：${插件名字们(插件.专属)}`,
    "",
  ].join("\n");
}

/** 递归列 技能/ 下的文件，忽略隐藏文件；用相对板块文件夹的路径。 */
export function 列技能(板块目录) {
  const 技能根 = path.join(板块目录, "技能");
  const 结果 = [];

  function 走(目录, 相对) {
    let 项们;
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      return;
    }
    for (const 项 of 项们) {
      if (项.name.startsWith(".")) continue;
      const 子相对 = 相对 ? `${相对}/${项.name}` : 项.name;
      if (项.isDirectory()) 走(path.join(目录, 项.name), 子相对);
      else if (项.isFile()) 结果.push(`技能/${子相对}`);
    }
  }

  走(技能根, "");
  return 结果.sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

/** 本事：配置里写了「本事」就用配置的，否则读名片里「擅长什么」那节。 */
export function 读本事(板块目录, 配置 = 读配置(板块目录)) {
  if (Array.isArray(配置.本事)) {
    return 配置.本事
      .filter((项) => typeof 项 === "string" && 项.trim())
      .map((项) => 项.trim());
  }

  const 文本 = 读文本(path.join(板块目录, "名片.md"));
  if (文本 === null) return [];

  const 结果 = [];
  let 在擅长 = false;
  for (const 行 of 文本.split(/\r?\n/)) {
    const 标题 = /^#{1,6}\s+(.+?)\s*$/.exec(行);
    if (标题) {
      在擅长 = 标题[1].includes("擅长");
      continue;
    }
    if (!在擅长) continue;
    const 内容 = 行.replace(/^\s*[-*+]\s*/, "").trim();
    if (内容) 结果.push(内容);
  }
  return 结果;
}

/** 读板块当前页面配置：先看 板块/<名字>/页面.json，没有就看 界面/面板/_默认页面/。 */
export function 读页面配置(板块目录) {
  const 根 = path.dirname(path.dirname(板块目录));
  const 文件夹 = path.basename(板块目录);
  const 名字 = 取板块名字(板块目录);
  const 候选 = [
    path.join(板块目录, "页面.json"),
    path.join(根, "界面", "面板", "_默认页面", `${文件夹}.json`),
    path.join(根, "界面", "面板", "_默认页面", `${名字}.json`),
    path.join(根, "界面", "面板", "_默认页面", 文件夹, "页面.json"),
    path.join(根, "界面", "面板", "_默认页面", 名字, "页面.json"),
  ];
  for (const 文件 of 候选) {
    const 页面 = 读json(文件);
    if (页面 && typeof 页面 === "object" && !Array.isArray(页面)) return { 页面, 文件 };
  }
  return { 页面: null, 文件: null };
}

/** 生成板块画像文本。信息里的「项目」是可选的，04 接项目清单时再传进来。 */
export function 生成板块画像(板块目录, 信息 = {}) {
  const 配置 = 读配置(板块目录);
  const 技能 = 列技能(板块目录);
  const 本事 = 读本事(板块目录, 配置);
  const 项目 = Array.isArray(信息.项目)
    ? 信息.项目.filter((项) => typeof 项 === "string" && 项.trim()).map((项) => 项.trim())
    : [];

  const 行 = [生成标记, "", "# 板块画像", "", `## 技能（${技能.length} 个）`];
  if (技能.length === 0) 行.push("- （还没有技能）");
  else 行.push(...技能.map((项) => `- ${项}`));

  行.push("", "## 负责的项目");
  if (项目.length > 0) 行.push(...项目.map((项) => `- ${项}`));

  行.push("", "## 本事");
  if (本事.length === 0) 行.push("- （还没写）");
  else 行.push(...本事.map((项) => `- ${项}`));

  行.push("", "## 在界面上怎么摆");
  const { 页面 } = 读页面配置(板块目录);
  const 面板们 = Array.isArray(页面?.面板) ? 页面.面板.filter((项) => 项 && typeof 项 === "object") : [];
  if (!页面) {
    行.push("- 还没配页面，第一次打开会用界面的默认摆法。");
  } else if (面板们.length === 0) {
    行.push("- 页面里有 0 块面板。");
  } else {
    行.push(`- 共 ${面板们.length} 块面板：`);
    for (const 面板 of 面板们) {
      const 标题 =
        typeof 面板.标题 === "string" && 面板.标题.trim() ? 面板.标题.trim() : "";
      const 类型 = typeof 面板.类型 === "string" && 面板.类型.trim() ? 面板.类型.trim() : "没写类型";
      行.push(`- ${标题 ? `${标题}（${类型}）` : 类型}`);
    }
  }

  行.push("");
  return 行.join("\n");
}

/** 生成一个板块的两份文本。 */
export function 生成全部(板块目录, 信息 = {}) {
  return {
    身份卡: 生成身份卡(板块目录, 信息),
    板块画像: 生成板块画像(板块目录, 信息),
  };
}

/** 列 板块/ 下的板块文件夹；跳过 _归档 和隐藏文件夹。没有 板块/ 就返回空数组。 */
export function 找板块(根) {
  const 板块根 = path.join(根, "板块");
  let 项们;
  try {
    项们 = fs.readdirSync(板块根, { withFileTypes: true });
  } catch {
    return [];
  }
  return 项们
    .filter((项) => 项.isDirectory() && !项.name.startsWith("_") && !项.name.startsWith("."))
    .map((项) => path.join(板块根, 项.name))
    .sort((甲, 乙) => path.basename(甲).localeCompare(path.basename(乙), "zh"));
}

/** 列项目里所有「公共」插件；给 bin/check 生成身份卡用。 */
export function 列出公共插件(代码根) {
  const 插件根 = path.join(代码根, "插件");
  let 项们;
  try {
    项们 = fs.readdirSync(插件根, { withFileTypes: true });
  } catch {
    return [];
  }
  const 结果 = [];
  for (const 项 of 项们) {
    if (!项.isDirectory()) continue;
    const 信息 = 读json(path.join(插件根, 项.name, "plugin.json"));
    if (!信息 || typeof 信息 !== "object" || 信息.类型 !== "公共") continue;
    // 默认关的插件不会被装，身份卡里也不该写它。
    if (信息.默认开 === false) continue;
    const 名字 = typeof 信息.名字 === "string" && 信息.名字.trim() ? 信息.名字.trim() : 项.name;
    结果.push({ 名字, 类型: "公共" });
  }
  return 结果.sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
}

/** 从板块配置里取「专属插件」，给 bin/check 生成身份卡用。 */
export function 列出配置专属插件(配置) {
  if (!Array.isArray(配置?.专属插件)) return [];
  return 规整列表(配置.专属插件).map((项) => ({ ...项, 类型: "专属" }));
}

/** 两份文本的差异，最多报三处；给「手改过」的报错附上。 */
export function 差异(实际, 期望) {
  if (实际 === 期望) return "";
  const 现在 = 实际.split(/\r?\n/);
  const 应该 = 期望.split(/\r?\n/);
  const 行数 = Math.max(现在.length, 应该.length);
  const 结果 = [];
  let 已报 = 0;

  for (let 序 = 0; 序 < 行数; 序++) {
    if (现在[序] === 应该[序]) continue;
    结果.push(`第 ${序 + 1} 行不一样：`);
    结果.push(`  现在：${现在[序] ?? "（没有这一行）"}`);
    结果.push(`  应该：${应该[序] ?? "（没有这一行）"}`);
    已报 += 1;
    if (已报 >= 3) {
      if (序 + 1 < 行数) 结果.push("……后面还有不一样的地方");
      break;
    }
  }
  return 结果.join("\n");
}
