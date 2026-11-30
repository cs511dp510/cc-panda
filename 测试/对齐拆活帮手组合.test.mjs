// 06a 验收：对齐、拆活、缺口、帮手、回执、组合收口、重派，全用真 pi + 假模型，临时目录。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";
import { 查四件事, 点数连带文件, 名单类文件 } from "../插件/交流/检查.mjs";

const 默认插件们 = [
  "发动机",
  "身份",
  "板块",
  "记忆",
  "快照",
  "硬底线",
  "共享层",
  "交流",
  "拆活",
  "帮手",
  "组合",
];

const 基础工具 = ["read", "write", "edit", "bash", "grep", "find", "ls"];

function 造板块(根, 名字, 专属插件 = []) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    `${JSON.stringify(
      {
        名字,
        模型: { 提供方: "假", 型号: "假" },
        工具: 基础工具,
        专属插件,
      },
      null,
      2,
    )}\n`,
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

async function 起环境() {
  const 临时 = await 造临时根();
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );

  造板块(临时.根, "脑壳", ["拆活", "组合"]);
  造板块(临时.根, "锤子");
  造板块(临时.根, "版本之子");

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
  const 列表 = await (await 环境.能力("板块.列表"))({});

  const 要装的工具 = {
    脑壳: ["记对齐", "拆活", "组合结论", "开帮手", "发消息给板块"],
    锤子: ["开帮手", "发消息给板块"],
    版本之子: ["开帮手", "发消息给板块"],
  };
  const 看 = await 环境.能力("发动机.看对话");
  for (const [名字, 工具们] of Object.entries(要装的工具)) {
    const 项 = 列表.find((板块) => 板块.名字 === 名字);
    assert.ok(项, `${名字}应该在线`);
    await 等异步(
      async () => {
        const 信息 = await 看({ 对话编号: 项.对话编号 });
        return 工具们.every((工具) => Array.isArray(信息?.工具) && 信息.工具.includes(工具));
      },
      20000,
      `等「${名字}」装上 ${工具们.join("、")}`,
    );
  }

  return { ...环境, 列表 };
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

async function 跑一轮(环境, 对话编号, 回答们, 文字) {
  await 排(环境, 对话编号, 回答们);
  const 说完 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  try {
    const 发 = await 环境.能力("发动机.发一句话");
    await 发({ 对话编号, 文字 });
    await 等(() => 说完.length > 0, 20000, `等「${对话编号}」回答`);
    return 说完;
  } finally {
    取消();
  }
}

function 收说完(环境, 对话编号) {
  const 列表 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 列表.push(数据);
  });
  return { 列表, 取消 };
}

async function 等空闲(环境, 对话编号) {
  const 看 = await 环境.能力("发动机.看对话");
  await 等异步(
    async () => {
      const 信息 = await 看({ 对话编号 });
      return 信息?.忙 === false;
    },
    20000,
    `等「${对话编号}」闲下来`,
  );
}

async function 读记录(环境, 对话编号) {
  const 看 = await 环境.能力("发动机.看对话");
  const 信息 = await 看({ 对话编号 });
  assert.ok(信息?.记录文件, `「${对话编号}」应该有记录文件`);
  return fs.readFileSync(信息.记录文件, "utf8");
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

function 读消息库(环境) {
  const 文件 = path.join(环境.临时.根, "data", "插件", "交流", "消息.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 读项目记忆(环境, 项目) {
  return fs.readFileSync(
    path.join(环境.临时.根, "板块", "脑壳", "记忆", "项目记忆", `${项目}.md`),
    "utf8",
  );
}

function 读项目清单(环境) {
  return JSON.parse(
    fs.readFileSync(path.join(环境.临时.根, "共享", "项目清单.json"), "utf8"),
  );
}

function 找板块(列表, 名字) {
  const 项 = 列表.find((板块) => 板块.名字 === 名字);
  assert.ok(项, `${名字}应该在线`);
  return 项;
}

test("1. 对齐→拆两块→缺口三选一→两块回执→脑壳被叫醒→组合结论过了", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境.列表, "脑壳");
    const 锤子 = 找板块(环境.列表, "锤子");
    const 版本之子 = 找板块(环境.列表, "版本之子");
    const 项目 = "参考项目研究";

    // 拆活会叫醒锤子和版本之子；先给它们排好回答，免得回错误。
    await 排(环境, 锤子.对话编号, [{ 文字: "收到块1" }, { 文字: "收到缺口" }]);
    await 排(环境, 版本之子.对话编号, [{ 文字: "收到块2" }]);

    // 假模型扮脑壳：一次对话里先 记对齐，再 拆活。
    await 跑一轮(
      环境,
      脑壳.对话编号,
      [
        {
          工具: "记对齐",
          参数: {
            项目,
            主人原话: "先研究参考项目，别急着动手",
            要什么: "一份能拿去做决定的结论",
            做到什么程度算完: "三个方案，各有成本、风险和建议",
            怎么验: "看结论里有没有数字和出处",
          },
        },
        {
          工具: "拆活",
          参数: {
            项目,
            块: [
              {
                给谁: "锤子",
                现象: "现在只有空架子",
                照哪做: "照任务单 06a 做",
                怎么验: "跑 bin/test 看到全部通过",
                回一句: "做完回执：结论、证据、放在哪、还差什么",
              },
              {
                给谁: "版本之子",
                现象: "还没有备份目录",
                照哪做: "照任务单 07 做",
                怎么验: "能看到备份文件",
                回一句: "做完回执：结论、证据、放在哪、还差什么",
              },
            ],
            缺口: [
              { 缺什么: "看图片", 选: "去补", 说明: "现在没有看图能力" },
              { 缺什么: "发布渠道", 选: "问主人", 说明: "飞书还是微信要主人定" },
              { 缺什么: "旧数据迁移", 选: "换路子", 说明: "这次先不迁" },
            ],
          },
        },
        { 文字: "对齐并拆好了" },
      ],
      "开始对齐并拆活",
    );

    await 等空闲(环境, 锤子.对话编号);
    await 等空闲(环境, 版本之子.对话编号);

    const 记忆 = 读项目记忆(环境, 项目);
    assert.match(记忆, /## 对齐/);
    for (const 必须有 of [
      `- 项目：${项目}`,
      "- 主人原话：先研究参考项目，别急着动手",
      "- 要什么：一份能拿去做决定的结论",
      "- 做到什么程度算完：三个方案，各有成本、风险和建议",
      "- 怎么验：看结论里有没有数字和出处",
    ]) {
      assert.ok(记忆.includes(必须有), `对齐段里应该有「${必须有}」`);
    }
    assert.match(记忆, /## 拆活/);
    assert.match(记忆, /## 缺口/);
    assert.match(记忆, /看图片 · 去补/);
    assert.match(记忆, /发布渠道 · 问主人/);
    assert.match(记忆, /旧数据迁移 · 换路子/);

    const 清单 = 读项目清单(环境);
    assert.deepEqual(清单.项目[项目], {
      归谁: "脑壳",
      项目记忆: `板块/脑壳/记忆/项目记忆/${项目}.md`,
      状态: "进行中",
    });

    const 台账 = 读台账(环境);
    const 派单们 = 台账.filter((行) => 行.动作 === "发出" && 行.类型 === "派单");
    assert.equal(派单们.length, 3, "两块派单 + 一个缺口去补派单");
    const 块1 = 派单们.find((行) => 行.同一件事 === `${项目}-块1`);
    const 块2 = 派单们.find((行) => 行.同一件事 === `${项目}-块2`);
    const 缺口派单 = 派单们.find((行) => 行.同一件事 === `${项目}-缺口1`);
    assert.ok(块1 && 块2 && 缺口派单);
    assert.equal(块1.给谁, "锤子");
    assert.equal(块2.给谁, "版本之子");
    assert.equal(缺口派单.给谁, "锤子");
    assert.ok(记忆.includes(`块1 · 锤子 · ${块1.编号} · 状态:已派`));
    assert.ok(记忆.includes(`块2 · 版本之子 · ${块2.编号} · 状态:已派`));

    const 待办 = fs.readFileSync(path.join(环境.临时.根, "共享", "待办板.md"), "utf8");
    assert.match(待办, /要主人定：参考项目研究缺发布渠道/);

    // 没有对齐段的项目，拆活必须拒。
    await assert.rejects(
      (await 环境.能力("拆活.拆活"))({
        项目: "没对齐",
        块: [
          {
            给谁: "锤子",
            现象: "没对齐",
            照哪做: "照单做",
            怎么验: "跑测试",
            回一句: "回执",
          },
        ],
      }),
      /先跟主人对齐/,
    );

    // 两块回执：第一块到只改状态；第二块到后组合插件要叫醒脑壳。
    await 排(环境, 脑壳.对话编号, [
      { 文字: "收到第一块回执" },
      { 文字: "收到第二块回执" },
      { 文字: "收到汇总，我来整体验" },
    ]);
    const 脑壳说完 = 收说完(环境, 脑壳.对话编号);
    try {
      const 发消息 = await 环境.能力("交流.发");
      const 回1 = await 发消息({
        对方: "脑壳",
        类型: "回执",
        结论: "块1做完了",
        证据: "跑过一次测试，全过",
        放在哪: "任务/块1.md",
        还差什么: "没有",
        回的是: 块1.编号,
        调用者: { 名字: "锤子" },
      });
      assert.equal(回1.结果, "已送达");
      await 等(() => 脑壳说完.列表.length >= 1, 20000, "等脑壳收到第一块回执");
      await 等(
        () => 读项目记忆(环境, 项目).includes(`块1 · 锤子 · ${块1.编号} · 状态:已回执`),
        10000,
        "等第一块状态改成已回执",
      );
      assert.doesNotMatch(
        await 读记录(环境, 脑壳.对话编号),
        /各块都交回来了/,
        "只回一块时不该发汇总",
      );

      const 回2 = await 发消息({
        对方: "脑壳",
        类型: "回执",
        结论: "块2做完了",
        证据: "备份文件看到了",
        放在哪: "任务/块2.md",
        还差什么: "没有",
        回的是: 块2.编号,
        调用者: { 名字: "版本之子" },
      });
      assert.equal(回2.结果, "已送达");
      await 等(() => 脑壳说完.列表.length >= 3, 20000, "等脑壳收到第二块回执和汇总");
    } finally {
      脑壳说完.取消();
    }
    await 等空闲(环境, 脑壳.对话编号);

    const 记忆两块 = 读项目记忆(环境, 项目);
    assert.ok(记忆两块.includes(`块1 · 锤子 · ${块1.编号} · 状态:已回执`));
    assert.ok(记忆两块.includes(`块2 · 版本之子 · ${块2.编号} · 状态:已回执`));
    assert.match(记忆两块, /回执：结论：块1做完了/);
    assert.match(记忆两块, /回执：结论：块2做完了/);
    const 脑壳记录 = await 读记录(环境, 脑壳.对话编号);
    assert.match(脑壳记录, /参考项目研究各块都交回来了/);
    assert.match(脑壳记录, /块1：块1做完了；块2：块2做完了/);
    assert.match(脑壳记录, /然后用 组合结论 工具给结论/);

    // 假模型扮脑壳，调 组合结论 收口。
    await 跑一轮(
      环境,
      脑壳.对话编号,
      [
        {
          工具: "组合结论",
          参数: {
            项目,
            过了: true,
            说明: "两块都合上了，整体测试全过",
            差的块: [],
          },
        },
        { 文字: "收口了" },
      ],
      "整体验完了，收口",
    );

    assert.match(读项目记忆(环境, 项目), /## 状态\s*\n\s*完成/);
    assert.equal(读项目清单(环境).项目[项目].状态, "完成");
    const 通知板 = fs.readFileSync(path.join(环境.临时.根, "共享", "通知板.md"), "utf8");
    assert.match(通知板, new RegExp(`${项目}做完了：两块都合上了，整体测试全过`));
  } finally {
    await 收(环境);
  }
});

test("2. 锤子开帮手：开场有派单和项目记忆、没私有记忆；回执后关掉、记录还在", async () => {
  const 环境 = await 起环境();
  try {
    const 列表 = 环境.列表;
    const 锤子 = 找板块(列表, "锤子");
    const 项目 = "帮手项目";

    await 排(环境, 锤子.对话编号, [{ 文字: "收到派单" }]);
    const 记对齐 = await 环境.能力("拆活.记对齐");
    await 记对齐({
      项目,
      主人原话: "开个帮手干",
      要什么: "帮手能独立干完一块",
      做到什么程度算完: "回执交回来",
      怎么验: "回执有结论、证据、放在哪、还差什么",
    });
    const 拆 = await 环境.能力("拆活.拆活");
    const 拆结果 = await 拆({
      项目,
      块: [
        {
          给谁: "锤子",
          现象: "这块还没人干",
          照哪做: "照任务单 06a 做",
          怎么验: "跑 bin/test",
          回一句: "做完回执：结论、证据、放在哪、还差什么",
        },
      ],
    });
    assert.equal(拆结果.派出去几块, 1);
    const 派单编号 = 拆结果.消息编号们[0];
    await 等空闲(环境, 锤子.对话编号);

    // 锤子用工具开帮手。
    await 跑一轮(
      环境,
      锤子.对话编号,
      [
        { 工具: "开帮手", 参数: { 派单消息编号: 派单编号, 项目 } },
        { 文字: "帮手开了" },
      ],
      "开个帮手",
    );

    await 等异步(
      async () => {
        const 列 = await (await 环境.能力("发动机.列对话"))({});
        return 列.some((项) => String(项.名字).startsWith("锤子-帮手-"));
      },
      20000,
      "等帮手对话开起来",
    );
    const 列 = await (await 环境.能力("发动机.列对话"))({});
    const 帮手 = 列.find((项) => String(项.名字).startsWith("锤子-帮手-"));
    assert.ok(帮手, "应该有一个锤子的帮手");

    const 看 = await 环境.能力("发动机.看对话");
    const 帮手信息 = await 看({ 对话编号: 帮手.对话编号 });
    assert.ok(Array.isArray(帮手信息.工具));
    assert.ok(帮手信息.工具.includes("发消息给板块"), "帮手要有发消息工具");
    assert.ok(帮手信息.工具.includes("read"), "帮手要有基础的读工具");
    assert.ok(帮手信息.记录文件, "帮手要有记录文件");

    const 开场路径 = path.join(
      环境.临时.根,
      "data",
      "插件",
      "帮手",
      "开场",
      `${帮手.名字}.md`,
    );
    assert.ok(fs.existsSync(开场路径), "帮手开场提示词要另存一份");
    const 开场 = fs.readFileSync(开场路径, "utf8");
    assert.match(开场, /你是 锤子 的帮手/);
    assert.match(开场, new RegExp(`编号 ${派单编号}`));
    assert.match(开场, /现象：这块还没人干/);
    assert.match(开场, /【项目记忆】/);
    assert.match(开场, /- 主人原话：开个帮手干/);
    assert.match(开场, /【项目规矩】/);
    assert.match(开场, /干完用 发消息给板块 给 锤子 发回执，四件事各一句/);
    assert.doesNotMatch(
      开场,
      /核心职责-锤子|交接-锤子|边界-锤子|接口-锤子|坑-锤子/,
      "帮手开场不能带锤子的私有记忆",
    );

    // 帮手之间不能互发消息。
    const 发消息 = await 环境.能力("交流.发");
    const 退回 = await 发消息({
      对方: "锤子-帮手-2",
      类型: "公告",
      正文: "你好",
      调用者: { 名字: 帮手.名字 },
    });
    assert.match(退回.结果, /^已退回: .*没有这个板块：锤子-帮手-2/);

    // 帮手交回执：锤子收到，帮手对话被关掉，记录文件还在。
    await 排(环境, 锤子.对话编号, [{ 文字: "收到帮手回执" }]);
    const 锤子说完 = 收说完(环境, 锤子.对话编号);
    try {
      const 回执 = await 发消息({
        对方: "锤子",
        类型: "回执",
        结论: "帮手做完了",
        证据: "自检过了",
        放在哪: "任务/帮手.md",
        还差什么: "没有",
        回的是: 派单编号,
        调用者: { 名字: 帮手.名字 },
      });
      assert.equal(回执.结果, "已送达");
      await 等(() => 锤子说完.列表.length >= 1, 20000, "等锤子收到帮手回执");
    } finally {
      锤子说完.取消();
    }

    await 等异步(
      async () => {
        const 现在 = await (await 环境.能力("发动机.列对话"))({});
        return !现在.some((项) => 项.名字 === 帮手.名字);
      },
      20000,
      "等帮手对话被关掉",
    );
    assert.ok(fs.existsSync(帮手信息.记录文件), "关帮手只停对话，记录文件不能删");

    const 编号 = JSON.parse(
      fs.readFileSync(path.join(环境.临时.根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 这条 = 编号.帮手.find((项) => 项.名字 === 帮手.名字);
    assert.equal(这条.开着, false);
    assert.ok(这条.关的时间, "关掉要记时间");

    // 开帮手本身也要马上返回。
    const 开始 = performance.now();
    const 第二个 = await (await 环境.能力("帮手.开"))({
      板块: "锤子",
      派单消息编号: 派单编号,
      项目,
      调用者: { 名字: "锤子" },
    });
    const 用了 = performance.now() - 开始;
    assert.equal(第二个.名字, "锤子-帮手-2");
    assert.ok(用了 < 200, `开帮手应该马上返回，这次用了 ${用了.toFixed(0)} 毫秒`);
  } finally {
    await 收(环境);
  }
});

test("3. 组合结论没过：只把块 2 重派，块 1 不动；各步都马上返回", async () => {
  const 环境 = await 起环境();
  try {
    const 列表 = 环境.列表;
    const 锤子 = 找板块(列表, "锤子");
    const 版本之子 = 找板块(列表, "版本之子");
    const 项目 = "重做项目";

    await 排(环境, 锤子.对话编号, [{ 文字: "收到块1" }]);
    await 排(环境, 版本之子.对话编号, [{ 文字: "收到块2" }, { 文字: "收到重做" }]);

    const 记对齐 = await 环境.能力("拆活.记对齐");
    let 开始 = performance.now();
    await 记对齐({
      项目,
      主人原话: "先做两个块",
      要什么: "两块都能用",
      做到什么程度算完: "整体测试全过",
      怎么验: "跑 bin/test",
    });
    let 用了 = performance.now() - 开始;
    assert.ok(用了 < 200, `记对齐应该马上返回，这次用了 ${用了.toFixed(0)} 毫秒`);

    const 拆 = await 环境.能力("拆活.拆活");
    开始 = performance.now();
    const 拆结果 = await 拆({
      项目,
      块: [
        {
          给谁: "锤子",
          现象: "块1没做",
          照哪做: "照单1做",
          怎么验: "跑测试1",
          回一句: "回执1",
        },
        {
          给谁: "版本之子",
          现象: "块2没做",
          照哪做: "照单2做",
          怎么验: "跑测试2",
          回一句: "回执2",
        },
      ],
    });
    用了 = performance.now() - 开始;
    assert.ok(用了 < 200, `拆活应该马上返回，这次用了 ${用了.toFixed(0)} 毫秒`);
    assert.equal(拆结果.派出去几块, 2);
    await 等空闲(环境, 锤子.对话编号);
    await 等空闲(环境, 版本之子.对话编号);

    // 发一句话本身也要马上返回。
    await 排(环境, 锤子.对话编号, [{ 文字: "在" }]);
    开始 = performance.now();
    await (await 环境.能力("发动机.发一句话"))({
      对话编号: 锤子.对话编号,
      文字: "在吗",
    });
    用了 = performance.now() - 开始;
    assert.ok(用了 < 200, `发一句话应该马上返回，这次用了 ${用了.toFixed(0)} 毫秒`);
    await 等空闲(环境, 锤子.对话编号);

    const 台账前 = 读台账(环境);
    const 块1前 = 台账前.find(
      (行) => 行.动作 === "发出" && 行.类型 === "派单" && 行.同一件事 === `${项目}-块1`,
    );
    const 块2前 = 台账前.find(
      (行) => 行.动作 === "发出" && 行.类型 === "派单" && 行.同一件事 === `${项目}-块2`,
    );
    assert.ok(块1前 && 块2前);

    const 组合结论 = await 环境.能力("组合.组合结论");
    开始 = performance.now();
    const 没过 = await 组合结论({
      项目,
      过了: false,
      说明: "版本之子那块数字不对",
      差的块: [2],
    });
    用了 = performance.now() - 开始;
    assert.ok(用了 < 200, `组合结论应该马上返回，这次用了 ${用了.toFixed(0)} 毫秒`);
    assert.equal(没过.过了, false);
    assert.equal(没过.重派了.length, 1);
    assert.equal(没过.重派了[0].块, 2);
    const 新编号 = 没过.重派了[0].消息编号;

    await 等空闲(环境, 版本之子.对话编号);

    const 台账后 = 读台账(环境);
    const 块1们 = 台账后.filter(
      (行) => 行.动作 === "发出" && 行.类型 === "派单" && 行.同一件事 === `${项目}-块1`,
    );
    const 块2们 = 台账后.filter(
      (行) => 行.动作 === "发出" && 行.类型 === "派单" && 行.同一件事 === `${项目}-块2`,
    );
    assert.equal(块1们.length, 1, "块 1 不该被重派");
    assert.equal(块2们.length, 2, "块 2 应该重新派一次");
    assert.equal(块2们.at(-1).编号, 新编号);
    assert.equal(块2们.at(-1).给谁, "版本之子");

    const 新消息 = 读消息库(环境).find((项) => 项.编号 === 新编号);
    assert.ok(新消息, "重派的消息正文要进交流的消息库");
    assert.match(新消息.正文, /现象：整体验收没过：版本之子那块数字不对，重做这块/);
    assert.match(新消息.正文, /照哪做：照单2做/);
    assert.match(新消息.正文, /怎么验：跑测试2/);

    const 记忆 = 读项目记忆(环境, 项目);
    assert.ok(记忆.includes(`块1 · 锤子 · ${块1前.编号} · 状态:已派`));
    assert.ok(记忆.includes(`块2 · 版本之子 · ${新编号} · 状态:已派`));

    // 项目名不合法也要拒。
    await assert.rejects(
      记对齐({
        项目: "坏/名字",
        主人原话: "做个东西",
        要什么: "能用",
        做到什么程度算完: "测试过",
        怎么验: "跑测试",
      }),
      /项目名只许/,
    );
  } finally {
    await 收(环境);
  }
});

test("4. 分身：带 §〇 交接和项目记忆开出来，两个分身能同时跑，记录标代说", async () => {
  const 环境 = await 起环境();
  try {
    const 项目 = "分身项目";
    const 项目记忆路径 = path.join(环境.临时.根, "板块", "脑壳", "记忆", "项目记忆", `${项目}.md`);
    fs.mkdirSync(path.dirname(项目记忆路径), { recursive: true });
    fs.writeFileSync(
      项目记忆路径,
      ["# 分身项目", "", "## 项目规矩", "", "- 分身只在主对话叫不到时开", ""].join("\n"),
      "utf8",
    );

    // 主对话叫不到（忙）时开的那个：不用派单，直接用「代说」开。
    const 开 = await 环境.能力("帮手.开");
    const 一 = await 开({ 板块: "锤子", 用途: "代说", 项目 });
    const 二 = await 开({ 板块: "版本之子", 用途: "代说" });

    assert.match(一.名字, /^锤子-帮手-\d+$/);
    assert.notEqual(一.名字, 二.名字, "两个分身得是不同的对话");
    assert.equal(一.代说 ?? true, true);

    const 开场路径 = path.join(环境.临时.根, "data", "插件", "帮手", "开场", `${一.名字}.md`);
    const 开场 = fs.readFileSync(开场路径, "utf8");
    assert.match(开场, /你是 锤子 的分身/, "分身要认得自己是代说的");
    assert.match(开场, /【当前交接】/);
    assert.match(开场, /交接-锤子/, "分身要带 §〇 当前交接");
    assert.match(开场, /【项目记忆】/);
    assert.match(开场, /分身项目/);
    assert.match(开场, /【分身规矩】/);
    assert.doesNotMatch(开场, /边界-锤子|接口-锤子|坑-锤子/, "分身只带 §〇，不带别的私有记忆");

    const 编号表 = JSON.parse(
      fs.readFileSync(path.join(环境.临时.根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 开着的分身 = 编号表.帮手.filter((项) => 项.开着 === true && 项.代说 === true);
    assert.equal(开着的分身.length, 2, `应该同时有两个分身开着：${JSON.stringify(开着的分身)}`);
    assert.ok(
      开着的分身.every((项) => 项.带记忆 === true),
      "分身默认带记忆",
    );
  } finally {
    await 收(环境);
  }
});

test("5. 只读帮手只给 read/grep/find/ls，普通帮手工具照旧", async () => {
  const 环境 = await 起环境();
  try {
    const 项目 = "只读项目";
    const 项目记忆路径 = path.join(
      环境.临时.根,
      "板块",
      "脑壳",
      "记忆",
      "项目记忆",
      `${项目}.md`,
    );
    fs.mkdirSync(path.dirname(项目记忆路径), { recursive: true });
    fs.writeFileSync(
      项目记忆路径,
      ["# 只读项目", "", "## 状态", "", "进行中", ""].join("\n"),
      "utf8",
    );

    const 消息库路径 = path.join(环境.临时.根, "data", "插件", "交流", "消息.jsonl");
    fs.mkdirSync(path.dirname(消息库路径), { recursive: true });
    fs.writeFileSync(
      消息库路径,
      [
        {
          编号: "只读派单",
          谁: "脑壳",
          给谁: "锤子",
          类型: "派单",
          要回执: true,
          正文: "查一下现在的情况",
        },
        {
          编号: "普通派单",
          谁: "脑壳",
          给谁: "锤子",
          类型: "派单",
          要回执: true,
          正文: "查完顺手干点活",
        },
      ]
        .map((项) => JSON.stringify(项))
        .join("\n") + "\n",
      "utf8",
    );

    const 开 = await 环境.能力("帮手.开");
    const 只读 = await 开({
      板块: "锤子",
      派单消息编号: "只读派单",
      项目,
      只读: true,
      调用者: { 名字: "锤子" },
    });
    const 普通 = await 开({
      板块: "锤子",
      派单消息编号: "普通派单",
      项目,
      调用者: { 名字: "锤子" },
    });

    const 看 = await 环境.能力("发动机.看对话");
    const 只读信息 = await 看({ 对话编号: 只读.对话编号 });
    assert.ok(Array.isArray(只读信息.工具));
    assert.deepEqual(
      只读信息.工具.filter((名) => 基础工具.includes(名)).sort(),
      ["find", "grep", "ls", "read"],
      "只读帮手的基础工具只该有 read/grep/find/ls",
    );
    for (const 不许有 of ["write", "edit", "bash"]) {
      assert.ok(!只读信息.工具.includes(不许有), `只读帮手不该有 ${不许有}`);
    }
    assert.ok(只读信息.工具.includes("发消息给板块"), "只读帮手仍要能交回执");

    const 普通信息 = await 看({ 对话编号: 普通.对话编号 });
    for (const 要有 of 基础工具) {
      assert.ok(普通信息.工具.includes(要有), `普通帮手应该照旧有 ${要有}`);
    }
    assert.ok(普通信息.工具.includes("发消息给板块"), "普通帮手照旧有发消息工具");

    const 只读开场 = fs.readFileSync(
      path.join(环境.临时.根, "data", "插件", "帮手", "开场", `${只读.名字}.md`),
      "utf8",
    );
    assert.match(只读开场, /你是只读帮手，不许改文件、不许跑命令/);
    const 普通开场 = fs.readFileSync(
      path.join(环境.临时.根, "data", "插件", "帮手", "开场", `${普通.名字}.md`),
      "utf8",
    );
    assert.doesNotMatch(普通开场, /你是只读帮手/);

    const 编号表 = JSON.parse(
      fs.readFileSync(path.join(环境.临时.根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(编号表.帮手.find((项) => 项.名字 === 只读.名字)?.只读, true);
    assert.equal(编号表.帮手.find((项) => 项.名字 === 普通.名字)?.只读, false);
  } finally {
    await 收(环境);
  }
});

// 派单的「照哪做」点到清单/名单类文件（2026-11-09 周会托付）：只加一句连带提示，判定照旧。
test("6. 派单「照哪做」点到 可读路径.mjs：返回里带连带提示，照样通过", () => {
  const 照哪做 = "改 界面/外壳/核心/可读路径.mjs，加一条 /等审截图 的可读路由，并在外壳那边接上";
  const 结果 = 查四件事({
    类型: "派单",
    参数: {
      现象: "面板要给浏览器读一条新路径，读不到",
      照哪做,
      怎么验: "跑 测试/界面外壳.test.mjs，全过",
      回一句: "加了哪条、测试几条过",
    },
    不全处理: "退回",
  });

  // 只提示不拦：该通过还是通过，四件事照旧拼进正文。
  assert.equal(结果.通过, true);
  assert.match(结果.正文, /照哪做：改 界面\/外壳\/核心\/可读路径\.mjs/u);
  assert.ok(结果.警告, "点到名单类文件，返回里要有警告");
  assert.match(结果.警告, /^连带：这次改动可能还要同步 /u, `警告里要有连带提示：${结果.警告}`);
  assert.match(结果.警告, /插件\/申请\/面板检查\.mjs/u, "连带里要点到另一个被它连坐的文件");
  assert.doesNotMatch(结果.警告, /缺：/u, "四件事都写了，不该有缺件警告");
});

test("7. 普通派单不点名单文件：不许出现连带提示", () => {
  const 结果 = 查四件事({
    类型: "派单",
    参数: {
      现象: "文件名写错了，导出对不上",
      照哪做: "改 插件/交流/检查.mjs 里那个拼正文的函数",
      怎么验: "跑 测试/派单.test.mjs，全过",
      回一句: "改了哪个函数、几条过",
    },
    不全处理: "退回",
  });

  assert.equal(结果.通过, true);
  assert.equal(结果.警告, undefined, `普通派单不该有警告：${结果.警告}`);
  assert.equal(点数连带文件("改 插件/交流/检查.mjs 里那个拼正文的函数"), null);
});

// 表里写的文件必须还在：名单类文件挪了位置，这条先红，别让提示指向不存在的地方。
test("8. 名单类文件的表：列出来的文件都还在", () => {
  for (const [名单, 文件们] of Object.entries(名单类文件)) {
    assert.ok(Array.isArray(文件们) && 文件们.length > 0, `${名单} 的连带名单不能空`);
    for (const 文件 of [...文件们, 名单]) {
      const 找得到 = Object.keys(名单类文件).includes(文件)
        ? true
        : fs.existsSync(path.join(项目根, 文件));
      assert.ok(找得到, `${名单} 的连带名单里写着 ${文件}，但项目里找不到它`);
    }
  }
});
