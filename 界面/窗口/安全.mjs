// Electron 的安全设置集中在这里，测试直接读这份断言。
// 照 Electron 官方安全清单：渲染进程不开 Node、开上下文隔离、开沙箱、不许跳外网、新窗口一律拦下。

export const 窗口安全选项 = Object.freeze({
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  contextIsolation: true,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  experimentalFeatures: false,
  webviewTag: false,
  enableRemoteModule: false,
  spellcheck: false,
});

/** 主窗口只许在自己的外壳里走；面板在自己的 iframe 里，不靠顶层导航。 */
/** 主窗口只许在自己的外壳里走（窗口自己的协议，或接口吐的 /ui/）；面板在自己的 iframe 里，不靠顶层导航。 */
const 本机主机名 = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function 允许导航(网址) {
  try {
    const 地址 = new URL(网址);
    if (地址.protocol === "tansheng:") return 地址.hostname === "shell";
    // 页面也走 HTTP 时，顶层只许自家那个页面，别的网址和新窗口照旧拦下。
    return (
      (地址.protocol === "http:" || 地址.protocol === "https:") &&
      本机主机名.has(地址.hostname) &&
      地址.pathname.startsWith("/ui/")
    );
  } catch {
    return false;
  }
}

/** 任何 window.open、target=_blank、外部链接都不开新窗口。 */
export function 允许开新窗口() {
  return false;
}

export { 算新增要你处理, 数要你处理 } from "../外壳/核心/状态.mjs";

export const 安全清单 = Object.freeze([
  ["渲染进程不开 Node", "窗口安全选项.nodeIntegration === false"],
  ["上下文隔离", "窗口安全选项.contextIsolation === true"],
  ["沙箱", "窗口安全选项.sandbox === true"],
  ["同源策略", "窗口安全选项.webSecurity === true"],
  ["不运行不安全内容", "窗口安全选项.allowRunningInsecureContent === false"],
  ["不允许 webview", "窗口安全选项.webviewTag === false"],
  ["顶层导航只许外壳", "允许导航(url) 只认 tansheng://shell/ 或本机 /ui/ 页面"],
  ["新窗口一律拦下", "允许开新窗口() === false"],
  ["权限请求一律拒绝", "session.setPermissionRequestHandler 回调 false"],
  ["页面 CSP 不许外网", "界面/外壳/index.html 和 面板运行器 的 connect-src 'none' 或只许本机接口"],
]);
