// 11c 第一批面板：说明合规、假数据渲染、清理、声明和实际调用对得上、默认页面。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { 项目根 } from "./工具.mjs";
import { 装假页面, 造假工具, 造记录 } from "./面板工具.mjs";
import { 规整说明, 事件名, 路径在声明里 } from "../界面/外壳/核心/面板说明.mjs";
import { 允许工具调用 } from "../界面/外壳/核心/工具检查.mjs";

const 面板根 = path.join(项目根, "界面", "面板");
const 默认页面根 = path.join(面板根, "_默认页面");
const 按钮白名单文件 = path.join(项目根, "插件", "界面接口", "按钮白名单.json");

function 读json(文件) {
  return JSON.parse(fs.readFileSync(文件, "utf8"));
}

function 读按钮名单() {
  const 内容 = 读json(按钮白名单文件);
  return new Set(Object.keys(内容?.按钮 ?? {}));
}

function 面板名单() {
  return fs
    .readdirSync(面板根, { withFileTypes: true })
    .filter((项) => 项.isDirectory() && !项.name.startsWith("_") && !项.name.startsWith("."))
    .map((项) => 项.name)
    .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

function 读说明(类型) {
  const 检查 = 规整说明(类型, 读json(path.join(面板根, 类型, "面板.json")), {
    按钮名单: 读按钮名单(),
  });
  assert.equal(检查.合格, true, `${类型} 的面板.json 不合规：${检查.问题.join("；")}`);
  return 检查.说明;
}

function 读假数据(类型) {
  return 读json(path.join(面板根, 类型, "假数据.json"));
}

const 模块缓存 = new Map();
async function 取模块(类型) {
  if (!模块缓存.has(类型)) {
    const 文件 = path.join(面板根, 类型, "index.js");
    模块缓存.set(类型, await import(pathToFileURL(文件).href));
  }
  return 模块缓存.get(类型);
}

function 等一拍(毫秒 = 5) {
  return new Promise((解决) => setTimeout(解决, 毫秒));
}

async function 渲染一遍({ 类型, 设置 = {}, 模式 = "格", 点开参数 = {}, 当前板块 = "脑壳" }) {
  const 页面 = 装假页面();
  const 记录 = 造记录();
  const 当前 = {
    板块: 当前板块,
    面板编号: `${类型}-测试`,
    页面的AI: { 口子: "叹生", 板块: 当前板块 },
    模式,
    点开参数,
  };
  const { 工具 } = 造假工具({ 假数据: 读假数据(类型), 当前, 记录 });
  try {
    const 模块 = await 取模块(类型);
    const 清理 = await 模块.default(页面.文档.body, 设置, 工具);
    return { 页面, 记录, 清理, 工具, 文档: 页面.文档 };
  } catch (错误) {
    页面.恢复();
    throw 错误;
  }
}

const 变体表 = {
  派活进度: [
    { 模式: "格", 当前板块: "锤子" },
    { 模式: "详细", 当前板块: "锤子", 点开参数: { 编号: "帮手-1" } },
  ],
  对话: [
    { 模式: "格", 当前板块: "锤子" },
    { 模式: "详细", 当前板块: "锤子" },
  ],
  交接: [
    { 模式: "格", 设置: { 板块: "锤子" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 板块: "锤子" }, 当前板块: "脑壳" },
  ],
  要你处理: [
    { 模式: "格", 设置: { 板块: "全部" }, 当前板块: "脑壳" },
    { 模式: "格", 设置: { 板块: "锤子" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 板块: "全部" }, 当前板块: "脑壳", 点开参数: { 编号: "申请-20261103-101500-1234" } },
    { 模式: "详细", 设置: { 板块: "全部" }, 当前板块: "脑壳", 点开参数: { 编号: "副本-11c-第一批面板" } },
  ],
  消息流: [
    { 模式: "格", 设置: { 板块: "全部" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 板块: "全部" }, 当前板块: "脑壳", 点开参数: { 编号: "演示-2" } },
  ],
  台账: [
    { 模式: "格", 设置: { 板块: "全部" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 板块: "全部" }, 当前板块: "脑壳", 点开参数: { 消息编号: "演示-1" } },
  ],
  记忆查看: [
    { 模式: "格", 设置: { 板块: "锤子", 节: "§〇 当前交接" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 板块: "锤子", 节: "§〇 当前交接" }, 当前板块: "脑壳" },
  ],
  宪法查看: [
    { 模式: "格", 设置: { 范围: "总宪法" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 范围: "板块宪法", 板块: "锤子" }, 当前板块: "脑壳" },
  ],
  项目进度: [
    { 模式: "格", 设置: { 板块: "锤子" }, 当前板块: "脑壳" },
    { 模式: "详细", 设置: { 板块: "锤子" }, 当前板块: "脑壳", 点开参数: { 项目: "界面第一批面板" } },
  ],
};

async function 收集改宪法() {
  // 主人在详细层里点「改」→「保存」，要真调到「存宪法」按钮。
  const 跑 = await 渲染一遍({ 类型: "宪法查看", 模式: "详细", 设置: { 范围: "总宪法" }, 当前板块: "脑壳" });
  try {
    await 等一拍(10);
    const 改 = [...跑.文档.body.querySelectorAll("button")].find((节点) => 节点.textContent === "改");
    assert.ok(改, "宪法查看详细层里没有「改」");
    改.click();
    await 等一拍(5);
    const 存 = [...跑.文档.body.querySelectorAll("button")].find((节点) => 节点.textContent === "保存");
    assert.ok(存, "点了「改」没出现「保存」");
    存.click();
    await 等一拍(15);
    const 点 = 跑.记录.点.find((条) => 条.按钮 === "存宪法");
    assert.ok(点, "点了保存，没有真调到「存宪法」");
    assert.equal(点.参数.哪份, "总宪法");
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
  return [{ 记录: 跑.记录, 当前板块: "脑壳" }];
}

async function 收集按钮记录() {
  const 记录们 = [];
  const 要的 = [
    { 按钮: "待发.放行", 编号: "共享/待发/20261103-091500-飞书.md", 参数: { 文件: "共享/待发/20261103-091500-飞书.md" } },
    { 按钮: "待发.撤回", 编号: "共享/待发/20261103-091500-飞书.md", 参数: { 文件: "共享/待发/20261103-091500-飞书.md" } },
    { 按钮: "待办.已处理", 编号: "待办-7f3a9c2d10", 参数: { 编号: "待办-7f3a9c2d10" } },
    { 按钮: "申请.同意", 编号: "申请-20261103-101500-1234", 参数: { 编号: "申请-20261103-101500-1234" } },
    { 按钮: "检查面板", 编号: "待装面板-天气", 参数: { 面板: "天气" } },
  ];
  for (const 项 of 要的) {
    const 跑 = await 渲染一遍({ 类型: "要你处理", 设置: { 板块: "全部" } });
    try {
      const 按钮们 = 跑.文档.body.querySelectorAll(`[data-按钮="${项.按钮}"]`);
      const 按钮 = 按钮们.find((节点) => 节点.dataset.编号 === 项.编号);
      assert.ok(按钮, `找不到按钮：${项.按钮} ${项.编号}`);
      按钮.click();
      await 等一拍(15);
      const 点 = 跑.记录.点.find((条) => 条.按钮 === 项.按钮);
      assert.ok(点, `点了 ${项.按钮}，没有真调到接口`);
      assert.deepEqual(点.参数, 项.参数, `${项.按钮} 的参数不对`);
    } finally {
      跑.清理();
      assert.equal(跑.记录.取消, 跑.记录.订阅.length, `${项.按钮} 之后订阅没清干净`);
      跑.页面.恢复();
    }
    记录们.push({ 记录: 跑.记录, 当前板块: "脑壳" });
  }

  const 拒绝 = await 渲染一遍({
    类型: "要你处理",
    设置: { 板块: "全部" },
    模式: "详细",
    点开参数: { 编号: "申请-20261103-101500-1234", 拒绝: true },
  });
  try {
    const 输入 = 拒绝.文档.body.querySelector('[data-输入="拒绝原因"]');
    assert.ok(输入, "拒绝没有原因输入框");
    输入.value = "先不加，等下一批";
    const 确认 = 拒绝.文档.body.querySelector('[data-按钮="申请.拒绝"]');
    assert.ok(确认, "拒绝没有确认按钮");
    确认.click();
    await 等一拍(15);
    const 点 = 拒绝.记录.点.find((条) => 条.按钮 === "申请.拒绝");
    assert.ok(点, "点了拒绝，没有真调到接口");
    assert.deepEqual(点.参数, {
      编号: "申请-20261103-101500-1234",
      原因: "先不加，等下一批",
    });
  } finally {
    拒绝.清理();
    assert.equal(拒绝.记录.取消, 拒绝.记录.订阅.length, "拒绝之后订阅没清干净");
    拒绝.页面.恢复();
  }
  记录们.push({ 记录: 拒绝.记录, 当前板块: "脑壳" });
  return 记录们;
}

async function 收集对话发送() {
  const 跑 = await 渲染一遍({ 类型: "对话", 当前板块: "锤子" });
  try {
    await 等一拍(10);
    const 输入 = 跑.文档.body.querySelector('[data-输入="对话"]');
    assert.ok(输入, "对话没有输入框");
    输入.value = "你好，锤子";
    const 发送 = 跑.文档.body.querySelector('[data-按钮="发一句话"]');
    assert.ok(发送, "对话没有发送按钮");
    发送.click();
    await 等一拍(15);
    const 点 = 跑.记录.点.find((条) => 条.按钮 === "发一句话");
    assert.ok(点, "点了发送，没有真调到 AI 口子");
    assert.equal(点.参数.板块, "锤子");
    assert.equal(点.参数.文字, "你好，锤子");

    // 换模型：下拉里选一个登录了的，真调到 换模型。
    const 模型 = 跑.文档.body.querySelector('[data-下拉="模型"]');
    assert.ok(模型, "对话没有模型下拉");
    模型.value = "假/假";
    模型.dispatchEvent({ type: "change", target: 模型, preventDefault() {} });
    await 等一拍(15);
    const 换 = 跑.记录.点.find((条) => 条.按钮 === "换模型");
    assert.ok(换, "换了模型，没有真调到接口");
    assert.equal(换.参数.板块, "锤子");
    assert.equal(换.参数.提供方, "假");
    assert.equal(换.参数.型号, "假");

    // 停：真调到 停。
    const 停 = 跑.文档.body.querySelector('[data-按钮="停"]');
    assert.ok(停, "对话没有停止按钮");
    停.click();
    await 等一拍(15);
    assert.ok(跑.记录.点.some((条) => 条.按钮 === "停"), "点了停，没有真调到接口");

    // 附件：选一个文本文件，先存附件，再把路径写进话里。
    const 文件选择 = 跑.文档.body.querySelector('[data-文件="附件"]');
    assert.ok(文件选择, "对话没有附件输入");
    文件选择.files = [
      {
        name: "说明.txt",
        type: "text/plain",
        size: 6,
        arrayBuffer: async () => new TextEncoder().encode("说明").buffer,
      },
    ];
    文件选择.dispatchEvent({ type: "change", target: 文件选择, preventDefault() {} });
    await 等一拍(20);
    输入.value = "看看这个文件";
    发送.click();
    await 等一拍(20);
    const 存 = 跑.记录.点.find((条) => 条.按钮 === "存附件");
    assert.ok(存, "有文件时没有先存附件");
    assert.equal(存.参数.板块, "锤子");
    assert.equal(存.参数.文件名, "说明.txt");
    const 带文件 = 跑.记录.点
      .filter((条) => 条.按钮 === "发一句话")
      .find((条) => String(条.参数.文字 ?? "").includes("主人发来文件："));
    assert.ok(带文件, "文件存好后，话里要写路径");
    assert.match(带文件.参数.文字, /data\/附件\/锤子\//);
    assert.equal(带文件.参数.文字.startsWith("看看这个文件"), true);
  } finally {
    跑.清理();
    assert.equal(跑.记录.取消, 跑.记录.订阅.length, "对话之后订阅没清干净");
    跑.页面.恢复();
  }
  return [{ 记录: 跑.记录, 当前板块: "锤子" }];
}

async function 收集记录(类型) {
  const 结果 = [];
  for (const 变体 of 变体表[类型]) {
    const 跑 = await 渲染一遍({ 类型, ...变体 });
    await 等一拍(10);
    try {
      const 文本 = 跑.文档.body.textContent;
      assert.ok(文本.trim().length > 0, `${类型} ${变体.模式} 渲染出来是空的`);
      assert.doesNotMatch(文本, /读不到|假数据里没有/, `${类型} ${变体.模式} 渲染时读不到假数据：${文本.slice(0, 200)}`);
      assert.ok(跑.记录.小字.length > 0, `${类型} ${变体.模式} 没写标题栏小字`);
    } finally {
      跑.清理();
      assert.equal(
        跑.记录.取消,
        跑.记录.订阅.length,
        `${类型} ${变体.模式} 清理后还有订阅没取消（订阅 ${跑.记录.订阅.length}，取消 ${跑.记录.取消}）`,
      );
      跑.页面.恢复();
    }
    结果.push({ 记录: 跑.记录, 当前板块: 变体.当前板块 ?? "脑壳" });
  }
  if (类型 === "要你处理") 结果.push(...(await 收集按钮记录()));
  if (类型 === "对话") 结果.push(...(await 收集对话发送()));
  if (类型 === "宪法查看") 结果.push(...(await 收集改宪法()));
  return 结果;
}

test("1. 九个面板的说明都合规，文件齐全，代码不写死颜色、不自己起定时器", () => {
  const 名单 = 面板名单();
  assert.deepEqual(
    名单.sort((甲, 乙) => 甲.localeCompare(乙, "zh")),
    ["交接", "对话", "宪法查看", "记忆查看", "消息流", "要你处理", "台账", "项目进度", "派活进度"].sort((甲, 乙) =>
      甲.localeCompare(乙, "zh"),
    ),
  );
  for (const 类型 of 名单) {
    const 说明 = 读说明(类型);
    assert.equal(说明.来源, "内置", `${类型} 的来源要写内置`);
    assert.ok(说明.说明.trim().length > 0, `${类型} 缺说明`);
    assert.ok(fs.existsSync(path.join(面板根, 类型, "index.js")), `${类型} 缺 index.js`);
    assert.ok(fs.existsSync(path.join(面板根, 类型, "假数据.json")), `${类型} 缺假数据.json`);
    if (类型 !== "对话" && 类型 !== "派活进度") {
      assert.ok(
        说明.设置项.some((项) => 项.名 === "板块"),
        `${类型} 的设置项里要有「板块」`,
      );
    } else {
      assert.equal(
        说明.设置项.filter((项) => 项.名 === "板块").length,
        0,
        "对话不写板块设置，要跟着页面的 AI",
      );
    }
    for (const 项 of 说明.设置项) {
      assert.ok(Object.hasOwn(项, "默认"), `${类型} 的设置项「${项.名}」缺默认值`);
    }
    const 代码 = fs.readFileSync(path.join(面板根, 类型, "index.js"), "utf8");
    assert.doesNotMatch(代码, /^\s*import\s/m, `${类型} 不该 import 别的文件，面板要能单独跑`);
    assert.doesNotMatch(代码, /\bsetInterval\s*\(|\bsetTimeout\s*\(/, `${类型} 不该自己起定时器`);
    assert.doesNotMatch(代码, /#[0-9a-fA-F]{3,8}\b/, `${类型} 里写死了颜色，要走主题变量`);
    assert.doesNotMatch(代码, /空闲|在忙/, `${类型} 的状态用词要统一成在干活、闲、等你`);
    assert.doesNotMatch(代码, /·/, `${类型} 的小字不要用点串段`);
    JSON.parse(fs.readFileSync(path.join(面板根, 类型, "假数据.json"), "utf8"));
  }
});

test("2. 每个面板用假数据渲染不报错，清理后没有残留的订阅", async () => {
  for (const 类型 of 面板名单()) {
    const 记录们 = await 收集记录(类型);
    assert.ok(记录们.length >= 1, `${类型} 一个变体都没跑`);
  }
});

test("2b. 对话里标了 演示 / demo 的围栏直接渲染成演示块：好的能看、坏的不白屏、不当代码显示", async () => {
  const 跑 = await 渲染一遍({ 类型: "对话", 模式: "详细", 当前板块: "锤子" });
  try {
    // 假数据里凡标成 演示 / demo 的围栏都该画成演示块；数一遍原文里的围栏，跟画出来的对上。
    const 围栏数 = 读假数据("对话").对话们["锤子"]
      .map((条) => String(条.文字 ?? ""))
      .join("\n")
      .match(/^```(演示|demo)\s*$/gm)?.length ?? 0;
    const 演示块们 = 跑.文档.body.querySelectorAll(".对-演示");
    assert.equal(演示块们.length, 围栏数, `假数据里 ${围栏数} 块演示，实际画出来 ${演示块们.length} 块`);
    const 好 = 演示块们.find((块) => 块.dataset.演示 === "块");
    const 坏 = 演示块们.find((块) => 块.dataset.演示 === "坏");
    assert.ok(好, "好的那块没渲染成演示块");
    assert.ok(坏, "坏的那块没显示占位");
    assert.match(好.textContent, /① 应用/, "好的那块里要把四步都塞进来");
    assert.match(好.textContent, /④ 回复/);
    const 好内容 = 好.querySelector(".对-演示内容");
    assert.ok(好内容, "演示块里要有个装内容的容器");
    assert.match(好内容.innerHTML, /@keyframes/, "演示里的 CSS 要真塞进去");
    assert.match(好内容.innerHTML, /animation-delay/, "四步依次亮靠 animation-delay");
    assert.match(坏.textContent, /演示块没渲染出来/);
    assert.equal(坏.childNodes.length, 1, "坏的那块只该剩一个占位");
    const 全文 = 跑.文档.body.textContent;
    assert.match(全文, /上面那块坏了，这句照样看得见。/, "一块坏了不能连累其它消息");
    assert.doesNotMatch(全文, /```/, "围栏不该原样漏出来");
    for (const 代码 of 跑.文档.body.querySelectorAll(".对-代码")) {
      assert.doesNotMatch(代码.textContent, /演-飞书/, "演示块不该按代码显示");
    }
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});

test("2d. 演示块里的脚本真跑得起来：跑坏了只标这一块，不往外炸、不影响别的消息", async () => {
  const 模块 = await 取模块("对话");
  assert.equal(typeof 模块.跑演示脚本, "function", "演示块要有个能跑的脚本执行器");
  const 页面 = 装假页面();
  const 原窗口 = globalThis.window;
  try {
    // 假页面没有浏览器那套，这里补一个标记让脚本执行器认为「在浏览器里」，好直接验执行和隔离。
    globalThis.window = { ...原窗口, HTMLScriptElement: function HTMLScriptElement() {} };
    const 框 = 页面.文档.createElement("div");
    const 好 = 页面.文档.createElement("script");
    好.textContent = "块.dataset.跑过 = '是'";
    const 坏 = 页面.文档.createElement("script");
    坏.textContent = "throw new Error('炸了')";
    框.querySelectorAll = () => [好, 坏];

    模块.跑演示脚本(框);

    assert.equal(框.dataset.跑过, "是", "好脚本要真执行，改到这块的容器上");
    assert.match(框.textContent, /这块里的脚本出错了：炸了/, "坏脚本要在这块底下留一行提示");
    assert.equal(
      框.childNodes.filter((子) => 子.className === "对-演示错").length,
      1,
      "坏的那块只该留一条提示",
    );
  } finally {
    globalThis.window = 原窗口;
    页面.恢复();
  }
});

test("2e. 假页面（不是真浏览器）里不跑脚本：画面照画，别把测试带崩", async () => {
  const 模块 = await 取模块("对话");
  assert.equal(typeof 模块.跑演示脚本, "function", "执行器要在");
  const 页面 = 装假页面();
  try {
    const 框 = 页面.文档.createElement("div");
    const 脚本 = 页面.文档.createElement("script");
    脚本.textContent = "throw new Error('不该跑到这')";
    框.querySelectorAll = () => [脚本];
    模块.跑演示脚本(框);
    assert.equal(
      框.childNodes.filter((子) => 子.className === "对-演示错").length,
      0,
      "假页面里不该执行脚本",
    );
  } finally {
    页面.恢复();
  }
});

test("2c. 演示块尺寸自适应：宽度跟着气泡、宽了能滚、里面的图不超宽（窄屏 390 不溢出）", () => {
  const 代码 = fs.readFileSync(path.join(面板根, "对话", "index.js"), "utf8");
  const 演示样式 = /\.对-演示\s*\{([^}]*)\}/.exec(代码)?.[1] ?? "";
  assert.match(演示样式, /max-width:\s*100%/, "演示块最宽不超气泡");
  assert.match(演示样式, /overflow:\s*auto/, "内容宽了要能滚，不许撑破面板");
  assert.match(代码, /\.对-演示内容 svg[^}]*max-width:\s*100%/, "里面的 SVG 不能超宽");
  assert.match(代码, /\.对-演示内容 img[^}]*max-width:\s*100%/, "里面的图片不能超宽");
});

test("2f. 演示样例跟 0058 是同一套底子：颜色只走主题变量，圆角/间距/底色照飞书四步那张卡", () => {
  const 假 = 读假数据("对话");
  const 演示文本 = 假.对话们["锤子"].flatMap((条) =>
    [...String(条.文字 ?? "").matchAll(/```(?:演示|demo)\n([\s\S]*?)```/g)].map((项) => 项[1]),
  );
  assert.ok(演示文本.length >= 4, `假数据里的演示块只找到 ${演示文本.length} 块`);
  for (const 全文 of 演示文本) {
    // 只看样式部分：脚本里给 canvas 备的颜色兜底不算写死样式。
    const 文本 = 全文.replace(/<script>[\s\S]*?<\/script>/g, "");
    assert.doesNotMatch(文本, /#[0-9a-fA-F]{3,8}\b/, "演示的样式里别写死颜色，颜色走主题变量");
    assert.doesNotMatch(文本, /\brgba?\(/, "演示的样式里别写死 rgb 颜色");
    for (const 匹配 of 文本.matchAll(/border-radius:\s*([^;}]+)/g)) {
      const 值 = 匹配[1].trim();
      assert.ok(
        值 === "calc(var(--圆角) * 0.5)" || 值 === "var(--按钮圆角)",
        `演示里的圆角要跟 0058 同一档（圆角*0.5 或 按钮圆角），现在写的是 ${值}`,
      );
    }
  }
  // 0058「飞书四步」那张卡的一整套数值，第二档的卡片照抄；两版并排看，这几样差一点就看得出来。
  const 四步卡 = 演示文本.find((文本) => 文本.includes("演-步")) ?? "";
  const 能点卡 = 演示文本.find((文本) => 文本.includes("演-格")) ?? "";
  assert.ok(四步卡 && 能点卡, "假数据里要留着 0058 那张卡，也要有 0059 的能点卡");
  for (const 一条 of [
    "flex: 1 1 130px",
    "padding: 7px 9px",
    "border: 1px solid var(--线)",
    "background: color-mix(in srgb, var(--字) 3%, transparent)",
    "font-size: calc(var(--字号) * 0.78)",
  ]) {
    assert.ok(四步卡.includes(一条), `0058 那张卡里没有「${一条}」，先把基准还原对`);
    assert.ok(能点卡.includes(一条), `0059 的卡片跟 0058 不是一套，缺「${一条}」`);
  }
});

test("3. 面板说明只声明真用到的东西：实际调用都在说明里，声明的也都真用过", async () => {
  const 按钮名单 = 读按钮名单();
  for (const 类型 of 面板名单()) {
    const 说明 = 读说明(类型);
    const 记录们 = await 收集记录(类型);

    for (const { 记录, 当前板块 } of 记录们) {
      for (const 路径 of 记录.读) {
        const 检查 = 允许工具调用({
          说明,
          工具: "读",
          参数: { 路径 },
          当前板块,
          按钮名单,
        });
        assert.equal(检查.允许, true, `${类型} 读了没声明的路径：${路径}（${检查.原因}）`);
      }
      for (const 点 of 记录.点) {
        const 检查 = 允许工具调用({
          说明,
          工具: "点",
          参数: { 按钮: 点.按钮 },
          当前板块,
          按钮名单,
        });
        assert.equal(检查.允许, true, `${类型} 点了没声明的按钮：${点.按钮}（${检查.原因}）`);
      }
      for (const 事件 of 记录.订阅) {
        const 检查 = 允许工具调用({
          说明,
          工具: "订阅",
          参数: { 事件 },
          当前板块,
          按钮名单,
        });
        assert.equal(检查.允许, true, `${类型} 订阅了没声明的事件：${事件}（${检查.原因}）`);
      }
    }

    for (const 声明 of 说明.读) {
      const 用过 = 记录们.some(({ 记录, 当前板块 }) =>
        记录.读.some((实际) => 路径在声明里(实际, 声明, 当前板块)),
      );
      assert.ok(用过, `${类型} 声明了读但没真读：${声明}`);
    }
    for (const 声明 of 说明.按钮) {
      const 用过 = 记录们.some(({ 记录 }) => 记录.点.some((点) => 点.按钮 === 声明));
      assert.ok(用过, `${类型} 声明了按钮但没真点：${声明}`);
    }
    for (const 声明 of 说明.订阅) {
      const 用过 = 记录们.some(({ 记录 }) =>
        记录.订阅.some((实际) => 事件名(实际) === 事件名(声明)),
      );
      assert.ok(用过, `${类型} 声明了订阅但没真订阅：${声明}`);
    }
  }
});

test("4. 要你处理点放行，真调到 待发.放行，带对了文件", async () => {
  const 跑 = await 渲染一遍({ 类型: "要你处理", 设置: { 板块: "全部" } });
  try {
    const 按钮们 = 跑.文档.body.querySelectorAll('[data-按钮="待发.放行"]');
    const 按钮 = 按钮们.find(
      (节点) => 节点.dataset.编号 === "共享/待发/20261103-091500-飞书.md",
    );
    assert.ok(按钮, "第一条待发没有放行按钮");
    按钮.click();
    await 等一拍(15);
    const 点 = 跑.记录.点.find((条) => 条.按钮 === "待发.放行");
    assert.ok(点, "点了放行，没有真调到接口");
    assert.deepEqual(点.参数, { 文件: "共享/待发/20261103-091500-飞书.md" });
    assert.ok(
      !跑.记录.点开.some((项) => 项.编号 === "共享/待发/20261103-091500-飞书.md"),
      "点动作按钮不该顺带打开详情",
    );
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});

test("5. 对话跟着页面的 AI，不跟着面板设置", async () => {
  const 跑 = await 渲染一遍({
    类型: "对话",
    当前板块: "脑壳",
    设置: { 板块: "不该用这个" },
  });
  try {
    await 等一拍(10);
    assert.ok(
      跑.记录.读.some((路径) => decodeURIComponent(路径).startsWith("/对话/脑壳")),
      `对话没有跟页面 AI 读：${JSON.stringify(跑.记录.读)}`,
    );
    const 输入 = 跑.文档.body.querySelector('[data-输入="对话"]');
    输入.value = "说一句";
    跑.文档.body.querySelector('[data-按钮="发一句话"]').click();
    await 等一拍(15);
    const 点 = 跑.记录.点.find((条) => 条.按钮 === "发一句话");
    assert.equal(点.参数.板块, "脑壳");
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});

test("6. 要你处理按板块筛：锤子的申请留下，别的板块的申请不出现", async () => {
  const 全部 = await 渲染一遍({ 类型: "要你处理", 设置: { 板块: "全部" } });
  try {
    assert.match(全部.文档.body.textContent, /锤子　改页面/);
    assert.match(全部.文档.body.textContent, /复盘　装面板/);
  } finally {
    全部.清理();
    全部.页面.恢复();
  }
  const 锤子 = await 渲染一遍({ 类型: "要你处理", 设置: { 板块: "锤子" } });
  try {
    assert.match(锤子.文档.body.textContent, /锤子　改页面/);
    assert.doesNotMatch(锤子.文档.body.textContent, /复盘　装面板/);
    assert.match(锤子.文档.body.textContent, /飞书/, "待发是全局的，筛板块也要显示");
  } finally {
    锤子.清理();
    锤子.页面.恢复();
  }
});

test("8. 订阅放在第一次读之后，避开外壳读请求和订阅回执的编号撞车", async () => {
  for (const 类型 of 面板名单()) {
    if (读说明(类型).订阅.length === 0) continue;
    const 跑 = await 渲染一遍({ 类型, ...变体表[类型][0] });
    await 等一拍(10);
    try {
      const 第一读 = 跑.记录.顺序.findIndex((项) => 项.类型 === "读");
      const 第一订阅 = 跑.记录.顺序.findIndex((项) => 项.类型 === "订阅");
      assert.ok(第一读 >= 0, `${类型} 一次都没读`);
      assert.ok(第一订阅 >= 0, `${类型} 一次都没订阅`);
      assert.ok(
        第一订阅 > 第一读,
        `${类型} 先订阅再读；外壳的订阅回执会把正在等的读请求顶掉，读会拿到 {订阅了:true}`,
      );
    } finally {
      跑.清理();
      跑.页面.恢复();
    }
  }
});

test("7. 四个默认页面：位置不越界、编号不重、类型都在、设置项都声明过", () => {
  const 文件们 = fs
    .readdirSync(默认页面根)
    .filter((名) => 名.endsWith(".json"))
    .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
  assert.deepEqual(文件们, ["脑壳.json", "复盘.json", "版本之子.json", "锤子.json"].sort((甲, 乙) =>
    甲.localeCompare(乙, "zh"),
  ));

  const 所有类型 = new Set(面板名单());
  const 页面们 = new Map();
  for (const 文件 of 文件们) {
    const 页面 = 读json(path.join(默认页面根, 文件));
    const 名字 = path.basename(文件, ".json");
    页面们.set(名字, 页面);
    assert.equal(页面.名字, 名字);
    assert.equal(页面.AI?.口子, "叹生");
    assert.equal(页面.AI?.板块, 名字);
    assert.equal(页面.列数, 24);
    assert.ok(Array.isArray(页面.面板) && 页面.面板.length > 0, `${名字} 页面没有面板`);
    const 编号们 = new Set();
    for (const 面板 of 页面.面板) {
      assert.ok(!编号们.has(面板.编号), `${名字} 页面编号重了：${面板.编号}`);
      编号们.add(面板.编号);
      assert.ok(所有类型.has(面板.类型), `${名字} 页面用了不存在的面板类型：${面板.类型}`);
      const [列, 行, 宽, 高] = 面板.位置 ?? [];
      for (const [值, 名] of [
        [列, "列"],
        [行, "行"],
        [宽, "宽"],
        [高, "高"],
      ]) {
        assert.ok(Number.isInteger(值) && 值 > 0, `${名字} ${面板.编号} 的${名}不是正整数`);
      }
      assert.ok(列 + 宽 - 1 <= 页面.列数, `${名字} ${面板.编号} 横向越界`);
      assert.ok(行 + 高 - 1 <= 16, `${名字} ${面板.编号} 纵向越界`);
      assert.doesNotMatch(String(面板.标题 ?? ""), /·|^待发：|^申请/, `${名字} ${面板.编号} 标题不符合 11b 返工后的口径`);
      const 说明 = 读说明(面板.类型);
      assert.ok(
        宽 >= (说明.最小大小?.宽 ?? 1) && 高 >= (说明.最小大小?.高 ?? 1),
        `${名字} ${面板.编号} 比最小大小还小`,
      );
      for (const 键 of Object.keys(面板.设置 ?? {})) {
        assert.ok(
          说明.设置项.some((项) => 项.名 === 键),
          `${名字} ${面板.编号} 设了没声明的设置项：${键}`,
        );
      }
    }
  }

  const 脑壳 = 页面们.get("脑壳");
  const 类型们 = 脑壳.面板.map((面板) => 面板.类型);
  assert.equal(类型们.filter((类型) => 类型 === "要你处理").length, 1);
  assert.equal(类型们.filter((类型) => 类型 === "消息流").length, 1);
  assert.equal(类型们.filter((类型) => 类型 === "台账").length, 1);
  assert.equal(类型们.filter((类型) => 类型 === "交接").length, 4);
  for (const 名字 of ["脑壳", "锤子", "版本之子", "复盘"]) {
    const 页面 = 页面们.get(名字);
    const 对话 = 页面.面板.find((面板) => 面板.类型 === "对话");
    assert.ok(对话, `${名字} 页面要有对话`);
    assert.ok(对话.位置[0] <= 6, `${名字} 页面的对话要在左边`);
    const 面积 = (面板) => 面板.位置[2] * 面板.位置[3];
    assert.equal(
      面积(对话),
      Math.max(...页面.面板.map(面积)),
      `${名字} 页面的对话要是最大的一块`,
    );
  }
});

test("9. 台账一行按 谁、类型标签、事由 排，三样分开有间距", async () => {
  for (const 设置 of [{ 板块: "全部" }, { 板块: "锤子" }]) {
    const 跑 = await 渲染一遍({ 类型: "台账", 设置 });
    try {
      const 行们 = 跑.文档.body.querySelectorAll(".台-债");
      assert.ok(行们.length > 0, `台账 ${设置.板块} 一行都没画`);
      for (const 行 of 行们.slice(0, 3)) {
        assert.deepEqual(
          行.children.slice(0, 3).map((节点) => 节点.className),
          ["台-谁", "台-签", "台-说"],
          `台账 ${设置.板块} 的行顺序不对：${行.textContent}`,
        );
        assert.ok(行.children[0].textContent.trim(), "台账行缺「谁」");
        assert.ok(行.children[1].textContent.trim(), "台账行缺类型标签");
        assert.ok(行.children[2].textContent.trim(), "台账行缺事由");
      }
    } finally {
      跑.清理();
      跑.页面.恢复();
    }
  }
  const 代码 = fs.readFileSync(path.join(面板根, "台账", "index.js"), "utf8");
  assert.match(代码, /\.台-债\s*\{[^}]*gap:/, "台账的行要有间距");
  assert.match(代码, /\.台-说\s*\{[^}]*var\(--字-更淡\)/, "台账的事由要用淡色字");
});

test("10. 对话：Markdown 排出来、HTML 当文字、思考默认收起、复制真调到外壳", async () => {
  const 跑 = await 渲染一遍({ 类型: "对话", 当前板块: "锤子", 模式: "详细" });
  try {
    await 等一拍(20);
    const 文字 = 跑.文档.body.textContent;
    assert.match(文字, /已经把清单整理好了/);
    assert.match(文字, /结论/);
    assert.match(文字, /第一个/);
    assert.ok(跑.文档.body.querySelector("table"), "Markdown 表格没画出来");
    assert.ok(跑.文档.body.querySelector("pre"), "代码块没画出来");
    assert.equal(跑.文档.body.querySelector("script"), null, "回答里的 <script> 不该变成真元素");
    assert.match(文字, /<script>alert/, "回答里的 HTML 要原样当文字显示");

    const 开关 = 跑.文档.body.querySelector('[data-思考="开关"]');
    assert.ok(开关, "有思考的回答没有「想了」开关");
    assert.match(开关.textContent, /想了 8 秒/);
    const 思考内容 = 跑.文档.body.querySelector(".对-思考内容");
    assert.ok(思考内容, "思考内容没画出来");
    assert.equal(思考内容.hidden, true, "思考默认要收起");
    开关.click();
    assert.equal(思考内容.hidden, false, "点开要能看思考");

    const 回答复制 = 跑.文档.body.querySelector('[data-复制="回答"]');
    assert.ok(回答复制, "回答没有复制按钮");
    回答复制.click();
    await 等一拍(15);
    assert.ok(跑.记录.复制.length >= 1, "点复制没调到 工具.复制");
    assert.match(跑.记录.复制[0], /清单/);
    assert.equal(回答复制.textContent, "已复制");

    const 代码复制 = 跑.文档.body.querySelector('[data-复制="代码"]');
    assert.ok(代码复制, "代码块没有复制按钮");
    代码复制.click();
    await 等一拍(15);
    assert.ok(
      跑.记录.复制.some((条) => 条.includes("console.log")),
      "代码块复制没把代码交给外壳",
    );
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});

test("11. 对话打开时先拉最近 50 条历史，再订阅；事件流补回来不重复", async () => {
  const 跑 = await 渲染一遍({ 类型: "对话", 当前板块: "锤子", 模式: "详细" });
  try {
    await 等一拍(20);
    const 规范 = (路径) => decodeURIComponent(String(路径));
    const 历史读 = 跑.记录.顺序.findIndex(
      (项) =>
        项.类型 === "读" &&
        规范(项.值).startsWith("/对话/锤子") &&
        规范(项.值).includes("条数=50"),
    );
    const 第一订阅 = 跑.记录.顺序.findIndex((项) => 项.类型 === "订阅");
    assert.ok(历史读 >= 0, "对话打开时没有先读最近 50 条历史");
    assert.ok(第一订阅 >= 0, "对话打开时没有订阅事件流");
    assert.ok(历史读 < 第一订阅, "历史要在订阅事件流之前读");

    const 首条 = 读假数据("对话").对话们.锤子[0].文字.trim();
    const 气泡们 = 跑.文档.body.querySelectorAll(".对-气泡");
    assert.equal(
      气泡们.filter((节点) => 节点.textContent.trim() === 首条).length,
      1,
      "历史被事件流补回来时重复插了一条",
    );
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});

test("12. 输入法拼写中按回车不发，只把字上屏；上屏后再回车才发", async () => {
  const 跑 = await 渲染一遍({ 类型: "对话", 当前板块: "锤子" });
  try {
    await 等一拍(10);
    const 输入 = 跑.文档.body.querySelector('[data-输入="对话"]');
    assert.ok(输入, "对话没有输入框");
    输入.value = "拼音还没上屏";

    const 回车 = (额外) =>
      输入.dispatchEvent({
        type: "keydown",
        key: "Enter",
        ...额外,
        preventDefault() {},
      });

    // 输入法拼写中：回车只上屏，不许发。
    回车({ isComposing: true });
    回车({ keyCode: 229 });
    await 等一拍(10);
    assert.equal(
      跑.记录.点.filter((条) => 条.按钮 === "发一句话").length,
      0,
      "拼写中按回车不该发出去",
    );

    // 上屏以后正常回车：要发。
    回车({});
    await 等一拍(15);
    const 点 = 跑.记录.点.filter((条) => 条.按钮 === "发一句话");
    assert.equal(点.length, 1, "上屏后回车应该发出去");
    assert.equal(点[0].参数.文字, "拼音还没上屏");
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});

test("13. 对话输入框是多行的：Enter 发送、Shift+Enter 只换行、清空后缩回一行", async () => {
  const 跑 = await 渲染一遍({ 类型: "对话", 当前板块: "锤子" });
  try {
    await 等一拍(10);
    const 输入 = 跑.文档.body.querySelector('[data-输入="对话"]');
    assert.ok(输入, "对话没有输入框");
    assert.equal(输入.tagName, "TEXTAREA", "输入框要换成多行的 textarea");
    assert.equal(输入.getAttribute("rows"), "1", "默认要一行高");

    const 发了几次 = () => 跑.记录.点.filter((条) => 条.按钮 === "发一句话").length;
    const 回车 = (额外 = {}) => {
      let 拦了 = false;
      输入.dispatchEvent({
        type: "keydown",
        target: 输入,
        preventDefault() {
          拦了 = true;
        },
        ...额外,
      });
      return 拦了;
    };

    // Shift+Enter：只换行，不发送，也不拦浏览器插换行。
    输入.value = "第一行";
    const 拦了 = 回车({ key: "Enter", shiftKey: true });
    await 等一拍(15);
    assert.equal(发了几次(), 0, "Shift+Enter 不该发送");
    assert.equal(输入.value, "第一行", "Shift+Enter 不该把输入框清掉");
    assert.equal(拦了, false, "Shift+Enter 要留给浏览器换行，不能拦默认行为");

    // 单独 Enter：发送。
    输入.value = "单独回车发出去";
    回车({ key: "Enter" });
    await 等一拍(15);
    assert.equal(发了几次(), 1, "单独 Enter 要发送");
    assert.equal(跑.记录.点.find((条) => 条.按钮 === "发一句话").参数.文字, "单独回车发出去");

    // 输入法拼写中：一律不发。
    输入.value = "拼音还没上屏";
    回车({ key: "Enter", isComposing: true });
    回车({ key: "Enter", keyCode: 229 });
    await 等一拍(15);
    assert.equal(发了几次(), 1, "拼写中按回车不该发送");

    // 长高：内容多了按 scrollHeight 长；清空后缩回一行。
    输入.scrollHeight = 120;
    输入.value = "行\n".repeat(6);
    输入.dispatchEvent({ type: "input", target: 输入 });
    assert.equal(输入.style.height, "120px", "内容多了输入框要自己长高");
    输入.scrollHeight = 24;
    输入.value = "";
    输入.dispatchEvent({ type: "input", target: 输入 });
    const 清空后 = Number(String(输入.style.height).replace("px", ""));
    assert.ok(清空后 <= 24, `清空后要缩回一行，实际高度是 ${输入.style.height}`);
  } finally {
    跑.清理();
    跑.页面.恢复();
  }
});
