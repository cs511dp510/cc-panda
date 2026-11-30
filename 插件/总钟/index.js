// 总钟插件：把总钟核心装进内核，注册「总钟.敲一次」，启动每分钟敲钟。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建总钟, 读默认设置 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/总钟 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  const 总钟 = 建总钟({
    根: 算项目根(),
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    取能力: (名) => ctx.取能力(名),
    发事件: (名, 数据) => ctx.发事件(名, 数据),
    订阅: (名, 函数) => ctx.订阅(名, 函数),
  });

  ctx.注册能力("总钟.敲一次", (参数) => 总钟.敲一次(参数));
  总钟.启动();

  return 总钟.清理;
}
