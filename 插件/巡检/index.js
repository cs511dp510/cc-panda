// 巡检插件（版本之子专属）：提供「巡检.跑」，登记「巡检」工具，启动时认机器。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

const 默认设置 = {
  巡检范围: ["~"],
  巡检深度: 4,
  扫描时间上限毫秒: 20000,
  大户取前几: 10,
  可再生产出上限: 200,
  主动删: false,
  du超时毫秒: 15000,
};

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/巡检 → 项目根）。 */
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

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 默认设置 + config/本机.json 的同名字段；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 结果 = { ...默认 };
  if (覆盖 && typeof 覆盖 === "object" && !Array.isArray(覆盖)) {
    for (const 键 of Object.keys(默认)) {
      if (覆盖[键] !== undefined) 结果[键] = 覆盖[键];
    }
  }

  // 巡检范围写坏了就原样留着，让「巡检.跑」报错；不能悄悄退回 ["~"] 去扫整个家目录。
  const 范围 = Array.isArray(结果.巡检范围)
    ? 结果.巡检范围.filter((项) => typeof 项 === "string" && 项.trim()).map((项) => 项.trim())
    : 结果.巡检范围;
  return {
    巡检范围: 范围 === undefined ? [...默认.巡检范围] : 范围,
    巡检深度: Number.isInteger(结果.巡检深度) && 结果.巡检深度 >= 0 ? 结果.巡检深度 : 默认.巡检深度,
    扫描时间上限毫秒: 取正整数(结果.扫描时间上限毫秒, 默认.扫描时间上限毫秒),
    大户取前几: 取正整数(结果.大户取前几, 默认.大户取前几),
    可再生产出上限: 取正整数(结果.可再生产出上限, 默认.可再生产出上限),
    主动删: 结果.主动删 === true,
    du超时毫秒: 取正整数(结果.du超时毫秒, 默认.du超时毫秒),
  };
}

export async function setup(ctx) {
  // 核心也带版本号导入：热换插件时只给入口带版本，子模块会命中旧缓存（别的插件踩过）。
  const { 建巡检 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const 根 = 算项目根();
  const 默认 = { ...默认设置, ...(读json(path.join(插件目录, "默认设置.json")) ?? {}) };
  const 文件配置 = 读json(path.join(根, "config", "本机.json")) ?? {};
  const 原始配置 = {
    ...文件配置,
    ...(ctx.配置 && typeof ctx.配置 === "object" ? ctx.配置 : {}),
  };
  const 设置 = 合设置(默认, 原始配置);

  const 巡检 = 建巡检({
    根,
    // 设置只管本插件自己的开关；库路径这类别的字段要原样带上。
    配置: { ...原始配置, ...设置 },
    取能力: (名) => ctx.取能力(名),
  });

  let 认机器结果 = null;
  try {
    认机器结果 = await 巡检.认机器();
  } catch (错误) {
    ctx.发事件("巡检.认机器失败", { 错误: 错误?.message ?? String(错误) });
  }
  if (认机器结果?.变了) {
    ctx.发事件("巡检.换了机器", {
      旧: 认机器结果.旧,
      新: 认机器结果.新,
      搬: 认机器结果.搬?.方式 ?? null,
    });
    // 巡检在后台跑，不卡启动。
    void 认机器结果.扫描?.catch?.(() => {});
  }

  ctx.注册能力("巡检.跑", (参数) => 巡检.跑(参数));

  let 登记 = null;
  try {
    登记 = await ctx.取能力("发动机.登记工具");
  } catch {
    登记 = null;
  }
  if (登记) {
    await 登记({
      工具名: "巡检",
      说明:
        "看磁盘剩多少、最大的文件夹、可再生的垃圾（缓存、临时、编译产物、过期安装包、日志）。默认只看不删：把可清理的垃圾列出来。删东西要先问主人，他点头后再传「主动删: true」，才会删进回收站并在通知板记一行。",
      参数格式: {
        type: "object",
        properties: {
          主动删: {
            type: "boolean",
            description: "选填：默认 false，只看不删；主人点头以后才传 true，把明确的垃圾删进回收站",
          },
        },
      },
      能力名: "巡检.跑",
      来源插件: "巡检",
      类型: "专属",
    });
  }

  return () => {
    // 没有定时器；换机器后的后台巡检自己会跑完。
  };
}
