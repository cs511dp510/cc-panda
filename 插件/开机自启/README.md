# 开机自启

这台机器开机后自动跑 `bin/start`。现在只做 macOS 的 launchd；以后换系统就换这个插件，别的插件不用动。

## 干什么

- `开机自启.装`：生成 `~/Library/LaunchAgents/<标识>.plist`，开机跑项目里的 `bin/start`。
- `开机自启.卸`：把 plist 挪进 `~/Library/LaunchAgents/.叹生已卸载/`，不直接删。
- 标识按项目路径算：同一个项目路径标识不变；项目挪到别的地方要重新装一次。

## 什么时候用

`bin/setup --go` 在 macOS 上会调它；`bin/setup --go --不装自启` 跳过。测试一律带 `--不装自启`，不往真的 `~/Library/LaunchAgents` 写东西。

## 开关

`plugin.json` 里 `默认开` 是 `false`：平时启动不装这个插件，只有安装和卸载时才用。要让它常驻，把 `默认开` 改成 `true`。

## 坏了自己怎么查

- 看 `~/Library/LaunchAgents/` 里有没有 `com.tansheng.<一串>.plist`。
- 看 plist 里的 `ProgramArguments` 是不是指向本项目的 `bin/start`。
- 项目挪过位置：旧标识还指着旧路径，重新跑一次 `bin/setup --go` 会按新路径生成新标识。
