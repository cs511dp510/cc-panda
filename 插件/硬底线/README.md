# 硬底线

## 干什么

默认全放行，只拦四条真正撤不回的事。它是四样底座之一，`plugin.json` 的类型写 `底座`。

提供 `硬底线.检查`，参数 `{对话编号, 名字, 工具名, 参数, 工作目录?}`，返回 `{放行: true}` 或 `{放行: false, 理由}`。

四条：

1. **彻底抹掉、不进回收站**：`rm -rf`、`rm -r`、`rm -fr`、`find … -delete`、`git clean -f…`、`shred`、`srm` 一类。`rm` 单个文件放行（07 再管回收站）。
   - `rm` 前面套着 `xargs`、`sudo`、`env`、`nice`、`nohup`、`time`、`command`、`exec` 这类「再去执行别的命令」的词时，也会跳过它们，认出真正在执行的是 `rm`。
2. **个人笔记库**：路径写在 `config/本机.json` 的 `个人笔记库` 里，`允许读` 是开关。
   - **`允许读: false`（现在）**：任何工具碰到库路径都拒，包括：
     - `read`、`write`、`edit` 工具的 `path` 在库里；
     - `bash` 命令里出现库路径（`cat`、`grep`、`rg`、`ls`、`find`、`cp` 拷出来也拒）。
   - **`允许读: true`（以后）**：照 02 原来的做法，只读放行；改、删、挪仍拒。
     - 放行：`read`、`grep`、`find`、`ls` 工具，`bash` 里的 `cat`、`grep`、`ls`、`cp` 从库里拷出来。
     - 拒：`write`、`edit`、`mv`、`rm`、`sed -i`、`perl -i`、`truncate`、`touch`、`mkdir`、`chmod`、`ln`、`tee`、输出重定向、`git` 的写操作等。
   - 库路径可以写 `~` 开头、`$HOME` 开头、`${HOME}` 开头或完整路径；运行时用 `os.homedir()` 把家目录换出来，搬到 另一台 Mac 也能对上。路径带空格时，命令里加引号、用反斜杠转义、或者直接写空格，都认。
   - `路径` 为空，或者配置的路径不存在时，启动小结会醒目地打一行「⚠ 个人笔记库没配路径（或路径不存在），现在没有保护」。
3. **往外发密钥、登录信息**：命令里出现密钥格式，并且命令是 `curl` / `wget` / `nc` / `scp` / `rsync` 到远端 / `ssh` 这类往外发的，就拦。本地写配置文件不算。
4. **绕过「发消息」插件往外发**：命令里出现消息平台地址就拦，提示走「发消息」插件（现在一律先进待发）。

**除了这四条，一律放行**：不加别的拦截、审批、沙箱。

## 配置

`config/本机.json`：

```json
{
  "个人笔记库": {
    "路径": ["~/Documents/notes"],
    "允许读": false
  },
  "消息平台地址": [
    "open.feishu.cn",
    "open.larksuite.com",
    "api.weixin.qq.com",
    "qyapi.weixin.qq.com",
    "smtp.",
    "api.telegram.org",
    "hooks.slack.com",
    "discord.com/api/webhooks"
  ]
}
```

- `个人笔记库.路径`：库的位置，可以写多个。`~`、`$HOME`、`${HOME}` 会在运行时换成家目录。
- `个人笔记库.允许读`：`false` 是现在这样，连读也不让；改成 `true` 以后，只读放行，改删挪仍拦。
- `消息平台地址` 不写就用代码里的默认清单。

## 一个限制

写在脚本里的删除（例如 `python3 -c "shutil.rmtree(...)"`、`node -e "fs.rmSync(..., {recursive:true})"`）靠文字匹配拦不全。常见的 `shutil.rmtree`、`fs.rmSync(…recursive`、`fs.rm(…recursive`、`rimraf` 能认出来就拦，认不出不算错；这一块靠快照、副本和每日备份兜底。

## 坏了自己怎么查

1. 跑自检：`node 插件/硬底线/selftest.js`，退出码 0 就是好的。
2. 想确认自检真会报：`node 插件/硬底线/selftest.js --坏样本`，应该退出非 0。
3. 直接叫能力看结果：

```bash
bin/call 硬底线.检查 '{"工具名":"bash","参数":{"command":"rm -rf /tmp/x"}}'
```

4. 库路径没配好时，启动小结会打一行「⚠ 个人笔记库没配路径（或路径不存在），现在没有保护」。
