// 09 验收：总钟的暂停/负载/余额三道闸；
// 发消息进待发、拒密钥、bin/outbox 同意发并记台账。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";
import { 建发消息 } from "../插件/发消息/核心.mjs";

const 默认插件们 = [
  "发动机",
  "身份",
  "板块",
  "共享层",
  "交流",
  "记忆",
  "总钟",
  "发消息",
];

// 测试不拿这台机器真实的内存压力做判断；需要假负载时再改。
process.env["叹生_假负载"] = "5";
process.env["叹生_假内存"] = "10";

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆", "项目记忆"), { recursive: true });
  fs.mkdirSync(path.join(目录, "记忆", "归档"), { recursive: true });
  fs.mkdirSync(path.join(目录, "技能"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify(
      {
        名字,
        模型: { 提供方: "假", 型号: "假" },
        专属插件: [],
      },
      null,
      2,
    ),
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
      `旧交接-${名字}`,
      "",
      "## §一 职责边界",
      "",
      `边界-${名字}`,
      "",
      "## §二 现状与接口",
      "",
      `接口-${名字}`,
      "",
      "## §五 决策与坑",
      "",
      `旧坑-${名字}`,
      "",
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(
    path.join(目录, "心跳.md"),
    名字 === "脑壳"
      ? "每天 21:00 → 回顾今天，写交接\n每周日 20:00 → 开周会\n"
      : 名字 === "版本之子"
        ? "每周一 10:00 → 巡检磁盘\n每天 03:00 → 备份\n"
        : 名字 === "复盘"
          ? "每周一 09:00 → 看证件、合同快到期没有\n"
          : "",
    "utf8",
  );
  return 目录;
}

async function 等工具装好(环境) {
  const 列表 = await (await 环境.能力("板块.列表"))({});
  for (const 项 of 列表) {
    await 等异步(
      async () => {
        const 看 = await 环境.能力("发动机.看对话");
        const 信息 = await 看({ 对话编号: 项.对话编号 });
        const 工具 = Array.isArray(信息?.工具) ? 信息.工具 : [];
        return 工具.includes("发对外消息");
      },
      20000,
      `等「${项.名字}」装上发消息工具`,
    );
  }
  return 列表;
}

async function 起环境({ 板块们 = ["脑壳", "锤子", "版本之子", "复盘"], 额外插件们 = [] } = {}) {
  const 临时 = await 造临时根({
    额外配置: {
      总钟: { 间隔毫秒: 3600000, 采样次数: 1, 采样间隔毫秒: 1 },
    },
  });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of 板块们) 造板块(临时.根, 名字);
  for (const 名字 of [...默认插件们, ...额外插件们]) 复制插件(临时.根, 名字);

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }

  const 环境 = { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
  环境.列表 = await 等工具装好(环境);
  return 环境;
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

function 找板块(环境, 名字) {
  const 项 = 环境.列表.find((板) => 板.名字 === 名字);
  assert.ok(项, `应该有板块「${名字}」`);
  return 项;
}

async function 排(环境, 对话编号, 回答们) {
  const 排回答 = await 环境.能力("发动机.假模型.排回答");
  await 排回答({ 对话编号, 回答: 回答们 });
}

async function 读记录(环境, 对话编号) {
  const 看 = await 环境.能力("发动机.看对话");
  const 信息 = await 看({ 对话编号 });
  if (!信息?.记录文件) return "";
  try {
    return fs.readFileSync(信息.记录文件, "utf8");
  } catch {
    return "";
  }
}

function 读台账(环境) {
  const 文件 = path.join(环境.临时.根, "共享", "台账", "消息.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 取明天() {
  const 日期 = new Date();
  日期.setDate(日期.getDate() + 1);
  日期.setHours(18, 0, 0, 0);
  return `${日期.getFullYear()}-${String(日期.getMonth() + 1).padStart(2, "0")}-${String(
    日期.getDate(),
  ).padStart(2, "0")} 18:00`;
}

test("1. 总钟：默认暂停；删掉就叫；负载 95 连重活停；余额用完全停", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境, "脑壳");
    const 锤子 = 找板块(环境, "锤子");
    const 版本之子 = 找板块(环境, "版本之子");
    const 暂停路径 = path.join(环境.临时.根, "data", "暂停");
    assert.ok(fs.existsSync(暂停路径), "总钟第一次启动要建好 data/暂停");

    const 二十一点 = new Date();
    二十一点.setHours(21, 0, 0, 0);
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到" }]);
    const 前 = await 读记录(环境, 脑壳.对话编号);
    const 暂停结果 = await (await 环境.能力("总钟.敲一次"))({
      现在: 二十一点.toISOString(),
    });
    assert.equal(暂停结果.挡住, "暂停");
    assert.equal(await 读记录(环境, 脑壳.对话编号), 前, "暂停时不该叫醒脑壳");

    fs.rmSync(暂停路径, { force: true });
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到" }]);
    const 叫醒 = await (await 环境.能力("总钟.敲一次"))({ 现在: 二十一点.toISOString() });
    assert.equal(叫醒.敲了, 1, `应该叫醒一次：${JSON.stringify(叫醒)}`);
    await 等异步(
      async () => (await 读记录(环境, 脑壳.对话编号)).includes("到点了：回顾今天，写交接"),
      20000,
      "等脑壳收到心跳",
    );

    fs.writeFileSync(path.join(环境.临时.根, "板块", "锤子", "心跳.md"), "每天 22:00 → 测试负载\n", "utf8");
    const 二十二点 = new Date();
    二十二点.setHours(22, 0, 0, 0);
    const 太高 = [];
    const 取消 = 环境.装好.总线.订阅("负载.太高", (数据) => 太高.push(数据));
    try {
      process.env["叹生_假负载"] = "95";
      const 负载结果 = await (await 环境.能力("总钟.敲一次"))({
        现在: 二十二点.toISOString(),
      });
      assert.equal(负载结果.挡住, "负载");
      assert.equal(太高.length, 1, "95% 要发一次 负载.太高");
      assert.equal(太高[0].重活, true);
    } finally {
      取消();
      process.env["叹生_假负载"] = "5";
    }

    await 排(环境, 锤子.对话编号, [{ 文字: "收到" }]);
    const 恢复负载 = await (await 环境.能力("总钟.敲一次"))({
      现在: 二十二点.toISOString(),
    });
    assert.equal(恢复负载.敲了, 1, "负载降下来以后要能叫");
    await 等异步(
      async () => (await 读记录(环境, 锤子.对话编号)).includes("到点了：测试负载"),
      20000,
      "等锤子收到负载测试的心跳",
    );

    const 总线 = 环境.装好.总线;
    总线.发("对话.出错", { 错误: "insufficient quota: 余额不足", 对话编号: "对话-余额" });
    const 余额停 = path.join(环境.临时.根, "data", "插件", "总钟", "余额停");
    await 等(() => fs.existsSync(余额停), 5000, "等余额停文件");
    assert.match(
      fs.readFileSync(path.join(环境.临时.根, "共享", "待办板.md"), "utf8"),
      /要主人处理：模型额度可能用完了/,
    );

    fs.writeFileSync(path.join(环境.临时.根, "板块", "锤子", "心跳.md"), "每天 23:00 → 测试余额\n", "utf8");
    const 二十三点 = new Date();
    二十三点.setHours(23, 0, 0, 0);
    await 排(环境, 锤子.对话编号, [{ 文字: "收到" }]);
    const 余额结果 = await (await 环境.能力("总钟.敲一次"))({
      现在: 二十三点.toISOString(),
    });
    assert.equal(余额结果.挡住, "余额");

    const 交流发 = await 环境.能力("交流.发");
    const 派单 = await 交流发({
      对方: "版本之子",
      类型: "派单",
      现象: "现在没测",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      调用者: { 名字: "锤子" },
    });
    assert.match(派单.结果, /^已退回: 额度用完，先停/);

    fs.rmSync(余额停, { force: true });
    await 排(环境, 版本之子.对话编号, [{ 文字: "收到" }]);
    const 恢复 = await 交流发({
      对方: "版本之子",
      类型: "派单",
      同一件事: "事-余额恢复",
      现象: "现在没测",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      调用者: { 名字: "锤子" },
    });
    assert.equal(恢复.结果, "已送达", "删掉余额停以后派单要恢复");
  } finally {
    await 收(环境);
  }
});

test("5. 发消息进待发，密钥直接拒；bin/outbox 同意发并记台账", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生发消息测试-"));
  try {
    const 发消息 = 建发消息({ 根, 配置: {} });
    const 干净 = await 发消息.发({
      平台: "飞书",
      给谁: "测试的人",
      内容: "下午三点碰一下。",
    });
    assert.equal(干净.结果, "已进待发，等主人看");
    assert.equal(干净.待发, true);
    const 文件 = path.join(根, 干净.文件);
    assert.ok(fs.existsSync(文件));
    assert.match(fs.readFileSync(文件, "utf8"), /^状态：待发/);

    const 密钥 = await 发消息.发({
      平台: "飞书",
      给谁: "测试",
      内容: "sk-" + "A".repeat(24),
    });
    assert.match(密钥.结果, /^已拒: .*密钥/);
    assert.equal(密钥.待发, false);
    assert.equal(fs.readdirSync(path.join(根, "共享", "待发")).length, 1, "被拒的不该写文件");

    const 结果 = spawnSync(
      process.execPath,
      [path.join(项目根, "bin", "outbox"), 干净.文件, "--发", "--根", 根],
      { encoding: "utf8", cwd: 项目根 },
    );
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.match(fs.readFileSync(文件, "utf8"), /^状态：主人同意发/);
    const 台账 = path.join(根, "共享", "台账", "对外消息.jsonl");
    const 行 = fs
      .readFileSync(台账, "utf8")
      .split(/\r?\n/)
      .filter((项) => 项.trim())
      .map((项) => JSON.parse(项));
    assert.equal(行.length, 1);
    assert.equal(行[0].状态, "已同意，通道未接");
    assert.equal(行[0].平台, "飞书");
    assert.equal(行[0].给谁, "测试的人");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

