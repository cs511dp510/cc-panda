// 申请自检：用临时根和假能力，不碰项目里的申请和页面。
// 正常：提申请、检查改页面、同意（快照走的页面.存）、拒绝、装面板、检查面板都按预期。
// 坏样本：改页面不带页面配置也提得进去，那说明检查是摆设，必须报。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生申请自检-"));

function 写(相对, 内容) {
  const 文件 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 写json(相对, 内容) {
  写(相对, `${JSON.stringify(内容, null, 2)}\n`);
}

写json("板块/锤子/配置.json", { 名字: "锤子", 模型: { 提供方: "假", 型号: "假" } });
写json("板块/版本之子/配置.json", { 名字: "版本之子", 模型: { 提供方: "假", 型号: "假" } });
写json("界面/面板/台账/面板.json", {
  名字: "台账",
  来源: "内置",
  入口: "index.js",
  读: [],
  按钮: [],
  订阅: [],
});
写("界面/面板/台账/index.js", "export default function 渲染(正文) { 正文.textContent = '台账'; return () => {}; }\n");
写json("界面/面板/对话/面板.json", {
  名字: "对话",
  来源: "内置",
  入口: "index.js",
  读: [],
  按钮: [],
  订阅: [],
});
写("界面/面板/对话/index.js", "export default function 渲染(正文) { 正文.textContent = '对话'; return () => {}; }\n");
写json("插件/界面接口/按钮白名单.json", { 按钮: {} });

function 写待装面板(名字, { 代码, 面板 = {}, 假数据 = { 板块: [] } }) {
  写json(`界面/待装面板/${名字}/面板.json`, {
    名字,
    说明: `${名字}的说明`,
    来源: "板块:锤子",
    入口: "index.js",
    点开: "index.js",
    读: [],
    按钮: [],
    订阅: [],
    设置项: [],
    ...面板,
  });
  写(`界面/待装面板/${名字}/index.js`, 代码);
  写json(`界面/待装面板/${名字}/假数据.json`, 假数据);
}

写待装面板("天气", {
  说明: "看天气",
  代码:
    "export default function 渲染(正文, 设置, 工具) { const 块 = document.createElement('div'); 块.textContent = '今天晴'; 正文.append(块); return () => {}; }\n",
});

写待装面板("有网址", {
  代码:
    "export default function 渲染(正文) { const 图 = fetch('https://example.com/天气'); 正文.textContent = String(图); return () => {}; }\n",
});

const 注册的能力 = new Map();
const 事件们 = [];
const 存过的页面 = [];
const 发过的消息 = [];

const 能力表 = new Map([
  [
    "页面.存",
    async (参数) => {
      存过的页面.push(参数);
      return { 存好了: true, 文件: `板块/${参数.板块}/页面.json`, 快照编号: "快照-1" };
    },
  ],
  [
    "页面.读",
    async () => ({
      页面: {
        名字: "锤子",
        AI: { 口子: "叹生", 板块: "锤子" },
        列数: 12,
        面板: [{ 编号: "锤子-对话", 类型: "台账", 标题: "和锤子说", 位置: [1, 1, 7, 8] }],
      },
    }),
  ],
  [
    "板块.找",
    async ({ 名字 }) => {
      const 干净 = String(名字 ?? "").trim();
      if (干净 === "锤子" || 干净 === "版本之子") return { 名字: 干净, 文件夹: 干净 };
      return null;
    },
  ],
  [
    "交流.发",
    async (参数) => {
      发过的消息.push(参数);
      return { 结果: "已送达", 消息编号: "消息-1" };
    },
  ],
]);

const ctx = {
  配置: { 申请: { 截图开关: false } },
  注册能力(名, 函数) {
    注册的能力.set(名, 函数);
  },
  async 取能力(名) {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
  发事件(名, 数据) {
    事件们.push({ 名, 数据 });
  },
};

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

let 退出码 = 0;

const 页面 = {
  名字: "锤子",
  AI: { 口子: "叹生", 板块: "锤子" },
  列数: 12,
  面板: [
    { 编号: "锤子-对话", 类型: "对话", 标题: "和锤子说", 位置: [1, 1, 7, 8], 设置: {} },
    { 编号: "锤子-台账", 类型: "台账", 标题: "台账", 位置: [8, 1, 5, 8], 设置: {} },
  ],
};

try {
  await setup(ctx);
  const 提 = 注册的能力.get("申请.提");
  const 列 = 注册的能力.get("申请.列");
  const 改页面 = 注册的能力.get("申请.改页面");
  const 装面板 = 注册的能力.get("申请.装面板");
  const 检查面板 = 注册的能力.get("申请.检查面板");
  const 待装 = 注册的能力.get("申请.待装面板");
  const 同意 = 注册的能力.get("申请.同意");
  const 拒绝 = 注册的能力.get("申请.拒绝");
  assert.ok(
    提 && 列 && 改页面 && 装面板 && 检查面板 && 待装 && 同意 && 拒绝,
    "八个能力都要注册",
  );

  if (是坏样本) {
    const 结果 = await 改页面({
      理由: "没带页面",
      调用者: { 名字: "板块-锤子" },
    });
    if (结果.提了 === false && 结果.退回 === true) {
      console.error("申请坏样本按预期退回：改页面不带页面配置提不进去");
      退出码 = 1;
    } else {
      console.error("申请坏样本没报错：改页面不带页面配置也提进去了");
      退出码 = 0;
    }
  } else {
    // 改自己页面的申请：页面格式对、面板装了，才进待处理。
    const 甲 = await 改页面({
      页面,
      理由: "把台账放到右边",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(甲.提了, true, JSON.stringify(甲));
    assert.match(甲.编号, /^申请-/);
    assert.ok(fs.existsSync(path.join(根, 甲.文件)), "申请文件要写出来");
    const 申请文件 = JSON.parse(fs.readFileSync(path.join(根, 甲.文件), "utf8"));
    assert.match(申请文件.预览, /加：锤子-台账/);
    assert.equal(申请文件.旧页面.名字, "锤子");

    // 改别的板块的页面：退回。
    const 越界 = await 改页面({
      页面: { ...页面, 名字: "版本之子", AI: { 口子: "叹生", 板块: "版本之子" } },
      理由: "想帮它改",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(越界.提了, false);
    assert.match(越界.原因, /只能改自己的页面/);

    // 用没装的面板：退回并说清。
    const 没装 = await 改页面({
      页面: {
        ...页面,
        面板: [{ 编号: "锤子-天气", 类型: "天气", 标题: "天气", 位置: [1, 1, 4, 3] }],
      },
      理由: "加天气",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(没装.提了, false);
    assert.match(没装.原因, /面板没装：天气/);

    const 列表 = await 列({});
    assert.equal(列表.length, 1);
    assert.equal(列表[0].状态, "待处理");

    const 同意了 = await 同意({ 编号: 甲.编号 });
    assert.equal(同意了.同意了, true);
    assert.equal(存过的页面.length, 1);
    assert.deepEqual(存过的页面[0].页面, 页面);
    assert.equal((await 列({ 状态: "已同意" })).length, 1);
    assert.match(
      fs.readFileSync(path.join(根, "共享", "能力更新记录.md"), "utf8"),
      /同意锤子改页面/,
    );

    // 拒绝：记原因，通知板块。
    const 乙 = await 改页面({
      页面: { ...页面, 面板: [] },
      理由: "想清空页面",
      调用者: { 名字: "板块-锤子" },
    });
    const 拒了 = await 拒绝({ 编号: 乙.编号, 原因: "现在不换" });
    assert.equal(拒了.拒绝了, true);
    assert.equal(发过的消息.length, 1);
    const 拒后 = (await 列({})).find((项) => 项.编号 === 乙.编号);
    assert.equal(拒后.状态, "已拒绝");
    assert.equal(拒后.原因, "现在不换");

    // 代码里有网址的面板：检查不过，留在待装面板，标上原因。
    const 坏面板 = await 装面板({
      面板: "有网址",
      理由: "想联网看天气",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(坏面板.提了, false);
    assert.match(坏面板.原因, /网址|联网/);
    const 坏记录 = JSON.parse(
      fs.readFileSync(path.join(根, "界面", "待装面板", "有网址", "申请记录.json"), "utf8"),
    );
    assert.equal(坏记录.状态, "检查没过");

    // 合规的面板：进待处理；同意后挪进 界面/面板/。
    const 好面板 = await 装面板({
      面板: "天气",
      理由: "每天出门看一眼",
      调用者: { 名字: "板块-锤子" },
    });
    assert.equal(好面板.提了, true, JSON.stringify(好面板));
    assert.equal(好面板.预览截图, null, "自检里截图关着");
    assert.equal((await 待装({})).find((项) => 项.名字 === "天气").状态, "待处理");

    const 装了 = await 同意({ 编号: 好面板.编号 });
    assert.equal(装了.同意了, true);
    assert.ok(fs.existsSync(path.join(根, "界面", "面板", "天气", "面板.json")));
    assert.equal(fs.existsSync(path.join(根, "界面", "待装面板", "天气")), false);
    assert.match(
      fs.readFileSync(path.join(根, "共享", "能力更新记录.md"), "utf8"),
      /同意锤子装面板「天气」/,
    );

    // 界面里点检查：同样走检查，合格也会进待处理。
    写待装面板("小纸条", {
      代码:
        "export default function 渲染(正文) { 正文.textContent = '小纸条'; return () => {}; }\n",
    });
    const 检查 = await 检查面板({ 面板: "小纸条" });
    assert.equal(检查.合格, true, JSON.stringify(检查));
    assert.equal(检查.提了, true);

    assert.ok(事件们.some((项) => 项.名 === "申请.新"));
    assert.ok(事件们.some((项) => 项.名 === "面板.装了"));
    console.log("申请自检通过：改页面、装面板、检查、同意、拒绝都按预期");
  }
} catch (错误) {
  console.error(`申请自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 旧根;
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
