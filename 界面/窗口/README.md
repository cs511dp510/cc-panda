# 界面窗口（Electron）

Mac 窗口：透明标题栏、红绿灯叠在窗口左上、毛玻璃、跟随系统深浅色、系统字体。里面装 `界面/外壳/` 的网页。

## 跑起来

```bash
cd 界面/窗口
npm install
cd ../..
bin/ui
```

`npm install` 只装这一层的 Electron 和 gridstack，不进项目根的依赖。第一次会下载 Electron，之后就能离线开。

截图（用假的演示接口，不动真的叹生数据）：

```bash
bin/ui --截图
```

写到 `docs/界面/截图/`：Ribbon 的脑壳/锤子、浅/深四张，再各来一张 Terminal 深色、Terminal 浅色、Refract 浅色、Refract 深色，方便核对推出来的那一版。

## 安全

照 Electron 官方安全清单，设置集中在 `安全.mjs`，`测试/窗口安全.test.mjs` 会读这份断言：

| 清单 | 这里怎么做 |
|---|---|
| 渲染进程不开 Node | `nodeIntegration: false`，worker、subFrame 也关 |
| 上下文隔离 | `contextIsolation: true` |
| 沙箱 | `sandbox: true`；预加载只走 `contextBridge` |
| 同源策略 | `webSecurity: true` |
| 不跑不安全内容 | `allowRunningInsecureContent: false` |
| 不用 webview | `webviewTag: false` |
| 顶层不许跳外网 | `will-navigate` 只放 `tansheng://shell/` |
| 新窗口一律拦下 | `setWindowOpenHandler` 返回 `deny` |
| 网页不能嵌 webview | `will-attach-webview` 直接拦 |
| 权限请求一律拒绝 | `setPermissionRequestHandler` / `setPermissionCheckHandler` 都返回 false |
| 页面不许连外网 | 外壳 CSP 的 `connect-src` 只放 `tansheng:` 和本机接口；面板运行器 `connect-src 'none'` |
| 面板隔离 | 每个面板 `sandbox="allow-scripts"`，不给 `allow-same-origin` |

`preload.cjs` 只露五件事：取配置、取面板列表、取系统深浅、记日志、听主进程消息。没有把 `ipcRenderer`、`require`、文件系统交给网页。

## 面板从哪来

主进程直接扫 `界面/面板/`（界面自己的文件，不走叹生接口），读每个 `面板.json`：

- 不合规矩的不加载，原因进设置页的「没加载的面板」。
- 目录有变化就重扫，通过 IPC 告诉外壳，**不用重启窗口，也不用重新打包**。
- 面板代码由 `tansheng://panel/<类型>/...` 提供，只读面板自己的文件夹；`tansheng://dep/` 只开放 gridstack 两个文件。

## 窗口行为

- **Mac 通知**：主进程每 3 秒看一次 `/要你处理`；比上次多出来的才弹通知。点通知会把窗口拉到前面，并让外壳打开那一条。
- **快捷键**：`⌘1`～`⌘9` 切页面，`⌘K` 给当前页面的 AI 说一句，`⌘Z` / `⇧⌘Z` 撤销重做页面，`⌘↩` 发送，`Esc` 收起弹出层。快捷键写在主进程的 `before-input-event` 里，焦点在面板 iframe 里也管用。
- **没连上**：叹生没在跑时，整个窗口只显示「叹生没在跑」和最后一次连上的时间，不报错、不崩；接口回来后自己接上。

## 测试

```bash
cd 界面/窗口
npm test
```

跑的是 `测试/界面外壳.test.mjs` 和 `测试/窗口安全.test.mjs`，用 Node 自带测试，不需要另装测试框架。项目根的 `bin/test` 也会跑这两份。

界面自检（Electron 真开窗口，用演示接口）：

```bash
TANSHENG_UI_DEMO=1 TANSHENG_UI_SELFCHECK=1 bin/ui
```

会检查：四个页面签、iframe 沙箱只有 `allow-scripts`、面板联网被拦、故意出错的面板只坏一格、面板目录热加能发现。

## 依赖

- `electron`：45.2.1，写死版本。
- `gridstack`：14.0.0，MIT，本地 `node_modules`，不走 CDN。
