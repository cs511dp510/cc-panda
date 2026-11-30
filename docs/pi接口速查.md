# pi 接口速查（1.5.0）

> 给派单干活的 opencode 看：要查 pi 怎么用，**先看这一份和它点名的文件**；这里没有的，再去翻 `node_modules`。
> 2026-11-03 由 dsh 从 01 做出来的代码整理。只写本项目真在用、或者下一份单马上要用的写法，不抄全套文档。
> 每份单合入时由 Claude 顺手更新一次；02 的工具钩子合入后，把第八节留的口子补上。

## 零、先记住三条

- 整个项目**只有** `插件/发动机/` 能 import pi。别的插件按能力名说话，不碰 pi。
- pi 的两个包版本**写死 1.5.0**，不用 `^`；不要用旧包名 `@mariozechner/...`。
- **不凭记忆写 pi**：接口对不上时，先看 `node_modules` 里的 `docs/`、`examples/`、`dist/*.d.ts`，再改代码。

## 一、开会话

| 要干什么 | 本项目在哪 | pi 的出处 |
|---|---|---|
| 建模型运行时（登录信息、模型目录） | `插件/发动机/pi接线.mjs` 的 `建模型运行时` | `node_modules/@earendil-works/pi-coding-agent/docs/sdk.md`，`examples/sdk/02-custom-model.ts` |
| 开一条会话 | `插件/发动机/pi接线.mjs` 的 `开pi会话` | `node_modules/@earendil-works/pi-coding-agent/docs/sdk.md`，`examples/sdk/01-minimal.ts` |
| 完整控制（自定义 loader、设置、会话记录） | 同上 | `node_modules/@earendil-works/pi-coding-agent/examples/sdk/12-full-control.ts` |

本项目现在这么开：

```js
import {
  ModelRuntime,
  SessionManager,
  SettingsManager,
  createAgentSession,
} from "@earendil-works/pi-coding-agent";

// 登录信息放项目自己的 data/，不读 ~/.pi，也不联网拉模型目录
const rt = await ModelRuntime.create({
  authPath,
  modelsPath: null,
  refreshOnCreate: false,
});

const { session } = await createAgentSession({
  cwd,                 // 项目根，工具的工作目录也跟它走
  agentDir,            // data/插件/发动机/pi
  model,               // rt.getModel(提供方, 型号)
  thinkingLevel: "off",
  modelRuntime: rt,
  resourceLoader,      // 见第三节
  tools: [],           // 现在不给工具；02 起按参数给 read/write/edit/bash
  sessionManager: SessionManager.create(cwd, 对话目录),
  settingsManager: SettingsManager.inMemory({}),
});
```

要点：

- `SessionManager.create(项目根, 对话目录)` 会把对话记录落成 JSONL；关对话只 `dispose()`，**不删**任何记录文件。
- `SettingsManager.inMemory(...)` 用来在测试里临时改压缩设置，不写用户配置。
- 测试卡死时用 `compaction: { keepRecentTokens: 1 }`，见第七节第 2 条。

## 二、发一句话、看占用

对应 `插件/发动机/index.js` 的 `发一句话`、`看对话`，以及 `插件/发动机/换算.mjs` 的 `算占用`。

```js
// 空闲时：prompt 返回的 Promise 要等这一轮跑完，不能 await，发出去就返回
session.prompt(文字);
session.prompt(文字, { images: [{ type: "image", data: base64, mimeType: "image/png" }] });

// 正忙时：排队（followUp）不丢消息；插话（steer）
session.followUp(文字, 图片们);
session.steer(文字, 图片们);

// 停下这一轮
await session.abort();

// 忙不忙
session.isStreaming || session.isCompacting;

// 占用了多少上下文；tokens / percent 可能是 null，这时如实说「测不出」
session.getContextUsage();
```

方法签名看 `node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.d.ts`。

## 三、自定义 resource loader，挂内联扩展

01 用的是自己写的资源加载器：`插件/发动机/pi接线.mjs` 的 `造资源加载器`。它把 pi 的自动发现全关掉（不读 `AGENTS.md`、不读 `~/.pi` 里的扩展和技能），开场提示词自己喂。

**这里有个坑（02 会碰到）**：`getExtensions()` 返回的 `extensions` 要的是**已经加载好的 `Extension` 对象**，不是扩展工厂函数。直接把 `{ name, factory }` 塞进去不会生效，类型也对不上。`LoadExtensionsResult` 和 `Extension` 的类型在 `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`。

**要挂内联扩展，推荐换成 pi 自带的 `DefaultResourceLoader`**（包入口直接导出，不用深路径 import），把自动发现逐项关掉，效果和 01 的自定义 loader 一样：

```js
import { DefaultResourceLoader } from "@earendil-works/pi-coding-agent";

const resourceLoader = new DefaultResourceLoader({
  cwd,
  agentDir,
  // 内联扩展：可以直接给工厂函数，也可以给 { name, factory }
  extensionFactories: [
    {
      name: "叹生的工具钩子",
      factory(pi) {
        pi.on("tool_call", async (event) => {
          // 见第四节
        });
      },
    },
  ],
  // 和 01 一样关掉自动发现
  noExtensions: true,
  noSkills: true,
  noPromptTemplates: true,
  noThemes: true,
  noContextFiles: true,
  // 开场提示词照旧自己喂
  systemPrompt: 开场提示词,
});
```

出处：`node_modules/@earendil-works/pi-coding-agent/docs/sdk.md`（Inline extension factories 那一段），选项定义在 `node_modules/@earendil-works/pi-coding-agent/dist/core/resource-loader.d.ts`；示例 `node_modules/@earendil-works/pi-coding-agent/examples/sdk/06-extensions.ts`。

不要为了拿 `loadExtensionFromFactory` 去深路径 import `dist/...`：包的 `exports` 只放了入口，深路径 import 在换机器或升级时会断。

## 四、`tool_call` 事件怎么拦

工具执行前 pi 会发 `tool_call`；处理器返回 `{ block: true, reason }` 就拦下，并把 `reason` 告诉模型。返回 `undefined` 表示放行。

```js
pi.on("tool_call", async (event) => {
  if (event.toolName === "bash" && /\brm\s+-rf?\b/.test(event.input.command)) {
    return { block: true, reason: "删东西交给版本之子，进回收站" };
  }
  return undefined;
});
```

字段和返回值：

- `event.toolName`：`read` / `write` / `edit` / `bash` / `grep` / `find` / `ls` 等。
- `event.input`：这次调用的参数，可以直接改（改了就地生效，pi 不会再校验一遍）。
  - `bash`：`{ command, timeout? }`
  - `write`：`{ path, content }`
  - `edit`：`{ path, edits: [{ oldText, newText }] }`
- 返回值类型 `ToolCallEventResult`：`{ block?: boolean, reason?: string, terminate?: boolean }`，定义在 `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`。
- **处理器自己抛错时，pi 会按 fail-safe 把这次工具调用拦下**（见 `node_modules/@earendil-works/pi-coding-agent/docs/extensions.md` 的 handler errors 一段）。

出处：

- 小节：`node_modules/@earendil-works/pi-coding-agent/docs/extensions.md` 里的「Authorize or modify a tool call」，以及事件顺序表里的 `tool_call`。
- 示例：`node_modules/@earendil-works/pi-coding-agent/examples/extensions/permission-gate.ts`（确认/拦截）、`node_modules/@earendil-works/pi-coding-agent/examples/extensions/protected-paths.ts`（保护指定路径）、`node_modules/@earendil-works/pi-coding-agent/examples/extensions/git-checkpoint.ts`（改文件前留后路）。

02 的用法（合入后以代码为准）：

- 钩子里用 `ctx.取能力("硬底线.检查")`、`ctx.取能力("快照.存")`，**等它们做完**再决定放不放行；不要用事件，事件不会等。
- 三种出错情况：底座没装 → 照常执行但启动小结醒目提示；底座抛错/超时 → 拦下，理由「保护插件出错，先不执行」；快照没存上 → 拦下这次写入，理由「快照没存上，先不改，免得退不回」。

## 五、给对话配工具

`createAgentSession` 的 `tools` 传工具名列表，`cwd` 就是这些工具的工作目录：

```js
const { session } = await createAgentSession({
  cwd: 工作目录, // 相对项目根算出来的绝对路径
  tools: ["read", "write", "edit", "bash"],
  // ...其余同第一节
});
```

- 现在 `插件/发动机/pi接线.mjs` 写的是 `tools: []`，所以对话没有任何工具。
- 工具名就是 `read` / `write` / `edit` / `bash` 这几个字符串；拼错不会报，只是没这个工具。
- `cwd` 变了，内置工具也会跟着换工作目录（`examples/sdk/05-tools.ts` 里专门演示了这一点）。

出处：`node_modules/@earendil-works/pi-coding-agent/docs/sdk.md` 的 tools 一段，示例 `node_modules/@earendil-works/pi-coding-agent/examples/sdk/05-tools.ts`。

## 六、假模型：排回答、造工具调用

对应 `插件/发动机/pi接线.mjs` 的 `造假模型`、`插件/发动机/index.js` 的 `排回答`、`插件/发动机/假回答.mjs` 的 `造回答`。

```js
import { fauxProvider, fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai";

const 假的 = fauxProvider({ provider: "假-1", tokensPerSecond: 50 });
rt.registerNativeProvider(假的.provider);
await rt.setRuntimeApiKey("假-1", "x");
const 模型 = 假的.getModel();

假的.setResponses([
  // 普通回答
  () => fauxAssistantMessage([fauxText("你好")]),
  // 工具调用：stopReason 要是 toolUse
  () => fauxAssistantMessage(
    [fauxToolCall("write", { path: "临时.txt", content: "好" })],
    { stopReason: "toolUse" },
  ),
]);
```

要点：

- **每条回答要写成「用到时才生成」的函数** `() => fauxAssistantMessage(...)`。事先生成好的，时间戳会早于压缩，pi 当成旧消息跳过，测试就不准了。
- 队列按请求开始的顺序消费；队列空了 pi 会回一条错误 `No more faux responses queued`。
- 每条对话用一个**自己的假模型**（`provider` 名字不同），共用会串台。
- `fauxToolCall(工具名, 参数对象)` 只是造一个工具调用块；参数名要和第五节的工具参数一致。
- 超限（测卡死用）：`fauxAssistantMessage([], { stopReason: "error", errorMessage: "prompt is too long: 300000 tokens > 200000 maximum" })`。
- 现在 `插件/发动机/假回答.mjs` 只认 `{文字}` 和 `{超限: true}` 两种条目；02 要测工具调用时，在 `造回答` 里加一种条目，或者测试里直接用 `fauxAssistantMessage` + `fauxToolCall` 排。

出处：`node_modules/@earendil-works/pi-ai/README.md` 的「Faux Provider for Tests」一节；`fauxToolCall` 的用法在同一节的示例里。

## 七、事件翻译和 01 踩过的坑

01 在 `插件/发动机/index.js` 的 `处理pi事件` 里，把 pi 事件翻成叹生自己的事件：

| pi 事件 | 叹生事件 | 备注 |
|---|---|---|
| `message_end`（assistant） | 先攒着，`agent_settled` 时再用 | 压缩摘要不算回答；带工具调用的中间消息（`stopReason === "toolUse"`）也不算 |
| `compaction_start` | `对话.压缩开始` | 原因照搬 |
| `compaction_end` | `对话.压缩结束` | `willRetry` 转成「会重试」 |
| `agent_settled` | `对话.说完了` / `对话.出错` | 真正停下来的信号；`agent_end` 之后 pi 可能还会重试 |

01 踩过的坑（都试出来了，照做少走弯路）：

1. 假模型的回答要写成函数，不要事先生成（理由见第六节）。
2. 对话太短时 pi 不压缩。测卡死要先聊三四句长一点的，并设 `compaction: { keepRecentTokens: 1 }`。
3. 「卡死」信号是 `compaction_end` 且 `reason === "overflow"`、`willRetry === false`、带 `errorMessage`；一次超限、压缩后救回来的（`willRetry === true`）**不算**卡死。
4. 判断对话真的停下来看 `agent_settled`，别看 `agent_end`。
5. `session.prompt()` 要等这一轮跑完才返回，别 await；要排队用 `followUp`，插话用 `steer`。
6. 忙不忙用 `isStreaming || isCompacting`；占用 `getContextUsage()` 可能是 `null`，如实返回「测不出」。
7. 开对话时 `tools: []`，模型不会去调工具；02 加工具后，`message_end` 里会混进 `stopReason === "toolUse"` 的中间消息，不能当成最终回答。
8. 对话记录用 `SessionManager.create` 落盘；关对话只 `dispose`，文件留着。

## 八、02 合入后要补的

02 正在做「工具钩子 + 快照 + 硬底线」。合入后，在这一节补：

- 钩子实际写在哪个文件、`getExtensions` 最后怎么挂的；
- 三种出错情况（底座没装 / 底座出错或超时 / 快照没存上）各自的代码位置和拦截理由；
- 测试里怎么用假模型造一次真实的 `write` 调用。

## 九、1.5.0 起真在用的模型和思考接口

```js
// 看现在用什么
session.model;                  // {provider, id, name, input: ["text","image"], ...}
session.thinkingLevel;          // "off" / "low" / "medium" / "high" ...
session.getAvailableThinkingLevels();

// 换模型、换思考档位（干活中换也行，下一次调模型生效）
await session.setModel(模型);
session.setThinkingLevel("high");

// 模型目录和登录状态（发动机里用 rt）
rt.getModel("opencode-go", "deepseek-v4.1-flash");
rt.getProviderAuthStatus("opencode-go"); // {configured: true/false, source?}

// 模型能不能看图、支持哪些思考档位
模型.input.includes("image");
getSupportedThinkingLevels(模型); // 从 @earendil-works/pi-ai 导入
```

- `getSupportedThinkingLevels` 从 `@earendil-works/pi-ai` 主入口导入；别自己按档位写死。
- 助手消息里的思考原文：`message.content` 里 `type === "thinking"` 的 `thinking` 字段。
- 思考时长看流式事件：`message_update` 的 `assistantMessageEvent.type === "thinking_end"`，跟 `message_start` 的时间差就是秒数。
- 出处：`node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.d.ts`（`setModel`、`setThinkingLevel`、`abort`、`PromptOptions.images`、`getAvailableThinkingLevels`）；`node_modules/@earendil-works/pi-ai/dist/models.js`（`getSupportedThinkingLevels`）；`node_modules/@earendil-works/pi-ai/dist/types.d.ts`（`ThinkingContent`、`ImageContent`）。

## 十、查不到时的顺序

1. 先看这一份点名的文件。
2. 再看 `node_modules/@earendil-works/pi-coding-agent/docs/` 里对应的 `sdk.md`、`extensions.md`、`sessions.md`。
3. 再看 `node_modules/@earendil-works/pi-coding-agent/examples/` 里最接近的示例。
4. 最后看 `node_modules/@earendil-works/pi-coding-agent/dist/*.d.ts`，以类型定义为准。
