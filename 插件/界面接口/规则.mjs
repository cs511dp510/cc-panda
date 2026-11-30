// 界面接口的纯规则：哪些文件能读、按钮白名单怎么填参数。
// 单独放一份，自检可以直接测，不用起服务器。
import fs from "node:fs";
import path from "node:path";

export function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

export function 读json(路径) {
  const 文本 = fs.readFileSync(路径, "utf8");
  return JSON.parse(文本);
}

function 规整前缀(前缀) {
  return String(前缀 ?? "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "") + "/";
}

function 在名单里(相对, 名单) {
  if (!Array.isArray(名单)) return null;
  const 规整 = String(相对 ?? "").replace(/\\/g, "/");
  for (const 项 of 名单) {
    if (!是对象(项) || typeof 项.前缀 !== "string") continue;
    const 前缀 = 规整前缀(项.前缀);
    if (规整 === 前缀.slice(0, -1) || 规整.startsWith(前缀)) return 项;
  }
  return null;
}

function 在根里(根, 目标) {
  const 绝对根 = path.resolve(根);
  return 目标 === 绝对根 || 目标.startsWith(绝对根 + path.sep);
}

/**
 * 检查一个相对路径能不能读。
 * 返回 { 通过: true, 绝对路径, 相对路径 } 或 { 通过: false, 状态码, 原因 }。
 */
export function 检查可读路径({ 根, 路径, 范围 } = {}) {
  if (!根) throw new Error("检查可读路径需要项目根");
  if (!是对象(范围)) throw new Error("可读范围配置不对");
  // macOS 的临时目录常在 /var 下面，/var 本身是软链；比较前先把根也解成真路径。
  let 真根;
  try {
    真根 = fs.realpathSync(根);
  } catch {
    真根 = path.resolve(根);
  }
  if (typeof 路径 !== "string" || !路径.trim()) {
    return { 通过: false, 状态码: 400, 原因: "要写「路径」" };
  }

  const 原样 = 路径.trim().replace(/\\/g, "/");
  if (原样.startsWith("~")) {
    return { 通过: false, 状态码: 403, 原因: "路径要相对项目根，不能写 ~" };
  }
  if (path.isAbsolute(原样) || /^[A-Za-z]:\//.test(原样)) {
    return { 通过: false, 状态码: 403, 原因: "路径要相对项目根，不能写绝对路径" };
  }
  const 段们 = 原样.split("/");
  if (段们.some((段) => 段 === "..")) {
    return { 通过: false, 状态码: 403, 原因: "路径里不能有 ..，不许跳出去" };
  }
  if (原样.includes("\0")) {
    return { 通过: false, 状态码: 403, 原因: "路径里有非法字符" };
  }

  const 相对 = 段们.filter((段) => 段 && 段 !== ".").join("/");
  if (!相对) {
    return { 通过: false, 状态码: 400, 原因: "要写一个具体路径，不能是项目根" };
  }

  const 禁止 = 在名单里(相对, 范围.禁止);
  if (禁止) {
    return {
      通过: false,
      状态码: 403,
      原因: `这条路径不能读：${禁止.说明 ?? 禁止.前缀}`,
    };
  }

  const 允许 = 在名单里(相对, 范围.允许);
  if (!允许) {
    return {
      通过: false,
      状态码: 403,
      原因: "只允许读 板块/、共享/、宪法/ 里的东西",
    };
  }

  const 绝对 = path.resolve(根, 相对);
  if (!在根里(path.resolve(根), 绝对)) {
    return { 通过: false, 状态码: 403, 原因: "路径跑到项目外面去了" };
  }

  let 真;
  try {
    真 = fs.realpathSync(绝对);
  } catch (错误) {
    if (错误?.code === "ENOENT") {
      return { 通过: false, 状态码: 404, 原因: `找不到：${相对}` };
    }
    return { 通过: false, 状态码: 403, 原因: `路径读不了：${错误?.message ?? 错误}` };
  }

  if (!在根里(真根, 真)) {
    return { 通过: false, 状态码: 403, 原因: "符号链接指到项目外面去了，不能读" };
  }

  const 真相对 = path.relative(真根, 真).split(path.sep).join("/");
  const 真禁止 = 在名单里(真相对, 范围.禁止);
  if (真禁止) {
    return {
      通过: false,
      状态码: 403,
      原因: `这条路径不能读：${真禁止.说明 ?? 真禁止.前缀}`,
    };
  }
  if (!在名单里(真相对, 范围.允许)) {
    return { 通过: false, 状态码: 403, 原因: "符号链接指到了不允许读的地方" };
  }

  return { 通过: true, 绝对路径: 真, 相对路径: 真相对 };
}

export function 取文件上限(范围, 兜底 = 1024 * 1024) {
  const 数 = Number(范围?.单个文件上限字节);
  return Number.isInteger(数) && 数 > 0 ? 数 : 兜底;
}

/** 读一个文件；超过上限只读前一段，并标「截断」。 */
export function 读可读文件({ 根, 路径, 范围 } = {}) {
  const 检查 = 检查可读路径({ 根, 路径, 范围 });
  if (!检查.通过) return 检查;

  const 状态 = fs.statSync(检查.绝对路径);
  if (状态.isDirectory()) {
    return { 通过: false, 状态码: 400, 原因: "这是文件夹，用 /目录 看" };
  }
  if (!状态.isFile()) {
    return { 通过: false, 状态码: 400, 原因: "这不是普通文件" };
  }

  const 上限 = 取文件上限(范围);
  const 要读 = Math.min(状态.size, 上限);
  const 缓冲 = Buffer.alloc(要读);
  const 句柄 = fs.openSync(检查.绝对路径, "r");
  try {
    if (要读 > 0) fs.readSync(句柄, 缓冲, 0, 要读, 0);
  } finally {
    fs.closeSync(句柄);
  }

  return {
    通过: true,
    路径: 检查.相对路径,
    大小: 状态.size,
    截断: 状态.size > 上限,
    内容: 缓冲.toString("utf8"),
  };
}

/** 列一个目录，不递归。 */
export function 读可读目录({ 根, 路径, 范围 } = {}) {
  const 检查 = 检查可读路径({ 根, 路径, 范围 });
  if (!检查.通过) return 检查;

  const 状态 = fs.statSync(检查.绝对路径);
  if (!状态.isDirectory()) {
    return { 通过: false, 状态码: 400, 原因: "这不是文件夹，用 /文件 看" };
  }

  const 项们 = fs
    .readdirSync(检查.绝对路径, { withFileTypes: true })
    .map((项) => {
      const 位置 = path.join(检查.绝对路径, 项.name);
      let 大小 = null;
      let 类型 = "其他";
      try {
        const 子状态 = fs.statSync(位置);
        if (子状态.isDirectory()) 类型 = "文件夹";
        else if (子状态.isFile()) {
          类型 = "文件";
          大小 = 子状态.size;
        }
      } catch {
        // 坏掉的链接就标「其他」，不因为一项坏掉列不出整个目录。
      }
      return { 名字: 项.name, 类型, 大小 };
    })
    .sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));

  return { 通过: true, 路径: 检查.相对路径, 项: 项们 };
}

/** 按钮白名单里找一条；找不到返回 null。 */
export function 取按钮(白名单, 名字) {
  const 按钮 = 白名单?.按钮;
  if (!是对象(按钮)) return null;
  return Object.hasOwn(按钮, 名字) ? 按钮[名字] : null;
}

/**
 * 按白名单把界面传来的参数填成能力要的参数。
 * 规则里可以有：固定、用（取请求里的字段）、查（先叫一个能力再取字段）、必填。
 */
export async function 填按钮参数(配置, 请求参数 = {}, 取能力) {
  const 规则们 = 是对象(配置?.参数) ? 配置.参数 : {};
  const 结果 = {};
  for (const [目标, 规则] of Object.entries(规则们)) {
    let 值;
    if (typeof 规则 === "string") {
      值 = 请求参数[规则];
    } else if (是对象(规则)) {
      if (Object.hasOwn(规则, "固定")) {
        值 = 规则.固定;
      } else if (typeof 规则.用 === "string") {
        值 = 请求参数[规则.用];
      } else if (typeof 规则.查 === "string") {
        const 从 = typeof 规则.从 === "string" ? 规则.从 : "";
        const 来源值 = 从 ? 请求参数[从] : "";
        if (来源值 === undefined || 来源值 === null || String(来源值).trim() === "") {
          const 错误 = new Error(`缺参数：${从}`);
          错误.状态码 = 400;
          throw 错误;
        }
        const 查 = await 取能力(规则.查);
        if (!查) {
          const 错误 = new Error(`按钮要的能力没装：${规则.查}`);
          错误.状态码 = 500;
          throw 错误;
        }
        const 查结果 = await 查({ 名字: 来源值 });
        const 取 = typeof 规则.取 === "string" ? 规则.取 : "";
        值 = 取 ? 查结果?.[取] : 查结果;
        if (值 === undefined || 值 === null || String(值).trim() === "") {
          const 错误 = new Error(`找不到：${来源值}`);
          错误.状态码 = 404;
          throw 错误;
        }
      }
    }

    if (规则?.必填 && (值 === undefined || 值 === null || String(值).trim() === "")) {
      const 错误 = new Error(`缺参数：${目标}`);
      错误.状态码 = 400;
      throw 错误;
    }
    if (值 !== undefined) 结果[目标] = 值;
  }
  return 结果;
}
