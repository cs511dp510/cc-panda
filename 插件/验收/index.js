// 验收插件：判档、跑测试、合并、后台审核。
// 订阅派活.干完：退出码 0 就自动验并合。别的插件只用能力名跟它说话。
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

export async function setup(ctx) {
  // 核心模块也带版本号导入：换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建验收, 算项目根 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const 验收 = 建验收({
    根: 算项目根(),
    插件目录,
    配置: ctx.配置 ?? {},
    取能力: (名) => ctx.取能力(名),
    订阅: (名, 处理) => ctx.订阅(名, 处理),
    发事件: (名, 数据) => ctx.发事件(名, 数据),
  });

  ctx.注册能力("验收.判档", (参数) => 验收.判档(参数));
  ctx.注册能力("验收.验并合", (参数) => 验收.验并合(参数));

  ctx.订阅("派活.干完", async (数据) => {
    if (Number(数据?.退出码) !== 0) {
      验收.记派活失败(数据);
      return;
    }
    try {
      await 验收.验并合({
        仓库: 数据?.仓库,
        分支: 数据?.分支,
        名字: 数据?.名字,
        派的人: 数据?.派的人,
      });
    } catch (错误) {
      ctx.发事件("验收.出错", {
        名字: 数据?.名字 ?? null,
        分支: 数据?.分支 ?? null,
        错误: 错误?.message ?? String(错误),
      });
    }
  });

  return () => {
    // 合并队列和后台审核都是 Promise，没有定时器要清；不用手动收。
  };
}
