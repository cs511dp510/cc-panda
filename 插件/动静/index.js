// 动静插件：把「某个时间之后」叹生里发生的事收成一串，给脑壳当秘书用。
// 只读别处的东西，不写别人的文件；读不到的那处跳过，不报错。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/动静 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  // 核心模块也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建动静, 读默认设置 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const 动静 = 建动静({
    根: 算项目根(),
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    取能力: (名) => ctx.取能力(名),
    日志: (消息, 数据) => {
      try {
        ctx.发事件("动静.日志", { 消息, 数据 });
      } catch {
        // 没接事件总线也不影响收动静。
      }
    },
  });

  ctx.注册能力("动静.自从", (参数) => 动静.自从(参数));

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
