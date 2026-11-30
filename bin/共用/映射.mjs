#!/usr/bin/env node
// 验收的分段跑测试：改了什么 → 该跑哪些测试（副本里只跑这些），全量留到合完在主目录跑。
//
// 放这儿（bin/共用/）而不是插件里，是因为插件不许 import 自己文件夹外面的东西；
// 这一份跟 找测试.mjs 同一个目录，正大光明 import 它，不跨插件。
// 插件那边（验收）用子进程调这份的命令行，见文件末尾的入口。
//
// 「哪些测试文件存在」只由 找测试.mjs 的 清单(根) 算，这里只负责「改动路径 → 从清单里挑哪些」。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 清单, 类型们 } from "./找测试.mjs";

/** 副本里跑全量时给的拒绝理由：逐字写，别改（测试和台账都对它）。 */
export const 副本全量理由 = "副本里不许跑全量，改跑相关测试；全量由验收合完在主目录跑";

/** 挑不出测试文件时，写进台账的说法。 */
export const 没找到测试说法 = "没找到对应测试，按没测处理";

/** 相关测试命令里的文件占位：默认 ["bin/test","--只跑","{文件}"]，几个文件用逗号拼成一串。 */
export const 文件占位 = "{文件}";

// 测试文件的后缀：跟 找测试.mjs 的「类型们」是同一笔账，测试里有一条断言两边相等。
export const 测试文件后缀们 = Object.freeze([`.${类型们.测试}`, 类型们.自检]);

function 转斜杠(相对) {
  return 相对.split(path.sep).join("/");
}

function 归一(文件) {
  return 转斜杠(String(文件).trim()).replace(/^\.\//, "");
}

/**
 * 改动文件 → 副本里该跑的测试文件（相对副本的路径，码点排序）。
 *
 * | 改动在哪 | 挑哪些 |
 * |---|---|
 * | 插件/<名字>/ 下 | 插件/<名字>/selftest.js + 插件/<名字>/测试/**\/*.test.mjs + 测试/<名字>*.test.mjs |
 * | 界面/ 下 | 测试/界面外壳.test.mjs |
 * | bin/ 或 内核/ 下 | 测试/ 下所有 .test.mjs |
 * | 别的（文档、config、板块、共享） | 空数组（调用方按「没测处理」写进理由） |
 *
 * 只挑清单里真有的文件：文件不存在就是不存在，不凭规则瞎报。
 */
export function 相关测试文件(副本, 改动文件们) {
  const 改动 = (Array.isArray(改动文件们) ? 改动文件们 : [])
    .filter((一) => typeof 一 === "string" && 一.trim())
    .map(归一);
  const 清单项 = 清单(副本).map((项) => ({
    路径: 项.路径,
    类型: 项.类型,
    相对: 归一(path.relative(副本, 项.路径)),
  }));
  const 有的 = new Set(清单项.map((一) => 一.相对));

  const 挑 = new Set();
  let 全部测试 = false;
  for (const 文件 of 改动) {
    const 插件 = /^插件\/([^/]+)\//.exec(文件);
    if (插件) {
      const 名字 = 插件[1];
      const 前缀 = `插件/${名字}/`;
      for (const 一 of 清单项) {
        if (一.相对.startsWith(前缀)) 挑.add(一.相对);
        // 顶层 测试/<插件名>*.test.mjs 也是这个插件的测试（比如 插件/派活 → 测试/派活验收.test.mjs）。
        else if (
          一.类型 === 类型们.测试 &&
          一.相对.startsWith("测试/") &&
          !一.相对.slice("测试/".length).includes("/") &&
          一.相对.slice("测试/".length).startsWith(名字)
        ) {
          挑.add(一.相对);
        }
      }
      continue;
    }
    if (文件.startsWith("界面/")) {
      挑.add("测试/界面外壳.test.mjs");
      continue;
    }
    if (文件.startsWith("bin/") || 文件.startsWith("内核/")) {
      全部测试 = true;
      continue;
    }
  }

  if (全部测试) {
    for (const 一 of 清单项) {
      if (一.类型 === 类型们.测试 && 一.相对.startsWith("测试/")) 挑.add(一.相对);
    }
  }

  return [...挑].filter((一) => 有的.has(一)).sort();
}

/** 一条命令的参数里有没有具体的测试文件路径（白名单判据，不看命令叫什么名字）。 */
export function 命令里有具体测试(命令) {
  if (!Array.isArray(命令)) return false;
  return 命令.slice(1).some(
    (项) =>
      typeof 项 === "string" &&
      项.split(",").some((片) => {
        const 干净 = 片.trim();
        return 测试文件后缀们.some((尾) => 干净.endsWith(尾));
      }),
  );
}

/**
 * 副本里跑测试前的白名单硬拦：命令参数里没有具体测试文件路径就不许跑。
 * 不判「像不像 bin/test」（黑名单思路，开关改名就失灵）。
 */
export function 判副本测试命令(命令) {
  if (命令里有具体测试(命令)) return { 放行: true, 理由: "" };
  return { 放行: false, 理由: 副本全量理由 };
}

/**
 * 相关测试命令 = 设置里的命令模板，把 {文件} 换成挑出来的测试文件。
 * 不写占位就在命令末尾追加文件（`node --test`、`node 相关测试.mjs` 这种）。
 * 文件为空时，占位那一段整个去掉（这时调用方本来也不会跑）。
 */
export function 组相关测试命令(设置 = {}, 测试文件们 = []) {
  const 前缀 = Array.isArray(设置?.相关测试命令) ? 设置.相关测试命令 : [];
  const 文件们 = Array.isArray(测试文件们) ? 测试文件们 : [];
  const 有占位 = 前缀.some((项) => typeof 项 === "string" && 项.includes(文件占位));
  if (!有占位) {
    if (文件们.length === 0) return [...前缀];
    return [...前缀, ...文件们];
  }
  const 结果 = [];
  for (const 项 of 前缀) {
    if (typeof 项 !== "string" || !项.includes(文件占位)) {
      结果.push(项);
      continue;
    }
    if (文件们.length === 0) continue;
    结果.push(项.replace(文件占位, 文件们.join(",")));
  }
  return 结果;
}

// ── 命令行入口（插件用子进程调这个，不 import）────────────────────────────────
//
//   node bin/共用/映射.mjs --json <副本根> --改动 <路径...>   打印相关测试文件（JSON 数组）
//   node bin/共用/映射.mjs --判命令 '<命令 JSON 数组>'        打印 {放行, 理由}
//   node bin/共用/映射.mjs --组命令 '<前缀 JSON 数组>' '<文件 JSON 数组>'  打印 {命令}
//
// 出错就往 stderr 打 {"错误": "..."}，退出码 2（调用方按不合处理，不瞎猜）。

export function 用法() {
  return [
    "用法：node bin/共用/映射.mjs [选项]",
    "  --json <副本根> --改动 <路径...>        打印相关测试文件的 JSON 数组",
    "  --判命令 '<命令 JSON 数组>'              打印 {放行, 理由}",
    "  --组命令 '<前缀 JSON 数组>' '<文件 JSON 数组>'  打印 {命令}",
    "  --帮助, -h                               看这份说明",
  ].join("\n");
}

function 要值(参数们, 序, 名) {
  const 值 = 参数们[序];
  if (值 === undefined) throw new Error(`${名} 后面要跟一个值`);
  return 值;
}

function 读数组(文本, 名) {
  let 值;
  try {
    值 = JSON.parse(文本);
  } catch {
    throw new Error(`${名} 得是 JSON 数组，给的是：${文本}`);
  }
  if (!Array.isArray(值)) throw new Error(`${名} 得是 JSON 数组，给的是：${文本}`);
  return 值;
}

/** 把命令行参数变成结果。测试直接调这个，不跑子进程。 */
export function 执行(参数们 = []) {
  const 参数 = Array.isArray(参数们) ? 参数们 : [];
  if (参数.includes("--帮助") || 参数.includes("-h")) return { 帮助: 用法() };

  if (参数.includes("--json")) {
    const 副本 = 要值(参数, 参数.indexOf("--json") + 1, "--json");
    const 改动序 = 参数.indexOf("--改动");
    if (改动序 < 0) throw new Error("--json 还要跟 --改动 <路径...>");
    return 相关测试文件(副本, 参数.slice(改动序 + 1));
  }

  if (参数.includes("--判命令")) {
    const 序 = 参数.indexOf("--判命令");
    const 命令 = 读数组(要值(参数, 序 + 1, "--判命令"), "--判命令");
    return 判副本测试命令(命令);
  }

  if (参数.includes("--组命令")) {
    const 序 = 参数.indexOf("--组命令");
    const 前缀 = 读数组(要值(参数, 序 + 1, "--组命令 前缀"), "--组命令 前缀");
    const 文件们 = 读数组(要值(参数, 序 + 2, "--组命令 文件"), "--组命令 文件");
    return { 命令: 组相关测试命令({ 相关测试命令: 前缀 }, 文件们) };
  }

  throw new Error(`不认识的参数：${参数.join(" ") || "（空）"}\n${用法()}`);
}

function 是直接跑的() {
  const 本文件 = fileURLToPath(import.meta.url);
  const 入口 = process.argv[1];
  if (!入口) return false;
  try {
    return fs.realpathSync(入口) === fs.realpathSync(本文件);
  } catch {
    return path.resolve(入口) === path.resolve(本文件);
  }
}

if (是直接跑的()) {
  try {
    const 结果 = 执行(process.argv.slice(2));
    if (结果.帮助) {
      process.stdout.write(`${结果.帮助}\n`);
    } else {
      process.stdout.write(JSON.stringify(结果));
    }
  } catch (错误) {
    process.stderr.write(`${JSON.stringify({ 错误: 错误?.message ?? String(错误) })}\n`);
    process.exitCode = 2;
  }
}
