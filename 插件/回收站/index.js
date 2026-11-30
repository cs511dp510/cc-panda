// 回收站插件（版本之子专属）：提供「回收站.删」「回收站.找回」，并登记「删进回收站」工具。
// 删东西只归版本之子；别的板块要删，发派单过来，程序不额外拦。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建回收站 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

const 默认设置 = {
  回收站: "系统",
  du超时毫秒: 15000,
};

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/回收站 → 项目根）。 */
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

  const 回收站 = 结果.回收站 === "项目内" ? "项目内" : "系统";
  const 数 = Number(结果.du超时毫秒);
  return {
    回收站,
    du超时毫秒: Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 默认.du超时毫秒,
  };
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 默认 = { ...默认设置, ...(读json(path.join(插件目录, "默认设置.json")) ?? {}) };
  const 文件配置 = 读json(path.join(根, "config", "本机.json")) ?? {};
  const 原始配置 = {
    ...文件配置,
    ...(ctx.配置 && typeof ctx.配置 === "object" ? ctx.配置 : {}),
  };
  const 设置 = 合设置(默认, 原始配置);

  const 回收站 = 建回收站({
    根,
    // 设置只管本插件自己的开关；库路径这类别的字段要原样带上。
    配置: { ...原始配置, ...设置 },
    取能力: (名) => ctx.取能力(名),
  });

  ctx.注册能力("回收站.删", (参数) => 回收站.删(参数));
  ctx.注册能力("回收站.找回", (参数) => 回收站.找回(参数));

  let 登记 = null;
  try {
    登记 = await ctx.取能力("发动机.登记工具");
  } catch {
    登记 = null;
  }
  if (登记) {
    await 登记({
      工具名: "删进回收站",
      说明:
        "把文件或文件夹挪进回收站，能找回；不要用 rm 直接删。个人层和原来的资料库不能删。",
      参数格式: {
        type: "object",
        properties: {
          路径: { type: "string", description: "要删的文件或文件夹，绝对路径或相对项目根" },
          为什么: { type: "string", description: "为什么要删；会记进清理台账" },
        },
        required: ["路径", "为什么"],
      },
      能力名: "回收站.删",
      来源插件: "回收站",
      类型: "专属",
    });
  }

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
