// bin/check 的一项：查总宪法有没有缺节、被改过没升版本。
import { 体检总宪法 } from "./校验.mjs";

export async function 体检({ 根 }) {
  return 体检总宪法({ 根 }).问题;
}
