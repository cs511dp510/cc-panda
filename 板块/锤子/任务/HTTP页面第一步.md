# 0013 第一步①：界面接口加静态页面路由 `/ui/*`

## 现象

叹生没有任何 HTTP 页面：窗口走 Electron 的 `tansheng://` 协议（`界面/窗口/main.mjs:491`），`界面接口` 只给 JSON。手机/浏览器打不开。

## 这一步只做①（不动页面本身）

在 `插件/界面接口/index.js` 里加一条 **GET 静态路由**：

```
GET /ui/*  →  读 界面/外壳/ 下的文件返回
```

要求：

1. **路径安全**：`/ui/` 后面的路径解析成绝对路径后，必须仍在 `界面/外壳/` 目录里（`path.resolve` + 前缀判断），`../` 一律 403。照 `界面/窗口/main.mjs` 里 `在目录里()` 的写法。
2. **MIME**：`.html` `text/html; charset=utf-8`、`.js` `text/javascript`、`.css` `text/css`、`.png/.jpg/.svg/.woff2` 各自正确；认不出就 `application/octet-stream`。
3. **默认文件**：`/ui` 或 `/ui/` → `index.html`。
4. **不改监听**：仍然只绑 `127.0.0.1`（`index.js:1403` 已有），这一步不要开放到别处。
5. **不碰现有 API**：`/能力/*`、`/状态`、`/事件流` 等路由行为不变；路由匹配放在它们之后（或先判 `/ui/` 前缀）。
6. 目录不存在/文件不存在 → 404 纯文本，不要吐 HTML 错误页。

## 已知的「这一步之后」的限制（写进回执，别当 bug）

页面里的资源引用还是 `tansheng://panel/...`（面板）和相对路径（外壳自己的 css/js）。所以浏览器打开时：
- **外壳能显示**（顶栏、页面签、空页面提示）；
- **面板多半加载不出来**——那要等第二步②把 `tansheng://panel` 换成 `/ui/panel`。

## 怎么验

```
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:47871/ui/index.html
curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:47871/ui/../config/本机.json'   # 要 403/404
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:47871/状态                      # 原接口照旧 200
```

再在浏览器开 `http://127.0.0.1:47871/ui/index.html` 看一眼，能出外壳就算过。

## 范围

只改 `插件/界面接口/`（index.js，必要时 README/plugin.json）。**不碰** `界面/外壳/`、`界面/窗口/`（那是第二步②，另派）。

## 做完记录（2026-11-08 锤子）

**结论：① 做完了。** 只动了 `插件/界面接口/`，没碰 `界面/外壳/`、`界面/窗口/`。

- 新文件 `插件/界面接口/静态.mjs`：`/ui/` 后面的地址算成具体文件（`界面/外壳/`、`/ui/panel/…` → `界面/面板/`、`/ui/dep/gridstack/…` 只放 gridstack 那两个文件），带 `..`、`.` 开头、名单外的依赖一律 403。
- `index.js`：GET 加 `/ui`（302 到 `/ui/index.html`）和 `/ui/*`；错误回纯文本，不吐 HTML；照旧只绑 `127.0.0.1`、同端口 47871；原有 API 一条没动。
- **多做了一步（写清理由）**：外壳自己的 css/js 不是相对路径，写的是 `tansheng://shell/app.css`、`tansheng://dep/gridstack/…`，浏览器里这个协议打不开。所以吐出去的时候把 `tansheng://shell|panel|dep/` 换成 `/ui/…`，HTML 里 CSP 那个 `tansheng:` 换成自家来源。不换的话浏览器只看得到没样式的一堆字，也就谈不上「能出外壳」。这层桥等②把页面地址改成 `/ui/` 以后就删掉。
- 已知限制（不是 bug）：面板清单还在窗口主进程手里，浏览器里 `window.叹生窗口` 没有，所以顶栏、页面签、面板框、主题都出来了，**面板本体显示「这块面板不在了」**——那要等②（清单走 API/文件 + `tansheng://panel` 换掉）。

**验了**：临时端口 47879 起了同一份代码，`/ui/index.html` 200、`/ui/app.mjs` 里地址全换成 `/ui/`、`/ui/dep/gridstack/gridstack.min.css` 200、`/ui/panel/对话/index.js` 200、`/ui/..%2fconfig%2f…` 403 纯文本、`/ui/dep/gridstack/gridstack.js` 403、`/ui` 302、`/状态` 和 `/板块` 照旧 200；Electron 里加载这个地址截图确认整页出来了（顶栏 + 四个页面签 + 面板框 + 深色主题）。`bin/test` 235 条全过、各插件自检全过、`bin/check` 通过。
