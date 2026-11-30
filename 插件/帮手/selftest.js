// 帮手自检：用临时根和假能力，不碰项目里的对话和记忆。
// 正常：开帮手、工具只给公共的、只读帮手只给读工具、开场不含私有记忆、交回执后关掉、编号往上排。
// 坏样本：找不到派单必须被拒；放行了就说明派单校验是摆设。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setup } from "./index.js";
import { 建帮手 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生帮手自检-"));

function 写文件(相对, 内容) {
  const 文件 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

写文件(
  "板块/锤子/配置.json",
  `${JSON.stringify(
    {
      名字: "锤子",
      模型: { 提供方: "假", 型号: "假" },
      工具: ["read", "write", "bash"],
      专属插件: ["锤子专属"],
    },
    null,
    2,
  )}\n`,
);
写文件(
  "板块/锤子/记忆/私有记忆.md",
  ["# 私有记忆", "", "## 核心职责", "", "私有-核心职责-锤子", "", "## §五 决策与坑", "", "私有-坑-锤子", ""].join(
    "\n",
  ),
);
写文件(
  "板块/脑壳/记忆/项目记忆/测试项目.md",
  [
    "# 测试项目 项目记忆",
    "",
    "## 状态",
    "",
    "进行中",
    "",
    "## 对齐",
    "",
    "- 项目：测试项目",
    "- 主人原话：把这件事做完",
    "- 要什么：一个能用的东西",
    "- 做到什么程度算完：测试全过",
    "- 怎么验：跑 bin/test",
    "",
    "## 项目规矩",
    "",
    "这个项目发版前必须跑 bin/test。",
    "",
  ].join("\n"),
);
写文件(
  "data/插件/交流/消息.jsonl",
  [
    {
      编号: "派单-1",
      谁: "脑壳",
      给谁: "锤子",
      类型: "派单",
      要回执: true,
      正文: "现象：现在没有东西\n照哪做：照任务单做\n怎么验：跑 bin/test\n回一句：做完回执",
    },
    {
      编号: "派单-2",
      谁: "脑壳",
      给谁: "锤子",
      类型: "派单",
      要回执: true,
      正文: "现象：第二件\n照哪做：照任务单做\n怎么验：跑 bin/test\n回一句：做完回执",
    },
    { 编号: "不是派单", 谁: "脑壳", 给谁: "锤子", 类型: "商量", 正文: "随便说说" },
  ]
    .map((项) => JSON.stringify(项))
    .join("\n") + "\n",
);

// 任务池.列 的假单子：帮手只按能力问它要，不再自己读单子文件。
// 0007 有消息编号，0008 没有，0009 给别的板块，0010 已完成。
function 造单子({ 编号, 消息编号 = "", 给谁 = "锤子", 状态 = "待领", 正文 }) {
  return {
    编号,
    消息编号,
    谁派的: "脑壳",
    给谁,
    时间: "2026-11-06T00:00:00.000Z",
    紧急: false,
    紧急理由: "",
    状态,
    谁在做: "",
    同一件事: "",
    摘要: "",
    文件: `共享/任务池/${编号}.md`,
    正文,
    最后动静时间: "2026-11-06T00:00:00.000Z",
    备注们: [],
  };
}

const 单子们 = new Map(
  [
    造单子({ 编号: "0007", 消息编号: "派单-1", 正文: "现象：任务池里的活\n照哪做：照任务单 20 做" }),
    造单子({ 编号: "0008", 状态: "在做", 正文: "现象：没有消息编号的活\n照哪做：照任务单 20 做" }),
    造单子({ 编号: "0009", 给谁: "版本之子", 正文: "现象：别人的活" }),
    造单子({ 编号: "0010", 状态: "完成", 正文: "现象：已经干完的活" }),
  ].map((单) => [单.编号, 单]),
);

const 注册的能力 = new Map();
const 登记的工具 = [];
const 开过的 = [];
const 说过的 = [];
const 关过的 = [];
const 订阅表 = new Map();
const 开着的 = new Set();
let 对话号 = 0;
let 发失败 = false;

const 能力表 = new Map([
  [
    "板块.开场提示词",
    async ({ 名字 }) =>
      `【身份卡】\n身份-${名字}\n\n【§〇 当前交接】\n交接-${名字}\n`,
  ],
  [
    "板块.对话编号",
    async ({ 名字 }) => ({ 名字, 对话编号: `板块-${名字}` }),
  ],
  [
    "发动机.看对话",
    async ({ 对话编号 }) => {
      if (!开着的.has(对话编号)) throw new Error(`没有这个对话：${对话编号}`);
      return { 对话编号, 忙: false, 记录文件: `data/插件/发动机/对话/${对话编号}.jsonl` };
    },
  ],
  [
    "发动机.列对话",
    async () => [...开着的].map((对话编号) => ({ 对话编号, 忙: false })),
  ],
  [
    "发动机.登记工具",
    async (参数) => {
      登记的工具.push(参数);
      return { 登记了: true, 工具名: 参数.工具名 };
    },
  ],
  [
    "板块.找",
    async ({ 名字 }) => {
      if (名字 !== "锤子") return null;
      return { 名字: "锤子", 文件夹: "锤子", 对话编号: "板块-锤子", 状态: "在" };
    },
  ],
  [
    "任务池.列",
    async (参数 = {}) => {
      const 编号 = String(参数.编号 ?? "")
        .trim()
        .replace(/\.md$/u, "");
      const 单 = 单子们.get(编号);
      return 单 ? [structuredClone(单)] : [];
    },
  ],
  [
    "记忆.读项目",
    async ({ 板块, 项目 }) => {
      assert.equal(板块, "脑壳", "帮手只读脑壳的项目记忆");
      const 文件 = path.join(根, "板块", "脑壳", "记忆", "项目记忆", `${项目}.md`);
      const 存在 = fs.existsSync(文件);
      return { 板块, 项目, 存在, 内容: 存在 ? fs.readFileSync(文件, "utf8") : "" };
    },
  ],
  [
    "记忆.读",
    async ({ 板块 }) => ({
      板块,
      存在: true,
      内容: [
        "# 私有记忆",
        "",
        "## 核心职责",
        "",
        `私有-核心职责-${板块}`,
        "",
        "## §〇 当前交接",
        "",
        `交接-${板块}`,
        "",
        "## §五 决策与坑",
        "",
        `私有-坑-${板块}`,
        "",
      ].join("\n"),
    }),
  ],
  [
    "发动机.工具列表",
    async () => [
      { 工具名: "发消息给板块", 来源插件: "交流", 类型: "公共" },
      { 工具名: "开帮手", 来源插件: "帮手", 类型: "公共" },
      { 工具名: "专属锤子", 来源插件: "锤子专属", 类型: "专属" },
    ],
  ],
  [
    "发动机.开对话",
    async (参数) => {
      开过的.push(参数);
      对话号 += 1;
      开着的.add(参数.对话编号);
      return { 对话编号: 参数.对话编号, 记录文件: `data/插件/发动机/对话/${对话号}.jsonl` };
    },
  ],
  [
    "发动机.发一句话",
    async (参数) => {
      if (发失败) throw new Error("对方叫不到");
      说过的.push(参数);
      return { 已收下: true, 对方忙: false };
    },
  ],
  [
    "发动机.关对话",
    async (参数) => {
      关过的.push(参数);
      开着的.delete(参数.对话编号);
      return { 已关闭: true };
    },
  ],
]);

const ctx = {
  配置: {},
  注册能力(名, 函数) {
    注册的能力.set(名, 函数);
  },
  async 取能力(名) {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
  发事件() {},
  订阅(名, 函数) {
    订阅表.set(名, 函数);
    return () => {};
  },
};

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

let 退出码 = 0;

try {
  await setup(ctx);

  const 开 = 注册的能力.get("帮手.开");
  assert.ok(开, "帮手.开 要注册");
  assert.ok(注册的能力.get("帮手.看"), "帮手.看 要注册");
  assert.ok(注册的能力.get("帮手.说"), "帮手.说 要注册");
  assert.ok(注册的能力.get("帮手.关"), "帮手.关 要注册");
  assert.ok(注册的能力.get("帮手.重交通知"), "帮手.重交通知 要注册");
  assert.deepEqual(
    登记的工具.map((项) => 项.工具名).sort(),
    ["关分身", "给分身说", "开帮手", "看分身"].sort(),
  );
  assert.equal(登记的工具[0].类型, "公共");
  assert.ok(订阅表.get("交流.送达"), "要订阅交流.送达");
  assert.ok(订阅表.get("对话.关了"), "要订阅对话.关了");
  assert.ok(订阅表.get("对话.说完了"), "要订阅对话.说完了");
  assert.ok(订阅表.get("对话.出错"), "要订阅对话.出错");
  assert.ok(订阅表.get("对话.停了"), "要订阅对话.停了");

  if (是坏样本) {
    let 拒了 = false;
    try {
      await 开({ 板块: "锤子", 派单消息编号: "没有这条", 项目: "测试项目" });
    } catch (错误) {
      拒了 = /找不到派单/.test(String(错误?.message ?? 错误));
    }
    if (拒了) {
      console.error("帮手坏样本按预期被拒：找不到派单开不了帮手");
      退出码 = 1;
    } else {
      console.error("帮手坏样本没被拒：找不到派单居然也开了帮手");
      退出码 = 0;
    }
  } else {
    const 结果 = await 开({
      板块: "锤子",
      派单消息编号: "派单-1",
      项目: "测试项目",
      调用者: { 名字: "锤子" },
    });
    assert.equal(结果.名字, "锤子-帮手-1");
    assert.equal(结果.对话编号, "锤子-帮手-1");

    assert.equal(开过的.length, 1);
    const 开参数 = 开过的[0];
    assert.equal(开参数.名字, "锤子-帮手-1");
    assert.equal(开参数.对话编号, "锤子-帮手-1");
    assert.deepEqual(开参数.工具, ["read", "write", "bash", "发消息给板块", "开帮手"]);
    assert.ok(!开参数.工具.includes("专属锤子"), "帮手不该拿到板块的专属工具");

    const 开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", "锤子-帮手-1.md"),
      "utf8",
    );
    assert.match(开场, /你是 锤子 的帮手/);
    assert.match(开场, /【来自 脑壳 · 派单 · 编号 派单-1】/);
    assert.match(开场, /现象：现在没有东西/);
    assert.match(开场, /【项目记忆】/);
    assert.match(开场, /- 主人原话：把这件事做完/);
    assert.match(开场, /【项目规矩】/);
    assert.match(开场, /这个项目发版前必须跑 bin\/test/);
    assert.match(开场, /干完用 发消息给板块 给 锤子 发回执，四件事各一句/);
    assert.doesNotMatch(开场, /私有-核心职责-锤子|私有-坑-锤子/, "不能放板块的私有记忆");

    assert.equal(说过的.length, 1);
    assert.equal(说过的[0].对话编号, "锤子-帮手-1");
    assert.equal(说过的[0].文字, "开工");

    const 编号 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(编号.下一个, 2);
    assert.equal(编号.帮手.length, 1);
    assert.equal(编号.帮手[0].名字, "锤子-帮手-1");
    assert.equal(编号.帮手[0].派单消息编号, "派单-1");
    assert.equal(编号.帮手[0].开着, true);

    await assert.rejects(
      开({
        派单消息编号: "派单-2",
        项目: "测试项目",
        调用者: { 名字: "锤子-帮手-1" },
      }),
      /帮手不能再开帮手/,
    );

    const 收到回执 = 订阅表.get("交流.送达");
    await 收到回执({ 类型: "回执", 谁: "锤子", 回的是: "派单-1", 消息编号: "回执-1" });
    assert.equal(关过的.length, 1);
    assert.equal(关过的[0].对话编号, "锤子-帮手-1");
    const 关后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(关后.帮手[0].开着, false);
    assert.ok(关后.帮手[0].关的时间, "关掉要记时间");

    const 第二个 = await 开({
      板块: "锤子",
      派单消息编号: "派单-2",
      项目: "测试项目",
      调用者: { 名字: "锤子" },
    });
    assert.equal(第二个.名字, "锤子-帮手-2", "编号要从 1 往上递增");

    const 只读 = await 开({
      板块: "锤子",
      派单消息编号: "派单-2",
      项目: "测试项目",
      只读: true,
      调用者: { 名字: "锤子" },
    });
    assert.equal(只读.名字, "锤子-帮手-3");
    assert.equal(只读.只读, true);

    const 只读参数 = 开过的.at(-1);
    assert.deepEqual(
      只读参数.工具,
      ["read", "grep", "find", "ls", "发消息给板块", "开帮手"],
      "只读帮手只该有四样读工具，公共工具照旧",
    );

    const 只读开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", `${只读.名字}.md`),
      "utf8",
    );
    assert.match(只读开场, /你是只读帮手，不许改文件、不许跑命令/);

    const 只读后编号 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(只读后编号.帮手.find((项) => 项.名字 === 只读.名字)?.只读, true);
    assert.equal(只读后编号.帮手.find((项) => 项.名字 === "锤子-帮手-1")?.只读, false);

    // —— 任务池的单编号 ——
    // 两个编号都不填：拒。
    await assert.rejects(
      开({ 板块: "锤子", 项目: "测试项目", 调用者: { 名字: "锤子" } }),
      /要写明任务编号或派单消息编号/,
    );

    // 单子不存在：拒。
    await assert.rejects(
      开({ 板块: "锤子", 任务编号: "9999", 项目: "测试项目", 调用者: { 名字: "锤子" } }),
      /找不到任务：9999/,
    );

    // 单子给的是别的板块：拒。
    await assert.rejects(
      开({ 板块: "锤子", 任务编号: "0009", 项目: "测试项目", 调用者: { 名字: "锤子" } }),
      /任务 0009 是给「版本之子」的，不是给「锤子」的/,
    );

    // 单子已经完成：拒。
    await assert.rejects(
      开({ 板块: "锤子", 任务编号: "0010", 项目: "测试项目", 调用者: { 名字: "锤子" } }),
      /任务 0010 已经是 完成，不开帮手/,
    );

    // 两个都填、消息编号对不上：拒。
    await assert.rejects(
      开({
        板块: "锤子",
        任务编号: "0007",
        派单消息编号: "派单-2",
        项目: "测试项目",
        调用者: { 名字: "锤子" },
      }),
      /对不上/,
    );

    // 用任务编号开：开场有单子的派单原文；单子有消息编号就照旧发回执。
    const 用任务开 = await 开({
      板块: "锤子",
      任务编号: "0007",
      项目: "测试项目",
      调用者: { 名字: "锤子" },
    });
    assert.equal(用任务开.名字, "锤子-帮手-4");
    const 任务开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", `${用任务开.名字}.md`),
      "utf8",
    );
    assert.match(任务开场, /【来自 脑壳 · 任务 · 编号 0007】/);
    assert.match(任务开场, /现象：任务池里的活/);
    assert.doesNotMatch(任务开场, /要回执/);
    assert.match(任务开场, /干完用 发消息给板块 给 锤子 发回执，四件事各一句/);

    const 用任务后编号 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 用任务这条 = 用任务后编号.帮手.find((项) => 项.名字 === 用任务开.名字);
    assert.equal(用任务这条.任务编号, "0007");
    assert.equal(用任务这条.派单消息编号, "派单-1", "单子有消息编号就同时填上");

    // 单子没有消息编号：回执规矩改成报备。
    const 无消息开 = await 开({
      板块: "锤子",
      任务编号: "0008",
      项目: "测试项目",
      调用者: { 名字: "锤子" },
    });
    assert.equal(无消息开.名字, "锤子-帮手-5");
    const 无消息开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", `${无消息开.名字}.md`),
      "utf8",
    );
    assert.match(
      无消息开场,
      /干完用 发消息给板块 给 锤子 发一条报备，开头写上『任务 0008』，说清结论、证据、还差什么/,
    );
    const 无消息后编号 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 无消息这条 = 无消息后编号.帮手.find((项) => 项.名字 === 无消息开.名字);
    assert.equal(无消息这条.任务编号, "0008");
    assert.equal(无消息这条.派单消息编号, null);

    // 任务池.状态变了：不是终态不关，到了终态就关。
    const 收到状态 = 订阅表.get("任务池.状态变了");
    assert.ok(收到状态, "要订阅 任务池.状态变了");
    await 收到状态({ 编号: "0008", 状态: "在做" });
    const 在做后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(
      在做后.帮手.find((项) => 项.名字 === 无消息开.名字)?.开着,
      true,
      "状态不是终态就不该关",
    );

    const 关之前 = 关过的.length;
    await 收到状态({ 编号: "0008", 状态: "完成" });
    assert.equal(关过的.length, 关之前 + 1);
    assert.equal(关过的.at(-1).对话编号, 无消息开.名字);
    const 完成后再读 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(完成后再读.帮手.find((项) => 项.名字 === 无消息开.名字)?.开着, false);

    // 老干活帮手传「带记忆」：要恢复旧行为，带上 §〇 当前交接。
    const 带记忆开 = await 开({
      板块: "锤子",
      派单消息编号: "派单-2",
      项目: "测试项目",
      带记忆: true,
      调用者: { 名字: "锤子" },
    });
    assert.match(带记忆开.名字, /^锤子-帮手-\d+$/);
    const 带记忆开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", `${带记忆开.名字}.md`),
      "utf8",
    );
    assert.match(带记忆开场, /【当前交接】/);
    assert.match(带记忆开场, /交接-锤子/);
    assert.doesNotMatch(带记忆开场, /私有-核心职责-锤子|私有-坑-锤子/);

    // —— 通用分身：任务说明就够，不用项目/任务编号；工具按任务收窄 ——
    const 通用 = await 开({
      板块: "锤子",
      用途: "通用",
      任务说明: "把这件事查清楚，写成一句话",
      工具: ["read", "发消息给板块", "专属锤子"],
      调用者: { 名字: "锤子" },
    });
    assert.match(通用.名字, /^锤子-帮手-\d+$/);
    assert.equal(通用.用途, "通用");
    const 通用参数 = 开过的.at(-1);
    assert.deepEqual(通用参数.工具, ["read", "发消息给板块"], "按任务收窄，专属工具仍拿不到");
    const 通用开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", `${通用.名字}.md`),
      "utf8",
    );
    assert.match(通用开场, /【身份与背景】/);
    assert.match(通用开场, /交接-锤子/);
    assert.match(通用开场, /【任务说明】/);
    assert.match(通用开场, /把这件事查清楚/);
    assert.match(通用开场, /【交回】/);
    assert.doesNotMatch(通用开场, /私有-核心职责-锤子|私有-坑-锤子/);

    const 看分身 = 注册的能力.get("帮手.看");
    const 说分身 = 注册的能力.get("帮手.说");
    const 关分身 = 注册的能力.get("帮手.关");
    const 收到说完 = 订阅表.get("对话.说完了");
    const 收到出错 = 订阅表.get("对话.出错");
    const 收到停 = 订阅表.get("对话.停了");

    await assert.rejects(
      看分身({ 分身编号: 通用.名字, 调用者: { 名字: "版本之子" } }),
      /是 锤子 的/,
    );
    await assert.rejects(
      说分身({ 分身编号: 通用.名字, 内容: "偷改", 调用者: { 名字: "版本之子" } }),
      /是 锤子 的/,
    );
    await assert.rejects(
      关分身({ 分身编号: 通用.名字, 调用者: { 名字: "版本之子" } }),
      /是 锤子 的/,
    );

    const 看结果 = await 看分身({ 分身编号: 通用.名字, 调用者: { 名字: "锤子" } });
    assert.equal(看结果.状态, "在做");
    assert.equal(看结果.开着, true);

    const 补一句 = await 说分身({
      分身编号: 通用.名字,
      内容: "再补一句：只查不改",
      调用者: { 名字: "锤子" },
    });
    assert.equal(补一句.已收下, true);
    assert.equal(补一句.方式, "直接");

    // 普通回话（没有【交回】/【卡住】）不算交回：状态还在做，不通知。
    const 普通前通知数 = 说过的.filter((项) => /【分身 .*交回了】|【分身 .*卡住了】/.test(项.文字)).length;
    const 普通回 = await 收到说完({
      对话编号: 通用.名字,
      回复: "我先看了一下，还要再查一处，等下交回",
    });
    assert.equal(普通回.记了, false);
    const 普通后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 普通条 = 普通后.帮手.find((项) => 项.名字 === 通用.名字);
    assert.equal(普通条.状态, "在做", "普通回话不该标完成");
    assert.equal(普通条.结果, null, "普通回话不该记成结果");
    assert.equal(
      说过的.filter((项) => /【分身 .*交回了】|【分身 .*卡住了】/.test(项.文字)).length,
      普通前通知数,
      "普通回话不该通知",
    );

    // 分身说完一轮：记结果、通知本人；发出不等于已读。
    await 收到说完({
      对话编号: 通用.名字,
      回复: "【交回】\n结果：查清了\n证据：文件 A\n还没做完：无",
    });
    const 结果后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 结果这条 = 结果后.帮手.find((项) => 项.名字 === 通用.名字);
    assert.equal(结果这条.状态, "完成");
    assert.equal(结果这条.结果.内容, "查清了");
    assert.equal(结果这条.结果.证据, "文件 A");
    assert.equal(结果这条.通知.状态, "已发出");
    assert.equal(结果这条.本人已读, false);
    const 通知文字 = 说过的.filter((项) => /【分身 .*交回了】/.test(项.文字)).at(-1)?.文字 ?? "";
    assert.match(通知文字, /结果：查清了/);
    assert.match(通知文字, /证据：文件 A/);
    assert.match(通知文字, /还没做完：无/);
    assert.equal(
      说过的.filter((项) => /【分身 .*交回了】/.test(项.文字)).at(-1)?.对话编号,
      "板块-锤子",
      "结果要交回本人",
    );

    // 通知失败：结果留着，状态是「待交」；之后能重交。
    发失败 = true;
    await 收到说完({
      对话编号: 通用.名字,
      回复: "【卡住】\n结果：缺一样东西\n证据：日志 B\n还没做完：等本人给",
    });
    const 待交后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 待交这条 = 待交后.帮手.find((项) => 项.名字 === 通用.名字);
    assert.equal(待交这条.状态, "卡住");
    assert.equal(待交这条.结果.内容, "缺一样东西");
    assert.equal(待交这条.通知.状态, "待交");
    发失败 = false;
    const 重交 = await 注册的能力.get("帮手.重交通知")({ 分身编号: 通用.名字 });
    assert.equal(重交.重交[0].成功, true);
    const 重交后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(重交后.帮手.find((项) => 项.名字 === 通用.名字)?.通知.状态, "已发出");

    // 结束：只停对话，结果和记录都留着。
    const 关掉 = await 关分身({ 分身编号: 通用.名字, 调用者: { 名字: "锤子" } });
    assert.equal(关掉.已关, true);
    assert.ok(关掉.记录文件, "关掉也要留下记录文件位置");
    const 关后看 = await 看分身({ 分身编号: 通用.名字, 调用者: { 名字: "锤子" } });
    assert.equal(关后看.开着, false);
    assert.equal(关后看.结果.内容, "缺一样东西", "关掉不丢结果");

    // —— 出错和主动停：出错记卡住并通知；停下只标已停，不冒充完成；老模式不动 ——
    const 异常 = await 开({
      板块: "锤子",
      用途: "通用",
      任务说明: "跑一个会失败的活",
      调用者: { 名字: "锤子" },
    });
    const 异常通知前 = 说过的.filter((项) => /【分身 .*交回了】|【分身 .*卡住了】/.test(项.文字)).length;

    await 收到停({ 对话编号: 异常.名字, 原因: "被停下" });
    const 停后表 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 停后条 = 停后表.帮手.find((项) => 项.名字 === 异常.名字);
    assert.equal(停后条.状态, "已停", "主动停下不能记成完成");
    assert.equal(停后条.结果, null, "主动停下不算交回结果");
    assert.equal(
      说过的.filter((项) => /【分身 .*交回了】|【分身 .*卡住了】/.test(项.文字)).length,
      异常通知前,
      "主动停下不该发成功通知",
    );

    // 停下以后还能补要求继续做。
    await 说分身({ 分身编号: 异常.名字, 内容: "继续做", 调用者: { 名字: "锤子" } });
    const 继续后表 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(继续后表.帮手.find((项) => 项.名字 === 异常.名字)?.状态, "在做");

    // 模型调用失败：记「卡住」、保留错误、通知本人；通知失败留待交，之后能重交。
    发失败 = true;
    await 收到出错({ 对话编号: 异常.名字, 错误: "模型超时" });
    发失败 = false;
    const 出错后表 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 出错条 = 出错后表.帮手.find((项) => 项.名字 === 异常.名字);
    assert.equal(出错条.状态, "卡住");
    assert.equal(出错条.错误, "模型超时");
    assert.match(出错条.结果.内容, /模型调用失败：模型超时/);
    assert.equal(出错条.通知.状态, "待交", "通知失败要保留待交");

    const 重交异常 = await 注册的能力.get("帮手.重交通知")({ 分身编号: 异常.名字 });
    assert.equal(重交异常.重交[0].成功, true);
    const 出错重交后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 出错重交条 = 出错重交后.帮手.find((项) => 项.名字 === 异常.名字);
    assert.equal(出错重交条.通知.状态, "已发出");
    const 出错通知文字 = 说过的.filter((项) => /【分身 .*卡住了】/.test(项.文字)).at(-1)?.文字 ?? "";
    assert.match(出错通知文字, /结果：模型调用失败：模型超时/);

    // 出错后又来一个「停了」，不能把卡住洗成已停或完成。
    await 收到停({ 对话编号: 异常.名字, 原因: "被停下" });
    const 错后停表 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(错后停表.帮手.find((项) => 项.名字 === 异常.名字)?.状态, "卡住");

    // 老干活帮手：出错和停了都不改它的状态，维持旧模式。
    const 老前 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    ).帮手.find((项) => 项.名字 === 带记忆开.名字);
    await 收到出错({ 对话编号: 带记忆开.名字, 错误: "老模式出错" });
    await 收到停({ 对话编号: 带记忆开.名字, 原因: "被停下" });
    const 老后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    ).帮手.find((项) => 项.名字 === 带记忆开.名字);
    assert.equal(老后.状态, 老前.状态);
    assert.equal(老后.结果, null);
    assert.equal(老后.错误, null);

    await 关分身({ 分身编号: 异常.名字, 调用者: { 名字: "锤子" } });

    // —— 会议分身：走帮手开，固定只读 + 说话，同一场会名字不变，不自动开工 ——
    const 通知数之前 = 说过的.filter((项) => /【分身 .*交回了】|【分身 .*卡住了】/.test(项.文字)).length;
    const 说之前 = 说过的.length;
    const 会议 = await 开({
      板块: "锤子",
      用途: "会议",
      话题编号: "会-1",
      任务说明: "议题内容：定下一步",
      调用者: { 名字: "锤子" },
    });
    assert.equal(会议.名字, "板块-锤子-话题-会-1");
    assert.deepEqual(
      开过的.at(-1).工具,
      ["read", "grep", "find", "ls", "说话"],
      "会议分身只读 + 说话",
    );
    assert.equal(说过的.length, 说之前, "会议分身不该自动说「开工」");
    const 会议开场 = fs.readFileSync(
      path.join(根, "data", "插件", "帮手", "开场", `${会议.名字}.md`),
      "utf8",
    );
    assert.match(会议开场, /【话题 会-1】/);
    assert.match(会议开场, /议题内容：定下一步/);
    assert.match(会议开场, /只聊天：不写文件、不派活/);

    await 收到说完({ 对话编号: 会议.名字, 回复: "我在会上说了一句" });
    const 会议后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    assert.equal(会议后.帮手.find((项) => 项.名字 === 会议.名字)?.结果, null, "会议分身不交回结果");
    assert.equal(
      说过的.filter((项) => /【分身 .*交回了】|【分身 .*卡住了】/.test(项.文字)).length,
      通知数之前,
      "会议分身不该发交回通知",
    );

    // —— 重启：旧分身不能误报还在运行，也不擅自重开或重跑 ——
    const 开过数 = 开过的.length;
    开着的.clear();
    const 启动核对后 = await (async () => {
      // 直接拿核心的启动核对：index.js 只在启动时调一次。
      const 再建 = 建帮手({
        根,
        取能力: (名) => {
          if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
          return 能力表.get(名);
        },
        插件目录: path.dirname(fileURLToPath(import.meta.url)),
        配置: {},
        订阅: () => () => {},
      });
      return 再建.启动核对();
    })();
    assert.ok(启动核对后.中断.includes(会议.名字), "开会分身重启后要标成中断");
    const 重启后 = JSON.parse(
      fs.readFileSync(path.join(根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 会议条 = 重启后.帮手.find((项) => 项.名字 === 会议.名字);
    assert.equal(会议条.开着, false);
    assert.equal(会议条.状态, "已中断");
    assert.equal(会议条.中断, true);
    assert.equal(开过的.length, 开过数, "重启核对不能自己重开分身");

    console.log(
      "帮手自检通过：老帮手、通用分身、工具收窄、只读、结果交回与待交重试、出错/主动停、查看/补充/结束、会议分身、重启核对都按预期",
    );
  }
} catch (错误) {
  console.error(`帮手自检出错：${错误?.stack ?? 错误}`);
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
