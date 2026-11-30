// 检索插件（专属）：把检索核心装进内核，注册能力 检索.搜对话，并给发动机登记一个「搜对话」工具。
// 只读：不建索引、不写文件、不改对话记录。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/检索 → 项目根）。 */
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

/**
 * 开关「登记工具给板块」。默认 true。
 * config/本机.json 里可以写顶层「登记工具给板块」，也可以写「检索」段里的同名项。
 */
function 取登记开关(配置 = {}, 默认 = {}) {
  const 兜底 = typeof 默认.登记工具给板块 === "boolean" ? 默认.登记工具给板块 : true;
  const 段 = 配置?.检索;
  if (段 && typeof 段 === "object" && typeof 段.登记工具给板块 === "boolean") {
    return 段.登记工具给板块;
  }
  if (typeof 配置?.登记工具给板块 === "boolean") return 配置.登记工具给板块;
  return 兜底;
}

export async function setup(ctx) {
  // 子模块也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建检索 } = await import(`./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const 检索 = 建检索({
    根: 算项目根(),
    配置: ctx.配置 ?? {},
  });

  ctx.注册能力("检索.搜对话", (参数) => 检索.搜对话(参数));
  ctx.注册能力("检索.搜长期记忆", (参数) => 检索.搜长期记忆(参数));
  ctx.注册能力("检索.附长期记忆", (参数) => 检索.附长期记忆(参数));

  // 登记成板块对话里能直接调的「工具」。开关关掉就整段不登记（回到只有能力的现状）。
  if (取登记开关(ctx.配置 ?? {}, 读默认设置())) {
    let 登记 = null;
    try {
      登记 = await ctx.取能力("发动机.登记工具");
    } catch {
      // 没装发动机（例如只装检索 + 快照的测试夹具），没有登记口，跳过。
      登记 = null;
    }

    if (登记) {
      // 登记工具：开始（selftest 的坏样本会把这一段整段拿掉）
      await 登记({
        工具名: "搜对话",
        说明:
          "按关键词翻过去的对话记录，定位到「哪次说过」。只搜用户和叹生的原话，工具调用/工具结果/思考过程都不看。" +
          "多个词用空格隔开，要在同一次对话里都出现过才算（可以分散在几句里）；返回的是命中最多的那条消息的原句。中文两个字也能查。" +
          "只做定位、不做相关性排序；查不到返回空列表，不代表没说过。",
        参数格式: {
          type: "object",
          properties: {
            关键词: { type: "string", description: "必填：一个词，或空格隔开的多个词（要在同一次对话里都出现过才算）" },
            条数: { type: "integer", minimum: 1, description: "选填：要几条，默认 5，上限 20" },
            起止: {
              type: "object",
              properties: {
                起: { type: "string", description: "选填：从什么时候往后查，例如 2026-11-09 或 2026-11-09 14:00（北京时间）" },
                止: { type: "string", description: "选填：查到什么时候为止，同上" },
              },
            },
          },
          required: ["关键词"],
        },
        能力名: "检索.搜对话",
        来源插件: "检索",
        类型: "专属",
      });

      await 登记({
        工具名: "找长期记忆",
        说明:
          "他（主人）开口时，先翻共用的那份长期记忆，看他说过的哪几条和这句话有关；板块也能主动问「他说过 X 吗」。" +
          "按字面找，不是按意思找：问句切成连续两个字的小片段，命中的条目按「关键词行 > 标题 > 其余字段」加权打分，低分的不给。" +
          "返回整条（标题 + 关键词 + 出处 + 为什么进），总字数有上限。只做“能找到哪几条”，不保证不漏；找不到就是空列表，不代表没说过。",
        参数格式: {
          type: "object",
          properties: {
            问句: { type: "string", description: "必填：他说的那句话，或者你要问的那个事" },
            条数: { type: "integer", minimum: 1, description: "选填：要几条，默认 3" },
            最多字: { type: "integer", minimum: 1, description: "选填：整条加起来最多多少字，默认 1500" },
          },
          required: ["问句"],
        },
        能力名: "检索.搜长期记忆",
        来源插件: "检索",
        类型: "公共",
      });
      // 登记工具：结束
    }
  }
}
