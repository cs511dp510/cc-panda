// 界面静态路由：把 界面/ 里的页面用 HTTP 给浏览器看（地址 /ui/*）。
// 只有 127.0.0.1 能连（跟接口同一个端口、同一道 listen），别的地方连不上。
//
// 窗口自己走 tansheng://，浏览器里没有这个协议，所以页面上写死的
// tansheng://shell/... 会在吐出去的时候换成 /ui/...；CSP 里那个 tansheng: 也一起换。
// 这是给第一步「浏览器先能打开」搭的桥，以后页面地址改成 /ui/ 了就删掉这一层。
import path from "node:path";

export const 内容类型 = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

/** 这几个后缀吐出去之前要换地址；图片、字体原样给。 */
export const 文本后缀 = new Set([
  ".html",
  ".htm",
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".json",
  ".map",
  ".txt",
  ".svg",
]);

const 本机来源 = "'self' http://127.0.0.1:* http://localhost:* http://*:*"; // 末尾 http://*:*：局域网地址（平板用 192.168.x.x 打开）；iPad 浏览器在沙箱 iframe 里认不出 'self'

function 在目录里(目录, 目标) {
  const 根 = path.resolve(目录);
  return 目标 === 根 || 目标.startsWith(根 + path.sep);
}

/**
 * /ui/ 后面的相对地址去哪个目录找：前缀长的先试。
 * - dep/gridstack/ 只放那两个自己要用的文件，别的依赖不给；
 * - panel/ 是各面板自己的代码；
 * - 其余的都在 界面/外壳/ 里。
 */
export function 造地址表(根) {
  return [
    {
      前缀: "dep/gridstack/",
      目录: path.join(根, "界面", "窗口", "node_modules", "gridstack", "dist"),
      只许: new Set(["gridstack-all.js", "gridstack.min.css"]),
    },
    { 前缀: "panel/", 目录: path.join(根, "界面", "面板") },
    { 前缀: "", 目录: path.join(根, "界面", "外壳") },
  ];
}

/**
 * 把 /ui/ 后面的相对地址算成一个具体的文件。
 * 算不出来就带状态码和原因回去，不抛错。
 */
export function 解析静态路径(相对, 地址表) {
  const 干净 = String(相对 ?? "");
  if (!干净) return { 文件: null, 状态码: 404, 原因: "没写要哪个文件" };
  if (干净.includes("\0")) return { 文件: null, 状态码: 400, 原因: "路径里有怪字符" };

  for (const 项 of 地址表) {
    if (!干净.startsWith(项.前缀)) continue;
    const 余 = 干净.slice(项.前缀.length) || "index.html";
    if (余.split("/").some((段) => !段 || 段 === "." || 段 === ".." || 段.startsWith("."))) {
      return { 文件: null, 状态码: 403, 原因: "路径不许出去" };
    }
    if (项.只许 && !项.只许.has(余)) {
      return { 文件: null, 状态码: 403, 原因: "这个依赖没开放" };
    }
    const 文件 = path.resolve(项.目录, ...余.split("/"));
    if (!在目录里(项.目录, 文件)) return { 文件: null, 状态码: 403, 原因: "路径不许出去" };
    return { 文件, 后缀: path.extname(文件).toLowerCase() };
  }
  return { 文件: null, 状态码: 404, 原因: "没有这个文件" };
}

/**
 * 吐给浏览器之前换掉窗口专用的地址：
 * tansheng://shell/x → /ui/x，tansheng://panel/x → /ui/panel/x，tansheng://dep/x → /ui/dep/x；
 * HTML 里剩下的 tansheng:（CSP 里那个）换成自家来源。
 */
export function 改写地址(文本, 后缀) {
  if (typeof 文本 !== "string") return 文本;
  if (!文本后缀.has(后缀)) return 文本;
  let 结果 = 文本.replace(/tansheng:\/\/(shell|panel|dep)\//g, (整个, 主机) =>
    主机 === "shell" ? "/ui/" : `/ui/${主机}/`,
  );
  if (后缀 === ".html" || 后缀 === ".htm") 结果 = 结果.replace(/tansheng:/g, 本机来源);
  return 结果;
}
