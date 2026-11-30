// 总宪法校验：版本号、该有的节、内容指纹。
// 只读文件、算指纹；登记文件放 data/插件/宪法/指纹.json，版本 → 指纹。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * 需求文档第五节「宪法」里能找到的节名。
 * 总宪法是空骨架，主人往里写条款时不改节名；节名要加减，得主人点头。
 */
export const 该有的节 = [
  "总宪法与板块宪法",
  "每条规矩注明来源",
  "板块宪法只写违反过一次的教训",
  "什么算改规矩",
  "规矩尽量变成会失败的检查",
  "自动注入",
];

export function 总宪法路径(根) {
  return path.join(根, "宪法", "总宪法.md");
}

export function 登记路径(根) {
  return path.join(根, "data", "插件", "宪法", "指纹.json");
}

/** 从总宪法正文里读版本号和节标题。读不出来就给 null / 空数组，不猜。 */
export function 解析总宪法(文本) {
  const 版本匹配 = /^版本\s*[:：]\s*(\d+)\s*$/m.exec(文本);
  const 版本 = 版本匹配 ? Number(版本匹配[1]) : null;
  const 节 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    const 匹配 = /^##\s+(.+?)\s*$/.exec(行);
    if (匹配) 节.push(匹配[1].trim());
  }
  return { 版本, 节 };
}

/** 内容指纹：整份文件的 sha256。改一个字节都会变。 */
export function 算指纹(文本) {
  return crypto.createHash("sha256").update(文本, "utf8").digest("hex");
}

/** 读登记表。文件不在就是空表；坏了就报出来，不偷偷覆盖。 */
export function 读登记(根) {
  const 路径 = 登记路径(根);
  if (!fs.existsSync(路径)) return { 表: {}, 问题: null, 路径 };
  try {
    const 表 = JSON.parse(fs.readFileSync(路径, "utf8"));
    if (!表 || typeof 表 !== "object" || Array.isArray(表)) {
      return { 表: {}, 问题: "总宪法指纹登记文件得是一个 JSON 对象", 路径 };
    }
    return { 表, 问题: null, 路径 };
  } catch (错误) {
    return {
      表: {},
      问题: `总宪法指纹登记文件不是合法 JSON：${错误?.message ?? 错误}`,
      路径,
    };
  }
}

/** 写登记表：版本从小到大排，方便人看。 */
export function 写登记(根, 表) {
  const 路径 = 登记路径(根);
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  const 排好 = {};
  for (const 键 of Object.keys(表).sort((甲, 乙) => {
    const 甲数 = Number(甲);
    const 乙数 = Number(乙);
    if (Number.isInteger(甲数) && Number.isInteger(乙数) && 甲数 !== 乙数) return 甲数 - 乙数;
    return 甲.localeCompare(乙, "zh");
  })) {
    排好[键] = 表[键];
  }
  fs.writeFileSync(路径, JSON.stringify(排好, null, 2) + "\n", "utf8");
  return 路径;
}

/**
 * 体检总宪法。
 * - 版本号在、该有的节都在、指纹跟登记一致。
 * - 版本号升了、登记里没有这个版本：自动登记（只有节都齐了才登记，不把坏宪法记成好的）。
 * - 版本号没变、内容变了：报「总宪法改过但没升版本」。
 * 返回 {问题, 版本, 已登记}。
 */
export function 体检总宪法({ 根, 自动登记 = true } = {}) {
  if (!根) throw new Error("体检总宪法需要项目根");

  const 问题 = [];
  const 路径 = 总宪法路径(根);
  if (!fs.existsSync(路径)) {
    return { 问题: ["找不到宪法/总宪法.md"], 版本: null, 已登记: false };
  }

  let 文本;
  try {
    文本 = fs.readFileSync(路径, "utf8");
  } catch (错误) {
    return {
      问题: [`总宪法读不了：${错误?.message ?? 错误}`],
      版本: null,
      已登记: false,
    };
  }

  const { 版本, 节 } = 解析总宪法(文本);
  if (版本 === null) {
    问题.push("总宪法里找不到版本号（要写成「版本: 1」）");
  }

  const 缺节 = 该有的节.filter((名) => !节.includes(名));
  for (const 名 of 缺节) {
    问题.push(`总宪法少了「${名}」这一节`);
  }

  const 登记 = 读登记(根);
  if (登记.问题) 问题.push(登记.问题);

  let 已登记 = false;
  if (版本 !== null && !登记.问题) {
    const 指纹 = 算指纹(文本);
    const 键 = String(版本);

    if (Object.hasOwn(登记.表, 键)) {
      if (登记.表[键] !== 指纹) {
        问题.push(`总宪法改过但没升版本（版本还是 ${版本}）`);
      }
    } else {
      const 更高版本 = Object.keys(登记.表)
        .map(Number)
        .filter((数) => Number.isInteger(数) && 数 > 版本);
      if (更高版本.length > 0) {
        问题.push(`总宪法版本退回去了（登记里已经有第 ${Math.max(...更高版本)} 版）`);
      } else if (缺节.length === 0 && 自动登记) {
        登记.表[键] = 指纹;
        写登记(根, 登记.表);
        已登记 = true;
      }
    }
  }

  return { 问题, 版本, 已登记 };
}
