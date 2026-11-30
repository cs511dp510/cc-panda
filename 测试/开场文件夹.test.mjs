// 开场文件夹：放进去自动读、每一轮重读、板块改不了、申请同意后能改、开关能关。
// 用真 pi + pi 自带的假模型；文件都放临时目录，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  合设置,
  建板块管家,
  读默认设置,
  造开场提示词,
} from "../插件/板块/核心.mjs";
import { 造检查 } from "../插件/硬底线/index.js";
import { 造每轮重读钩子 } from "../插件/发动机/index.js";
import { 复制插件, 等, 装插件, 造临时根 } from "./工具.mjs";

const 板块默认设置 = 合设置(读默认设置(path.join(process.cwd(), "插件", "板块")), {});

function 写(根, 相对, 内容) {
  const 文件 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 建板块(根, 名字) {
  写(根, `板块/${名字}/名片.md`, `# ${名字}\n\n名片${名字}\n`);
  写(根, `板块/${名字}/宪法.md`, `# ${名字}宪法\n\n宪法内容${名字}\n`);
  写(根, `板块/${名字}/身份卡.md`, `# 身份卡\n\n身份卡${名字}\n`);
  写(根, `板块/${名字}/板块画像.md`, `# 板块画像\n\n画像${名字}\n`);
  写(
    根,
    `板块/${名字}/记忆/私有记忆.md`,
    [
      "# 私有记忆",
      "",
      "## 核心职责",
      "",
      `核心职责${名字}`,
      "",
      "## §〇 当前交接",
      "",
      `交接${名字}`,
      "",
    ].join("\n"),
  );
  写(
    根,
    `板块/${名字}/配置.json`,
    JSON.stringify({ 名字, 模型: { 提供方: "假", 型号: "假" } }, null, 2),
  );
}

/** 造一个带两个板块和开场文件的临时根。 */
function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生开场测试-"));
  建板块(根, "锤子");
  建板块(根, "脑壳");
  写(根, "宪法/总宪法.md", "# 总宪法\n\n总宪法内容\n");
  写(根, "开场/01-a.md", "共用第一条\n");
  写(根, "开场/_说明.md", "这个说明不该被读\n");
  写(根, "板块/锤子/开场/02-b.md", "锤子第二条\n");
  写(根, "板块/锤子/开场/_说明.md", "锤子的说明不该被读\n");
  写(根, "板块/脑壳/开场/_说明.md", "脑壳的说明不该被读\n");
  return 根;
}

function 清根(根) {
  fs.rmSync(根, { recursive: true, force: true });
}

async function 起整套() {
  const 临时 = await 造临时根();
  const 根 = 造根();
  // 配置和端口用 造临时根 给的那份，搬进同一个根里。
  fs.mkdirSync(path.join(根, "config"), { recursive: true });
  fs.copyFileSync(临时.配置路径, path.join(根, "config", "本机.json"));

  for (const 名字 of ["发动机", "板块", "硬底线", "申请", "快照", "身份"]) {
    复制插件(根, 名字);
  }
  const 装好 = await 装插件({ 根, 配置: 临时.配置, 插件目录: path.join(根, "插件") });
  const 跳过 = 装好.注册表.跳过();
  if (跳过.length > 0) throw new Error(`插件没装上：${JSON.stringify(跳过)}`);

  return {
    根,
    临时,
    装好,
    能力: (名) => 装好.注册表.取能力(名),
    async 收() {
      try {
        await 装好.注册表.关全部();
      } catch {
        // 收尾出错不盖住测试结果。
      }
      装好.还原根();
      清根(根);
      临时.清理();
    },
  };
}

test("1. 共用和板块的开场都读到，按名字排好；下划线开头的不读", () => {
  const 根 = 造根();
  try {
    const 锤子 = 造开场提示词(根, path.join(根, "板块", "锤子"), 板块默认设置);
    const 脑壳 = 造开场提示词(根, path.join(根, "板块", "脑壳"), 板块默认设置);

    assert.ok(锤子.includes("【开场 · 01-a.md】\n共用第一条"), "锤子要有共用的 01-a");
    assert.ok(锤子.includes("【开场 · 02-b.md】\n锤子第二条"), "锤子要有自己的 02-b");
    assert.ok(
      锤子.indexOf("【开场 · 01-a.md】") < 锤子.indexOf("【开场 · 02-b.md】"),
      "共用在前、板块在后",
    );
    assert.ok(锤子.indexOf("【总宪法】") < 锤子.indexOf("【开场 · 01-a.md】"));
    assert.ok(锤子.indexOf("【开场 · 02-b.md】") < 锤子.indexOf("【板块宪法】"));

    assert.ok(脑壳.includes("【开场 · 01-a.md】"), "脑壳也要有共用的 01-a");
    assert.ok(!脑壳.includes("02-b.md"), "脑壳不该读到锤子的 02-b");
    assert.ok(!锤子.includes("说明不该被读"), "下划线开头的 _说明.md 不该读");
  } finally {
    清根(根);
  }
});

test("2. 单个开场文件超上限就截断，带「后面截掉了」", () => {
  const 根 = 造根();
  try {
    const 提示词 = 造开场提示词(根, path.join(根, "板块", "锤子"), {
      ...板块默认设置,
      单个开场文件上限字: 4,
      开场总上限字: 10000,
    });
    assert.ok(提示词.includes("（后面截掉了，原文见 开场/01-a.md）"));
    assert.ok(提示词.includes("共用第一"), "上限内那几个字留着");
    assert.ok(!提示词.includes("共用第一条"), "超过上限的部分截掉了");
  } finally {
    清根(根);
  }
});

test("3. 改了开场文件，下一轮系统提示换成新内容，工具说明还在", async () => {
  const 环境 = await 起整套();
  try {
    const 锤子目录 = path.join(环境.根, "板块", "锤子");
    const 旧开场 = 造开场提示词(环境.根, 锤子目录, 板块默认设置);
    const 状态 = { 上次: 旧开场 };
    const 钩子 = 造每轮重读钩子({
      取能力: async (名) => {
        assert.equal(名, "板块.开场提示词");
        return async () => 造开场提示词(环境.根, 锤子目录, 板块默认设置);
      },
      能力名: "板块.开场提示词",
      参数: { 名字: "锤子" },
      状态,
      调用者: { 对话编号: "试一下", 名字: "板块-锤子" },
    });

    fs.writeFileSync(path.join(环境.根, "开场", "01-a.md"), "改过之后的新内容\n", "utf8");
    const 工具说明 = "\n\n【工具说明】read write edit bash";
    const 这一轮 = await 钩子({ systemPrompt: `${旧开场}${工具说明}` });
    assert.ok(这一轮?.systemPrompt, "应该在改完之后返回新的系统提示");
    assert.ok(这一轮.systemPrompt.includes("改过之后的新内容"), "系统提示里要是新内容");
    assert.ok(!这一轮.systemPrompt.includes("共用第一条"), "旧内容要整段换掉");
    assert.ok(这一轮.systemPrompt.includes("【工具说明】read write edit bash"), "pi 的工具说明不能动");

    // 下一轮拿这次用的开场去找、去换；内容没变就什么都不改。
    const 下一轮 = await 钩子({ systemPrompt: 这一轮.systemPrompt });
    assert.equal(下一轮, undefined, "内容没变不用再换");

    // 真的开一条板块常驻对话，确认 pi 认这个钩子，这一轮能正常说完。
    const 找 = await 环境.能力("板块.找");
    const 锤子 = await 找({ 名字: "锤子" });
    assert.ok(锤子?.对话编号, "锤子的常驻对话应该已经起来了");
    fs.writeFileSync(path.join(环境.根, "开场", "01-a.md"), "再说一句用的新内容\n", "utf8");

    const 排 = await 环境.能力("发动机.假模型.排回答");
    await 排({ 对话编号: 锤子.对话编号, 回答: [{ 文字: "接着说" }] });
    const 说完 = [];
    const 出错 = [];
    const 退说完 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 说完.push(数据);
    });
    const 退出错 = 环境.装好.总线.订阅("对话.出错", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 出错.push(数据);
    });
    try {
      const 发 = await 环境.能力("发动机.发一句话");
      await 发({ 对话编号: 锤子.对话编号, 文字: "再说一句" });
      await 等(() => 说完.length > 0 || 出错.length > 0, 20000, "板块这一轮说完");
      assert.deepEqual(出错, [], `板块这一轮不该出错：${JSON.stringify(出错)}`);
      assert.equal(说完[0]?.回复, "接着说");
    } finally {
      退说完();
      退出错();
    }
  } finally {
    await 环境.收();
  }
});

test("4. 板块写开场被拦，读不拦；开关关掉就放行", async () => {
  const 环境 = await 起整套();
  try {
    const 检查 = await 环境.能力("硬底线.检查");
    const 写文件 = await 检查({
      名字: "锤子",
      工具名: "write",
      参数: { path: "板块/锤子/开场/x.md", content: "x" },
      工作目录: 环境.根,
    });
    assert.equal(写文件.放行, false, "write 写板块开场应该拦");
    assert.ok(写文件.理由.includes("申请改开场"), "理由要告诉板块怎么申请");

    const 写共用 = await 检查({
      名字: "锤子",
      工具名: "bash",
      参数: { command: "echo x > 开场/y.md" },
      工作目录: 环境.根,
    });
    assert.equal(写共用.放行, false, "bash 往共用开场写应该拦");

    const 读 = await 检查({
      名字: "锤子",
      工具名: "read",
      参数: { path: "开场/01-a.md" },
      工作目录: 环境.根,
    });
    assert.equal(读.放行, true, "读开场不该拦");

    const 关掉 = 造检查({ 根: 环境.根, 设置: { 保护开场文件夹: false } });
    const 再写 = 关掉({
      名字: "锤子",
      工具名: "write",
      参数: { path: "板块/锤子/开场/x.md", content: "x" },
      工作目录: 环境.根,
    });
    assert.equal(再写.放行, true, "保护开关关掉以后应该按老样子放行");
  } finally {
    await 环境.收();
  }
});

test("5. 申请改开场进 共享/申请/；同意后文件变成新全文", async () => {
  const 环境 = await 起整套();
  try {
    const 申请目录 = path.join(环境.根, "共享", "申请");
    const 申请前 = fs.existsSync(申请目录) ? fs.readdirSync(申请目录).length : 0;

    const 申请 = await 环境.能力("申请.改开场");
    const 提了 = await 申请({
      文件名: "02-b.md",
      新全文: "同意之后的新全文\n",
      理由: "测试一下改开场",
      调用者: { 名字: "锤子" },
    });
    assert.equal(提了.提了, true, `申请应该提上去：${JSON.stringify(提了)}`);

    const 文件们 = fs.readdirSync(申请目录).filter((名) => 名.endsWith(".json"));
    assert.equal(文件们.length, 申请前 + 1, "共享/申请/ 应该多一条");

    const 这条 = JSON.parse(
      fs.readFileSync(path.join(申请目录, `${提了.编号}.json`), "utf8"),
    );
    assert.equal(这条.类型, "改开场");
    assert.equal(这条.路径, "板块/锤子/开场/02-b.md");
    assert.ok(这条.预览.includes("锤子第二条"), "预览里要有旧内容");
    assert.ok(这条.预览.includes("同意之后的新全文"), "预览里要有新内容");

    const 同意 = await 环境.能力("申请.同意");
    const 结果 = await 同意({ 编号: 提了.编号 });
    assert.equal(结果.同意了, true);
    assert.equal(
      fs.readFileSync(path.join(环境.根, "板块", "锤子", "开场", "02-b.md"), "utf8"),
      "同意之后的新全文\n",
      "同意后文件要变成新全文",
    );
  } finally {
    await 环境.收();
  }
});

test("6. 每轮重读开关关掉，板块开会话时就不带重读", async () => {
  async function 开一次(值) {
    const 根 = 造根();
    const 开的参数 = [];
    const 取能力 = async (名) => {
      if (名 === "身份.生成") {
        return () => ({ 身份卡: "身份卡", 板块画像: "板块画像" });
      }
      if (名 === "发动机.开对话") {
        return async (参数) => {
          开的参数.push(参数);
          return { 对话编号: "板块-锤子", 记录文件: null };
        };
      }
      if (名 === "发动机.关对话") return async () => ({ 已关闭: true });
      return null;
    };
    const 管家 = 建板块管家({
      根,
      配置: { 每轮重读开场: 值 },
      取能力,
      发事件: () => {},
    });
    try {
      await 管家.刷新();
      return 开的参数.find((参数) => 参数.名字 === "板块-锤子");
    } finally {
      管家.清理();
      清根(根);
    }
  }

  const 开着 = await 开一次(true);
  assert.equal(开着.每轮重读能力, "板块.开场提示词");
  assert.deepEqual(开着.每轮重读参数, { 名字: "锤子" });

  const 关着 = await 开一次(false);
  assert.equal(关着.每轮重读能力, undefined, "关掉以后不带重读能力");
  assert.equal(关着.每轮重读参数, undefined, "关掉以后不带重读参数");

  // 开场文件夹开关关掉，就按老样子不注入开场文件。
  const 根 = 造根();
  try {
    const 提示词 = 造开场提示词(根, path.join(根, "板块", "锤子"), {
      ...板块默认设置,
      开场文件夹: false,
    });
    assert.ok(!提示词.includes("【开场 ·"), "关掉以后不读开场文件夹");
    assert.ok(提示词.includes("【身份卡】"), "老样子那几样还在");
  } finally {
    清根(根);
  }
});
