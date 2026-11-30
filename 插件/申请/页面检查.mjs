// 页面配置检查：板块申请改页面时，先按界面的规矩查一遍，不合格就退回。
// 只做检查，不碰文件；写页面仍然走 页面.存（它负责快照和事件）。
import fs from "node:fs";
import path from "node:path";

export function 是对象(东西) {
  return Boolean(东西) && typeof 东西 === "object" && !Array.isArray(东西);
}

function 正整数(值) {
  return Number.isInteger(值) && 值 > 0;
}

/** 列 界面/面板/ 下的面板类型；只要有 面板.json 就算装了。 */
export function 列已装面板(根) {
  const 目录 = path.join(根, "界面", "面板");
  let 项们 = [];
  try {
    项们 = fs.readdirSync(目录, { withFileTypes: true });
  } catch {
    return [];
  }
  return 项们
    .filter((项) => 项.isDirectory() && !项.name.startsWith(".") && !项.name.startsWith("_"))
    .filter((项) => fs.existsSync(path.join(目录, 项.name, "面板.json")))
    .map((项) => 项.name)
    .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

function 取标题(面板) {
  return typeof 面板?.标题 === "string" && 面板.标题.trim() ? 面板.标题.trim() : null;
}

function 位置文字(位置) {
  return Array.isArray(位置) ? 位置.join("，") : "（没写位置）";
}

/**
 * 检查一份页面配置。
 * 板块：申请的人是谁；传了就只能改这个板块自己的页面。
 * 已装面板：面板类型名单；不传就现扫 界面/面板/。
 */
export function 检查页面({ 根, 页面, 板块, 已装面板 } = {}) {
  const 问题 = [];
  if (!是对象(页面)) {
    return { 合格: false, 问题: ["页面配置得是一个 JSON 对象"] };
  }

  const 装了 = Array.isArray(已装面板) ? new Set(已装面板) : new Set(列已装面板(根));
  const 列数 = 页面.列数 === undefined ? 12 : 页面.列数;
  if (!正整数(列数)) 问题.push("「列数」得是正整数");

  if (页面.名字 !== undefined) {
    if (typeof 页面.名字 !== "string" || !页面.名字.trim()) {
      问题.push("「名字」得是非空字符串");
    } else if (板块 && 页面.名字.trim() !== 板块) {
      问题.push(`只能改自己的页面：申请的是「${板块}」，页面名字写的是「${页面.名字.trim()}」`);
    }
  }

  if (页面.AI !== undefined) {
    if (!是对象(页面.AI)) {
      问题.push("「AI」得是一个对象");
    } else {
      if (typeof 页面.AI.口子 !== "string" || !页面.AI.口子.trim()) {
        问题.push("「AI.口子」得是非空字符串");
      }
      if (页面.AI.板块 !== undefined) {
        if (typeof 页面.AI.板块 !== "string" || !页面.AI.板块.trim()) {
          问题.push("「AI.板块」得是非空字符串");
        } else if (板块 && 页面.AI.板块.trim() !== 板块) {
          问题.push(`只能改自己的页面：AI 板块写的是「${页面.AI.板块.trim()}」`);
        }
      }
    }
  }

  if (!Array.isArray(页面.面板)) {
    问题.push("「面板」得是一个数组");
    return { 合格: false, 问题 };
  }

  const 编号们 = new Set();
  页面.面板.forEach((面板, 序) => {
    const 第几块 = `第 ${序 + 1} 块面板`;
    if (!是对象(面板)) {
      问题.push(`${第几块}不是一个对象`);
      return;
    }

    const 编号 = typeof 面板.编号 === "string" ? 面板.编号.trim() : "";
    if (!编号) 问题.push(`${第几块}没写「编号」`);
    else if (编号们.has(编号)) 问题.push(`「编号」重了：${编号}`);
    else 编号们.add(编号);

    const 类型 = typeof 面板.类型 === "string" ? 面板.类型.trim() : "";
    if (!类型) {
      问题.push(`${第几块}没写「类型」`);
    } else if (!装了.has(类型)) {
      问题.push(`${第几块}用的面板没装：${类型}`);
    }

    if (面板.标题 !== undefined && typeof 面板.标题 !== "string") {
      问题.push(`${第几块}的「标题」得是字符串`);
    }

    const 位置 = 面板.位置;
    if (!Array.isArray(位置) || 位置.length !== 4) {
      问题.push(`${第几块}的「位置」要写成 [列, 行, 宽, 高]`);
    } else if (!位置.every(正整数)) {
      问题.push(`${第几块}的「位置」四个数都得是正整数`);
    } else {
      const [列, 行, 宽, 高] = 位置;
      if (正整数(列数) && 列 + 宽 - 1 > 列数) {
        问题.push(`${第几块}横向越界：第 ${列} 列起、宽 ${宽}，超过 ${列数} 列`);
      }
      if (行 + 高 - 1 > 8) {
        问题.push(`${第几块}纵向越界：第 ${行} 行起、高 ${高}，超过 8 行`);
      }
    }

    if (面板.设置 !== undefined && !是对象(面板.设置)) {
      问题.push(`${第几块}的「设置」得是一个对象`);
    }
  });

  return { 合格: 问题.length === 0, 问题 };
}

function 面板表(页面) {
  const 表 = new Map();
  if (!是对象(页面) || !Array.isArray(页面.面板)) return 表;
  for (const 面板 of 页面.面板) {
    if (!是对象(面板)) continue;
    const 编号 = typeof 面板.编号 === "string" && 面板.编号.trim()
      ? 面板.编号.trim()
      : `${String(面板.类型 ?? "面板")}-${表.size + 1}`;
    表.set(编号, 面板);
  }
  return 表;
}

function 开新页时叫什么(面板) {
  return 取标题(面板) ?? String(面板?.类型 ?? "面板");
}

/** 给主人看的新旧对比；只写变了的地方，没变的不啰嗦。 */
export function 写页面差异(旧页面, 新页面) {
  const 旧表 = 面板表(旧页面);
  const 新表 = 面板表(新页面);
  const 行们 = [];
  const 旧数 = 旧表.size;
  const 新数 = 新表.size;
  if (旧数 === 0) 行们.push("原来没有页面配置，界面上用的是默认摆法");
  else 行们.push(`面板：${旧数} 块 → ${新数} 块`);

  for (const [编号, 面板] of 新表) {
    const 旧 = 旧表.get(编号);
    if (!旧) {
      行们.push(`加：${编号}（${String(面板.类型 ?? "面板")}，${位置文字(面板.位置)}）`);
      continue;
    }
    if (旧.类型 !== 面板.类型) {
      行们.push(`换：${编号} 从 ${String(旧.类型 ?? "空")} 换成 ${String(面板.类型 ?? "空")}`);
    }
    if (取标题(旧) !== 取标题(面板)) {
      行们.push(`改：${编号} 标题「${开新页时叫什么(旧)}」→「${开新页时叫什么(面板)}」`);
    }
    if (位置文字(旧.位置) !== 位置文字(面板.位置)) {
      行们.push(`挪：${编号} ${位置文字(旧.位置)} → ${位置文字(面板.位置)}`);
    }
  }

  for (const 编号 of 旧表.keys()) {
    if (!新表.has(编号)) 行们.push(`去：${编号}（${String(旧表.get(编号)?.类型 ?? "面板")}）`);
  }

  if (行们.length === 1 && 行们[0].startsWith("面板：") && 旧数 === 新数) {
    行们.push("面板和位置都没变");
  }
  return 行们.join("\n");
}
