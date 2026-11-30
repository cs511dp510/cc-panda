// 身份插件：提供「身份.生成」能力。
// 生成函数在 生成.mjs 里；板块插件不能直接 import 别的插件，只能按名字要这个能力。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 生成身份卡, 生成板块画像, 读总宪法版本 } from "./生成.mjs";
import { 写 as 重新生成身份文件 } from "./体检.js";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/身份 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

/** 代码根：bin/check 里指代码仓库；平时就是项目根。 */
function 算代码根(根) {
  if (process.env.TANSHENG_CODE_ROOT) return path.resolve(process.env.TANSHENG_CODE_ROOT);
  return 根;
}

function 验证板块目录(根, 值) {
  if (typeof 值 !== "string" || !值.trim()) throw new Error("要写明板块目录");
  const 目录 = path.isAbsolute(值) ? path.normalize(值) : path.resolve(根, 值);
  const 板块根 = path.join(根, "板块");
  if (path.dirname(目录) !== 板块根) {
    throw new Error(`板块目录必须是 板块/<名字> 这一层：${值}`);
  }
  return 目录;
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 代码根 = 算代码根(根);

  // 跟 bin/check --写 里身份那部分一样：把所有板块的身份卡和板块画像重新生成。
  ctx.注册能力("身份.刷新", async () => {
    const 动作 = await 重新生成身份文件({ 根, 代码根 });
    return { 刷新了: 动作.length, 动作 };
  });

  ctx.注册能力("身份.生成", async (参数 = {}) => {
    const 板块目录 = 验证板块目录(根, 参数.板块目录 ?? 参数.目录);
    const 信息 = {
      总宪法版本: 参数.总宪法版本 ?? 读总宪法版本(根),
      对话编号: 参数.对话编号,
      插件清单: 参数.插件清单,
      公共插件: 参数.公共插件,
      专属插件: 参数.专属插件,
      项目: 参数.项目,
    };
    return {
      身份卡: 生成身份卡(板块目录, 信息),
      板块画像: 生成板块画像(板块目录, 信息),
    };
  });
}
