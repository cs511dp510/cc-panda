# 提速 1～3（给 dsh 做，不走派单）

> 2026-11-03 Claude 写，主人定由 dsh 做。这三件改的是派单脚本和文档，不碰底座。
> `bin/dispatch` 是受保护文件：dsh 直接在主目录改，改完单独提交，提交说明写清改了什么，主人过目。

## ⚠ 先看这条

**02 正在派单中，`bin/dispatch` 正在运行。** bash 是边读边执行脚本的，运行中直接改这个文件，可能把正在跑的 02 搞坏。
二选一：等 02 这次派单结束再改；或者先把新版本写到临时文件，再 `mv` 覆盖（换文件，不在原文件上改）。

---

## 1. 断线、卡住自动重派

**现在的问题**：opencode `--standalone` 偶尔和后台服务断开（日志里「socket connection was closed」），或者干到一半没动静了，要人发现后手动重派。01 派了 4 次，一小时里不少时间在等人。

**要改成**：`bin/dispatch` 第 2 步（派给 opencode）改成最多试 3 次的循环：

1. opencode 放到后台跑，输出照旧写进本次的 `LOG`。
2. 每 60 秒看一次：
   - 本次这一轮的输出里出现「socket connection was closed」→ 判断为断线
   - 日志大小连续 `卡住分钟` 分钟没变（默认 10，用环境变量 `TANSHENG_STALL_MIN` 改）→ 判断为卡住
   - 这两种情况：杀掉 opencode **整个进程组**（用 `setsid` 起、`kill -- -<组号>` 杀，别只杀外壳留下孤儿进程），进入下一次。
3. opencode 自己正常退出 → 不重试，直接往下走到第 3 步检查。
4. 重试时接着用原副本，提示词前面加一句：「上次中断了。先看 `git log` 和任务单末尾的做完记录，接着做，不要从头重来。」
5. 每一次在日志里写一行分隔：`===== 第 N 次（原因：断线 / 卡住 / 首次）=====`。
6. 3 次都没成 → 走 `stop`，原因写「opencode 连续 3 次中断」。

**测试**（加进 `测试/派单.test.mjs`）：
- 在 `PATH` 前面放一个假的 `opencode` 脚本：第一次输出 socket closed 后退出，第二次正常提交 → 派单成功，日志里有「第 2 次（原因：断线）」。
- 假 `opencode` 一直不输出，`TANSHENG_STALL_MIN` 设成很小（测试里可以把检查间隔也做成环境变量）→ 被判卡住、重试，3 次后停下。
- 假 `opencode` 正常干完 → 只跑 1 次。

---

## 2. 写一份「pi 接口速查」

**现在的问题**：每份单 opencode 都要去 `node_modules/.../dist` 里翻 pi 源码。02 开工头 10 分钟基本都在重新摸 01 已经摸清的东西。

**要做**：

1. 新建 `docs/pi接口速查.md`（不是 `docs/需求与设计.md`，那个受保护）。从 01 做出来的代码里整理，**只写本项目真在用的**：
   - 怎么开会话、发一句话、看占用：对应 `插件/发动机/pi接线.mjs` 的哪几个函数，用了 pi 的哪些导出
   - 自定义 resource loader，怎么在 `getExtensions` 里挂内联扩展
   - `tool_call` 事件怎么拦（返回 `{ block: true, reason }`），指向 pi 的 `docs/extensions.md` 对应小节和 `examples/extensions/permission-gate.ts`、`protected-paths.ts`、`git-checkpoint.ts`
   - 怎么给对话配 read / write / edit / bash 工具：指向 `docs/sdk.md`、`examples/sdk/05-tools.ts`
   - 假模型怎么排回答、怎么造一个工具调用（`fauxToolCall`），对应 `插件/发动机/假回答.mjs`
   - 每一条写：用来干什么、本项目里在哪个文件、pi 文档或示例在哪个路径（相对 `node_modules/@earendil-works/pi-coding-agent/`）
   - 01 踩过的坑（从 `任务/01-骨架.md` 的做完记录里摘）
2. 02 合入后，把 02 做出来的工具钩子、三种出错情况的处理补进去。以后每份单合入时，Claude 审改动顺手更新这份速查。
3. `bin/dispatch` 的 `PROMPT` 里，在「先读 AGENTS.md」后面加：「再读 docs/pi接口速查.md。要查 pi 的用法，先看速查和它点名的文件；速查里没有的才去翻 node_modules。」
4. `任务/README.md`「每份单都一样的要求」第 1 条加上 `docs/pi接口速查.md`。

**怎么验**：速查里点名的每个文件路径都真的存在（可以写一条测试自动查，放进 `测试/全局检查.test.mjs`）。

---

## 3. 做完、卡住都弹通知

**现在的问题**：派单结束了没人知道，要隔一会儿去看。

**要做**：

1. 新建 `bin/notify`：`bin/notify "标题" "内容"`。
   - 有 `osascript`（Mac）→ `display notification`，带提示音
   - 没有 → 只往标准输出打一行
   - 不写死 Mac；`config/本机.json` 加一个开关 `通知: true`（默认开）。**注意 02 也在改 `config/本机.json`，等 02 合入后再加这个字段**，或者先用环境变量 `TANSHENG_NOTIFY=0` 关。
2. `bin/dispatch` 三个出口都调它：
   - 合入成功：「02 已合入，测试全过」
   - `stop`（停下等审、测试没过、碰了底座、3 次中断）：「02 停下了：<原因>」
   - 任何意外退出：用 `trap … EXIT` 兜底，保证一定有一条通知。
3. 测试里设 `TANSHENG_NOTIFY=0`，测试跑的时候不弹窗；另加一条：设成打印模式时，三种出口各打出一行。

---

## 做完记录

### 2026-11-03 dsh

**改了哪些文件**

- `bin/dispatch`：派 opencode 的第 2 步改成最多 3 次的循环。每 60 秒看一次（`TANSHENG_CHECK_SEC` 可改）；本轮日志出现 `socket connection was closed` 判断线，日志大小连续 `TANSHENG_STALL_MIN` 分钟（默认 10）没变判卡住；两种都杀掉整个进程组后重试，接着用原副本，重试提示词前面加「上次中断了。先看 `git log` 和任务单末尾的做完记录，接着做，不要从头重来。」；每轮日志写 `===== 第 N 次（原因：断线 / 卡住 / 首次）=====`；3 次都没成走 `stop`，原因「opencode 连续 3 次中断」。opencode 自己退出不重试。
- `bin/notify`（新建）：`bin/notify "标题" "内容"`。有 `osascript` 就弹系统通知带提示音，没有就打印一行；弹窗失败也退回打印。`TANSHENG_NOTIFY=0` 关掉、`TANSHENG_NOTIFY=print` 只打印（测试用）。
- `bin/dispatch` 三个出口都调通知：合入成功「<编号> 已合入，测试全过」、`stop`「<编号> 停下了：<原因>」、意外退出用 `trap … EXIT` 兜底「<编号> 意外退出（退出码 N）」；保证至少一条，不重复。
- `docs/pi接口速查.md`（新建）：开会话、发一句话、看占用、自定义 resource loader、`tool_call` 拦截、配 read/write/edit/bash 工具、假模型排回答和 `fauxToolCall`、01 踩过的坑；每条写了本项目文件和 pi 文档/示例路径。
- `bin/dispatch` 的提示词：在「先读 AGENTS.md」后加上「再读 docs/pi接口速查.md。要查 pi 的用法，先看速查和它点名的文件；速查里没有的才去翻 node_modules。」
- `任务/README.md`：「每份单都一样的要求」第 1 条加上 `docs/pi接口速查.md`。
- `测试/派单.test.mjs`：原有 8 条保留，新增 7 条（正常只跑一次、断线一次后重试成功、一直不动判卡住并 3 次后停下、三种出口的通知、`bin/notify` 直接测试）。
- `测试/全局检查.test.mjs`：新增第 19 条，自动提取速查里点名的路径，逐个查真的存在。

**没动的**

- `config/本机.json` 没动（02 在改）；通知开关先用环境变量，默认开，`TANSHENG_NOTIFY=0` 关。
- 没碰 `AGENTS.md`、`CLAUDE.md`、`docs/需求与设计.md`、四样底座。
- 只 `git add` 自己改的文件，没有 `git add -A`。

**怎么改的**

- `bin/dispatch` 是受保护文件，02 正在跑：新版本先写到 `bin/.dispatch.new`，`chmod 755` 后用 `mv -f` 整体替换，不在原文件上直接改。
- 这台 Mac 没有 `setsid`：优先用 `setsid`，没有就用 perl 的 `setpgrp(0,0); exec` 起进程，保证 PID 就是进程组号；杀的时候用 `kill -- -<PID>` 按整组收，组长先退出、子进程还留着的情况也按组判断。

**测试结果**

- `测试/派单.test.mjs`：15 条全过。
- `测试/全局检查.test.mjs`：5 条全过（含第 19 条）。
- `bin/test` 最后一行：**全部通过**。47 条 `node:test` 全过；发动机、命令行两个插件的正常自检都过，`--坏样本` 都按预期退出非 0。

**留给后面的**

- 02 合入后，按 `docs/pi接口速查.md` 第八节补工具钩子和三种出错情况的真实代码位置（这次没写死 02 的实现，免得写错）。
- `config/本机.json` 的 `通知: true` 开关等 02 合入后再加；现在不配也是默认开，`TANSHENG_NOTIFY=0` 关。

