// 开机自启（macOS launchd）：生成 ~/Library/LaunchAgents/<标识>.plist，开机跑 bin/start 或 bin/watchdog。
// 两个角色：叹生（默认，bin/start）和看门狗（bin/watchdog，独立进程，挂了自动拉起）。
// 换机器、换系统时只换这个插件；别的插件不直接碰 launchd。
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 默认前缀 = "com.tansheng";

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/开机自启 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(本文件), "..", "..");
}

/** 同一台机器、同一个项目路径，标识不变；项目挪走会换一个新标识。 */
export function 算标识(根, 前缀 = 默认前缀) {
  const 干净根 = String(根 ?? "").trim();
  if (!干净根) throw new Error("算开机自启标识要写明项目根");
  const 摘要 = crypto.createHash("sha1").update(path.resolve(干净根), "utf8").digest("hex").slice(0, 10);
  return `${前缀}.${摘要}`;
}

function 取家目录(家目录) {
  return path.resolve(家目录 ?? os.homedir());
}

function 取启动脚本(根) {
  return path.join(path.resolve(根), "bin", "start");
}

/** 角色只认两个：叹生（默认）和看门狗。别的值直接报错，别悄悄按叹生装。 */
export function 规整角色(角色) {
  const 值 = typeof 角色 === "string" ? 角色.trim() : "";
  if (!值 || 值 === "叹生") return "叹生";
  if (值 === "看门狗") return "看门狗";
  throw new Error(`开机自启的角色只认「叹生」和「看门狗」，收到：${角色}`);
}

/** 带角色的标识：叹生 com.tansheng.<哈希>，看门狗 com.tansheng.<哈希>.watchdog。 */
export function 算角色标识(根, 角色, 前缀 = 默认前缀) {
  const 名 = 算标识(根, 前缀);
  return 规整角色(角色) === "看门狗" ? `${名}.watchdog` : 名;
}

function 转xml(文本) {
  return String(文本)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * 用哪个 node：brew 升级会把 Cellar 里那个版本目录删掉，plist 写死它会静默失效。
 * 优先用稳定软链，都没有才回退当前进程的 node。
 */
export function 算node路径() {
  for (const 候选 of ["/opt/homebrew/bin/node", "/usr/local/bin/node"]) {
    try {
      if (fs.statSync(候选).isFile()) return 候选;
    } catch {
      // 没有这个路径就试下一个。
    }
  }
  return process.execPath;
}

/**
 * 开机跑起来时用的命令查找路径（PATH）。
 * launchd 给的 PATH 只有 /usr/bin:/bin 这几个，找不到 node，板块的 bash 也找不到装在家目录里的命令。
 * 所以装的时候把当时的 PATH 带上（node 所在目录放最前），去重；换机器重装一次就是那台机器的。
 */
export function 算PATH(原PATH = process.env.PATH ?? "") {
  const 段们 = [path.dirname(算node路径()), ...String(原PATH).split(":"), "/usr/bin", "/bin", "/usr/sbin", "/sbin"];
  const 见过 = new Set();
  return 段们
    .map((段) => 段.trim())
    .filter((段) => 段 && !见过.has(段) && 见过.add(段))
    .join(":");
}

/** 生成 plist 文本。路径在安装时按这台机器写死；项目挪走要重新装一次。 */
export function 造plist({ 根, 标识, 家目录, 角色 } = {}) {
  if (typeof 根 !== "string" || !根.trim()) throw new Error("装开机自启要写明项目根");
  const 项目根 = 根.trim();
  const 这个角色 = 规整角色(角色);
  const 启动脚本 = 取启动脚本(项目根);
  const 看门狗脚本 = path.join(path.resolve(项目根), "bin", "watchdog");
  if (这个角色 === "看门狗") {
    if (!fs.existsSync(看门狗脚本)) {
      throw new Error(`找不到看门狗脚本：${看门狗脚本}，先把项目搬完整`);
    }
  } else if (!fs.existsSync(启动脚本)) {
    throw new Error(`找不到启动脚本：${启动脚本}，先把项目搬完整`);
  }
  const 日志目录 = path.join(path.resolve(项目根), "data", "日志");
  const 日志前缀 = 这个角色 === "看门狗" ? "看门狗" : "开机自启";
  const 输出日志 = path.join(日志目录, `${日志前缀}.out.log`);
  const 错误日志 = path.join(日志目录, `${日志前缀}.err.log`);
  const 名 = 标识 ?? 算角色标识(项目根, 这个角色);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "  <key>Label</key>",
    `  <string>${转xml(名)}</string>`,
    "  <key>ProgramArguments</key>",
    "  <array>",
    这个角色 === "看门狗"
      ? `    <string>${转xml(算node路径())}</string>`
      : "    <string>/bin/bash</string>",
    这个角色 === "看门狗"
      ? `    <string>${转xml(看门狗脚本)}</string>`
      : `    <string>${转xml(启动脚本)}</string>`,
    "  </array>",
    "  <key>RunAtLoad</key>",
    "  <true/>",
    这个角色 === "看门狗" ? "  <key>KeepAlive</key>" : null,
    这个角色 === "看门狗" ? "  <true/>" : null,
    "  <key>EnvironmentVariables</key>",
    "  <dict>",
    "    <key>PATH</key>",
    `    <string>${转xml(算PATH())}</string>`,
    "  </dict>",
    "  <key>WorkingDirectory</key>",
    `  <string>${转xml(path.resolve(项目根))}</string>`,
    "  <key>StandardOutPath</key>",
    `  <string>${转xml(输出日志)}</string>`,
    "  <key>StandardErrorPath</key>",
    `  <string>${转xml(错误日志)}</string>`,
    "</dict>",
    "</plist>",
    "",
  ]
    .filter((行) => 行 !== null)
    .join("\n");
}

function 检查系统() {
  if (process.platform !== "darwin") {
    throw new Error("开机自启现在只支持 macOS；这台机器先跳过");
  }
}

function plist路径({ 家目录, 标识 }) {
  return path.join(取家目录(家目录), "Library", "LaunchAgents", `${标识}.plist`);
}

/** 当前用户的 launchd 域，例如 gui/501。 */
export function 取域() {
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  if (uid === null) throw new Error("取不到当前用户 id，没法登记开机自启");
  return `gui/${uid}`;
}

/**
 * 把 plist 登记进系统（launchctl bootstrap）。失败就抛错，不许「写了文件就算装好」。
 * 主人 2026-11-08 定的规矩：装完自己拿去系统登记，不留「你还要手动跑一条」的尾巴。
 */
export function 登记plist({ 文件, 域 = 取域() } = {}) {
  if (typeof 文件 !== "string" || !文件.trim()) throw new Error("登记要写明 plist 路径");
  const 结果 = spawnSync("launchctl", ["bootstrap", 域, 文件], {
    encoding: "utf8",
    timeout: 15000,
  });
  if (结果.error) throw new Error(`launchctl 起不来：${结果.error.message}`);
  if (结果.status !== 0) {
    const 说明 = String(结果.stderr ?? 结果.stdout ?? "").trim() || `退出码 ${结果.status}`;
    throw new Error(`plist 写好了，但系统登记失败：${说明}`);
  }
  return { 登记: true, 域 };
}

/** 先把旧的摘掉（可能压根没登记，失败不管）。 */
function 摘掉旧登记(标识, 域) {
  spawnSync("launchctl", ["bootout", `${域}/${标识}`], { encoding: "utf8", timeout: 15000 });
}

/** 装：写 plist 并登记进系统。只写自己家目录下的 LaunchAgents，不碰系统别的地方。 */
export function 装({ 根, 家目录, 标识, 角色, 不登记 = false } = {}) {
  检查系统();
  if (typeof 根 !== "string" || !根.trim()) throw new Error("装开机自启要写明项目根");
  const 项目根 = path.resolve(根.trim());
  const 这个角色 = 规整角色(角色);
  const 名 = 标识 ?? 算角色标识(项目根, 这个角色);
  const 文件 = plist路径({ 家目录, 标识: 名 });
  fs.mkdirSync(path.join(项目根, "data", "日志"), { recursive: true });
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 造plist({ 根: 项目根, 标识: 名, 家目录, 角色: 这个角色 }), "utf8");

  // 测试（指定了家目录）和显式要求不登记的，只写文件，不碰真系统。
  if (家目录 || 不登记) {
    return { 装好了: true, 角色: 这个角色, 标识: 名, 文件, 登记: false, 说明: "只写了 plist，没进系统登记" };
  }

  const 域 = 取域();
  摘掉旧登记(名, 域); // 免得两份
  const 登记结果 = 登记plist({ 文件, 域 });
  return { 装好了: true, 角色: 这个角色, 标识: 名, 文件, 登记: true, 域: 登记结果.域 };
}

/** 卸：挪进 LaunchAgents/.叹生已卸载/，不直接删。 */
export function 卸({ 家目录, 标识 } = {}) {
  检查系统();
  if (typeof 标识 !== "string" || !标识.trim()) throw new Error("卸开机自启要写明标识");
  const 文件 = plist路径({ 家目录, 标识: 标识.trim() });
  if (!fs.existsSync(文件)) return { 卸了: false, 标识: 标识.trim(), 原因: "没有这个开机自启" };
  const 归档 = path.join(取家目录(家目录), "Library", "LaunchAgents", ".叹生已卸载");
  fs.mkdirSync(归档, { recursive: true });
  let 目标 = path.join(归档, `${标识.trim()}.plist`);
  let 序号 = 2;
  while (fs.existsSync(目标)) {
    目标 = path.join(归档, `${标识.trim()}-${序号}.plist`);
    序号 += 1;
  }
  fs.renameSync(文件, 目标);
  // 已经从 LaunchAgents 挪走了，但系统那边还挂着一个 job，要摘掉，否则重启还会被拉起。
  if (!家目录) {
    try {
      spawnSync("launchctl", ["bootout", `${取域()}/${标识.trim()}`], { encoding: "utf8", timeout: 15000 });
    } catch {
      // 摘不掉不算卸载失败：文件已经挪走了，下一次开机不会再加载。
    }
  }
  return { 卸了: true, 标识: 标识.trim(), 移到: 目标 };
}

/** 看现在装没装。 */
export function 状态({ 家目录, 标识 } = {}) {
  if (typeof 标识 !== "string" || !标识.trim()) throw new Error("查开机自启要写明标识");
  const 文件 = plist路径({ 家目录, 标识: 标识.trim() });
  return {
    装了: fs.existsSync(文件),
    标识: 标识.trim(),
    角色: 标识.trim().endsWith(".watchdog") ? "看门狗" : "叹生",
    文件,
  };
}
