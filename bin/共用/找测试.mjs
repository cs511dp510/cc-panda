// 找测试 + 怎么跑：这两件事只在这里判一次。
// bin/check（看哪些文件里可能有「欠测试」标记）和 bin/test（真去跑）都 import 它，
// 别处不许再写第二份遍历或第二份判定——同一笔账只许一处权威（总宪法）。
//
// 范围（改范围只改这一个文件）：
//   测试/ 底下递归的所有 .test.mjs  → 类型 "test.mjs"
//   插件/<名字>/测试/ 底下递归的所有 .test.mjs → 类型 "test.mjs"
//   插件/<名字>/selftest.js → 类型 "selftest.js"
import fs from "node:fs";
import path from "node:path";

/** 两种测试文件。别拿字符串散着写，调用方要判断类型就比这里。 */
export const 类型们 = Object.freeze({ 测试: "test.mjs", 自检: "selftest.js" });

/** 自检那两趟各自的超时（毫秒）。 */
export const 自检超时毫秒 = 60000;

// 排序用码点顺序（就是 Array.sort() 的默认比较），跟以前落盘的清单一致：
// 换成本地化比较会让清单的次序变一下，对账文件就得跟着变，白丢一个能对上的基准。
function 按路径排序(甲, 乙) {
  return 甲 < 乙 ? -1 : 甲 > 乙 ? 1 : 0;
}

function 收测试文件(目录, 结果) {
  if (!fs.existsSync(目录)) return;
  let 项们;
  try {
    项们 = fs.readdirSync(目录, { withFileTypes: true });
  } catch {
    return;
  }
  for (const 项 of 项们) {
    const 位置 = path.join(目录, 项.name);
    if (项.isDirectory()) 收测试文件(位置, 结果);
    else if (项.isFile() && 项.name.endsWith(".test.mjs")) {
      结果.push({ 路径: 位置, 类型: 类型们.测试 });
    }
  }
}

/**
 * 找出一个根底下所有要跑的测试文件。
 * @param {string} 根 项目根（真实项目，或者测试用的临时根）
 * @returns {{路径: string, 类型: "test.mjs" | "selftest.js"}[]} 绝对路径，按路径排好序
 */
export function 清单(根) {
  const 结果 = [];
  收测试文件(path.join(根, "测试"), 结果);

  const 插件根 = path.join(根, "插件");
  let 插件们 = [];
  try {
    插件们 = fs
      .readdirSync(插件根, { withFileTypes: true })
      .filter((项) => 项.isDirectory())
      .map((项) => 项.name);
  } catch {
    插件们 = [];
  }
  for (const 名字 of 插件们.sort(按路径排序)) {
    收测试文件(path.join(插件根, 名字, "测试"), 结果);
    const 自检 = path.join(插件根, 名字, "selftest.js");
    if (fs.existsSync(自检)) 结果.push({ 路径: 自检, 类型: 类型们.自检 });
  }

  return 结果.sort((甲, 乙) => 按路径排序(甲.路径, 乙.路径));
}

/**
 * 一条清单项要跑几趟、每趟的参数和期望。
 * 「怎么跑」这个判断也不许留在调用方，否则改一处忘一处不会有任何东西红。
 *
 * 也可以直接丢整个清单进来（数组），那样 .test.mjs 会合成一趟跑（--test 一次带多个文件），
 * 每个自检仍然各自两趟——趟数跟以前一样，不因为抽模块就变多。
 *
 * @param {object|object[]} 项 清单里的一条，或者整张清单
 * @returns {{说明: string, 参数: string[], 工作目录: string|null, 超时毫秒: number|null,
 *            期望成功: boolean, 未过算几条: number}[]}
 *   工作目录为 null 表示「用调用方给的根」（只有合起来跑全部测试那一趟是这样）。
 */
export function 执行计划(项) {
  const 项们 = Array.isArray(项) ? [...项] : [项];
  const 趟们 = [];

  const 测试文件们 = 项们
    .filter((一) => 一?.类型 === 类型们.测试)
    .map((一) => 一.路径)
    .sort(按路径排序);
  if (测试文件们.length > 0) {
    趟们.push({
      说明: `全部测试（${测试文件们.length} 个文件）`,
      // --test-force-exit：跑完就退，不等残留句柄。
      // 2026-11-17 的现场：`node --test` 那边「一个子进程都没有、也没开任何连接」，却挂到 600 秒被超时杀掉。
      // 那是「测试全跑完了、进程不肯退」，不是测试慢。加上这个之后挂住会变成「很快退出」。
      参数: ["--test", "--test-force-exit", "--test-concurrency=1", ...测试文件们],
      工作目录: null,
      超时毫秒: null,
      期望成功: true,
      未过算几条: -1, // -1 = 按输出里的 fail 数算，没有输出就看退出码
    });
  }

  const 自检们 = 项们
    .filter((一) => 一?.类型 === 类型们.自检)
    .sort((甲, 乙) => 按路径排序(甲.路径, 乙.路径));
  for (const 一 of 自检们) {
    const 目录 = path.dirname(一.路径);
    const 名字 = path.basename(目录);
    趟们.push({
      说明: `自检 ${名字}（正常）`,
      参数: ["selftest.js"],
      工作目录: 目录,
      超时毫秒: 自检超时毫秒,
      期望成功: true,
      未过算几条: 1,
    });
    趟们.push({
      说明: `自检 ${名字}（坏样本）`,
      参数: ["selftest.js", "--坏样本"],
      工作目录: 目录,
      超时毫秒: 自检超时毫秒,
      期望成功: false, // 坏样本必须真报错，不报就是这条没过
      未过算几条: 1,
      // 只有坏样本趟要求输出带「按预期」标记：光看退出非 0，空输出 + 退出 1 也能冒充过去（0113）。
      坏样本: true,
    });
  }

  return 趟们;
}
