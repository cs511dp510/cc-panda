// 通用分身：用真 pi + pi 自带的假模型、临时目录假数据，验证本人聊天时分身干活、结果交回、开会走帮手。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";

const 插件们 = [
  "发动机",
  "身份",
  "板块",
  "记忆",
  "快照",
  "硬底线",
  "共享层",
  "交流",
  "帮手",
  "话题",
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

  造板块(临时.根, "脑壳");
  造板块(临时.根, "锤子");

  for (const 名字 of 插件们) 复制插件(临时.根, 名字);

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }

  const 环境 = { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
  环境.列表 = await (await 环境.能力("板块.列表"))({});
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

async function 把对话忙起来(环境, 对话编号) {
  await 排(
    环境,
    对话编号,
    Array.from({ length: 4 }, () => ({ 文字: "长".repeat(400) })),
  );
  const 发 = await 环境.能力("发动机.发一句话");
  const 看 = await 环境.能力("发动机.看对话");
  await 发({ 对话编号, 文字: "先忙起来" });
  await 等异步(
    async () => (await 看({ 对话编号 })).忙 === true,
    5000,
    "等它忙起来",
  );
}

function 读帮手表(环境) {
  return JSON.parse(
    fs.readFileSync(path.join(环境.临时.根, "data", "插件", "帮手", "编号.json"), "utf8"),
  );
}

function 读话题表(环境) {
  return JSON.parse(
    fs.readFileSync(path.join(环境.临时.根, "data", "插件", "话题", "话题表.json"), "utf8"),
  );
}

test("1. 锤子开通用分身：带板块开场和任务说明、不带私有记忆；本人聊天照常；结果交回并保留记录", async () => {
  const 环境 = await 起环境();
  try {
    const 锤子 = 找板块(环境, "锤子");
    const 开 = await 环境.能力("帮手.开");
    const 说 = await 环境.能力("帮手.说");
    const 看分身 = await 环境.能力("帮手.看");
    const 关分身 = await 环境.能力("帮手.关");
    const 看对话 = await 环境.能力("发动机.看对话");

    // 通用分身：只要任务说明，不填项目、不填任务编号。
    const 分身 = await 开({
      板块: "锤子",
      用途: "通用",
      任务说明: "把这件事查清楚，给我一句话结论",
      调用者: { 名字: "锤子" },
    });
    assert.match(分身.名字, /^锤子-帮手-\d+$/);
    assert.equal(分身.用途, "通用");

    // 分身先跑起来的那一轮可能没有任何预置回答；等它和本人都空下来，再测“本人继续聊”。
    await 等空闲(环境, 分身.对话编号);
    await 等空闲(环境, 锤子.对话编号);

    // 开完马上返回，不卡本人；本人的主对话还能照常说话。
    const 本人说完 = [];
    const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 本人说完.push(数据);
    });
    try {
      await 排(环境, 锤子.对话编号, [{ 文字: "本人还在聊" }]);
      const 发 = await 环境.能力("发动机.发一句话");
      const 开始 = Date.now();
      await 发({ 对话编号: 锤子.对话编号, 文字: "你那边先忙，我自己说一句" });
      await 等(() => 本人说完.length > 0, 20000, "等本人这一轮说完");
      assert.ok(Date.now() - 开始 < 20000);
      assert.match(await 读记录(环境, 锤子.对话编号), /你那边先忙/);
    } finally {
      取消();
    }

    // 分身开场：板块自己生成的背景 + 当前交接 + 任务说明；没有私有记忆里的坑。
    const 开场 = fs.readFileSync(
      path.join(环境.临时.根, "data", "插件", "帮手", "开场", `${分身.名字}.md`),
      "utf8",
    );
    assert.match(开场, /【身份与背景】/);
    assert.match(开场, /交接-锤子/);
    assert.match(开场, /【任务说明】/);
    assert.match(开场, /把这件事查清楚/);
    assert.doesNotMatch(开场, /坑-锤子|核心职责-脑壳/);

    const 工具 = await 看对话({ 对话编号: 分身.对话编号 });
    assert.ok(工具.工具.includes("read"), "通用分身要有基础工具");
    assert.ok(!工具.工具.includes("专属锤子"), "通用分身不该拿到专属工具");
    assert.ok(工具.工具.includes("发消息给板块"), "公共工具照旧");

    // 分身先把手上的第一轮说完；第一次补一句只回普通话，不算交回。
    await 等空闲(环境, 分身.对话编号);
    await 排(环境, 分身.对话编号, [{ 文字: "我先看了一下，还要再查一处，等下交回" }]);
    const 补 = await 说({
      分身编号: 分身.名字,
      内容: "补一句：只查不改",
      调用者: { 名字: "锤子" },
    });
    assert.equal(补.已收下, true);
    await 等空闲(环境, 分身.对话编号);
    const 中途 = await 看分身({ 分身编号: 分身.名字, 调用者: { 名字: "锤子" } });
    assert.equal(中途.状态, "在做", "普通回话不该标完成");
    assert.notEqual(中途.结果?.状态, "完成", "普通回话不该记成完成");

    // 再补一句，这次明确【交回】，才算完成并交回。
    await 排(环境, 分身.对话编号, [
      { 文字: "【交回】\n结果：查清楚了，只有一件\n证据：记录 A\n还没做完：无" },
    ]);
    const 再补 = await 说({
      分身编号: 分身.名字,
      内容: "查完就交回",
      调用者: { 名字: "锤子" },
    });
    assert.equal(再补.已收下, true);

    await 等异步(
      async () => {
        const 信息 = await 看分身({ 分身编号: 分身.名字, 调用者: { 名字: "锤子" } });
        return 信息.状态 === "完成" && 信息.通知?.状态 === "已发出";
      },
      20000,
      "等分身交回结果",
    );
    const 信息 = await 看分身({ 分身编号: 分身.名字, 调用者: { 名字: "锤子" } });
    assert.equal(信息.结果.内容, "查清楚了，只有一件");
    assert.equal(信息.结果.证据, "记录 A");
    assert.equal(信息.结果.还没做完, "无");
    assert.equal(信息.本人已读, false, "发出不等于本人已读");

    const 本人记录 = await 读记录(环境, 锤子.对话编号);
    assert.match(本人记录, /【分身 锤子-帮手-\d+ 交回了】/);
    assert.match(本人记录, /结果：查清楚了，只有一件/);

    // 结束：只停对话，记录文件还在。
    const 记录文件 = 信息.记录文件;
    assert.ok(记录文件 && fs.existsSync(记录文件), "分身要有对话记录");
    const 关 = await 关分身({ 分身编号: 分身.名字, 调用者: { 名字: "锤子" } });
    assert.equal(关.已关, true);
    assert.ok(fs.existsSync(记录文件), "关分身不能删记录");
    const 关后 = await 看分身({ 分身编号: 分身.名字, 调用者: { 名字: "锤子" } });
    assert.equal(关后.开着, false);
    assert.equal(关后.结果.内容, "查清楚了，只有一件", "关掉也留着结果");
  } finally {
    await 收(环境);
  }
});

test("2. 开会：锤子忙时由话题按能力名找帮手开会议分身，只读只发言；收口后关掉", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境, "脑壳");
    const 锤子 = 找板块(环境, "锤子");
    await 把对话忙起来(环境, 锤子.对话编号);

    const 说 = await 环境.能力("话题.说");
    const 结果 = await 说({
      给谁: "锤子",
      内容: "开会时你说一句",
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });
    assert.equal(结果.说了, true, JSON.stringify(结果));
    assert.deepEqual(结果.送到, ["锤子"]);

    const 话题 = 读话题表(环境).话题们[结果.话题编号];
    const 座位 = 话题.参与者.find((人) => 人.名字 === "锤子");
    assert.ok(座位?.座位, "锤子在忙，应该开分身座位");
    assert.equal(座位.是不是分身, true);

    const 分身 = 读帮手表(环境).帮手.find((项) => 项.对话编号 === 座位.座位);
    assert.ok(分身, "会议分身要记进帮手台账");
    assert.equal(分身.用途, "会议");
    assert.equal(分身.板块, "锤子");
    assert.equal(分身.话题编号, 结果.话题编号);
    assert.match(分身.名字, /^板块-锤子-话题-/);

    const 看对话 = await 环境.能力("发动机.看对话");
    const 工具 = await 看对话({ 对话编号: 座位.座位 });
    assert.deepEqual(
      工具.工具.filter((名) => ["read", "grep", "find", "ls", "说话", "write", "bash"].includes(名)).sort(),
      ["find", "grep", "ls", "read", "说话"].sort(),
      "会议分身只读 + 说话",
    );
    assert.doesNotMatch(
      await 读记录(环境, 锤子.对话编号),
      /开会时你说一句/,
      "主对话在忙，会里的话不该塞给本人",
    );

    const 收口 = await 环境.能力("话题.收口");
    const 收了 = await 收口({
      话题编号: 结果.话题编号,
      结论: "先这样",
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });
    assert.equal(收了.收了, true, JSON.stringify(收了));

    const 列 = await (await 环境.能力("发动机.列对话"))({});
    assert.ok(!列.some((项) => 项.对话编号 === 座位.座位), "收口后会议分身要关掉");
    const 关后 = 读帮手表(环境).帮手.find((项) => 项.名字 === 分身.名字);
    assert.equal(关后.开着, false);
    assert.equal(关后.状态, "已关");
  } finally {
    await 收(环境);
  }
});
