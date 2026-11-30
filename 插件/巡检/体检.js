// bin/check 的三项（都属于「机器照看」这条线）：
// 1) Tailscale 状态：配了「这台要 Tailscale」就必须有二进制 + 在跑；没配就跳过，但要留痕迹，不静默。
// 2) 开机自启：plist 文件在、launchctl 里却没有它 → 红。这台机器 2026-11-08 就是这么静默失效的。
//
// 周会 会-1794139286178-0279 采纳项 5、6：之前这两处都是「永远绿」，绿了也说明不了什么。
// 测试用的覆盖（不碰真环境）：
//   TANSHENG_TAILSCALE       指定 Tailscale 二进制路径
//   TANSHENG_LAUNCHAGENTS    指定 LaunchAgents 目录
//   TANSHENG_LAUNCHCTL_LIST  指定一份 `launchctl list` 的输出文件
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const 默认候选 = ["/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale", "/usr/bin/tailscale"];
const 默认前缀 = "com.tansheng";

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

function 找二进制() {
  const 覆盖 = String(process.env["TANSHENG_TAILSCALE"] ?? "").trim();
  if (覆盖) return fs.existsSync(覆盖) ? 覆盖 : null;
  for (const 路径 of 默认候选) {
    try {
      fs.accessSync(路径, fs.constants.X_OK);
      return 路径;
    } catch {
      // 继续找下一个
    }
  }
  return null;
}

/** 取一次状态：{ 状态, IPv4, 错误 }。 */
function 取状态(二进制) {
  let 原始;
  try {
    原始 = execFileSync(二进制, ["status", "--json"], {
      encoding: "utf8",
      timeout: 8000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (错误) {
    const 摘要 = String(错误?.stderr ?? 错误?.message ?? 错误).split(/\r?\n/)[0].trim();
    return { 错误: 摘要 || "取不到 Tailscale 状态" };
  }
  let 数据;
  try {
    数据 = JSON.parse(原始);
  } catch {
    return { 错误: "tailscale status --json 的输出不是合法 JSON" };
  }
  const 自己 = 数据?.Self ?? {};
  const IPv4 = (自己.TailscaleIPs ?? []).find((值) => typeof 值 === "string" && 值.includes(".")) ?? null;
  return {
    状态: String(数据?.BackendState ?? "").trim() || "（没说）",
    IPv4,
  };
}

/** 「未启用」不能静默：留一个带时间的痕迹文件，谁都能看出这台没在管 Tailscale。 */
function 记未启用(根, 原因) {
  const 文件 = path.join(根, "data", "插件", "巡检", "Tailscale-未启用.txt");
  try {
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    fs.writeFileSync(文件, `${new Date().toISOString()} ${原因}\n`, "utf8");
  } catch {
    // 写不了痕迹不算体检失败。
  }
}

function 清未启用(根) {
  const 文件 = path.join(根, "data", "插件", "巡检", "Tailscale-未启用.txt");
  try {
    fs.rmSync(文件, { force: true });
  } catch {
    // 清不掉不影响判定。
  }
}

function 查Tailscale(根) {
  const 配置 = 读json(path.join(根, "config", "本机.json")) ?? {};
  const 要Tailscale = 配置.要Tailscale === true;
  const 二进制 = 找二进制();

  if (!二进制) {
    if (要Tailscale) {
      return [
        "Tailscale：config/本机.json 写了 要Tailscale:true，但找不到 Tailscale 二进制" +
          "（brew 换路径或没装）。要么装回来，要么把这一项改成 false",
      ];
    }
    记未启用(根, "配置没要 Tailscale，本机也没装，跳过");
    return [];
  }

  const 状态 = 取状态(二进制);
  if (状态.错误) {
    记未启用(根, `装了但连不上：${状态.错误}`);
    return [`tailscale 装了但连不上守护进程：${状态.错误}（起服务：sudo brew services start Tailscale）`];
  }
  if (状态.状态 !== "Running") {
    return [`tailscale 不在 Running（当前「${状态.状态}」）：手机端会连不上，查 tailscale status`];
  }
  if (!状态.IPv4) {
    return ["Tailscale 在跑，但本机没有 100.x 的 IPv4 地址，serve 用不了"];
  }
  清未启用(根);
  return [];
}

function 读launchctl( ) {
  const 覆盖 = String(process.env["TANSHENG_LAUNCHCTL_LIST"] ?? "").trim();
  try {
    if (覆盖) return fs.readFileSync(覆盖, "utf8");
    return execFileSync("launchctl", ["list"], { encoding: "utf8", timeout: 8000 });
  } catch (错误) {
    return null;
  }
}

/** plist 在、launchctl 里没有它 → 红。验的是「有没有被系统登记」，不是「重启后会不会自己起来」。 */
function 查开机自启() {
  const 目录 = String(process.env["TANSHENG_LAUNCHAGENTS"] ?? "").trim()
    ? String(process.env["TANSHENG_LAUNCHAGENTS"]).trim()
    : path.join(process.env.HOME ?? "", "Library", "LaunchAgents");
  let 名们;
  try {
    名们 = fs
      .readdirSync(目录)
      .filter((名) => 名.startsWith(默认前缀) && 名.endsWith(".plist"))
      .map((名) => 名.slice(0, -".plist".length));
  } catch {
    return []; // 没有 LaunchAgents 目录＝这套没装自启，不报。
  }
  if (名们.length === 0) return [];

  const 输出 = 读launchctl();
  if (输出 === null) {
    return ["开机自启：launchctl list 跑不起来，没法确认 plist 有没有登记"];
  }
  const 已登记 = new Set(
    输出
      .split(/\r?\n/)
      .map((行) => 行.trim().split(/\s+/).at(-1))
      .filter(Boolean),
  );

  const 缺 = 名们.filter((名) => !已登记.has(名));
  if (缺.length === 0) return [];
  return [
    `开机自启：这些 plist 在 ${目录} 里，但 launchctl 里没有它们：${缺.join("、")}` +
      "（重启后不会自己起来；登记：launchctl bootstrap gui/$(id -u) <plist 路径>）",
  ];
}

export async function 体检({ 根 } = {}) {
  if (!根) throw new Error("巡检体检需要项目根");
  return [...查Tailscale(根), ...查开机自启()];
}
