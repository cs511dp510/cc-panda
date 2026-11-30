// 共享层插件（公共）：谁能读写哪个文件、启动时补齐空模板。
// 权限表在 权限.json；认路径的写法照硬底线抄了一份，但不 import 它。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 读权限表, 合权限表, 建权限检查, 确保共享层 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/共享层 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 默认表 = 读权限表(path.join(插件目录, "权限.json"));
  // config/本机.json 里有「共享层权限」就按路径覆盖默认表，没写就用默认表。
  const 权限表 = 合权限表(默认表, ctx.配置?.共享层权限);
  const 权限 = 建权限检查({ 根, 权限表 });

  // 共享层缺什么补什么，已有的一个字不动。
  try {
    const { 新建 } = 确保共享层(根);
    if (新建.length > 0) {
      ctx.发事件("共享层.补了模板", { 新建 });
    }
  } catch (错误) {
    ctx.发事件("共享层.补模板失败", { 错误: 错误?.message ?? String(错误) });
  }

  ctx.注册能力("共享层.检查权限", async (参数 = {}) => 权限.检查(参数));
}
