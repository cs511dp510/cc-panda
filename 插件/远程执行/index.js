// 远程执行插件（专属）：把「在别的机器上跑命令」做成能力和工具，只给点名要了的板块。
// 开关关着就什么都不登记（回到没装这个插件的状态）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/远程执行 → 项目根）。 */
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

export async function setup(ctx) {
  // 子模块也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建远程, 合设置 } = await import(`./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const 默认设置 = 读默认设置();
  const 设置 = 合设置(默认设置, ctx.配置 ?? {});

  // 开关关着：不注册能力、不登记工具。
  if (!设置.开) return () => {};

  const 远程 = 建远程({
    根: 算项目根(),
    配置: ctx.配置 ?? {},
    默认设置,
  });

  ctx.注册能力("远程.跑", (参数) => 远程.跑(参数));
  ctx.注册能力("远程.看机器", (参数) => 远程.看机器(参数));

  // 登记成板块对话里能直接调的「工具」；没装发动机时跳过。
  let 登记 = null;
  try {
    登记 = await ctx.取能力("发动机.登记工具");
  } catch {
    登记 = null;
  }

  if (!登记) return () => {};

  await 登记({
    工具名: "远程.跑",
    说明:
      "在清单里的一台机器上跑一条命令（走 SSH）。机器清单在 config/本机.json 的「远程执行.机器」里，只有清单里的机器能连，清单外一律拒。" +
      "返回退出码、输出、用时（秒）、是否截断；超时会带「超时: true」、退出码 124。" +
      "命令里可以带管道和分号，交给对方机器的 shell 跑。",
    参数格式: {
      type: "object",
      properties: {
        机器: { type: "string", description: "必填：机器名，例如 机器甲（清单里的名字或别名）" },
        命令: { type: "string", description: "必填：要在对方机器上跑的命令，例如 df -h /" },
        超时秒: { type: "number", description: "选填：这条命令最多等几秒，默认按设置里的「超时秒」（15）" },
      },
      required: ["机器", "命令"],
    },
    能力名: "远程.跑",
    来源插件: "远程执行",
    类型: "专属",
  });

  await 登记({
    工具名: "远程.看机器",
    说明:
      "看清单里每台机器在不在：对每台跑一条轻命令（uname -n、uptime、df -h /），返回机器名、在线、用时（秒）、摘要。" +
      "连不上的标「连不上」，超时的标「连不上（超时）」，不抛异常。清单在 config/本机.json 的「远程执行.机器」里。",
    参数格式: {
      type: "object",
      properties: {
        超时秒: { type: "number", description: "选填：每台机器最多等几秒，默认按设置里的「超时秒」（15）" },
      },
    },
    能力名: "远程.看机器",
    来源插件: "远程执行",
    类型: "专属",
  });

  return () => {};
}
