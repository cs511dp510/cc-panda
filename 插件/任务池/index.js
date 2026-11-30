// 任务池插件：把「放 / 列 / 改」做成能力和专属工具，装给锤子。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建任务池, 算项目根, 状态们 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

export async function setup(ctx) {
  const 池 = 建任务池({
    根: 算项目根(),
    插件目录,
    配置: ctx.配置 ?? {},
    取能力: (名) => ctx.取能力(名),
    订阅: (名, 函数) => ctx.订阅(名, 函数),
    发事件: (名, 数据) => ctx.发事件(名, 数据),
  });

  ctx.注册能力("任务池.放", (参数) => 池.放(参数));
  ctx.注册能力("任务池.列", (参数) => 池.列(参数));
  ctx.注册能力("任务池.改", (参数) => 池.改(参数));
  ctx.注册能力("任务池.记提醒", (参数 = {}) =>
    池.记提醒(参数.编号, 参数.谁, 参数.说明),
  );

  const 登记 = await ctx.取能力("发动机.登记工具");

  await 登记({
    工具名: "看任务池",
    说明:
      "看任务池里的单子：编号、紧急、理由、状态、一句摘要。可以只看某个状态，例如只看「待领」。",
    参数格式: {
      type: "object",
      properties: {
        状态: {
          type: "string",
          enum: 状态们,
          description: "选填：只看这个状态的单子",
        },
      },
    },
    能力名: "任务池.列",
    来源插件: "任务池",
    类型: "专属",
  });

  await 登记({
    工具名: "领任务",
    说明: "领一张待领的单：状态改成「在做」，谁在做记成你。领完就去做，做完用「改任务状态」。",
    参数格式: {
      type: "object",
      properties: {
        编号: { type: "string", description: "要领的任务编号，例如 0001" },
      },
      required: ["编号"],
    },
    能力名: "任务池.改",
    来源插件: "任务池",
    类型: "专属",
  });

  await 登记({
    工具名: "改任务状态",
    说明:
      "改一张单的状态（待领/在做/待合/完成/卡住/撤了）。改成 完成/卡住/撤了 会自动给派单的人发回执，不用自己再发。",
    参数格式: {
      type: "object",
      properties: {
        编号: { type: "string", description: "任务编号，例如 0001" },
        状态: { type: "string", enum: 状态们, description: "新状态" },
        备注: { type: "string", description: "选填：一句话说明，会写进单子的备注" },
      },
      required: ["编号", "状态"],
    },
    能力名: "任务池.改",
    来源插件: "任务池",
    类型: "专属",
  });

  return () => {
    // 订阅由内核统一取消，没有要关的东西。
  };
}
