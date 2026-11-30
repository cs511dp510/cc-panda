// 验收插件：按改动大小分小 / 中 / 大三档，跑测试、合并、后台审核。
// 判档、跑测试、合并都由程序做；大档换一个板块验收；后台审核只调模型问三个问题。
// 不 import 任何别的插件的代码，只按名字取能力。
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「验收」字段可以覆盖。 */
export const 默认设置 = {
  小档最多行: 50,
  小档最多文件: 3,
  相关测试命令: ["bin/test", "--只跑", "{文件}"],
  合后全量命令: ["bin/test"],
  审核模型: null,
  默认验收板块: "脑壳",
  默认干活板块: "锤子",
  等回执毫秒: 30 * 60 * 1000,
  等审核毫秒: 10 * 60 * 1000,
  审核准备毫秒: 200,
  测试超时毫秒: 10 * 60 * 1000,
  审核开关: true,
  审核最多字: 4000,
  拒改开场文件夹: true,
  派单走任务池: false,
  进不了池就走消息: true,
  任务池终态: ["完成", "卡住", "撤了"],
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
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
  return Number.isFinite(数) && 数 >= 0 ? Math.floor(数) : 兜底;
}

function 取正毫秒(值, 兜底) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0 ? Math.floor(数) : 兜底;
}

/** 开关只认真正的 true / false；别的值按默认算。 */
function 取开关(值, 兜底) {
  if (值 === true || 值 === false) return 值;
  return 兜底;
}

/** 命令参数表：数组就按数组（空数组就是没有额外参数），单个字符串就包成一条，别的用默认。 */
function 取参数表(值, 兜底) {
  if (Array.isArray(值)) {
    return 值.filter((项) => typeof 项 === "string" && 项.trim()).map((项) => 项.trim());
  }
  if (typeof 值 === "string" && 值.trim()) return [值.trim()];
  return [...兜底];
}

/** 状态名单：只留非空字符串；一个都没有就用默认。 */
function 取状态名单(值, 兜底) {
  if (!Array.isArray(值)) return [...兜底];
  const 名单 = 值
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
  return 名单.length > 0 ? 名单 : [...兜底];
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录 = 本插件目录) {
  const 文件 = path.join(插件目录, "默认设置.json");
  if (!fs.existsSync(文件)) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch (错误) {
    throw new Error(`验收的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("验收的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「验收」字段覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 结果 = { ...structuredClone(默认) };
  const 顶 = 是对象(覆盖) ? 覆盖 : {};
  for (const [键, 值] of Object.entries(顶)) {
    if (值 !== undefined) 结果[键] = 值;
  }

  const 命令 = Array.isArray(结果.相关测试命令)
    ? 结果.相关测试命令
        .filter((项) => typeof 项 === "string" && 项.trim())
        .map((项) => 项.trim())
    : [];
  if (命令.length === 0 && typeof 结果.相关测试命令 === "string" && 结果.相关测试命令.trim()) {
    命令.push(结果.相关测试命令.trim());
  }

  return {
    小档最多行: 取正整数(结果.小档最多行, 默认.小档最多行),
    小档最多文件: 取正整数(结果.小档最多文件, 默认.小档最多文件),
    相关测试命令: 命令.length > 0 ? 命令 : [...默认.相关测试命令],
    合后全量命令: 取参数表(结果.合后全量命令, 默认.合后全量命令),
    审核模型: 结果.审核模型 ?? null,
    默认验收板块:
      typeof 结果.默认验收板块 === "string" && 结果.默认验收板块.trim()
        ? 结果.默认验收板块.trim()
        : 默认.默认验收板块,
    默认干活板块:
      typeof 结果.默认干活板块 === "string" && 结果.默认干活板块.trim()
        ? 结果.默认干活板块.trim()
        : 默认.默认干活板块,
    等回执毫秒: 取正毫秒(结果.等回执毫秒, 默认.等回执毫秒),
    等审核毫秒: 取正毫秒(结果.等审核毫秒, 默认.等审核毫秒),
    审核准备毫秒: 取正整数(结果.审核准备毫秒, 默认.审核准备毫秒),
    测试超时毫秒: 取正毫秒(结果.测试超时毫秒, 默认.测试超时毫秒),
    审核开关: 结果.审核开关 !== false,
    审核最多字: 取正整数(结果.审核最多字, 默认.审核最多字),
    拒改开场文件夹: 结果.拒改开场文件夹 !== false,
    派单走任务池: 取开关(结果.派单走任务池, 默认.派单走任务池),
    进不了池就走消息: 取开关(结果.进不了池就走消息, 默认.进不了池就走消息),
    任务池终态: 取状态名单(结果.任务池终态, 默认.任务池终态),
  };
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/验收 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(本插件目录, "..", "..");
}

function 跑git(目录, 参数) {
  return spawnSync("git", ["-c", "core.quotepath=false", "-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 20 * 1024 * 1024,
  });
}

function git输出(目录, 参数) {
  const 结果 = 跑git(目录, 参数);
  if (结果.status !== 0) {
    const 说明 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`.trim();
    throw new Error(`git ${参数.join(" ")} 失败：${说明 || "没有输出"}`);
  }
  return String(结果.stdout ?? "").trim();
}

/** 仓库路径：相对项目根或绝对路径；必须是 git 仓库，返回真实的绝对路径。 */
export function 解析仓库(根, 仓库参数) {
  const 输入 = typeof 仓库参数 === "string" && 仓库参数.trim() ? 仓库参数.trim() : ".";
  const 候选 = path.isAbsolute(输入) ? path.normalize(输入) : path.resolve(根, 输入);
  let 状态;
  try {
    状态 = fs.statSync(候选);
  } catch {
    throw new Error(`找不到仓库：${输入}`);
  }
  if (!状态.isDirectory()) throw new Error(`仓库不是一个文件夹：${输入}`);

  const 顶 = 跑git(候选, ["rev-parse", "--show-toplevel"]);
  if (顶.status !== 0) throw new Error(`不是 git 仓库：${输入}`);
  const 真实 = String(顶.stdout ?? "").trim();
  if (!真实) throw new Error(`git 没给出仓库根目录：${输入}`);
  try {
    return fs.realpathSync(真实);
  } catch {
    return path.resolve(真实);
  }
}

/** 分支名要当 git 引用用；不许奇怪写法，免得把命令弄坏。 */
export function 验证分支(分支) {
  const 结果 = String(分支 ?? "").trim();
  if (!结果) throw new Error("要写明「分支」");
  if (结果.startsWith("-") || 结果.includes("..") || 结果.startsWith("/") || 结果.endsWith("/")) {
    throw new Error(`分支名不对：${分支}`);
  }
  if (!/^[\p{L}\p{N}._/-]+$/u.test(结果)) {
    throw new Error("分支名只能用中文、字母、数字、点、下划线、横线、斜杠");
  }
  return 结果;
}

/** 合并基点：主分支（当前 HEAD）和这条分支分叉的地方。 */
export function 取合并基点(仓库, 分支) {
  return git输出(仓库, ["merge-base", "HEAD", 分支]);
}

/** 看这条分支改了多少行、多少个文件。行数 = 加的行 + 删的行。 */
export function 列改动(仓库, 基点, 分支) {
  const 数字 = 跑git(仓库, ["diff", "--numstat", `${基点}..${分支}`]);
  if (数字.status !== 0) {
    throw new Error(`看改动失败：${(数字.stderr || 数字.stdout || "").trim()}`);
  }
  let 行数 = 0;
  for (const 行 of String(数字.stdout ?? "").split(/\r?\n/)) {
    if (!行.trim()) continue;
    const [加, 删] = 行.split("\t");
    if (/^\d+$/.test(加)) 行数 += Number(加);
    if (/^\d+$/.test(删)) 行数 += Number(删);
  }

  const 名单 = 跑git(仓库, ["diff", "--name-only", `${基点}..${分支}`]);
  if (名单.status !== 0) {
    throw new Error(`列文件失败：${(名单.stderr || 名单.stdout || "").trim()}`);
  }
  const 文件们 = String(名单.stdout ?? "")
    .split(/\r?\n/)
    .map((项) => 项.trim())
    .filter(Boolean);

  return { 行数, 文件数: 文件们.length, 文件们 };
}

function 读分支文件(仓库, 引用, 文件) {
  const 结果 = 跑git(仓库, ["show", `${引用}:${文件}`]);
  return 结果.status === 0 ? String(结果.stdout ?? "") : null;
}

function 插件文件夹们(文件们) {
  const 结果 = new Set();
  for (const 文件 of 文件们) {
    const 匹配 = /^插件\/([^/]+)\//.exec(文件);
    if (匹配) 结果.add(匹配[1]);
  }
  return [...结果];
}

function 板块文件夹们(文件们) {
  const 结果 = new Set();
  for (const 文件 of 文件们) {
    const 匹配 = /^板块\/([^/]+)\//.exec(文件);
    if (匹配) 结果.add(匹配[1]);
  }
  return [...结果];
}

/** 界面程序本身：改了不自动合，先截图给主人看（主人 2026-11-03）。 */
const 界面程序路径 = ["界面/外壳/", "界面/窗口/", "界面/面板/"];

/**
 * 派活派的活会写下「这次能改哪些文件」（data/插件/派活/范围/<名字>.json）。
 * 没写就返回 null，意思是这一条不检查。
 */
export function 读派活范围(仓库, 分支) {
  const 名字 = String(分支 ?? "").replace(/^派活\//, "").trim();
  if (!名字 || 名字.includes("/")) return null;
  const 文件 = path.join(仓库, "data", "插件", "派活", "范围", `${名字}.json`);
  let 文本;
  try {
    文本 = fs.readFileSync(文件, "utf8");
  } catch {
    return null;
  }
  let 内容;
  try {
    内容 = JSON.parse(文本);
  } catch {
    return null;
  }
  const 范围 = Array.isArray(内容?.范围) ? 内容.范围 : [];
  return 范围.filter((项) => typeof 项 === "string" && 项.trim()).map((项) => 项.trim());
}

/** 纯判档：不跑测试、不合、不写台账。 */
export function 算判档({ 仓库, 分支, 设置 = 合设置() }) {
  const 基点 = 取合并基点(仓库, 分支);
  const 改动 = 列改动(仓库, 基点, 分支);
  const 基础 = {
    合并基点: 基点,
    行数: 改动.行数,
    文件数: 改动.文件数,
    文件们: 改动.文件们,
  };

  // 只改任务单写的范围：副本真改的文件超了，直接不合（会-1793723648891-01-8802）。
  const 范围 = 读派活范围(仓库, 分支);
  if (Array.isArray(范围) && 范围.length > 0) {
    const 规整 = 范围.map((项) => 项.replace(/^\.\//, "").replace(/\/+$/, ""));
    const 超出 = 改动.文件们.filter(
      (文件) => !规整.some((项) => 文件 === 项 || 文件.startsWith(`${项}/`)),
    );
    if (超出.length > 0) {
      return {
        ...基础,
        档: "拒",
        理由: `改动超出任务单写的范围：${超出.join("、")}`,
      };
    }
  }

  for (const 文件 of 改动.文件们) {
    if (文件 === "AGENTS.md") {
      return { ...基础, 档: "拒", 理由: "碰了 AGENTS.md，只能主人改" };
    }
    if (
      设置.拒改开场文件夹 &&
      (文件 === "开场" ||
        文件.startsWith("开场/") ||
        /^板块\/[^/]+\/开场(\/|$)/.test(文件))
    ) {
      return { ...基础, 档: "拒", 理由: "碰了开场文件夹，只有主人能改" };
    }
    if (文件 === "docs/需求与设计.md") {
      return { ...基础, 档: "拒", 理由: "碰了 docs/需求与设计.md，只能主人改" };
    }
    if (文件 === "内核" || 文件.startsWith("内核/")) {
      return { ...基础, 档: "拒", 理由: "碰了内核，先别自动合" };
    }
    if (界面程序路径.some((前缀) => 文件 === 前缀.slice(0, -1) || 文件.startsWith(前缀))) {
      return {
        ...基础,
        档: "拒",
        理由: "改了界面程序本身（外壳、窗口或内置面板），先截图给主人看，点头才合",
      };
    }
  }

  let 大档理由 = null;
  let 新专属 = null;
  for (const 文件夹 of 插件文件夹们(改动.文件们)) {
    const 相对 = `插件/${文件夹}/plugin.json`;
    const 分支文本 = 读分支文件(仓库, 分支, 相对);
    const 基点文本 = 读分支文件(仓库, 基点, 相对);

    if (分支文本 === null && 基点文本 !== null) {
      return { ...基础, 档: "拒", 理由: `插件「${文件夹}」的 plugin.json 不见了，先别自动合` };
    }
    if (分支文本 === null) continue;

    let 信息;
    try {
      信息 = JSON.parse(分支文本);
    } catch {
      return { ...基础, 档: "拒", 理由: `插件「${文件夹}」的 plugin.json 不是合法 JSON` };
    }
    if (!是对象(信息) || typeof 信息.类型 !== "string" || !信息.类型.trim()) {
      return { ...基础, 档: "拒", 理由: `插件「${文件夹}」的 plugin.json 没写类型` };
    }
    const 类型 = 信息.类型.trim();
    if (类型 === "底座") {
      return { ...基础, 档: "拒", 理由: "碰底座只能主人改" };
    }
    if (类型 === "公共") {
      大档理由 = 大档理由 ?? `碰了公共插件「${文件夹}」`;
    } else if (类型 === "专属") {
      if (基点文本 === null) 新专属 = 新专属 ?? 文件夹;
    } else {
      return { ...基础, 档: "拒", 理由: `插件「${文件夹}」的类型不认识：${类型}` };
    }
  }

  const 板块们 = 板块文件夹们(改动.文件们);
  if (板块们.length >= 2) {
    大档理由 = 大档理由 ?? `一次改了 ${板块们.length} 个板块（${板块们.join("、")}）`;
  }

  if (大档理由) return { ...基础, 档: "大", 理由: 大档理由 };
  if (新专属) {
    return { ...基础, 档: "中", 理由: `新加了专属插件「${新专属}」` };
  }
  if (改动.行数 <= 设置.小档最多行 && 改动.文件数 <= 设置.小档最多文件) {
    return { ...基础, 档: "小" };
  }
  return {
    ...基础,
    档: "中",
    理由: `改动 ${改动.行数} 行 / ${改动.文件数} 个文件，超过小档的 ${设置.小档最多行} 行 / ${设置.小档最多文件} 个文件`,
  };
}

/** 跑一条命令，退出码只认这个进程自己的；不经过管道、不经过 shell。
 *  必须异步：测试一跑就是几分钟，同步 spawn 会把发动机整个冻住（2026-11-10 主人看到「叹生没在跑」，
 *  就是验收同步跑整套测试卡住了事件循环）。
 *  超时要杀一整组：测试自己还会再起发动机，只杀直接子进程会留下野进程。 */
export function 跑一条(cwd, 命令, 超时) {
  if (!Array.isArray(命令) || 命令.length === 0 || 命令.some((项) => typeof 项 !== "string")) {
    return Promise.resolve({ 通过: false, 退出码: null, 说明: "测试命令得是一个非空字符串列表" });
  }
  return new Promise((收工) => {
    let 子 = null;
    let 定时 = null;
    let 收过 = false;
    const 收 = (结果) => {
      if (收过) return;
      收过 = true;
      if (定时) clearTimeout(定时);
      收工(结果);
    };
    const 杀整组 = () => {
      if (!子 || !子.pid) return;
      try {
        process.kill(-子.pid, "SIGKILL");
      } catch {
        try {
          子.kill("SIGKILL");
        } catch {
          // 已经没了。
        }
      }
    };
    try {
      子 = spawn(命令[0], 命令.slice(1), {
        cwd,
        // PWD 跟着 cwd 走：spawn 只改 cwd 不改 PWD，子进程（opencode 之类）按 PWD 切目录，
        // 就会跑到主目录去干活（派活那边同一个坑，0101）。
        env: { ...process.env, PWD: cwd, OLDPWD: cwd },
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      });
    } catch (错误) {
      收({ 通过: false, 退出码: null, 说明: `${命令.join(" ")} 没跑起来：${错误.message}` });
      return;
    }
    let 已收 = "";
    const 攒字 = (块) => {
      已收 += 块;
      if (已收.length > 200000) 已收 = 已收.slice(-200000);
    };
    子.stdout?.on("data", 攒字);
    子.stderr?.on("data", 攒字);
    子.on("error", (错误) => {
      收({ 通过: false, 退出码: null, 说明: `${命令.join(" ")} 没跑起来或超时：${错误.message}` });
    });
    子.on("close", (码) => {
      if (收过) return;
      const 尾巴 = 已收.trim().slice(-500);
      收({ 通过: 码 === 0, 退出码: 码, 说明: `退出码 ${码}${尾巴 ? `：${尾巴}` : ""}`, 输出: 尾巴 });
    });
    if (Number.isFinite(超时) && 超时 > 0) {
      定时 = setTimeout(() => {
        杀整组();
        收({ 通过: false, 退出码: null, 说明: `${命令.join(" ")} 超时（${超时} 毫秒），已经把这一组进程杀掉` });
      }, 超时);
    }
  });
}

/** 映射脚本（bin/共用/映射.mjs）：优先被验的那个副本自己的，其次项目根的，最后插件所在项目的。 */
function 找映射脚本(根们) {
  for (const 根 of 根们) {
    if (!根) continue;
    const 位置 = path.join(根, "bin", "共用", "映射.mjs");
    if (fs.existsSync(位置)) return 位置;
  }
  return null;
}

/**
 * 起子进程调映射，不 import 它：插件不许 import 自己文件夹外面的东西（全局检查第 15 条）。
 * 参数怎么传、结果长什么样见 bin/共用/映射.mjs 末尾的入口说明。
 */
function 调映射(脚本, 参数们, 超时毫秒 = 60000) {
  if (!脚本) return Promise.resolve({ 通过: false, 说明: "找不到 bin/共用/映射.mjs" });
  return new Promise((收工) => {
    let 子 = null;
    let 定时 = null;
    let 收过 = false;
    const 收 = (结果) => {
      if (收过) return;
      收过 = true;
      if (定时) clearTimeout(定时);
      收工(结果);
    };
    try {
      子 = spawn(process.execPath, [脚本, ...参数们], { stdio: ["ignore", "pipe", "pipe"] });
    } catch (错误) {
      收({ 通过: false, 说明: `映射没跑起来：${错误?.message ?? 错误}` });
      return;
    }
    let 出 = "";
    let 错 = "";
    子.stdout?.on("data", (块) => {
      出 += 块;
      if (出.length > 200000) 出 = 出.slice(-200000);
    });
    子.stderr?.on("data", (块) => {
      错 += 块;
    });
    子.on("error", (错误) => 收({ 通过: false, 说明: `映射没跑起来：${错误?.message ?? 错误}` }));
    子.on("close", (码) => {
      if (码 !== 0) {
        收({ 通过: false, 说明: `映射退出码 ${码}：${(错 || 出).trim().slice(-400)}` });
        return;
      }
      try {
        收({ 通过: true, 数据: JSON.parse(出) });
      } catch {
        收({ 通过: false, 说明: `映射的输出不是 JSON：${出.slice(0, 400)}` });
      }
    });
    if (Number.isFinite(超时毫秒) && 超时毫秒 > 0) {
      定时 = setTimeout(() => {
        try {
          子.kill("SIGKILL");
        } catch {
          // 已经没了
        }
        收({ 通过: false, 说明: `映射超时（${超时毫秒} 毫秒）` });
      }, 超时毫秒);
    }
  });
}

async function 跑测试({ 副本, 档, 文件们, 设置, 根 }) {
  const 记录 = [];
  const 脚本 = 找映射脚本([副本, 根, path.resolve(本插件目录, "..", "..")]);
  if (!脚本) {
    return {
      通过: false,
      记录,
      说明: "找不到 bin/共用/映射.mjs，不知道这次该跑哪些测试，不能瞎合",
      相关测试: { 结果: "不合", 条数: 0 },
    };
  }

  // 白名单硬拦：副本里跑的任何一条命令，参数里必须有具体测试文件路径。
  // 不看命令叫什么名字（把那当黑名单，开关一改名就失灵）。
  async function 过白名单(命令) {
    const 回 = await 调映射(脚本, ["--判命令", JSON.stringify(命令)]);
    if (!回.通过) return { 通过: false, 记录, 说明: 回.说明, 相关测试: { 结果: "不合", 条数: 0 } };
    if (回.数据?.放行 === true) return null;
    return {
      通过: false,
      记录,
      说明: 回.数据?.理由 ?? "副本里不许跑全量，改跑相关测试；全量由验收合完在主目录跑",
      相关测试: { 结果: "不合", 条数: 0 },
    };
  }

  if (档 !== "小") {
    for (const 文件夹 of 插件文件夹们(文件们)) {
      const 目录 = path.join(副本, "插件", 文件夹);
      const 自检文件 = path.join(目录, "selftest.js");
      if (!fs.existsSync(自检文件)) {
        return {
          通过: false,
          记录,
          说明: `插件「${文件夹}」没有 selftest.js，中档不能自动合`,
        };
      }

      const 正常命令 = [process.execPath, "selftest.js"];
      const 正常被拦 = await 过白名单(正常命令);
      if (正常被拦) return 正常被拦;
      const 正常 = await 跑一条(目录, 正常命令, 设置.测试超时毫秒);
      记录.push({ 检查: `插件「${文件夹}」自检`, ...正常 });
      if (!正常.通过) {
        return { 通过: false, 记录, 说明: `插件「${文件夹}」自检没过：${正常.说明}` };
      }

      const 坏命令 = [process.execPath, "selftest.js", "--坏样本"];
      const 坏被拦 = await 过白名单(坏命令);
      if (坏被拦) return 坏被拦;
      const 坏 = await 跑一条(目录, 坏命令, 设置.测试超时毫秒);
      记录.push({ 检查: `插件「${文件夹}」坏样本`, ...坏 });
      if (坏.退出码 === null || 坏.退出码 === 0) {
        return {
          通过: false,
          记录,
          说明: `插件「${文件夹}」的 --坏样本 没有真报错（退出码 ${坏.退出码}），自检不算数`,
        };
      }
    }
  }

  // 副本里只跑「这次改动对应的测试」；全量留到合完在主目录跑（见 跑合后全量）。
  const 挑回 = await 调映射(脚本, ["--json", 副本, "--改动", ...(Array.isArray(文件们) ? 文件们 : [])]);
  if (!挑回.通过 || !Array.isArray(挑回.数据)) {
    return {
      通过: false,
      记录,
      说明: `挑相关测试失败：${挑回.说明 ?? "映射没给出数组"}`,
      相关测试: { 结果: "不合", 条数: 0 },
    };
  }
  const 相关文件们 = 挑回.数据;
  if (相关文件们.length === 0) {
    // 挑不出来（文档、config、板块、共享）：副本里不跑，理由里写清，合后全量仍会在主目录拦。
    return {
      通过: true,
      记录,
      相关测试: { 结果: "没找到对应测试，按没测处理", 条数: 0 },
    };
  }

  const 组回 = await 调映射(脚本, [
    "--组命令",
    JSON.stringify(Array.isArray(设置.相关测试命令) ? 设置.相关测试命令 : []),
    JSON.stringify(相关文件们),
  ]);
  if (!组回.通过 || !Array.isArray(组回.数据?.命令)) {
    return {
      通过: false,
      记录,
      说明: `组相关测试命令失败：${组回.说明 ?? "映射没给出命令"}`,
      相关测试: { 结果: "不合", 条数: 0 },
    };
  }
  const 相关命令 = 组回.数据.命令;
  const 被拦 = await 过白名单(相关命令);
  if (被拦) return 被拦;

  const 相关 = await 跑一条(副本, 相关命令, 设置.测试超时毫秒);
  记录.push({ 检查: "相关测试", 命令: 相关命令, ...相关 });
  const 相关测试 = { 结果: 相关.通过 ? "通过" : "没过", 条数: 相关文件们.length };
  if (!相关.通过) {
    return { 通过: false, 记录, 说明: `相关测试没过：${相关.说明}`, 相关测试 };
  }

  return { 通过: true, 记录, 相关测试 };
}

/** 合完在主目录跑一次全量；没配命令就当没这一步（理由写清，不当成没测）。 */
async function 跑合后全量({ 仓库, 设置 }) {
  const 命令 = Array.isArray(设置?.合后全量命令) ? 设置.合后全量命令 : [];
  if (命令.length === 0) return { 通过: true, 跳过: true, 说明: "没配合后全量命令，没跑全量" };
  return { ...(await 跑一条(仓库, 命令, 设置.测试超时毫秒)), 命令 };
}

/** 主目录里没提交的改动，跟这次要合的文件有没有重叠。 */
function 主目录重叠(仓库, 文件们) {
  const 结果 = 跑git(仓库, ["status", "--porcelain=v1", "-z"]);
  if (结果.status !== 0) {
    throw new Error(`看主目录状态失败：${(结果.stderr || 结果.stdout || "").trim()}`);
  }
  const 脏 = new Set();
  const 段们 = String(结果.stdout ?? "").split("\0").filter(Boolean);
  for (let 序 = 0; 序 < 段们.length; 序 += 1) {
    const 条 = 段们[序];
    if (条.length < 4) continue;
    const 状态 = 条.slice(0, 2);
    const 路径 = 条.slice(3);
    if (路径.startsWith(".副本/")) continue;
    脏.add(路径);
    if (状态.includes("R") || 状态.includes("C")) {
      const 原路径 = 段们[序 + 1];
      if (原路径) {
        脏.add(原路径);
        序 += 1;
      }
    }
  }
  const 要合 = new Set(文件们);
  return [...脏].filter((项) => 要合.has(项));
}

function 等毫秒(毫秒) {
  if (!毫秒 || 毫秒 <= 0) return Promise.resolve();
  return new Promise((解决) => setTimeout(解决, 毫秒));
}

function 造等事件({ 订阅, 名, 判断, 毫秒, 说明 }) {
  let 结束 = false;
  let 定时 = null;
  let 取消 = null;
  let 解决;
  let 拒绝;
  const 承诺 = new Promise((好, 坏) => {
    解决 = 好;
    拒绝 = 坏;
  });

  function 收工(函数, 值) {
    if (结束) return;
    结束 = true;
    if (定时) clearTimeout(定时);
    try {
      取消?.();
    } catch {
      // 取消失败不影响结果。
    }
    函数(值);
  }

  try {
    取消 = 订阅(名, (数据) => {
      try {
        if (判断(数据)) 收工(解决, 数据);
      } catch {
        // 判断函数出错不算匹配。
      }
    });
  } catch (错误) {
    收工(拒绝, 错误);
  }
  定时 = setTimeout(
    () => 收工(拒绝, new Error(说明 ?? `等「${名}」超时（${毫秒} 毫秒）`)),
    毫秒,
  );

  return {
    承诺,
    撤() {
      // 主动收工时用「已结束」而不是抛错，免得没人在等的 Promise 变成 unhandledRejection。
      收工(解决, null);
    },
  };
}

/** 等一条回执；发送前先建好，发完再用「设目标」绑消息编号，早到的回执也不会漏。 */
function 造等回执({ 订阅, 毫秒 }) {
  let 目标 = null;
  let 结束 = false;
  let 定时 = null;
  let 取消 = null;
  let 解决;
  let 拒绝;
  const 早到 = [];
  const 承诺 = new Promise((好, 坏) => {
    解决 = 好;
    拒绝 = 坏;
  });

  function 收工(函数, 值) {
    if (结束) return;
    结束 = true;
    if (定时) clearTimeout(定时);
    try {
      取消?.();
    } catch {
      // 取消失败不影响结果。
    }
    函数(值);
  }

  try {
    取消 = 订阅("交流.送达", (数据) => {
      if (!数据 || 数据.类型 !== "回执") return;
      if (目标 && 数据.回的是 === 目标) 收工(解决, 数据);
      else if (!目标) 早到.push(数据);
    });
  } catch (错误) {
    收工(拒绝, 错误);
  }
  定时 = setTimeout(() => 收工(拒绝, new Error("等大档回执超时")), 毫秒);

  return {
    承诺,
    设目标(编号) {
      目标 = 编号;
      const 早 = 早到.find((项) => 项.回的是 === 编号);
      if (早) 收工(解决, 早);
    },
    撤() {
      // 主动收工时用「已结束」而不是抛错，免得没人在等的 Promise 变成 unhandledRejection。
      收工(解决, null);
    },
  };
}

/**
 * 等任务池里一张单走到终态。
 * 发送前先建好；事件比「设目标」早到也先存着，等知道单号再认。
 */
function 造等任务池结果({ 订阅, 毫秒, 终态 = [] }) {
  let 目标 = "";
  let 结束 = false;
  let 定时 = null;
  let 取消 = null;
  let 解决;
  let 拒绝;
  const 早到 = [];
  const 终态集 = new Set(终态.map((项) => String(项).trim()).filter(Boolean));
  const 承诺 = new Promise((好, 坏) => {
    解决 = 好;
    拒绝 = 坏;
  });

  function 收工(函数, 值) {
    if (结束) return;
    结束 = true;
    if (定时) clearTimeout(定时);
    try {
      取消?.();
    } catch {
      // 取消失败不影响结果。
    }
    函数(值);
  }

  function 是目标终态(数据) {
    if (!目标 || !数据) return false;
    if (String(数据.编号 ?? "") !== 目标) return false;
    return 终态集.has(String(数据.状态 ?? "").trim());
  }

  try {
    取消 = 订阅("任务池.状态变了", (数据) => {
      if (是目标终态(数据)) 收工(解决, 数据);
      else if (!目标) 早到.push(数据);
    });
  } catch (错误) {
    收工(拒绝, 错误);
  }
  定时 = setTimeout(() => 收工(拒绝, new Error("等任务池结果超时")), 毫秒);

  return {
    承诺,
    设目标(编号) {
      目标 = String(编号 ?? "").trim();
      const 早 = 早到.find((项) => 是目标终态(项));
      if (早) 收工(解决, 早);
    },
    撤() {
      // 主动收工时用「已结束」而不是抛错，免得没人在等的 Promise 变成 unhandledRejection。
      收工(解决, null);
    },
  };
}

/** 审核回答第一行的「不通过：」只是结论前缀，写进坑本和修复单时去掉，免得重复。 */
function 去结论前缀(文字) {
  return String(文字 ?? "")
    .replace(/^\s*(不通过|未通过|没通过)\s*[：:]\s*/u, "")
    .trim();
}

/**
 * 后台审核的回答只认两个值：「通过」或「不通过：<意见>」。
 * 两值缺一、都缺、看不懂的，一律按不通过处理——宁可不合，不许静默放过。
 * 返回 {通过, 结果?, 意见}：通过时只有「意见」；不通过时「结果」给台账用的标签。
 */
export function 判审核回答(文字) {
  const 原 = String(文字 ?? "").trim();
  if (!原) return { 通过: false, 结果: "审核没看懂", 意见: "审核回答是空的" };
  if (/(不通过|未通过|没通过)/.test(原)) return { 通过: false, 结果: "审核不通过", 意见: 原 };
  if (!原.includes("通过")) return { 通过: false, 结果: "审核没看懂", 意见: 原 };
  return { 通过: true, 意见: 原 };
}

/** 把设置里的审核模型变成发动机要的 {提供方, 型号}；没配就返回 null，用默认模型。 */
function 取审核模型(值) {
  if (值 === null || 值 === undefined || 值 === "") return null;
  if (typeof 值 === "string" && 值.trim()) {
    const 部分 = 值.split("/").map((项) => 项.trim()).filter(Boolean);
    if (部分.length >= 2) return { 提供方: 部分[0], 型号: 部分.slice(1).join("/") };
    return null;
  }
  if (是对象(值)) {
    const 提供方 = typeof 值.提供方 === "string" ? 值.提供方.trim() : "";
    const 型号 = typeof 值.型号 === "string" ? 值.型号.trim() : "";
    if (提供方 || 型号) return { 提供方, 型号 };
  }
  return null;
}

/**
 * 建一个验收器。
 * 根：叹生自己的项目根（台账放这里）。
 * 取能力、订阅、发事件：跟 ctx 一样。
 */
/**
 * 派活干完带回来的「干活期间主目录被动了手」结论：只认事件里那一处字段（派活 8122a7c），
 * 验收不自己跑 git status，也不去读 范围 json（留存的只当记录）——同一笔账一处权威。
 * @param {object} 输入 派活.干完 的数据（或者直传给 验并合 的同一份参数）
 * @returns {{文件们: string[], 理由: string}|null} 不合时给出清单和理由；没带这条结论就 null
 */
export function 取不合(输入) {
  const 件 = 是对象(输入) ? 输入 : {};
  const 文件们 = Array.isArray(件.主目录改动)
    ? 件.主目录改动.map((一) => String(一 ?? "").trim()).filter(Boolean)
    : [];
  if (件.不合 !== true && 文件们.length === 0) return null;
  // 理由里逐条点名文件：不能只写「主目录变了」，否则人要回去翻两处日志。
  const 理由 =
    文件们.length > 0
      ? `不合：干活期间主目录被动了手：${文件们.join("、")}`
      : `不合：${String(件.不合理由 ?? "").trim() || "干活期间主目录被动了手"}`;
  return { 文件们, 理由 };
}

export function 建验收({
  根,
  插件目录 = 本插件目录,
  配置 = {},
  取能力,
  订阅 = () => () => {},
  发事件 = () => {},
} = {}) {
  if (!根) throw new Error("验收插件需要项目根");
  if (typeof 取能力 !== "function") throw new Error("验收插件需要取能力");

  const 设置 = 合设置(读默认设置(插件目录), 配置?.验收 ?? 配置);
  const 台账路径 = path.join(根, "共享", "台账", "验收.jsonl");
  const 合并队 = new Map();
  const 正在验收 = new Set();

  async function 拿能力(名) {
    try {
      return await 取能力(名);
    } catch {
      return null;
    }
  }

  function 相对仓库(仓库) {
    if (typeof 仓库 !== "string" || !仓库) return 仓库 ?? null;
    const 相对 = path.relative(根, 仓库);
    if (!相对 || 相对.startsWith("..") || path.isAbsolute(相对)) return 仓库;
    return 相对.split(path.sep).join("/");
  }

  function 记台账(行) {
    const 条 = { 时间: new Date().toISOString(), ...行 };
    try {
      fs.mkdirSync(path.dirname(台账路径), { recursive: true });
      fs.appendFileSync(台账路径, `${JSON.stringify(条)}\n`, "utf8");
    } catch {
      // 台账写不进去不能把验收本身弄停。
    }
    return 条;
  }

  function 发(名, 数据) {
    try {
      发事件(名, 数据);
    } catch {
      // 没订阅方不影响结果。
    }
  }

  function 排队(仓库, 活) {
    const 前 = 合并队.get(仓库) ?? Promise.resolve();
    const 这 = 前.then(活, 活);
    const 尾 = 这.catch(() => {});
    合并队.set(仓库, 尾);
    尾.finally(() => {
      if (合并队.get(仓库) === 尾) 合并队.delete(仓库);
    });
    return 这;
  }

  async function 判档(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    const 仓库 = 解析仓库(根, 输入.仓库 ?? ".");
    const 分支 = 验证分支(输入.分支);
    const 结果 = 算判档({ 仓库, 分支, 设置 });
    return { ...结果, 仓库: 相对仓库(仓库) };
  }

  async function 列板块() {
    const 列 = await 拿能力("板块.列表");
    if (!列) return [];
    try {
      const 结果 = await 列({});
      return Array.isArray(结果) ? 结果 : [];
    } catch {
      return [];
    }
  }

  /**
   * 借一个板块的名字当发起方：交流插件只给板块发消息，验收不是板块。
   * 拿「验收」当调用者的话，对方回执也送不到（找不到这个板块），会造死账。
   * 取法跟 请人验收 那段一致：优先 设置.默认验收板块（脑壳）；
   * 它正好是收件人或者不在板块列表里，就挑一个既不是收件人也不是它的板块。
   * 一个都挑不到返回 null——宁可不发，也不退回用「验收」这个名字。
   */
  async function 借发起板块(收件人) {
    const 列表 = await 列板块();
    const 名字们 = 列表
      .map((项) => (typeof 项?.名字 === "string" ? 项.名字.trim() : ""))
      .filter(Boolean);
    const 评审 = 设置.默认验收板块;
    if (名字们.includes(评审) && 评审 !== 收件人) return 评审;
    const 挑到 = 名字们.find((项) => 项 !== 收件人 && 项 !== 评审) ?? null;
    if (!挑到) {
      记台账({
        结果: "没发出去：没有能借名的板块",
        给谁: 收件人 ?? null,
        理由: `板块列表里只有 ${收件人 ?? "空"}，借不到能当发起方的板块（不能拿「验收」当发起方）`,
      });
    }
    return 挑到;
  }

  async function 提醒派的人({ 派的人, 文字 }) {
    const 发消息 = await 拿能力("交流.发");
    if (!发消息 || !派的人) return null;
    const 正文 = String(文字 ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (!正文) return null;
    const 发起板块 = await 借发起板块(派的人);
    if (!发起板块) return null;
    try {
      return await 发消息({
        对方: 派的人,
        类型: "纠正",
        正文,
        调用者: { 名字: 发起板块 },
      });
    } catch {
      return null;
    }
  }

  /** 大档点头：开关开着先放任务池，收不了再按开关退回发消息。 */
  async function 请人验收({ 仓库, 分支, 名字, 判, 派的人 }) {
    const 列表 = await 列板块();
    const 名字们 = 列表
      .map((项) => (typeof 项?.名字 === "string" ? 项.名字.trim() : ""))
      .filter(Boolean);

    // 大档点头固定是「默认验收板块」（脑壳）：不因为评审就是派单的人就换别人，
    // 也不换「别的板块」。只有这个板块根本不在列表里才拒。
    const 评审 = 设置.默认验收板块;
    if (!名字们.includes(评审)) {
      return { 通过: false, 理由: `没有${评审}，大档没人能点头` };
    }

    const 现象 = `分支 ${分支} 改了 ${判.文件数} 个文件`;
    const 照哪做 = `验收 ${分支}：看改的是不是要求的事、有没有改到不该改的、测试是不是真跑过`;
    const 怎么验 = `看 git diff ${判.合并基点.slice(0, 8)}..${分支}，回执结论写通过或不通过`;

    if (设置.派单走任务池 === true) {
      // 先建等待，再放单：单子刚建就改了状态，事件早到也认。
      const 等任务池 = 造等任务池结果({
        订阅,
        毫秒: 设置.等回执毫秒,
        终态: 设置.任务池终态,
      });
      let 池结果 = null;
      let 出错 = "";
      try {
        // 用到才取：没装任务池的机器照样能大档验收。
        const 放 = await 拿能力("任务池.放");
        if (!放) {
          出错 = "任务池没装";
        } else {
          池结果 = await 放({
            谁派的: "验收",
            给谁: 评审,
            同一件事: `验收-${名字}`,
            现象,
            照哪做,
            怎么验,
            回一句:
              "用 改任务状态：通过就改成『完成』，备注写『通过』；不通过就改成『卡住』，备注写原因",
          });
        }
      } catch (错误) {
        // 抛错当成「收不了」处理。
        出错 = String(错误?.message ?? 错误);
      }

      // 被拒就是没通过，不退回去发消息。
      if (!出错 && 池结果?.被拒 === true) {
        等任务池.撤();
        const 原因 = String(池结果.原因 ?? "任务池拒了").trim() || "任务池拒了";
        return { 通过: false, 理由: `大档派单没进任务池：${原因}` };
      }

      const 编号 = String(池结果?.编号 ?? "").trim();
      if (!出错 && 池结果?.收了 === true && 编号) {
        等任务池.设目标(编号);
        let 回;
        try {
          回 = await 等任务池.承诺;
        } catch (错误) {
          return {
            通过: false,
            评审,
            发起板块: null,
            消息编号: `任务${编号}`,
            回执: null,
            理由: `大档等任务池结果失败：${错误?.message ?? String(错误)}`,
          };
        }

        const 状态 = String(回?.状态 ?? "").trim();
        const 备注 = String(回?.备注 ?? "");
        // 只有「完成」才算点头；备注里有「通过」、又不能是「不通过」这类否定。
        const 通过 =
          状态 === "完成" && 备注.includes("通过") && !/(不通过|未通过|没通过)/.test(备注);
        return {
          通过,
          评审,
          发起板块: null,
          消息编号: `任务${编号}`,
          回执: { 正文: 备注, 状态 },
          理由: 通过 ? undefined : `验收板块没通过：${(备注 || 状态).slice(0, 80)}`,
        };
      }

      const 原因 = 出错 || String(池结果?.原因 ?? "任务池没收").trim() || "任务池没收";
      if (设置.进不了池就走消息 !== true) {
        等任务池.撤();
        return { 通过: false, 理由: `大档派单没进任务池：${原因}` };
      }
      等任务池.撤();
      // 落到下面的旧路：发派单消息。
    }

    const 发消息 = await 拿能力("交流.发");
    if (!发消息) return { 通过: false, 理由: "交流插件没装，大档没人能验收" };

    // 交流插件只给板块发消息；验收不是板块，所以借一个板块的名字当发起方。
    // 回执也回给那个板块，验收在「交流.送达」事件里等，不挡任何人。
    const 发起板块 = 名字们.find((项) => 项 !== 评审 && 项 !== 派的人) ?? 评审;

    const 等 = 造等回执({ 订阅, 毫秒: 设置.等回执毫秒 });
    let 发送;
    try {
      发送 = await 发消息({
        对方: 评审,
        类型: "派单",
        现象,
        照哪做,
        怎么验,
        回一句: "回执结论写「通过」或「不通过：原因」",
        调用者: { 名字: 发起板块 },
      });
    } catch (错误) {
      等.撤();
      return { 通过: false, 理由: `大档派单没发出去：${错误?.message ?? String(错误)}` };
    }

    if (发送?.结果 !== "已送达") {
      等.撤();
      return { 通过: false, 理由: `大档派单没送到：${发送?.结果 ?? "没有结果"}` };
    }

    等.设目标(发送.消息编号);
    let 回;
    try {
      回 = await 等.承诺;
    } catch (错误) {
      return {
        通过: false,
        理由: `大档等回执失败：${错误?.message ?? String(错误)}`,
        消息编号: 发送.消息编号,
      };
    }

    const 正文 = String(回?.正文 ?? "");
    const 通过 = 正文.includes("通过") && !/(不通过|未通过|没通过)/.test(正文);
    return {
      通过,
      评审,
      发起板块,
      消息编号: 发送.消息编号,
      回执: 回,
      理由: 通过 ? undefined : `验收板块没通过：${正文.slice(0, 80)}`,
    };
  }

  /** 修复派单：开关开着先放任务池，收不了再按开关退回发消息。 */
  async function 发修复派单({ 派的人, 分支, 意见 }) {
    if (!派的人) return null;
    const 简短 = 去结论前缀(意见).replace(/\s+/g, " ").trim().slice(0, 90);
    const 现象 = `修复：${简短}`;
    const 照哪做 = `照审核意见改；分支 ${分支}`;
    const 怎么验 = "改完跑相关测试，全部通过";
    const 回一句 = "改完回一句「修好了」";

    if (设置.派单走任务池 === true) {
      let 池结果 = null;
      let 出错 = "";
      try {
        // 用到才取：没装任务池的机器照样能派修复单。
        const 放 = await 拿能力("任务池.放");
        if (!放) {
          出错 = "任务池没装";
        } else {
          池结果 = await 放({
            谁派的: "验收",
            给谁: 派的人,
            同一件事: `修复-${分支}`,
            现象,
            照哪做,
            怎么验,
            回一句,
            // 不传消息编号和正文：任务池自己用四样拼正文。
          });
        }
      } catch (错误) {
        出错 = String(错误?.message ?? 错误);
      }

      // 被拒就是没派出去，不退回去发消息。
      if (!出错 && 池结果?.被拒 === true) return null;

      const 编号 = String(池结果?.编号 ?? "").trim();
      if (!出错 && 池结果?.收了 === true && 编号) {
        return { 消息编号: `任务${编号}` };
      }

      if (设置.进不了池就走消息 !== true) return null;
      // 收不了或抛错：落到下面的旧路。
    }

    const 发消息 = await 拿能力("交流.发");
    if (!发消息) return null;
    // 借板块名当发起方（见 借发起板块）：拿「验收」发的话回执没处送，会造死账。
    const 发起板块 = await 借发起板块(派的人);
    if (!发起板块) return null;
    try {
      return await 发消息({
        对方: 派的人,
        类型: "派单",
        现象,
        照哪做,
        怎么验,
        回一句,
        调用者: { 名字: 发起板块 },
      });
    } catch {
      return null;
    }
  }

  async function 记坑({ 派的人, 意见 }) {
    const 记 = await 拿能力("记忆.追加决策");
    if (!记 || !派的人) return false;
    try {
      await 记({
        板块: 派的人,
        内容: `验收审核不通过：${去结论前缀(意见).replace(/\s+/g, " ").slice(0, 200)}`,
        调用者: 派的人,
      });
      return true;
    } catch {
      return false;
    }
  }

  function 取摘要(仓库, 基点, 分支) {
    const 结果 = 跑git(仓库, ["diff", "--stat", `${基点}..${分支}`]);
    let 文本 = 结果.status === 0 ? String(结果.stdout ?? "").trim() : "";
    if (!文本) 文本 = "（没有改动摘要）";
    if (文本.length > 设置.审核最多字) {
      文本 = `${文本.slice(0, 设置.审核最多字)}\n……（后面省略）`;
    }
    return 文本;
  }

  async function 审核({ 仓库, 分支, 名字, 判, 合并提交, 派的人 }) {
    const 开 = await 拿能力("发动机.开对话");
    const 发一句 = await 拿能力("发动机.发一句话");
    const 关 = await 拿能力("发动机.关对话");
    if (!开 || !发一句) {
      记台账({
        仓库: 相对仓库(仓库),
        分支,
        档: 判.档,
        结果: "审核没开起来",
        合并提交,
        审核: "发动机没装",
      });
      return;
    }

    const 对话编号 = `验收审核-${名字}-${合并提交.slice(0, 8)}`;
    const 审核对话名字 = `验收审核-${名字}`;
    const 模型 = 取审核模型(设置.审核模型);
    const 开场提示词 = [
      "你是叹生的验收审核员。只回答三个问题，不写别的：",
      "1. 改的是不是要求的那件事？",
      "2. 有没有改到不该改的地方？",
      "3. 测试是真跑过的吗？",
      "回答第一行必须是「通过」或「不通过：<一句话意见>」。",
    ].join("\n");

    let 开结果;
    try {
      开结果 = await 开({
        名字: 审核对话名字,
        开场提示词,
        对话编号,
        工具: [],
        ...(模型 ? { 模型 } : {}),
      });
    } catch (错误) {
      记台账({
        仓库: 相对仓库(仓库),
        分支,
        档: 判.档,
        结果: "审核没开起来",
        合并提交,
        审核: 错误?.message ?? String(错误),
      });
      return;
    }

    const 实际对话编号 = 开结果?.对话编号 ?? 对话编号;
    const 等 = 造等事件({
      订阅,
      名: "对话.说完了",
      判断: (数据) => 数据?.对话编号 === 实际对话编号,
      毫秒: 设置.等审核毫秒,
      说明: "等审核对话回话超时",
    });
    const 等错 = 造等事件({
      订阅,
      名: "对话.出错",
      判断: (数据) => 数据?.对话编号 === 实际对话编号,
      毫秒: 设置.等审核毫秒,
      说明: "等审核对话出错超时",
    });

    发("验收.审核开始", {
      仓库: 相对仓库(仓库),
      分支,
      名字,
      合并提交,
      对话编号: 实际对话编号,
      审核对话名字,
      派的人,
    });

    const 提示 = [
      `请审核这次合并（分支 ${分支}，合并提交 ${合并提交}）。`,
      "",
      "改动摘要：",
      取摘要(仓库, 判.合并基点, 分支),
      "",
      "只回答三个问题：",
      "1. 改的是不是要求的那件事？",
      "2. 有没有改到不该改的地方？",
      "3. 测试是真跑过的吗？",
      "",
      "回答第一行写「通过」或「不通过：<一句话意见>」。",
    ].join("\n");

    await 等毫秒(设置.审核准备毫秒);
    try {
      await 发一句({ 对话编号: 实际对话编号, 文字: 提示 });
    } catch (错误) {
      等.撤();
      等错.撤();
      try {
        await 关?.({ 对话编号: 实际对话编号 });
      } catch {
        // 关不掉也不影响记账。
      }
      记台账({
        仓库: 相对仓库(仓库),
        分支,
        档: 判.档,
        结果: "审核没问出去",
        合并提交,
        审核: 错误?.message ?? String(错误),
      });
      return;
    }

    let 回复 = null;
    let 出错 = null;
    try {
      const 先到 = await Promise.race([
        等.承诺.then((数据) => ({ 类型: "说完", 数据 })),
        等错.承诺.then((数据) => ({ 类型: "出错", 数据 })),
      ]);
      if (先到.类型 === "说完") 回复 = 先到.数据;
      else 出错 = 先到.数据;
    } catch (错误) {
      出错 = { 错误: 错误?.message ?? String(错误) };
    } finally {
      等.撤();
      等错.撤();
      try {
        await 关?.({ 对话编号: 实际对话编号 });
      } catch {
        // 关对话失败不影响结果。
      }
    }

    // 退回：审核没过（说「不通过」、两值缺、没回话）都走这里：revert 已合的提交 + 发修复单 + 记坑。
    async function 退回({ 结果, 意见 }) {
      const 话 = String(意见 ?? "").trim();
      try {
        await revert合并({ 仓库, 合并提交 });
      } catch (错误) {
        记台账({
          仓库: 相对仓库(仓库),
          分支,
          档: 判.档,
          结果: `${结果}，但退回失败`,
          合并提交,
          审核: 话.slice(0, 500),
          理由: 错误?.message ?? String(错误),
        });
        发("验收.退回失败", { 仓库: 相对仓库(仓库), 分支, 合并提交, 回复: 话 });
        return;
      }

      const 修复 = await 发修复派单({ 派的人, 分支, 意见: 话 });
      const 坑 = await 记坑({ 派的人, 意见: 话 });
      记台账({
        仓库: 相对仓库(仓库),
        分支,
        档: 判.档,
        结果: 修复 ? `${结果}，已退回` : `${结果}，已退回（修复派单没发出去）`,
        合并提交,
        审核: 话.slice(0, 500),
        修复派单: 修复?.消息编号 ?? null,
        坑,
      });
      发("验收.退回", {
        仓库: 相对仓库(仓库),
        分支,
        合并提交,
        回复: 话,
        修复派单: 修复?.消息编号 ?? null,
      });
    }

    if (!回复) {
      // 超时 / 出错 / 没回话：不许当成通过，按不通过退回合入。
      await 退回({
        结果: "审核没回话",
        意见: `审核没回话：${出错?.错误 ?? "没有回复"}（按不通过处理）`,
      });
      return;
    }

    const 文字 = String(回复?.回复 ?? "").trim();
    const 判定 = 判审核回答(文字);
    if (!判定.通过) {
      const 意见 =
        判定.结果 === "审核不通过"
          ? 判定.意见
          : `审核没看懂：${String(判定.意见 ?? "").slice(0, 200) || "（空）"}（按不通过处理）`;
      await 退回({ 结果: 判定.结果, 意见 });
      return;
    }

    记台账({
      仓库: 相对仓库(仓库),
      分支,
      档: 判.档,
      结果: "审核通过",
      合并提交,
      审核: 文字.slice(0, 500),
    });
    发("验收.审核通过", { 仓库: 相对仓库(仓库), 分支, 合并提交, 回复: 文字 });
  }

  async function 合分支({ 仓库, 分支, 档, 文件们 }) {
    return 排队(仓库, async () => {
      const 重叠 = 主目录重叠(仓库, 文件们);
      if (重叠.length > 0) {
        const 错误 = new Error(`主目录里这些文件有没提交的改动，跟这次要合的重叠：${重叠.join("、")}`);
        错误.类型 = "主目录重叠";
        错误.重叠 = 重叠;
        throw 错误;
      }

      const 合并 = 跑git(仓库, [
        "merge",
        "--no-ff",
        分支,
        "-m",
        `合入 ${分支}（验收：${档}档）`,
      ]);
      if (合并.status !== 0) {
        跑git(仓库, ["merge", "--abort"]);
        const 说明 = `${合并.stdout ?? ""}\n${合并.stderr ?? ""}`.trim();
        const 错误 = new Error(`合并有冲突，已撤回：${说明}`);
        错误.类型 = "合并冲突";
        throw 错误;
      }
      return { 合并提交: git输出(仓库, ["rev-parse", "HEAD"]) };
    });
  }

  async function revert合并({ 仓库, 合并提交 }) {
    return 排队(仓库, async () => {
      const 退回 = 跑git(仓库, ["revert", "-m", "1", "--no-edit", 合并提交]);
      if (退回.status !== 0) {
        跑git(仓库, ["revert", "--abort"]);
        const 说明 = `${退回.stdout ?? ""}\n${退回.stderr ?? ""}`.trim();
        throw new Error(`revert 失败，已撤回：${说明}`);
      }
      return { 退回提交: git输出(仓库, ["rev-parse", "HEAD"]) };
    });
  }

  async function 验并合(参数 = {}) {
    const 输入 = 是对象(参数) ? 参数 : {};
    const 分支输入 = 输入.分支;
    const 仓库输入 = 输入.仓库 ?? ".";
    const 派的人 = String(输入.派的人 ?? 设置.默认干活板块).trim() || 设置.默认干活板块;
    const 名字 =
      (typeof 输入.名字 === "string" && 输入.名字.trim() ? 输入.名字.trim() : "") ||
      String(分支输入 ?? "").replace(/^派活\//, "").trim() ||
      "验收";

    let 仓库;
    try {
      仓库 = 解析仓库(根, 仓库输入);
    } catch (错误) {
      const 条 = 记台账({
        仓库: String(仓库输入),
        分支: String(分支输入 ?? ""),
        档: "拒",
        结果: "没合",
        理由: 错误?.message ?? String(错误),
      });
      return { 档: "拒", 结果: "没合", 理由: 条.理由 };
    }

    let 分支;
    try {
      分支 = 验证分支(分支输入);
    } catch (错误) {
      const 条 = 记台账({
        仓库: 相对仓库(仓库),
        分支: String(分支输入 ?? ""),
        档: "拒",
        结果: "没合",
        理由: 错误?.message ?? String(错误),
      });
      return { 档: "拒", 结果: "没合", 理由: 条.理由 };
    }

    const 钥匙 = `${仓库}\u0000${分支}`;
    if (正在验收.has(钥匙)) return { 档: "", 结果: "正在验收" };
    正在验收.add(钥匙);

    try {
      let 判;
      try {
        判 = 算判档({ 仓库, 分支, 设置 });
      } catch (错误) {
        const 理由 = 错误?.message ?? String(错误);
        记台账({ 仓库: 相对仓库(仓库), 分支, 档: "拒", 结果: "没合", 理由 });
        return { 档: "拒", 结果: "没合", 理由 };
      }

      const 基础 = {
        仓库: 相对仓库(仓库),
        分支,
        档: 判.档,
        行数: 判.行数,
        文件数: 判.文件数,
      };

      // 派活说「干活期间主目录被动了手」：判不合，不往下验（不跑测试、不合并）。
      // 只挡合并、不动档位——判档结果照旧记在台账里；清单从事件字段读，不自己再采一遍。
      const 不合 = 取不合(输入);
      if (不合) {
        await 提醒派的人({ 派的人, 文字: `验收没过：${不合.理由}` });
        记台账({ ...基础, 结果: "不合，没合", 理由: 不合.理由, 主目录改动: 不合.文件们 });
        发("验收.不合", { ...基础, 理由: 不合.理由, 主目录改动: 不合.文件们 });
        return { 档: 判.档, 结果: "不合，没合", 理由: 不合.理由, 主目录改动: 不合.文件们 };
      }

      if (判.档 === "拒") {
        await 提醒派的人({ 派的人, 文字: `验收没过：${判.理由}` });
        记台账({ ...基础, 结果: "拒，没合", 理由: 判.理由 });
        发("验收.拒", { ...基础, 理由: 判.理由 });
        return { 档: "拒", 结果: "拒，没合", 理由: 判.理由 };
      }

      if (判.档 === "大") {
        const 意见 = await 请人验收({ 仓库, 分支, 名字, 判, 派的人 });
        if (!意见.通过) {
          await 提醒派的人({ 派的人, 文字: `验收没过：${意见.理由}` });
          记台账({ ...基础, 结果: "大档没通过，没合", 理由: 意见.理由 });
          发("验收.大档没过", { ...基础, 理由: 意见.理由 });
          return { 档: "大", 结果: "大档没通过，没合", 理由: 意见.理由 };
        }
      }

      const 副本 = path.join(仓库, ".副本", 名字);
      if (!fs.existsSync(副本)) {
        const 理由 = `找不到副本：${副本}，没法跑测试`;
        记台账({ ...基础, 结果: "没合", 理由 });
        return { 档: 判.档, 结果: "没合", 理由 };
      }

      const 测试 = await 跑测试({
        副本,
        档: 判.档 === "小" ? "小" : "中",
        文件们: 判.文件们,
        设置,
        根,
      });
      if (!测试.通过) {
        await 提醒派的人({ 派的人, 文字: `验收没过：${测试.说明}` });
        记台账({
          ...基础,
          结果: "测试没过，没合",
          理由: 测试.说明,
          相关测试: 测试.相关测试 ?? null,
        });
        发("验收.测试没过", { ...基础, 理由: 测试.说明 });
        return { 档: 判.档, 结果: "测试没过，没合", 理由: 测试.说明, 相关测试: 测试.相关测试 };
      }

      let 合并;
      try {
        合并 = await 合分支({ 仓库, 分支, 档: 判.档, 文件们: 判.文件们 });
      } catch (错误) {
        const 结果 =
          错误?.类型 === "主目录重叠"
            ? "主目录有重叠改动，没合"
            : 错误?.类型 === "合并冲突"
              ? "合并冲突，已撤回"
              : "合并出错，没合";
        await 提醒派的人({ 派的人, 文字: `验收没过：${错误?.message ?? String(错误)}` });
        记台账({ ...基础, 结果, 理由: 错误?.message ?? String(错误) });
        发("验收.没合", { ...基础, 结果, 理由: 错误?.message ?? String(错误) });
        return { 档: 判.档, 结果, 理由: 错误?.message ?? String(错误) };
      }

      // 合完在主目录跑全量：红了就把这次合并的 commit 撤掉（只撤这一个，不往前撤一串）。
      const 全量 = await 跑合后全量({ 仓库, 设置 });
      if (!全量.通过) {
        let 撤回提交 = null;
        let 撤回失败 = null;
        try {
          撤回提交 = (await revert合并({ 仓库, 合并提交: 合并.合并提交 })).退回提交;
        } catch (错误) {
          撤回失败 = 错误?.message ?? String(错误);
        }
        const 结果 = 撤回失败 ? "合后全量红，撤回失败" : "合后全量红，已撤回";
        const 全量栏 = 撤回失败 ? "红，撤回失败" : "红，已撤回";
        const 理由 = `相关测试绿、合后全量红：${全量.说明}`;
        await 提醒派的人({
          派的人,
          文字: `${理由}${撤回失败 ? `；撤回也失败：${撤回失败}` : `，已撤回 ${合并.合并提交.slice(0, 8)}`}`,
        });
        记台账({
          ...基础,
          结果,
          理由: 撤回失败 ? `${理由}；撤回失败：${撤回失败}` : 理由,
          合并提交: 合并.合并提交,
          撤回提交,
          相关测试: 测试.相关测试 ?? null,
          合后全量: 全量栏,
        });
        发("验收.合后全量红", { ...基础, 合并提交: 合并.合并提交, 理由: 全量.说明 });
        return {
          档: 判.档,
          结果,
          理由: 全量.说明,
          合并提交: 合并.合并提交,
          撤回提交,
          相关测试: 测试.相关测试 ?? null,
          合后全量: 全量栏,
        };
      }

      记台账({
        ...基础,
        结果: "已合",
        合并提交: 合并.合并提交,
        相关测试: 测试.相关测试 ?? null,
        合后全量: 全量.跳过 ? 全量.说明 : "通过",
        审核: "待审",
      });
      发("验收.已合", {
        ...基础,
        合并提交: 合并.合并提交,
      });

      if (设置.审核开关) {
        void 审核({
          仓库,
          分支,
          名字,
          判,
          合并提交: 合并.合并提交,
          派的人,
        }).catch((错误) => {
          记台账({
            ...基础,
            结果: "审核出错",
            合并提交: 合并.合并提交,
            审核: 错误?.message ?? String(错误),
          });
        });
      }

      return {
        档: 判.档,
        结果: "已合",
        合并提交: 合并.合并提交,
        相关测试: 测试.相关测试 ?? null,
        合后全量: 全量.跳过 ? 全量.说明 : "通过",
      };
    } finally {
      正在验收.delete(钥匙);
    }
  }

  function 记派活失败(数据 = {}) {
    if (!数据 || Number(数据.退出码) === 0) return null;
    return 记台账({
      仓库: 相对仓库(数据.仓库),
      分支: 数据.分支 ?? null,
      档: "没判",
      结果: `干活失败，退出码 ${数据.退出码}`,
    });
  }

  return {
    设置,
    台账路径,
    判档,
    验并合,
    记派活失败,
    相对仓库,
    // 给自检直接调；正式能力只注册「验收.判档」「验收.验并合」。
    请人验收,
    发修复派单,
  };
}
