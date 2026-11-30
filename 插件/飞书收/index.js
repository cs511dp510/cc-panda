// 飞书收插件入口：按设置起一条飞书长连接，收到消息记台账、回一句。
// 能力名表里暂时没有能挂的名字，所以这版不提供能力、不登记工具；只按设置后台收。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/飞书收 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  // 核心也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建飞书收, 读默认设置 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const 收 = 建飞书收({
    根: 算项目根(),
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    日志: (级别, 消息, 数据) => {
      try {
        ctx.发事件("飞书收.日志", { 级别, 消息, 数据 });
      } catch {
        // 没接事件总线也不影响收消息。
      }
    },
    // 接脑壳要用的两样：按能力名现取（不 import 别的插件），只订 对话.说完了。
    取能力: (名) => ctx.取能力(名),
    订阅: (名, 处理函数) => ctx.订阅(名, 处理函数),
  });

  const 结果 = await 收.起();
  if (!结果.连上了) {
    // 开关关着是正常情况；别的失败也只在事件里说一句，不让插件因此装不上。
    try {
      ctx.发事件("飞书收.状态", 结果);
    } catch {
      // 没接事件总线就算了。
    }
  }

  return () => 收.停();
}
