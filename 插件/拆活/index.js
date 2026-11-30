// 拆活插件：只装给脑壳。对齐一段、拆成几块派出去、把缺口登记下来。
// 别的插件不 import 这份代码，只按能力名字说话。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/拆活 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(本文件), "..", "..");
}

export async function setup(ctx) {
  // 核心模块也带版本号导入：换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建拆活 } = await import(`./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const 拆活 = 建拆活({
    根: 算项目根(),
    取能力: (名) => ctx.取能力(名),
    插件目录: path.dirname(本文件),
    配置: ctx.配置 ?? {},
  });

  ctx.注册能力("拆活.记对齐", (参数) => 拆活.记对齐(参数));
  ctx.注册能力("拆活.拆活", (参数) => 拆活.拆活(参数));

  const 登记 = await ctx.取能力("发动机.登记工具");

  await 登记({
    工具名: "记对齐",
    说明:
      "跟主人对齐完，把项目、主人原话、要什么、做到什么程度算完、怎么验五行写进项目记忆，并在项目清单里登记归脑壳。项目名只许中文、字母、数字和 -。",
    参数格式: {
      type: "object",
      properties: {
        项目: { type: "string", description: "项目名字，只许中文、字母、数字和 -" },
        主人原话: { type: "string", description: "主人说这件事时的原话" },
        要什么: { type: "string", description: "他真正想要的结果" },
        做到什么程度算完: { type: "string", description: "做到什么样就算完" },
        怎么验: { type: "string", description: "做完跑什么、看到什么算过" },
      },
      required: ["项目", "主人原话", "要什么", "做到什么程度算完", "怎么验"],
    },
    能力名: "拆活.记对齐",
    来源插件: "拆活",
    类型: "专属",
  });

  await 登记({
    工具名: "拆活",
    说明:
      "把对齐好的项目拆成几块，按块给各板块发派单，把消息编号或任务编号记进项目记忆；同时登记缺口（去补 / 换路子 / 问主人）。发完马上返回。",
    参数格式: {
      type: "object",
      properties: {
        项目: { type: "string", description: "已经用 记对齐 写过的项目名字" },
        块: {
          type: "array",
          description: "至少一块；每块派给一个板块",
          items: {
            type: "object",
            properties: {
              给谁: { type: "string", description: "板块名字，例如 锤子、版本之子" },
              现象: { type: "string", description: "现在是什么样子" },
              照哪做: { type: "string", description: "照哪份文档、哪个工具做" },
              怎么验: { type: "string", description: "做完跑什么、看到什么算过" },
              回一句: { type: "string", description: "让对方回一句什么" },
            },
            required: ["给谁", "现象", "照哪做", "怎么验", "回一句"],
          },
        },
        缺口: {
          type: "array",
          description: "选填：现在没有的能力，每个缺口三选一",
          items: {
            type: "object",
            properties: {
              缺什么: { type: "string", description: "缺哪样能力" },
              选: {
                type: "string",
                enum: ["去补", "换路子", "问主人"],
                description: "去补：让锤子写插件；换路子：只记下来；问主人：进待办板",
              },
              说明: { type: "string", description: "为什么这么选，一两句" },
            },
            required: ["缺什么", "选"],
          },
        },
      },
      required: ["项目", "块"],
    },
    能力名: "拆活.拆活",
    来源插件: "拆活",
    类型: "专属",
  });
}
