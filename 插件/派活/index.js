// 派活插件：把「在副本里起一个干活工具」做成能力和工具，装给锤子。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建派活, 算项目根 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

export async function setup(ctx) {
  const 派活 = 建派活({
    根: 算项目根(),
    插件目录,
    配置: ctx.配置 ?? {},
    发事件: (名, 数据) => ctx.发事件(名, 数据),
  });

  ctx.注册能力("派活.派", (参数) => 派活.派(参数));

  const 登记 = await ctx.取能力("发动机.登记工具");
  await 登记({
    工具名: "派活",
    说明:
      "在一个 git 仓库的副本里起一个干活工具（默认 opencode），派完马上返回。仓库里的 .副本/ 必须先被 .gitignore 忽略。同时最多开几个由设置「同时最多开」决定（默认 3 个），超了拒开；同一个名字连续失败 2 次会挂起，再派直接拒开。干完会发「派活.干完」事件，验收插件接着判档、跑测试、合并。",
    参数格式: {
      type: "object",
      properties: {
        仓库: {
          type: "string",
          description: "要干活的 git 仓库路径，相对项目根或绝对路径；叹生自己就是 .",
        },
        名字: {
          type: "string",
          description: "这活的名字，用来建分支 派活/<名字> 和副本 .副本/<名字>；只许中文、字母、数字、点、下划线、横线",
        },
        提示: {
          type: "string",
          description:
            "给干活工具的任务说明。要分开写「现象」「照哪做」「怎么验」三样，缺一样直接退回、不建副本；老式一行活「改 <文件>：<内容>」或「造插件 <名字>：<说明>」照旧收。",
        },
        工具: {
          type: "string",
          description: "选填：用哪个派活工具，默认按设置里的「默认工具」；测试用「假」",
        },
        模型: { type: "string", description: "选填：模型，默认按设置里的「默认模型」" },
      },
      required: ["仓库", "名字", "提示"],
    },
    能力名: "派活.派",
    来源插件: "派活",
    类型: "专属",
  });

  return () => {
    // 子进程故意不杀：派出去的活得让它跑完，验收会接着管。
  };
}
