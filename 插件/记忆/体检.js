// bin/check 的一项：
// 1. 看每个板块的记忆文件有没有超过红线。
// 2. 看「状态=完成」的项目有没有成果证据（任务 0065）。
//    这条默认是警告级：一上线就有 10 个项目没补，红了会堵死所有人。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 取节, 合红线, 字节数, 读默认红线 } from "./核心.mjs";

const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

function 是对象(值) {
  return 值 !== null && typeof 值 === "object" && !Array.isArray(值);
}

/** 「体检.完成要证据」/「体检.完成要证据级别」的取法。
 * 默认值在 插件/记忆/默认设置.json 的 体检 段；config/本机.json 覆盖顺序：
 * 体检 段 → 记忆 段里的同名项 → 顶层的「体检.xxx」点号键。 */
function 取体检设置(根) {
  const 默认 = 是对象(读json(path.join(本插件目录, "默认设置.json"))?.体检)
    ? 读json(path.join(本插件目录, "默认设置.json")).体检
    : {};
  const 配置 = 读json(path.join(根, "config", "本机.json")) ?? {};
  const 体检段 = 是对象(配置.体检) ? 配置.体检 : {};
  const 记忆段 = 是对象(配置.记忆) ? 配置.记忆 : {};
  const 取 = (键, 兜底) => {
    if (typeof 体检段[键] !== "undefined") return 体检段[键];
    if (typeof 记忆段[`体检.${键}`] !== "undefined") return 记忆段[`体检.${键}`];
    if (typeof 配置[`体检.${键}`] !== "undefined") return 配置[`体检.${键}`];
    if (typeof 默认[键] !== "undefined") return 默认[键];
    return 兜底;
  };
  const 开关 = 取("完成要证据", true) !== false;
  const 级别原 = String(取("完成要证据级别", "警告")).trim();
  const 级别 = 级别原 === "错误" ? "错误" : "警告";
  return { 开关, 级别 };
}

/** 「状态=完成」的项目必须带成果证据。返回 [{说明, 级别}]。 */
function 查完成要证据(根) {
  const { 开关, 级别 } = 取体检设置(根);
  if (!开关) return [];

  const 清单 = 读json(path.join(根, "共享", "项目清单.json"));
  if (!是对象(清单) || !是对象(清单.项目)) return []; // 还没有清单：不算问题

  const 问题 = [];
  const 报 = (说明) => 问题.push({ 说明, 级别 });

  for (const [名字, 项] of Object.entries(清单.项目)) {
    if (!是对象(项) || 项.状态 !== "完成") continue;
    const 相对 = String(项.项目记忆 ?? "").trim();
    if (!相对) {
      报(`项目「${名字}」状态是完成，但项目清单里没写「项目记忆」路径；补一份带「## 成果证据」的项目记忆`);
      continue;
    }
    const 文件 = path.join(根, 相对);
    let 文本;
    try {
      文本 = fs.readFileSync(文件, "utf8");
    } catch {
      报(`项目「${名字}」状态是完成，但项目记忆文件不存在：${相对}；补一份带「## 成果证据」的项目记忆`);
      continue;
    }
    const 证据 = 取节(文本, ["成果证据"]);
    if (!证据.trim()) {
      报(`项目「${名字}」状态是完成，但项目记忆 ${相对} 的「## 成果证据」是空的；把做出来的东西写进去`);
    }
  }

  return 问题;
}

function 列板块(根) {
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
        项.isDirectory() && 项.name !== "_归档" && !项.name.startsWith("_") && !项.name.startsWith("."),
    )
    .map((项) => path.join(板块根, 项.name))
    .sort((甲, 乙) => path.basename(甲).localeCompare(path.basename(乙), "zh"));
}

function 列项目记忆(目录) {
  let 项们;
  try {
    项们 = fs.readdirSync(目录, { withFileTypes: true });
  } catch {
    return [];
  }
  return 项们
    .filter((项) => 项.isFile() && 项.name.endsWith(".md") && !项.name.startsWith("."))
    .map((项) => path.join(目录, 项.name))
    .sort((甲, 乙) => path.basename(甲).localeCompare(path.basename(乙), "zh"));
}

export async function 体检({ 根 }) {
  const 配置 = 读json(path.join(根, "config", "本机.json")) ?? {};
  const 红线 = 合红线(配置, 读默认红线(本插件目录));
  const 问题 = [...查完成要证据(根)];

  for (const 板块目录 of 列板块(根)) {
    const 名字 = path.basename(板块目录);
    const 私有路径 = path.join(板块目录, "记忆", "私有记忆.md");
    let 私有 = null;
    try {
      私有 = fs.readFileSync(私有路径, "utf8");
    } catch {
      私有 = null;
    }

    if (私有 !== null) {
      const 字节 = 字节数(私有);
      // 0 = 不限（0069）：主人不要存储容量红线；想开就把它填回字节数。
      if (红线.私有记忆上限字节 > 0 && 字节 > 红线.私有记忆上限字节) {
        问题.push(
          `板块「${名字}」的 私有记忆.md 有 ${字节} 字节，超过 ${红线.私有记忆上限字节} 字节；先把旧的搬进 记忆/归档/`,
        );
      }
      const 交接 = 取节(私有, ["§〇 当前交接", "§〇", "当前交接"]);
      const 交接字节 = 字节数(交接);
      if (交接字节 > 红线.交接上限字节) {
        问题.push(
          `板块「${名字}」的 §〇 当前交接 有 ${交接字节} 字节，超过 ${红线.交接上限字节} 字节；请精简`,
        );
      }
    }

    for (const 文件 of 列项目记忆(path.join(板块目录, "记忆", "项目记忆"))) {
      const 字节 = 字节数(fs.readFileSync(文件, "utf8"));
      // 0 = 不限（0069）。
      if (红线.项目记忆上限字节 > 0 && 字节 > 红线.项目记忆上限字节) {
        问题.push(
          `板块「${名字}」的项目记忆 ${path.basename(文件)} 有 ${字节} 字节，超过 ${红线.项目记忆上限字节} 字节；先把旧的搬进 记忆/归档/`,
        );
      }
    }
  }

  return 问题;
}
