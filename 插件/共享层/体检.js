// bin/check 的一项：项目归属只认 共享/项目清单.json；总索引里的指针都要指得到；
// 权限.json 只当兜底表的覆盖，逐键比对「兜底里的键一个都不能少」。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 体检共享层, 确保共享层, 检查权限表缺键 } from "./核心.mjs";

const 插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** bin/check --写 调用：把共享层缺的空模板补上，已有的不动。 */
export async function 写({ 根 }) {
  const { 新建 } = 确保共享层(根);
  if (新建.length === 0) return ["共享层：模板都齐了，没有要补的"];
  return 新建.map((相对) => `共享层：补上了 ${相对}`);
}

/** bin/check 调用：返回问题列表。 */
export async function 体检({ 根 }) {
  const 权限问题 = 检查权限表缺键(path.join(插件目录, "权限.json"));
  return [...体检共享层({ 根 }), ...权限问题];
}
