# 0013 第二步②：面板资源改走 HTTP，Electron 也加载 http

第一步已完成（`2c7c7a6`）：`界面接口` 有 `GET /ui/*` → `界面/外壳/`，浏览器能打开 `http://127.0.0.1:47871/ui/index.html`（顶栏、页面签能显示）。

## 现在做②

1. **面板地址改 HTTP**：`界面/外壳/app.mjs` 的 `面板地址()`（637 行附近）现在返回
   `tansheng://shell/面板运行器/index.html?...`，改成 `/ui/面板运行器/index.html?...`（同源相对路径，浏览器和窗口都能用）。
2. **面板运行器资源**：`界面/外壳/面板运行器/index.html` 里引用的 css/js/mjs 若是 `tansheng://` 或绝对路径，改成相对路径。
3. **窗口也走 HTTP**：`界面/窗口/main.mjs:491` 的 `loadURL("tansheng://shell/index.html")` 改成
   `http://127.0.0.1:<界面端口>/ui/index.html`；端口从现有配置读（`配置.端口.界面`，默认 47871）。
   `tansheng://` 协议**保留**（兜底：http 打不开时回退，或至少不删 `protocol.handle`）。
4. **浏览器里没有 preload**：`window.叹生窗口`、`window.叹生` 在浏览器里不存在，页面不能崩。
   找到了就做 feature detect：没有就走接口 HTTP（`/ui` 同源的 `/能力/*`），没有的能力对应的按钮先隐藏或提示一句。
5. **窗口启动顺序**：窗口可能比叹生先起（现在窗口本来就等接口），http 加载失败时要有一次重试或显示「叹生没在跑」那一屏，不能白屏。

## 怎么验

1. 窗口能起、面板能加载、拖动/字号/页面切换都不退化（`env -u ELECTRON_RUN_AS_NODE 界面/窗口/node_modules/.bin/electron 测试/面板截图.mjs` 截图对比）。
2. 浏览器开 `http://127.0.0.1:47871/ui/index.html`：面板能加载出来（不再空）。
3. `node --test 测试/界面外壳.test.mjs`、`node --test 测试/窗口安全.test.mjs` 过。
4. 别把 `tansheng://` 相关测试弄红。

## 范围

`界面/外壳/`、`界面/窗口/`。不碰 `插件/`、`内核/`、`宪法/`、`共享/`。

## 做完记录（2026-11-08 05:4x，提交 2b66ff9）

**② 做完了，① 上一轮就已经合了（2c7c7a6 / 6e5b2e3），所以浏览器现在就能看。**

改法（都在 `界面/` 里，没碰 `插件/`、`内核/`、`宪法/`）：

1. **地址只算一次**：新文件 `界面/外壳/核心/地址.mjs`，`在窗口里()` 看 `location.protocol` 是不是 `tansheng:`；
   `外壳地址()` / `面板地址()` 按这个给 `tansheng://shell|panel/…` 或 `/ui/…`。
   `app.mjs`（面板 iframe 地址、主题 json）和 `面板运行器/runner.mjs`（面板入口）都改成问它，别处不再手写一套。
2. **面板运行器的 CSP**：`script-src` 等加上 `http://127.0.0.1:* http://localhost:*`。
   面板 iframe 是 `sandbox="allow-scripts"`（origin 是 null），`'self'` 在它里面什么也不匹配，
   以前浏览器里面板代码根本 import 不进来 —— 这是「浏览器打开只剩顶栏」的真原因。
   `connect-src 'none'`、`default-src 'none'` 原样留着（面板还是不许联网）。
   `面板运行器/index.html` 的 `runner.mjs` 改成相对路径。
3. **窗口改成先走 HTTP**：`main.mjs` 新加 `装页面()`：先问一句 `<接口地址>/ui/index.html` 能不能开（200 且是 html），
   能开就 `loadURL` 它；不能开（叹生没在跑、演示服务没有 /ui/）就退回 `tansheng://shell/index.html`，
   那一屏显示「叹生没在跑」，探活 3 秒一次，叹生起来自己会连上。`protocol.handle` 和 `tansheng://` 都留着。
4. **导航白名单**：`界面/窗口/安全.mjs` 的 `允许导航()` 除了 `tansheng://shell/`，再放行 `http(s)://127.0.0.1|localhost|::1/ui/…`；
   别的网址、别的路径照旧拦（`http://127.0.0.1:47871/板块` 仍然 false）。

验了什么：

- **没有 preload 的窗口（等于浏览器）** 开 `http://127.0.0.1:47871/ui/index.html`：窗口桥 false、页面签 4 个、面板 4 块全load、
  0 个错误格，四块 iframe 里都有真内容（交接/对话/台账/项目进度，读的是真接口 47871）。
- **有 preload 的窗口走 HTTP**：同上 0 错，截图在 `docs/界面/截图/`（临时截图已删）。
- **窗口走 tansheng:// 的老路没退化**：`TANSHENG_11C_ONE=1 electron 测试/面板截图.mjs` 照常出图，面板内容正常。
- 测试：`node --test 测试/窗口安全.test.mjs`（5 条，新加 3 条 /ui/ 导航断言）、
  `node --test 测试/界面外壳.test.mjs`（21 条，新加第 15 条：地址两套拼法 + 不许再手写）。
- `bin/test` 全套：**2 条红，都不是这次改的**。干净副本（HEAD 和 HEAD~1 各跑一次）一样红：
  `bin/check` 报 8 项「身份卡/板块画像被手改过、备份还没跑过」——是工作区里那批没提交的配置和生成文件对不上
  （见项目记忆里「改了 页面.json 不重生板块画像」那条）。`bin/check --写` 重生成一遍就绿，但那几个文件是别人的活，没动。

还差 / 要人做的：

- 叹生**不用重启**，浏览器直接看：`http://127.0.0.1:47871/ui/index.html`（静态文件每个请求现读盘）。
- 窗口想走 HTTP 要重开窗口（`bin/ui`）。
- 手机那条：等 Tailscale 装好、`tailscale serve` 发布出去再验（第九·三、九·四）。
- 手机布局、首页那一屏、同意/拒绝按钮（九·五）还没做，是下一步。
