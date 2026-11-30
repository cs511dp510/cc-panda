// 11d 验收：板块申请改页面、待装面板检查与安装、界面程序改动不自动合、板块画像摘要。
// 工具调用用真 pi + pi 自带的假模型；其余用临时目录里的假数据，不联网、不花钱。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 算判档 } from "../插件/验收/核心.mjs";
import { 生成板块画像 } from "../插件/身份/生成.mjs";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";

const 默认插件们 = [
  "发动机",
  "身份",
  "板块",
  "共享层",
  "交流",
  "记忆",
  "快照",
  "申请",
];

function 写(根, 相对, 内容) {
  const 文件 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 写json(根, 相对, 内容) {
  写(根, 相对, `${JSON.stringify(内容, null, 2)}\n`);
}

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆", "项目记忆"), { recursive: true });
  fs.mkdirSync(path.join(目录, "技能"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify({ 名字, 模型: { 提供方: "假", 型号: "假" } }, null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(目录, "记忆", "私有记忆.md"),
    [
      "# 私有记忆",
      "",
      "## 核心职责",
      "",
      `核心职责-${名字}`,
      "",
      "## §〇 当前交接",
      "",
      `交接-${名字}`,
      "",
      "## §五 决策与坑",
      "",
      `坑-${名字}`,
      "",
    ].join("\n"),
    "utf8",
  );
  return 目录;
}

function 造面板(根, 类型, 位置 = path.join("界面", "面板")) {
  写json(根, path.join(位置, 类型, "面板.json"), {
    名字: 类型,
    说明: `${类型}面板`,
    来源: "内置",
    入口: "index.js",
    读: [],
    按钮: [],
    订阅: [],
    设置项: [{ 名: "板块", 类型: "板块名", 默认: "本页面", 说明: "看哪个板块" }],
  });
  写(
    根,
    path.join(位置, 类型, "index.js"),
    "export default function 渲染(正文) { 正文.textContent = '面板'; return () => {}; }\n",
  );
  写json(根, path.join(位置, 类型, "假数据.json"), { 板块: [] });
}

function 造待装面板(根, 名字, { 代码, 来源 = "板块:锤子" } = {}) {
  const 目录 = path.join("界面", "待装面板", 名字);
  写json(根, path.join(目录, "面板.json"), {
    名字,
    说明: `${名字}的说明`,
    来源,
    入口: "index.js",
    点开: "index.js",
    读: [],
    按钮: [],
    订阅: [],
    设置项: [],
  });
  写(
    根,
    path.join(目录, "index.js"),
    代码 ??
      "export default function 渲染(正文) { const 块 = document.createElement('div'); 块.textContent = '画好了'; 正文.append(块); return () => {}; }\n",
  );
  写json(根, path.join(目录, "假数据.json"), { 板块: [] });
}

async function 起环境() {
  const 临时 = await 造临时根({
    额外配置: {
      申请: { 截图开关: false },
    },
  });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of ["锤子", "版本之子"]) 造板块(临时.根, 名字);
  for (const 类型 of ["对话", "台账"]) 造面板(临时.根, 类型);
  造待装面板(临时.根, "天气");
  造待装面板(临时.根, "有网址", {
    代码:
      "export default function 渲染(正文) { fetch('https://example.com/天气'); 正文.textContent = '不该过'; return () => {}; }\n",
  });
  for (const 名字 of 默认插件们) 复制插件(临时.根, 名字);

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }
  const 环境 = { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
  await 等工具装好(环境);
  return 环境;
}

async function 等工具装好(环境) {
  const 列表 = await (await 环境.能力("板块.列表"))({});
  for (const 项 of 列表) {
    await 等异步(
      async () => {
        const 看 = await 环境.能力("发动机.看对话");
        const 信息 = await 看({ 对话编号: 项.对话编号 });
        return Array.isArray(信息?.工具) && 信息.工具.includes("申请改页面");
      },
      10000,
      `等「${项.名字}」装上申请改页面工具`,
    );
  }
  return 列表;
}

async function 收(环境) {
  try {
    await 环境.装好.注册表.关全部();
  } catch {
    // 收尾出错不盖住测试结果。
  }
  环境.装好.还原根();
  环境.临时.清理();
}

async function 排(环境, 对话编号, 回答们) {
  const 排回答 = await 环境.能力("发动机.假模型.排回答");
  await 排回答({ 对话编号, 回答: 回答们 });
}

const 新页面 = {
  名字: "锤子",
  AI: { 口子: "叹生", 板块: "锤子" },
  列数: 12,
  面板: [
    { 编号: "锤子-对话", 类型: "对话", 标题: "和锤子说", 位置: [1, 1, 7, 8], 设置: {} },
    { 编号: "锤子-台账", 类型: "台账", 标题: "我欠谁 / 谁欠我", 位置: [8, 1, 5, 8], 设置: {} },
  ],
};

test("1. 锤子用假模型调 申请改页面：合格进待处理、同意后页面变了、快照多一份、能退回", async () => {
  const 环境 = await 起环境();
  try {
    const 锤子 = (await (await 环境.能力("板块.列表"))({})).find((项) => 项.名字 === "锤子");
    assert.ok(锤子?.对话编号, "锤子要有常驻对话");

    await 排(环境, 锤子.对话编号, [
      {
        工具: "申请改页面",
        参数: {
          页面: 新页面,
          理由: "想把台账放到右边一眼看见",
        },
      },
      { 文字: "申请提好了" },
    ]);

    const 说完 = [];
    const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 说完.push(数据);
    });
    try {
      const 发 = await 环境.能力("发动机.发一句话");
      await 发({ 对话编号: 锤子.对话编号, 文字: "把台账申请挪到右边" });
      await 等(() => 说完.length > 0, 20000, "等锤子提完申请");
    } finally {
      取消();
    }

    const 列表 = await (await 环境.能力("申请.列"))({ 状态: "待处理" });
    assert.equal(列表.length, 1, `应该有一条待处理申请：${JSON.stringify(列表)}`);
    const 申请 = 列表[0];
    assert.equal(申请.类型, "改页面");
    assert.equal(申请.板块, "锤子");
    assert.match(申请.预览, /加：锤子-台账/);
    assert.equal(申请.页面.面板.length, 2);

    const 同意 = await (await 环境.能力("申请.同意"))({ 编号: 申请.编号 });
    assert.equal(同意.同意了, true, JSON.stringify(同意));
    const 页面文件 = path.join(环境.临时.根, "板块", "锤子", "页面.json");
    assert.ok(fs.existsSync(页面文件), "同意后页面文件要写出来");
    assert.deepEqual(JSON.parse(fs.readFileSync(页面文件, "utf8")), 新页面);

    const 快照列表 = await (await 环境.能力("快照.列表"))({ 路径: "板块/锤子/页面.json" });
    assert.ok(
      快照列表.some((项) => 项.编号 === 同意.快照编号),
      `快照列表里要有这次写入：${JSON.stringify(快照列表)}`,
    );
    const 退回 = await (await 环境.能力("快照.退回"))({ 快照编号: 同意.快照编号 });
    assert.ok(Array.isArray(退回.退回了), JSON.stringify(退回));
    assert.equal(fs.existsSync(页面文件), false, "退回后页面文件应该进归档");
  } finally {
    await 收(环境);
  }
});

test("2. 板块提别人的页面、用没装的面板：都退回并说清；面板有网址检查不过，合规的能装上", async () => {
  const 环境 = await 起环境();
  try {
    const 改页面 = await 环境.能力("申请.改页面");
    const 越界 = await 改页面({
      页面: { ...新页面, 名字: "版本之子", AI: { 口子: "叹生", 板块: "版本之子" } },
      理由: "想帮它改",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(越界.提了, false);
    assert.match(越界.原因, /只能改自己的页面/);

    const 没装 = await 改页面({
      页面: {
        ...新页面,
        面板: [{ 编号: "锤子-天气", 类型: "天气", 标题: "天气", 位置: [1, 1, 4, 3] }],
      },
      理由: "加天气",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(没装.提了, false);
    assert.match(没装.原因, /面板没装：天气/);

    const 装面板 = await 环境.能力("申请.装面板");
    const 坏 = await 装面板({
      面板: "有网址",
      理由: "想联网看天气",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(坏.提了, false);
    assert.match(坏.原因, /网址|联网/);
    const 坏记录 = JSON.parse(
      fs.readFileSync(path.join(环境.临时.根, "界面", "待装面板", "有网址", "申请记录.json"), "utf8"),
    );
    assert.equal(坏记录.状态, "检查没过");

    const 好 = await 装面板({
      面板: "天气",
      理由: "每天出门看一眼",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(好.提了, true, JSON.stringify(好));
    const 待装列表 = await (await 环境.能力("申请.待装面板"))({});
    assert.equal(待装列表.find((项) => 项.名字 === "天气").状态, "待处理");

    const 同意 = await (await 环境.能力("申请.同意"))({ 编号: 好.编号 });
    assert.equal(同意.同意了, true, JSON.stringify(同意));
    assert.ok(fs.existsSync(path.join(环境.临时.根, "界面", "面板", "天气", "面板.json")));
    assert.equal(fs.existsSync(path.join(环境.临时.根, "界面", "待装面板", "天气")), false);
    assert.match(
      fs.readFileSync(path.join(环境.临时.根, "共享", "能力更新记录.md"), "utf8"),
      /同意锤子装面板「天气」/,
    );
  } finally {
    await 收(环境);
  }
});

test("3. 08 自进化：改 界面/外壳、界面/面板 的分支判为不自动合", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生界面判档-"));
  const git = (参数) =>
    spawnSync("git", ["-C", 根, ...参数], { encoding: "utf8", timeout: 60000 });
  try {
    fs.mkdirSync(path.join(根, "界面", "外壳"), { recursive: true });
    fs.writeFileSync(path.join(根, "界面", "外壳", "app.mjs"), "// 旧\n", "utf8");
    fs.writeFileSync(path.join(根, "README.md"), "旧\n", "utf8");
    assert.equal(git(["init", "-b", "main"]).status, 0);
    assert.equal(git(["config", "user.name", "叹生测试"]).status, 0);
    assert.equal(git(["config", "user.email", "测试@example.invalid"]).status, 0);
    assert.equal(git(["add", "--", "."]).status, 0);
    assert.equal(git(["commit", "-m", "底稿"]).status, 0);
    assert.equal(git(["checkout", "-b", "改界面"]).status, 0);
    fs.writeFileSync(path.join(根, "界面", "外壳", "app.mjs"), "// 新\n", "utf8");
    assert.equal(git(["add", "--", "."]).status, 0);
    assert.equal(git(["commit", "-m", "改外壳"]).status, 0);
    assert.equal(git(["checkout", "main"]).status, 0);

    const 判 = 算判档({ 仓库: 根, 分支: "改界面" });
    assert.equal(判.档, "拒", JSON.stringify(判));
    assert.match(判.理由, /界面程序/);
    assert.match(判.理由, /截图/);

    assert.equal(git(["checkout", "main"]).status, 0);
    assert.equal(git(["checkout", "-b", "改面板"]).status, 0);
    fs.mkdirSync(path.join(根, "界面", "面板", "对话"), { recursive: true });
    fs.writeFileSync(path.join(根, "界面", "面板", "对话", "index.js"), "// 新\n", "utf8");
    assert.equal(git(["add", "--", "."]).status, 0);
    assert.equal(git(["commit", "-m", "改内置面板"]).status, 0);
    assert.equal(git(["checkout", "main"]).status, 0);
    const 判2 = 算判档({ 仓库: 根, 分支: "改面板" });
    assert.equal(判2.档, "拒");
    assert.match(判2.理由, /内置面板/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("4. 板块画像写上界面摘要：几块面板、各是什么；有页面.json 就用它", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生画像摘要-"));
  try {
    const 板块目录 = 造板块(根, "锤子");
    写json(根, path.join("界面", "面板", "_默认页面", "锤子.json"), {
      名字: "锤子",
      面板: [
        { 编号: "锤子-对话", 类型: "对话", 标题: "和锤子说", 位置: [1, 1, 7, 8] },
        { 编号: "锤子-交接", 类型: "交接", 标题: "交接", 位置: [8, 1, 5, 3] },
      ],
    });
    const 默认画像 = 生成板块画像(板块目录);
    assert.match(默认画像, /## 在界面上怎么摆/);
    assert.match(默认画像, /共 2 块面板/);
    assert.match(默认画像, /和锤子说（对话）/);
    assert.match(默认画像, /交接（交接）/);

    写json(根, path.join("板块", "锤子", "页面.json"), {
      名字: "锤子",
      面板: [{ 编号: "锤子-台账", 类型: "台账", 标题: "我欠谁 / 谁欠我", 位置: [1, 1, 12, 8] }],
    });
    const 实际画像 = 生成板块画像(板块目录);
    assert.match(实际画像, /共 1 块面板/);
    assert.match(实际画像, /我欠谁 \/ 谁欠我（台账）/);
    assert.doesNotMatch(实际画像, /和锤子说（对话）/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
