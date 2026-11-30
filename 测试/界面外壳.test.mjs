// 11b 外壳验收：页面配置、面板说明、工具白名单、错误隔离、事件流重连、热加面板。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { 项目根 } from "./工具.mjs";
import {
  固定可读路径 as 外壳可读路径,
} from "../界面/外壳/核心/面板说明.mjs";
import { 固定可读路径 as 申请可读路径 } from "../插件/申请/面板检查.mjs";
import {
  造历史,
  规整页面,
  成网格节点,
  成页面面板,
} from "../界面/外壳/核心/页面配置.mjs";
import {
  规整说明,
  路径在声明里,
  事件名,
} from "../界面/外壳/核心/面板说明.mjs";
import { 允许工具调用 } from "../界面/外壳/核心/工具检查.mjs";
import { 造格子状态, 记出错, 记成功, 错误文字 } from "../界面/外壳/核心/错误.mjs";
import { 造事件流 } from "../界面/外壳/核心/事件流.mjs";
import {
  造重连状态,
  记失败 as 记重连失败,
  记成功 as 记重连成功,
  算退避毫秒,
  重连模式,
  重连文案,
  重连设置,
  没启动文案,
} from "../界面/外壳/核心/重连.mjs";
import { 排板块, 排序板块, 算状态, 欠回执数, 算新增要你处理 } from "../界面/外壳/核心/状态.mjs";
import { 扫面板, 造面板扫描器, 读默认页面 } from "../界面/窗口/面板扫描.mjs";
import { 造叹生口子 } from "../界面/外壳/口子/叹生.js";

function 临时目录(前缀 = "叹生界面测试-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), 前缀));
}

function 写文件(文件, 内容) {
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 写面板(根, 类型, 说明, 入口代码 = "export default function 渲染() { return () => {}; }\n") {
  const 目录 = path.join(根, 类型);
  fs.mkdirSync(目录, { recursive: true });
  fs.writeFileSync(
    path.join(目录, "面板.json"),
    JSON.stringify({ 名字: 类型, 入口: "index.js", 读: [], 按钮: [], 订阅: [], ...说明 }, null, 2),
    "utf8",
  );
  fs.writeFileSync(path.join(目录, "index.js"), 入口代码, "utf8");
  return 目录;
}

test("1. 页面配置存了再读位置一样，撤销能回上一步", () => {
  const 初始 = 规整页面("锤子", {});
  assert.equal(初始.名字, "锤子");
  assert.ok(初始.面板.length >= 3, "默认摆法要有几块面板");

  const 改过 = JSON.parse(JSON.stringify(初始));
  改过.面板[0].位置 = [2, 2, 6, 5];
  改过.面板[1].位置 = [9, 1, 4, 4];

  const 存下来的文本 = JSON.stringify(改过);
  const 再读 = 规整页面("锤子", JSON.parse(存下来的文本));
  assert.deepEqual(再读.面板[0].位置, [2, 2, 6, 5], "存了再读位置要一样");
  assert.deepEqual(再读.面板[1].位置, [9, 1, 4, 4]);

  const 历史 = 造历史(初始);
  assert.equal(历史.记(改过), true);
  assert.deepEqual(历史.撤销(), 初始, "撤销要回到改之前");
  assert.deepEqual(历史.重做(), 改过, "重做要回到改之后");
});

test("2. gridstack 坐标是 0 开始，页面配置是 1 开始，来回换不变", () => {
  const 面板 = { 编号: "锤子-对话", 类型: "对话", 标题: "和锤子说", 位置: [3, 4, 5, 6], 设置: { 板块: "锤子" } };
  const 节点 = 成网格节点(面板);
  assert.deepEqual([节点.x, 节点.y, 节点.w, 节点.h], [2, 3, 5, 6]);
  assert.deepEqual(成页面面板(节点).位置, [3, 4, 5, 6]);
});

test("3. 面板说明：白名单外的按钮、越权读、不认识的事件都不加载并写原因", () => {
  const 按钮名单 = new Set(["发一句话", "待发.放行"]);

  const 正常 = 规整说明(
    "测试",
    {
      名字: "测试",
      入口: "index.js",
      点开: "详细.js",
      读: ["/板块", "/文件?路径=板块/{板块}/记忆/私有记忆.md"],
      按钮: ["发一句话"],
      订阅: ["对话里新的一句"],
      默认大小: { 宽: 4, 高: 3 },
      设置项: [{ 名: "板块", 类型: "板块名", 默认: "本页面" }],
    },
    { 按钮名单 },
  );
  assert.equal(正常.合格, true, JSON.stringify(正常.问题));

  const 坏按钮 = 规整说明(
    "测试",
    { 名字: "测试", 入口: "index.js", 按钮: ["删库"], 读: [] },
    { 按钮名单 },
  );
  assert.equal(坏按钮.合格, false);
  assert.ok(坏按钮.问题.some((项) => 项.includes("不在接口白名单")));

  const 坏读 = 规整说明(
    "测试",
    { 名字: "测试", 入口: "index.js", 读: ["/文件?路径=config/本机.json"], 按钮: [] },
    { 按钮名单 },
  );
  assert.equal(坏读.合格, false);
  assert.ok(坏读.问题.some((项) => 项.includes("不合规的路径")));

  const 坏订阅 = 规整说明(
    "测试",
    { 名字: "测试", 入口: "index.js", 读: [], 订阅: ["不存在的事件"], 按钮: [] },
    { 按钮名单 },
  );
  assert.equal(坏订阅.合格, false);
  assert.ok(坏订阅.问题.some((项) => 项.includes("不认识的事件")));

  const 坏入口 = 规整说明(
    "测试",
    { 名字: "测试", 入口: "../跑到外面.js", 读: [], 按钮: [] },
    { 按钮名单 },
  );
  assert.equal(坏入口.合格, false);
  assert.ok(坏入口.问题.some((项) => 项.includes("入口")));

  assert.equal(事件名("对话里新的一句"), "对话");
  assert.equal(事件名("板块忙闲"), "板块状态");
});

test("4. 外壳检查工具：没声明过的读和按钮一律拒，声明过才放行", () => {
  const 说明 = {
    读: ["/板块", "/文件?路径=板块/{板块}/记忆/私有记忆.md"],
    按钮: ["发一句话"],
    订阅: ["对话里新的一句"],
  };
  const 按钮名单 = new Set(["发一句话"]);

  assert.equal(
    允许工具调用({ 说明, 工具: "读", 参数: { 路径: "/板块" }, 当前板块: "锤子", 按钮名单 }).允许,
    true,
  );
  assert.equal(
    允许工具调用({
      说明,
      工具: "读",
      参数: { 路径: "/文件?路径=板块/锤子/记忆/私有记忆.md" },
      当前板块: "锤子",
      按钮名单,
    }).允许,
    true,
  );
  const 越权 = 允许工具调用({
    说明,
    工具: "读",
    参数: { 路径: "/文件?路径=config/本机.json" },
    当前板块: "锤子",
    按钮名单,
  });
  assert.equal(越权.允许, false);
  assert.match(越权.原因, /没在说明里声明/);

  assert.equal(
    允许工具调用({ 说明, 工具: "点", 参数: { 按钮: "发一句话" }, 当前板块: "锤子", 按钮名单 }).允许,
    true,
  );
  assert.equal(
    允许工具调用({ 说明, 工具: "点", 参数: { 按钮: "待发.放行" }, 当前板块: "锤子", 按钮名单 }).允许,
    false,
  );
  assert.equal(
    允许工具调用({ 说明, 工具: "订阅", 参数: { 事件: "对话里新的一句" }, 当前板块: "锤子", 按钮名单 }).允许,
    true,
  );
  assert.equal(
    允许工具调用({ 说明, 工具: "订阅", 参数: { 事件: "板块忙闲" }, 当前板块: "锤子", 按钮名单 }).允许,
    false,
  );
  assert.equal(路径在声明里("/对话/锤子?条数=50", "/对话/{板块}", "锤子"), true);
});

test("5. 一块面板连续出错只改这一格，别的格不受影响", () => {
  let 甲 = 造格子状态();
  let 乙 = 造格子状态();
  甲 = 记出错(甲, "第一次坏了");
  assert.equal(甲.错误, "第一次坏了");
  assert.equal(甲.小字, "⚠ 出错了");
  assert.equal(乙.错误, null, "别的格子不该被带着出错");
  甲 = 记出错(甲, "第二次坏了");
  甲 = 记出错(甲, "第三次坏了");
  assert.equal(甲.小字, "⚠ 一直出错");
  assert.match(错误文字(甲.错误), /这一格出错了：第三次坏了/);
  甲 = 记成功(甲);
  assert.equal(甲.错误, null);
  assert.equal(甲.连续错误, 0);
});

test("6. 事件流断开后带上次编号重连，漏掉的事件补回来", () => {
  class 假源 {
    constructor(地址) {
      this.地址 = 地址;
      this.监听 = new Map();
      this.关了吗 = false;
    }
    addEventListener(名, 处理) {
      if (!this.监听.has(名)) this.监听.set(名, new Set());
      this.监听.get(名).add(处理);
    }
    emit(名, 数据) {
      for (const 处理 of this.监听.get(名) ?? []) 处理(数据);
    }
    close() {
      this.关了吗 = true;
    }
  }

  const 源们 = [];
  let 重连回调 = null;
  const 收到 = [];
  let 重拉次数 = 0;
  const 流 = 造事件流({
    地址: "http://127.0.0.1:47871/事件",
    源工厂: (地址) => {
      const 源 = new 假源(地址);
      源们.push(源);
      return 源;
    },
    事件类型们: ["台账", "重置"],
    重连毫秒: 1,
    定时: (回调) => {
      重连回调 = 回调;
      return 1;
    },
    清定时: () => {},
    重拉: () => {
      重拉次数 += 1;
    },
  });
  流.订阅("台账", (数据) => 收到.push(数据));
  流.开();

  assert.equal(源们.length, 1);
  源们[0].emit("台账", { data: JSON.stringify({ 变化: "台账", 条: 1 }), lastEventId: "7" });
  assert.equal(收到.length, 1);
  assert.equal(流.取上次编号(), 7);

  源们[0].emit("error", {});
  assert.equal(源们[0].关了吗, true, "断了要关掉旧连接");
  assert.ok(重连回调, "断了要安排重连");
  重连回调();

  assert.equal(源们.length, 2);
  const 新地址 = new URL(源们[1].地址);
  assert.equal(新地址.searchParams.get("上次编号"), "7", "重连要带上上次编号");
  源们[1].emit("台账", { data: JSON.stringify({ 变化: "台账", 条: 2 }), lastEventId: "8" });
  assert.equal(收到.length, 2, "重连后新事件要收得到");

  源们[1].emit("重置", { data: "{}", lastEventId: "8" });
  assert.equal(重拉次数, 1, "服务端说太旧了要重拉一遍");
  流.关();
});

test("7. 面板目录多了文件夹，不重启也能扫出来", async () => {
  const 根 = 临时目录("叹生面板热加-");
  const 白名单 = path.join(根, "按钮白名单.json");
  写文件(白名单, JSON.stringify({ 按钮: { 发一句话: {} } }));
  const 面板根 = path.join(根, "界面", "面板");
  fs.mkdirSync(面板根, { recursive: true });
  写面板(面板根, "甲", { 名字: "甲" });

  const 第一次 = 扫面板({ 根们: [面板根], 按钮名单: new Set(["发一句话"]) });
  assert.deepEqual(第一次.面板.map((项) => 项.类型), ["甲"]);

  let 变化 = null;
  const 扫描器 = 造面板扫描器({
    根们: [面板根],
    白名单文件: 白名单,
    延时毫秒: 30,
    变化回调: (结果) => {
      变化 = 结果;
    },
  });
  扫描器.取();
  写面板(面板根, "乙", { 名字: "乙" });

  const 截止 = Date.now() + 5000;
  while (!变化 && Date.now() < 截止) {
    await new Promise((解决) => setTimeout(解决, 50));
  }
  assert.ok(变化, "目录变了要通知");
  assert.ok(变化.面板.some((项) => 项.类型 === "乙"), "新面板要出现");
  扫描器.关();
  fs.rmSync(根, { recursive: true, force: true });
});

test("7b. 11c 的默认页面两种写法都认：<板块>.json 和 <板块>/页面.json", () => {
  const 根 = 临时目录("叹生默认页面-");
  const 面板根 = path.join(根, "面板");
  const 默认根 = path.join(面板根, "_默认页面");
  写文件(
    path.join(默认根, "脑壳.json"),
    JSON.stringify({ 名字: "脑壳", 列数: 12, 面板: [] }),
  );
  写文件(
    path.join(默认根, "锤子", "页面.json"),
    JSON.stringify({ 名字: "锤子", 列数: 12, 面板: [] }),
  );
  const 结果 = 读默认页面([面板根]);
  assert.equal(结果.脑壳.名字, "脑壳");
  assert.equal(结果.锤子.名字, "锤子");
  fs.rmSync(根, { recursive: true, force: true });
});

test("8. 不合规的面板不加载，问题里写清哪一条", () => {
  const 根 = 临时目录("叹生面板坏样本-");
  const 面板根 = path.join(根, "面板");
  写面板(面板根, "坏按钮", { 读: [], 按钮: ["删库"], 订阅: [] });
  写面板(面板根, "坏读", { 读: ["/文件?路径=个人层/日记.md"], 按钮: [], 订阅: [] });
  const 结果 = 扫面板({ 根们: [面板根], 按钮名单: new Set(["发一句话"]) });
  assert.equal(结果.面板.length, 0);
  assert.equal(结果.问题.length, 2);
  assert.ok(结果.问题.some((项) => 项.原因.includes("不在接口白名单")));
  assert.ok(结果.问题.some((项) => 项.原因.includes("不合规的路径")));
  fs.rmSync(根, { recursive: true, force: true });
});

test("9. 顶栏：脑壳第一、状态只用在干活/闲/等你、欠回执数对", () => {
  const 排好 = 排板块([
    { 名字: "锤子", 状态: "在", 忙: true },
    { 名字: "脑壳", 状态: "在", 忙: false },
    { 名字: "复盘", 状态: "对话没起来" },
  ]);
  assert.equal(排好[0].名字, "脑壳");
  assert.equal(算状态({ 名字: "锤子", 状态: "在", 忙: true }).字, "在干活");
  assert.equal(算状态({ 名字: "脑壳", 状态: "在", 忙: false }).字, "闲");
  assert.equal(算状态({ 名字: "复盘", 状态: "对话没起来" }).字, "等你");
  assert.equal(算状态({ 名字: "复盘", 状态: "等你" }).字, "等你");
  assert.equal(
    欠回执数({ 板块: [{ 名字: "锤子", 我欠谁: [{ 谁: "脑壳" }, { 谁: "复盘" }] }] }, "锤子"),
    2,
  );
});

test("9b. 页签不再画状态点，界面用词只剩在干活/闲/等你", () => {
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  assert.doesNotMatch(外壳, /状态点/);
  assert.doesNotMatch(外壳, /空闲|在忙/);

  const 样式 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.css"), "utf8");
  assert.doesNotMatch(样式, /\.状态点/);
  assert.doesNotMatch(样式, /空闲|在忙/);
});

test("9c. 拖动排序：按存的顺序排、新板块追加到末尾、不存在的名字忽略", () => {
  const 板块们 = [
    { 名字: "脑壳" },
    { 名字: "锤子" },
    { 名字: "复盘" },
    { 名字: "版本之子" },
  ];

  // 存的顺序里有、现在也存在：按存的顺序。
  const 存过 = 排序板块(板块们, ["复盘", "脑壳"]);
  assert.deepEqual(
    存过.map((项) => 项.名字),
    ["复盘", "脑壳", "锤子", "版本之子"],
    "存进 localStorage 的顺序要盖过接口给的顺序",
  );

  // 存过一家变了名、又多了个新板块：新板块追加到末尾。
  const 有新 = 排序板块([...板块们, { 名字: "研究" }], ["锤子", "复盘"]);
  assert.deepEqual(
    有新.map((项) => 项.名字),
    ["锤子", "复盘", "脑壳", "版本之子", "研究"],
    "没在存的位置里的新板块追加到末尾，其余保序",
  );

  // 存的顺序里有已经不存在的名字：直接忽略，不报错、不占位。
  const 有旧的 = 排序板块(板块们, ["早就没了", "版本之子"]);
  assert.deepEqual(
    有旧的.map((项) => 项.名字),
    ["版本之子", "脑壳", "锤子", "复盘"],
    "存的顺序里多出来的名字不占位",
  );

  // 没存过（null）也照常按接口顺序，一个不少。
  assert.deepEqual(
    排序板块(板块们, null).map((项) => 项.名字),
    板块们.map((项) => 项.名字),
  );
  // 存的是一堆脏东西（不是字符串数组）也不崩。
  assert.equal(排序板块(板块们, "脑壳").length, 4);

  // 外壳真的接上了：存位置用的钥匙、拖动挂钩都在。
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  assert.match(外壳, /叹生\.界面\.板块顺序/);
  assert.match(外壳, /挂拖动\(按钮, 板块\.名字\)/);
  assert.match(外壳, /排序板块\(排板块\(/);
});

test("10. 通知：第一次不提醒，多出来的才提醒", () => {
  const 第一次 = 算新增要你处理(null, [{ 编号: "a" }, { 编号: "b" }]);
  assert.deepEqual(第一次.新增, []);
  const 第二次 = 算新增要你处理(第一次.编号们, [{ 编号: "a" }, { 编号: "b" }, { 编号: "c" }]);
  assert.deepEqual(第二次.新增.map((项) => 项.编号), ["c"]);
});

test("11. 叹生口子：发一句走后端按钮，看忙闲读 /板块", async () => {
  const 请求们 = [];
  const 假fetch = async (地址, 选项 = {}) => {
    请求们.push({ 地址, 选项 });
    if (地址.endsWith("/按钮/发一句话")) {
      return new Response(JSON.stringify({ 已收下: true }), { status: 200 });
    }
    if (地址.endsWith("/板块")) {
      return new Response(
        JSON.stringify([{ 名字: "锤子", 忙: true, 占用: { 百分比: 62 }, 状态: "在" }]),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ 错误: "没有这个接口" }), { status: 404 });
  };
  const 口子 = 造叹生口子({ 接口地址: "http://127.0.0.1:47871", fetch: 假fetch, EventSource: class {} });
  const 发 = await 口子.发一句("锤子", "你好");
  assert.deepEqual(发, { 已收下: true });
  const 忙闲 = await 口子.看忙闲("锤子");
  assert.equal(忙闲.忙, true);
  assert.equal(忙闲.占用.百分比, 62);
  const 发请求 = 请求们.find((项) => 项.地址.endsWith("/按钮/发一句话"));
  assert.match(发请求.选项.body, /"板块":"锤子"/);
});

test("11b. 叹生口子回复流：先拉最近，再靠事件流增量，不重复", async () => {
  const 第一句 = { 角色: "板块", 原文角色: "assistant", 文字: "第一句", 时间: "t1" };
  const 第二句 = { 角色: "板块", 原文角色: "assistant", 文字: "第二句", 时间: "t2" };
  let 拉到第几次 = 0;
  const 假fetch = async (地址) => {
    拉到第几次 += 1;
    if (decodeURIComponent(String(地址)).includes("/对话/锤子")) {
      return new Response(
        JSON.stringify({
          板块: "锤子",
          消息: 拉到第几次 === 1 ? [第一句] : [第一句, 第二句],
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ 错误: "没有这个接口" }), { status: 404 });
  };

  class 假源 {
    constructor(地址) {
      this.地址 = 地址;
      this.监听 = new Map();
      this.关了 = false;
    }
    addEventListener(名, 处理) {
      if (!this.监听.has(名)) this.监听.set(名, new Set());
      this.监听.get(名).add(处理);
    }
    emit(名, 数据) {
      for (const 处理 of this.监听.get(名) ?? []) 处理(数据);
    }
    close() {
      this.关了 = true;
    }
  }
  const 源们 = [];
  const 收到 = [];
  const 口子 = 造叹生口子({
    接口地址: "http://127.0.0.1:47871",
    fetch: 假fetch,
    EventSource: function (地址) {
      const 源 = new 假源(地址);
      源们.push(源);
      return 源;
    },
  });
  const 取消 = 口子.回复流("锤子", (条) => 收到.push(条.文字));
  await new Promise((解决) => setTimeout(解决, 20));
  assert.deepEqual(收到, ["第一句"], "第一次先拉最近的消息");

  源们[0].emit("对话", { data: JSON.stringify({ 板块: "锤子" }), lastEventId: "2" });
  await new Promise((解决) => setTimeout(解决, 20));
  assert.deepEqual(收到, ["第一句", "第二句"], "事件来了要补上新的一句，不能重复旧的");
  取消();
  assert.equal(源们[0].关了, true, "取消后要断开事件流");
});

test("12. 面板 iframe 只给 allow-scripts，面板运行器不许联网", () => {
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  assert.match(外壳, /setAttribute\("sandbox", "allow-scripts"\)/);
  assert.doesNotMatch(外壳, /allow-same-origin/);

  const 运行器 = fs.readFileSync(
    path.join(项目根, "界面", "外壳", "面板运行器", "index.html"),
    "utf8",
  );
  assert.match(运行器, /connect-src 'none'/);
  assert.match(运行器, /default-src 'none'/);
});

test("13. 对话面板高度链：正文撑满 iframe，消息滚动，输入框贴底", () => {
  const 运行器 = fs.readFileSync(
    path.join(项目根, "界面", "外壳", "面板运行器", "index.html"),
    "utf8",
  );
  assert.match(运行器, /#正文\s*\{[^}]*height:\s*100%/s);

  const 面板 = fs.readFileSync(
    path.join(项目根, "界面", "外壳", "测试面板", "正常", "index.js"),
    "utf8",
  );
  assert.match(面板, /\.测-对话\s*\{[^}]*height:\s*100%/s);
  assert.match(面板, /\.测-对话记录\s*\{[^}]*flex:\s*1/s);
  assert.match(面板, /\.测-输入\s*\{[^}]*flex:\s*0 0 auto/s);
});

test("14. 小字不拿「·」串段，右边标题不重复左边标签", () => {
  const 演示 = fs.readFileSync(path.join(项目根, "界面", "窗口", "演示服务.mjs"), "utf8");
  assert.doesNotMatch(演示, /总览 ·/);
  assert.doesNotMatch(演示, /待发：|申请改页面/);
});

test("外壳：探活一直连着时不刷新全部，只有断线后重新连上才刷新（不然每 3 秒整页闪）", () => {
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  const 开头 = 外壳.indexOf("function 标记连上()");
  assert.ok(开头 >= 0, "找不到 标记连上");
  const 函数体 = 外壳.slice(开头, 外壳.indexOf("\n}\n", 开头));
  assert.match(函数体, /const 第一次 = !状态\.连上;/);
  assert.match(函数体, /if \(第一次 && 状态\.已启动\) void 刷新全部\(\);/, "重新连上那一次才刷新全部");
  assert.doesNotMatch(函数体, /if \(!第一次 && 状态\.已启动\) void 刷新全部\(\);/, "一直连着时每次探活都刷新全部，会整页闪");
});

test("字号快捷键：加号一档 0.5，11 和 17 就停住，0 回 13", async () => {
  const { 字号默认, 字号最小, 字号最大, 字号步长, 夹字号, 调一档 } = await import(
    "../界面/外壳/核心/字号.mjs"
  );

  assert.equal(字号默认, 13);
  assert.equal(字号步长, 0.5);

  let 现在 = 字号默认;
  现在 = 调一档(现在, 字号步长).字号;
  assert.equal(现在, 13.5, "加号一次大一档");
  现在 = 调一档(现在, -字号步长).字号;
  assert.equal(现在, 13, "减号一次小一档");

  let 上到顶 = 字号默认;
  for (let 次 = 0; 次 < 20; 次 += 1) 上到顶 = 调一档(上到顶, 字号步长).字号;
  assert.equal(上到顶, 字号最大, "一直加停在 17");
  assert.equal(调一档(上到顶, 字号步长).到头, true, "到 17 再按要报到头，不再超");

  let 下到底 = 字号默认;
  for (let 次 = 0; 次 < 20; 次 += 1) 下到底 = 调一档(下到底, -字号步长).字号;
  assert.equal(下到底, 字号最小, "一直减停在 11");
  assert.equal(调一档(下到底, -字号步长).到头, true, "到 11 再按要报到头，不再超");

  // 坏样本：如果哪天不再夹范围，这几条必须红。
  assert.equal(夹字号(99), 17);
  assert.equal(夹字号(1), 11);
  assert.notEqual(夹字号(23), 23, "超上限的字号没被夹住就说明限制丢了");
  assert.equal(调一档(字号最大, 字号步长).字号, 字号最大, "过界一次不能变成 17.5");
  assert.equal(调一档(字号最小, -字号步长).字号, 字号最小, "过界一次不能变成 10.5");
});

test("字号快捷键：外壳真的挂了 cmd 加号/减号/0，滑块和快捷键用同一份 11~17", () => {
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  assert.match(外壳, /from "\.\/核心\/字号\.mjs"/, "外壳要引核心字号模块，别自己抄一份");
  assert.match(外壳, /事件\.metaKey \|\| 事件\.ctrlKey/, "要认 cmd（mac）和 ctrl");
  assert.match(外壳, /键 === "\+" \|\| 键 === "="/, "cmd 加号（含 shift+= 的 =）");
  assert.match(外壳, /键 === "-" \|\| 键 === "_"/, "cmd 减号");
  assert.match(外壳, /键 === "0"/, "cmd 0 回默认");
  assert.match(
    外壳,
    /min="\$\{字号最小\}" max="\$\{字号最大\}" step="\$\{字号步长\}"/,
    "设置里的滑块也要用同一份范围，不然快捷键和滑块打架",
  );
});

test("15. 页面地址只有一处：窗口里 tansheng://，浏览器里同源 /ui/，两边都算对", async () => {
  const 模块 = await import("../界面/外壳/核心/地址.mjs");
  const 原位置 = globalThis.location;
  try {
    globalThis.location = { protocol: "http:", origin: "http://127.0.0.1:47871" };
    assert.equal(模块.在窗口里(), false, "浏览器里不是窗口协议");
    assert.equal(模块.外壳地址("主题/ribbon.json"), "/ui/主题/ribbon.json");
    assert.equal(
      模块.面板地址("对话", ["index.js"]),
      `/ui/panel/${encodeURIComponent("对话")}/index.js`,
      "面板名里可能有中文，要编码",
    );

    globalThis.location = { protocol: "tansheng:", origin: "tansheng://shell" };
    assert.equal(模块.在窗口里(), true, "窗口里要认出自己的协议");
    assert.equal(模块.外壳地址("主题/ribbon.json"), "tansheng://shell/主题/ribbon.json");
    assert.equal(
      模块.面板地址("对话", ["index.js"]),
      `tansheng://panel/${encodeURIComponent("对话")}/index.js`,
    );
  } finally {
    globalThis.location = 原位置;
  }

  // 坏样本：要是哪天外壳自己又手写一套地址，这两条必须红。
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  assert.doesNotMatch(外壳, /tansheng:\/\/shell\/|tansheng:\/\/panel\//, "外壳里的地址要问核心/地址.mjs，不许手写");
  const 运行器 = fs.readFileSync(
    path.join(项目根, "界面", "外壳", "面板运行器", "runner.mjs"),
    "utf8",
  );
  assert.doesNotMatch(运行器, /tansheng:\/\/panel\//, "面板运行器也不许手写面板地址");
});

// 可读路径只留一份权威：界面/外壳/核心/可读路径.mjs，申请检查和外壳都 import 它。
// 用 .mjs 不用 .json：外壳在浏览器里跑，没有 node:fs，读不了 json 文件。
const 可读路径文件 = path.join(项目根, "界面", "外壳", "核心", "可读路径.mjs");

async function 读可读路径() {
  const 模块 = await import(pathToFileURL(可读路径文件).href);
  return 模块.可读路径;
}

function 清理临时目录(目录) {
  try {
    fs.rmSync(目录, { recursive: true, force: true });
  } catch {
    // 临时目录扫不干净不影响结论。
  }
}

test("可读路径只有一份权威：申请检查和外壳读出来的集合逐项相等", async () => {
  const 清单 = await 读可读路径();
  assert.ok(Array.isArray(清单) && 清单.length > 0, "可读路径.mjs 要导出一个非空数组");
  assert.deepEqual([...申请可读路径].sort(), [...外壳可读路径].sort(), "两处的可读路径要一模一样");
  assert.deepEqual([...外壳可读路径].sort(), [...清单].sort(), "外壳读的要和 可读路径.mjs 一样");
  assert.ok(外壳可读路径.has("/派活进度"), "可读路径里要有 /派活进度");
});

test("改掉 可读路径.mjs 里的一项，两处的判断都跟着变", async () => {
  const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "可读路径-"));
  const 放 = (...段) => path.join(临时根, ...段);
  fs.mkdirSync(放("界面", "外壳", "核心"), { recursive: true });
  fs.mkdirSync(放("插件", "申请"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "界面", "外壳", "核心", "面板说明.mjs"),
    放("界面", "外壳", "核心", "面板说明.mjs"),
  );
  fs.copyFileSync(
    path.join(项目根, "插件", "申请", "面板检查.mjs"),
    放("插件", "申请", "面板检查.mjs"),
  );
  fs.copyFileSync(
    path.join(项目根, "插件", "申请", "假页面.mjs"),
    放("插件", "申请", "假页面.mjs"),
  );

  const 清单 = await 读可读路径();
  const 写清单 = (项) =>
    fs.writeFileSync(放("界面", "外壳", "核心", "可读路径.mjs"), `export const 可读路径 = ${JSON.stringify(项)};\n`);
  const 读两处 = () => {
    const 说明 = pathToFileURL(放("界面", "外壳", "核心", "面板说明.mjs")).href;
    const 检查 = pathToFileURL(放("插件", "申请", "面板检查.mjs")).href;
    const 脚本 = [
      `import { 固定可读路径 as a } from ${JSON.stringify(说明)};`,
      `import { 固定可读路径 as b } from ${JSON.stringify(检查)};`,
      `console.log(JSON.stringify({ 外壳: [...a], 申请: [...b] }));`,
    ].join("\n");
    const 结果 = spawnSync(process.execPath, ["--input-type=module", "-e", 脚本], {
      encoding: "utf8",
    });
    assert.equal(结果.status, 0, 结果.stderr);
    return JSON.parse(结果.stdout.trim().split("\n").pop());
  };

  写清单(清单);
  const 全 = 读两处();
  assert.deepEqual(全.外壳.sort(), [...清单].sort());
  assert.deepEqual(全.申请.sort(), [...清单].sort());
  assert.ok(全.外壳.includes("/派活进度"));

  const 删了 = 清单.filter((项) => 项 !== "/派活进度");
  写清单(删了);
  const 后 = 读两处();
  assert.ok(!后.外壳.includes("/派活进度"), "外壳该跟着 mjs 变");
  assert.ok(!后.申请.includes("/派活进度"), "申请检查该跟着 mjs 变");
  清理临时目录(临时根);
});

test("16. 重连提示：头几次只说「正在重连」，到阈值才说后台没启动", () => {
  // 两个数字只在 核心/重连.mjs 一处写死，界面别处不再抄。
  assert.equal(重连设置.阈值, 8);
  assert.equal(重连设置.退避上限毫秒, 8000);
  assert.equal(重连设置.最长毫秒, 30000);

  // 刚断、还没记失败也算「正在重连」，不吓人。
  let 状态 = 造重连状态();
  assert.equal(重连模式(状态, 0), "重连");

  // 连续失败 1~3 次只显示正在重连，第 N 次要对得上。
  for (let 次 = 1; 次 <= 3; 次 += 1) {
    状态 = 记重连失败(状态, 次 * 1000);
    assert.equal(重连模式(状态, 次 * 1000), "重连", `第 ${次} 次不该说后台没启动`);
    assert.equal(重连文案(状态), `正在重连（第 ${次} 次）…`);
  }

  // 退避：1s、2s、4s、8s，之后封顶 8s。
  let 计时 = 造重连状态();
  const 退避们 = [];
  for (let 次 = 1; 次 <= 6; 次 += 1) {
    计时 = 记重连失败(计时, 0);
    退避们.push(算退避毫秒(计时));
  }
  assert.deepEqual(退避们, [1000, 2000, 4000, 8000, 8000, 8000]);

  // 成功一次立刻复位，下一次断开又从「正在重连」起算。
  let 复位 = 造重连状态();
  for (let 次 = 0; 次 < 5; 次 += 1) 复位 = 记重连失败(复位, 0);
  复位 = 记重连成功(复位);
  assert.equal(复位.失败次数, 0);
  assert.equal(复位.首次失败毫秒, null);
  assert.equal(重连模式(复位, 999999), "重连");

  // 到阈值才升级。
  let 到阈值 = 造重连状态();
  for (let 次 = 0; 次 < 重连设置.阈值; 次 += 1) 到阈值 = 记重连失败(到阈值, 0);
  assert.equal(重连模式(到阈值, 0), "没启动");
  assert.equal(没启动文案, "后台没启动");

  // 没到阈值，但累计超过 30 秒也升级。
  let 超时 = 造重连状态();
  超时 = 记重连失败(超时, 1000);
  assert.equal(重连模式(超时, 29999), "重连", "没到最长秒数还是重连");
  assert.equal(重连模式(超时, 31000), "没启动", "累计超过最长秒数要升级");
});

test("16b. 外壳接上了重连状态机，退避和阈值不在界面里散着写死", () => {
  const 外壳 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.mjs"), "utf8");
  assert.match(外壳, /from "\.\/核心\/重连\.mjs"/, "外壳要引重连核心，别自己抄一份");
  assert.match(外壳, /记重连失败\(状态\.重连, Date\.now\(\)\)/);
  assert.match(外壳, /算退避毫秒\(状态\.重连\)/);
  assert.match(外壳, /setTimeout\(\(\) => void 探活\(\), 下次毫秒\)/, "断了要按退避排下一次探活");
  assert.match(外壳, /重连文案\(状态\.重连\)/);
  assert.match(外壳, /没启动文案/, "「后台没启动」从核心取，不在外壳里手写");
  assert.doesNotMatch(外壳, /叹生没在跑/, "旧的一断就说没在跑要删掉");
  // 坏样本：阈值和退避上限留在核心一处，外壳里不许再出现。
  assert.doesNotMatch(外壳, /阈值\s*[:=]\s*8\b/);
  assert.doesNotMatch(外壳, /退避上限毫秒\s*[:=]/, "退避上限不许在外壳里另写一份");

  const 样式 = fs.readFileSync(path.join(项目根, "界面", "外壳", "app.css"), "utf8");
  const 起 = 样式.indexOf(".重连条 {");
  assert.ok(起 >= 0, "要有 .重连条 样式");
  const 段 = 样式.slice(起, 样式.indexOf("}", 起));
  assert.doesNotMatch(段, /#[0-9a-fA-F]{3,8}\b/, "重连条不许写死颜色，要走主题变量");
  assert.match(段, /var\(--字-淡\)/, "重连提示用淡色，不吓人");
});
