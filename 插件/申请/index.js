// 申请插件：板块想改页面、装新面板，先提申请，等主人同意。
// 申请放 共享/申请/，一条一个 JSON；同意改页面走「页面.存」（快照和写入都在那边），
// 同意装面板才把 界面/待装面板/ 里的文件夹挪进 界面/面板/。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";


import { 截预览图 } from "./预览截图.mjs";

/** 就是个简单的对象判断，放这儿免得动态 import 之前被 setup 外的代码用到。 */
function 是对象(东西) {
  return Boolean(东西) && typeof 东西 === "object" && !Array.isArray(东西);
}

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

const 默认设置 = {
  截图开关: true,
  截图超时毫秒: 15000,
  预览宽度: 900,
  预览高度: 560,
  浏览器: "",
};

const 允许类型 = ["改页面", "装面板", "改开场"];

function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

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

function 补两位(数) {
  return String(数).padStart(2, "0");
}

function 时间戳(日期 = new Date()) {
  return `${日期.getFullYear()}${补两位(日期.getMonth() + 1)}${补两位(日期.getDate())}-${补两位(
    日期.getHours(),
  )}${补两位(日期.getMinutes())}${补两位(日期.getSeconds())}`;
}

function 今天(日期 = new Date()) {
  return `${日期.getFullYear()}-${补两位(日期.getMonth() + 1)}-${补两位(日期.getDate())}`;
}

function 合设置(配置, 默认) {
  const 结果 = { ...默认 };
  const 覆盖 = 是对象(配置) ? 配置 : {};
  const 局部 = 是对象(覆盖.申请) ? 覆盖.申请 : {};
  Object.assign(结果, 局部);
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(覆盖, 键)) 结果[键] = 覆盖[键];
  }
  return 结果;
}

/** 在 Markdown 标题下面加一行；标题不在就放最上面。 */
function 板顶加一行(文件, 行, 默认文本 = "") {
  const 文本 = 读文本(文件) ?? 默认文本;
  const 行们 = 文本.split(/\r?\n/);
  const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
  if (标题位置 < 0) {
    行们.unshift(行);
  } else {
    let 插入 = 标题位置 + 1;
    while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
    行们.splice(插入, 0, 行);
  }
  写文本(文件, 行们.join("\n"));
}

/** 板块对话名变回板块名：板块-锤子 → 锤子；锤子-帮手-1 → 锤子。 */
function 规整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

export async function setup(ctx) {
  // 热加载只给入口带版本号，子模块会命中旧缓存；这里动态 import 才拿得到新代码。
  const 版本 = `?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const 页面检查 = await import(`./页面检查.mjs${版本}`);
  const 面板检查 = await import(`./面板检查.mjs${版本}`);
  const { 列已装面板, 写页面差异, 检查页面 } = 页面检查;
  const { 待装面板目录, 是安全面板名, 检查待装面板, 读待装面板记录 } = 面板检查;
  const 根 = 算项目根();
  let 文件设置 = {};
  try {
    文件设置 = JSON.parse(读文本(path.join(插件目录, "默认设置.json")) ?? "{}");
  } catch {
    文件设置 = {};
  }
  const 设置 = 合设置(ctx.配置 ?? {}, { ...默认设置, ...文件设置 });
  const 申请目录 = path.join(根, "共享", "申请");
  const 能力更新路径 = path.join(根, "共享", "能力更新记录.md");
  const 待装根 = path.join(根, "界面", "待装面板");

  async function 拿能力(名) {
    try {
      return await ctx.取能力(名);
    } catch {
      return null;
    }
  }

  async function 找板块(名字) {
    const 干净 = String(名字 ?? "").trim();
    if (!干净) return null;
    const 找 = await 拿能力("板块.找");
    if (找) {
      try {
        const 找到 = await 找({ 名字: 干净 });
        if (找到) return 找到;
      } catch {
        // 找不到就退回扫文件夹。
      }
    }
    const 目录 = path.join(根, "板块", 干净);
    return fs.existsSync(目录) ? { 名字: 干净, 文件夹: 干净 } : null;
  }

  async function 取调用板块(参数 = {}) {
    const 名字 = 规整名字(参数.调用者?.名字);
    if (!名字) return null;
    return 找板块(名字);
  }

  function 文件路径(编号) {
    if (typeof 编号 !== "string" || !编号.trim()) throw new Error("要写明申请编号");
    if (!/^申请-[A-Za-z0-9-]+$/.test(编号.trim())) throw new Error(`申请编号不对：${编号}`);
    return path.join(申请目录, `${编号.trim()}.json`);
  }

  function 读一个(编号) {
    const 文件 = 文件路径(编号);
    const 文本 = 读文本(文件);
    if (文本 === null) throw new Error(`找不到申请：${编号}`);
    let 内容;
    try {
      内容 = JSON.parse(文本);
    } catch (错误) {
      throw new Error(`申请文件不是合法 JSON：${错误?.message ?? 错误}`);
    }
    if (!是对象(内容)) throw new Error(`申请文件不是一个对象：${编号}`);
    return { 文件, 内容 };
  }

  function 写一个(文件, 内容) {
    写文本(文件, `${JSON.stringify(内容, null, 2)}\n`);
  }

  function 造编号() {
    for (let 次 = 0; 次 < 1000; 次++) {
      const 编号 = `申请-${时间戳()}-${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`;
      if (!fs.existsSync(path.join(申请目录, `${编号}.json`))) return 编号;
    }
    throw new Error("造不出不重复的申请编号");
  }

  function 列申请(参数 = {}) {
    let 项们 = [];
    try {
      项们 = fs.readdirSync(申请目录, { withFileTypes: true });
    } catch {
      return [];
    }
    const 状态 = typeof 参数.状态 === "string" ? 参数.状态.trim() : "";
    const 结果 = [];
    for (const 项 of 项们) {
      if (!项.isFile() || !项.name.endsWith(".json")) continue;
      const 文本 = 读文本(path.join(申请目录, 项.name));
      if (文本 === null) continue;
      let 内容;
      try {
        内容 = JSON.parse(文本);
      } catch {
        continue;
      }
      if (!是对象(内容)) continue;
      if (状态 && 内容.状态 !== 状态) continue;
      结果.push(内容);
    }
    结果.sort((甲, 乙) => String(乙.时间 ?? "").localeCompare(String(甲.时间 ?? "")));
    return 结果;
  }

  async function 读旧页面(板块) {
    const 读 = await 拿能力("页面.读");
    if (读) {
      try {
        const 结果 = await 读({ 板块: 板块.名字 });
        return 是对象(结果?.页面) ? 结果.页面 : {};
      } catch {
        return {};
      }
    }
    const 文件 = path.join(根, "板块", 板块.文件夹, "页面.json");
    try {
      return JSON.parse(fs.readFileSync(文件, "utf8"));
    } catch {
      return {};
    }
  }

  function 相对(文件) {
    return path.relative(根, 文件).split(path.sep).join("/");
  }

  function 检查开场文件名(值) {
    const 名 = String(值 ?? "").trim();
    if (!名) throw new Error("要写明文件名，例如 01-规矩.md");
    if (
      名 !== path.basename(名) ||
      名.includes("/") ||
      名.includes("\\") ||
      名 === "." ||
      名 === ".." ||
      名.startsWith("_")
    ) {
      throw new Error(`文件名不对：${名}（只能写文件名，下划线开头的是说明/草稿）`);
    }
    if (!名.toLowerCase().endsWith(".md")) throw new Error("开场文件只能用 .md");
    return 名;
  }

  function 开场目标(板块, 文件名, 共用) {
    if (共用) return path.join(根, "开场", 文件名);
    if (!板块) throw new Error("不知道是哪个板块的开场，先说清板块");
    return path.join(根, "板块", 板块.文件夹, "开场", 文件名);
  }

  function 写开场差异(旧全文, 新全文, 位置) {
    const 旧显示 = 旧全文 === null ? "（原来没有这个文件）" : 旧全文;
    const 新显示 = 新全文 === "" ? "（删掉这个文件）" : 新全文;
    return [`--- ${位置} 的旧内容 ---`, 旧显示, "+++ 新内容 +++", 新显示].join("\n");
  }

  async function 造改开场申请({
    板块,
    文件名,
    新全文,
    理由,
    共用 = false,
    调用者板块 = null,
  }) {
    if (!理由) throw new Error("要写一句理由");
    if (typeof 新全文 !== "string") {
      throw new Error("新全文得是字符串；想删掉这个文件就写空字符串");
    }
    const 名 = 检查开场文件名(文件名);
    const 目标 = 开场目标(板块, 名, 共用 === true);
    const 旧全文 = 读文本(目标);
    const 编号 = 造编号();
    const 内容 = {
      编号,
      时间: new Date().toISOString(),
      类型: "改开场",
      板块: 板块?.名字 ?? 调用者板块 ?? "主人",
      理由,
      状态: "待处理",
      文件名: 名,
      共用: 共用 === true,
      路径: 相对(目标),
      删掉: 新全文 === "",
      旧全文,
      新全文,
      预览: 写开场差异(旧全文, 新全文, 相对(目标)),
    };
    const 文件 = path.join(申请目录, `${编号}.json`);
    写一个(文件, 内容);
    ctx.发事件("申请.新", {
      编号,
      类型: "改开场",
      板块: 内容.板块,
      理由,
      路径: 内容.路径,
    });
    return { 提了: true, 编号, 文件: 相对(文件), 路径: 内容.路径 };
  }

  /** 板块的工具：申请改/删自己板块的开场文件，或者共用的开场文件。 */
  async function 改开场(参数 = {}) {
    const 板块 = await 取调用板块(参数);
    if (!板块) return { 提了: false, 退回: true, 原因: "不知道是谁在申请改开场，先说清板块" };
    const 理由 = typeof 参数.理由 === "string" ? 参数.理由.trim() : "";
    if (!理由) return { 提了: false, 退回: true, 原因: "要写一句理由" };
    try {
      return await 造改开场申请({
        板块,
        文件名: 参数.文件名,
        新全文: 参数.新全文,
        理由,
        共用: 参数.共用 === true,
        调用者板块: 板块.名字,
      });
    } catch (错误) {
      return { 提了: false, 退回: true, 原因: 错误?.message ?? String(错误) };
    }
  }

  async function 造改页面申请({ 板块, 页面, 理由, 调用者板块 = null, 附加预览 = "" }) {
    if (!板块) throw new Error("要写明哪个板块提的申请");
    if (!理由) throw new Error("要写一句理由");

    const 检查 = 检查页面({
      根,
      页面,
      板块: 调用者板块 ?? 板块.名字,
      已装面板: 列已装面板(根),
    });
    if (!检查.合格) {
      return { 提了: false, 退回: true, 原因: 检查.问题.join("；") };
    }

    const 旧页面 = await 读旧页面(板块);
    const 预览 = [写页面差异(旧页面, 页面), 附加预览].filter(Boolean).join("\n");
    const 编号 = 造编号();
    const 内容 = {
      编号,
      时间: new Date().toISOString(),
      类型: "改页面",
      板块: 板块.名字,
      理由,
      状态: "待处理",
      页面,
      旧页面,
      预览,
      预览截图: null,
    };
    const 文件 = path.join(申请目录, `${编号}.json`);
    写一个(文件, 内容);
    ctx.发事件("申请.新", { 编号, 类型: "改页面", 板块: 板块.名字, 理由 });
    return { 提了: true, 编号, 文件: 相对(文件) };
  }

  async function 造装面板申请({ 名字, 板块, 理由, 调用者板块 = null }) {
    if (!是安全面板名(名字)) {
      return { 提了: false, 退回: true, 原因: `面板名字不对：${名字}` };
    }
    const 检查 = await 检查待装面板({
      根,
      名字: 名字.trim(),
      调用者板块: 调用者板块 ?? null,
    });
    if (!检查.合格) {
      const 目录 = 待装面板目录(根, 名字);
      if (fs.existsSync(目录)) {
        写一个(path.join(目录, "申请记录.json"), {
          状态: "检查没过",
          原因: 检查.问题.join("；"),
          时间: new Date().toISOString(),
        });
      }
      return { 提了: false, 退回: true, 原因: 检查.问题.join("；") };
    }

    const 面板 = 名字.trim();
    const 说明 = 检查.说明;
    const 归属 =
      板块?.名字 ??
      (说明.来源.startsWith("板块:") ? 说明.来源.slice("板块:".length).trim() : "别人");
    const 预览截图 = 截预览图({
      根,
      面板目录: 检查.面板目录,
      说明,
      设置,
    });

    const 已有 = 列申请({ 状态: "待处理" }).find(
      (项) => 项.类型 === "装面板" && 项.面板 === 面板,
    );
    const 编号 = 已有?.编号 ?? 造编号();
    const 内容 = {
      编号,
      时间: new Date().toISOString(),
      类型: "装面板",
      板块: 归属,
      理由,
      状态: "待处理",
      面板,
      面板目录: 相对(检查.面板目录),
      来源: 说明.来源,
      说明: 说明.说明,
      预览: `待装面板「${面板}」，来源 ${说明.来源}，${说明.说明 || "没写说明"}。`,
      预览截图: 预览截图.成功 ? 预览截图.数据网址 : null,
      预览截图说明: 预览截图.成功 ? 预览截图.文件 : 预览截图.原因,
    };
    const 文件 = path.join(申请目录, `${编号}.json`);
    写一个(文件, 内容);
    写一个(path.join(检查.面板目录, "申请记录.json"), {
      状态: "待处理",
      编号,
      时间: new Date().toISOString(),
    });
    ctx.发事件("申请.新", { 编号, 类型: "装面板", 板块: 归属, 面板, 理由 });
    return {
      提了: true,
      编号,
      文件: 相对(文件),
      预览截图: 预览截图.成功 ? 预览截图.文件 : null,
      截图说明: 预览截图.成功 ? null : 预览截图.原因,
      已有: Boolean(已有),
    };
  }

  /** 低层能力：带 类型/板块 的通用申请；内部和测试用。 */
  async function 提申请(参数 = {}) {
    const 类型 = typeof 参数.类型 === "string" ? 参数.类型.trim() : "";
    if (!允许类型.includes(类型)) throw new Error(`申请类型只能是：${允许类型.join(" / ")}`);
    const 板块 = await 找板块(参数.板块);
    if (!板块) throw new Error(`没有这个板块：${参数.板块}`);
    const 理由 = typeof 参数.理由 === "string" ? 参数.理由.trim() : "";
    if (!理由) throw new Error("要写一句理由");

    if (类型 === "改页面") {
      return 造改页面申请({
        板块,
        页面: 参数.页面,
        理由,
        附加预览: typeof 参数.预览 === "string" ? 参数.预览 : "",
      });
    }

    if (类型 === "改开场") {
      return 造改开场申请({
        板块,
        文件名: 参数.文件名,
        新全文: typeof 参数.新全文 === "string" ? 参数.新全文 : "",
        理由,
        共用: 参数.共用 === true,
      });
    }

    return 造装面板申请({
      名字: 参数.面板 ?? 参数.名字,
      板块,
      理由,
    });
  }

  /** 板块的工具：申请改自己的页面。 */
  async function 改页面(参数 = {}) {
    const 板块 = await 取调用板块(参数);
    if (!板块) return { 提了: false, 退回: true, 原因: "不知道是谁在申请改页面，先说清板块" };
    const 理由 = typeof 参数.理由 === "string" ? 参数.理由.trim() : "";
    if (!理由) return { 提了: false, 退回: true, 原因: "要写一句理由" };
    return 造改页面申请({
      板块,
      页面: 参数.页面,
      理由,
      调用者板块: 板块.名字,
    });
  }

  /** 板块的工具：把写好的 界面/待装面板/<名字>/ 交上来检查。 */
  async function 装面板(参数 = {}) {
    const 板块 = await 取调用板块(参数);
    const 理由 = typeof 参数.理由 === "string" && 参数.理由.trim()
      ? 参数.理由.trim()
      : "板块申请装新面板";
    return 造装面板申请({
      名字: 参数.面板 ?? 参数.名字,
      板块,
      理由,
      调用者板块: 板块?.名字 ?? null,
    });
  }

  /** 界面里点「检查」：不需要调用者是板块。 */
  async function 检查面板(参数 = {}) {
    const 板块 = await 取调用板块(参数);
    const 结果 = await 造装面板申请({
      名字: 参数.面板 ?? 参数.名字,
      板块,
      理由: "界面里点了检查",
      调用者板块: 板块?.名字 ?? null,
    });
    if (结果.提了) return { 合格: true, ...结果 };
    return { 合格: false, ...结果 };
  }

  function 列待装面板() {
    let 项们 = [];
    try {
      项们 = fs.readdirSync(待装根, { withFileTypes: true });
    } catch {
      return [];
    }
    const 结果 = [];
    for (const 项 of 项们) {
      if (!项.isDirectory() || !是安全面板名(项.name)) continue;
      const 目录 = path.join(待装根, 项.name);
      let 说明 = {};
      try {
        说明 = JSON.parse(fs.readFileSync(path.join(目录, "面板.json"), "utf8"));
      } catch {
        说明 = {};
      }
      const 记录 = 读待装面板记录(目录) ?? {};
      结果.push({
        名字: 项.name,
        目录: 相对(目录),
        来源: typeof 说明.来源 === "string" ? 说明.来源 : "",
        说明: typeof 说明.说明 === "string" ? 说明.说明 : "",
        状态: typeof 记录.状态 === "string" ? 记录.状态 : "待检查",
        原因: typeof 记录.原因 === "string" ? 记录.原因 : null,
      });
    }
    return 结果.sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
  }

  async function 同意(参数 = {}) {
    const { 文件, 内容 } = 读一个(参数.编号);
    if (内容.状态 !== "待处理") throw new Error(`这条申请已经处理过了：${内容.状态}`);

    if (内容.类型 === "改页面") {
      if (!是对象(内容.页面)) throw new Error("这条申请没有页面配置，没法同意");
      const 存页面 = await ctx.取能力("页面.存");
      const 结果 = await 存页面({
        板块: 内容.板块,
        页面: 内容.页面,
        名字: "申请-同意",
      });

      内容.状态 = "已同意";
      内容.处理时间 = new Date().toISOString();
      内容.处理说明 = typeof 参数.理由 === "string" ? 参数.理由.trim() : "";
      写一个(文件, 内容);

      板顶加一行(
        能力更新路径,
        `${今天()} · 同意${内容.板块}改页面：${内容.理由}`,
        "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      );
      ctx.发事件("申请.变了", { 编号: 内容.编号, 状态: "已同意", 板块: 内容.板块 });
      return {
        同意了: true,
        编号: 内容.编号,
        文件: 结果?.文件 ?? null,
        快照编号: 结果?.快照编号 ?? null,
      };
    }

    if (内容.类型 === "改开场") {
      const 文件名 = 检查开场文件名(内容.文件名);
      const 共用 = 内容.共用 === true;
      const 板块 = 共用 ? null : await 找板块(内容.板块);
      if (!共用 && !板块) throw new Error(`找不到申请里写的板块：${内容.板块}`);
      const 目标 = 开场目标(板块, 文件名, 共用);
      if (typeof 内容.新全文 !== "string") throw new Error("这条申请没有新全文，没法同意");

      const 存快照 = await 拿能力("快照.存");
      if (!存快照) throw new Error("快照插件没装，开场文件没改");
      const 快照 = await 存快照({ 名字: "申请-同意", 路径: 目标 });
      if (!快照 || typeof 快照.快照编号 !== "string" || !快照.快照编号.trim()) {
        throw new Error("快照没存上，开场文件没改");
      }

      const 删掉 = 内容.新全文 === "";
      if (删掉) {
        fs.rmSync(目标, { force: true });
      } else {
        写文本(目标, 内容.新全文);
      }

      内容.状态 = "已同意";
      内容.处理时间 = new Date().toISOString();
      内容.处理说明 = typeof 参数.理由 === "string" ? 参数.理由.trim() : "";
      写一个(文件, 内容);

      板顶加一行(
        能力更新路径,
        `${今天()} · 同意${内容.板块}${删掉 ? "删掉开场" : "改开场"}「${相对(目标)}」：${内容.理由}`,
        "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      );
      ctx.发事件("申请.变了", {
        编号: 内容.编号,
        状态: "已同意",
        板块: 内容.板块,
        路径: 相对(目标),
      });

      // 通知申请的板块；交流插件没装也不影响同意本身。
      try {
        const 发 = await ctx.取能力("交流.发");
        await 发({
          对方: 内容.板块,
          类型: "公告",
          正文: `主人同意了申请 ${内容.编号}：${删掉 ? "删掉" : "改"}开场「${相对(目标)}」`,
          调用者: { 名字: "界面接口" },
        });
      } catch {
        // 通知失败不影响申请状态。
      }

      return {
        同意了: true,
        编号: 内容.编号,
        文件: 相对(目标),
        删了: 删掉,
        快照编号: 快照.快照编号,
      };
    }

    if (内容.类型 === "装面板") {
      const 面板 = 内容.面板;
      if (!是安全面板名(面板)) throw new Error(`申请里的面板名字不对：${面板}`);
      const 源 = 待装面板目录(根, 面板);
      if (!fs.existsSync(源)) throw new Error(`待装面板里已经没有「${面板}」了`);
      const 目标 = path.join(根, "界面", "面板", 面板.trim());
      if (fs.existsSync(目标)) throw new Error(`面板类型「${面板}」已经装了，先改名再申请`);

      写一个(path.join(源, "申请记录.json"), {
        状态: "已同意",
        编号: 内容.编号,
        时间: new Date().toISOString(),
      });
      fs.mkdirSync(path.dirname(目标), { recursive: true });
      try {
        fs.renameSync(源, 目标);
      } catch {
        fs.cpSync(源, 目标, { recursive: true });
        fs.rmSync(源, { recursive: true, force: true });
      }

      内容.状态 = "已同意";
      内容.处理时间 = new Date().toISOString();
      内容.处理说明 = typeof 参数.理由 === "string" ? 参数.理由.trim() : "";
      写一个(文件, 内容);

      板顶加一行(
        能力更新路径,
        `${今天()} · 同意${内容.板块}装面板「${面板}」：${内容.理由}`,
        "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      );
      ctx.发事件("申请.变了", {
        编号: 内容.编号,
        状态: "已同意",
        板块: 内容.板块,
        面板,
      });
      ctx.发事件("面板.装了", { 面板, 来源: 内容.来源 ?? null });
      return { 同意了: true, 编号: 内容.编号, 面板, 文件: 相对(目标) };
    }

    throw new Error(`不认识的申请类型：${内容.类型}`);
  }

  async function 拒绝(参数 = {}) {
    const { 文件, 内容 } = 读一个(参数.编号);
    if (内容.状态 !== "待处理") throw new Error(`这条申请已经处理过了：${内容.状态}`);
    const 原因 = typeof 参数.原因 === "string" ? 参数.原因.trim() : "";
    if (!原因) throw new Error("拒绝要写一句原因");

    内容.状态 = "已拒绝";
    内容.处理时间 = new Date().toISOString();
    内容.原因 = 原因;
    写一个(文件, 内容);

    if (内容.类型 === "装面板" && 是安全面板名(内容.面板)) {
      const 目录 = 待装面板目录(根, 内容.面板);
      if (fs.existsSync(目录)) {
        写一个(path.join(目录, "申请记录.json"), {
          状态: "已拒绝",
          原因,
          编号: 内容.编号,
          时间: new Date().toISOString(),
        });
      }
    }

    ctx.发事件("申请.变了", { 编号: 内容.编号, 状态: "已拒绝", 板块: 内容.板块, 原因 });

    // 能通知就通知；交流插件没装也不影响拒绝本身。
    try {
      const 发 = await ctx.取能力("交流.发");
      await 发({
        对方: 内容.板块,
        类型: "公告",
        正文: `申请 ${内容.编号} 没同意：${原因}`,
        调用者: { 名字: "界面接口" },
      });
    } catch {
      // 通知失败不影响申请状态。
    }

    return { 拒绝了: true, 编号: 内容.编号, 原因 };
  }

  ctx.注册能力("申请.提", 提申请);
  ctx.注册能力("申请.列", 列申请);
  ctx.注册能力("申请.改页面", 改页面);
  ctx.注册能力("申请.装面板", 装面板);
  ctx.注册能力("申请.改开场", 改开场);
  ctx.注册能力("申请.检查面板", 检查面板);
  ctx.注册能力("申请.待装面板", 列待装面板);
  ctx.注册能力("申请.同意", 同意);
  ctx.注册能力("申请.拒绝", 拒绝);

  // 给每个板块装两个工具；发动机没装也不影响申请本身。
  try {
    const 登记 = await ctx.取能力("发动机.登记工具");
    await 登记({
      工具名: "申请改页面",
      说明:
        "申请改自己板块的页面。参数是一份完整的页面配置和一句理由。程序会先检查格式、面板有没有装、是不是只改自己的；不合格会退回并说清哪条不过。合格后进「要你处理」，等主人同意。",
      参数格式: {
        type: "object",
        properties: {
          页面: {
            type: "object",
            description: "完整的页面配置：名字、AI、列数、面板（每块要有编号、类型、位置 [列,行,宽,高]）",
          },
          理由: { type: "string", description: "一句话说清为什么改" },
        },
        required: ["页面", "理由"],
      },
      能力名: "申请.改页面",
      来源插件: "申请",
      类型: "公共",
    });
    await 登记({
      工具名: "申请装面板",
      说明:
        "把已经放进 界面/待装面板/<面板名字>/ 的新面板交上来检查。程序会查说明、按钮白名单、代码里有没有网址、自带假数据能不能渲染；合格后进「要你处理」，等主人同意才装进 界面/面板/。",
      参数格式: {
        type: "object",
        properties: {
          面板: { type: "string", description: "待装面板的文件夹名，例如 天气" },
          理由: { type: "string", description: "一句话说清这个面板做什么、为什么加" },
        },
        required: ["面板", "理由"],
      },
      能力名: "申请.装面板",
      来源插件: "申请",
      类型: "公共",
    });
    await 登记({
      工具名: "申请改开场",
      说明:
        "申请改或删开场文件夹里的一个 .md 文件。不写「共用」就改自己板块的 板块/<自己>/开场/；共用=true 改所有板块共用的 开场/。新全文写空字符串表示申请删掉这个文件。合格后进「要你处理」，等主人同意。",
      参数格式: {
        type: "object",
        properties: {
          文件名: { type: "string", description: "开场文件的文件名，例如 01-规矩.md" },
          新全文: { type: "string", description: "这个文件的新内容；写空字符串表示申请删掉它" },
          理由: { type: "string", description: "一句话说清为什么改" },
          共用: {
            type: "boolean",
            description: "选填：true 改所有板块共用的 开场/，不写就是改自己板块的 开场/",
          },
        },
        required: ["文件名", "新全文", "理由"],
      },
      能力名: "申请.改开场",
      来源插件: "申请",
      类型: "公共",
    });
  } catch {
    // 发动机没装：工具就装不上，能力照常能用。
  }

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
