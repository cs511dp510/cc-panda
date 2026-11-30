// 心声插件：把心声核心装进内核，注册三个能力，并给发动机登记两个工具。
// 发动机没装（或登记失败）时，两个工具不登记，能力照常能用。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/心声 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  // 核心模块也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建心声, 读默认设置, 五种结果 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const 心声 = 建心声({
    根: 算项目根(),
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    发事件: (名, 数据) => ctx.发事件(名, 数据),
    取能力: (名) => ctx.取能力(名),
  });

  ctx.注册能力("心声.回报", (参数) => 心声.回报(参数));
  ctx.注册能力("心声.最近", (参数) => 心声.最近(参数));
  ctx.注册能力("心声.看", (参数) => 心声.看(参数));

  try {
    const 登记 = await ctx.取能力("发动机.登记工具");

    await 登记({
      工具名: "醒来回报",
      说明:
        "醒来看看之后，用这个工具回报这一趟的结果。结果五选一：没事 / 有进展 / 做完 / 卡住 / 要主人。一句话说清是什么；选「没事」时一句话可以留空。想让自己过一阵再醒，就填「下次几分钟后醒」。",
      参数格式: {
        type: "object",
        properties: {
          结果: {
            type: "string",
            enum: 五种结果,
            description: "这一趟的结果：没事 / 有进展 / 做完 / 卡住 / 要主人",
          },
          一句话: {
            type: "string",
            description: "一句话说清这一趟看到了什么、做了什么；结果是「没事」时可以留空",
          },
          下次几分钟后醒: {
            type: "integer",
            minimum: 1,
            description: "选填：想过多少分钟后再醒；不填就不提议",
          },
        },
        required: ["结果", "一句话"],
      },
      能力名: "心声.回报",
      来源插件: "心声",
      类型: "公共",
    });

    await 登记({
      工具名: "看心声",
      说明:
        "看自己板块最近的心声（醒来回报记下的那些行）。给每晚整理用：读完今天的心声，自己用记忆工具收进记忆。",
      参数格式: {
        type: "object",
        properties: {
          条数: {
            type: "integer",
            minimum: 1,
            description: "选填：要看几条，不填就按设置里的默认条数",
          },
          只看今天: {
            type: "boolean",
            description: "选填：只看今天的心声",
          },
        },
        required: [],
      },
      能力名: "心声.看",
      来源插件: "心声",
      类型: "公共",
    });
  } catch {
    // 发动机没装：不登记工具，能力照常。
  }
}
