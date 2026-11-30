// 看门狗进程通过 bin/call 叫叹生的能力；叹生没在跑就如实说出来，不算插件失败。
import { spawnSync } from "node:child_process";
import path from "node:path";

/**
 * 建一个「叫能力」函数。返回：
 *   成功：true/false
 *   没在跑：true 表示 bin/call 说叹生没在跑
 *   结果：能力返回的东西
 *   错误：失败时给人看的一句话
 */
export function 建叫能力({ 代码根, 根, 配置路径, 超时秒 = 60 } = {}) {
  if (!代码根) throw new Error("叫能力需要代码根");
  if (!根) throw new Error("叫能力需要项目根");
  const 脚本 = path.join(代码根, "bin", "call");
  const 超时毫秒 = Math.max(1, Number(超时秒) || 60) * 1000;

  return async function 叫能力(能力名, 参数 = {}) {
    const 结果 = spawnSync(
      process.execPath,
      [
        脚本,
        能力名,
        JSON.stringify(参数 ?? {}),
        "--根",
        根,
        ...(配置路径 ? ["--配置", 配置路径] : []),
      ],
      {
        cwd: 根,
        encoding: "utf8",
        timeout: 超时毫秒,
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    if (结果.error) {
      return {
        成功: false,
        没在跑: false,
        错误: `叫能力「${能力名}」没跑起来：${结果.error.message}`,
      };
    }

    const 标准输出 = String(结果.stdout ?? "").trim();
    const 标准错误 = String(结果.stderr ?? "").trim();

    if (结果.status !== 0) {
      // 叹生刚被杀/正在重启时，除了「叹生没在跑」，也可能冒出连接被重置这类底层错误；
      // 都算「这轮没叫上」，下轮再试，不要当成业务失败。
      const 没在跑 =
        /叹生没在跑|没人听|ECONNREFUSED|ECONNRESET|setTypeOfService|fetch failed/.test(
          标准错误,
        );
      return {
        成功: false,
        没在跑,
        错误: 标准错误 || `叫能力「${能力名}」退出码 ${结果.status}`,
      };
    }

    let 值 = null;
    if (标准输出) {
      try {
        值 = JSON.parse(标准输出);
      } catch {
        值 = 标准输出;
      }
    }
    return { 成功: true, 没在跑: false, 结果: 值 };
  };
}
