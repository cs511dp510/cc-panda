// 03b 验收：板块常驻对话、开场注入、重启续用、归档、宪法报备、记忆红线、搬归档核对。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";
import { 列出公共插件 } from "../插件/身份/生成.mjs";

// 公共插件清单不写死：直接问真项目「现在有哪些默认开的公共插件」，少一个以后加插件就红。
// 快照、硬底线是底座，不在公共清单里，但夹具要靠它们跑，所以单独补上。
const 默认公共插件 = [...列出公共插件(项目根).map((项) => 项.名字), "快照", "硬底线"];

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

async function 停(环境) {
  try {
    await 环境.装好.注册表.关全部();
  } catch {
    // 收尾出错不盖住测试结果。
  }
  环境.装好.还原根();
}

async function 收(环境) {
  await 停(环境);
  环境.临时.清理();
}

async function 说一句(环境, 对话编号, 文字, 回复) {
  const 排 = await 环境.能力("发动机.假模型.排回答");
  const 发 = await 环境.能力("发动机.发一句话");
  await 排({ 对话编号, 回答: [{ 文字: 回复 }] });

  const 说完 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  try {
    await 发({ 对话编号, 文字 });
    await 等(() => 说完.length > 0, 15000, "等对话回答");
    return 说完[0];
  } finally {
    取消();
  }
}

function 跑体检(根) {
  return spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 根], {
    cwd: 项目根,
    encoding: "utf8",
    timeout: 60000,
  });
}

function 最后一行(文本) {
  return String(文本).trimEnd().split(/\r?\n/).at(-1);
}

test("1. 最小板块：起常驻对话，开场只有身份卡、名片、两份宪法、核心职责和交接", async () => {
  const 环境 = await 起环境();
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    assert.equal(列表.length, 1);
    assert.equal(列表[0].名字, "甲");
    assert.equal(列表[0].对话编号, "板块-甲");
    assert.equal(列表[0].状态, "在");

    const 找 = await (await 环境.能力("板块.找"))({ 名字: "甲" });
    assert.ok(找, "应该找得到甲");
    const 注入 = 找.开场提示词;
    for (const 必须有 of [
      "【身份卡】",
      "常驻对话：板块-甲",
      "名片-甲",
      "【总宪法】",
      "板块宪法-甲",
      "核心职责-甲",
      "交接-甲",
    ]) {
      assert.ok(注入.includes(必须有), `开场注入里应该有「${必须有}」`);
    }
    assert.doesNotMatch(注入, /边界-甲|接口-甲|坑-甲/, "§一、§二、§五 不该注入");

    const 对话文件路径 = path.join(环境.目录们.get("甲"), ".对话.json");
    assert.ok(fs.existsSync(对话文件路径), "应该写 .对话.json");
    assert.equal(JSON.parse(fs.readFileSync(对话文件路径, "utf8")).对话编号, "板块-甲");

    const 身份卡 = fs.readFileSync(path.join(环境.目录们.get("甲"), "身份卡.md"), "utf8");
    assert.match(身份卡, /常驻对话：板块-甲/);

    const 编号 = await (await 环境.能力("板块.对话编号"))({ 名字: "甲" });
    assert.equal(编号.对话编号, "板块-甲");

    const 发动机列表 = await (await 环境.能力("发动机.列对话"))({});
    assert.ok(发动机列表.some((项) => 项.对话编号 === "板块-甲"), "发动机里应该有这条常驻对话");
  } finally {
    await 收(环境);
  }
});

test("2. 重启后接着用原来的对话编号和记录文件", async () => {
  const 环境 = await 起环境();
  const 根 = 环境.临时.根;
  try {
    const 编号 = (await (await 环境.能力("板块.对话编号"))({ 名字: "甲" })).对话编号;
    const 答 = await 说一句(环境, 编号, "第一轮", "第一轮回答");
    assert.equal(答.回复, "第一轮回答");

    // 板块每秒刷新一次，会把发动机的对话记录文件写回 .对话.json。
    await 等(
      () => {
        try {
          return Boolean(JSON.parse(fs.readFileSync(path.join(环境.目录们.get("甲"), ".对话.json"), "utf8")).记录文件);
        } catch {
          return false;
        }
      },
      5000,
      ".对话.json 记下记录文件",
    );
    const 对话文件路径 = path.join(环境.目录们.get("甲"), ".对话.json");
    const 第一次 = JSON.parse(fs.readFileSync(对话文件路径, "utf8"));
    assert.ok(第一次.记录文件, "应该记下对话记录文件");
    assert.ok(fs.existsSync(path.resolve(根, 第一次.记录文件)), "记录文件应该真的在");

    await 停(环境);

    const 装好2 = await 装插件({
      根,
      配置: 环境.临时.配置,
      插件目录: path.join(根, "插件"),
    });
    try {
      const 能力2 = (名) => 装好2.注册表.取能力(名);
      环境.能力 = 能力2;
      const 第二次 = JSON.parse(fs.readFileSync(对话文件路径, "utf8"));
      assert.equal(第二次.对话编号, 第一次.对话编号, "重启后对话编号应该不变");
      assert.equal(第二次.记录文件, 第一次.记录文件, "重启后记录文件应该不变");

      const 答2 = await 说一句(
        { ...环境, 装好: 装好2, 能力: 能力2 },
        第二次.对话编号,
        "第二轮",
        "第二轮回答",
      );
      assert.equal(答2.回复, "第二轮回答");
    } finally {
      try {
        await 装好2.注册表.关全部();
      } catch {
        // 忽略
      }
      装好2.还原根();
    }
  } finally {
    环境.临时.清理();
  }
});

test("3. 宪法改了报事件、记台账；挪进 _归档 只关对话、记录文件还在", async () => {
  const 环境 = await 起环境({ 板块们: ["甲", "乙"] });
  try {
    const 事件们 = [];
    环境.装好.总线.订阅("宪法.板块改了", (数据) => 事件们.push(数据));

    const 宪法路径 = path.join(环境.目录们.get("甲"), "宪法.md");
    fs.writeFileSync(宪法路径, "# 甲宪法\n\n板块宪法改了\n", "utf8");

    // 不手动刷新，等运行中的监听/定时扫把它抓出来。
    await 等(() => 事件们.length > 0, 8000, "等宪法改动事件");
    assert.equal(事件们[0].板块, "甲");
    assert.match(事件们[0].改前, /^sha256:/);
    assert.match(事件们[0].改后, /^sha256:/);

    const 台账路径 = path.join(环境.临时.根, "共享", "台账", "宪法改动.jsonl");
    const 台账行们 = fs
      .readFileSync(台账路径, "utf8")
      .split("\n")
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    assert.equal(台账行们.length, 1, "台账应该多一行");
    assert.equal(台账行们[0].板块, "甲");
    assert.ok(台账行们[0].谁 && 台账行们[0].时间);

    // 先聊一句，确保有对话记录文件；再挪进 _归档。
    const 编号 = (await (await 环境.能力("板块.对话编号"))({ 名字: "甲" })).对话编号;
    await 说一句(环境, 编号, "留个记录", "留好了");
    await (await 环境.能力("板块.列表"))({});
    const 对话文件 = JSON.parse(
      fs.readFileSync(path.join(环境.目录们.get("甲"), ".对话.json"), "utf8"),
    );
    const 记录文件 = path.resolve(环境.临时.根, 对话文件.记录文件);
    assert.ok(fs.existsSync(记录文件), "对话记录文件应该先存在");

    const 归档根 = path.join(环境.临时.根, "板块", "_归档");
    fs.mkdirSync(归档根, { recursive: true });
    fs.renameSync(环境.目录们.get("甲"), path.join(归档根, "甲"));

    await 等异步(
      async () => {
        const 列表 = await (await 环境.能力("发动机.列对话"))({});
        return !列表.some((项) => 项.对话编号 === 编号);
      },
      8000,
      "归档后常驻对话被关掉",
    );
    assert.equal((await (await 环境.能力("板块.列表"))({})).length, 1, "归档后列表里只剩乙");
    assert.ok(fs.existsSync(记录文件), "归档后对话记录文件不该删");
    assert.ok(
      fs.existsSync(path.join(归档根, "甲", ".对话.json")),
      "归档后 .对话.json 不该删",
    );
  } finally {
    await 收(环境);
  }
});

test("4. 记忆红线：§〇 5 KB 被拒、11 行被拒、写别人被拒，正常写有审计", async () => {
  // 0069 之后存储上限默认 0（不限）；这里把私有记忆上限显式填回 25600，证明这个开关仍然可调。
  const 环境 = await 起环境({
    板块们: ["甲", "乙"],
    额外配置: { 记忆红线: { 私有记忆上限字节: 25600 } },
  });
  try {
    const 写交接 = await 环境.能力("记忆.写交接");
    const 追加 = await 环境.能力("记忆.追加决策");
    const 读 = await 环境.能力("记忆.读");

    await assert.rejects(
      写交接({ 板块: "甲", 调用者: "甲", 内容: "长".repeat(2000) }),
      /超过|上限/,
      "5 KB 的 §〇 交接应该被拒",
    );

    const 十一行 = Array.from({ length: 11 }, (_, 序) => `第 ${序 + 1} 行`).join("\n");
    await assert.rejects(
      写交接({ 板块: "甲", 调用者: "甲", 内容: 十一行 }),
      /超过|上限|最多/,
      "一次写回 11 行应该被拒",
    );
    await assert.rejects(
      追加({ 板块: "甲", 调用者: "甲", 内容: 十一行 }),
      /超过|上限|最多/,
      "§五 一次追加 11 行应该被拒",
    );

    await assert.rejects(
      写交接({ 板块: "乙", 调用者: "甲", 内容: "合法的一行" }),
      /发纠正/,
      "写别的板块应该被拒，并提示发纠正",
    );

    await 写交接({ 板块: "甲", 调用者: "甲", 内容: "新的交接" });
    assert.match((await 读({ 板块: "甲" })).内容, /新的交接/);
    await 追加({ 板块: "甲", 调用者: "甲", 内容: "踩了个坑" });
    const 私有 = (await 读({ 板块: "甲" })).内容;
    assert.match(私有, /踩了个坑/);
    assert.match(私有, /- \d{4}-\d{2}-\d{2}：踩了个坑/);

    const 审计路径 = path.join(环境.临时.根, "data", "插件", "记忆", "审计.jsonl");
    const 审计行们 = fs
      .readFileSync(审计路径, "utf8")
      .split("\n")
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    assert.ok(审计行们.length >= 2, "正常写两次应该有两行审计");
    for (const 行 of 审计行们) {
      assert.ok(行.谁 && 行.时间 && 行.文件, `审计缺字段：${JSON.stringify(行)}`);
    }

    // 体检要看得出超红线的私有记忆。
    const 私有路径 = path.join(环境.目录们.get("甲"), "记忆", "私有记忆.md");
    fs.appendFileSync(私有路径, `\n${"撑大".repeat(15000)}\n`, "utf8");
    const 体检 = 跑体检(环境.临时.根);
    assert.notEqual(体检.status, 0, "私有记忆超过 25 KB，bin/check 应该报");
    assert.match(体检.stdout, /私有记忆\.md.*超过 25600 字节/);
  } finally {
    await 收(环境);
  }
});

test("5. 搬归档：核对不过自动退回；没有快照拒绝搬", async () => {
  const 环境 = await 起环境({ 板块们: ["甲"], 插件们: ["记忆", "快照"] });
  try {
    const 搬 = await 环境.能力("记忆.搬归档");
    const 私有路径 = path.join(环境.目录们.get("甲"), "记忆", "私有记忆.md");
    const 搬前 = fs.readFileSync(私有路径, "utf8");

    await assert.rejects(
      搬({ 板块: "甲", 调用者: "甲", 文件: "私有记忆.md", 段: "§二", __测试丢行: true }),
      /核对|搬归档失败/,
      "故意丢一行应该核对不过",
    );
    assert.equal(fs.readFileSync(私有路径, "utf8"), 搬前, "核对不过应该自动退回原样");

    const 成功 = await 搬({ 板块: "甲", 调用者: "甲", 文件: "私有记忆.md", 段: "§二" });
    assert.equal(成功.核对, "通过");
    const 搬后 = fs.readFileSync(私有路径, "utf8");
    assert.doesNotMatch(搬后, /接口-甲/, "搬走后原位置不该还留这一节内容");
    assert.match(搬后, /读 归档\//);
    const 归档文本 = fs.readFileSync(path.resolve(环境.临时.根, 成功.到), "utf8");
    assert.match(归档文本, /接口-甲/);
  } finally {
    await 收(环境);
  }

  // 没装快照：必须拒，理由说清楚。
  const 临时 = await 造临时根();
  try {
    复制插件(临时.根, "记忆");
    造板块(临时.根, "甲");
    const 装好 = await 装插件({
      根: 临时.根,
      配置: 临时.配置,
      插件目录: path.join(临时.根, "插件"),
    });
    try {
      const 搬 = await 装好.注册表.取能力("记忆.搬归档");
      await assert.rejects(
        搬({ 板块: "甲", 调用者: "甲", 文件: "私有记忆.md", 段: "§二" }),
        /没有快照，搬了退不回/,
      );
    } finally {
      await 装好.注册表.关全部();
      装好.还原根();
    }
  } finally {
    临时.清理();
  }
});

test("6. bin/check 通过；手改身份卡后报错", async () => {
  const 环境 = await 起环境();
  try {
    const 第一次 = 跑体检(环境.临时.根);
    assert.equal(第一次.status, 0, `真板块上 bin/check 应该通过：\n${第一次.stdout}\n${第一次.stderr}`);
    assert.equal(最后一行(第一次.stdout), "体检通过");

    const 身份卡路径 = path.join(环境.目录们.get("甲"), "身份卡.md");
    fs.appendFileSync(身份卡路径, "这一行是手改的\n", "utf8");
    const 第二次 = 跑体检(环境.临时.根);
    assert.notEqual(第二次.status, 0, "手改身份卡后 bin/check 应该报错");
    assert.match(第二次.stdout, /「甲」的身份卡被手改过/);
  } finally {
    await 收(环境);
  }
});
