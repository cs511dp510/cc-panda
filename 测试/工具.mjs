// 测试用的小工具：临时项目根、假插件、装注册表、跑命令。
// 所有测试数据都放系统临时目录，不往项目的 data/ 里留东西。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建事件总线 } from "../内核/事件.mjs";
import { 建日志 } from "../内核/日志.mjs";
import { 建注册表, 读能力名表 } from "../内核/注册表.mjs";

const 本文件 = fileURLToPath(import.meta.url);
export const 项目根 = path.resolve(path.dirname(本文件), "..");

export function 找空闲端口() {
  return new Promise((解决, 拒绝) => {
    const 服务 = net.createServer();
    服务.once("error", 拒绝);
    服务.listen(0, "127.0.0.1", () => {
      const 端口 = 服务.address().port;
      服务.close(() => 解决(端口));
    });
  });
}

export async function 造临时根(选项 = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生测试-"));
  const 端口 = 选项.端口 ?? (await 找空闲端口());
  const 界面端口 = 选项.界面端口 ?? (端口 < 65535 ? 端口 + 1 : 端口 - 1);
  const 配置 = {
    端口: { 发动机: 端口, 界面: 界面端口 },
    默认模型: 选项.默认模型 ?? { 提供方: "假", 型号: "假" },
    允许假模型: 选项.允许假模型 ?? true,
  };
  if (选项.压缩) 配置.压缩 = 选项.压缩;
  if (选项.额外配置 && typeof 选项.额外配置 === "object") {
    Object.assign(配置, 选项.额外配置);
  }
  const 配置路径 = path.join(根, "config", "本机.json");
  fs.mkdirSync(path.dirname(配置路径), { recursive: true });
  fs.writeFileSync(配置路径, JSON.stringify(配置, null, 2), "utf8");
  return {
    根,
    端口,
    界面端口,
    配置,
    配置路径,
    清理() {
      fs.rmSync(根, { recursive: true, force: true });
    },
  };
}

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

/**
 * 在临时根的 插件/<文件夹> 下造一个插件。
 * 缺哪个文件就传 缺: ["index.js"]；plugin.json 想写坏就传 pluginJson文本。
 */
export function 写插件(根, 文件夹, 选项 = {}) {
  const 目录 = path.join(根, "插件", 文件夹);
  fs.mkdirSync(目录, { recursive: true });
  const 信息 = {
    名字: 选项.名字 ?? 文件夹,
    类型: 选项.类型 ?? "公共",
    版本: 选项.版本 ?? "0.1.0",
    需要: 选项.需要 ?? [],
    提供: 选项.提供 ?? [],
    入口: 选项.入口 ?? "index.js",
    默认开: 选项.默认开 ?? true,
  };
  const 缺 = new Set(选项.缺 ?? []);

  if (!缺.has("plugin.json")) {
    const 文本 = 选项.pluginJson文本 ?? JSON.stringify(信息, null, 2);
    写文件(path.join(目录, "plugin.json"), 文本);
  }
  if (!缺.has("index.js")) {
    写文件(path.join(目录, 信息.入口), 选项.入口内容 ?? "export function setup(ctx) {}\n");
  }
  if (!缺.has("README.md")) 写文件(path.join(目录, "README.md"), "# 测试插件\n\n测试用。\n");
  if (!缺.has("selftest.js")) {
    写文件(path.join(目录, "selftest.js"), 选项.selftest内容 ?? "process.exit(0);\n");
  }
  return 目录;
}

/** 从工作副本往上找真正的 node_modules（主目录里有一份，副本里可能没有）。 */
export function 找真实依赖(起点) {
  let 当前 = path.resolve(起点);
  while (true) {
    const 候选 = path.join(当前, "node_modules");
    if (fs.existsSync(候选)) return 候选;
    const 上一级 = path.dirname(当前);
    if (上一级 === 当前) return null;
    当前 = 上一级;
  }
}

/** 把真插件复制到临时根，让插件自己算出来的项目根也是临时根。 */
export function 复制插件(根, 名字) {
  const 源 = path.join(项目根, "插件", 名字);
  const 目标 = path.join(根, "插件", 名字);
  fs.cpSync(源, 目标, { recursive: true });
  // 临时根也要像个能被验收的项目：验收插件用子进程调 bin/共用/映射.mjs，
  // 那在里面用 bin/共用/找测试.mjs 算「哪些测试存在」。不给的话验收在临时根里一步都跑不动。
  const 共用源 = path.join(项目根, "bin", "共用");
  const 共用目标 = path.join(根, "bin", "共用");
  if (fs.existsSync(共用源)) {
    fs.mkdirSync(共用目标, { recursive: true });
    for (const 文件 of fs.readdirSync(共用源)) {
      const 源 = path.join(共用源, 文件);
      if (!fs.statSync(源).isFile()) continue;
      const 目标 = path.join(共用目标, 文件);
      if (!fs.existsSync(目标)) fs.copyFileSync(源, 目标);
    }
  }
  // 临时根里没有依赖包，软链到项目的 node_modules，别把整包复制过去。
  const 依赖 = path.join(根, "node_modules");
  if (!fs.existsSync(依赖)) {
    const 真依赖 = 找真实依赖(项目根);
    if (真依赖) fs.symlinkSync(真依赖, 依赖, "dir");
  }
  return 目标;
}

/**
 * 建日志、事件总线、注册表，装一遍。
 * 临时把 TANSHENG_ROOT 指到这次用的根，装完还原，避免测试之间互相影响。
 */
export async function 装插件(选项 = {}) {
  const 根 = 选项.根;
  if (!根) throw new Error("装插件需要根");
  const 配置 = 选项.配置 ?? {};
  const 插件目录 = 选项.插件目录 ?? path.join(根, "插件");
  const 旧根 = process.env.TANSHENG_ROOT;
  process.env.TANSHENG_ROOT = 根;

  const 日志 = 建日志({ 根 });
  const 总线 = 建事件总线({ 日志 });
  const 能力名表 = 选项.能力名表 ?? 读能力名表(path.join(项目根, "内核", "能力名表.json"));
  const 注册表 = 建注册表({ 根, 日志, 配置, 能力名表, 插件目录 });
  注册表.接总线(总线);
  const 结果 = await 注册表.装载全部();

  function 还原根() {
    if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
    else process.env.TANSHENG_ROOT = 旧根;
  }

  return { 根, 配置, 日志, 总线, 注册表, 能力名表, ...结果, 还原根 };
}

export function 等(条件, 毫秒 = 10000, 说明 = "等条件成立") {
  return new Promise((解决, 拒绝) => {
    const 开始 = Date.now();
    const 定时 = setInterval(() => {
      let 成立 = false;
      try {
        成立 = Boolean(条件());
      } catch {
        成立 = false;
      }
      if (成立) {
        clearInterval(定时);
        解决();
      } else if (Date.now() - 开始 > 毫秒) {
        clearInterval(定时);
        拒绝(new Error(`等超时了：${说明}`));
      }
    }, 20);
  });
}

export function 等异步(条件, 毫秒 = 10000, 说明 = "等条件成立") {
  return new Promise((解决, 拒绝) => {
    const 开始 = Date.now();
    const 定时 = setInterval(async () => {
      let 成立 = false;
      try {
        成立 = Boolean(await 条件());
      } catch {
        成立 = false;
      }
      if (成立) {
        clearInterval(定时);
        解决();
      } else if (Date.now() - 开始 > 毫秒) {
        clearInterval(定时);
        拒绝(new Error(`等超时了：${说明}`));
      }
    }, 50);
  });
}

export function 读日志(根) {
  const 目录 = path.join(根, "data", "日志");
  if (!fs.existsSync(目录)) return [];
  const 行 = [];
  for (const 文件 of fs.readdirSync(目录).sort()) {
    if (!文件.endsWith(".jsonl")) continue;
    for (const 一条 of fs.readFileSync(path.join(目录, 文件), "utf8").split("\n")) {
      if (!一条.trim()) continue;
      try {
        行.push(JSON.parse(一条));
      } catch {
        // 坏行跳过。
      }
    }
  }
  return 行;
}

export function 跑(命令, 参数 = [], 选项 = {}) {
  return spawnSync(命令, 参数, {
    encoding: "utf8",
    timeout: 60000,
    ...选项,
  });
}

export function 跑启动(参数 = [], 选项 = {}) {
  return 跑("bash", [path.join(项目根, "bin", "start"), ...参数], {
    cwd: 项目根,
    ...选项,
  });
}

export function 跑叫能力(能力名, 参数文本 = "{}", 配置路径) {
  const 参数 = [path.join(项目根, "bin", "call"), 能力名, 参数文本];
  if (配置路径) 参数.push("--配置", 配置路径);
  return 跑(process.execPath, 参数, { cwd: 项目根 });
}
