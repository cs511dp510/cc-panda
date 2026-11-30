# TanSheng (叹生) · cc-panda

**A self-evolving multi-agent cluster for the Chinese-speaking world — an agent workbench that grows its own plugins.**

TanSheng is not a chatbot wrapper. It is a small "organism": several agent *boards* (板块), each with its
own memory, its own constitution and its own job, that talk to each other, correct each other, and split
work the way a team does. A kernel loads everything else as hot-pluggable plugins, a task pool hands work
out, a watchdog keeps the whole thing honest, and a constitution mechanism makes the rules themselves
editable — but only by the human owner, and only in a way you can roll back.

Everything on disk is plain text (Markdown / JSON / JSONL). No database, no build step, no framework to
learn first.

- **Language**: the product, prompts, UI and docs are Chinese-first. Code is plain modern JavaScript
  (ESM, Node ≥ 22.19) with Chinese identifiers and Chinese comments on purpose.
- **License**: [MIT](LICENSE).

---

## What is inside

```
内核/         kernel — plugin registry, event bus, capability table, logging (4 small files)
插件/         plugins — 40+ of them; each has plugin.json, index.js, README.md, selftest.js
             (engine, task pool, boards, memory, chat UI backend, Feishu bridge, snapshots,
              recycle bin, watchdog, backup, self-evolution, messaging, meetings, topics …)
板块/         boards — 脑壳 (coordinator), 锤子 (builder), 版本之子 (machine keeper), 复盘 (personal
             layer only), 研究 (research). Each: 名片.md, 宪法.md, 身份卡.md, 记忆/, 技能/, 开场/
共享/         shared layer — project index, notification board, to-do board, decision log, ledgers
宪法/         the constitution (owner-only, versioned)
开场/         "opening" files re-read every turn (owner-only; files starting with _ are on demand)
界面/         the desktop-ish UI: an Electron shell + hot-loaded HTML panels + a local HTTP backend
任务/         development task orders (the project's own work history, in Chinese)
测试/         tests — integration tests run against a **real** pi engine with fake models
docs/         requirements & design (需求与设计.md), UI rules, moving-machine checklist, pi notes
bin/          command-line entry points (start / test / check / ui / undo / 重启 / 密钥 …)
技能/         skills, including a vendored copy of Agent Reach (MIT, see its LICENSE)
data/         runtime state and credentials — never committed (.gitignore)
个人层/       personal layer, readable only by the 复盘 board — never committed
```

### The four rules that make it a system, not a folder of scripts

1. **Everything is a plugin.** The kernel keeps only a registry, an event bus, a capability table and a
   logger. Zero plugins still boots. Sessions, models, the tool-call loop — all plugins.
2. **Plugins never import each other.** They ask for capabilities *by name*, talk through broadcast
   events, and write only inside their own data folder.
3. **One source of truth per fact.** Pointers everywhere else.
4. **Rollback, not gatekeeping.** Snapshot before edits, delete into the recycle bin, work in copies,
   daily backups. Only four hard limits are ever refused.

Boards are just folders with a memory, a constitution and a job description; the engine hands each board
an "opening prompt" every turn (identity card, name card, constitution, recent hand-off, skills).

### Safety model

- Every file change is snapshotted; `bin/undo` restores the last one (kept as a底座 — owner-only code).
- Deletions go to the system recycle bin first.
- Outbound messages only go through the messaging plugin, and by default land in a "pending" queue.
- A watchdog checks the engine, the task pool and the ledgers, and re-opens stalled work.
- `bin/check` is a self-diagnosis command: it can go red, intentionally (there are "bad sample" tests
  that prove each check really fails).

---

## Run it

Requirements: **Node ≥ 22.19**, macOS or Linux, and a model provider you can log in to
(the engine speaks to [pi](https://github.com/earendil-works/pi); the default catalogue uses
`opencode-go`, `openai`, `anthropic` and `deepseek`).

```bash
git clone https://github.com/cs511dp510/cc-panda.git
cd cc-panda
npm ci                 # or: bin/setup --go  (checks Node/ports, installs deps, writes local config)

bin/setup --go --备份目的地 ~/tansheng-backup    # generate config/本机.json, first backup, install autostart
```

`bin/setup` without `--go` only prints the plan. Add `--不装自启` to skip the autostart entry.

Then:

```bash
bin/start              # start the engine (background)
bin/ui                 # open the desktop window (Electron)
bin/check              # health report; exit 0 when everything is fine
bin/test               # every test + every plugin selftest; last line is 全部通过 / 有 N 条没过
bin/undo               # roll back the latest file change
bin/重启 --等 10       # restart, but only when no conversation is busy
```

### Configuration

`config/本机.模板.json` is committed; `config/本机.json` is generated per machine and ignored by git.
It holds ports (engine `47873`, UI backend `47871`), the default model, the allowed outbound hosts, the
backup destination, the messaging switches, and the "personal library" path that the hard limits guard.
Model credentials live in `data/插件/发动机/pi/auth.json` and never enter git.

### Tests

Tests are integration-level: they boot the real kernel and the real pi engine, with fake models, inside
temporary project roots. Two kinds are considered worth writing: **safety-base tests** (snapshot,
hard limits) and **regression tests for bugs that were fixed**. The suite skips a handful of checks that
need a machine with real conversation history or a configured default model — those show as `skipped`,
not as failures.

---

## Design docs

- `docs/需求与设计.md` — the full requirements & design (Chinese): boards, shared layer, task pool,
  meetings, memory layers, cost/safety, plugin rules, one-key rollback, build order.
- `AGENTS.md` — the working rules for agents that modify this repo.
- `插件/*/README.md` — one per plugin: what it does, its settings, its capabilities.
- `docs/pi接口速查.md`, `docs/换机器清单.md`, `docs/界面/` — engine notes, moving-machine checklist,
  UI rules and theme references.

## 中文简介

**叹生**是一个能自进化的中文 agent 集群：几个各自有记忆和宪法的「板块」分工干活，内核只留插件
注册表、事件、能力名表和日志，其余全是插件；改文件先快照、删除进回收站、改坏了 `bin/undo` 一键
退回；总宪法、快照退回、硬底线、看门狗这四样只有主人能改。跑起来只要 Node ≥ 22.19，`bin/setup
--go` 一条命令装好，`bin/start` 起发动机、`bin/ui` 开界面、`bin/test` 跑全套测试。数据全是普通
文件，看得懂、改得动、备份得走。设计文档在 `docs/需求与设计.md`。

## Credits

- Engine: [pi](https://github.com/earendil-works/pi) by Earendil Works (pinned version).
- Vendored skill: [Agent Reach](https://github.com/Panniantong/Agent-Reach) — MIT, see
  `技能/agent-reach/LICENSE`.
- Ideas borrowed from public projects (workbench panel layouts, supervisor/worker agent patterns,
  watchdog-first orchestration) are credited in `docs/需求与设计.md` and in the source comments.
