// 组合插件：只装给脑壳。收各块回执、更新项目记忆、所有块交回就叫醒脑壳、整体验收后收口。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/组合 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(本文件), "..", "..");
}

export async function setup(ctx) {
  // 核心模块也带版本号导入：换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建组合 } = await import(`./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const 组合 = 建组合({
    根: 算项目根(),
    取能力: (名) => ctx.取能力(名),
    插件目录: path.dirname(本文件),
    配置: ctx.配置 ?? {},
  });

  ctx.注册能力("组合.组合结论", (参数) => 组合.组合结论(参数));
  ctx.订阅("交流.送达", (数据) => 组合.收回执(数据));
  // 以后拆活直接往任务池放单：做完不一定有回执消息，也认任务池的「状态变了」。
  ctx.订阅("任务池.状态变了", (数据) => 组合.收任务池通知(数据));

  const 登记 = await ctx.取能力("发动机.登记工具");
  await 登记({
    工具名: "组合结论",
    说明:
      "各块都交回来后，脑壳对照「## 对齐」整体验收，用这个工具收口：过了写通知板、项目状态改完成；没过只把差的块重新派出去。差的块的回执里写着「等主人/要授权/要填密钥」这类话、或者说明里就这么写时不重派，把块标成「等用户」并存下等谁、等什么；用户就绪后把同一张单再跑一次就放行。",
    参数格式: {
      type: "object",
      properties: {
        项目: { type: "string", description: "项目名字" },
        过了: { type: "boolean", description: "整体验收过没过" },
        说明: { type: "string", description: "一句结论，过了写做完了什么，没过写哪里不行" },
        差的块: {
          type: "array",
          description: "没过时必填：哪几块的编号要重做，例如 [2]",
          items: { type: "integer" },
        },
      },
      required: ["项目", "过了", "说明"],
    },
    能力名: "组合.组合结论",
    来源插件: "组合",
    类型: "专属",
  });

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
