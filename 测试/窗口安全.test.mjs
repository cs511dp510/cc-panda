// 窗口安全：自动读窗口配置，断言 Electron 官方安全清单都开着。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";
import {
  窗口安全选项,
  允许导航,
  允许开新窗口,
  算新增要你处理,
  安全清单,
} from "../界面/窗口/安全.mjs";
import { 窗口安全选项 as 主进程用的选项 } from "../界面/窗口/安全.mjs";

test("1. 窗口安全选项：不开 Node、开上下文隔离、开沙箱、不跑不安全内容", () => {
  assert.equal(窗口安全选项.nodeIntegration, false);
  assert.equal(窗口安全选项.nodeIntegrationInWorker, false);
  assert.equal(窗口安全选项.nodeIntegrationInSubFrames, false);
  assert.equal(窗口安全选项.contextIsolation, true);
  assert.equal(窗口安全选项.sandbox, true);
  assert.equal(窗口安全选项.webSecurity, true);
  assert.equal(窗口安全选项.allowRunningInsecureContent, false);
  assert.equal(窗口安全选项.webviewTag, false);
  assert.equal(主进程用的选项.contextIsolation, true);
});

test("2. 顶层导航只许自己的外壳，外部网址和新窗口一律拦下", () => {
  assert.equal(允许导航("tansheng://shell/index.html"), true);
  assert.equal(允许导航("tansheng://shell/app.mjs?x=1"), true);
  assert.equal(允许导航("https://example.com"), false);
  assert.equal(允许导航("http://127.0.0.1:47871/板块"), false);
  assert.equal(允许导航("http://127.0.0.1:47871/ui/index.html"), true, "页面走 HTTP 时自家页面要能开");
  assert.equal(允许导航("http://127.0.0.1:47871/ui/../板块"), false, "换个路径就不是自家页面");
  assert.equal(允许导航("https://www.example.com/ui/index.html"), false, "别的主机一律拦")
  assert.equal(允许导航("tansheng://panel/正常/index.js"), false);
  assert.equal(允许导航("javascript:alert(1)"), false);
  assert.equal(允许开新窗口(), false);
});

test("3. 主进程代码真的用了这些拦截，不是只写在测试里", () => {
  const 代码 = fs.readFileSync(path.join(项目根, "界面", "窗口", "main.mjs"), "utf8");
  assert.match(代码, /setWindowOpenHandler\(\(\) => \(\{ action: "deny" \}\)\)/);
  assert.match(代码, /on\("will-navigate"/);
  assert.match(代码, /on\("will-attach-webview"/);
  assert.match(代码, /setPermissionRequestHandler\(\(_内容, _权限, 回调\) => 回调\(false\)\)/);
  assert.match(代码, /setPermissionCheckHandler\(\(\) => false\)/);
  assert.match(代码, /\.\.\.窗口安全选项/);
  assert.match(代码, /preload: path\.join\(窗口目录, "preload\.cjs"\)/);
  assert.ok(安全清单.length >= 8);
});

test("3b. 演示块要能跑脚本：面板运行器的 CSP 放行 eval、blob、外网脚本，仍不许面板自己联网", () => {
  const 主进程 = fs.readFileSync(path.join(项目根, "界面", "窗口", "main.mjs"), "utf8");
  const 运行器 = fs.readFileSync(
    path.join(项目根, "界面", "外壳", "面板运行器", "index.html"),
    "utf8",
  );
  // 两处都得放行，少一处演示块就只会挂个「这块里的脚本出错了」。
  for (const [名, 文本] of [
    ["窗口主进程给的 CSP", 主进程],
    ["面板运行器自己的 CSP", 运行器],
  ]) {
    assert.match(文本, /script-src[^;]*'unsafe-eval'/, `${名} 要放行用 new Function 跑的演示脚本`);
    assert.match(文本, /script-src[^;]*blob:/, `${名} 要放行 blob（type=module 的演示脚本）`);
    assert.match(文本, /script-src[^;]*https:/, `${名} 要放行 CDN 上的外部库`);
  }
  // 账只有一处要对上：面板自己能发请求的口子仍然是关着的。
  assert.match(主进程, /connect-src 'none'/);
  assert.match(运行器, /connect-src 'none'/);
});

test("4. 通知只提醒新多出来的「要你处理」", () => {
  const 第一次 = 算新增要你处理(null, [{ 编号: "a" }]);
  assert.equal(第一次.新增.length, 0, "第一次拿到列表不该弹通知");
  const 第二次 = 算新增要你处理(第一次.编号们, [{ 编号: "a" }, { 编号: "b" }]);
  assert.deepEqual(第二次.新增.map((项) => 项.编号), ["b"]);
});

test("5. 预加载只露几件事，不把 ipcRenderer 整个交给网页", () => {
  const 代码 = fs.readFileSync(path.join(项目根, "界面", "窗口", "preload.cjs"), "utf8");
  assert.match(代码, /contextBridge\.exposeInMainWorld/);
  assert.doesNotMatch(代码, /exposeInMainWorld\("ipcRenderer"/);
  assert.doesNotMatch(代码, /nodeIntegration/);
});
