// 给主人插件：注册四个能力，并给发动机登记一个公共工具「给主人说」。
// 发动机没装（或登记失败）时，工具不登记，能力照常能用。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/给主人 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  // 核心模块也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建给主人, 读默认设置, 四种种类 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const 给主人 = 建给主人({
    根: 算项目根(),
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    发事件: (名, 数据) => ctx.发事件(名, 数据),
    取能力: (名) => ctx.取能力(名),
    日志: (消息, 数据) => {
      try {
        ctx.发事件("给主人.日志", { 消息, 数据 });
      } catch {
        // 没接事件总线也不影响回话本身。
      }
    },
  });

  ctx.注册能力("给主人.说", (参数) => 给主人.说(参数));
  ctx.注册能力("给主人.列", (参数) => 给主人.列(参数));
  ctx.注册能力("给主人.已读", (参数) => 给主人.已读(参数));
  ctx.注册能力("给主人.回话", (参数) => 给主人.回话(参数));

  try {
    const 登记 = await ctx.取能力("发动机.登记工具");

    await 登记({
      工具名: "给主人说",
      说明:
        "有值得主人知道的发现、想法、要他拿主意的事时用；小事别打扰他。消息会进 共享/给主人.md，并在信箱里留一条。",
      参数格式: {
        type: "object",
        properties: {
          种类: {
            type: "string",
            enum: 四种种类,
            description: "这条是什么：发现 / 想法 / 要你定 / 日报",
          },
          内容: {
            type: "string",
            description: "要跟主人说的话，说清楚、别啰嗦",
          },
        },
        required: ["种类", "内容"],
      },
      能力名: "给主人.说",
      来源插件: "给主人",
      类型: "公共",
    });
  } catch {
    // 发动机没装：不登记工具，能力照常。
  }

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
