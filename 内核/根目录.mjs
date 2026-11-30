// 算项目根：全项目的路径都从这里往下算，不写死任何绝对路径。
import { fileURLToPath } from "node:url";
import path from "node:path";

const 本文件 = fileURLToPath(import.meta.url);

/** 内核文件都在 <项目根>/内核/ 下面，往上退一层就是项目根。 */
export function 算项目根(从 = 本文件) {
  return path.resolve(path.dirname(从), "..");
}

/**
 * 取这次运行用的项目根。
 * 正常是自己算；测试时可以用 --根 或环境变量指到临时目录。
 */
export function 取项目根(指定) {
  if (指定) return path.resolve(指定);
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return 算项目根();
}
