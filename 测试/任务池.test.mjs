// 任务池验收：派单进池、判紧急、空位提醒、领任务、自动回执、关掉后照旧直送。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";

const 默认插件们 = ["发动机", "身份", "板块", "共享层", "交流", "任务池"];

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  const 配置 = { 名字, 模型: { 提供方: "假", 型号: "假" } };
  if (名字 === "锤子") 配置.专属插件 = ["任务池"];
  fs.writeFileSync(path.join(目录, "配置.json"), JSON.stringify(配置, null, 2), "utf8");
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

async function 起环境({ 任务池设置 = {}, 板块们 = ["脑壳", "锤子"] } = {}) {
  const 临时 = await 造临时根();
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  临时.配置.任务池 = {
    判紧急: false,
    空位提醒: false,
    哪些板块: ["锤子"],
    ...任务池设置,
  };
  for (const 名字 of 板块们) 造板块(临时.根, 名字);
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

  // 等锤子把交流工具和任务池工具都装上，免得测到一半对话又被重开。
  await 等异步(
    async () => {
      const 列表 = await (await 环境.能力("板块.列表"))({});
      const 锤子 = 列表.find((项) => 项.名字 === "锤子");
      if (!锤子?.对话编号) return false;
      const 信息 = await (await 环境.能力("发动机.看对话"))({ 对话编号: 锤子.对话编号 });
      const 工具 = Array.isArray(信息?.工具) ? 信息.工具 : [];
      return 工具.includes("发消息给板块") && 工具.includes("看任务池") && 工具.includes("领任务");
    },
    15000,
    "等锤子装上交流工具和任务池工具",
  );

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

async function 找板块(环境, 名字) {
  const 列表 = await (await 环境.能力("板块.列表"))({});
  const 找到 = 列表.find((项) => 项.名字 === 名字);
  assert.ok(找到?.对话编号, `「${名字}」应该起好了常驻对话`);
  return 找到;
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

/** 让对话跑一轮：先排好回答，发一句话，等这一轮说完。 */
async function 跑一轮(环境, 对话编号, 回答们, 文字) {
  await 排(环境, 对话编号, 回答们);
  const 说完 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  try {
    const 发 = await 环境.能力("发动机.发一句话");
    await 发({ 对话编号, 文字 });
    await 等(() => 说完.length > 0, 20000, "等对话跑完一轮");
    return 说完[0];
  } finally {
    取消();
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

function 任务文件们(环境) {
  const 目录 = path.join(环境.临时.根, "共享", "任务池");
  if (!fs.existsSync(目录)) return [];
  return fs
    .readdirSync(目录)
    .filter((名) => /^\d+\.md$/u.test(名))
    .sort();
}

function 读任务(环境, 编号) {
  return fs.readFileSync(path.join(环境.临时.根, "共享", "任务池", `${编号}.md`), "utf8");
}

async function 派一单(环境, 现象) {
  const 发 = await 环境.能力("交流.发");
  return 发({
    对方: "锤子",
    类型: "派单",
    现象,
    照哪做: "照任务单做",
    怎么验: "跑一下看到通过",
    回一句: "做完回一句",
    调用者: { 名字: "脑壳" },
  });
}

test("1. 脑壳给锤子派单进任务池，锤子主对话没收到这张单", async () => {
  const 环境 = await 起环境({ 任务池设置: { 判紧急: false, 空位提醒: false } });
  try {
    const 派 = await 派一单(环境, "进池标记-甲");
    assert.equal(派.结果, "已送达");

    const 文件们 = 任务文件们(环境);
    assert.equal(文件们.length, 1, `任务池里应该多一个文件，实际：${文件们.join("、")}`);
    const 文本 = 读任务(环境, "0001");
    assert.match(文本, /- 状态: 待领/);
    assert.ok(文本.includes(`- 消息编号: ${派.消息编号}`), "要记下原派单的消息编号");
    assert.match(文本, /- 谁派的: 脑壳/);
    assert.match(文本, /- 给谁: 锤子/);
    assert.ok(文本.includes("进池标记-甲"), "派单原文要在文件里");

    const 行们 = 读台账(环境);
    assert.ok(
      行们.some((行) => 行.编号 === 派.消息编号 && 行.动作 === "送达"),
      "台账照旧要记送达",
    );
    assert.ok(
      行们.some((行) => 行.编号 === 派.消息编号 && 行.动作 === "进池"),
      "台账还要记一行进池",
    );

    const 锤子 = await 找板块(环境, "锤子");
    const 记录 = await 读记录(环境, 锤子.对话编号);
    assert.ok(!记录.includes("进池标记-甲"), "锤子主对话不该收到这张单");
  } finally {
    await 收(环境);
  }
});

test("2. 判紧急读假模型的第一行和第二行", async () => {
  const 环境 = await 起环境({
    任务池设置: {
      判紧急: true,
      判紧急模型: { 提供方: "假", 型号: "假" },
      空位提醒: false,
    },
  });
  try {
    // 先按任务池会用的编号把对话开好、排好回答；任务池再开时拿到的是同一条。
    const 开 = await 环境.能力("发动机.开对话");
    await 开({
      名字: "任务池-判紧急",
      开场提示词: "",
      对话编号: "任务池-判紧急-0001",
      工具: [],
      模型: { 提供方: "假", 型号: "假" },
    });
    await 排(环境, "任务池-判紧急-0001", [{ 文字: "紧急\n是 bug" }]);

    const 放 = await 环境.能力("任务池.放");
    const 进 = await 放({
      消息编号: "判紧急-1",
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：按钮坏了\n照哪做：修\n怎么验：点一下\n回一句：好了",
    });
    assert.equal(进.编号, "0001");

    await 等(
      () => /- 紧急: (紧急|普通|没判)/u.test(读任务(环境, "0001")) && !/- 紧急: 没判/u.test(读任务(环境, "0001")),
      15000,
      "等判紧急写回文件",
    );
    const 文本 = 读任务(环境, "0001");
    assert.match(文本, /- 紧急: 紧急/);
    assert.match(文本, /- 紧急理由: 是 bug/);
  } finally {
    await 收(环境);
  }
});

test("3. 说完一轮有待领就提醒一次；池子没变不再提醒", async () => {
  const 环境 = await 起环境({
    任务池设置: { 判紧急: false, 空位提醒: true, 哪些板块: ["锤子"], 同时干几个: 3 },
  });
  try {
    const 放 = await 环境.能力("任务池.放");
    await 放({
      消息编号: "提醒-1",
      谁派的: "脑壳",
      给谁: "锤子",
      正文: "现象：一张等着领的单",
    });

    const 锤子 = await 找板块(环境, "锤子");
    await 跑一轮(
      环境,
      锤子.对话编号,
      [{ 文字: "第一轮" }, { 文字: "被提醒后" }],
      "先随便说一句",
    );

    await 等异步(
      async () =>
        (await 读记录(环境, 锤子.对话编号)).includes("任务池有 1 张待领") &&
        (await 读记录(环境, 锤子.对话编号)).includes("被提醒后"),
      20000,
      "等空位提醒和后面的那一轮",
    );

    // 再等一会儿：池子没变，不该有第二条提醒。
    await new Promise((解决) => setTimeout(解决, 500));
    const 记录 = await 读记录(环境, 锤子.对话编号);
    const 提醒次数 = (记录.match(/任务池有 \d+ 张待领/gu) ?? []).length;
    assert.equal(提醒次数, 1, `池子没变只该提醒一次，实际：${提醒次数}`);
    assert.ok(记录.includes("你在做 0 张，最多 3 张"), "提醒里要写在做几张、最多几张");
    assert.ok(!记录.includes("第三轮"), "没再提醒就不该再跑第三轮");
  } finally {
    await 收(环境);
  }
});

test("4. 锤子领任务不发回执；改成完成给脑壳发回执并销账", async () => {
  const 环境 = await 起环境({
    任务池设置: { 判紧急: false, 空位提醒: false, 自动回执: true },
  });
  try {
    const 派 = await 派一单(环境, "工具领单标记");
    const 锤子 = await 找板块(环境, "锤子");
    const 脑壳 = await 找板块(环境, "脑壳");
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到" }, { 文字: "收到" }]);

    await 跑一轮(
      环境,
      锤子.对话编号,
      [{ 工具: "领任务", 参数: { 编号: "0001" } }, { 文字: "领好了" }],
      "去任务池领一张单",
    );

    const 领完 = 读任务(环境, "0001");
    assert.match(领完, /- 状态: 在做/);
    assert.match(领完, /- 谁在做: 锤子/);
    let 行们 = 读台账(环境);
    assert.equal(
      行们.filter((行) => 行.动作 === "回执" && 行.回的是 === 派.消息编号).length,
      0,
      "领任务不该发回执",
    );

    await 跑一轮(
      环境,
      锤子.对话编号,
      [
        { 工具: "改任务状态", 参数: { 编号: "0001", 状态: "完成", 备注: "做完了" } },
        { 文字: "改好了" },
      ],
      "做完了就改状态",
    );

    await 等(
      () => {
        行们 = 读台账(环境);
        return 行们.some((行) => 行.编号 === 派.消息编号 && 行.动作 === "销账");
      },
      15000,
      "等回执销账",
    );

    const 完成 = 读任务(环境, "0001");
    assert.match(完成, /- 状态: 完成/);

    const 回执 = 行们.find((行) => 行.动作 === "回执" && 行.回的是 === 派.消息编号);
    assert.ok(回执, "应该收到一条回执");
    assert.equal(回执.谁, "锤子", "回执要署名锤子");
    assert.equal(回执.给谁, "脑壳", "回执要发给派单的脑壳");
    assert.equal(
      行们.filter((行) => 行.编号 === 派.消息编号 && 行.动作 === "销账").length,
      1,
      "这张单要销账",
    );
  } finally {
    await 收(环境);
  }
});

test("5. 同一张单再改一次完成，不重复发回执", async () => {
  const 环境 = await 起环境({
    任务池设置: { 判紧急: false, 空位提醒: false, 自动回执: true },
  });
  try {
    const 派 = await 派一单(环境, "防重复标记");
    const 脑壳 = await 找板块(环境, "脑壳");
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到" }, { 文字: "收到" }]);

    const 改 = await 环境.能力("任务池.改");
    const 第一次 = await 改({ 编号: "0001", 状态: "完成", 备注: "第一次", 谁: "锤子" });
    assert.equal(第一次.回执.发了, true);

    let 行们 = 读台账(环境);
    assert.equal(
      行们.filter((行) => 行.动作 === "回执" && 行.回的是 === 派.消息编号).length,
      1,
    );

    const 第二次 = await 改({ 编号: "0001", 状态: "完成", 备注: "第二次", 谁: "锤子" });
    assert.equal(第二次.回执.发了, false);

    行们 = 读台账(环境);
    assert.equal(
      行们.filter((行) => 行.动作 === "回执" && 行.回的是 === 派.消息编号).length,
      1,
      "销账以后不该再发",
    );
    assert.match(读任务(环境, "0001"), /已经销账/);
  } finally {
    await 收(环境);
  }
});

test("6. 任务池关掉后，派单照旧直接送进锤子对话", async () => {
  const 环境 = await 起环境({
    任务池设置: { 开: false, 判紧急: false, 空位提醒: false },
  });
  try {
    const 派 = await 派一单(环境, "直送标记-乙");
    assert.equal(派.结果, "已送达");
    assert.equal(任务文件们(环境).length, 0, "关掉后不该建任务文件");

    const 锤子 = await 找板块(环境, "锤子");
    await 排(环境, 锤子.对话编号, [{ 文字: "收到" }]);
    await 等异步(
      async () => (await 读记录(环境, 锤子.对话编号)).includes("直送标记-乙"),
      20000,
      "等派单直接送进锤子对话",
    );

    const 行们 = 读台账(环境);
    assert.ok(
      行们.some((行) => 行.编号 === 派.消息编号 && 行.动作 === "送达"),
      "台账要记送达",
    );
    assert.ok(
      !行们.some((行) => 行.编号 === 派.消息编号 && 行.动作 === "进池"),
      "关掉后不该记进池",
    );
  } finally {
    await 收(环境);
  }
});
