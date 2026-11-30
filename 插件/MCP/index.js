// MCP 插件：把外部 MCP 服务器（stdio）的工具登记进发动机，让板块的模型能用。
// 加服务器只改 默认设置.json（或 config/本机.json 的「MCP」），不改代码。
// 默认关：开关: false 时一个服务器都不连，段开它也不影响现有行为。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 核心要现取：热加载只给入口带版本号，子模块会命中旧缓存（照 插件/帮手 的做法）。 */
function 取核心() {
  return import(`./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/MCP → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  const { 起, 合设置, 读默认设置, 造调用处理 } = await 取核心();
  const 设置 = 合设置(读默认设置(插件目录), ctx.配置 ?? {});

  // 插件自己的一份日志：写 data/插件/MCP/日志.jsonl，同时广播一条事件，界面/总钟想看也有。
  const 行们 = [];
  function 日志(级别, 消息, 数据) {
    try {
      行们.push(JSON.stringify({ 时间: new Date().toISOString(), 级别, 消息, 数据: 数据 ?? null }));
      if (行们.length > 200) 行们.splice(0, 行们.length - 200);
      ctx.写文件("data/插件/MCP/日志.jsonl", `${行们.join("\n")}\n`);
    } catch {
      // 日志写不下去也不能影响主流程。
    }
    try {
      ctx.发事件("MCP.日志", { 级别, 消息, 数据: 数据 ?? null });
    } catch {
      // 没接事件总线也不影响。
    }
  }

  if (设置.开关 !== true) {
    日志("关着", "MCP 开关是 false，这次一个服务器都不连");
    return () => {};
  }

  const 池 = await 起({
    设置,
    日志,
    写文件: (相对, 内容) => ctx.写文件(相对, 内容),
  });

  let 登记 = null;
  try {
    登记 = await ctx.取能力("发动机.登记工具");
  } catch (错误) {
    日志("没装", `取不到「发动机.登记工具」，MCP 工具这次登记不了：${错误?.message ?? 错误}`);
    await 池.关();
    return () => {};
  }

  // 「板块.找」按需取一次：它是「对话编号/对话名 → 真实板块名」的权威映射。
  // 取不到（比如测试里只装了发动机和 MCP）也不用崩，退成直接用调用者名字。
  let 找板块 = null;
  async function 取找板块() {
    if (找板块 !== null) return 找板块;
    try {
      找板块 = await ctx.取能力("板块.找");
    } catch {
      找板块 = false;
    }
    return 找板块;
  }

  for (const 工具 of 池.工具们) {
    const 前缀说明 = `MCP 服务器「${工具.服务器}」的工具 ${工具.原名}`;
    try {
      const 处理函数 = 造调用处理({
        池,
        服务器: 工具.服务器,
        工具: 工具.原名,
        取找板块,
        日志,
      });
      await 登记({
        工具名: 工具.工具名,
        说明: 工具.说明 ? `${前缀说明}：${工具.说明}` : `${前缀说明}（服务器没写说明）`,
        参数格式: 工具.参数格式,
        处理函数,
        来源插件: "MCP",
        类型: "专属",
      });
    } catch (错误) {
      日志("登记不了", `MCP 工具「${工具.工具名}」登记不了：${错误?.message ?? 错误}`, {
        工具名: 工具.工具名,
      });
    }
  }

  const 连上的 = 池.服务器们.filter((项) => 项.状态 === "连上").map((项) => 项.名字);
  日志("就绪", `MCP 连上 ${连上的.length}/${设置.服务器.length} 个服务器，登记 ${池.工具们.length} 个工具`, {
    服务器们: 池.服务器们,
  });

  return async () => {
    await 池.关();
  };
}
