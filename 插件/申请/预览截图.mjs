// 给待装面板截一张预览图。找不到浏览器就不截，不影响检查和审批。
// 只写 data/插件/申请/预览/，不碰界面程序，也不联网。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function 读json(文件) {
  try {
    return JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch {
    return null;
  }
}

function 找可执行(名字) {
  const 结果 = spawnSync("which", [名字], { encoding: "utf8", timeout: 3000 });
  const 路径 = String(结果.stdout ?? "").trim();
  return 结果.status === 0 && 路径 ? 路径 : null;
}

function 找浏览器(设置 = {}) {
  const 指定 = [process.env.TANSHENG_CHROME, 设置.浏览器].find(
    (项) => typeof 项 === "string" && 项.trim(),
  );
  if (指定 && fs.existsSync(指定.trim())) return 指定.trim();

  for (const 名字 of ["chromium", "google-chrome", "google-chrome-stable", "chrome"]) {
    const 路径 = 找可执行(名字);
    if (路径) return 路径;
  }

  if (process.platform === "darwin") {
    const 查 = spawnSync(
      "mdfind",
      ["kMDItemCFBundleIdentifier == 'com.google.Chrome' || kMDItemCFBundleIdentifier == 'org.chromium.Chromium'"],
      { encoding: "utf8", timeout: 3000 },
    );
    const 应用 = String(查.stdout ?? "")
      .split(/\r?\n/)
      .map((项) => 项.trim())
      .find(Boolean);
    if (应用) {
      const 可执行 = path.join(应用, "Contents", "MacOS", "Google Chrome");
      const 铬 = path.join(应用, "Contents", "MacOS", "Chromium");
      if (fs.existsSync(可执行)) return 可执行;
      if (fs.existsSync(铬)) return 铬;
    }
  }
  return null;
}

function 主题变量(根) {
  const 主题 = 读json(path.join(根, "界面", "外壳", "主题", "ribbon.json"));
  const 浅 = 主题?.浅 ?? {};
  const 表 = {
    底: "--底",
    面板底: "--面板底",
    线: "--线",
    字: "--字",
    字淡: "--字-淡",
    字更淡: "--字-更淡",
    强调: "--强调",
    强调字: "--强调字",
    好: "--好",
    等: "--等",
    坏: "--坏",
    标签底: "--标签底",
    强调浅: "--强调浅",
    按钮高光: "--按钮高光",
    发光: "--发光",
    面板阴影: "--面板阴影",
  };
  const 行们 = [];
  for (const [键, 变量] of Object.entries(表)) {
    if (浅[键] !== undefined) 行们.push(`${变量}: ${浅[键]};`);
  }
  for (const 键 of ["字号", "疏密", "圆角", "按钮圆角", "标题字体", "等宽", "标题字重"]) {
    if (主题?.[键] !== undefined) {
      const 变量 =
        键 === "按钮圆角"
          ? "--按钮圆角"
          : 键 === "标题字体"
            ? "--标题字体"
            : 键 === "等宽"
              ? "--等宽"
              : 键 === "标题字重"
                ? "--标题字重"
                : `--${键}`;
      行们.push(`${变量}: ${主题[键]};`);
    }
  }
  return 行们.join("\n");
}

function 转义脚本(文本) {
  return String(文本).replace(/<\/script/gi, "<\\/script");
}

function 造预览页({ 根, 目录, 说明 }) {
  const 入口 = path.join(目录, 说明.入口);
  let 代码 = fs.readFileSync(入口, "utf8");
  if (/\bimport\s/.test(代码) || /\bexport\s+(?!default)/.test(代码)) {
    return { 合格: false, 原因: "面板入口用了 import 或多个 export，预览截图只支持单文件面板" };
  }
  代码 = 代码.replace(/\bexport\s+default\s+/, "const __渲染 = ");

  const 假数据 = 读json(path.join(目录, "假数据.json")) ?? {};
  const 设置 = {};
  for (const 项 of 说明.设置项 ?? []) 设置[项.名] = 项.默认;

  const 工具脚本 = `
    const 假数据 = ${JSON.stringify(假数据).replace(/</g, "\\u003c")};
    const 设置 = ${JSON.stringify(设置).replace(/</g, "\\u003c")};
    function 解析读(路径) {
      const 网址 = new URL(路径, "http://叹生");
      const 名 = decodeURIComponent(网址.pathname);
      if (名 === "/板块") return 假数据.板块 ?? [];
      if (名 === "/要你处理") return 假数据.要你处理 ?? [];
      if (名 === "/派活进度") return 假数据.派活进度 ?? [];
      if (名 === "/消息") return 假数据.消息 ?? [];
      if (名 === "/台账") return 假数据.台账 ?? { 板块: [] };
      if (名 === "/待发") return 假数据.待发 ?? [];
      if (名 === "/待办") return 假数据.待办 ?? [];
      if (名 === "/能力更新") return 假数据.能力更新 ?? [];
      if (名 === "/最近定了什么") return 假数据.最近定了什么 ?? [];
      if (名 === "/页面") return 假数据.页面们 ?? [];
      if (名.startsWith("/对话/")) {
        const 板块 = decodeURIComponent(名.slice("/对话/".length));
        return { 板块, 消息: 假数据.对话们?.[板块] ?? [] };
      }
      if (名.startsWith("/页面/")) return 假数据.页面?.[decodeURIComponent(名.slice("/页面/".length))] ?? {};
      if (名 === "/文件") {
        const 文件路径 = 网址.searchParams.get("路径") ?? "";
        const 内容 = 假数据.文件?.[文件路径];
        if (内容 === undefined) throw new Error("假数据里没有这个文件：" + 文件路径);
        return { 通过: true, 路径: 文件路径, 内容 };
      }
      if (名 === "/目录") {
        const 目录路径 = 网址.searchParams.get("路径") ?? "";
        return { 通过: true, 路径: 目录路径, 项: 假数据.目录?.[目录路径] ?? [] };
      }
      throw new Error("假工具不认识这个读：" + 路径);
    }
    const 工具 = {
      读: async (路径) => 解析读(String(路径)),
      点: async (按钮, 参数) => 假数据.按钮结果?.[按钮] ?? { 好了: true, 按钮, 参数 },
      订阅: () => () => {},
      记: async () => ({ 记好了: true }),
      取: async () => null,
      标题小字: () => {},
      点开: () => {},
      日志: () => {},
      当前: { 板块: "检查", 面板编号: "检查", 页面的AI: { 口子: "叹生", 板块: "检查" }, 模式: "格", 点开参数: {} },
    };
    const 根 = document.getElementById("根");
    Promise.resolve()
      .then(() => __渲染(根, 设置, 工具))
      .then(() => { document.body.dataset.画好了 = "是"; })
      .catch((错误) => {
        document.body.dataset.画好了 = "错";
        document.body.textContent = "预览出错：" + (错误?.message ?? 错误);
      });
  `;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  :root {
    ${主题变量(根)}
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; }
  body {
    background: var(--底);
    color: var(--字);
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    font-size: var(--字号, 13px);
    padding: 12px;
  }
  #根 { min-height: 500px; }
  .预览标题 { color: var(--字-更淡); font-size: calc(var(--字号, 13px) * .78); margin: 0 0 8px; }
</style>
</head>
<body>
<div class="预览标题">${转义脚本(说明.名字)} · 待装面板预览</div>
<div id="根"></div>
<script>
${转义脚本(代码)}
${工具脚本}
</script>
</body>
</html>`;
  return { 合格: true, html };
}

function 安全文件名(名字) {
  return String(名字).replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 80) || "面板";
}

/** 截一张预览图；成功返回文件相对路径和 data URL。 */
export function 截预览图({ 根, 面板目录, 说明, 设置 = {} } = {}) {
  if (!说明?.名字) return { 成功: false, 原因: "没有面板说明，截不了预览图" };
  if (设置.截图开关 === false) return { 成功: false, 原因: "截图开关关着" };

  const 页面 = 造预览页({ 根, 目录: 面板目录, 说明 });
  if (!页面.合格) return { 成功: false, 原因: 页面.原因 };

  const 浏览器 = 找浏览器(设置);
  if (!浏览器) {
    return { 成功: false, 原因: "没找到 Chrome/Chromium；装上浏览器后重新检查就能有预览图" };
  }

  const 预览目录 = path.join(根, "data", "插件", "申请", "预览");
  fs.mkdirSync(预览目录, { recursive: true });
  const 名字 = 安全文件名(说明.名字);
  const html文件 = path.join(预览目录, `${名字}.html`);
  const png文件 = path.join(预览目录, `${名字}.png`);
  fs.writeFileSync(html文件, 页面.html, "utf8");
  try {
    fs.rmSync(png文件, { force: true });
  } catch {
    // 删不掉旧图就覆盖；截不出来再报。
  }

  const 宽 = Number(设置.预览宽度) > 0 ? Math.floor(Number(设置.预览宽度)) : 900;
  const 高 = Number(设置.预览高度) > 0 ? Math.floor(Number(设置.预览高度)) : 560;
  const 超时 = Number(设置.截图超时毫秒) > 0 ? Math.floor(Number(设置.截图超时毫秒)) : 15000;
  const 结果 = spawnSync(
    浏览器,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-sandbox",
      "--allow-file-access-from-files",
      `--window-size=${宽},${高}`,
      "--force-device-scale-factor=1",
      "--virtual-time-budget=1800",
      `--screenshot=${png文件}`,
      `file://${html文件}`,
    ],
    { encoding: "utf8", timeout: 超时 },
  );

  if (!fs.existsSync(png文件) || fs.statSync(png文件).size === 0) {
    const 尾巴 = `${结果.stderr ?? ""}${结果.stdout ?? ""}`.trim().split(/\r?\n/).slice(-3).join(" ");
    return { 成功: false, 原因: `浏览器没截出图${尾巴 ? `：${尾巴.slice(0, 300)}` : ""}` };
  }

  try {
    const 内容 = fs.readFileSync(png文件);
    return {
      成功: true,
      文件: path.relative(根, png文件).split(path.sep).join("/"),
      数据网址: `data:image/png;base64,${内容.toString("base64")}`,
    };
  } catch (错误) {
    return { 成功: false, 原因: `预览图读不出来：${错误?.message ?? 错误}` };
  }
}
