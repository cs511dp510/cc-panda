// 08 验收：缺口派单 → 锤子写插件 → 中档验收 → 热加载 → 别的板块能用；
// 自检不合格退回；运行时连续报错退回；技能沉淀；公共插件改进提议；判档拒/大。
// 大流程用真 pi + pi 自带的假模型和假派活工具；其余用临时目录和假能力，不联网、不花钱。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 读能力名表 } from "../内核/注册表.mjs";
import { 建验收, 合设置 as 合验收设置, 算判档 } from "../插件/验收/核心.mjs";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";

const 七样基础工具 = ["read", "write", "edit", "bash", "grep", "find", "ls"];

function 造板块(根, 名字, { 专属插件 = [] } = {}) {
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
        工具: 七样基础工具,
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

function 跑git(目录, 参数) {
  return spawnSync("git", ["-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
  });
}

function 提交(目录, 说明) {
  const 加 = 跑git(目录, ["add", "--", "."]);
  assert.equal(加.status, 0, `git add 失败：${加.stderr}`);
  const 结果 = 跑git(目录, [
    "-c",
    "user.name=叹生测试",
    "-c",
    "user.email=测试@example.invalid",
    "commit",
    "-m",
    说明,
  ]);
  assert.equal(结果.status, 0, `git commit 失败：${结果.stderr}`);
}

function 读jsonl(文件) {
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 读文本(文件) {
  return fs.existsSync(文件) ? fs.readFileSync(文件, "utf8") : "";
}

function 写(根, 相对, 内容) {
  const 位置 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(位置), { recursive: true });
  fs.writeFileSync(位置, 内容, "utf8");
}

async function 起环境() {
  const 临时 = await 造临时根({
    额外配置: {
      验收: {
        相关测试命令: ["node", "-e", "process.exit(0)"],
        合后全量命令: ["node", "-e", "process.exit(0)"],
        审核开关: false,
        等回执毫秒: 20000,
        等审核毫秒: 20000,
        审核准备毫秒: 100,
        测试超时毫秒: 60000,
        小档最多行: 50,
        小档最多文件: 3,
        默认验收板块: "脑壳",
        默认干活板块: "锤子",
        审核最多字: 4000,
        审核模型: null,
      },
      派活: { 默认工具: "假" },
      自进化: {
        技能沉淀首次延迟毫秒: 3600000,
        技能沉淀检查间隔毫秒: 86400000,
      },
    },
  });

  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );

  造板块(临时.根, "脑壳", { 专属插件: ["拆活"] });
  造板块(临时.根, "锤子", { 专属插件: ["派活"] });
  造板块(临时.根, "版本之子");

   // 共享层需要的初始文件；项目清单先空着，拆活会登记新项目。
   for (const [相对, 内容] of [
    ["共享/项目清单.json", `${JSON.stringify({ 项目: {} }, null, 2)}\n`],
    ["共享/能力更新记录.md", "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n"],
    ["共享/通知板.md", "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n"],
    ["共享/待办板.md", "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n"],
    ["共享/台账/.gitkeep", ""],
  ]) {
    写(临时.根, 相对, 内容);
  }

  const 插件们 = [
    "发动机",
    "身份",
    "板块",
    "共享层",
    "交流",
    "记忆",
    "派活",
    "验收",
    "拆活",
    "自进化",
  ];
  for (const 名字 of 插件们) 复制插件(临时.根, 名字);

  // 先提交，再启动插件；插件运行时的 data/ 和台账不进初始提交。
  写(临时.根, ".gitignore", ".副本/\ndata/\n个人层/\n");
  const 初始化 = spawnSync("git", ["init", "-b", "main", 临时.根], {
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(初始化.status, 0, `git init 失败：${初始化.stderr}`);
  提交(临时.根, "初始");

  const 真表 = 读能力名表(path.join(项目根, "内核", "能力名表.json"));
  const 能力名表 = {
    ...真表,
    // 测试用插件的能力名；真实项目里新插件要先在能力名表里有名字。
    "报时.现在": {
      说明: "测试用：报现在几点。",
      参数: {},
      返回: { 现在: "ISO 时间", 说明: "字符串" },
    },
  };

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
    能力名表,
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }

  const 环境 = {
    临时,
    装好,
    能力: (名) => 装好.注册表.取能力(名),
    根: 临时.根,
  };

  await 等异步(
    async () => (await (await 环境.能力("板块.列表"))({})).length >= 3,
    15000,
    "等三个板块起来",
  );
  await 等异步(
    async () => {
      const 列 = await (await 环境.能力("板块.列表"))({});
      const 锤子 = 列.find((项) => 项.名字 === "锤子");
      if (!锤子) return false;
      const 看 = await 环境.能力("发动机.看对话");
      const 信息 = await 看({ 对话编号: 锤子.对话编号 });
      return Array.isArray(信息?.工具) && 信息.工具.includes("派活");
    },
    15000,
    "等锤子装上派活工具",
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

async function 排(环境, 对话编号, 回答们) {
  const 排回答 = await 环境.能力("发动机.假模型.排回答");
  await 排回答({ 对话编号, 回答: 回答们 });
}

async function 找板块(环境, 名字) {
  const 列 = await (await 环境.能力("板块.列表"))({});
  const 项 = 列.find((一条) => 一条.名字 === 名字);
  assert.ok(项, `应该有板块「${名字}」：${JSON.stringify(列)}`);
  return 项;
}

function 等验收(环境, 条件, 毫秒 = 40000, 说明 = "等验收结果") {
  return 等异步(
    () => 条件(读jsonl(path.join(环境.根, "共享", "台账", "验收.jsonl"))),
    毫秒,
    说明,
  );
}

test("1. 缺口「不会报时」：锤子派活写插件 → 中档合入 → 热加载 → 别的板块取到能力 → 能力更新记录", async () => {
  const 环境 = await 起环境();
  try {
    const 锤子 = await 找板块(环境, "锤子");
    const 版本之子 = await 找板块(环境, "版本之子");

    // 锤子收到缺口派单后，用派活工具让假派活写一个「报时」插件。
    await 排(环境, 锤子.对话编号, [
      {
        工具: "派活",
        参数: {
          仓库: ".",
          名字: "补报时",
          提示: "造插件 报时：能报现在几点",
          工具: "假",
        },
      },
      { 文字: "报时插件的活派出去了" },
    ]);
    // 版本之子会收到一块普通派单，随便回一句，免得假模型队列空。
    await 排(环境, 版本之子.对话编号, [{ 文字: "收到块" }]);

    const 记对齐 = await 环境.能力("拆活.记对齐");
    await 记对齐({
      项目: "补报时能力",
      主人原话: "不会报时就补一个",
      要什么: "能问现在几点",
      做到什么程度算完: "插件装上，别的板块能直接用",
      怎么验: "取能力 报时.现在 能返回时间",
    });

    const 拆活 = await 环境.能力("拆活.拆活");
    const 拆结果 = await 拆活({
      项目: "补报时能力",
      块: [
        {
          给谁: "版本之子",
          现象: "这次只借用一块普通活，不碰报时",
          照哪做: "照任务单 08 的测试做",
          怎么验: "回一句收到就行",
          回一句: "回一句收到",
        },
      ],
      缺口: [
        {
          缺什么: "不会报时",
          选: "去补",
          说明: "现在没有报时能力",
        },
      ],
    });
    assert.equal(拆结果.派出去几块, 1);

    const 副本 = path.join(环境.根, ".副本", "补报时");
    await 等(
      () => fs.existsSync(path.join(副本, "插件", "报时", "plugin.json")),
      20000,
      "等假派活在副本里造出插件四件套",
    );
    for (const 文件 of ["plugin.json", "index.js", "README.md", "selftest.js"]) {
      assert.ok(
        fs.existsSync(path.join(副本, "插件", "报时", 文件)),
        `副本里应该有插件四件套的 ${文件}`,
      );
    }

    // 缺口派单真的到了锤子。
    const 消息行们 = 读jsonl(path.join(环境.根, "共享", "台账", "消息.jsonl"));
    const 缺口派单 = 消息行们.find(
      (行) =>
        行.动作 === "发出" &&
        行.类型 === "派单" &&
        行.给谁 === "锤子" &&
        /缺口\d+$/.test(String(行.同一件事 ?? "")),
    );
    assert.ok(缺口派单, `锤子应该收到缺口派单：${JSON.stringify(消息行们)}`);

    await 等验收(
      环境,
      (行们) =>
        行们.some((行) => 行.分支 === "派活/补报时" && 行.结果 === "已合"),
      40000,
      "等中档自动合入",
    );
    const 验收行 = 读jsonl(path.join(环境.根, "共享", "台账", "验收.jsonl")).find(
      (行) => 行.分支 === "派活/补报时" && 行.结果 === "已合",
    );
    assert.equal(验收行.档, "中", `新专属插件应该判中档：${JSON.stringify(验收行)}`);

    // 自进化热加载：不用重启，马上取得到 报时.现在。
    await 等异步(
      async () => {
        try {
          const 函数 = await 环境.能力("报时.现在");
          return typeof 函数 === "function";
        } catch {
          return false;
        }
      },
      30000,
      "等自进化把报时装上",
    );
    const 报时 = await 环境.能力("报时.现在");
    const 值 = await 报时();
    assert.equal(typeof 值?.现在, "string");
    assert.match(值.现在, /^\d{4}-\d{2}-\d{2}T/);

    // 主目录里的自检坏样本必须真报。
    const 坏 = spawnSync(process.execPath, ["selftest.js", "--坏样本"], {
      cwd: path.join(环境.根, "插件", "报时"),
      encoding: "utf8",
      timeout: 60000,
    });
    assert.notEqual(坏.status, 0, "报时插件的 --坏样本 必须非 0");

    await 等(
      () =>
        读文本(path.join(环境.根, "共享", "能力更新记录.md")).includes("报时") &&
        读文本(path.join(环境.根, "共享", "能力更新记录.md")).includes("中档"),
      10000,
      "等能力更新记录写一行",
    );
    const 记录 = 读文本(path.join(环境.根, "共享", "能力更新记录.md"));
    assert.match(记录, /新本事：报时/);
    assert.match(记录, /为什么加：不会报时/);
    assert.match(记录, /锤子 · 中档验收/);
    assert.match(读文本(path.join(环境.根, "共享", "通知板.md")), /报时/);
  } finally {
    await 收(环境);
  }
});

function 造git仓库(根, 文件们) {
  fs.mkdirSync(根, { recursive: true });
  const 初始化 = spawnSync("git", ["init", "-b", "main", 根], {
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(初始化.status, 0, `git init 失败：${初始化.stderr}`);
  for (const [相对, 内容] of Object.entries(文件们)) 写(根, 相对, 内容);
  提交(根, "初始");
}

function 造合并(根, 分支, 改动) {
  const 切 = 跑git(根, ["checkout", "-b", 分支, "main"]);
  assert.equal(切.status, 0, `切分支失败：${切.stderr}`);
  改动();
  提交(根, `分支 ${分支}`);
  const 回 = 跑git(根, ["checkout", "main"]);
  assert.equal(回.status, 0, `切回 main 失败：${回.stderr}`);
  const 合并 = 跑git(根, [
    "-c",
    "user.name=叹生测试",
    "-c",
    "user.email=测试@example.invalid",
    "merge",
    "--no-ff",
    分支,
    "-m",
    `合入 ${分支}`,
  ]);
  assert.equal(合并.status, 0, `合并失败：${合并.stderr}`);
  return String(跑git(根, ["rev-parse", "HEAD"]).stdout).trim();
}

function 造假能力(记录, { 已装 = [] } = {}) {
  const 表 = {
    "内核.看状态": async () => ({ 插件: 已装, 能力: [] }),
    "内核.装插件": async (参数) => {
      记录.装.push(参数);
      return { 装好了: true, 名字: path.basename(参数.文件夹), 版本: "0.1.0" };
    },
    "内核.换插件": async (参数) => {
      记录.换.push(参数);
      return {
        换好了: true,
        名字: 参数.名字,
        旧版本: "0.1.0",
        新版本: "0.2.0",
      };
    },
    "内核.卸插件": async (参数) => {
      记录.卸.push(参数);
      return { 卸了: true, 名字: 参数.名字 };
    },
    "交流.发": async (参数) => {
      记录.消息.push(参数);
      return { 消息编号: `消息-${记录.消息.length}`, 结果: "已送达" };
    },
    "记忆.追加决策": async (参数) => {
      记录.坑.push(参数);
      return { 写好了: true };
    },
  };
  return async (名) => {
    if (!表[名]) throw new Error(`找不到能力：${名}`);
    return 表[名];
  };
}

function 造自进化(根, 取能力, 发事件 = () => {}) {
  return import("../插件/自进化/核心.mjs").then(({ 建自进化 }) =>
    建自进化({
      根,
      配置: { 自进化: { 技能沉淀首次延迟毫秒: 0 } },
      取能力,
      发事件,
    }),
  );
}

test("2. 新插件没有 selftest.js：不装，git revert，给锤子发修复单，能力更新记录写退回（没装）", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化退回-"));
  try {
    造git仓库(根, {
      "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
      "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
      ".gitignore": ".副本/\ndata/\n",
    });
    const 合并提交 = 造合并(根, "派活/坏插件", () => {
      写(根, "插件/坏插件/plugin.json", JSON.stringify({
        名字: "坏插件",
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }));
      写(根, "插件/坏插件/index.js", "export function setup() {}\n");
      写(根, "插件/坏插件/README.md", "# 坏插件\n");
      // 故意不写 selftest.js。
    });

    const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
    const 自进化 = await 造自进化(根, 造假能力(记录));
    const 结果 = await 自进化.处理已合({
      仓库: ".",
      合并提交,
      档: "中",
      分支: "派活/坏插件",
    });

    assert.equal(结果.退回了, true, `应该退回：${JSON.stringify(结果)}`);
    assert.equal(记录.装.length, 0, "自检不合格，不许装");
    assert.equal(记录.换.length, 0);
    const 修复 = 记录.消息.find((条) => 条.类型 === "派单" && 条.对方 === "锤子");
    assert.ok(修复, "要给锤子发修复单");
    assert.match(修复.现象, /selftest\.js|自检/);
    assert.ok(!fs.existsSync(path.join(根, "插件", "坏插件")), "revert 后插件文件夹应该没了");
    assert.match(String(跑git(根, ["log", "-1", "--format=%s"]).stdout), /Revert/);
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /退回（没装）：坏插件/);
    assert.match(读文本(path.join(根, "共享", "通知板.md")), /坏插件/);
    assert.ok(记录.坑.some((条) => String(条.内容).includes("坏插件")), "锤子坑本要记一行");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("2a. 自进化发单：修复单和技能提醒都挂在脑壳名下，回执不落到「自进化」", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化回执-"));
  try {
    造git仓库(根, {
      "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
      "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
      ".gitignore": ".副本/\ndata/\n",
    });
    // 修复单：插件缺 selftest，肯定要退回并给锤子派修复单。
    const 合并提交 = 造合并(根, "派活/缺自检", () => {
      写(根, "插件/缺自检/plugin.json", JSON.stringify({
        名字: "缺自检",
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }));
      写(根, "插件/缺自检/index.js", "export function setup() {}\n");
      写(根, "插件/缺自检/README.md", "# 缺自检\n");
    });

    // 技能提醒：同一类派单回执满 3 次。
    写(
      根,
      "data/插件/交流/消息.jsonl",
      ["甲", "乙", "丙"]
        .map((编号) =>
          JSON.stringify({
            编号,
            谁: "脑壳",
            给谁: "锤子",
            类型: "派单",
            正文: "现象：缺能力\n照哪做：照任务单做\n怎么验：跑测试\n回一句：回执",
          }),
        )
        .join("\n") + "\n",
    );
    写(
      根,
      "共享/台账/消息.jsonl",
      [
        ...["甲", "乙", "丙"].map((编号) =>
          JSON.stringify({ 编号, 动作: "发出", 类型: "派单", 给谁: "锤子" }),
        ),
        ...["甲", "乙", "丙"].map((编号) =>
          JSON.stringify({ 编号: `回-${编号}`, 动作: "回执", 回的是: 编号 }),
        ),
      ].join("\n") + "\n",
    );

    const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
    const 自进化 = await 造自进化(根, 造假能力(记录));
    const 结果 = await 自进化.处理已合({
      仓库: ".",
      合并提交,
      档: "中",
      分支: "派活/缺自检",
    });
    assert.equal(结果.退回了, true, `应该退回：${JSON.stringify(结果)}`);
    const 修复 = 记录.消息.find((条) => 条.类型 === "派单" && 条.对方 === "锤子");
    assert.ok(修复, "要给锤子发修复单");
    assert.equal(修复.调用者?.名字, "脑壳", "自进化不是板块，修复单要用脑壳的名字发");

    const 技能 = await 自进化.查技能沉淀();
    assert.equal(技能.提醒了.length, 1, "应该提醒一次技能沉淀");
    const 提醒 = 记录.消息.find((条) => 条.类型 === "纠正");
    assert.ok(提醒, "要发技能沉淀提醒");
    assert.equal(提醒.调用者?.名字, "脑壳", "技能提醒也要挂在脑壳名下");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("2b. 自检 --坏样本 也返回 0：不装，revert，原因写清「坏样本没有真报错」", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化假自检-"));
  try {
    造git仓库(根, {
      "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
      "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
      ".gitignore": ".副本/\ndata/\n",
    });
    const 合并提交 = 造合并(根, "派活/假自检", () => {
      写(根, "插件/假自检/plugin.json", JSON.stringify({
        名字: "假自检",
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }));
      写(根, "插件/假自检/index.js", "export function setup() {}\n");
      写(根, "插件/假自检/README.md", "# 假自检\n");
      // 自检永远通过：坏样本也退出 0，不算数。
      写(根, "插件/假自检/selftest.js", "process.exit(0);\n");
    });

    const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
    const 自进化 = await 造自进化(根, 造假能力(记录));
    const 结果 = await 自进化.处理已合({
      仓库: ".",
      合并提交,
      档: "中",
      分支: "派活/假自检",
    });

    assert.equal(结果.退回了, true, `应该退回：${JSON.stringify(结果)}`);
    assert.equal(记录.装.length, 0, "自检永远通过，不许装");
    const 修复 = 记录.消息.find((条) => 条.类型 === "派单" && 条.对方 === "锤子");
    assert.ok(修复, "要给锤子发修复单");
    assert.match(修复.现象, /坏样本|自检/);
    assert.ok(!fs.existsSync(path.join(根, "插件", "假自检")));
    assert.match(String(跑git(根, ["log", "-1", "--format=%s"]).stdout), /Revert/);
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /退回（没装）：假自检/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("3. 装上后连续报错 3 次：git revert，换回旧版，坑本一行，能力更新记录写退回", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化出错退回-"));
  try {
    const 自检 = "process.exit(process.argv.includes('--坏样本') ? 1 : 0);\n";
    造git仓库(根, {
      "插件/报时/plugin.json": JSON.stringify({
        名字: "报时",
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }),
      "插件/报时/index.js": "export function setup() {}\n",
      "插件/报时/README.md": "# 报时\n",
      "插件/报时/selftest.js": 自检,
      "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
      "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
      ".gitignore": ".副本/\ndata/\n",
    });

    const 合并提交 = 造合并(根, "派活/报时改进", () => {
      写(根, "插件/报时/index.js", "// 新版\n" + "export function setup() {}\n");
      写(根, "插件/报时/plugin.json", JSON.stringify({
        名字: "报时",
        类型: "专属",
        版本: "0.2.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }));
    });

    const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
    const 自进化 = await 造自进化(
      根,
      造假能力(记录, { 已装: [{ 名字: "报时", 类型: "专属", 版本: "0.1.0" }] }),
    );

    const 装结果 = await 自进化.处理已合({
      仓库: ".",
      合并提交,
      档: "中",
      分支: "派活/报时改进",
    });
    assert.equal(装结果.处理了, true, `应该热换成功：${JSON.stringify(装结果)}`);
    assert.equal(记录.换.length, 1, "装过报时，应该走换插件");
    assert.equal(记录.装.length, 0);
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /改进：报时/);
    assert.equal(Object.keys(自进化.读热加载()).length, 1);

    assert.equal((await 自进化.处理能力出错({ 插件: "报时", 能力: "报时.现在", 错误: "第一次" })).计数, 1);
    assert.equal((await 自进化.处理能力出错({ 插件: "报时", 能力: "报时.现在", 错误: "第二次" })).计数, 2);
    const 第三次 = await 自进化.处理能力出错({
      插件: "报时",
      能力: "报时.现在",
      错误: "第三次",
    });
    assert.equal(第三次.退回了, true, `第三次应该触发退回：${JSON.stringify(第三次)}`);

    assert.equal(记录.换.length, 2, "退回时要换回旧版");
    assert.equal(记录.换[1].名字, "报时");
    assert.match(String(记录.换[1].文件夹).split(path.sep).join("/"), /插件\/报时$/);
    assert.match(String(跑git(根, ["log", "-1", "--format=%s"]).stdout), /Revert/);
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /退回：报时/);
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /连续 3 次报错/);
    assert.match(读文本(path.join(根, "共享", "通知板.md")), /报时/);
    assert.ok(
      记录.坑.some((条) => String(条.内容).includes("报时")),
      "锤子坑本要记一行",
    );
    assert.deepEqual(自进化.读热加载(), {});
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("3b. 新插件装上后连续报错 3 次：内核.卸插件、git revert、坑本和记录都有", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化新插件退回-"));
  try {
    造git仓库(根, {
      "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
      "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
      ".gitignore": ".副本/\ndata/\n",
    });
    const 合并提交 = 造合并(根, "派活/装报时", () => {
      写(根, "插件/报时/plugin.json", JSON.stringify({
        名字: "报时",
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }));
      写(根, "插件/报时/index.js", "export function setup() {}\n");
      写(根, "插件/报时/README.md", "# 报时\n");
      写(根, "插件/报时/selftest.js", "process.exit(process.argv.includes('--坏样本') ? 1 : 0);\n");
    });

    const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
    const 自进化 = await 造自进化(根, 造假能力(记录));
    const 装结果 = await 自进化.处理已合({
      仓库: ".",
      合并提交,
      档: "中",
      分支: "派活/装报时",
    });
    assert.equal(装结果.处理了, true, `应该热装成功：${JSON.stringify(装结果)}`);
    assert.equal(记录.装.length, 1, "没装过的插件应该走装插件");
    assert.equal(记录.换.length, 0);
    assert.equal(Object.keys(自进化.读热加载()).length, 1);

    assert.equal((await 自进化.处理能力出错({ 插件: "报时", 能力: "报时.现在", 错误: "一" })).计数, 1);
    assert.equal((await 自进化.处理能力出错({ 插件: "报时", 能力: "报时.现在", 错误: "二" })).计数, 2);
    const 第三次 = await 自进化.处理能力出错({
      插件: "报时",
      能力: "报时.现在",
      错误: "三",
    });
    assert.equal(第三次.退回了, true);

    assert.equal(记录.卸.length, 1, "新插件退回要用 内核.卸插件");
    assert.equal(记录.卸[0].名字, "报时");
    assert.equal(记录.换.length, 0);
    assert.match(String(跑git(根, ["log", "-1", "--format=%s"]).stdout), /Revert/);
    assert.ok(!fs.existsSync(path.join(根, "插件", "报时")));
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /退回：报时/);
    assert.match(读文本(path.join(根, "共享", "通知板.md")), /报时/);
    assert.ok(记录.坑.some((条) => String(条.内容).includes("报时")));
    assert.deepEqual(自进化.读热加载(), {});
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("3c. 后台审核没过、验收已经 revert：自进化只把插件卸掉，不再 revert 一次", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化审核退回-"));
  try {
    造git仓库(根, {
      "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
      "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
      "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
      ".gitignore": ".副本/\ndata/\n",
    });
    const 合并提交 = 造合并(根, "派活/审核退报时", () => {
      写(根, "插件/报时/plugin.json", JSON.stringify({
        名字: "报时",
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [],
        入口: "index.js",
        默认开: true,
      }));
      写(根, "插件/报时/index.js", "export function setup() {}\n");
      写(根, "插件/报时/README.md", "# 报时\n");
      写(根, "插件/报时/selftest.js", "process.exit(process.argv.includes('--坏样本') ? 1 : 0);\n");
    });

    const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
    const 自进化 = await 造自进化(根, 造假能力(记录));
    await 自进化.处理已合({ 仓库: ".", 合并提交, 档: "中", 分支: "派活/审核退报时" });
    assert.equal(Object.keys(自进化.读热加载()).length, 1);

    // 验收插件后台审核没过时，会先自己 revert，再发 验收.退回。
    const 退回 = 跑git(根, [
      "-c",
      "user.name=叹生测试",
      "-c",
      "user.email=测试@example.invalid",
      "revert",
      "-m",
      "1",
      "--no-edit",
      合并提交,
    ]);
    assert.equal(退回.status, 0, `模拟验收 revert 失败：${退回.stderr}`);
    const revert后 = String(跑git(根, ["rev-parse", "HEAD"]).stdout).trim();

    const 结果 = await 自进化.处理退回({
      仓库: ".",
      合并提交,
      分支: "派活/审核退报时",
      回复: "不通过：改到了不该改的",
    });
    assert.equal(结果.退回了, true, `应该跟着退回：${JSON.stringify(结果)}`);
    assert.equal(记录.卸.length, 1, "只卸插件，不再 revert");
    assert.equal(
      String(跑git(根, ["rev-parse", "HEAD"]).stdout).trim(),
      revert后,
      "验收已经 revert 过，不能再造一个 revert 提交",
    );
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /退回：报时/);
    assert.match(读文本(path.join(根, "共享", "能力更新记录.md")), /后台审核没过/);
    assert.deepEqual(自进化.读热加载(), {});
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("4. 同一类派单回执满 3 次：提醒写技能；冷却里不重复提醒", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化技能-"));
  try {
    const 正文 =
      "现象：缺能力：不会报时\n照哪做：照任务单 08 做\n怎么验：跑 bin/test\n回一句：回执";
    写(
      根,
      "data/插件/交流/消息.jsonl",
      ["甲", "乙", "丙"]
        .map((编号) =>
          JSON.stringify({ 编号, 谁: "脑壳", 给谁: "锤子", 类型: "派单", 正文 }),
        )
        .join("\n") + "\n",
    );
    写(
      根,
      "共享/台账/消息.jsonl",
      [
        ...["甲", "乙", "丙"].map((编号) =>
          JSON.stringify({ 编号, 动作: "发出", 类型: "派单", 给谁: "锤子" }),
        ),
        ...["甲", "乙", "丙"].map((编号) =>
          JSON.stringify({ 编号: `回-${编号}`, 动作: "回执", 回的是: 编号 }),
        ),
      ].join("\n") + "\n",
    );

    const 记录 = { 消息: [] };
    const 自进化 = await 造自进化(根, async (名) => {
      if (名 === "交流.发") {
        return async (参数) => {
          记录.消息.push(参数);
          return { 消息编号: "提醒-1", 结果: "已送达" };
        };
      }
      throw new Error(`找不到能力：${名}`);
    });

    const 第一次 = await 自进化.查技能沉淀();
    assert.equal(第一次.提醒了.length, 1);
    assert.equal(记录.消息.length, 1);
    assert.equal(记录.消息[0].对方, "锤子");
    assert.match(记录.消息[0].正文, /做满 3 次/);
    assert.match(记录.消息[0].正文, /技能\/.+\.md/);

    const 第二次 = await 自进化.查技能沉淀();
    assert.equal(第二次.提醒了.length, 0, "冷却里不该重复提醒");
    assert.equal(记录.消息.length, 1);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("5. 提议改进公共插件：发开会.提议、待办板一行；不是公共插件就拒", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化提议-"));
  try {
    写(根, "插件/交流/plugin.json", JSON.stringify({ 名字: "交流", 类型: "公共", 版本: "0.1.0" }));
    写(根, "插件/私货/plugin.json", JSON.stringify({ 名字: "私货", 类型: "专属", 版本: "0.1.0" }));

    const 事件们 = [];
    const 自进化 = await 造自进化(
      根,
      async () => {
        throw new Error("这个测试不用取能力");
      },
      (名, 数据) => 事件们.push({ 名, 数据 }),
    );

    const 结果 = await 自进化.提议改进({
      插件: "交流",
      改什么: "加一个开关",
      为什么: "不同机器需要不同长度",
      谁: "板块-锤子",
    });
    assert.deepEqual(结果, { 提了: true, 事件: "开会.提议" });
    assert.equal(事件们.length, 1);
    assert.equal(事件们[0].名, "开会.提议");
    assert.equal(事件们[0].数据.插件, "交流");
    assert.equal(事件们[0].数据.谁, "锤子");
    assert.match(读文本(path.join(根, "共享", "待办板.md")), /开会提议：改进公共插件「交流」/);

    await assert.rejects(
      自进化.提议改进({ 插件: "私货", 改什么: "改", 为什么: "想改" }),
      /不是公共插件/,
    );
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("6. 判档：锤子改 内核/ 拒；改公共插件判大档", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化判档-"));
  try {
    造git仓库(根, {
      ".gitignore": ".副本/\n",
      "插件/公共件/plugin.json": JSON.stringify({
        名字: "公共件",
        类型: "公共",
        版本: "0.1.0",
      }),
      "插件/公共件/实现.txt": "初始\n",
    });

    const 内核分支 = 造分支(根, "检查-内核", () => {
      写(根, "内核/新文件.txt", "碰内核\n");
    });
    assert.equal(算判档({ 仓库: 根, 分支: 内核分支, 设置: 合验收设置() }).档, "拒");

    // 真走一次验收：拒的分支不许合。
    const 验收 = 建验收({
      根,
      插件目录: path.join(项目根, "插件", "验收"),
      配置: {
        验收: {
          相关测试命令: ["node", "-e", "process.exit(0)"],
          合后全量命令: ["node", "-e", "process.exit(0)"],
          审核开关: false,
        },
      },
      取能力: async () => {
        throw new Error("这个测试不需要别的插件");
      },
      订阅: () => () => {},
      发事件: () => {},
    });
    const 拒绝结果 = await 验收.验并合({
      仓库: 根,
      分支: 内核分支,
      名字: "检查-内核",
      派的人: "锤子",
    });
    assert.equal(拒绝结果.档, "拒");
    assert.equal(拒绝结果.结果, "拒，没合");
    assert.ok(!fs.existsSync(path.join(根, "内核", "新文件.txt")), "拒的分支不该合进主目录");

    const 公共分支 = 造分支(根, "检查-公共", () => {
      写(根, "插件/公共件/实现.txt", "公共插件改了\n");
    });
    assert.equal(算判档({ 仓库: 根, 分支: 公共分支, 设置: 合验收设置() }).档, "大");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("7. 改公共插件：验收档不是大档就不装；大档才换新版", async () => {
  async function 跑一次(档) {
    const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化公共插件-"));
    造git仓库(根, {
        "插件/公共件/plugin.json": JSON.stringify({
          名字: "公共件",
          类型: "公共",
          版本: "0.1.0",
          需要: [],
          提供: [],
          入口: "index.js",
          默认开: true,
        }),
        "插件/公共件/index.js": "export function setup() {}\n",
        "插件/公共件/README.md": "# 公共件\n",
        "插件/公共件/selftest.js":
          "process.exit(process.argv.includes('--坏样本') ? 1 : 0);\n",
        "共享/能力更新记录.md": "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n",
        "共享/通知板.md": "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
        "共享/待办板.md": "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
        ".gitignore": ".副本/\ndata/\n",
      });
      const 合并提交 = 造合并(根, "派活/公共插件", () => {
        写(根, "插件/公共件/index.js", "// 新版\nexport function setup() {}\n");
        写(根, "插件/公共件/plugin.json", JSON.stringify({
          名字: "公共件",
          类型: "公共",
          版本: "0.2.0",
          需要: [],
          提供: [],
          入口: "index.js",
          默认开: true,
        }));
      });

      const 记录 = { 装: [], 换: [], 卸: [], 消息: [], 坑: [] };
      const 自进化 = await 造自进化(
        根,
        造假能力(记录, { 已装: [{ 名字: "公共件", 类型: "公共", 版本: "0.1.0" }] }),
      );
      const 结果 = await 自进化.处理已合({
        仓库: ".",
        合并提交,
        档,
        分支: "派活/公共插件",
      });
    return { 结果, 记录, 根 };
  }

  // 档不对：不装，整批退回。
  {
    const 临时 = await 跑一次("中");
    try {
      assert.equal(临时.结果.退回了, true);
      assert.equal(临时.记录.换.length, 0, "没走大档验收，不许装");
      const 修复 = 临时.记录.消息.find((条) => 条.类型 === "派单");
      assert.ok(修复, "要给锤子发修复单");
      assert.match(修复.现象, /大档/);
      assert.match(读文本(path.join(临时.根, "共享", "能力更新记录.md")), /没走大档验收/);
    } finally {
      fs.rmSync(临时.根, { recursive: true, force: true });
    }
  }

  // 大档：换新版。
  {
    const 临时 = await 跑一次("大");
    try {
      assert.equal(临时.结果.处理了, true, `大档应该装：${JSON.stringify(临时.结果)}`);
      assert.equal(临时.记录.换.length, 1);
      assert.equal(临时.记录.换[0].名字, "公共件");
      assert.match(读文本(path.join(临时.根, "共享", "能力更新记录.md")), /改进：公共件/);
    } finally {
      fs.rmSync(临时.根, { recursive: true, force: true });
    }
  }
});

/** 从 main 拉一条分支、提交、切回来；不合并。 */
function 造分支(根, 名字, 改动) {
  const 切 = 跑git(根, ["checkout", "-b", 名字, "main"]);
  assert.equal(切.status, 0, `切分支失败：${切.stderr}`);
  改动();
  提交(根, `分支 ${名字}`);
  const 回 = 跑git(根, ["checkout", "main"]);
  assert.equal(回.status, 0, `切回 main 失败：${回.stderr}`);
  return 名字;
}

test("6b. 验收：副本改了任务单没写的文件就拒（只改任务写的范围）", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生范围-"));
  try {
    造git仓库(根, {
      ".gitignore": ".副本/\ndata/\n",
      "插件/公共件/plugin.json": JSON.stringify({
        名字: "公共件",
        类型: "公共",
        版本: "0.1.0",
      }),
      "插件/公共件/实现.txt": "初始\n",
      "文档.md": "初始\n",
    });

    const 写范围 = (名字, 范围) =>
      写(根, `data/插件/派活/范围/${名字}.json`, JSON.stringify({ 名字, 范围 }));

    const 范围内 = 造分支(根, "派活/在范围内", () => {
      写(根, "插件/公共件/实现.txt", "改在范围里\n");
    });
    写范围("在范围内", ["插件/公共件/实现.txt"]);
    const 判1 = 算判档({ 仓库: 根, 分支: 范围内, 设置: 合验收设置() });
    assert.notEqual(判1.档, "拒", `范围里的改动不该拒：${JSON.stringify(判1)}`);

    const 范围外 = 造分支(根, "派活/超了范围", () => {
      写(根, "插件/公共件/实现.txt", "改在范围里\n");
      写(根, "文档.md", "顺手也改了\n");
    });
    写范围("超了范围", ["插件/公共件/实现.txt"]);
    const 判2 = 算判档({ 仓库: 根, 分支: 范围外, 设置: 合验收设置() });
    assert.equal(判2.档, "拒", `超出范围要拒：${JSON.stringify(判2)}`);
    assert.match(判2.理由, /超出任务单写的范围/);
    assert.match(判2.理由, /文档\.md/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
