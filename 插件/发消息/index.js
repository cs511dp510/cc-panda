// 发消息插件：注册「发消息.发」和一个公共工具。对外消息只能从这里走，现在一律先进待发。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建发消息, 读默认设置 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/发消息 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  const 发消息 = 建发消息({
    根: 算项目根(),
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    日志: (级别, 消息, 数据) => {
      try {
        ctx.发事件("发消息.拒", { 级别, 消息, 数据 });
      } catch {
        // 没接事件总线也不影响拒。
      }
    },
  });

  ctx.注册能力("发消息.发", (参数) => 发消息.发(参数));
  ctx.注册能力("待发.列表", () => 发消息.列待发());
  ctx.注册能力("待发.放行", (参数) => {
    const 结果 = 发消息.放行(参数);
    ctx.发事件("待发.变了", { 动作: "放行", 文件: 结果.文件 });
    return 结果;
  });
  ctx.注册能力("待发.撤回", (参数) => {
    const 结果 = 发消息.撤回(参数);
    ctx.发事件("待发.变了", { 动作: "撤回", 文件: 结果.文件 });
    return 结果;
  });

  const 登记 = await ctx.取能力("发动机.登记工具");
  await 登记({
    工具名: "发对外消息",
    说明:
      "给飞书、微信、邮件、帖子这类对外的地方发消息。飞书只发主人本人私聊：接收人是他本人就直接真发、内容不拦；接收人是别人或群就一律拒，连待发都不进（拒的理由记 data/插件/发消息/拒.jsonl）。真发失败才落进 共享/待发/ 等放行，内容不丢。发别的平台仍走 共享/待发/ 等点头。要发图就填「图片」：图片路径（png/jpg/jpeg/webp），只发本人私聊；验不过（路径不存在、格式不对、超过大小上限）会带具体理由进待发，不会静默吞掉。",
    参数格式: {
      type: "object",
      properties: {
        平台: { type: "string", description: "发到哪个平台，例如 飞书、微信、邮件" },
        给谁: { type: "string", description: "发给谁" },
        内容: { type: "string", description: "要发的内容（发图时可以不填，或写图的说明文字，会先发文字再发图）" },
        图片: {
          type: "string",
          description:
            "要发的图片路径（绝对或相对项目根），支持 png/jpg/jpeg/webp，默认上限 10MB；只对飞书本人私聊有效",
        },
      },
      required: ["平台", "给谁"],
    },
    能力名: "发消息.发",
    来源插件: "发消息",
    类型: "公共",
  });

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
