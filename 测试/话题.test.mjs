// 话题：板块之间私聊和收口。全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根, 找真实依赖 } from "./工具.mjs";
import { 建话题, 读默认设置 } from "../插件/话题/核心.mjs";

const 插件们 = ["发动机", "身份", "板块", "记忆", "交流", "话题"];
// 话题插件自己那份默认设置（真文件，不是代码里的兜底）。
const 话题默认设置 = 读默认设置(path.join(项目根, "插件", "话题"));

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆", "项目记忆"), { recursive: true });
  fs.mkdirSync(path.join(目录, "记忆", "归档"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify({ 名字, 模型: { 提供方: "假", 型号: "假" }, 专属插件: [] }, null, 2),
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
      "## §五 决策与坑",
      "",
      `旧坑-${名字}`,
      "",
    ].join("\n"),
    "utf8",
  );
  return 目录;
}

async function 起环境({ 板块们 = ["脑壳", "锤子"], 配置覆盖 = {} } = {}) {
  // 发动机要 @earendil-works/pi-coding-agent；这不是抖动，是跑的地方缺 node_modules。
  // 先说清楚，不然只会看到「有插件没装上」+ 7 条红，看着像偶发。
  if (!找真实依赖(项目根)) {
    throw new Error(
      `测试环境缺 node_modules：从 ${项目根} 往上都没找到，发动机装不上（连带 7 条红）。先在项目根跑 npm install。`,
    );
  }
  const 临时 = await 造临时根({ 额外配置: 配置覆盖 });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of 板块们) 造板块(临时.根, 名字);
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

  // 公共工具比板块晚装上来：等板块把对话重开、带上「说话」再动。
  const 看对话 = await 环境.能力("发动机.看对话");
  for (const 项 of 环境.列表) {
    await 等异步(
      async () => {
        const 信息 = await 看对话({ 对话编号: 项.对话编号 });
        return Array.isArray(信息?.工具) && 信息.工具.includes("说话");
      },
      20000,
      `等「${项.名字}」装上说话工具`,
    );
  }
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

async function 读话题文件(环境, 编号) {
  const 文件 = path.join(环境.临时.根, "共享", "话题", `${编号}.md`);
  await 等(() => fs.existsSync(文件), 5000, "等话题文件写出来");
  return fs.readFileSync(文件, "utf8");
}

function 读话题表(环境) {
  const 文件 = path.join(环境.临时.根, "data", "插件", "话题", "话题表.json");
  return JSON.parse(fs.readFileSync(文件, "utf8"));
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

test("1. 脑壳对锤子说话，锤子主对话空着 → 主对话收到", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境, "脑壳");
    const 锤子 = 找板块(环境, "锤子");
    const 说 = await 环境.能力("话题.说");

    const 结果 = await 说({
      给谁: "锤子",
      内容: "你那边有空吗",
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });

    assert.equal(结果.说了, true, JSON.stringify(结果));
    assert.deepEqual(结果.送到, ["锤子"], "应该送到锤子");
    assert.ok(结果.话题编号, "应该返回话题编号");

    await 等异步(
      async () => (await 读记录(环境, 锤子.对话编号)).includes("你那边有空吗"),
      10000,
      "锤子的主对话要收到这句话",
    );

    const 文本 = await 读话题文件(环境, 结果.话题编号);
    assert.match(文本, /^- 谁开的：脑壳$/m);
    assert.match(文本, /^- 参与者：脑壳、锤子$/m);
    assert.match(文本, /^- 状态：进行中$/m);
    assert.match(文本, /脑壳 · 你那边有空吗/);

    const 表 = 读话题表(环境);
    const 锤子座位 = 表.话题们[结果.话题编号].参与者.find((人) => 人.名字 === "锤子");
    assert.equal(锤子座位.座位, 锤子.对话编号, "空着的时候座位就是主对话");
    assert.equal(锤子座位.是不是分身, false);
  } finally {
    await 收(环境);
  }
});

test("2. 锤子主对话在忙 → 开分身，主对话没收到", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境, "脑壳");
    const 锤子 = 找板块(环境, "锤子");
    await 把对话忙起来(环境, 锤子.对话编号);

    const 说 = await 环境.能力("话题.说");
    const 结果 = await 说({
      给谁: "锤子",
      内容: "忙的话就说一句",
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });
    assert.equal(结果.说了, true, JSON.stringify(结果));
    assert.deepEqual(结果.送到, ["锤子"]);

    const 列 = await (await 环境.能力("发动机.列对话"))({});
    const 分身 = 列.find(
      (项) => 项.对话编号 !== 锤子.对话编号 && String(项.名字).startsWith("板块-锤子-话题-"),
    );
    assert.ok(分身, `应该开了一个分身：${JSON.stringify(列)}`);

    const 表 = 读话题表(环境);
    const 锤子座位 = 表.话题们[结果.话题编号].参与者.find((人) => 人.名字 === "锤子");
    assert.equal(锤子座位.座位, 分身.对话编号, "座位要改成分身");
    assert.equal(锤子座位.是不是分身, true);

    assert.doesNotMatch(
      await 读记录(环境, 锤子.对话编号),
      /忙的话就说一句/,
      "主对话在忙时不该收到",
    );
  } finally {
    await 收(环境);
  }
});

test("3. 锤子直接回话（不调工具）→ 话题文件多一行，脑壳收到", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境, "脑壳");
    const 锤子 = 找板块(环境, "锤子");
    await 排(环境, 锤子.对话编号, [{ 文字: "我这边能接" }]);
    await 排(环境, 脑壳.对话编号, [{ 文字: "好，那就这么办" }]);

    const 说 = await 环境.能力("话题.说");
    const 结果 = await 说({
      给谁: "锤子",
      内容: "这事能接吗",
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });
    assert.equal(结果.说了, true, JSON.stringify(结果));

    const 文件 = path.join(环境.临时.根, "共享", "话题", `${结果.话题编号}.md`);
    await 等(
      () => fs.existsSync(文件) && fs.readFileSync(文件, "utf8").includes("锤子 · 我这边能接"),
      15000,
      "锤子直接回答的话要当成一句记进话题",
    );

    await 等异步(
      async () => (await 读记录(环境, 脑壳.对话编号)).includes("我这边能接"),
      15000,
      "锤子的话要送到脑壳",
    );
  } finally {
    await 收(环境);
  }
});

test("4. 收口带一个托付 → 台账有这张单，分身关了", async () => {
  const 环境 = await 起环境();
  try {
    const 脑壳 = 找板块(环境, "脑壳");
    const 锤子 = 找板块(环境, "锤子");
    await 把对话忙起来(环境, 锤子.对话编号);

    const 说 = await 环境.能力("话题.说");
    const 说了 = await 说({
      给谁: "锤子",
      内容: "先把 A 的方案说一下",
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });
    const 表 = 读话题表(环境);
    const 分身座位 = 表.话题们[说了.话题编号].参与者.find((人) => 人.名字 === "锤子").座位;
    assert.ok(分身座位, "锤子在忙，应该有分身座位");

    const 收口 = await 环境.能力("话题.收口");
    const 结果 = await 收口({
      话题编号: 说了.话题编号,
      结论: "就按 A 做",
      托付: [{ 给谁: "锤子", 做什么: "把 A 做出来", 怎么算完: "跑通 测试/话题.test.mjs" }],
      调用者: { 名字: "板块-脑壳", 对话编号: 脑壳.对话编号 },
    });
    assert.equal(结果.收了, true, JSON.stringify(结果));
    assert.equal(结果.派单.length, 1);
    assert.equal(结果.派单[0].结果, "已送达", JSON.stringify(结果.派单));

    // 台账里有这张派单。
    const 台账文件 = path.join(环境.临时.根, "共享", "台账", "消息.jsonl");
    const 台账 = fs
      .readFileSync(台账文件, "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    const 发出 = 台账.find((行) => 行.动作 === "发出" && 行.类型 === "派单");
    assert.ok(发出, `台账里应该有这张派单：${JSON.stringify(台账)}`);
    assert.equal(发出.给谁, "锤子");
    assert.equal(发出.谁, "脑壳");

    // 派单正文照哪做、回一句都对。
    const 消息库 = fs
      .readFileSync(path.join(环境.临时.根, "data", "插件", "交流", "消息.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    const 派单 = 消息库.find((条) => 条.编号 === 发出.编号);
    assert.ok(派单, "消息库里应该有这张派单的正文");
    assert.match(派单.正文, new RegExp(`共享/话题/${说了.话题编号}\\.md`));
    assert.match(派单.正文, /做完回我/);

    // 分身关了。
    const 列 = await (await 环境.能力("发动机.列对话"))({});
    assert.ok(
      !列.some((项) => 项.对话编号 === 分身座位),
      `收口后分身应该关掉：${JSON.stringify(列)}`,
    );

    const 文本 = await 读话题文件(环境, 说了.话题编号);
    assert.match(文本, /^- 状态：已收$/m);
    assert.match(文本, /- 结论：就按 A 做/);

    // 参与的板块各记一行决策。
    const 记忆 = fs.readFileSync(
      path.join(环境.临时.根, "板块", "锤子", "记忆", "私有记忆.md"),
      "utf8",
    );
    assert.match(记忆, new RegExp(`话题 ${说了.话题编号}：就按 A 做`));
  } finally {
    await 收(环境);
  }
});

// ---------- 开会和上限：用临时根 + 假能力，时间自己控，不跑真模型 ----------

function 造小核心({
  配置 = {},
  板块们 = ["甲", "乙"],
  忙们 = [],
  自动说 = true,
  列出板块 = 板块们,
  有板块列表 = true,
} = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生话题-"));
  const 发出去的 = [];
  const 开过的 = [];
  const 关过的 = [];
  const 交流发的 = [];
  const 记忆写的 = [];
  const 交接写的 = [];
  const 给主人说的 = [];
  const 分身名字 = new Map();

  const 能力表 = new Map([
    ...(有板块列表
      ? [
          [
            "板块.列表",
            async () =>
              列出板块.map((名字) => ({
                名字,
                文件夹: 名字,
                对话编号: `板块-${名字}`,
                状态: "在",
              })),
          ],
        ]
      : []),
    [
      "板块.找",
      async (参数) => {
        const 名字 = String(参数?.名字 ?? "").trim();
        return 板块们.includes(名字) ? { 名字 } : null;
      },
    ],
    [
      "板块.对话编号",
      async (参数) => {
        const 名字 = String(参数?.名字 ?? "").trim();
        return { 名字, 对话编号: 板块们.includes(名字) ? `板块-${名字}` : null };
      },
    ],
    ["板块.开场提示词", async (参数) => `开场-${参数?.名字}\n`],
    [
      "发动机.看对话",
      async (参数) => ({
        对话编号: 参数?.对话编号,
        忙: 忙们.includes(参数?.对话编号),
      }),
    ],
    [
      "发动机.开对话",
      async (参数) => {
        开过的.push(参数);
        const 编号 = `分身-${开过的.length}`;
        分身名字.set(编号, String(参数?.名字 ?? ""));
        return { 对话编号: 编号, 记录文件: null };
      },
    ],
    [
      "发动机.发一句话",
      async (参数) => {
        发出去的.push(参数);
        const 文字 = String(参数?.文字 ?? "");
        const 对话编号 = String(参数?.对话编号 ?? "");
        const 话题编号 = /【话题 (会-[^ 】]+)/.exec(文字)?.[1];
        if (!自动说 || !话题编号 || !/第 \d+ 轮】/.test(文字) || /要收口吗/.test(文字)) {
          return { 已收下: true, 对方忙: false };
        }
        const 完整名字 = 对话编号.startsWith("板块-")
          ? 对话编号
          : 分身名字.get(对话编号) ?? "";
        const 名字 = 完整名字.replace(/^板块-/, "").split("-话题-")[0];
        if (!名字) return { 已收下: true, 对方忙: false };
        setTimeout(() => {
          void 核心
            ?.说({
              话题编号,
              内容: `${名字}说了`,
              调用者: { 名字: 完整名字, 对话编号 },
            })
            .catch(() => {});
        }, 0);
        return { 已收下: true, 对方忙: false };
      },
    ],
    [
      "发动机.关对话",
      async (参数) => {
        关过的.push(参数?.对话编号);
        return { 已关闭: true };
      },
    ],
    [
      "交流.发",
      async (参数) => {
        交流发的.push(参数);
        return { 消息编号: `消息-${交流发的.length}`, 结果: "已送达" };
      },
    ],
    [
      "记忆.追加决策",
      async (参数) => {
        记忆写的.push(参数);
        return { 写好了: true };
      },
    ],
    [
      "记忆.读",
      async (参数) => ({
        板块: 参数?.板块,
        存在: true,
        内容: `# 私有记忆\n\n## §〇 当前交接\n\n旧交接-${参数?.板块}\n\n## §五 决策与坑\n\n旧坑\n`,
      }),
    ],
    [
      "记忆.写交接",
      async (参数) => {
        交接写的.push(参数);
        return { 写好了: true };
      },
    ],
    [
      "给主人.说",
      async (参数) => {
        给主人说的.push(参数);
        return { 编号: `给主人-测试-${给主人说的.length}`, 时间: new Date().toISOString() };
      },
    ],
  ]);

  const 核心 = 建话题({
    根,
    配置: { 话题: { 主持: "甲", ...配置 } },
    // 用插件自己那份 默认设置.json，别只吃代码里的兜底：
    // 默认值改了（比如 会议记录.带发言要点）这里也得跟着红。
    基础设置: 话题默认设置,
    取能力: async (名) => {
      if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
      return 能力表.get(名);
    },
    发事件: () => {},
  });

  return {
    根,
    核心,
    发出去的,
    开过的,
    关过的,
    交流发的,
    记忆写的,
    交接写的,
    给主人说的,
    清理() {
      核心?.清理();
      fs.rmSync(根, { recursive: true, force: true });
    },
  };
}

function 读小核心话题(环境, 编号) {
  const 表 = JSON.parse(
    fs.readFileSync(path.join(环境.根, "data", "插件", "话题", "话题表.json"), "utf8"),
  );
  return 表.话题们[编号];
}

function 读小核心话题文件(环境, 编号) {
  return fs.readFileSync(path.join(环境.根, "共享", "话题", `${编号}.md`), "utf8");
}

test("5. 私聊来回到 5 次 → 提醒开话题的人；不收，到时间自动收", async () => {
  const 环境 = 造小核心({ 自动说: false });
  try {
    const 说 = 环境.核心.说;
    let 编号 = "";
    for (let 轮 = 0; 轮 < 5; 轮++) {
      const 甲 = await 说({
        给谁: "乙",
        内容: `甲第 ${轮 + 1} 句`,
        调用者: { 名字: "甲", 对话编号: "板块-甲" },
      });
      编号 = 甲.话题编号;
      await 说({
        话题编号: 编号,
        内容: `乙第 ${轮 + 1} 句`,
        调用者: { 名字: "乙", 对话编号: "板块-乙" },
      });
    }

    const 提醒 = 环境.发出去的.find((项) => /到次数上限了/.test(项.文字));
    assert.ok(提醒, `应该提醒开话题的人：${JSON.stringify(环境.发出去的)}`);
    assert.equal(提醒.对话编号, "板块-甲", "提醒要发给开话题的人");
    assert.equal(读小核心话题(环境, 编号).提醒过上限, true);

    // 把时间往后拨，模拟过了「到上限等收口分钟」。
    await 环境.核心.检查一遍({ 现在: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
    assert.equal(读小核心话题(环境, 编号).状态, "已收");
    assert.match(读小核心话题文件(环境, 编号), /到了次数上限，自动结束/);
  } finally {
    环境.清理();
  }
});

test("6. 开会：乙主对话在忙 → 开分身发言，会照样往下走，没有弃权", async () => {
  const 环境 = 造小核心({ 配置: { 开会最多轮数: 1 }, 忙们: ["板块-乙"] });
  try {
    const 会 = await 环境.核心.开会({
      种类: "小会",
      议题: "忙就开分身",
      叫谁: ["甲", "乙"],
      谁叫的: "自动",
      超时毫秒: 500,
      收口超时毫秒: 200,
    });
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");

    assert.ok(
      环境.开过的.some((项) => /^板块-乙-话题-/.test(项.名字)),
      "乙的主对话在忙，应该给它开分身",
    );
    const 文本 = 读小核心话题文件(环境, 会.话题编号);
    assert.match(文本, /乙说了/, "分身说的话要记进话题");
    assert.doesNotMatch(文本, /（这一轮没说）/, "有人说话就不该记「这一轮没说」");
    assert.doesNotMatch(文本, /弃权/, "会里不再有弃权");
  } finally {
    环境.清理();
  }
});

test("7. 开会到轮数上限 → 只叫主持收口；不收，自动收", async () => {
  const 环境 = 造小核心({ 配置: { 开会最多轮数: 1 } });
  try {
    const 会 = await 环境.核心.开会({
      种类: "小会",
      议题: "到上限了",
      叫谁: ["甲", "乙"],
      谁叫的: "自动",
      超时毫秒: 500,
      收口超时毫秒: 200,
    });
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等自动收口");

    const 收口提示 = 环境.发出去的.filter((项) => /到轮数上限/.test(项.文字));
    assert.equal(收口提示.length, 1, "只叫主持收口一次");
    assert.equal(收口提示[0].对话编号, "板块-甲", "只叫主持（甲）收口");
    assert.ok(
      !环境.发出去的.some((项) => /要收口吗/.test(项.文字)),
      "已经到上限，不该再问「继续还是收口」",
    );

    const 文本 = 读小核心话题文件(环境, 会.话题编号);
    assert.match(文本, /到了轮数上限，自动结束/);
    assert.match(文本, /甲说了/);
    assert.match(文本, /乙说了/);

    const 记录 = fs.readFileSync(path.join(环境.根, "共享", "最近定了什么.md"), "utf8");
    assert.match(记录, /到了轮数上限，自动结束/);
    // 任务 0063：会议记录默认不拄一遍「发言要点」，发言全文只在话题文件里。
    // 插件 默认设置.json 里把 会议记录.带发言要点 改成 true，下面这条就得红。
    assert.equal(
      话题默认设置.会议记录.带发言要点,
      false,
      "插件 默认设置.json 的 会议记录.带发言要点 应该是 false",
    );
    assert.doesNotMatch(记录, /发言要点：/, "会议记录默认不该带发言要点");
    assert.match(记录, /结论：到了轮数上限，自动结束/, "不带发言要点也要有结论");
  } finally {
    环境.清理();
  }
});

test("8. 收话题带建议 → 走「给主人说」，不写待办板；最近定了什么多一段", async () => {
  const 环境 = 造小核心({ 自动说: false });
  try {
    const 会 = await 环境.核心.开会({
      种类: "临时",
      议题: "建议测试",
      叫谁: ["甲", "乙"],
      谁叫的: "自动",
      超时毫秒: 500,
      收口超时毫秒: 200,
    });
    // 先放一份人写的待办板，收口后必须一字不变（任务 0080）。
    const 待办文件 = path.join(环境.根, "共享", "待办板.md");
    fs.mkdirSync(path.dirname(待办文件), { recursive: true });
    const 板原文 = "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n- 人写的活\n";
    fs.writeFileSync(待办文件, 板原文, "utf8");
    const 收 = await 环境.核心.收口({
      话题编号: 会.话题编号,
      结论: "先这样",
      共识: "都同意",
      分歧: "没有",
      建议: ["加个巡检"],
      调用者: { 名字: "甲", 对话编号: "板块-甲" },
    });
    assert.equal(收.收了, true, JSON.stringify(收));

    assert.equal(
      fs.readFileSync(待办文件, "utf8"),
      板原文,
      "收话题的建议不许再写待办板（板只留一处写入口）",
    );
    assert.equal(环境.给主人说的.length, 1, "一条建议要走给主人说一条");
    assert.equal(环境.给主人说的[0].种类, "要你定", "建议归「要你定」");
    assert.match(环境.给主人说的[0].内容, /加个巡检/);
    assert.equal(环境.给主人说的[0].板块, "甲", "谁说的事就记谁");
    assert.equal(收.给主人的建议[0].送到, true, JSON.stringify(收.给主人的建议));

    const 记录 = fs.readFileSync(path.join(环境.根, "共享", "最近定了什么.md"), "utf8");
    assert.match(记录, /建议测试/);
    assert.match(记录, /共识：都同意/);
    assert.match(记录, /给主人的建议/);
  } finally {
    环境.清理();
  }
});

test("9. 发 总钟.到点 {板块: 脑壳, 要做的事: 开周会} → 开了一场周会", async () => {
  const 环境 = await 起环境({
    配置覆盖: { 话题: { 默认叫谁: { 周会: ["脑壳", "锤子"] } } },
  });
  try {
    环境.装好.总线.发("总钟.到点", { 板块: "脑壳", 要做的事: "开周会" });
    const 表文件 = path.join(环境.临时.根, "data", "插件", "话题", "话题表.json");
    await 等(
      () => {
        if (!fs.existsSync(表文件)) return false;
        const 表 = JSON.parse(fs.readFileSync(表文件, "utf8"));
        return Object.values(表.话题们).some((项) => 项.会议?.种类 === "周会");
      },
      5000,
      "等周会开起来",
    );

    const 表 = JSON.parse(fs.readFileSync(表文件, "utf8"));
    const 会 = Object.values(表.话题们).find((项) => 项.会议?.种类 === "周会");
    assert.ok(会, "应该有一场周会");
    assert.equal(会.会议.主持人, "脑壳");
    assert.equal(会.会议.谁叫的, "自动");
    assert.deepEqual(会.参与者.map((人) => 人.名字), ["脑壳", "锤子"]);
    assert.match(会.会议.议题, /互相矛盾的规矩/);
  } finally {
    await 收(环境);
  }
});

test("11. 周会默认名单自动取：四个板块（含复盘）自会的周会，复盘也得在", async () => {
  const 环境 = await 起环境({
    板块们: ["脑壳", "锤子", "版本之子", "复盘"],
  });
  try {
    const 表文件 = path.join(环境.临时.根, "data", "插件", "话题", "话题表.json");
    环境.装好.总线.发("总钟.到点", { 板块: "脑壳", 要做的事: "开周会" });
    await 等(
      () => {
        if (!fs.existsSync(表文件)) return false;
        const 表 = JSON.parse(fs.readFileSync(表文件, "utf8"));
        return Object.values(表.话题们).some((项) => 项.会议?.种类 === "周会");
      },
      8000,
      "等周会开起来",
    );

    const 表 = JSON.parse(fs.readFileSync(表文件, "utf8"));
    const 会 = Object.values(表.话题们).find((项) => 项.会议?.种类 === "周会");
    assert.ok(会, "应该有一场周会");
    const 名单 = 会.参与者.map((人) => 人.名字);
    assert.ok(名单.includes("复盘"), `周会名单要自动带上复盘：${JSON.stringify(名单)}`);
    assert.deepEqual([...名单].sort(), ["复盘", "版本之子", "脑壳", "锤子"].sort());
  } finally {
    await 收(环境);
  }
});

test("12. 手动调「话题.开会」开周会，名单也自动取（不能只有自动开会才对）", async () => {
  const 环境 = await 起环境({
    板块们: ["脑壳", "锤子", "版本之子", "复盘"],
  });
  try {
    const 开会 = await 环境.能力("话题.开会");
    const 会 = await 开会({ 种类: "周会" });
    assert.ok(Array.isArray(会.叫谁), JSON.stringify(会));
    assert.ok(会.叫谁.includes("复盘"), `手动开周会也要带复盘：${JSON.stringify(会.叫谁)}`);
    assert.deepEqual([...会.叫谁].sort(), ["复盘", "版本之子", "脑壳", "锤子"].sort());
  } finally {
    await 收(环境);
  }
});

test("13. 板块多于上限 4 的周会 → 全员参会、不截断、没叫上为空", async () => {
  const 环境 = 造小核心({
    板块们: ["甲", "乙", "丙", "丁", "戊"],
    自动说: true,
  });
  try {
    const 会 = await 环境.核心.开会({
      种类: "周会",
      谁叫的: "自动",
      超时毫秒: 300,
      收口超时毫秒: 200,
    });
    assert.equal(会.叫谁.length, 5, JSON.stringify(会.叫谁));
    assert.deepEqual([...会.叫谁].sort(), ["丁", "丙", "乙", "戊", "甲"].sort());
    assert.deepEqual(会.没叫上 ?? [], [], "周会不该有没叫上的人");
    assert.ok(!会.提示, `周会不该有截断提示：${JSON.stringify(会.提示)}`);
    // 主持在前，其余按板块列表顺序。
    assert.equal(会.叫谁[0], "甲", `主持要排第一：${JSON.stringify(会.叫谁)}`);
    assert.deepEqual(会.叫谁.slice(1), ["乙", "丙", "丁", "戊"]);

    const 日志 = fs.readFileSync(
      path.join(环境.根, "data", "插件", "话题", "话题.jsonl"),
      "utf8",
    );
    assert.ok(!/因为上限 4，没叫上/.test(日志), `周会不该记截断日志：${日志}`);
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");
  } finally {
    环境.清理();
  }
});

test("13b. 小会指定两个人 → 仍然只叫这两个，不被周会的全员放大", async () => {
  const 环境 = 造小核心({
    板块们: ["甲", "乙", "丙", "丁", "戊"],
    自动说: true,
  });
  try {
    const 会 = await 环境.核心.开会({
      种类: "小会",
      叫谁: ["甲", "乙"],
      谁叫的: "自动",
      超时毫秒: 300,
      收口超时毫秒: 200,
    });
    assert.deepEqual(会.叫谁, ["甲", "乙"], JSON.stringify(会.叫谁));
    assert.ok(!会.没叫上, `两个人不该触发截断：${JSON.stringify(会)}`);
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");
  } finally {
    环境.清理();
  }
});

test("13c. 显式配了保险丝 4 时，小会仍然截断，日志和没叫上提示整套还在", async () => {
  const 环境 = 造小核心({
    板块们: ["甲", "乙", "丙", "丁", "戊"],
    配置: { 最多几个人: 4 },
    自动说: true,
  });
  try {
    const 会 = await 环境.核心.开会({
      种类: "小会",
      叫谁: ["甲", "乙", "丙", "丁", "戊"],
      谁叫的: "自动",
      超时毫秒: 300,
      收口超时毫秒: 200,
    });
    assert.equal(会.叫谁.length, 4, JSON.stringify(会.叫谁));
    assert.deepEqual(会.叫谁, ["甲", "乙", "丙", "丁"]);
    assert.deepEqual(会.没叫上, ["戊"], JSON.stringify(会));
    assert.match(会.提示, /上限 4/);
    assert.match(会.提示, /戊/);

    const 日志 = fs.readFileSync(
      path.join(环境.根, "data", "插件", "话题", "话题.jsonl"),
      "utf8",
    );
    assert.match(日志, /因为上限 4，没叫上：戊/);
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");
  } finally {
    环境.清理();
  }
});

test("13d. 五个板块开小会 / 临时会不指定人 → 五个全在（保险丝默认不限，不再截到 4 个）", async () => {
  const 板块们 = ["甲", "乙", "丙", "丁", "戊"];
  for (const 种类 of ["小会", "临时"]) {
    const 环境 = 造小核心({ 板块们, 自动说: true });
    try {
      const 会 = await 环境.核心.开会({
        种类,
        谁叫的: "自动",
        超时毫秒: 300,
        收口超时毫秒: 200,
      });
      assert.equal(会.叫谁.length, 5, `${种类}：${JSON.stringify(会.叫谁)}`);
      assert.deepEqual([...会.叫谁].sort(), [...板块们].sort(), 种类);
      assert.deepEqual(会.没叫上 ?? [], [], `${种类}不该有没叫上的人`);
      assert.ok(!会.提示, `${种类}不该有截断提示：${JSON.stringify(会.提示)}`);
      const 日志 = fs.readFileSync(
        path.join(环境.根, "data", "插件", "话题", "话题.jsonl"),
        "utf8",
      );
      assert.ok(!/没叫上/.test(日志), `${种类}不该记截断日志：${日志}`);

      const 表 = 读小核心话题(环境, 会.话题编号);
      assert.equal(表.参与者.length, 5, `${种类}要真的五个人都在`);
      await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");
    } finally {
      环境.清理();
    }
  }
});

test("13e. 六个板块、保险丝显式设 5 → 六选五，截断并给出没叫上", async () => {
  const 环境 = 造小核心({
    板块们: ["甲", "乙", "丙", "丁", "戊", "己"],
    配置: { 最多几个人: 5 },
    自动说: true,
  });
  try {
    const 会 = await 环境.核心.开会({
      种类: "小会",
      谁叫的: "自动",
      超时毫秒: 300,
      收口超时毫秒: 200,
    });
    assert.equal(会.叫谁.length, 5, JSON.stringify(会.叫谁));
    assert.equal(会.叫谁[0], "甲", `主持要排第一：${JSON.stringify(会.叫谁)}`);
    assert.deepEqual(会.没叫上, ["己"], JSON.stringify(会));
    assert.match(会.提示, /上限 5/);
    assert.match(会.提示, /己/);

    const 日志 = fs.readFileSync(
      path.join(环境.根, "data", "插件", "话题", "话题.jsonl"),
      "utf8",
    );
    assert.match(日志, /因为上限 5，没叫上：己/);
    assert.equal(读小核心话题(环境, 会.话题编号).参与者.length, 5);
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");
  } finally {
    环境.清理();
  }
});

test("14. 拿不到板块列表 → 退回原来写死的那三个，日志记一句", async () => {
  const 环境 = 造小核心({
    板块们: ["脑壳", "锤子", "版本之子"],
    // 本单只验名单兜底，不管轮数；自动说关着时每轮都得等超时，
    // 默认 5 轮要跑 6.8 秒，离 8 秒上限太近，机器一忙就红。限定 1 轮。
    配置: { 主持: "脑壳", 开会最多轮数: 1 },
    有板块列表: false,
    自动说: false,
  });
  try {
    const 会 = await 环境.核心.开会({
      种类: "周会",
      谁叫的: "自动",
      超时毫秒: 300,
      收口超时毫秒: 200,
    });
    assert.deepEqual(会.叫谁, ["脑壳", "锤子", "版本之子"]);
    const 日志 = fs.readFileSync(
      path.join(环境.根, "data", "插件", "话题", "话题.jsonl"),
      "utf8",
    );
    assert.match(日志, /拿不到板块列表，退回默认名单/);
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 8000, "等会收口");
  } finally {
    环境.清理();
  }
});

test("10. 改 config 把「开会最多轮数」设成 2 → 第 2 轮后就叫收口", async () => {
  const 环境 = 造小核心({ 配置: { 开会最多轮数: 2 } });
  try {
    const 会 = await 环境.核心.开会({
      种类: "小会",
      议题: "两轮就收",
      叫谁: ["甲", "乙"],
      谁叫的: "自动",
      超时毫秒: 300,
      收口超时毫秒: 200,
    });
    await 等(() => 读小核心话题(环境, 会.话题编号).状态 === "已收", 10000, "等自动收口");

    const 到上限 = 环境.发出去的.filter((项) => /到轮数上限/.test(项.文字));
    assert.equal(到上限.length, 1);
    assert.ok(
      环境.发出去的.some((项) => /要收口吗/.test(项.文字)),
      "第 1 轮叫完应该问一次继续还是收口",
    );
    assert.ok(
      !环境.发出去的.some((项) => /第 3 轮】/.test(项.文字)),
      "最多两轮，不该再叫第 3 轮",
    );

    const 表 = 读小核心话题(环境, 会.话题编号);
    assert.equal(表.会议.发言.length, 2);
    assert.equal(表.会议.发言[0].length, 2);
    assert.equal(表.会议.发言[1].length, 2);
  } finally {
    环境.清理();
  }
});
