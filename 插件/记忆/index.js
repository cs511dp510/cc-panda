// 记忆插件：把读写板块记忆的能力注册出去；规则在 核心.mjs。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建记忆 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/记忆 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(本文件), "..", "..");
}

/** 插件默认设置：文件没写、或者写坏了，都退回空对象。 */
function 读默认设置() {
  try {
    const 内容 = JSON.parse(fs.readFileSync(path.join(插件目录, "默认设置.json"), "utf8"));
    return 内容 && typeof 内容 === "object" ? 内容 : {};
  } catch {
    return {};
  }
}

/**
 * 按对话编号推板块名时用的候选名：把 `板块-` 前缀去掉后，依次是整串、第一段、最后一段。
 * 只出候选，认不认得出由 板块.找 校验，记忆不自己判断哪些目录是板块。
 */
function 候选板块名(对话编号) {
  const 编号 = String(对话编号 ?? "").trim();
  if (!编号) return [];
  const 前缀 = "板块-";
  const 去掉前缀 = 编号.startsWith(前缀) ? 编号.slice(前缀.length) : 编号;
  const 段们 = 去掉前缀
    .split("-")
    .map((项) => 项.trim())
    .filter(Boolean);
  const 候选们 = [去掉前缀, 段们[0] ?? "", 段们.length > 0 ? 段们[段们.length - 1] : ""];
  return [...new Set(候选们.map((项) => 项.trim()).filter(Boolean))];
}

/**
 * 开关「登记工具给板块」。默认 true。
 * config/本机.json 里可以写顶层「登记工具给板块」，也可以写「记忆」段里的同名项。
 */
function 取登记开关(配置 = {}, 默认 = {}) {
  const 兜底 = typeof 默认.登记工具给板块 === "boolean" ? 默认.登记工具给板块 : true;
  const 段 = 配置?.记忆;
  if (段 && typeof 段 === "object" && typeof 段.登记工具给板块 === "boolean") {
    return 段.登记工具给板块;
  }
  if (typeof 配置?.登记工具给板块 === "boolean") return 配置.登记工具给板块;
  return 兜底;
}

export async function setup(ctx) {
  const 记忆 = 建记忆({
    根: 算项目根(),
    配置: ctx.配置 ?? {},
    取能力: (名) => ctx.取能力(名),
    插件目录: path.dirname(本文件),
  });

  /**
   * 发动机调工具时给的是「调用者」对象 {对话编号, 名字}；记忆核心要的是板块名字。
   * 这里按对话编号查属哪个板块，查不到才退回名字。
   * 程序直接调能力时「调用者」是字符串，原样放过，不改变「不一致就拒」的老规矩。
   */
  async function 归一参数(参数 = {}) {
    if (!参数 || typeof 参数 !== "object") return 参数;
    const 调用者 = 参数.调用者;
    if (!调用者 || typeof 调用者 !== "object") return 参数;
    const 对话编号 = 参数.对话编号 ?? 调用者.对话编号;
    let 板块 = 参数.板块;
    if (!板块 && 对话编号) {
      try {
        const 找 = await ctx.取能力("板块.找");
        // 先照旧按对话编号查（板块常驻对话的编号能直接命中）。
        let 项 = await 找({ 对话编号 });
        // 查不到就按候选名逐个问 板块.找 校验（例如「飞书-脑壳」要认成 脑壳）。
        if (!项?.文件夹 && !项?.名字) {
          for (const 候选 of 候选板块名(对话编号)) {
            项 = await 找({ 名字: 候选 });
            if (项?.文件夹 || 项?.名字) break;
          }
        }
        if (项?.文件夹) 板块 = 项.文件夹;
        else if (项?.名字) 板块 = 项.名字;
      } catch {
        // 板块插件没装或查不到，就退回名字。
      }
    }
    if (!板块) 板块 = 调用者.名字;
    return { ...参数, 板块, 对话编号, 调用者: 板块 };
  }

  ctx.注册能力("记忆.读", async (参数) => 记忆.读(await 归一参数(参数)));
  ctx.注册能力("记忆.写交接", async (参数) => 记忆.写交接(await 归一参数(参数)));
  ctx.注册能力("记忆.追加决策", async (参数) => 记忆.追加决策(await 归一参数(参数)));
  ctx.注册能力("记忆.读项目", async (参数) => 记忆.读项目(await 归一参数(参数)));
  ctx.注册能力("记忆.写项目", async (参数) => 记忆.写项目(await 归一参数(参数)));
  ctx.注册能力("记忆.搬归档", async (参数) => 记忆.搬归档(await 归一参数(参数)));

  // 登记成板块对话里能直接调的「工具」。开关关掉就整段不登记（回到以前只有能力的现状）。
  if (取登记开关(ctx.配置 ?? {}, 读默认设置())) {
    let 登记 = null;
    try {
      登记 = await ctx.取能力("发动机.登记工具");
    } catch {
      // 没装发动机（例如只装记忆 + 快照的测试夹具），没有登记口，跳过。
      登记 = null;
    }

    if (登记) {
      await 登记({
        工具名: "读记忆",
        说明:
          "读自己板块的记忆；给「项目」就读项目记忆，给「文件」就读指定文件，都不给就读私有记忆",
        参数格式: {
          type: "object",
          properties: {
            项目: { type: "string", description: "选填：项目名字，读它的项目记忆" },
            文件: { type: "string", description: "选填：记忆文件夹里的相对路径，例如 私有记忆.md" },
          },
        },
        能力名: "记忆.读",
        来源插件: "记忆",
        类型: "公共",
      });

      await 登记({
        工具名: "写交接",
        说明: "覆盖写自己的「§〇 当前交接」，要按五小节写，不超过 4KB",
        参数格式: {
          type: "object",
          properties: {
            内容: { type: "string", description: "§〇 当前交接的新内容（整节覆盖，按五小节写）" },
          },
          required: ["内容"],
        },
        能力名: "记忆.写交接",
        来源插件: "记忆",
        类型: "公共",
      });

      await 登记({
        工具名: "追加决策",
        说明: "往自己的「§五 决策与坑」追加一条，自动补日期",
        参数格式: {
          type: "object",
          properties: {
            内容: { type: "string", description: "要追加的一条，可以不带日期，程序会自动补" },
          },
          required: ["内容"],
        },
        能力名: "记忆.追加决策",
        来源插件: "记忆",
        类型: "公共",
      });

      await 登记({
        工具名: "写项目记忆",
        说明: "覆盖写某个项目的项目记忆（整份覆盖）",
        参数格式: {
          type: "object",
          properties: {
            项目: { type: "string", description: "项目名字，例如 叹生自身" },
            内容: { type: "string", description: "整个项目记忆文件的新内容（覆盖写）" },
          },
          required: ["项目", "内容"],
        },
        能力名: "记忆.写项目",
        来源插件: "记忆",
        类型: "公共",
      });

      await 登记({
        工具名: "写项目记忆节",
        说明:
          "只换项目记忆里的一节（例如 成果证据、下一步、坑），别的节不动；一次最多 10 个非空行、2048 字节（按这一节算）",
        参数格式: {
          type: "object",
          properties: {
            项目: { type: "string", description: "项目名字，例如 叹生自身" },
            节: { type: "string", description: "要换的那一节的名字，例如 成果证据" },
            内容: { type: "string", description: "这一节的新内容（整节覆盖，不含标题）" },
          },
          required: ["项目", "节", "内容"],
        },
        能力名: "记忆.写项目",
        来源插件: "记忆",
        类型: "公共",
      });

      await 登记({
        工具名: "搬归档",
        说明: "把一节或整个文件搬进「归档/」，搬完逐行核对",
        参数格式: {
          type: "object",
          properties: {
            文件: { type: "string", description: "选填：要搬的文件，默认 私有记忆.md" },
            段: { type: "string", description: "选填：只搬这一节，例如 §二；不写给就搬整个文件" },
            归档名: { type: "string", description: "选填：归档文件叫什么名字，重名会自动加序号" },
          },
        },
        能力名: "记忆.搬归档",
        来源插件: "记忆",
        类型: "公共",
      });
    }
  }
}
