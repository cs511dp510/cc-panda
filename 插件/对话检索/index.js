// 对话检索插件（公共）：只读关键词检索长对话历史。
// 只做「查」：不调模型、不建索引、不写文件、不改对话记录。压缩/轮换是第二步的事，这里不做。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/对话检索 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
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

/** 开关「登记工具给板块」。默认 true；config/本机.json 顶层或「对话检索」段里都能覆盖。 */
function 取登记开关(配置 = {}, 默认 = {}) {
  const 兜底 = typeof 默认.登记工具给板块 === "boolean" ? 默认.登记工具给板块 : true;
  const 段 = 配置?.对话检索;
  if (段 && typeof 段 === "object" && typeof 段.登记工具给板块 === "boolean") return 段.登记工具给板块;
  if (typeof 配置?.登记工具给板块 === "boolean") return 配置.登记工具给板块;
  return 兜底;
}

export async function setup(ctx) {
  // 子模块也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建对话检索 } = await import(`./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const 对话检索 = 建对话检索({ 根: 算项目根(), 配置: ctx.配置 ?? {} });

  /**
   * 归属表：发动机.列对话 给的「记录文件 → 对话编号」。
   * 只是主依据的加固；拿不到（没装发动机、对话还没开）就交给文件里的 preamble 兜底。
   */
  async function 取归属表() {
    try {
      const 列对话 = await ctx.取能力("发动机.列对话");
      const 列 = await 列对话();
      const 表 = new Map();
      for (const 项 of Array.isArray(列) ? 列 : []) {
        if (项 && typeof 项.记录文件 === "string" && 项.记录文件.trim()) {
          表.set(path.basename(项.记录文件), 项.对话编号 ?? 项.名字 ?? "");
        }
      }
      return 表.size ? 表 : null;
    } catch {
      return null;
    }
  }

  // 查：只查调用方板块自己的对话。「调用者」由发动机自动带，模型改不了；归属表也在这里补上。
  // 能力层强制要有调用者：命令行 / 界面这类调用方没有对话身份，一律拒，绝不让它们自报板块。
  // （核心层的「无调用者认入参」只给测试用，默认关；这里连开口都不开。）
  ctx.注册能力("对话检索.查", async (参数) => {
    const 入 = 参数 && typeof 参数 === "object" ? 参数 : {};
    const 调用者 = 入.调用者;
    if (!调用者 || typeof 调用者 !== "object" || Array.isArray(调用者)) {
      return {
        拒绝: true,
        说明: "这个能力只能从对话里调（要带调用者），不能自报板块",
        命中条数: 0,
        扫描文件数: 0,
        结果: [],
      };
    }
    return 对话检索.查({ ...入, 归属表: await 取归属表() });
  });

  if (取登记开关(ctx.配置 ?? {}, 读默认设置())) {
    let 登记 = null;
    try {
      登记 = await ctx.取能力("发动机.登记工具");
    } catch {
      // 没装发动机（测试夹具）就没有登记口，能力照样在。
      登记 = null;
    }

    if (登记) {
      await 登记({
        工具名: "查对话历史",
        说明:
          "按关键词翻过去的对话记录（长历史），只读、不调模型。**只查本板块自己的对话**（别人的、认不出是谁的都查不到，认不出归属的只回个数）。关键词可以给一个词或一组词，一组词要全都出现才算命中；" +
          "默认只看用户和叹生的消息，也可以只查 user 或 assistant。返回命中条数、时间、角色、摘录（命中处标【】）和前后各一条的上下文。" +
          "按记录改动时间从新到旧扫，够条数就停。只做字面匹配，不做语义检索；思考过程里的命中也算，会用「块类型=thinking」标出来。",
        参数格式: {
          type: "object",
          properties: {
            关键词: {
              type: ["string", "array"],
              items: { type: "string" },
              description: "必填：一个词，或者一组词（数组里的词都要出现才算命中）",
            },
            条数: { type: "integer", minimum: 1, description: "选填：要几条，默认 20，上限按设置（默认 50）" },
            角色: { type: "string", enum: ["user", "assistant"], description: "选填：只查这一种角色" },
            最早: { type: "string", description: "选填：从什么时候往后查，例如 2026-11-09（北京时间）或 ISO 时间" },
            最晚: { type: "string", description: "选填：查到什么时候为止，同上" },
          },
          required: ["关键词"],
        },
        能力名: "对话检索.查",
        来源插件: "对话检索",
        类型: "公共",
      });
    }
  }
}
