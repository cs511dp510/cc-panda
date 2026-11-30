// 0062：记忆的六个能力里，五个登记成板块能直接调的公共工具（块 1）。
// 全部用临时目录；对话用真 pi + 假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";
import { 列出公共插件 } from "../插件/身份/生成.mjs";

// 公共插件清单不写死：问真项目现在有哪些默认开的公共插件。
// 快照、硬底线是底座，不在公共清单里，但夹具要靠它们跑，所以单独补上。
const 默认公共插件 = [...列出公共插件(项目根).map((项) => 项.名字), "快照", "硬底线"];

// 要登记出来的工具：块 1 的五个，加 0069 的「写项目记忆节」。
const 六个工具 = ["读记忆", "写交接", "追加决策", "写项目记忆", "写项目记忆节", "搬归档"];

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆"), { recursive: true });
  fs.writeFileSync(
    path.join(目录, "名片.md"),
    `# ${名字}\n\n## 擅长什么\n\n- 名片-${名字}\n`,
    "utf8",
  );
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
      `坑-${名字}`,
      "",
    ].join("\n"),
    "utf8",
  );
  return 目录;
}

async function 起环境({ 板块们 = ["甲"], 插件们 = 默认公共插件, 额外配置 } = {}) {
  const 临时 = await 造临时根({ 额外配置 });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of 插件们) 复制插件(临时.根, 名字);
  const 目录们 = new Map();
  for (const 名字 of 板块们) 目录们.set(名字, 造板块(临时.根, 名字));

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }
  return {
    临时,
    装好,
    目录们,
    能力: (名) => 装好.注册表.取能力(名),
  };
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

function 读行们(路径) {
  if (!fs.existsSync(路径)) return [];
  return fs
    .readFileSync(路径, "utf8")
    .split("\n")
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

/** 等板块常驻对话带上某个工具（记忆可能比板块晚装，工具变了会重开对话）。 */
async function 等工具上桌(环境, 对话编号, 工具名) {
  const 看 = await 环境.能力("发动机.看对话");
  await 等异步(
    async () => {
      try {
        const 信息 = await 看({ 对话编号 });
        return Array.isArray(信息?.工具) && 信息.工具.includes(工具名);
      } catch {
        return false;
      }
    },
    10000,
    `常驻对话「${对话编号}」带上工具「${工具名}」`,
  );
}

/** 给板块常驻对话排一次假回答，发一句话，等它说完。 */
async function 说一句(环境, 对话编号, 文字, 回答) {
  const 排 = await 环境.能力("发动机.假模型.排回答");
  const 发 = await 环境.能力("发动机.发一句话");
  await 排({ 对话编号, 回答 });

  const 说完 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  try {
    await 发({ 对话编号, 文字 });
    await 等(() => 说完.length > 0, 20000, "等对话回答");
    return 说完[0];
  } finally {
    取消();
  }
}

test("1. 六个记忆工具登记成公共工具，开关默认开着", async () => {
  const 环境 = await 起环境();
  try {
    const 列 = await 环境.能力("发动机.工具列表");
    const 工具们 = (await 列()).filter((项) => 项.来源插件 === "记忆");
    for (const 名字 of 六个工具) {
      const 项 = 工具们.find((一) => 一.工具名 === 名字);
      assert.ok(项, `工具列表里应该有「${名字}」：${JSON.stringify(工具们)}`);
      assert.equal(项.类型, "公共", `「${名字}」应该登记成公共工具`);
    }
    assert.equal(工具们.length, 6, `记忆应该只登记这六个工具：${JSON.stringify(工具们)}`);
  } finally {
    await 收(环境);
  }
});

test("2. 假模型调「写交接」：盘上文件真变、审计多一行、快照在", async () => {
  const 环境 = await 起环境();
  const 根 = 环境.临时.根;
  try {
    const 编号 = (await (await 环境.能力("板块.对话编号"))({ 名字: "甲" })).对话编号;
    await (await 环境.能力("板块.找"))({ 名字: "甲" });
    await 等工具上桌(环境, 编号, "写交接");

    const 私有路径 = path.join(环境.目录们.get("甲"), "记忆", "私有记忆.md");
    const 审计路径 = path.join(根, "data", "插件", "记忆", "审计.jsonl");
    const 快照台账 = path.join(根, "data", "插件", "快照", "台账.jsonl");
    const 审计前 = 读行们(审计路径).length;
    const 快照前 = 读行们(快照台账).length;

    const 合规 = [
      "### 干到哪",
      "把记忆工具登记出来。",
      "",
      "### 下一步",
      "验收。",
    ].join("\n");
    const 答 = await 说一句(环境, 编号, "写一下交接", [
      { 工具: "写交接", 参数: { 内容: 合规 } },
      { 文字: "写好了" },
    ]);
    assert.match(答.回复 ?? "", /写好了|写好/, "模型应该收到工具结果并回话");

    const 文件 = fs.readFileSync(私有路径, "utf8");
    assert.match(文件, /把记忆工具登记出来/, "盘上的私有记忆应该真变了");

    const 审计行们 = 读行们(审计路径);
    assert.equal(审计行们.length, 审计前 + 1, "审计应该多一行");
    const 最后 = 审计行们.at(-1);
    assert.equal(最后.谁, "甲", "审计的谁应该是自己板块");
    assert.match(最后.文件, /私有记忆\.md/);
    assert.match(最后.动作, /§〇 交接/);

    const 快照行们 = 读行们(快照台账);
    assert.equal(快照行们.length, 快照前 + 1, "快照台账应该多一行");
    const 快照行 = 快照行们.at(-1);
    assert.match(快照行.路径, /私有记忆\.md/);
    assert.ok(
      快照行.快照位置 && fs.existsSync(path.resolve(根, 快照行.快照位置)),
      "快照文件应该真的在盘上",
    );
  } finally {
    await 收(环境);
  }
});

test("3. 开关关掉就一个工具也不登记", async () => {
  const 环境 = await 起环境({ 额外配置: { 记忆: { 登记工具给板块: false } } });
  try {
    const 列 = await 环境.能力("发动机.工具列表");
    const 工具们 = (await 列()).filter((项) => 项.来源插件 === "记忆");
    assert.equal(工具们.length, 0, `开关关掉不该登记：${JSON.stringify(工具们)}`);
  } finally {
    await 收(环境);
  }
});

test("4. 写超过 4KB 的交接被拒，文件没变", async () => {
  const 环境 = await 起环境();
  try {
    const 编号 = (await (await 环境.能力("板块.对话编号"))({ 名字: "甲" })).对话编号;
    await (await 环境.能力("板块.找"))({ 名字: "甲" });
    await 等工具上桌(环境, 编号, "写交接");

    const 私有路径 = path.join(环境.目录们.get("甲"), "记忆", "私有记忆.md");
    const 写前 = fs.readFileSync(私有路径, "utf8");

    // 2000 个汉字约 6 KB，超过 4KB 红线；且行数不多，先撞字节上限。
    const 超长 = "长".repeat(2000);
    const 答 = await 说一句(环境, 编号, "写一篇很长的交接", [
      { 工具: "写交接", 参数: { 内容: 超长 } },
      { 文字: "看到了拒绝" },
    ]);
    assert.match(答.回复 ?? "", /看到了拒绝/, "模型应该收到拒绝结果");

    assert.equal(fs.readFileSync(私有路径, "utf8"), 写前, "被拒以后文件不能变");
  } finally {
    await 收(环境);
  }
});
