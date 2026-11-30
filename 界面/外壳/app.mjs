// 外壳：顶栏切页面、gridstack 摆面板、iframe 隔离、主题、AI 口子。
// 数据只走 10 的界面接口；面板代码由窗口主进程扫目录后交过来。

import {
  造历史,
  算实际列数,
  有越界,
  规整页面,
} from "./核心/页面配置.mjs";
import { 排板块, 排序板块, 算状态, 欠回执数, 数要你处理 } from "./核心/状态.mjs";
import { 造事件流 } from "./核心/事件流.mjs";
import { 允许工具调用 } from "./核心/工具检查.mjs";
import { 造格子状态, 记出错, 记成功, 错误文字 } from "./核心/错误.mjs";
import { 造叹生口子 } from "./口子/叹生.js";
import { 字号默认, 字号最小, 字号最大, 字号步长, 调一档 } from "./核心/字号.mjs";
import { 外壳地址 } from "./核心/地址.mjs";
import {
  造重连状态,
  记失败 as 记重连失败,
  记成功 as 记重连成功,
  算退避毫秒,
  重连模式,
  重连文案,
  没启动文案,
} from "./核心/重连.mjs";

const $ = (编号) => document.getElementById(编号);
const 元素 = {
  连接层: $("连接层"),
  连接标题: $("连接标题"),
  连接说明: $("连接说明"),
  最后一次连上: $("最后一次连上"),
  重连条: $("重连条"),
  顶栏: $("顶栏"),
  页面签: $("页面签"),
  要你处理按钮: $("要你处理按钮"),
  要你处理数: $("要你处理数"),
  加面板按钮: $("加面板按钮"),
  设置按钮: $("设置按钮"),
  页面区: $("页面区"),
  网格: $("网格"),
  空页面: $("空页面"),
  保存状态: $("保存状态"),
  遮罩: $("遮罩"),
  详细层: $("详细层"),
  设置层: $("设置层"),
  问答层: $("问答层"),
  面板清单: $("面板清单"),
  提示条: $("提示条"),
};

const 窗口桥 = window.叹生窗口 ?? null;
// 浏览器里没有 preload：接口就在同源（页面本身也是接口吐的），不用写死端口。
const 窗口配置 = 窗口桥 ? await 窗口桥.取配置() : { 接口地址: globalThis.location?.origin };
const 接口 = String(窗口配置.接口地址 ?? globalThis.location?.origin ?? "http://127.0.0.1:47871").replace(
  /\/+$/,
  "",
);

const 设置钥匙 = "叹生.界面.设置";
const 上次页面钥匙 = "叹生.界面.上次页面";
const 最后连上钥匙 = "叹生.界面.最后连上";
const 编号钥匙 = "叹生.界面.事件编号";
// 拖动排序存的本机顺序：板块名字数组。
const 板块顺序钥匙 = "叹生.界面.板块顺序";
// 拖起来要动 5px 以上才算真拖，否则还是当点击切页。
const 拖动阀值 = 5;

function 读本机设置() {
  try {
    const 内容 = JSON.parse(localStorage.getItem(设置钥匙) ?? "{}");
    return {
      主题: typeof 内容.主题 === "string" ? 内容.主题 : null,
      深浅: typeof 内容.深浅 === "string" ? 内容.深浅 : null,
      强调色: typeof 内容.强调色 === "string" ? 内容.强调色 : null,
      字号: Number.isFinite(内容.字号) ? 内容.字号 : null,
      疏密: Number.isFinite(内容.疏密) ? 内容.疏密 : null,
      圆角: Number.isFinite(内容.圆角) ? 内容.圆角 : null,
      玻璃: Number.isFinite(内容.玻璃) ? 内容.玻璃 : null,
    };
  } catch {
    return { 主题: null, 深浅: null, 强调色: null, 字号: null, 疏密: null, 圆角: null, 玻璃: null };
  }
}

function 存本机设置() {
  try {
    localStorage.setItem(设置钥匙, JSON.stringify(状态.设置));
  } catch {
    // 本机存不上不影响用。
  }
}

function 读本机板块顺序() {
  try {
    const 内容 = JSON.parse(localStorage.getItem(板块顺序钥匙) ?? "null");
    if (!Array.isArray(内容)) return null;
    return 内容.filter((名) => typeof 名 === "string");
  } catch {
    return null;
  }
}

function 存本机板块顺序() {
  try {
    const 名字们 = 状态.板块们.map((项) => 项.名字);
    localStorage.setItem(板块顺序钥匙, JSON.stringify(名字们));
  } catch {
    // 本机存不上不影响用。
  }
}

const 状态 = {
  已启动: false,
  连上: false,
  重连: 造重连状态(),
  最后连上: localStorage.getItem(最后连上钥匙) ?? "",
  板块们: [],
  台账: { 板块: [] },
  要你处理: [],
  面板列表: [],
  面板问题: [],
  默认页面: {},
  按钮名单: new Set(窗口配置.按钮名单 ?? []),
  当前板块: null,
  当前页面: null,
  历史: null,
  格子资料: new Map(),
  会话们: new Set(),
  事件流: null,
  详细: null,
  主题总表: null,
  主题缓存: new Map(),
  当前主题: null,
  设置: 读本机设置(),
  存定时: null,
  自己刚存: 0,
  正在摆: false,
  刚摆完: false,
  提示定时: null,
  探活定时: null,
  口子: null,
};

let 系统深 = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
let 网格 = null;

// ---------- 小工具 ----------

function 转义(文本) {
  return String(文本 ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function 现在文字(值) {
  if (!值) return "还没连上过";
  const 时间 = new Date(值);
  if (!Number.isFinite(时间.getTime())) return String(值);
  return 时间.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function 提示(文字, 毫秒 = 3200) {
  元素.提示条.textContent = String(文字 ?? "");
  元素.提示条.hidden = false;
  if (状态.提示定时) clearTimeout(状态.提示定时);
  状态.提示定时 = setTimeout(() => {
    元素.提示条.hidden = true;
  }, 毫秒);
}

function 显示保存状态(文字) {
  元素.保存状态.textContent = String(文字 ?? "");
}

async function 接口取(路径, 选项 = {}) {
  const 响应 = await fetch(`${接口}${路径}`, {
    signal: AbortSignal.timeout(窗口配置.演示 ? 1500 : 8000),
    ...选项,
  });
  const 文本 = await 响应.text();
  let 数据 = null;
  if (文本) {
    try {
      数据 = JSON.parse(文本);
    } catch {
      数据 = 文本;
    }
  }
  if (!响应.ok) {
    throw new Error(数据?.错误 ?? `接口回了 ${响应.status}`);
  }
  if (数据 && typeof 数据 === "object" && typeof 数据.错误 === "string") {
    throw new Error(数据.错误);
  }
  return 数据;
}

async function 发按钮(名字, 参数 = {}) {
  const 响应 = await fetch(`${接口}/按钮/${encodeURIComponent(名字)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(参数 ?? {}),
    signal: AbortSignal.timeout(窗口配置.演示 ? 1500 : 15000),
  });
  const 文本 = await 响应.text();
  let 数据 = null;
  if (文本) {
    try {
      数据 = JSON.parse(文本);
    } catch {
      数据 = 文本;
    }
  }
  if (!响应.ok) throw new Error(数据?.错误 ?? `按钮「${名字}」回了 ${响应.status}`);
  if (数据 && typeof 数据 === "object" && typeof 数据.错误 === "string") {
    throw new Error(数据.错误);
  }
  return 数据;
}

function 发窗口日志(行) {
  try {
    窗口桥?.记日志?.(String(行));
  } catch {
    // 日志发不出去不影响界面。
  }
  console.log(行);
}

// ---------- 主题 ----------

async function 读主题(名字) {
  const 干净 = String(名字 ?? "Ribbon");
  if (状态.主题缓存.has(干净)) return 状态.主题缓存.get(干净);
  const 响应 = await fetch(外壳地址(`主题/${encodeURIComponent(干净.toLowerCase())}.json`));
  if (!响应.ok) throw new Error(`主题读不了：${干净}`);
  const 主题 = await 响应.json();
  状态.主题缓存.set(干净, 主题);
  return 主题;
}

function 当前深浅() {
  const 选 = 状态.设置.深浅 || 状态.主题总表?.默认深浅 || "跟随系统";
  if (选 === "跟随系统") return 系统深 ? "深" : "浅";
  return 选 === "深" ? "深" : "浅";
}

function 主题变量(主题, 深浅) {
  const 色 = 主题?.[深浅] ?? 主题?.浅 ?? {};
  const 变量 = {
    "--底": 色.底,
    "--面板底": 色.面板底,
    "--线": 色.线,
    "--字": 色.字,
    "--字-淡": 色.字淡,
    "--字-更淡": 色.字更淡,
    "--强调": 色.强调,
    "--强调字": 色.强调字,
    "--好": 色.好,
    "--等": 色.等,
    "--坏": 色.坏,
    "--标签底": 色.标签底,
    "--顶栏底": 色.顶栏底,
    "--面板阴影": 色.面板阴影,
    "--强调浅": 色.强调浅,
    "--按钮高光": 色.按钮高光,
    "--发光": 色.发光,
    "--字号": 主题.字号,
    "--疏密": 主题.疏密,
    "--圆角": 主题.圆角,
    "--按钮圆角": 主题.按钮圆角,
    "--玻璃": 主题.玻璃,
    "--标题字体": 主题.标题字体,
    "--等宽": 主题.等宽,
    "--标题字重": 主题.标题字重,
  };

  if (状态.设置.强调色) {
    变量["--强调"] = 状态.设置.强调色;
    变量["--强调浅"] = `color-mix(in srgb, ${状态.设置.强调色} 14%, transparent)`;
  }
  if (状态.设置.字号) 变量["--字号"] = `${状态.设置.字号}px`;
  if (状态.设置.疏密) 变量["--疏密"] = 状态.设置.疏密;
  if (状态.设置.圆角 !== null && 状态.设置.圆角 !== undefined) {
    变量["--圆角"] = `${状态.设置.圆角}px`;
    变量["--按钮圆角"] = `calc(${状态.设置.圆角}px * 0.45)`;
  }
  if (状态.设置.玻璃 !== null && 状态.设置.玻璃 !== undefined) {
    变量["--玻璃"] = 状态.设置.玻璃;
  }
  return 变量;
}

async function 应用主题() {
  if (!状态.主题总表) {
    try {
      const 响应 = await fetch(外壳地址("主题.json"));
      状态.主题总表 = await 响应.json();
    } catch {
      状态.主题总表 = { 默认主题: "Ribbon", 默认深浅: "跟随系统", 可选主题: ["Ribbon", "Terminal", "Refract"] };
    }
  }
  const 名字 = 状态.设置.主题 || 状态.主题总表.默认主题 || "Ribbon";
  const 深浅 = 当前深浅();
  let 主题;
  try {
    主题 = await 读主题(名字);
  } catch {
    主题 = await 读主题("Ribbon");
  }
  const 变量 = 主题变量(主题, 深浅);
  for (const [键, 值] of Object.entries(变量)) {
    if (值 === undefined || 值 === null) continue;
    document.documentElement.style.setProperty(键, String(值));
  }
  document.documentElement.style.colorScheme = 深浅 === "深" ? "dark" : "light";
  document.documentElement.dataset.主题 = 名字;
  document.documentElement.dataset.深浅 = 深浅;
  状态.当前主题 = { 名字, 深浅, 变量, 气质: 主题.气质 ?? "" };
  调格();
  for (const 会话 of 状态.会话们) {
    发会话(会话, { 类型: "叹生面板主题", 主题: 变量 });
  }
}

/** 网格能放几行：按页面区实际高度算（一格约 64px），至少 8 行。
 *  2026-11-08 主人要更多档位：一格从 84 调成 64，同样窗口能放的行数多一半。
 *  以前写死 8，面板拖到 9 格就被判「位置越界」、底部被裁（输入框看不到）。 */
function 算行数() {
  // 用窗口高度而不是页面区 clientHeight：窗口拖动/放大时 clientHeight 可能还是旧值，
  // 会让 maxRow 卡在旧行数上（2026-11-08 实测：窗口 1090 高却只能拖 12 行）。
  const 高 = Math.max(320, window.innerHeight - 64);
  return Math.max(8, Math.floor(高 / 64));
}

function 调格() {
  if (!网格) return;
  const 疏密 = Number(状态.当前主题?.变量?.["--疏密"] ?? 1);
  const 边距 = Math.max(4, Math.round(6 * 疏密));
  const 行数 = 算行数();
  const 高 = Math.max(320, window.innerHeight - 64 - 边距 * 2);
  const 格高 = Math.max(42, Math.floor((高 - 边距 * (行数 - 1)) / 行数));
  try {
    网格.margin(边距);
    网格.cellHeight(格高);
  } catch {
    // 网格还没初始化好就等下一次。
  }
}

// ---------- 连接 ----------

function 显示最后连上() {
  元素.最后一次连上.textContent = `最后一次连上：${现在文字(状态.最后连上)}`;
}

function 标记连上() {
  const 第一次 = !状态.连上;
  状态.连上 = true;
  状态.重连 = 记重连成功(状态.重连);
  状态.最后连上 = new Date().toISOString();
  localStorage.setItem(最后连上钥匙, 状态.最后连上);
  显示最后连上();
  元素.重连条.hidden = true;
  元素.连接层.hidden = true;
  // 只在「断线后重新连上」那一次刷新全部；一直连着时探活每 3 秒一次，不能每次都重画所有面板（会整页闪）。
  if (第一次 && 状态.已启动) void 刷新全部();
}

// 断了：按失败次数分两档。没到阈值只弹一条淡色的「正在重连」，到阈值才盖全屏的「后台没启动」。
function 标记断线() {
  状态.连上 = false;
  显示最后连上();
  更新连接提示();
}

function 更新连接提示() {
  if (状态.连上) {
    元素.重连条.hidden = true;
    元素.连接层.hidden = true;
    return;
  }
  if (重连模式(状态.重连, Date.now()) === "没启动") {
    元素.重连条.hidden = true;
    元素.连接标题.textContent = 没启动文案;
    元素.连接说明.textContent = "启动叹生后，这里会自己接上。关掉界面，叹生照常跑。";
    元素.连接层.hidden = false;
    return;
  }
  元素.连接层.hidden = true;
  元素.重连条.textContent = 重连文案(状态.重连);
  元素.重连条.hidden = false;
}

async function 探活() {
  // 连上时每 3 秒探一次；断了就按 1s、2s、4s…退避，封顶 8 秒，连上立刻复位。
  let 下次毫秒 = 3000;
  try {
    await 接口取("/状态");
    标记连上();
    if (!状态.已启动) {
      状态.已启动 = true;
      await 启动外壳();
    }
  } catch {
    状态.重连 = 记重连失败(状态.重连, Date.now());
    标记断线();
    下次毫秒 = 算退避毫秒(状态.重连);
  } finally {
    if (状态.探活定时) clearTimeout(状态.探活定时);
    状态.探活定时 = setTimeout(() => void 探活(), 下次毫秒);
  }
}

async function 启动外壳() {
  await 应用主题();
  await 刷新面板列表();
  await 刷新板块();
  await 刷新要你处理();
  const 记得 = localStorage.getItem(上次页面钥匙);
  const 有记得 = 状态.板块们.some((项) => 项.名字 === 记得);
  const 首选 = 有记得 ? 记得 : 状态.板块们[0]?.名字;
  if (首选) await 切页面(首选);
  开始事件流();
  窗口桥?.听主进程?.(处理主进程消息);
  setInterval(() => void 刷新要你处理(), 5000);
  window.叹生.就绪 = true;
}

// ---------- 板块与顶栏 ----------

async function 刷新板块() {
  const [板块们, 台账] = await Promise.all([
    接口取("/板块"),
    接口取("/台账").catch(() => ({ 板块: [] })),
  ]);
  // 先按接口给的顺序（脑壳排头），再按本机存下的拖动顺序重排。
  状态.板块们 = 排序板块(排板块(Array.isArray(板块们) ? 板块们 : []), 读本机板块顺序());
  状态.台账 = 台账 && typeof 台账 === "object" ? 台账 : { 板块: [] };
  渲染页面签();
}

function 重排板块(拖动名, 目标名, 放前面) {
  if (!拖动名 || !目标名 || 拖动名 === 目标名) return false;
  const 旧名 = 状态.板块们.map((项) => 项.名字);
  if (!旧名.includes(拖动名) || !旧名.includes(目标名)) return false;
  const 目录 = new Map(状态.板块们.map((项) => [项.名字, 项]));
  const 新名 = 旧名.filter((名) => 名 !== 拖动名);
  let 位 = 新名.indexOf(目标名);
  if (位 < 0) return false;
  if (!放前面) 位 += 1;
  新名.splice(位, 0, 拖动名);
  if (新名.join("\u0000") === 旧名.join("\u0000")) return false;
  状态.板块们 = 新名.map((名) => 目录.get(名));
  return true;
}

// 一次拖动的现场：拖的是哪个签、按下时在哪、动了没。
let 拖动现场 = null;

// 签栏本身也是放落区：拖到签之间的缝上松手，也要有地方接住。
// 找缝两边是谁，插到那两个签中间。
function 挂签栏放落() {
  const 栏 = 元素.页面签;
  if (!栏) return;
  栏.addEventListener("dragover", (事件) => {
    if (!拖动现场?.真拖) return;
    事件.preventDefault();
    if (事件.dataTransfer) 事件.dataTransfer.dropEffect = "move";
  });
  栏.addEventListener("drop", (事件) => {
    if (!拖动现场?.真拖) return;
    事件.preventDefault();
    const 拖动名 = 拖动现场.名字;
    // 按松手位置找最近的两个签，决定插哪。
    const 签们 = [...栏.querySelectorAll("button")];
    let 目标 = null;
    let 放前面 = true;
    let 最近 = Infinity;
    for (const 签 of 签们) {
      const 框 = 签.getBoundingClientRect();
      if (框.width === 0) continue;
      const 名 = 签.dataset.板块 ?? 签.textContent?.trim() ?? "";
      if (名 === 拖动名) continue;
      const 距左 = Math.abs(事件.clientX - 框.left);
      const 距右 = Math.abs(事件.clientX - 框.right);
      const 距 = Math.min(距左, 距右);
      if (距 < 最近) {
        最近 = 距;
        目标 = 名;
        放前面 = 距左 < 距右;
      }
    }
    if (目标 && 重排板块(拖动名, 目标, 放前面)) {
      存本机板块顺序();
      渲染页面签();
    }
  });
}

function 挂拖动(按钮, 名字) {
  按钮.draggable = true;

  按钮.addEventListener("mousedown", (事件) => {
    拖动现场 = { 名字, 起X: 事件.clientX, 起Y: 事件.clientY, 真拖: false };
  });

  按钮.addEventListener("dragstart", (事件) => {
    // 能走到 dragstart 就是真在拖（点击不会触发 dragstart），
    // 别在这里用位移判断——这一刻鼠标还没动，位移永远是 0，会把真拖全判成没拖。
    拖动现场 = {
      名字,
      起X: 事件.clientX,
      起Y: 事件.clientY,
      真拖: true,
    };
    if (!拖动现场.真拖) return;
    if (事件.dataTransfer) {
      事件.dataTransfer.effectAllowed = "move";
      try {
        事件.dataTransfer.setData("text/plain", 名字);
      } catch {
        // 拿不到 dataTransfer 也不影响拖，名字走 拖动现场。
      }
    }
    按钮.classList.add("拖中");
  });

  按钮.addEventListener("dragover", (事件) => {
    if (!拖动现场?.真拖 || 拖动现场.名字 === 名字) return;
    // 不 preventDefault 就不允许放下。
    事件.preventDefault();
    if (事件.dataTransfer) 事件.dataTransfer.dropEffect = "move";
    const 框 = 按钮.getBoundingClientRect();
    const 放前面 = 事件.clientX < 框.left + 框.width / 2;
    按钮.classList.toggle("拖到前", 放前面);
    按钮.classList.toggle("拖到后", !放前面);
  });

  按钮.addEventListener("dragleave", () => {
    按钮.classList.remove("拖到前", "拖到后");
  });

  按钮.addEventListener("drop", (事件) => {
    事件.preventDefault();
    const 现场 = 拖动现场;
    if (!现场?.真拖 || 现场.名字 === 名字) return;
    const 框 = 按钮.getBoundingClientRect();
    const 放前面 = 事件.clientX < 框.left + 框.width / 2;
    if (重排板块(现场.名字, 名字, 放前面)) {
      存本机板块顺序();
      渲染页面签();
    } else {
      按钮.classList.remove("拖到前", "拖到后");
    }
  });

  按钮.addEventListener("dragend", () => {
    const 现场 = 拖动现场;
    // 真拖过的那一下别当成点击；等这一轮事件走完再清。
    setTimeout(() => {
      if (拖动现场 === 现场) 拖动现场 = null;
    }, 0);
    元素.页面签
      .querySelectorAll(".拖中, .拖到前, .拖到后")
      .forEach((签) => 签.classList.remove("拖中", "拖到前", "拖到后"));
  });

  按钮.addEventListener("click", () => {
    if (拖动现场?.真拖) return;
    void 切页面(名字);
  });
}

let 签栏挂过放落 = false;
function 渲染页面签() {
  if (!签栏挂过放落) {
    签栏挂过放落 = true;
    挂签栏放落();
  }
  元素.页面签.innerHTML = "";
  for (const 板块 of 状态.板块们) {
    const 按钮 = document.createElement("button");
    按钮.type = "button";
    按钮.dataset.板块 = 板块.名字;
    if (板块.名字 === 状态.当前板块) 按钮.classList.add("选中");
    按钮.title = `${板块.名字}：${算状态(板块).说明}`;

    const 点名 = document.createElement("span");
    点名.className = "签名字";
    点名.textContent = 板块.名字;
    按钮.append(点名);

    const 状态信息 = 算状态(板块);
    const 状态字 = document.createElement("span");
    状态字.className = `签状态 ${状态信息.色}`;
    状态字.textContent = 状态信息.字;
    按钮.append(状态字);

    const 欠 = 欠回执数(状态.台账, 板块.名字);
    if (欠 > 0) {
      const 欠字 = document.createElement("span");
      欠字.className = "签欠";
      欠字.textContent = `欠 ${欠}`;
      按钮.append(欠字);
    }

    挂拖动(按钮, 板块.名字);
    元素.页面签.append(按钮);
  }
}

async function 切页面(名字) {
  if (typeof 名字 !== "string" || !名字.trim()) return;
  const 板块 = 状态.板块们.find((项) => 项.名字 === 名字);
  if (!板块) return;
  状态.当前板块 = 板块.名字;
  localStorage.setItem(上次页面钥匙, 板块.名字);
  渲染页面签();
  await 加载当前页面();
}

async function 加载当前页面() {
  if (!状态.当前板块) return;
  const 板块 = 状态.板块们.find((项) => 项.名字 === 状态.当前板块);
  if (!板块) return;
  let 配置 = {};
  try {
    配置 = await 接口取(`/页面/${encodeURIComponent(板块.文件夹 ?? 板块.名字)}`);
  } catch {
    配置 = {};
  }
  const 没配置 = !配置 || (typeof 配置 === "object" && Object.keys(配置).length === 0);
  const 默认 = 没配置
    ? 状态.默认页面[板块.名字] ?? 状态.默认页面[板块.文件夹] ?? null
    : null;
  const 页面 = 规整页面(板块.名字, 默认 ?? 配置);
  状态.当前页面 = 页面;
  状态.历史 = 造历史(页面);
  摆网格(页面);
  显示保存状态("");
}

async function 刷新要你处理() {
  try {
    状态.要你处理 = await 接口取("/要你处理");
  } catch {
    状态.要你处理 = [];
  }
  const 数 = 数要你处理(状态.要你处理);
  元素.要你处理数.textContent = String(数);
  元素.要你处理数.hidden = 数 === 0;
}

async function 刷新面板列表() {
  try {
    // 窗口走 preload 问主进程；浏览器没有主进程，问接口（讲的是同一份）。
    const 结果 = 窗口桥?.取面板列表 ? await 窗口桥.取面板列表() : await 接口取("/面板列表");
    状态.面板列表 = Array.isArray(结果?.面板) ? 结果.面板 : [];
    状态.面板问题 = Array.isArray(结果?.问题) ? 结果.问题 : [];
    状态.默认页面 = 结果?.默认页面 && typeof 结果.默认页面 === "object" ? 结果.默认页面 : {};
    // 浏览器没有 preload，按钮名单跟着面板列表一起回来；窗口那边 preload 已经给了。
    if (Array.isArray(结果?.按钮名单) && 结果.按钮名单.length > 0) {
      状态.按钮名单 = new Set(结果.按钮名单);
    }
  } catch (错误) {
    状态.面板列表 = [];
    状态.面板问题 = [{ 类型: "面板目录", 原因: `扫不了：${错误?.message ?? 错误}` }];
  }
}

async function 刷新全部() {
  await Promise.all([
    (async () => {
      await 刷新板块();
      await 加载当前页面();
    })(),
    刷新面板列表(),
    刷新要你处理(),
  ]);
}

// ---------- gridstack ----------

function 初始化网格() {
  if (typeof GridStack === "undefined") {
    显示保存状态("gridstack 没加载上");
    return;
  }
  网格 = GridStack.init(
    {
      column: 12,
      cellHeight: 64,
      margin: 6,
      // 行数跟着可视区高度走：面板拖到底就不会越出页面区、把输入框裁掉。
      float: false,
      animate: true,
      disableOneColumnMode: true,
      draggable: { handle: ".面板标题" },
      resizable: { handles: "se,sw,e,w,s" },
      placeholder: { className: "grid-stack-placeholder" },
    },
    元素.网格,
  );
  网格.on("change", () => {
    if (状态.正在摆) return;
    页面变了();
  });
  window.addEventListener("resize", 调格);
}

function 摆网格(页面) {
  if (!网格 || !页面) return;
  if (状态.详细) 关详细();
  状态.正在摆 = true;
  try {
    for (const 会话 of [...状态.会话们]) 关会话(会话);
    网格.removeAll(true);
    元素.网格.replaceChildren();
    状态.格子资料.clear();
    网格.column(算实际列数(页面));
    调格();
    网格.batchUpdate(true);
    for (const 面板 of 页面.面板 ?? []) {
      const 说明 = 状态.面板列表.find((项) => 项.类型 === 面板.类型);
      const 项 = 网格.addWidget({
        id: 面板.编号,
        x: 面板.位置[0] - 1,
        y: 面板.位置[1] - 1,
        w: 面板.位置[2],
        h: 面板.位置[3],
        minW: 说明?.最小大小?.宽 ?? 2,
        minH: 说明?.最小大小?.高 ?? 2,
        content: "",
      });
      if (项) 画格子(项, 面板, 说明);
    }
    网格.batchUpdate(false);
  } finally {
    状态.正在摆 = false;
    状态.刚摆完 = true;
    setTimeout(() => {
      状态.刚摆完 = false;
    }, 180);
  }
  元素.空页面.hidden = (页面.面板?.length ?? 0) > 0;
}

function 画格子(项, 面板, 说明) {
  const 内容 = 项.querySelector(".grid-stack-item-content") ?? 项;
  内容.replaceChildren();
  const 面板壳 = document.createElement("div");
  面板壳.className = "面板";
  面板壳.dataset.面板编号 = 面板.编号;

  const 标题 = document.createElement("div");
  标题.className = "面板标题";
  const 标题字 = document.createElement("span");
  标题字.className = "面板标题字";
  标题字.textContent = 面板.标题 || 面板.类型;
  标题.append(标题字);

  const 小字 = document.createElement("span");
  小字.className = "面板小字";
  if (window.innerWidth > 768 && 有越界(面板, 状态.当前页面?.列数 ?? 12, 算行数())) 小字.textContent = "位置越界";
  标题.append(小字);

  const 展开 = document.createElement("button");
  展开.type = "button";
  展开.className = "面板按钮";
  展开.title = "点开";
  展开.textContent = "⤢";
  展开.addEventListener("click", (事件) => {
    事件.stopPropagation();
    打开详细(面板);
  });
  标题.append(展开);

  const 移除 = document.createElement("button");
  移除.type = "button";
  移除.className = "面板按钮";
  移除.title = "从这页移除（不删文件）";
  移除.textContent = "×";
  移除.addEventListener("click", (事件) => {
    事件.stopPropagation();
    移除面板(面板.编号);
  });
  标题.append(移除);

  面板壳.append(标题);

  const 身体 = document.createElement("div");
  身体.className = "面板身体";
  面板壳.append(身体);
  内容.append(面板壳);

  if (!说明) {
    const 缺失 = document.createElement("div");
    缺失.className = "面板缺失";
    const 原因 = 状态.面板问题.find((项) => 项.类型 === 面板.类型)?.原因;
    缺失.innerHTML = `<strong>这块面板不在了：${转义(面板.类型)}</strong><small>${转义(
      原因 ?? "把面板文件夹放回 界面/面板/ 就会回来",
    )}</small>`;
    身体.append(缺失);
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("referrerpolicy", "no-referrer");
  iframe.title = 面板.标题 || 说明.名字;
  身体.append(iframe);

  const 错误层 = document.createElement("div");
  错误层.className = "面板错误";
  错误层.hidden = true;
  const 错误字 = document.createElement("div");
  错误字.className = "面板错误字";
  const 重试 = document.createElement("button");
  重试.type = "button";
  重试.className = "按钮 次按钮";
  重试.textContent = "重试";
  错误层.append(错误字, 重试);
  身体.append(错误层);

  const 会话 = 造会话(iframe, 面板, 说明, "格");
  会话.小字元素 = 小字;
  会话.错误层 = 错误层;
  会话.错误字 = 错误字;
  会话.重试按钮 = 重试;
  会话.资料 = { 项, 面板, 说明 };
  状态.格子资料.set(面板.编号, 会话.资料);

  重试.addEventListener("click", () => {
    错误层.hidden = true;
    会话.错误 = 造格子状态();
    更新小字(会话, "");
    iframe.src = 面板地址(说明, 面板.编号, "格", Date.now());
  });
}

function 面板地址(说明, 编号, 模式, 版本 = 0) {
  const 参数 = new URLSearchParams({
    类型: 说明.类型,
    入口: 模式 === "详细" ? 说明.点开 || 说明.入口 : 说明.入口,
    模式,
    编号,
    v: String(版本),
  });
  return `${外壳地址("面板运行器/index.html")}?${参数.toString()}`;
}

function 造会话(iframe, 面板, 说明, 模式, 点开参数 = {}) {
  const 会话 = {
    iframe,
    面板,
    说明,
    模式,
    点开参数,
    订阅: new Set(),
    错误: 造格子状态(),
    已初始化: false,
    小字元素: null,
    错误层: null,
    错误字: null,
  };
  状态.会话们.add(会话);
  const 地址 = 面板地址(说明, 面板.编号, 模式, Date.now());
  // 等调用方把小字、错误层这些挂好再加载，免得面板一上来就改小字被丢掉。
  queueMicrotask(() => {
    if (状态.会话们.has(会话)) iframe.src = 地址;
  });
  return 会话;
}

function 关会话(会话) {
  if (!会话) return;
  状态.会话们.delete(会话);
  try {
    会话.iframe?.remove();
  } catch {
    // 已经从 DOM 拿掉了就算了。
  }
}

function 合并设置(面板, 说明) {
  const 结果 = {};
  for (const 项 of 说明?.设置项 ?? []) {
    if (项 && typeof 项.名 === "string") 结果[项.名] = 项.默认;
  }
  Object.assign(结果, 面板?.设置 ?? {});
  if (!结果.板块 || 结果.板块 === "本页面") {
    结果.板块 = 状态.当前页面?.名字 ?? 状态.当前板块;
  }
  return 结果;
}

function 页面变了() {
  if (!状态.当前页面 || 状态.正在摆 || 状态.刚摆完) return;
  const 页面 = 从网格读回();
  状态.当前页面 = 页面;
  状态.历史?.记(页面);
  安排存页面();
}

function 从网格读回() {
  const 面板们 = [];
  for (const 项 of 网格?.getGridItems?.() ?? []) {
    const 节点 = 项.gridstackNode;
    const 资料 = 状态.格子资料.get(节点?.id ?? 项.getAttribute("gs-id"));
    if (!节点 || !资料) continue;
    面板们.push({
      编号: String(节点.id),
      类型: 资料.面板.类型,
      标题: 资料.面板.标题,
      位置: [Number(节点.x) + 1, Number(节点.y) + 1, Number(节点.w), Number(节点.h)],
      设置: JSON.parse(JSON.stringify(资料.面板.设置 ?? {})),
    });
  }
  面板们.sort((甲, 乙) => 甲.位置[1] - 乙.位置[1] || 甲.位置[0] - 乙.位置[0]);
  return {
    名字: 状态.当前页面.名字,
    AI: 状态.当前页面.AI,
    列数: 状态.当前页面.列数,
    面板: 面板们,
  };
}

function 安排存页面() {
  if (状态.存定时) clearTimeout(状态.存定时);
  显示保存状态("等 1 秒保存…");
  状态.存定时 = setTimeout(() => {
    状态.存定时 = null;
    void 存页面();
  }, 1000);
}

async function 存页面() {
  if (!状态.当前板块 || !状态.当前页面) return;
  try {
    await 发按钮("存页面", {
      板块: 状态.当前板块,
      页面: 状态.当前页面,
      名字: "界面",
    });
    状态.自己刚存 = Date.now();
    显示保存状态("已存");
  } catch (错误) {
    显示保存状态(`存不了：${错误?.message ?? 错误}`);
    提示(`页面没存上：${错误?.message ?? 错误}`);
  }
}

function 撤销页面() {
  const 页面 = 状态.历史?.撤销();
  if (!页面) {
    提示("没有可撤销的了");
    return;
  }
  状态.当前页面 = 页面;
  摆网格(页面);
  安排存页面();
}

function 重做页面() {
  const 页面 = 状态.历史?.重做();
  if (!页面) {
    提示("没有可重做的了");
    return;
  }
  状态.当前页面 = 页面;
  摆网格(页面);
  安排存页面();
}

function 移除面板(编号) {
  const 资料 = 状态.格子资料.get(编号);
  if (!资料) return;
  状态.正在摆 = true;
  网格.removeWidget(资料.项, true);
  状态.格子资料.delete(编号);
  for (const 会话 of [...状态.会话们]) {
    if (会话.面板.编号 === 编号 && 会话.模式 === "格") 关会话(会话);
  }
  状态.正在摆 = false;
  页面变了();
  提示("已从这页移除；⌘Z 能撤回来");
}

function 加入面板(说明) {
  if (!状态.当前页面 || !网格) return;
  const 编号 = `${状态.当前页面.名字}-${说明.类型}-${Date.now().toString(36)}`;
  const 面板 = {
    编号,
    类型: 说明.类型,
    标题: 说明.名字,
    位置: [1, 1, 说明.默认大小?.宽 ?? 4, 说明.默认大小?.高 ?? 3],
    设置: {},
  };
  状态.正在摆 = true;
  const 项 = 网格.addWidget({
    id: 编号,
    autoPosition: true,
    w: 面板.位置[2],
    h: 面板.位置[3],
    minW: 说明.最小大小?.宽 ?? 2,
    minH: 说明.最小大小?.高 ?? 2,
    content: "",
  });
  状态.正在摆 = false;
  if (!项) {
    提示("放不下了，先把别的面板挪一挪");
    return;
  }
  画格子(项, 面板, 说明);
  页面变了();
  关面板清单();
  提示(`加了「${说明.名字}」`);
}

// ---------- 面板消息 ----------

function 发会话(会话, 数据) {
  try {
    会话.iframe?.contentWindow?.postMessage(数据, "*");
  } catch {
    // 面板还没好或者已经关了。
  }
}

function 找会话(来源) {
  for (const 会话 of 状态.会话们) {
    if (会话.iframe?.contentWindow === 来源) return 会话;
  }
  return null;
}

window.addEventListener("message", (事件) => {
  const 会话 = 找会话(事件.source);
  if (!会话) return;
  const 数据 = 事件.data;
  if (!数据 || typeof 数据 !== "object" || typeof 数据.类型 !== "string") return;

  if (数据.类型 === "叹生面板就绪") {
    会话.已初始化 = true;
    发会话(会话, {
      类型: "叹生面板初始化",
      主题: 状态.当前主题?.变量 ?? {},
      主题名: 状态.当前主题?.名字 ?? "Ribbon",
      深浅: 状态.当前主题?.深浅 ?? "浅",
      设置: 合并设置(会话.面板, 会话.说明),
      说明: 会话.说明,
      当前: {
        板块: 状态.当前页面?.名字 ?? 状态.当前板块,
        面板编号: 会话.面板.编号,
        页面的AI: 状态.当前页面?.AI ?? null,
        主题: 状态.当前主题 ?? null,
        模式: 会话.模式,
        点开参数: 会话.点开参数 ?? {},
      },
    });
    return;
  }

  if (数据.类型 === "叹生面板要") {
    void 答工具(会话, 数据);
    return;
  }

  if (数据.类型 === "叹生面板订阅") {
    const 检查 = 允许工具调用({
      说明: 会话.说明,
      工具: "订阅",
      参数: { 事件: 数据.事件 },
      当前板块: 状态.当前页面?.名字,
      按钮名单: 状态.按钮名单,
    });
    if (!检查.允许) {
      发会话(会话, { 类型: "叹生面板回", 请求编号: 数据.请求编号, 错误: 检查.原因 });
      return;
    }
    会话.订阅.add({ 编号: 数据.请求编号, 事件: 检查.事件, 原名: String(数据.事件 ?? "").trim() });
    发会话(会话, { 类型: "叹生面板回", 请求编号: 数据.请求编号, 结果: { 订阅了: true } });
    return;
  }

  if (数据.类型 === "叹生面板取消订阅") {
    for (const 项 of [...会话.订阅]) {
      if (项.编号 === 数据.请求编号) 会话.订阅.delete(项);
    }
    return;
  }

  if (数据.类型 === "叹生面板小字") {
    更新小字(会话, String(数据.文字 ?? ""));
    return;
  }

  if (数据.类型 === "叹生面板聊一聊") {
    打开问答(String(数据.文字 ?? ""));
    return;
  }

  if (数据.类型 === "叹生面板点开") {
    打开详细(会话.面板, 数据.参数 ?? {});
    return;
  }

  if (数据.类型 === "叹生面板好了") {
    会话.错误 = 记成功(会话.错误);
    if (会话.错误层) 会话.错误层.hidden = true;
    const 详细错误 = 元素.详细层.querySelector(".详细错误");
    if (详细错误) 详细错误.hidden = true;
    return;
  }

  if (数据.类型 === "叹生面板出错") {
    处理面板出错(会话, String(数据.原因 ?? "不知道出了什么错"));
    return;
  }

  if (数据.类型 === "叹生面板日志") {
    发窗口日志(`[面板 ${会话.面板.编号}] ${数据.文字 ?? ""}`);
  }
});

async function 答工具(会话, 数据) {
  const 请求编号 = 数据.请求编号;
  const 工具 = String(数据.工具 ?? "");
  const 参数 = 数据.参数 ?? {};
  try {
    const 检查 = 允许工具调用({
      说明: 会话.说明,
      工具,
      参数,
      当前板块: 状态.当前页面?.名字,
      按钮名单: 状态.按钮名单,
    });
    if (!检查.允许) throw new Error(检查.原因);

    let 结果 = null;
    if (工具 === "读") {
      结果 = await 接口取(String(参数.路径 ?? ""));
    } else if (工具 === "点") {
      结果 = await 发按钮(String(参数.按钮 ?? ""), 参数.参数 ?? {});
    } else if (工具 === "记") {
      const 键 = String(参数.键 ?? "");
      const 表 = 读面板小状态(会话);
      表[键] = 参数.值;
      写面板小状态(会话, 表);
      结果 = { 记好了: true };
    } else if (工具 === "取") {
      const 表 = 读面板小状态(会话);
      结果 = 表[String(参数.键 ?? "")] ?? null;
    } else if (工具 === "标题小字") {
      更新小字(会话, String(参数.文字 ?? ""));
      结果 = { 好了: true };
    } else if (工具 === "点开") {
      打开详细(会话.面板, 参数.参数 ?? 参数);
      结果 = { 好了: true };
    } else if (工具 === "日志") {
      发窗口日志(`[面板 ${会话.面板.编号}] ${参数.文字 ?? ""}`);
      结果 = { 好了: true };
    } else if (工具 === "复制") {
      const 好了 = await 写剪贴板(String(参数.文字 ?? ""));
      if (!好了) throw new Error("剪贴板写不了");
      结果 = { 复制了: true };
    } else {
      throw new Error(`外壳不认识这个工具：${工具}`);
    }
    发会话(会话, { 类型: "叹生面板回", 请求编号, 结果 });
  } catch (错误) {
    发会话(会话, {
      类型: "叹生面板回",
      请求编号,
      错误: 错误?.message ?? String(错误),
    });
  }
}

function 面板状态键(会话) {
  return `叹生.面板.${状态.当前页面?.名字 ?? 状态.当前板块 ?? ""}.${会话.面板.编号}`;
}

function 读面板小状态(会话) {
  try {
    const 内容 = JSON.parse(localStorage.getItem(面板状态键(会话)) ?? "{}");
    return 内容 && typeof 内容 === "object" && !Array.isArray(内容) ? 内容 : {};
  } catch {
    return {};
  }
}

function 写面板小状态(会话, 表) {
  try {
    localStorage.setItem(面板状态键(会话), JSON.stringify(表));
  } catch {
    // 存不上不影响面板继续用。
  }
}

function 更新小字(会话, 文字) {
  const 元素小字 = 会话.小字元素;
  if (!元素小字) return;
  const 越界 =
    window.innerWidth > 768 &&
    会话.模式 === "格" &&
    有越界(会话.面板, 状态.当前页面?.列数 ?? 12, 算行数());
  const 新字 = String(文字 ?? "").trim();
  元素小字.textContent = [越界 ? "位置越界" : "", 新字].filter(Boolean).join("  ");
}

function 处理面板出错(会话, 原因) {
  会话.错误 = 记出错(会话.错误, 原因, 3);
  发窗口日志(
    `面板出错：页面 ${状态.当前页面?.名字 ?? "?"}，面板 ${会话.面板.编号}，${原因}`,
  );
  if (会话.模式 === "格") {
    if (会话.错误字) 会话.错误字.textContent = 错误文字(原因);
    if (会话.错误层) 会话.错误层.hidden = false;
  } else if (状态.详细?.会话 === 会话) {
    const 层 = 元素.详细层.querySelector(".详细错误");
    if (层) {
      层.hidden = false;
      层.querySelector(".面板错误字").textContent = 错误文字(原因);
    }
  }
  更新小字(会话, 会话.错误.小字);
}

function 分发面板事件(事件名, 数据) {
  for (const 会话 of 状态.会话们) {
    for (const 项 of 会话.订阅) {
      if (项.事件 !== 事件名) continue;
      // 发给面板时用它订阅时写的名字，面板那边的订阅表照原名对得上。
      发会话(会话, { 类型: "叹生面板事件", 事件: 项.原名 || 事件名, 数据 });
      break;
    }
  }
}

async function 写剪贴板(文字) {
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(文字);
      return true;
    }
  } catch {
    // 网页没权限，试下面的兜底。
  }
  try {
    const 区 = document.createElement("textarea");
    区.value = 文字;
    区.setAttribute("readonly", "");
    区.style.position = "fixed";
    区.style.opacity = "0";
    document.body.append(区);
    区.select();
    const 好 = document.execCommand("copy");
    区.remove();
    return Boolean(好);
  } catch {
    return false;
  }
}

// ---------- 事件流 ----------

function 开始事件流() {
  if (状态.事件流) 状态.事件流.关();
  const 上次 = Number(sessionStorage.getItem(编号钥匙));
  状态.事件流 = 造事件流({
    地址: `${接口}/事件`,
    源工厂: (网址) => new EventSource(网址),
    事件类型们: ["板块状态", "台账", "页面", "对话", "对话换了", "申请", "待发", "待办", "面板", "重置"],
    初始编号: Number.isFinite(上次) ? 上次 : null,
    存编号: (编号) => sessionStorage.setItem(编号钥匙, String(编号)),
    连上: () => {
      标记连上();
    },
    断开: () => {
      标记断线();
    },
    重拉: () => void 刷新全部(),
    出错: (错误) => 发窗口日志(`事件流出错：${错误?.message ?? 错误}`),
  });

  状态.事件流.订阅("板块状态", () => void 刷新板块());
  状态.事件流.订阅("台账", () => void 刷新板块());
  状态.事件流.订阅("要你处理", () => void 刷新要你处理());
  状态.事件流.订阅("申请", () => void 刷新要你处理());
  状态.事件流.订阅("待发", () => void 刷新要你处理());
  状态.事件流.订阅("待办", () => void 刷新要你处理());
  状态.事件流.订阅("面板", () => void 刷新面板列表());
  状态.事件流.订阅("页面", (数据) => {
    if (Date.now() - 状态.自己刚存 < 2200) return;
    const 说 = 数据?.板块 ?? 数据?.文件夹 ?? "";
    if (!说 || 说 === 状态.当前板块) {
      void 加载当前页面();
      void 刷新板块();
    }
  });
  状态.事件流.订阅("重置", () => void 刷新全部());

  for (const 名 of ["板块状态", "台账", "页面", "对话", "对话换了", "申请", "待发", "待办", "面板", "重置"]) {
    状态.事件流.订阅(名, (数据) => 分发面板事件(名, 数据));
  }
  状态.事件流.开();
}

// ---------- 详细层 / 设置 / 加面板 / 问答 ----------

function 打开详细(面板, 参数 = {}) {
  const 说明 = 状态.面板列表.find((项) => 项.类型 === 面板.类型);
  if (!说明) {
    提示(`这块面板不在了：${面板.类型}`);
    return;
  }
  关详细();
  状态.详细 = { 面板, 参数 };
  元素.详细层.innerHTML = `
    <div class="详细卡">
      <div class="详细标题">
        <span class="详细标题字">${转义(面板.标题 || 说明.名字)}</span>
        <span class="详细小字"></span>
        <button type="button" class="按钮 次按钮 详细关" style="margin-left:auto">收起</button>
      </div>
      <div class="详细身体">
        <iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${转义(面板.标题 || 说明.名字)}"></iframe>
        <div class="面板错误 详细错误" hidden>
          <div class="面板错误字"></div>
          <button type="button" class="按钮 次按钮 详细重试">重试</button>
        </div>
      </div>
    </div>`;
  元素.详细层.hidden = false;
  元素.遮罩.hidden = false;
  requestAnimationFrame(() => 元素.详细层.classList.add("打开"));

  const iframe = 元素.详细层.querySelector("iframe");
  const 会话 = 造会话(iframe, 面板, 说明, "详细", 参数);
  状态.详细.会话 = 会话;
  会话.小字元素 = 元素.详细层.querySelector(".详细小字");
  元素.详细层.querySelector(".详细关").addEventListener("click", 关详细);
  元素.详细层.querySelector(".详细重试").addEventListener("click", () => {
    元素.详细层.querySelector(".详细错误").hidden = true;
    iframe.src = 面板地址(说明, 面板.编号, "详细", Date.now());
  });
  iframe.addEventListener("dblclick", 关详细);
}

function 关详细() {
  if (状态.详细?.会话) 关会话(状态.详细.会话);
  for (const 会话 of [...状态.会话们]) {
    if (会话.模式 === "详细") 关会话(会话);
  }
  状态.详细 = null;
  if (!元素.详细层.hidden) {
    元素.详细层.classList.remove("打开");
    元素.详细层.hidden = true;
    元素.详细层.innerHTML = "";
  }
  元素.遮罩.hidden = true;
}

function 打开设置() {
  关设置();
  关面板清单();
  const 主题总表 = 状态.主题总表 ?? {};
  const 可选 = Array.isArray(主题总表.可选主题) ? 主题总表.可选主题 : ["Ribbon", "Terminal", "Refract"];
  const 当前 = 状态.当前主题;
  const 强调 = 状态.设置.强调色 ?? 当前?.变量?.["--强调"] ?? "#2F625D";
  const 字号 = 状态.设置.字号 ?? parseFloat(当前?.变量?.["--字号"] ?? "13");
  const 疏密 = 状态.设置.疏密 ?? Number(当前?.变量?.["--疏密"] ?? 1);
  const 圆角 = 状态.设置.圆角 ?? parseFloat(当前?.变量?.["--圆角"] ?? "14");
  const 玻璃 = 状态.设置.玻璃 ?? Number(当前?.变量?.["--玻璃"] ?? 0.72);
  const 问题 = 状态.面板问题;
  const 装好的 = 状态.面板列表;

  元素.设置层.innerHTML = `
    <div class="层标题"><h2>设置</h2><button type="button" class="按钮 次按钮 关设置">收起</button></div>
    <div class="设置行"><label for="设主题">主题</label>
      <select id="设主题" class="选择">${可选
        .map((名) => `<option value="${转义(名)}" ${名 === (状态.设置.主题 ?? 当前?.名字) ? "selected" : ""}>${转义(名)}</option>`)
        .join("")}</select>
      <div class="设置说明">Ribbon 暖白、Terminal 磷光绿、Refract 池水蓝。切了马上变。</div>
    </div>
    <div class="设置行"><label for="设深浅">深浅</label>
      <select id="设深浅" class="选择">${["跟随系统", "浅", "深"]
        .map((名) => `<option value="${名}" ${名 === (状态.设置.深浅 ?? "跟随系统") ? "selected" : ""}>${名}</option>`)
        .join("")}</select>
    </div>
    <div class="设置行"><label for="设强调">强调色</label><input id="设强调" type="color" value="${转义(强调)}" /></div>
    <div class="设置行"><label for="设字号">字号 <span id="字号值">${字号}</span>px</label><input id="设字号" type="range" min="${字号最小}" max="${字号最大}" step="${字号步长}" value="${字号}" /></div>
    <div class="设置行"><label for="设疏密">疏密 <span id="疏密值">${疏密}</span></label><input id="设疏密" type="range" min="0.75" max="1.3" step="0.05" value="${疏密}" /></div>
    <div class="设置行"><label for="设圆角">圆角 <span id="圆角值">${圆角}</span>px</label><input id="设圆角" type="range" min="0" max="26" step="1" value="${圆角}" /></div>
    <div class="设置行"><label for="设玻璃">毛玻璃 <span id="玻璃值">${玻璃}</span></label><input id="设玻璃" type="range" min="0" max="1" step="0.05" value="${玻璃}" /></div>
    <div class="设置行"><span></span><div class="开关行"><button type="button" class="按钮 次按钮 恢复默认">恢复默认</button></div></div>
    <div class="分节"><h3>面板（${装好的.length} 块装好，${问题.length} 条没加载）</h3>
      ${装好的.map((项) => `<div class="清单项"><div class="清单项主"><div class="清单项名">${转义(项.名字)} <span class="清单项说明">${转义(项.来源)}</span></div><div class="清单项说明">${转义(项.说明)}</div></div></div>`).join("") || `<div class="清单项说明">还没有面板。把面板文件夹放进 界面/面板/ 就会自己出现。</div>`}
      ${问题.map((项) => `<div class="问题项"><strong>${转义(项.类型)}</strong>：${转义(项.原因)}</div>`).join("")}
      <div class="开关行"><button type="button" class="按钮 次按钮 重新扫面板">重新扫一遍目录</button></div>
    </div>
    <div class="分节"><h3>连接</h3><div class="清单项说明">接口：${转义(接口)}<br />${状态.连上 ? "现在连着" : "现在没连上"}。最后一次连上：${转义(现在文字(状态.最后连上))}</div></div>
  `;
  元素.设置层.hidden = false;
  元素.设置层.querySelector(".关设置").addEventListener("click", 关设置);
  元素.设置层.querySelector("#设主题").addEventListener("change", (事件) => {
     void 改设置({ 主题: 事件.target.value });
  });
  元素.设置层.querySelector("#设深浅").addEventListener("change", (事件) => {
     void 改设置({ 深浅: 事件.target.value });
  });
  元素.设置层.querySelector("#设强调").addEventListener("input", (事件) => {
     void 改设置({ 强调色: 事件.target.value });
  });
  for (const [编号, 键] of [
    ["设字号", "字号"],
    ["设疏密", "疏密"],
    ["设圆角", "圆角"],
    ["设玻璃", "玻璃"],
  ]) {
    元素.设置层.querySelector(`#${编号}`).addEventListener("input", (事件) => {
      const 值 = Number(事件.target.value);
      const 显示 = 元素.设置层.querySelector(`#${编号}值`);
      if (显示) 显示.textContent = String(值);
      void 改设置({ [键]: 值 });
    });
  }
  元素.设置层.querySelector(".恢复默认").addEventListener("click", () => {
    localStorage.removeItem(设置钥匙);
    状态.设置 = 读本机设置();
    void 应用主题().then(() => {
      打开设置();
      提示("已经恢复默认");
    });
  });
  元素.设置层.querySelector(".重新扫面板").addEventListener("click", async () => {
    await 刷新面板列表();
    打开设置();
  });
}

function 关设置() {
  元素.设置层.hidden = true;
  元素.设置层.innerHTML = "";
}

async function 改设置(部分) {
  状态.设置 = { ...状态.设置, ...部分 };
  存本机设置();
  await 应用主题();
}

// ---------- 字号快捷键（cmd 加号 / 减号 / 0） ----------

function 当前字号() {
  const 存着 = 状态.设置.字号;
  if (Number.isFinite(存着)) return 存着;
  const 主题值 = Number.parseFloat(状态.当前主题?.变量?.["--字号"] ?? "");
  return Number.isFinite(主题值) ? 主题值 : 字号默认;
}

// 增量给 null 就是回默认 13px。到头了就停住，只提示一句。
async function 调字号(增量) {
  const 旧值 = 当前字号();
  if (增量 === null) {
    await 改设置({ 字号: 字号默认 });
    刷新字号显示(字号默认);
    提示(`字号 ${字号默认}px`);
    return;
  }
  const 结果 = 调一档(旧值, 增量);
  if (结果.到头) {
    提示(`字号已经是${结果.字号 >= 字号最大 ? "最大" : "最小"} ${结果.字号}px`);
    return;
  }
  await 改设置({ 字号: 结果.字号 });
  刷新字号显示(结果.字号);
  提示(`字号 ${结果.字号}px`);
}

function 刷新字号显示(值) {
  const 滑块 = 元素.设置层.querySelector("#设字号");
  if (滑块) 滑块.value = String(值);
  const 显示 = 元素.设置层.querySelector("#字号值");
  if (显示) 显示.textContent = String(值);
}

function 打开面板清单() {
  关面板清单();
  关设置();
  元素.面板清单.innerHTML = `
    <div class="层标题"><h2>加面板</h2><button type="button" class="按钮 次按钮 关面板清单">收起</button></div>
    <div class="清单项说明">加的是已经装在 界面/面板/ 里的面板；放新文件夹不用重启窗口。</div>
    ${状态.面板列表
      .map(
        (项, 序) => `<div class="清单项"><div class="清单项主"><div class="清单项名">${转义(项.名字)}</div><div class="清单项说明">${转义(项.说明)}</div></div><button type="button" class="按钮 主按钮 加这一块" data-序="${序}">加入</button></div>`,
      )
      .join("") || `<div class="清单项说明">还没有装好的面板。</div>`}
    ${
      状态.面板问题.length
        ? `<div class="分节"><h3>没加载的面板</h3>${状态.面板问题
            .map((项) => `<div class="问题项"><strong>${转义(项.类型)}</strong>：${转义(项.原因)}</div>`)
            .join("")}</div>`
        : ""
    }
  `;
  元素.面板清单.hidden = false;
  元素.面板清单.querySelector(".关面板清单").addEventListener("click", 关面板清单);
  for (const 按钮 of 元素.面板清单.querySelectorAll(".加这一块")) {
    按钮.addEventListener("click", () => {
      const 项 = 状态.面板列表[Number(按钮.dataset.序)];
      if (项) 加入面板(项);
    });
  }
}

function 关面板清单() {
  元素.面板清单.hidden = true;
  元素.面板清单.innerHTML = "";
}

function 打开问答(预填 = "") {
  关问答();
  元素.问答层.innerHTML = `
    <div class="层标题"><h2>给${转义(状态.当前板块 ?? "叹生")}说一句</h2><button type="button" class="按钮 次按钮 关问答">收起</button></div>
    <form class="问答输入行"><input id="问答字" class="输入 问答输入" autocomplete="off" placeholder="说点什么，⌘↩ 发送" /><button type="submit" class="按钮 主按钮">发送</button></form>
  `;
  元素.问答层.hidden = false;
  元素.问答层.querySelector(".关问答").addEventListener("click", 关问答);
  元素.问答层.querySelector("form").addEventListener("submit", (事件) => {
    事件.preventDefault();
    void 发送问答();
  });
  const 输入 = 元素.问答层.querySelector("#问答字");
  if (预填) {
    输入.value = String(预填);
    输入.setSelectionRange(输入.value.length, 输入.value.length);
  }
  输入.focus();
}

function 关问答() {
  元素.问答层.hidden = true;
  元素.问答层.innerHTML = "";
}

async function 发送问答() {
  const 输入 = 元素.问答层.querySelector("#问答字");
  const 文字 = String(输入?.value ?? "").trim();
  if (!文字) return;
  const 板块 = 状态.当前页面?.AI?.板块 ?? 状态.当前板块;
  if (!板块) {
    提示("还没有页面，不知道跟谁说");
    return;
  }
  状态.口子 ??= 造叹生口子({ 接口地址: 接口 });
  try {
    await 状态.口子.发一句(板块, 文字);
    关问答();
    提示(`已发给${板块}`);
  } catch (错误) {
    提示(`没发出去：${错误?.message ?? 错误}`);
  }
}

async function 去要你处理(编号) {
  // 顶栏按钮：不管当前页面有没有「要你处理」面板，都直接弹出完整列表（主人 2026-11-03）。
  const 页面里的 = 状态.当前页面?.面板?.find((项) => 项.类型 === "要你处理");
  const 面板 = 页面里的 ?? { 编号: "顶栏-要你处理", 类型: "要你处理", 标题: "要你处理", 设置: { 板块: "全部" } };
  打开详细(面板, 编号 ? { 编号 } : {});
}

// ---------- 主进程发来的消息 ----------

function 处理主进程消息(数据) {
  if (!数据 || typeof 数据 !== "object") return;
  if (数据.类型 === "切页面") {
    const 板块 = 状态.板块们[Number(数据.序号) - 1];
    if (板块) void 切页面(板块.名字);
    return;
  }
  if (数据.类型 === "问AI") {
    打开问答();
    return;
  }
  if (数据.类型 === "撤销页面") {
    撤销页面();
    return;
  }
  if (数据.类型 === "重做页面") {
    重做页面();
    return;
  }
  if (数据.类型 === "收起") {
    if (状态.详细) 关详细();
    else if (!元素.问答层.hidden) 关问答();
    else if (!元素.设置层.hidden) 关设置();
    else if (!元素.面板清单.hidden) 关面板清单();
    return;
  }
  if (数据.类型 === "发送") {
    if (!元素.问答层.hidden) {
      void 发送问答();
    } else {
      for (const 会话 of 状态.会话们) {
        if (会话.模式 === "详细") 发会话(会话, { 类型: "叹生面板按键", 键: "发送" });
      }
    }
    return;
  }
  if (数据.类型 === "去要你处理") {
    void 去要你处理(数据.编号);
    return;
  }
  if (数据.类型 === "面板列表变了") {
    状态.面板列表 = Array.isArray(数据.数据?.面板) ? 数据.数据.面板 : [];
    状态.面板问题 = Array.isArray(数据.数据?.问题) ? 数据.数据.问题 : [];
    状态.默认页面 =
      数据.数据?.默认页面 && typeof 数据.数据.默认页面 === "object" ? 数据.数据.默认页面 : {};
    if (状态.当前页面) 摆网格(状态.当前页面);
    if (!元素.设置层.hidden) 打开设置();
    提示("面板目录变了，已经重新扫过");
    return;
  }
  if (数据.类型 === "系统深浅变了") {
    系统深 = 数据.深浅 === "深";
    if ((状态.设置.深浅 ?? "跟随系统") === "跟随系统") void 应用主题();
  }
}

// ---------- 演示（截图用） ----------

async function 演示摆好(页面, 深浅, 主题 = "Ribbon") {
  关详细();
  关设置();
  关面板清单();
  关问答();
  document.documentElement.dataset.截图 = "1";
  状态.设置 = { ...状态.设置, 主题, 深浅, 强调色: null, 字号: null, 疏密: null, 圆角: null, 玻璃: null };
  await 应用主题();
  await 切页面(页面);
  await new Promise((解决) => setTimeout(解决, 250));
  return true;
}

window.叹生 = {
  就绪: false,
  演示摆好,
  切页面,
  刷新: () => void 刷新全部(),
  取面板列表: () => 状态.面板列表.map((项) => 项.类型),
  取当前主题: () => 状态.当前主题,
  取当前页面: () => 状态.当前页面,
};

// ---------- 启动 ----------

async function 启动界面() {
  初始化网格();
  显示最后连上();
  // 刚打开还没探到后台时，先给一条淡色的「正在重连」，别一上来就盖「后台没启动」。
  元素.连接层.hidden = true;
  元素.重连条.textContent = 重连文案(状态.重连);
  元素.重连条.hidden = false;

  元素.设置按钮.addEventListener("click", 打开设置);
  元素.加面板按钮.addEventListener("click", 打开面板清单);
  元素.要你处理按钮.addEventListener("click", () => void 去要你处理(null));
  元素.遮罩.addEventListener("click", 关详细);
  元素.详细层.addEventListener("click", (事件) => {
    if (事件.target === 元素.详细层) 关详细();
  });

  document.addEventListener("keydown", (事件) => {
    if (事件.key === "Escape") {
      if (状态.详细) 关详细();
      else if (!元素.问答层.hidden) 关问答();
      else if (!元素.设置层.hidden) 关设置();
      else if (!元素.面板清单.hidden) 关面板清单();
      return;
    }
    // cmd（Windows/Linux 上是 ctrl）加号 / 减号 / 0 调字号，步长 0.5，范围 11~17。
    if (!(事件.metaKey || 事件.ctrlKey) || 事件.altKey) return;
    const 键 = 事件.key;
    if (键 === "+" || 键 === "=") {
      事件.preventDefault();
      void 调字号(字号步长);
    } else if (键 === "-" || 键 === "_") {
      事件.preventDefault();
      void 调字号(-字号步长);
    } else if (键 === "0") {
      事件.preventDefault();
      void 调字号(null);
    }
  });

  document.addEventListener("click", (事件) => {
    if (元素.设置层.hidden) return;
    if (元素.设置层.contains(事件.target) || 元素.设置按钮.contains(事件.target)) return;
    关设置();
  });
  document.addEventListener("click", (事件) => {
    if (元素.面板清单.hidden) return;
    if (元素.面板清单.contains(事件.target) || 元素.加面板按钮.contains(事件.target)) return;
    关面板清单();
  });

  await 应用主题();
  void 探活();
}

void 启动界面();
