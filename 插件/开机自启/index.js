// 开机自启插件：只负责 macOS 的 launchd；装、卸、查状态都做成能力，setup 也能直接用它。
import path from "node:path";
import { 卸, 装, 状态, 算角色标识, 算项目根, 规整角色 } from "./launchd.mjs";

export async function setup(ctx) {
  const 根 = 算项目根();

  function 取根(参数 = {}) {
    const 项目根 = typeof 参数.根 === "string" && 参数.根.trim() ? 参数.根.trim() : 根;
    return path.isAbsolute(项目根) ? 项目根 : path.resolve(根, 项目根);
  }

  /** 给了标识就用标识；没给就按角色算（不传角色＝叹生，跟以前一样）。 */
  function 算标识(项目根, 参数 = {}) {
    const 标识 = typeof 参数.标识 === "string" && 参数.标识.trim() ? 参数.标识.trim() : "";
    return 标识 || 算角色标识(项目根, 规整角色(参数.角色));
  }

  ctx.注册能力("开机自启.装", async (参数 = {}) => {
    return 装({
      根: 取根(参数),
      家目录: 参数.家目录,
      标识: 参数.标识,
      角色: 参数.角色,
    });
  });

  ctx.注册能力("开机自启.卸", async (参数 = {}) => {
    return 卸({ 家目录: 参数.家目录, 标识: 算标识(取根(参数), 参数) });
  });

  ctx.注册能力("开机自启.状态", async (参数 = {}) => {
    return 状态({ 家目录: 参数.家目录, 标识: 算标识(取根(参数), 参数) });
  });

  return () => {
    // 没有定时器，也没有要关的东西。
  };
}
