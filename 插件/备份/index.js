// 备份插件（版本之子专属）：提供「备份.跑」，登记「备份」工具，没配目的地就醒目报出来。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建备份 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

const 默认设置 = {
  备份目的地: "",
  超过几天没更新就报: 2,
  备份排除: ["\\.DS_Store$"],
  备份保留天数: 14,
};

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/备份 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

/** 默认设置 + config/本机.json 的同名字段；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 结果 = { ...默认 };
  if (覆盖 && typeof 覆盖 === "object" && !Array.isArray(覆盖)) {
    for (const 键 of Object.keys(默认)) {
      if (覆盖[键] !== undefined) 结果[键] = 覆盖[键];
    }
  }
  const 数 = Number(结果.超过几天没更新就报);
  const 保留 = Number(结果.备份保留天数);
  const 排除 = Array.isArray(结果.备份排除) ? 结果.备份排除 : [];
  return {
    备份目的地:
      typeof 结果.备份目的地 === "string" ? 结果.备份目的地.trim() : "",
    超过几天没更新就报:
      Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 默认.超过几天没更新就报,
    备份排除: 排除.filter((项) => typeof 项 === "string" && 项.trim()),
    备份保留天数: Number.isFinite(保留) && 保留 >= 1 ? Math.floor(保留) : 默认.备份保留天数,
  };
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 默认 = { ...默认设置, ...(读json(path.join(插件目录, "默认设置.json")) ?? {}) };
  const 文件配置 = 读json(path.join(根, "config", "本机.json")) ?? {};
  const 设置 = 合设置(默认, {
    ...文件配置,
    ...(ctx.配置 && typeof ctx.配置 === "object" ? ctx.配置 : {}),
  });

  const 备份 = 建备份({ 根, 配置: 设置 });

  // 启动小结要看见：备份目的地没配就醒目说一声，不自己挑地方。
  if (!设置.备份目的地) {
    console.log("⚠ 备份目的地没配，要主人定：备份放哪");
    ctx.发事件("备份.没配", { 原因: "备份目的地没配" });
  }

  ctx.注册能力("备份.跑", () => 备份.跑());

  let 登记 = null;
  try {
    登记 = await ctx.取能力("发动机.登记工具");
  } catch {
    登记 = null;
  }
  if (登记) {
    await 登记({
      工具名: "备份",
      说明:
        "把不可再生的部分（板块、共享、个人层、宪法、快照台账）增量复制到备份目的地；目标里多出来的不删。没配目的地会报出来。",
      参数格式: {
        type: "object",
        properties: {},
      },
      能力名: "备份.跑",
      来源插件: "备份",
      类型: "专属",
    });
  }

  return () => {
    // 没有定时器；每天一次由心跳以后触发。
  };
}
