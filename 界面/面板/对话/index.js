// 对话：当前页面的 AI。格子里看最近几句，点开看全部历史，能直接说一句。
// 只走 AI 口子；颜色、字号、间距全走主题变量。
// Markdown 用本地拷进来的 marked 16.4.2，回答里的 HTML 一律当文字显示。

function 建(标签, 属性 = {}, ...子们) {
  const 节点 = document.createElement(标签);
  for (const [键, 值] of Object.entries(属性)) {
    if (值 === undefined || 值 === null || 值 === false) continue;
    if (键 === "类") 节点.className = 值;
    else if (键 === "字") 节点.textContent = 值;
    else if (键 === "击") 节点.addEventListener("click", 值);
    else if (键 === "键") 节点.addEventListener("keydown", 值);
    else if (键 === "值") 节点.value = 值;
    else if (键 === "禁") 节点.disabled = Boolean(值);
    else if (键 === "标") 节点.title = 值;
    else if (键 === "id") 节点.id = 值;
    else if (键 === "data") Object.assign(节点.dataset, 值);
    else 节点.setAttribute(键, 值);
  }
  for (const 子 of 子们.flat(Infinity)) {
    if (子 === null || 子 === undefined || 子 === false) continue;
    节点.append(子);
  }
  return 节点;
}

// 测试里用的是假页面（没有 window.HTMLScriptElement），脚本跳过、画面照画；真浏览器里才跑。
function 能跑脚本() {
  return typeof window !== "undefined" && typeof window.HTMLScriptElement !== "undefined";
}

function 标脚本坏(框, 错误) {
  const 说明 = String(错误?.message ?? 错误 ?? "未知错误");
  const 行 = 建("div", {
    类: "对-演示错",
    data: { 演示: "脚本坏" },
    字: `这块里的脚本出错了：${说明}`,
  });
  try {
    框.append(行);
  } catch {
    // 连错误行都塞不进去就算了，别把这条消息带下水。
  }
}

function 装外链脚本(框, 地址) {
  if (typeof 框.appendChild !== "function") return;
  const 标签 = document.createElement("script");
  标签.src = 地址;
  标签.async = true;
  标签.onerror = () => 标脚本坏(框, new Error(`外部脚本没加载上：${地址}`));
  框.appendChild(标签);
}

// type="module" 的脚本走 blob + import()：静态 import 只能这么跑。
// 外面那块靠 window.叹生演示块 递进去（模块脚本拿不到函数参数）。
async function 跑模块脚本(框, 代码) {
  if (typeof 框.appendChild !== "function") return;
  if (typeof Blob !== "function" || typeof URL?.createObjectURL !== "function") {
    标脚本坏(框, new Error("这个环境跑不了模块脚本"));
    return;
  }
  const 前一块 = globalThis.叹生演示块;
  globalThis.叹生演示块 = 框;
  const 地址 = URL.createObjectURL(new Blob([代码], { type: "text/javascript" }));
  try {
    await import(/* @vite-ignore */ 地址);
  } catch (错误) {
    标脚本坏(框, 错误);
  } finally {
    URL.revokeObjectURL(地址);
    if (前一块 === undefined) delete globalThis.叹生演示块;
    else globalThis.叹生演示块 = 前一块;
  }
}

/**
 * 跑一块演示里的脚本：普通脚本拿 `块` 当第一个参数（就是这块的容器），外链脚本插进来加载。
 * 每块单独 try，坏了一块只在这块底下挂一行提示，别的消息照常。
 */
export function 跑演示脚本(框) {
  if (!框 || typeof 框.querySelectorAll !== "function") return;
  let 脚本们 = [];
  try {
    脚本们 = [...框.querySelectorAll("script")];
  } catch {
    return;
  }
  // 脚本先搬出来：innerHTML 塞进来的 <script> 本来就不会执行，留在画面上只会是一堆死标签。
  const 代码们 = 脚本们.map((原) => ({
    代码: String(原.textContent ?? ""),
    源: String(原.getAttribute?.("src") ?? "").trim(),
    类型: String(原.getAttribute?.("type") ?? "").trim().toLowerCase(),
  }));
  for (const 原 of 脚本们) {
    try {
      原.remove?.();
    } catch {
      // 摘不掉也接着跑，别为这个把整块带下水。
    }
  }
  if (!能跑脚本()) return;
  for (const { 代码, 源, 类型 } of 代码们) {
    try {
      if (源) 装外链脚本(框, 源);
      else if (!代码.trim()) continue;
      else if (类型 === "module") void 跑模块脚本(框, 代码);
      else new Function("块", 代码).call(框, 框);
    } catch (错误) {
      标脚本坏(框, 错误);
    }
  }
}

const 样式 = `
  .对-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(7px * var(--疏密)); }
  .对-顶部 { flex: 0 0 auto; display: flex; align-items: center; gap: 7px; min-width: 0; flex-wrap: wrap; }
  .对-下拉 { min-width: 0; max-width: 100%; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.45); background: var(--面板底); color: var(--字); padding: 3px 6px; font: inherit; }
  .对-下拉:disabled { opacity: 0.5; }
  .对-横幅 { flex: 0 0 auto; border-left: 2px solid var(--强调); padding: 4px 9px; color: var(--字-淡); background: color-mix(in srgb, var(--强调) 8%, transparent); }
  .对-列表框 { flex: 1 1 auto; min-height: 0; position: relative; display: flex; }
  .对-列表框 .对-列表 { flex: 1 1 auto; }
  .对-列表 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(9px * var(--疏密)); padding-right: 3px; }
  .对-回到最新 { position: absolute; right: 10px; bottom: 6px; border: 1px solid var(--线); border-radius: 999px; background: var(--面板底); color: var(--字-淡); padding: 3px 10px; font: inherit; font-size: calc(var(--字号) * 0.78); box-shadow: 0 2px 10px color-mix(in srgb, var(--字) 14%, transparent); cursor: pointer; }
  .对-组 { align-self: stretch; display: flex; flex-direction: column; gap: 4px; }
  .对-组开关 { align-self: flex-start; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: color-mix(in srgb, var(--面板底) 70%, var(--标签底)); color: var(--字-淡); padding: 2px 8px; font: inherit; font-size: calc(var(--字号) * 0.78); cursor: pointer; }
  .对-组体 { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; padding-left: 9px; border-left: 2px solid var(--线); }
  .对-组体[hidden] { display: none; }
  .对-组体 .对-工具步 { align-self: stretch; }
  .对-动静 { align-self: flex-end; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; max-width: 84%; }
  .对-动静开关 { border: 1px solid var(--线); border-radius: var(--按钮圆角); background: color-mix(in srgb, var(--面板底) 70%, var(--标签底)); color: var(--字-淡); padding: 2px 8px; font: inherit; font-size: calc(var(--字号) * 0.78); cursor: pointer; }
  .对-动静体 { display: flex; flex-direction: column; align-items: stretch; gap: 2px; padding-right: 9px; border-right: 2px solid var(--线); max-width: 100%; color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); line-height: 1.45; }
  .对-动静体[hidden] { display: none; }
  .对-动静行 { white-space: pre-wrap; word-break: break-word; }
  .对-工具步 { border-left: 2px solid var(--强调); padding: 2px 9px; color: var(--字-淡); font-family: var(--等宽); font-size: calc(var(--字号) * 0.78); white-space: pre-wrap; word-break: break-word; }
  .对-工具步.对-能点 { cursor: pointer; }
  .对-气泡 { max-width: 84%; padding: 8px 11px; border-radius: calc(var(--圆角) * 0.7); line-height: 1.55; word-break: break-word; }
  .对-我 { align-self: flex-end; background: color-mix(in srgb, var(--强调) 13%, transparent); color: var(--字); white-space: pre-wrap; }
  .对-它 { align-self: flex-start; border: 1px solid var(--线); background: color-mix(in srgb, var(--面板底) 88%, var(--标签底)); }
  .对-工具 { align-self: flex-start; border-left: 2px solid var(--强调); padding: 2px 9px; color: var(--字-淡); font-family: var(--等宽); font-size: calc(var(--字号) * 0.8); white-space: pre-wrap; word-break: break-word; }
  .对-时间 { align-self: flex-start; color: var(--字-更淡); font-size: calc(var(--字号) * 0.72); line-height: 1.2; white-space: nowrap; }
  .对-一条 { display: flex; flex-direction: column; min-width: 0; gap: 4px; }
  .对-一条-我 { align-items: flex-end; }
  .对-一条-它 { align-items: flex-start; }
  .对-一条-我 > .对-时间 { align-self: flex-end; }
  .对-一条-它 > .对-时间 { align-self: flex-start; }
  .对-工具块 { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; align-self: stretch; min-width: 0; }
  .对-工具块 > .对-工具步 { align-self: stretch; }
  .对-思考头 { display: flex; align-items: baseline; gap: 6px; flex-wrap: nowrap; min-width: 0; }
  .对-引导签 { align-self: flex-end; color: var(--强调); font-size: calc(var(--字号) * 0.72); padding: 0 3px; }
  .对-空 { color: var(--字-更淡); padding: 8px 0; }
  .对-提示 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); padding: 0 0 2px; }
  .对-排版 { max-width: 100%; white-space: normal; }
  .对-流出 { white-space: pre-wrap; }
  .对-流出::after { content: "▍"; color: var(--强调); margin-left: 1px; animation: 对-闪 1s steps(2, start) infinite; }
  @keyframes 对-闪 { 50% { opacity: 0; } }
  .对-排版 > :first-child { margin-top: 0; }
  .对-排版 > :last-child { margin-bottom: 0; }
  .对-排版 h1, .对-排版 h2, .对-排版 h3, .对-排版 h4, .对-排版 h5, .对-排版 h6 { margin: 0.7em 0 0.35em; line-height: 1.3; font-size: 1.04em; }
  .对-排版 p { margin: 0.45em 0; }
  .对-排版 ul, .对-排版 ol { margin: 0.4em 0; padding-left: 1.5em; }
  .对-排版 li { margin: 0.18em 0; }
  .对-排版 blockquote { margin: 0.5em 0; padding: 2px 10px; border-left: 2px solid var(--线); color: var(--字-淡); }
  .对-排版 code { font-family: var(--等宽); font-size: 0.9em; background: color-mix(in srgb, var(--字) 7%, transparent); padding: 1px 4px; border-radius: 4px; }
  .对-排版 table { border-collapse: collapse; margin: 0.5em 0; max-width: 100%; display: block; overflow-x: auto; }
  .对-排版 th, .对-排版 td { border: 1px solid var(--线); padding: 3px 7px; text-align: left; }
  .对-排版 th { background: color-mix(in srgb, var(--字) 6%, transparent); }
  .对-链接 { color: var(--强调); text-decoration: underline; text-underline-offset: 2px; }
  .对-演示 { margin: 0.55em 0; max-width: 100%; overflow: auto; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.45); padding: 8px 10px; background: color-mix(in srgb, var(--字) 3%, transparent); }
  .对-演示内容 { max-width: 100%; }
  .对-演示内容 img, .对-演示内容 svg, .对-演示内容 video, .对-演示内容 canvas { max-width: 100%; height: auto; }
  .对-演示坏 { color: var(--字-淡); font-size: calc(var(--字号) * 0.8); line-height: 1.4; }
  .对-演示错 { margin-top: 6px; padding: 3px 8px; border-left: 2px solid var(--坏); color: var(--字-淡); font-size: calc(var(--字号) * 0.78); line-height: 1.4; }
  .对-代码 { margin: 0.55em 0; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.45); overflow: hidden; background: color-mix(in srgb, var(--字) 4%, transparent); }
  .对-代码头 { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 7px; border-bottom: 1px solid var(--线); color: var(--字-更淡); font-size: calc(var(--字号) * 0.76); }
  .对-代码 pre { margin: 0; padding: 8px 10px; overflow-x: auto; }
  .对-代码 code { background: transparent; padding: 0; font-size: calc(var(--字号) * 0.84); }
  .对-复制 { flex: 0 0 auto; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: transparent; color: var(--字-淡); padding: 2px 7px; font: inherit; font-size: calc(var(--字号) * 0.76); }
  .对-已复制 { animation: 对-复制闪 2s ease-out forwards; }
  @keyframes 对-复制闪 {
    0% { color: var(--好); border-color: var(--好); }
    80% { color: var(--好); border-color: var(--好); }
    100% { color: var(--字-淡); border-color: var(--线); }
  }
  .对-思考 { display: flex; flex-direction: column; gap: 4px; max-width: 100%; }
  .对-思考开关 { border: 0; background: transparent; color: var(--字-更淡); padding: 0; font: inherit; font-size: calc(var(--字号) * 0.78); cursor: pointer; }
  .对-思考内容 { max-width: 84%; border-left: 2px solid var(--线); padding: 2px 9px; color: var(--字-淡); font-size: calc(var(--字号) * 0.82); line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
  .对-图组 { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px; max-width: 100%; }
  .对-图卡 { display: inline-flex; flex: 0 0 auto; padding: 0; border: 0; background: transparent; line-height: 0; cursor: zoom-in; }
  .对-图卡:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  .对-图缩略 { display: block; max-width: 220px; max-height: 220px; width: auto; height: auto; object-fit: contain; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.45); background: color-mix(in srgb, var(--字) 4%, transparent); }
  .对-图坏 { display: inline-flex; flex-direction: column; gap: 2px; max-width: 100%; padding: 5px 8px; border: 1px dashed var(--线); border-radius: calc(var(--圆角) * 0.45); color: var(--字-淡); font-size: calc(var(--字号) * 0.78); line-height: 1.4; white-space: normal; }
  .对-图坏路径 { color: var(--字-更淡); font-family: var(--等宽); word-break: break-all; }
  .对-大图层 { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 24px; background: color-mix(in srgb, var(--字) 55%, transparent); cursor: zoom-out; }
  .对-大图层[hidden] { display: none; }
  .对-大图 { max-width: 92vw; max-height: 86vh; border: 1px solid var(--线); border-radius: var(--圆角); background: var(--面板底); cursor: default; }
  .对-大图关 { position: absolute; top: 12px; right: 14px; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: var(--面板底); color: var(--字); padding: 3px 10px; font: inherit; cursor: pointer; }
  .对-附件行 { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 6px; }
  .对-附件卡 { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.45); padding: 3px 7px; color: var(--字-淡); font-size: calc(var(--字号) * 0.78); }
  .对-附件名 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 11em; }
  .对-附件去 { border: 0; background: transparent; color: var(--字-更淡); padding: 0 2px; font: inherit; }
  .对-输入行 { flex: 0 0 auto; display: flex; align-items: center; gap: 7px; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); padding: 5px 6px 5px 10px; background: var(--面板底); }
  .对-输入框 { flex: 1 1 auto; min-width: 0; margin: 0; border: 0; outline: 0; background: transparent; color: var(--字); padding: 4px 0; font: inherit; line-height: 1.5; resize: none; overflow-y: hidden; overflow-wrap: break-word; max-height: 7.5em; box-sizing: border-box; }
  .对-输入框::placeholder { color: var(--字-更淡); }
  .对-小按钮 { flex: 0 0 auto; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: transparent; color: var(--字-淡); padding: 5px 9px; }
  .对-停 { flex: 0 0 auto; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: transparent; color: var(--字); padding: 5px 10px; }
  .对-发送 { flex: 0 0 auto; border: 1px solid transparent; border-radius: var(--按钮圆角); background: var(--强调); color: var(--强调字); padding: 5px 12px; }
  .对-发送:disabled { opacity: 0.55; cursor: default; }
  .对-状态 { flex: 0 0 auto; min-height: 1.2em; color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); }
  .对-错 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .对-文件 { display: none; }
  button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  /* 窄屏（手机竖屏）：输入行不被截，发送按钮不出容器，输入框字号不小于 16px（iOS 小于 16 会自动放大页面）。 */
  @media (max-width: 768px) {
    .对-输入行 { flex-wrap: wrap; gap: 6px; padding: 4px 5px 4px 8px; }
    .对-输入框 { min-width: 0; font-size: 16px; }
    .对-小按钮, .对-停, .对-发送 { padding: 5px 9px; font-size: calc(var(--字号) * 0.9); }
    .对-发送 { flex: 0 0 auto; max-width: 45%; }
    .对-顶部 { gap: 5px; }
    .对-下拉 { max-width: 100%; }
    .对-气泡, .对-动静 { max-width: 90%; }
  }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("对-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "对-样式";
  标签.textContent = 样式;
  document.head.append(标签);
}

// 设置里的数字：不是正整数就用默认值。
function 正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isInteger(数) && 数 > 0 ? 数 : 兜底;
}

function 短时间(值) {
  const 日期 = new Date(值 ?? "");
  if (!值 || Number.isNaN(日期.getTime())) return "";
  const 补 = (数) => String(数).padStart(2, "0");
  const 时分 = `${补(日期.getHours())}:${补(日期.getMinutes())}`;
  const 今天 = new Date();
  const 是今天 =
    日期.getFullYear() === 今天.getFullYear() &&
    日期.getMonth() === 今天.getMonth() &&
    日期.getDate() === 今天.getDate();
  return 是今天 ? 时分 : `${补(日期.getMonth() + 1)}-${补(日期.getDate())} ${时分}`;
}

// 顶上那行小字只用时分，不写月日，免得挤。
function 时分(值) {
  const 日期 = new Date(值 ?? "");
  if (!值 || Number.isNaN(日期.getTime())) return "";
  const 补 = (数) => String(数).padStart(2, "0");
  return `${补(日期.getHours())}:${补(日期.getMinutes())}`;
}

// 任务 50 起，界面接口会把「主人上一句之后的动静」包在主人原话前面：
//   【你上一句之后的动静】（共 N 条）
//   - HH:MM / 来源 / 谁：内容
//   【主人说】
//   <原话>
// 任务 0075 起，同一位置还会再贴一块【可能相关的长期记忆】（在动静之后、【主人说】之前），
// 所以开头那几行不一定是动静头；只要找到【主人说】就按它拆，前面凡是「- 」开头的才算动静行。
// 拆开之后，气泡里只画原话，动静另外折成气泡上方一个小标签。
// 导出它是给测试用（任务 0075）：光看字面验不出行为，得真拿一段文字进去拆。
export function 拆动静(文字) {
  const 原文 = String(文字 ?? "");
  const 头 = "【你上一句之后的动静】";
  const 分隔 = "【主人说】";
  const 行们 = 原文.split(/\r?\n/);
  const 分隔位 = 行们.findIndex((行) => 行.trim() === 分隔);
  if (分隔位 < 0) return { 原话: 原文, 动静行们: [], 条数: 0 };
  const 前段 = 行们.slice(0, 分隔位);
  const 动静行们 = 前段.filter((行) => 行.startsWith("- "));
  const 数 = /共\s*(\d+)\s*条/.exec(前段.find((行) => 行.trim() === 头) ?? "");
  return {
    原话: 行们.slice(分隔位 + 1).join("\n"),
    动静行们,
    条数: 数 ? Number(数[1]) : 动静行们.length,
  };
}

function 思考标签(条) {
  if (条?.流式 && !String(条?.文字 ?? "").trim()) return "正在想…";
  const 秒 = Number(条?.思考秒数);
  return Number.isFinite(秒) && 秒 > 0 ? `想了 ${Math.round(秒)} 秒` : "想了些什么";
}

function 消息钥匙(条) {
  if (条?.消息编号 !== undefined && 条?.消息编号 !== null) return String(条.消息编号);
  return `${条?.时间 ?? ""}\u0000${String(条?.文字 ?? "").slice(0, 30)}\u0000${String(条?.思考 ?? "").slice(0, 20)}`;
}

// 每条消息右上角那行小时间。没时间、时间认不出来就不画。
function 画时间(条) {
  const 字 = 短时间(条?.时间);
  return 字 ? 建("div", { 类: "对-时间", 字 }) : null;
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const { lexer } = await import("./marked.esm.js");
  const 当前 = 工具.当前 ?? {};
  const 板块 = String(当前.页面的AI?.板块 || 当前.板块 || "").trim();
  const 详细 = 当前.模式 === "详细";
  // 这些都从面板设置来；没设置就用默认值。
  const 设置值 = 设置 && typeof 设置 === "object" ? 设置 : {};
  const 最多显示几句 = 正整数(设置值.最多显示几句, 200);
  const 每次往前多取几条 = 正整数(设置值.每次往前多取几条, 100);
  const 中间过程摆法 = ["收起", "展开", "不显示"].includes(设置值.中间过程)
    ? 设置值.中间过程
    : "收起";
  const 工具结果露几行 = 正整数(设置值.工具结果露几行, 2);
  const 动静摆法 = ["收起", "展开", "不显示"].includes(设置值.动静)
    ? 设置值.动静
    : "收起";
  const 开头要几条 = 50;
  const 消息们 = [];
  let 可选模型们 = [];
  let 当前模型 = null;
  let 当前思考 = null;
  let 忙闲 = null;
  let 关了 = false;
  let 额外小字 = "";
  let 横幅 = "";
  let 附件们 = [];
  let 大图层 = null;
  let 大图图 = null;
  let 大图坏 = null;
  let 大图关钮 = null;
  let 大图Esc = null;
  let 大图源 = "";
  let 已要条数 = 0;
  let 拿全了 = false;
  let 正在取 = false;
  const 引导过 = new Set();
  const 思考打开 = new Set();
  const 中间打开 = new Set();
  const 中间关掉 = new Set();
  const 工具打开 = new Set();
  const 动静打开 = new Set();
  const 动静关掉 = new Set();
  const 流式节点表 = new Map();

  const 模型下拉 = 建("select", { 类: "对-下拉", 标: "换模型", data: { 下拉: "模型" } });
  const 思考下拉 = 建("select", { 类: "对-下拉", 标: "换思考档位", data: { 下拉: "思考" } });
  const 顶部 = 建("div", { 类: "对-顶部" }, 模型下拉, 思考下拉);
  const 横幅行 = 建("div", { 类: "对-横幅" });
  横幅行.hidden = true;
  const 列表 = 建("div", { 类: "对-列表" });
  const 回到最新 = 建("button", {
    类: "对-回到最新",
    类型: "button",
    字: "回到最新 ↓",
    data: { 按钮: "回到最新" },
    击: () => {
      列表.scrollTop = 列表.scrollHeight;
      回到最新.hidden = true;
    },
  });
  回到最新.hidden = true;
  const 列表框 = 建("div", { 类: "对-列表框" }, 列表, 回到最新);
  const 附件行 = 建("div", { 类: "对-附件行" });
  附件行.hidden = true;
  const 状态行 = 建("div", { 类: "对-状态" });
  // 多行输入框：默认一行高，字多了自己长高（细节见 调输入高度）。
  const 输入 = 建("textarea", {
    类: "对-输入框",
    rows: "1",
    提示: 板块 ? `和${板块}说点什么` : "说点什么",
    标: "⌘↩ 发送；只打 /new 是让它换会话",
    data: { 输入: "对话" },
  });
  const 文件选择 = 建("input", {
    类: "对-文件",
    type: "file",
    multiple: "multiple",
    data: { 文件: "附件" },
  });
  const 附件按钮 = 建("button", {
    类: "对-小按钮",
    类型: "button",
    字: "附件",
    标: "选文件，也可以直接粘贴或拖进来",
    击: () => 文件选择.click(),
  });
  const 停按钮 = 建("button", {
    类: "对-停",
    类型: "button",
    字: "停",
    data: { 按钮: "停" },
    击: () => void 停下(),
  });
  const 发送 = 建("button", {
    类: "对-发送",
    类型: "button",
    字: "发送",
    data: { 按钮: "发一句话" },
    击: () => void 发一句(),
  });
  const 输入行 = 建("div", { 类: "对-输入行" }, 附件按钮, 输入, 停按钮, 发送);
  const 根 = 建("div", { 类: "对-根" }, 顶部, 横幅行, 列表框, 附件行, 状态行, 输入行, 文件选择);
  正文.replaceChildren(根);

  // 输入框最多长到 CSS 的 max-height（7.5em，约 5 行）；量不出来就当没上限。
  function 输入上限() {
    try {
      const 上限 = parseFloat(getComputedStyle(输入).maxHeight);
      if (Number.isFinite(上限) && 上限 > 0) return 上限;
    } catch {
      // 假页面里没有 getComputedStyle，按没上限处理。
    }
    return 0;
  }

  // 内容多了自己长高：先缩回再按内容量，到上限就停住，多出来的自己滚；清空后缩回一行。
  function 调输入高度() {
    输入.style.height = "auto";
    const 内容高 = Number(输入.scrollHeight) || 0;
    const 上限 = 输入上限();
    if (内容高 <= 0) {
      输入.style.height = "";
      输入.style.overflowY = "hidden";
      return;
    }
    const 高 = 上限 > 0 ? Math.min(内容高, 上限) : 内容高;
    输入.style.height = `${高}px`;
    输入.style.overflowY = 上限 > 0 && 内容高 > 上限 ? "auto" : "hidden";
  }

  function 更新时间小字() {
    const 最后 = 消息们[消息们.length - 1];
    const 状态 = 忙闲 === null ? "等你" : 忙闲.忙 ? "在干活" : "闲";
    工具.标题小字(
      `${板块 || "没有 AI"}，${额外小字 || (最后?.时间 ? 时分(最后.时间) : 状态)}`,
    );
  }

  function 画忙闲() {
    const 忙 = Boolean(忙闲?.忙);
    停按钮.hidden = !忙;
    输入.setAttribute(
      "placeholder",
      忙 ? "它在干活，发一句引导它往这边走" : 板块 ? `和${板块}说点什么` : "说点什么",
    );
  }

  // 一条消息里的图片既可能是 base64 数据（{数据, 媒体类型}，跟发动机.规整图片 一致，
  // 也认 {data, mimeType}），也可能只是地址（路径/网址）。读不出来就画占位，不让气泡崩。
  function 图源(项) {
    if (typeof 项 === "string") return 项.trim();
    if (!项 || typeof 项 !== "object") return "";
    const 数据 = typeof 项.数据 === "string" ? 项.数据 : typeof 项.data === "string" ? 项.data : "";
    const 类型 = String(项.媒体类型 ?? 项.mimeType ?? "image/png");
    if (数据.trim()) {
      return /^data:/i.test(数据.trim()) ? 数据.trim() : `data:${类型};base64,${数据.replace(/\s+/g, "")}`;
    }
    const 地址 = 项.路径 ?? 项.src ?? 项.href ?? "";
    return typeof 地址 === "string" ? 地址.trim() : "";
  }

  function 图名(项) {
    if (typeof 项 === "string") return 项.split("/").pop() || "图片";
    const 名 = 项?.文件名 ?? 项?.路径 ?? 项?.src ?? 项?.href ?? "";
    const 文字 = String(名 || "").trim();
    return 文字 ? 文字.split("/").pop() : "图片";
  }

  function 画图占位(源, 标签) {
    return 建(
      "span",
      { 类: "对-图坏", data: { 图: "读不出来" } },
      建("span", { 字: "图片读不出来" }),
      建("span", { 类: "对-图坏路径", 字: 源 || 标签, 标: 源 || 标签 }),
    );
  }

  function 确保大图层() {
    if (大图层) return 大图层;
    大图图 = 建("img", { 类: "对-大图", alt: "", data: { 大图: "图" } });
    大图坏 = 建("div", { 类: "对-图坏 对-大图坏" });
    大图坏.hidden = true;
    大图图.addEventListener("error", () => {
      大图图.hidden = true;
      大图坏.hidden = false;
      大图坏.replaceChildren(画图占位(大图源, 大图源));
    });
    大图关钮 = 建("button", {
      类: "对-大图关",
      类型: "button",
      字: "关 ×",
      标: "点空白处或按 Esc 关掉",
      data: { 图: "关大图" },
    });
    大图关钮.addEventListener("click", (事件) => {
      事件?.stopPropagation?.();
      关大图();
    });
    大图层 = 建("div", { 类: "对-大图层", data: { 大图: "层" } }, 大图图, 大图坏, 大图关钮);
    大图层.hidden = true;
    大图层.addEventListener("click", 关大图);
    大图图.addEventListener("click", (事件) => 事件?.stopPropagation?.());
    根.append(大图层);
    return 大图层;
  }

  function 关大图() {
    if (大图层) 大图层.hidden = true;
    if (大图Esc) {
      if (typeof document?.removeEventListener === "function") document.removeEventListener("keydown", 大图Esc);
      大图Esc = null;
    }
  }

  function 开大图(源, 标签) {
    if (!源) return;
    const 层 = 确保大图层();
    大图源 = 源;
    大图图.hidden = false;
    大图坏.hidden = true;
    大图图.setAttribute("src", 源);
    大图图.setAttribute("alt", 标签);
    层.hidden = false;
    if (!大图Esc && typeof document?.addEventListener === "function") {
      大图Esc = (事件) => {
        if (事件?.key === "Escape") 关大图();
      };
      document.addEventListener("keydown", 大图Esc);
    }
  }

  function 画图卡(项) {
    const 源 = 图源(项);
    const 标签 = 图名(项);
    const 卡 = 建("span", { 类: "对-图卡外壳" });
    if (!源) {
      卡.append(画图占位("", 标签));
      return 卡;
    }
    const 图 = 建("img", { 类: "对-图缩略", alt: 标签, 标: 标签, src: 源 });
    const 按钮 = 建(
      "button",
      { 类: "对-图卡", 类型: "button", 标: `${标签}，点开看大图`, data: { 图: "缩略图" } },
      图,
    );
    按钮.addEventListener("click", () => 开大图(源, 标签));
    图.addEventListener("error", () => 卡.replaceChildren(画图占位(源, 标签)));
    卡.append(按钮);
    return 卡;
  }

  function 画图组(项们) {
    const 有 = (Array.isArray(项们) ? 项们 : []).filter(
      (项) => typeof 项 === "string" ? 项.trim() : 项 && typeof 项 === "object",
    );
    if (有.length === 0) return null;
    return 建("div", { 类: "对-图组" }, ...有.map((项) => 画图卡(项)));
  }

  function 行内节点(块们) {
    const 结果 = [];
    for (const 块 of Array.isArray(块们) ? 块们 : []) {
      if (!块 || typeof 块 !== "object") continue;
      if (块.type === "text") {
        if (Array.isArray(块.tokens) && 块.tokens.length > 0) 结果.push(...行内节点(块.tokens));
        else 结果.push(document.createTextNode(String(块.text ?? "")));
      } else if (块.type === "strong" || 块.type === "em" || 块.type === "del") {
        const 标签 = 块.type === "strong" ? "strong" : 块.type === "em" ? "em" : "s";
        const 节点 = 建(标签);
        节点.append(...行内节点(块.tokens));
        结果.push(节点);
      } else if (块.type === "codespan") {
        结果.push(建("code", { 字: String(块.text ?? "") }));
      } else if (块.type === "br") {
        结果.push(建("br"));
      } else if (块.type === "link") {
        // 链接只显示文字和地址，不在面板里跳转。
        结果.push(建("span", { 类: "对-链接", 字: String(块.text || 块.href || ""), 标: String(块.href ?? "") }));
      } else if (块.type === "image") {
        结果.push(画图卡({ 路径: String(块.href ?? 块.src ?? ""), 文件名: String(块.text || "") || undefined }));
      } else if (块.type === "html") {
        结果.push(建("span", { 字: String(块.text ?? 块.raw ?? "") }));
      } else if (块.type === "escape") {
        结果.push(document.createTextNode(String(块.text ?? "")));
      } else {
        结果.push(document.createTextNode(String(块.text ?? 块.raw ?? "")));
      }
    }
    return 结果;
  }

  // 演示块：围栏标成 演示 / demo 的，不当文字也不当代码，直接把里面的 HTML/SVG/CSS 塞进来渲染。
  // 里面的 <script> 也真跑：innerHTML 塞进来的脚本浏览器不会执行，这里自己搬出来再跑一遍。
  // 不沙箱、不白名单（主人 2026-11-09：别搞那么多条条框框），只留一条：一块里的脚本坏了只标这一块。
  const 演示语言们 = new Set(["演示", "demo"]);

  function 是演示语言(语言) {
    return 演示语言们.has(String(语言 ?? "").trim().toLowerCase());
  }

  function 画演示块(文字) {
    const 框 = 建("div", { 类: "对-演示内容" });
    let 出来了 = false;
    try {
      框.innerHTML = String(文字 ?? "");
      出来了 = 框.childNodes.length > 0;
    } catch (错误) {
      出来了 = false;
    }
    if (!出来了) {
      return 建(
        "div",
        { 类: "对-演示", data: { 演示: "坏" } },
        建("div", { 类: "对-演示坏", 字: "演示块没渲染出来" }),
      );
    }
    跑演示脚本(框);
    return 建("div", { 类: "对-演示", data: { 演示: "块" } }, 框);
  }

  function 画代码块(文字, 语言) {
    const 按钮 = 建("button", {
      类: "对-复制",
      类型: "button",
      字: "复制",
      data: { 复制: "代码" },
    });
    按钮.addEventListener("click", () => void 复制(文字, 按钮));
    const 头 = 建(
      "div",
      { 类: "对-代码头" },
      建("span", { 字: 语言 || "代码" }),
      按钮,
    );
    return 建("div", { 类: "对-代码" }, 头, 建("pre", {}, 建("code", { 字: 文字 })));
  }

  function 画表格(块) {
    const 表 = 建("table");
    const 头行 = 建("tr");
    for (const 格 of Array.isArray(块.header) ? 块.header : []) {
      头行.append(建("th", {}, ...行内节点(格.tokens)));
    }
    表.append(建("thead", {}, 头行));
    const 身 = 建("tbody");
    for (const 行 of Array.isArray(块.rows) ? 块.rows : []) {
      const 行节点 = 建("tr");
      for (const 格 of Array.isArray(行) ? 行 : []) {
        行节点.append(建("td", {}, ...行内节点(格.tokens)));
      }
      身.append(行节点);
    }
    表.append(身);
    return 表;
  }

  function 块节点(块) {
    if (!块 || typeof 块 !== "object") return null;
    if (块.type === "space") return null;
    if (块.type === "heading") {
      const 深度 = Math.min(6, Math.max(1, Number(块.depth) || 3));
      return 建(`h${深度}`, {}, ...行内节点(块.tokens));
    }
    if (块.type === "paragraph" || 块.type === "text") {
      if (Array.isArray(块.tokens) && 块.tokens.length > 0) return 建("p", {}, ...行内节点(块.tokens));
      return 建("p", { 字: String(块.text ?? 块.raw ?? "") });
    }
    if (块.type === "code") {
      const 文字 = String(块.text ?? "");
      return 是演示语言(块.lang) ? 画演示块(文字) : 画代码块(文字, 块.lang);
    }
    if (块.type === "blockquote") {
      const 引用 = 建("blockquote");
      for (const 子块 of Array.isArray(块.tokens) ? 块.tokens : []) {
        const 节点 = 块节点(子块);
        if (节点) 引用.append(节点);
      }
      return 引用;
    }
    if (块.type === "list") {
      const 列 = 建(块.ordered ? "ol" : "ul");
      for (const 项 of Array.isArray(块.items) ? 块.items : []) {
        const 条 = 建("li");
        const 子块们 = Array.isArray(项.tokens) ? 项.tokens : [];
        if (子块们.length === 0) 条.append(document.createTextNode(String(项.text ?? "")));
        for (const 子块 of 子块们) {
          const 节点 = 块节点(子块);
          if (节点) 条.append(节点);
        }
        列.append(条);
      }
      return 列;
    }
    if (块.type === "table") return 画表格(块);
    if (块.type === "image") return 画图卡({ 路径: String(块.href ?? 块.src ?? "") });
    if (块.type === "hr") return 建("hr");
    if (块.type === "html") return 建("p", { 字: String(块.text ?? 块.raw ?? "") });
    return 建("p", { 字: String(块.text ?? 块.raw ?? "") });
  }

  function 画思考(条, 选项 = {}) {
    if (!条?.思考) return null;
    const 钥匙 = 消息钥匙(条);
    const 内容 = 建("div", { 类: "对-思考内容", 字: String(条.思考) });
    // 正在想（还没开始写回答）就打开，让思考一点点长出来；开始写回答了就自己收起，主人点开过的除外。
    const 正在想 = Boolean(条.流式 && !String(条.文字 ?? "").trim());
    内容.hidden = !(正在想 || 思考打开.has(钥匙));
    const 开关 = 建("button", {
      类: "对-思考开关",
      类型: "button",
      字: 思考标签(条),
      data: { 思考: "开关" },
    });
    开关.addEventListener("click", () => {
      内容.hidden = !内容.hidden;
      if (内容.hidden) 思考打开.delete(钥匙);
      else 思考打开.add(钥匙);
    });
    // 答案自己那条已经在气泡上方写时间了，中间过程里再挂一遍就重复了。
    const 头 = 建("div", { 类: "对-思考头" }, 开关, 选项.带时间 === false ? null : 画时间(条));
    return 建("div", { 类: "对-思考" }, 头, 内容);
  }

  function 画传来文字(文字) {
    if (文字.startsWith("主人要你换会话：")) return "你让它换会话";
    return 文字;
  }

  // 主人的话前面的动静：气泡上方一个小标签，点开才在标签下面列出来。
  function 画动静(条, 拆开) {
    if (动静摆法 === "不显示") return null;
    if (!拆开 || 拆开.动静行们.length === 0) return null;
    const 钥匙 = `动静-${消息钥匙(条)}`;
    let 开着 = 动静关掉.has(钥匙)
      ? false
      : 动静打开.has(钥匙) || 动静摆法 === "展开";
    const 标题 = () => `附了 ${拆开.条数} 条动静 ${开着 ? "▾" : "▸"}`;
    const 体 = 建("div", { 类: "对-动静体" });
    for (const 行 of 拆开.动静行们) {
      体.append(
        建("div", { 类: "对-动静行", 字: 行.startsWith("- ") ? 行.slice(2) : 行 }),
      );
    }
    体.hidden = !开着;
    const 开关 = 建("button", {
      类: "对-动静开关",
      类型: "button",
      字: 标题(),
      data: { 动静: "开关" },
    });
    开关.addEventListener("click", () => {
      const 要贴底 = 贴底了吗();
      开着 = 体.hidden;
      体.hidden = !开着;
      if (开着) {
        动静打开.add(钥匙);
        动静关掉.delete(钥匙);
      } else {
        动静关掉.add(钥匙);
        动静打开.delete(钥匙);
      }
      开关.textContent = 标题();
      if (要贴底) 列表.scrollTop = 列表.scrollHeight;
    });
    return 建("div", { 类: "对-动静" }, 开关, 体);
  }

  function 画一条(条, 选项 = {}) {
    const 角色 = 归一角色(条);
    const 文字 = String(条?.文字 ?? "");
    const 思考 = String(条?.思考 ?? "");
    const 图组 = 画图组(条?.图片);
    if (!文字.trim() && !思考.trim() && !图组) return null;
    if (角色 === "toolResult" || 条?.角色 === "工具") {
      return 建(
        "div",
        { 类: "对-工具块" },
        建(
          "div",
          { 类: "对-工具" },
          建("span", { 字: "工具 " }),
          建("span", { 字: 文字 }),
        ),
        画时间(条),
      );
    }
    if (角色 === "user") {
      const 拆开 = 拆动静(文字);
      const 原话 = 拆开.原话;
      const 标签 = 引导过.has(原话) ? 建("span", { 类: "对-引导签", 字: "引导" }) : null;
      const 气泡 = 建("div", { 类: "对-气泡 对-我", 字: 画传来文字(原话) });
      const 动静块 = 画动静(条, 拆开);
      return 建(
        "div",
        { 类: "对-一条 对-一条-我" },
        动静块,
        标签,
        画时间(条),
        图组,
        文字.trim() || !图组 ? 气泡 : null,
      );
    }

    const 流式中 = Boolean(条?.流式);
    let 文字节点 = null;
    let 气泡 = null;
    if (流式中) {
      // 还没说完：先当普通文字接在后面，等整句到了再按 Markdown 排一遍。
      if (文字) {
        气泡 = 建("div", { 类: "对-气泡 对-它 对-流出" });
        文字节点 = document.createTextNode(文字);
        气泡.append(文字节点);
      }
    } else {
      气泡 = 建("div", { 类: "对-气泡 对-它 对-排版" });
      const 块们 = lexer(文字);
      for (const 块 of 块们) {
        const 节点 = 块节点(块);
        if (节点) 气泡.append(节点);
      }
    }
    const 复制按钮 = 流式中 || !文字.trim()
      ? null
      : 建("button", {
          类: "对-复制",
          类型: "button",
          字: "复制",
          data: { 复制: "回答" },
        });
    if (复制按钮) 复制按钮.addEventListener("click", () => void 复制(文字, 复制按钮));
    // 思考已经归到「中间过程」那一行里了，这里不再单独画一块。
    const 思考块 = 选项.画思考 === false ? null : 画思考(条);
    const 内容们 = [思考块, 文字.trim() ? 气泡 : null, 图组, 复制按钮].filter(Boolean);
    if (流式中) {
      流式节点表.set(String(条.消息编号 ?? ""), {
        文字节点,
        思考内容节点: 思考块?.querySelector(".对-思考内容") ?? null,
      });
    }
    if (!详细) return 建("div", { 类: "对-一条 对-一条-它" }, 画时间(条), ...内容们);
    return 建(
      "div",
      { 类: "对-一条 对-一条-它" },
      画时间(条),
      ...内容们,
    );
  }

  function 是工具条(条) {
    return 归一角色(条) === "toolResult" || 条?.角色 === "工具";
  }

  function 是只有思考(条) {
    return 归一角色(条) === "assistant" && !String(条?.文字 ?? "").trim();
  }

  function 画工具步骤(条) {
    const 全文 = String(条?.文字 ?? "");
    const 钥匙 = 消息钥匙(条);
    const 行们 = 全文.split(/\r?\n/);
    const 能点 = 行们.length > 工具结果露几行;
    const 块 = 建("div", {
      类: 能点 ? "对-工具步 对-能点" : "对-工具步",
      data: { 工具步骤: "一条" },
    });
    const 文字节点 = document.createTextNode("");
    const 画内容 = () => {
      const 开了 = 工具打开.has(钥匙);
      const 露 = 开了 ? 全文 : 行们.slice(0, 工具结果露几行).join("\n");
      文字节点.textContent = 能点 && !开了 ? `${露}\n…（点开看全文）` : 露;
    };
    画内容();
    块.append(建("span", { 字: "工具 " }), 文字节点);
    if (能点) {
      块.addEventListener("click", () => {
        if (工具打开.has(钥匙)) 工具打开.delete(钥匙);
        else 工具打开.add(钥匙);
        画内容();
      });
    }

    const 时间 = 画时间(条);
    if (!时间) return 块;
    return 建("div", { 类: "对-工具块" }, 块, 时间);
  }

  function 组标题(想, 工具, 展开, 进行中) {
    const 段们 = [];
    if (想 > 0) 段们.push(`想了 ${想} 次`);
    if (工具 > 0) 段们.push(`用了 ${工具} 个工具`);
    const 尾 = `${进行中 ? "…" : ""} ${展开 ? "▾" : "▸"}`;
    return `中间过程：${段们.join("、")}${尾}`;
  }

  // 一组中间过程：只有思考的助手消息、工具结果；最终回答自己带的思考也归进来。
  function 画中间组(组, 答案条) {
    if (中间过程摆法 === "不显示") return null;
    let 想 = 0;
    for (const 条 of 组) if (String(条?.思考 ?? "").trim()) 想 += 1;
    if (答案条 && String(答案条?.思考 ?? "").trim()) 想 += 1;
    const 工具 = 组.filter((条) => 是工具条(条)).length;
    if (想 === 0 && 工具 === 0) return null;
    const 钥匙 = `中间-${消息钥匙(答案条 ?? 组[组.length - 1])}`;
    const 开着 = 中间关掉.has(钥匙)
      ? false
      : 中间打开.has(钥匙) || 中间过程摆法 === "展开";
    const 进行中 = 组.some((条) => Boolean(条?.流式)) || Boolean(答案条?.流式);
    const 体 = 建("div", { 类: "对-组体" });
    for (const 条 of 组) {
      if (是工具条(条)) 体.append(画工具步骤(条));
      else if (String(条?.思考 ?? "").trim()) {
        const 思考块 = 画思考(条);
        if (思考块) 体.append(思考块);
      }
    }
    if (答案条 && String(答案条?.思考 ?? "").trim()) {
      const 思考块 = 画思考(答案条, { 带时间: false });
      if (思考块) 体.append(思考块);
    }
    体.hidden = !开着;
    const 开关 = 建("button", {
      类: "对-组开关",
      类型: "button",
      字: 组标题(想, 工具, 开着, 进行中),
      data: { 中间过程: "开关" },
    });
    开关.addEventListener("click", () => {
      const 要贴底 = 贴底了吗();
      const 现在开 = 体.hidden;
      体.hidden = !现在开;
      if (现在开) {
        中间打开.add(钥匙);
        中间关掉.delete(钥匙);
      } else {
        中间关掉.add(钥匙);
        中间打开.delete(钥匙);
      }
      开关.textContent = 组标题(想, 工具, 现在开, 进行中);
      if (要贴底) 列表.scrollTop = 列表.scrollHeight;
    });
    return 建("div", { 类: "对-组" }, 开关, 体);
  }

  function 画消息们(显示) {
    const 块们 = [];
    let 待归 = [];
    const 收一组 = (答案条) => {
      const 有思考 = Boolean(答案条 && String(答案条?.思考 ?? "").trim());
      if (待归.length === 0 && !有思考) return null;
      const 组节点 = 画中间组(待归, 答案条);
      待归 = [];
      return 组节点;
    };
    for (const 条 of 显示) {
      if (归一角色(条) === "user") {
        const 前组 = 收一组(null);
        if (前组) 块们.push(前组);
        const 一条 = 画一条(条);
        if (一条) 块们.push(一条);
        continue;
      }
      if (是工具条(条) || 是只有思考(条)) {
        待归.push(条);
        continue;
      }
      const 组节点 = 收一组(条);
      if (组节点) 块们.push(组节点);
      const 一条 = 画一条(条, { 画思考: false });
      if (一条) 块们.push(一条);
    }
    const 尾组 = 收一组(null);
    if (尾组) 块们.push(尾组);
    return 块们;
  }

  function 贴底了吗() {
    return 列表.scrollHeight - 列表.scrollTop - 列表.clientHeight <= 2;
  }

  // 按记录里的先后排：有时间按时间，没时间的（还在流、本地刚发的）放最后；
  // 同一时间按到达先后。整轮记录重拉回来时，晚到的工具结果会插回原来那一步，不再接在回答后面。
  function 排好顺序() {
    const 带位 = 消息们.map((条, 位) => ({
      条,
      位,
      时: 条?.时间 ? Date.parse(String(条.时间)) : Number.NaN,
    }));
    带位.sort((甲, 乙) => {
      const 甲有时 = Number.isFinite(甲.时);
      const 乙有时 = Number.isFinite(乙.时);
      if (甲有时 && 乙有时 && 甲.时 !== 乙.时) return 甲.时 - 乙.时;
      if (甲有时 !== 乙有时) return 甲有时 ? -1 : 1;
      return 甲.位 - 乙.位;
    });
    消息们.splice(0, 消息们.length, ...带位.map((项) => 项.条));
  }

  function 画列表(选项 = {}) {
    const 贴底 = 选项.贴底 ?? 贴底了吗();
    const 补高 = Boolean(选项.补高);
    const 原滚动 = 列表.scrollTop;
    const 原高 = 列表.scrollHeight;
    排好顺序();
    const 显示 = 详细 ? 消息们 : 消息们.slice(-最多显示几句);
    const 块们 = [];
    流式节点表.clear();
    横幅行.hidden = !横幅;
    横幅行.textContent = 横幅;
    if (显示.length === 0) {
      块们.push(
        建("div", {
          类: "对-空",
          字: 详细 ? "还没有对话。" : "还没有对话，说一句试试。",
        }),
      );
    } else {
      块们.push(...画消息们(显示));
    }
    列表.replaceChildren(...块们);
    if (补高) 列表.scrollTop = 原滚动 + Math.max(0, 列表.scrollHeight - 原高);
    else 列表.scrollTop = 贴底 ? 列表.scrollHeight : 原滚动;
    回到最新.hidden = 贴底了吗();
  }

  // 拿一段历史回来，顺手记住要不要得完。
  async function 取历史(要的条数) {
    const 数据 = await 工具.读(`/对话/${encodeURIComponent(板块)}?条数=${要的条数}`);
    已要条数 = 要的条数;
    const 消息 = Array.isArray(数据?.消息) ? 数据.消息 : [];
    if (消息.length < 要的条数) 拿全了 = true;
    return 消息;
  }

  // 拿回来的历史按原顺序放进列表；本地还没入库的那句、还在流的草稿都留着。
  function 收历史(消息) {
    const 新 = [];
    for (const 条 of 消息) {
      if (!新.some((项) => 是同一记录(项, 条))) 新.push(条);
    }
    for (const 条 of 消息们) {
      if (!条?.本地 && !条?.流式) continue;
      if (!新.some((项) => 是同一记录(项, 条))) 新.push(条);
    }
    消息们.splice(0, 消息们.length, ...新);
    排好顺序();
  }

  // 翻到最上面：多要几条更早的，画完把看的位置补回去，不让人跳。
  async function 往前多取() {
    if (关了 || !板块 || 拿全了 || 正在取) return;
    正在取 = true;
    try {
      const 消息 = await 取历史(已要条数 + 每次往前多取几条);
      if (关了) return;
      收历史(消息);
      画列表({ 贴底: false, 补高: true });
    } catch {
      // 读不到就先这样，下次滚到顶再试。
    } finally {
      正在取 = false;
    }
  }

  列表.addEventListener("scroll", () => {
    回到最新.hidden = 贴底了吗();
    if (列表.scrollTop <= 24) void 往前多取();
  });

  function 画模型下拉() {
    const 选项 = 可选模型们.map((项) => {
      const 是当前 =
        当前模型 &&
        项.提供方 === 当前模型.提供方 &&
        项.型号 === 当前模型.型号;
      const 标签 = `${项.名字 || 项.型号}${项.登录了 ? "" : "（没登录）"}`;
      return 建("option", {
        值: `${项.提供方}/${项.型号}`,
        字: 标签,
        禁: !项.登录了,
        data: { 提供方: 项.提供方, 型号: 项.型号 },
        ...(是当前 ? { selected: "selected" } : {}),
      });
    });
    模型下拉.replaceChildren(...选项);
    if (当前模型) 模型下拉.value = `${当前模型.提供方}/${当前模型.型号}`;
    模型下拉.disabled = 选项.length === 0;
  }

  function 画思考下拉() {
    const 项 = 可选模型们.find(
      (模型) =>
        当前模型 &&
        模型.提供方 === 当前模型.提供方 &&
        模型.型号 === 当前模型.型号,
    );
    const 档位 = Array.isArray(项?.思考档位) && 项.思考档位.length > 0 ? 项.思考档位 : ["off"];
    const 选项 = 档位.map((档) =>
      建("option", {
        值: 档,
        字: { off: "不思考", minimal: "最少", low: "低", medium: "中", high: "高", xhigh: "最高" }[档] ?? 档,
        data: { 思考: 档 },
        ...(档 === 当前思考 ? { selected: "selected" } : {}),
      }),
    );
    思考下拉.replaceChildren(...选项);
    if (当前思考 && 档位.includes(当前思考)) 思考下拉.value = 当前思考;
    else 思考下拉.value = 档位[0];
  }

  async function 读模型信息() {
    if (!板块) return;
    try {
      const 对话 = await 工具.读(`/对话/${encodeURIComponent(板块)}?条数=1`);
      当前模型 = 对话?.模型 ?? null;
      当前思考 = 对话?.思考 ?? null;
    } catch {
      // 读不到模型信息就只画消息，不影响说话。
    }
    try {
      const 列表 = await 工具.读("/可选模型");
      可选模型们 = Array.isArray(列表) ? 列表 : [];
    } catch {
      可选模型们 = [];
    }
    画模型下拉();
    画思考下拉();
  }

  async function 刷新忙闲() {
    if (关了 || !板块) return;
    try {
      忙闲 = await 工具.口子.看忙闲();
    } catch {
      忙闲 = null;
    }
    画忙闲();
    更新时间小字();
  }

  async function 换模型() {
    if (!板块) return;
    const 选的值 = String(模型下拉.value ?? "");
    const [提供方, ...型号段] = 选的值.split("/");
    const 型号 = 型号段.join("/");
    if (!提供方 || !型号) return;
    const 项 = 可选模型们.find((模型) => 模型.提供方 === 提供方 && 模型.型号 === 型号);
    if (!项?.登录了) {
      状态行.textContent = "这个模型还没登录，先登录再用。";
      return;
    }
    const 档位 = Array.isArray(项.思考档位) && 项.思考档位.length > 0 ? 项.思考档位 : ["off"];
    let 思考 = String(思考下拉.value ?? "");
    if (!档位.includes(思考)) 思考 = 档位[0];
    状态行.textContent = "换模型中…";
    try {
      const 结果 = await 工具.点("换模型", { 板块, 提供方, 型号, 思考 });
      当前模型 = 结果?.模型 ?? { 提供方, 型号, 名字: 项.名字 };
      当前思考 = 结果?.思考 ?? 思考;
      画模型下拉();
      画思考下拉();
      额外小字 = "模型已换";
      状态行.textContent = `换好了：${当前模型?.名字 ?? 型号}，思考 ${当前思考 === "off" ? "关" : 当前思考}`;
      更新时间小字();
    } catch (错误) {
      额外小字 = "没换成";
      状态行.textContent = `没换成：${错误?.message ?? 错误}`;
      更新时间小字();
    }
  }

  async function 停下() {
    if (!板块) return;
    停按钮.disabled = true;
    状态行.textContent = "正在停…";
    try {
      const 结果 = await 工具.点("停", { 板块 });
      忙闲 = { 忙: false };
      画忙闲();
      额外小字 = 结果?.已停 ? "停了" : "本来就没在干活";
      状态行.textContent = 结果?.已停 ? "停了。" : 结果?.说明 || "本来就没在干活。";
      更新时间小字();
    } catch (错误) {
      状态行.textContent = `没停成：${错误?.message ?? 错误}`;
    } finally {
      停按钮.disabled = false;
      void 刷新忙闲();
    }
  }

  function 字节数(文字) {
    return new TextEncoder().encode(String(文字 ?? "")).length;
  }

  function 转base64(缓冲) {
    const 字节 = new Uint8Array(缓冲);
    let 二进制 = "";
    for (let 序 = 0; 序 < 字节.length; 序 += 0x8000) {
      二进制 += String.fromCharCode(...字节.subarray(序, 序 + 0x8000));
    }
    return btoa(二进制);
  }

  function 读成base64(文件) {
    if (typeof 文件?.arrayBuffer === "function") {
      return 文件.arrayBuffer().then((缓冲) => 转base64(缓冲));
    }
    return new Promise((解决, 拒绝) => {
      const 读 = new FileReader();
      读.onload = () => {
        const 结果 = String(读.result ?? "");
        const 位置 = 结果.indexOf(",");
        解决(位置 >= 0 ? 结果.slice(位置 + 1) : 结果);
      };
      读.onerror = () => 拒绝(new Error("文件读不了"));
      读.readAsDataURL(文件);
    });
  }

  function 画附件行() {
    附件行.hidden = 附件们.length === 0;
    const 卡片们 = 附件们.map((项, 序) => {
      const 去 = 建("button", {
        类: "对-附件去",
        类型: "button",
        字: "×",
        标: "去掉这个附件",
        击: () => {
          附件们 = 附件们.filter((_, 位) => 位 !== 序);
          画附件行();
        },
      });
      const 大小 = 项.大小 >= 1024 * 1024
        ? `${(项.大小 / 1024 / 1024).toFixed(1)} MB`
        : `${Math.max(1, Math.round(项.大小 / 1024))} KB`;
      return 建(
        "span",
        { 类: "对-附件卡", data: { 附件: 项.文件名 } },
        建("span", { 类: "对-附件名", 字: 项.文件名, 标: 项.文件名 }),
        建("span", { 字: 项.是图片 ? "图片" : 大小 }),
        去,
      );
    });
    附件行.replaceChildren(...卡片们);
  }

  async function 加文件(文件们) {
    for (const 文件 of Array.from(文件们 ?? [])) {
      if (!文件 || typeof 文件.name !== "string" || !文件.name.trim()) continue;
      const 类型 = String(文件.type || "application/octet-stream");
      const 数据 = await 读成base64(文件);
      const 是图片 = 类型.startsWith("image/");
      附件们.push({
        文件名: 文件.name.trim(),
        类型,
        数据,
        大小: 字节数(atob(数据)),
        是图片,
      });
    }
    画附件行();
    状态行.textContent = 附件们.length > 0 ? `带了 ${附件们.length} 个附件，还没发。` : "";
  }

  async function 发一句() {
    let 文字 = String(输入.value ?? "").trim();
    const 是换会话 = 文字 === "/new";
    if (是换会话) {
      文字 = "主人要你换会话：先把交接写好（干到哪、下一步、卡在哪），再调用 换会话。";
      消息们.push({
        角色: "用户",
        原文角色: "user",
        文字: "你让它换会话",
        时间: new Date().toISOString(),
      });
      画列表({ 贴底: true });
    }
    if (!文字 && 附件们.length === 0) {
      状态行.textContent = "先说一句再发。";
      return;
    }
    if (!板块) {
      状态行.textContent = "这个页面还没有指定 AI。";
      return;
    }

    发送.disabled = true;
    const 是引导 = Boolean(忙闲?.忙);
    状态行.textContent = "发出去中…";
    try {
      const 图片们 = 附件们
        .filter((项) => 项.是图片)
        .map((项) => ({ 数据: 项.数据, 媒体类型: 项.类型 }));
      const 本地图们 = 附件们
        .filter((项) => 项.是图片)
        .map((项) => ({ 数据: 项.数据, 媒体类型: 项.类型, 文件名: 项.文件名 }));
      const 文件们 = 附件们.filter((项) => !项.是图片);
      const 路径们 = [];
      for (const 文件 of 文件们) {
        const 结果 = await 工具.点("存附件", {
          板块,
          文件名: 文件.文件名,
          内容: 文件.数据,
          类型: 文件.类型,
        });
        if (结果?.路径) 路径们.push(结果.路径);
      }
      let 发的话 = 是换会话 ? 文字 : String(输入.value ?? "").trim();
      if (路径们.length > 0) {
        const 行们 = 路径们.map((路径) => `主人发来文件：${路径}`);
        发的话 = [发的话, ...行们].filter(Boolean).join("\n");
      }
      if (!发的话.trim() && 图片们.length > 0) 发的话 = "主人发来图片";
      const 结果 = await 工具.口子.发一句(发的话, { 图片: 图片们 });
      if (结果?.已收下 === false) {
        额外小字 = "没发出去";
        状态行.textContent = `没发出去：${结果?.说明 || "对方没收下"}`;
        更新时间小字();
        return;
      }
      if (是引导 && 发的话.trim()) 引导过.add(发的话.trim());
      if (!是换会话 && (发的话.trim() || 本地图们.length > 0)) {
        // 一发出就先放进列表：回答是一段段先到的，不先放的话你的话会被挤到回答下面。
        // 图片连同数据一起留着，记录文件里只存得到文字，不回放就得当场靠这份画缩略图。
        const 本地条 = {
          角色: "用户",
          原文角色: "user",
          文字: 发的话,
          时间: new Date().toISOString(),
          本地: true,
        };
        if (本地图们.length > 0) 本地条.图片 = 本地图们;
        消息们.push(本地条);
        画列表({ 贴底: true });
      }
      输入.value = "";
      调输入高度();
      附件们 = [];
      画附件行();
      忙闲 = { 忙: true };
      画忙闲();
      额外小字 = "已发出";
      状态行.textContent = 是换会话 ? "你让它换会话，这一轮说完就换。" : "已发出，等回复。";
      更新时间小字();
    } catch (错误) {
      额外小字 = "没发出去";
      状态行.textContent = `没发出去：${错误?.message ?? 错误}`;
      更新时间小字();
    } finally {
      发送.disabled = false;
    }
  }

  function 是同一句(流出来的, 整句) {
    const 甲 = String(流出来的 ?? "").trim();
    const 乙 = String(整句 ?? "").trim();
    if (!甲 || !乙) return false;
    return 甲 === 乙 || 乙.startsWith(甲) || 甲.startsWith(乙);
  }

  function 归一角色(条) {
    return String(
      条?.原文角色 ??
        (条?.角色 === "用户" ? "user" : 条?.角色 === "工具" ? "toolResult" : "assistant"),
    );
  }

  // 挂载时先拉的那批历史和事件流补回来的记录会重叠，靠这个认出来，别插两遍。
  function 是同一记录(甲, 乙) {
    const 甲号 = 甲?.消息编号;
    const 乙号 = 乙?.消息编号;
    if (甲号 !== undefined && 甲号 !== null && 乙号 !== undefined && 乙号 !== null) {
      return String(甲号) === String(乙号);
    }
    const 时间 = 甲?.时间 ?? "";
    if (!时间 || 时间 !== (乙?.时间 ?? "")) return false;
    return (
      拆动静(甲?.文字).原话 === 拆动静(乙?.文字).原话 &&
      String(甲?.思考 ?? "") === String(乙?.思考 ?? "") &&
      归一角色(甲) === 归一角色(乙)
    );
  }

  function 收片段(片段) {
    const 增量 = String(片段?.增量 ?? "");
    if (!增量) return;
    const 类型 = 片段?.类型 === "思考" ? "思考" : "字";
    const 消息编号 = 片段?.消息编号 ?? null;
    const 键 = String(消息编号 ?? "");
    const 贴底 = 贴底了吗();
    let 条 = 消息们.find((项) => 项?.流式 && String(项.消息编号 ?? "") === 键);
    if (!条) {
      // 换到新的一条回答：只有思考的草稿先定格留着（中间过程要一步步攒），
      // 带字的草稿还没等到整句就先不留，等整句来了再补。
      for (let 序 = 消息们.length - 1; 序 >= 0; 序--) {
        const 项 = 消息们[序];
        if (!项?.流式) continue;
        if (String(项.文字 ?? "").trim()) 消息们.splice(序, 1);
        else 项.流式 = false;
      }
      条 = {
        角色: "板块",
        原文角色: "assistant",
        文字: "",
        思考: "",
        时间: null,
        消息编号,
        流式: true,
      };
      消息们.push(条);
      if (类型 === "思考") 条.思考 = 增量;
      else 条.文字 = 增量;
      额外小字 = "";
      画列表({ 贴底 });
      更新时间小字();
      return;
    }

    if (类型 === "思考") 条.思考 = String(条.思考 ?? "") + 增量;
    else 条.文字 = String(条.文字 ?? "") + 增量;

    const 视图 = 流式节点表.get(键);
    const 要重画 =
      !视图 ||
      (类型 === "字" && !视图.文字节点) ||
      (类型 === "思考" && !视图.思考内容节点);
    if (要重画) {
      画列表({ 贴底 });
    } else {
      if (视图.文字节点) 视图.文字节点.textContent = 条.文字;
      if (视图.思考内容节点) 视图.思考内容节点.textContent = 条.思考;
      if (贴底) 列表.scrollTop = 列表.scrollHeight;
    }
    额外小字 = "";
    更新时间小字();
  }

  async function 复制(文字, 按钮) {
    let 好了 = false;
    try {
      if (globalThis.navigator?.clipboard?.writeText) {
        await globalThis.navigator.clipboard.writeText(文字);
        好了 = true;
      }
    } catch {
      好了 = false;
    }
    if (!好了) {
      try {
        if (typeof 工具.复制 !== "function") throw new Error("这个外壳没有复制工具");
        await 工具.复制(文字);
        好了 = true;
      } catch (错误) {
        状态行.textContent = `复制不了：${错误?.message ?? 错误}`;
      }
    }
    if (!好了) return;
    按钮.textContent = "已复制";
    按钮.classList.add("对-已复制");
    按钮.addEventListener(
      "animationend",
      () => {
        按钮.textContent = "复制";
        按钮.classList.remove("对-已复制");
      },
      { once: true },
    );
  }

  模型下拉.addEventListener("change", () => void 换模型());
  思考下拉.addEventListener("change", () => void 换模型());
  输入.addEventListener("keydown", (事件) => {
    // 输入法拼写中按回车只是把字上屏，不能当成发送（拼音没上屏就发出去）。
    if (事件?.isComposing === true || 事件?.keyCode === 229) return;
    if (事件?.key !== "Enter") return;
    // Shift+回车是换行，不是发送：不拦它，交给浏览器自己往输入框里插换行。
    if (事件?.shiftKey === true) return;
    事件.preventDefault?.();
    void 发一句();
  });
  输入.addEventListener("input", () => 调输入高度());
  文件选择.addEventListener("change", () => {
    void 加文件(文件选择.files)
      .catch((错误) => {
        状态行.textContent = `附件读不了：${错误?.message ?? 错误}`;
      })
      .finally(() => {
        文件选择.value = "";
      });
  });
  根.addEventListener("paste", (事件) => {
    const 东西 = 事件?.clipboardData;
    if (!东西) return;
    const 文件们 = [];
    for (const 项 of Array.from(东西.items ?? [])) {
      if (项?.kind !== "file") continue;
      const 文件 = 项.getAsFile?.();
      if (文件) 文件们.push(文件);
    }
    if (文件们.length > 0) {
      事件.preventDefault?.();
      void 加文件(文件们).catch((错误) => {
        状态行.textContent = `附件读不了：${错误?.message ?? 错误}`;
      });
    }
  });
  根.addEventListener("dragover", (事件) => 事件.preventDefault?.());
  根.addEventListener("drop", (事件) => {
    const 文件们 = Array.from(事件?.dataTransfer?.files ?? []);
    if (文件们.length === 0) return;
    事件.preventDefault?.();
    void 加文件(文件们).catch((错误) => {
      状态行.textContent = `附件读不了：${错误?.message ?? 错误}`;
    });
  });

  // 开头先把最近的一段填进来（默认最多 200 句）；再往前靠往上翻。
  async function 拉开头历史() {
    已要条数 = 0;
    拿全了 = false;
    const 消息 = await 取历史(开头要几条);
    收历史(消息);
    if (!拿全了 && 最多显示几句 > 已要条数) {
      const 更多 = await 取历史(最多显示几句);
      收历史(更多);
    }
    画列表();
    更新时间小字();
  }

  let 取消回复 = null;
  let 取消换了 = null;
  if (!板块) {
    工具.标题小字("没有 AI");
    列表.append(建("div", { 类: "对-空", 字: "这个页面还没有指定 AI。" }));
    顶部.hidden = true;
    附件按钮.hidden = true;
  } else {
    画列表();
    画忙闲();
    await 读模型信息();
    // 先读一次忙闲，把读请求的编号往前推一位，再开口子；
    // 这样订阅回执不会顶掉第一份对话记录。
    await 刷新忙闲();
    // 窗口重开时先把历史填进来，再订阅事件流；之后只按增量补。
    try {
      await 拉开头历史();
    } catch {
      // 读不到就先空着，事件流来了会补。
    }
    取消回复 = 工具.口子.回复流((条) => {
      if (关了) return;
      if (条?.片段) {
        收片段(条);
        return;
      }
      // /new 先放了一条「你让它换会话」，真记录回来了别再放一条。
      if (
        条?.原文角色 === "user" &&
        String(条?.文字 ?? "").startsWith("主人要你换会话：") &&
        消息们.some((项) => 项.原文角色 === "user" && 项.文字 === "你让它换会话")
      ) {
        return;
      }
      if (条?.原文角色 === "user" || 条?.角色 === "用户") {
        // 记录里的这句话可能带着动静前缀，剥出来再和本地那条原话比。
        const 本条原话 = 拆动静(条?.文字).原话;
        const 本地条 = 消息们.find(
          (项) =>
            项?.本地 &&
            String(项.文字 ?? "").trim() === String(本条原话 ?? "").trim(),
        );
        if (本地条) {
          Object.assign(本地条, 条, { 本地: false });
          画列表({ 贴底: 贴底了吗() });
          return;
        }
      }
      const 贴底 = 贴底了吗();
      let 流式条 = null;
      if (条?.消息编号 !== undefined && 条?.消息编号 !== null) {
        流式条 = 消息们.find(
          (项) => 项?.流式 && String(项.消息编号 ?? "") === String(条.消息编号),
        );
      }
      if (!流式条) {
        流式条 = [...消息们]
          .reverse()
          .find((项) => 项?.流式 && 是同一句(项?.文字, 条?.文字));
      }
      // 只有思考的一步：整句回来时按思考原文认领定格下来的草稿，别插两遍。
      if (!流式条 && !String(条?.文字 ?? "").trim() && String(条?.思考 ?? "").trim()) {
        流式条 = [...消息们]
          .reverse()
          .find(
            (项) =>
              归一角色(项) === "assistant" &&
              !String(项?.文字 ?? "").trim() &&
              String(项?.思考 ?? "").trim() === String(条?.思考 ?? "").trim(),
          );
      }
      if (流式条) Object.assign(流式条, 条, { 流式: false });
      else {
        // 事件流会把挂载时已经拉过的历史再补一遍，认出来就更新，不再插一条。
        const 已有 = 消息们.find((项) => !项?.本地 && !项?.流式 && 是同一记录(项, 条));
        if (已有) Object.assign(已有, 条);
        else 消息们.push(条);
      }
      额外小字 = "";
      画列表({ 贴底 });
      void 刷新忙闲();
      更新时间小字();
    });
    取消换了 = 工具.订阅("会话换了", () => {
      横幅 = "换了会话，交接已带过去";
      消息们.length = 0;
      思考打开.clear();
      中间打开.clear();
      中间关掉.clear();
      工具打开.clear();
      动静打开.clear();
      动静关掉.clear();
      画列表();
      void (async () => {
        try {
          await 拉开头历史();
        } catch {
          // 读不到就先留横幅，下一条消息会补上。
        }
        await 读模型信息();
        await 刷新忙闲();
      })();
    });
  }

  return () => {
    关了 = true;
    关大图();
    if (typeof 取消回复 === "function") 取消回复();
    if (typeof 取消换了 === "function") 取消换了();
  };
}
