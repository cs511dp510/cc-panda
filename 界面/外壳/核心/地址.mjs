// 页面地址只在这里算一次。
// 窗口里走 tansheng://（外壳 shell、面板 panel 两个主机名），
// 浏览器里走同源 /ui/（界面接口的静态路由），别处不再各写一套。

const 窗口协议 = "tansheng:";

/** 现在是不是在窗口里（tansheng://）；浏览器里是 http://127.0.0.1:<端口>/ui/。 */
export function 在窗口里() {
  return globalThis.location?.protocol === 窗口协议;
}

/** 外壳自己的文件：外壳地址("主题.json")、外壳地址("主题/ribbon.json")。 */
export function 外壳地址(相对) {
  const 段 = String(相对 ?? "").replace(/^\/+/, "");
  return 在窗口里() ? `${窗口协议}//shell/${段}` : `/ui/${段}`;
}

/** 面板自己的文件：面板地址("对话", ["index.js"])。 */
export function 面板地址(类型, 段们 = []) {
  const 段 = [类型, ...段们]
    .map((项) => encodeURIComponent(String(项 ?? "")))
    .filter(Boolean)
    .join("/");
  return 在窗口里() ? `${窗口协议}//panel/${段}` : `/ui/panel/${段}`;
}
