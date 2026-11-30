// 板块自检：用临时目录和假的能力，不碰真 pi、不碰项目里的板块。
// 正常：起常驻对话、注入只有规定的几样、宪法改了报事件和台账、挪进 _归档 会关对话、技能清单只列自己板块的。
// 坏样本：给一段缺「§〇 当前交接」、又混进 §五 的开场，再串进别的板块的技能，检查必须都报出来。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建板块管家, 造技能清单, 造开场提示词 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");

function 找注入问题(提示词) {
  const 问题 = [];
  for (const 必须 of [
    "【身份卡】",
    "【名片】",
    "【总宪法】",
    "【板块宪法】",
    "【核心职责】",
    "【§〇 当前交接（",
  ]) {
    if (!提示词.includes(必须)) 问题.push(`开场少了「${必须}」`);
  }
  for (const 不许 of ["§五 决策与坑", "§五内容甲", "边界内容甲"]) {
    if (提示词.includes(不许)) 问题.push(`开场混进了不该注入的内容「${不许}」`);
  }
  return 问题;
}

function 找技能问题(开场, 不许有 = []) {
  const 问题 = [];
  if (!开场.includes("【我会的技能】")) return 问题;
  for (const 名 of 不许有) {
    if (开场.includes(`- ${名}：`) || 开场.includes(`- ${名} →`)) {
      问题.push(`开场混进了别的板块的技能「${名}」`);
    }
  }
  return 问题;
}

if (是坏样本) {
  const 坏开场 = "【身份卡】x\n【名片】x\n【总宪法】x\n【板块宪法】x\n【核心职责】x\n§五内容甲";
  const 注入问题 = 找注入问题(坏开场);

  // 技能坏样本：甲的开场里串进乙的「会修车」，乙的清单里串进它没装的「专乙」，都必须报。
  const 技能根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生板块技能坏样本-"));
  const 实现问题 = [];
  let 技能抓到了 = false;
  try {
    const 甲目录 = path.join(技能根, "板块", "甲");
    const 乙目录 = path.join(技能根, "板块", "乙");
    fs.mkdirSync(path.join(甲目录, "技能"), { recursive: true });
    fs.mkdirSync(path.join(乙目录, "技能"), { recursive: true });
    fs.writeFileSync(
      path.join(甲目录, "技能", "会做饭.md"),
      "# 会做饭（甲的技能）\n\n做饭时照这个来\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(乙目录, "技能", "会修车.md"),
      "# 会修车（乙的技能）\n\n修车时照这个来\n",
      "utf8",
    );

    fs.mkdirSync(path.join(技能根, "技能"), { recursive: true });
    fs.writeFileSync(
      path.join(技能根, "技能", "会记账.md"),
      "# 会记账\n\n记账时照这个来\n",
      "utf8",
    );

    for (const [文件夹, 类型] of [
      ["公甲", "公共"],
      ["专乙", "专属"],
    ]) {
      fs.mkdirSync(path.join(技能根, "插件", 文件夹), { recursive: true });
      fs.writeFileSync(
        path.join(技能根, "插件", 文件夹, "plugin.json"),
        JSON.stringify({ 名字: 文件夹, 类型 }, null, 2),
        "utf8",
      );
      fs.writeFileSync(
        path.join(技能根, "插件", 文件夹, "使用说明.md"),
        ["---", `name: ${文件夹}`, `description: ${文件夹}要这么用`, "---", "", "正文", ""].join(
          "\n",
        ),
        "utf8",
      );
    }

    fs.writeFileSync(
      path.join(甲目录, "配置.json"),
      JSON.stringify({ 名字: "甲", 专属插件: ["专乙"] }, null, 2),
      "utf8",
    );
    fs.writeFileSync(
      path.join(乙目录, "配置.json"),
      JSON.stringify({ 名字: "乙", 专属插件: [] }, null, 2),
      "utf8",
    );

    const 甲清单 = 造技能清单(技能根, 甲目录, {});
    const 乙清单 = 造技能清单(技能根, 乙目录, {});
    if (甲清单.includes("会修车")) 实现问题.push("甲的技能清单里混进了乙的「会修车」");
    if (乙清单.includes("专乙")) 实现问题.push("乙没装专乙，清单里却出现了专乙");
    const 串了 = `${甲清单}\n- 会修车：修车时照这个来 → 板块/乙/技能/会修车.md`;
    const 乙串了 = `${乙清单}\n- 专乙：专乙要这么用 → 插件/专乙/使用说明.md`;
    技能抓到了 =
      找技能问题(串了, ["会修车"]).length > 0 && 找技能问题(乙串了, ["专乙"]).length > 0;
  } finally {
    fs.rmSync(技能根, { recursive: true, force: true });
  }

  if (注入问题.length > 0 && 技能抓到了 && 实现问题.length === 0) {
    console.error(
      `板块坏样本按预期被抓住：${[...注入问题, "串了别的板块的技能", "串了没装的插件说明"].join("；")}`,
    );
    process.exit(1);
  }
  console.error(
    `板块坏样本没被抓住${实现问题.length > 0 ? `；实现也有问题：${实现问题.join("；")}` : ""}`,
  );
  process.exit(0);
}

const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生板块自检-"));
const 板块目录 = path.join(根, "板块", "甲");
const 归档根 = path.join(根, "板块", "_归档");

fs.mkdirSync(path.join(根, "宪法"), { recursive: true });
fs.writeFileSync(path.join(根, "宪法", "总宪法.md"), "# 总宪法\n\n版本: 1\n\n总宪法内容甲\n", "utf8");
fs.mkdirSync(path.join(板块目录, "记忆"), { recursive: true });
fs.writeFileSync(path.join(板块目录, "名片.md"), "# 甲\n\n名片甲\n", "utf8");
fs.writeFileSync(path.join(板块目录, "宪法.md"), "# 甲宪法\n\n板块宪法甲\n", "utf8");
fs.writeFileSync(
  path.join(板块目录, "配置.json"),
  JSON.stringify({ 名字: "甲", 模型: { 提供方: "假", 型号: "假" } }, null, 2),
  "utf8",
);
fs.writeFileSync(
  path.join(板块目录, "记忆", "私有记忆.md"),
  [
    "# 私有记忆",
    "",
    "## 核心职责",
    "",
    "核心职责甲",
    "",
    "## §〇 当前交接",
    "",
    "交接甲",
    "",
    "## §一 职责边界",
    "",
    "边界内容甲",
    "",
    "## §五 决策与坑",
    "",
    "§五内容甲",
    "",
  ].join("\n"),
  "utf8",
);

const 开过 = [];
const 关过 = [];
const 事件们 = [];
const 台账路径 = path.join(根, "共享", "台账", "宪法改动.jsonl");

const 能力表 = new Map([
  [
    "内核.看状态",
    async () => ({
      插件: [
        { 名字: "发动机", 类型: "公共", 版本: "0.0.0" },
        { 名字: "身份", 类型: "公共", 版本: "0.0.0" },
        { 名字: "板块", 类型: "公共", 版本: "0.0.0" },
      ],
      能力: [],
    }),
  ],
  [
    "身份.生成",
    async (参数) => ({
      身份卡: `程序生成，手改无效\n\n# 身份卡\n\n- 常驻对话：${参数.对话编号}\n`,
      板块画像: "程序生成，手改无效\n\n# 板块画像\n",
    }),
  ],
  [
    "发动机.开对话",
    async (参数) => {
      开过.push(参数);
      return { 对话编号: 参数.对话编号, 记录文件: null };
    },
  ],
  ["发动机.看对话", async () => ({ 记录文件: null })],
  [
    "发动机.关对话",
    async (参数) => {
      关过.push(参数.对话编号);
      return { 已关闭: true };
    },
  ],
]);

const 管家 = 建板块管家({
  根,
  取能力: async (名) => {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
  发事件: (名, 数据) => 事件们.push({ 名, 数据 }),
});

let 退出码 = 0;

try {
  await 管家.刷新();

  assert.equal(开过.length, 1, "应该起一条常驻对话");
  assert.equal(开过[0].对话编号, "板块-甲", "新板块的对话编号应该是 板块-甲");
  assert.equal(开过[0].名字, "板块-甲");
  const 注入 = 开过[0].开场提示词;
  assert.deepEqual(找注入问题(注入), [], `开场注入不对：${定义注入问题文本(注入)}`);
  for (const 必须有 of ["名片甲", "板块宪法甲", "核心职责甲", "交接甲", "总宪法内容甲"]) {
    assert.ok(注入.includes(必须有), `开场里应该有「${必须有}」`);
  }

  const 对话文件 = JSON.parse(fs.readFileSync(path.join(板块目录, ".对话.json"), "utf8"));
  assert.equal(对话文件.对话编号, "板块-甲");

  const 列表 = await 管家.列表();
  assert.equal(列表.length, 1);
  assert.equal(列表[0].状态, "在");

  const 找到 = await 管家.找({ 名字: "甲" });
  assert.equal(找到.对话编号, "板块-甲");
  assert.equal((await 管家.对话编号({ 名字: "甲" })).对话编号, "板块-甲");

  // 技能清单：共用技能、本板块技能、装了的插件的使用说明，三种来源；开关关掉就整段不出。
  const 技能根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生板块技能自检-"));
  try {
    const 甲目录 = path.join(技能根, "板块", "甲");
    const 乙目录 = path.join(技能根, "板块", "乙");
    fs.mkdirSync(path.join(甲目录, "技能", "洗碗"), { recursive: true });
    fs.mkdirSync(path.join(乙目录, "技能"), { recursive: true });
    fs.writeFileSync(
      path.join(甲目录, "技能", "会做饭.md"),
      "# 会做饭（甲的技能）\n\n做饭时照这个来\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(甲目录, "技能", "洗碗", "SKILL.md"),
      // 说明用多行写法（description: >），防回退：以前只认单行，读出来只剩一个「>」。
      ["---", "name: 洗碗", "description: >", "  把碗洗干净", "  再擦干", "---", "", "正文甲", ""].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(乙目录, "技能", "会修车.md"),
      "# 会修车（乙的技能）\n\n修车时照这个来\n",
      "utf8",
    );

    // 共用技能：项目根 技能/，所有板块都列。
    fs.mkdirSync(path.join(技能根, "技能"), { recursive: true });
    fs.writeFileSync(
      path.join(技能根, "技能", "会记账.md"),
      "# 会记账\n\n记账时照这个来\n",
      "utf8",
    );

    // 装了的插件：公共的公甲谁都有；专属的专乙只有装了它的板块才有。
    fs.mkdirSync(path.join(技能根, "插件", "公甲"), { recursive: true });
    fs.writeFileSync(
      path.join(技能根, "插件", "公甲", "plugin.json"),
      JSON.stringify({ 名字: "公甲", 类型: "公共" }, null, 2),
      "utf8",
    );
    fs.writeFileSync(
      path.join(技能根, "插件", "公甲", "使用说明.md"),
      "# 公甲使用说明\n\n公甲要这么用\n",
      "utf8",
    );
    fs.mkdirSync(path.join(技能根, "插件", "专乙"), { recursive: true });
    fs.writeFileSync(
      path.join(技能根, "插件", "专乙", "plugin.json"),
      JSON.stringify({ 名字: "专乙", 类型: "专属" }, null, 2),
      "utf8",
    );
    fs.writeFileSync(
      path.join(技能根, "插件", "专乙", "使用说明.md"),
      ["---", "name: 专乙", "description: 专乙要这么用", "---", "", "正文乙", ""].join("\n"),
      "utf8",
    );

    fs.writeFileSync(
      path.join(甲目录, "配置.json"),
      JSON.stringify({ 名字: "甲", 专属插件: ["专乙"] }, null, 2),
      "utf8",
    );
    fs.writeFileSync(
      path.join(乙目录, "配置.json"),
      JSON.stringify({ 名字: "乙", 专属插件: [] }, null, 2),
      "utf8",
    );

    const 甲清单 = 造技能清单(技能根, 甲目录, {});
    assert.ok(
      甲清单.includes("- 会做饭：做饭时照这个来 → 板块/甲/技能/会做饭.md"),
      "直接放着的 .md 要列出来，名字去掉括号里的补充",
    );
    assert.ok(
      甲清单.includes("- 洗碗：把碗洗干净 再擦干 → 板块/甲/技能/洗碗/SKILL.md"),
      "子文件夹里的 SKILL.md 要按头的 name/description 列出来",
    );
    assert.ok(
      甲清单.includes("- 会记账：记账时照这个来 → 技能/会记账.md"),
      "共用技能要列，路径相对项目根",
    );
    assert.ok(
      甲清单.includes("- 公甲怎么用：公甲要这么用 → 插件/公甲/使用说明.md"),
      "公共插件的使用说明要列；头里没 name 就用「<插件名>怎么用」",
    );
    assert.ok(
      甲清单.includes("- 专乙：专乙要这么用 → 插件/专乙/使用说明.md"),
      "专属插件装了就要列，名字用头里的 name",
    );
    assert.ok(
      甲清单.indexOf("会记账") < 甲清单.indexOf("会做饭") &&
        甲清单.indexOf("会做饭") < 甲清单.indexOf("公甲怎么用"),
      "三种来源按共用、本板块、插件说明的顺序排",
    );
    assert.ok(!甲清单.includes("会修车"), "不该列别的板块的技能");

    const 乙清单 = 造技能清单(技能根, 乙目录, {});
    assert.ok(乙清单.includes("会记账"), "乙也要列共用技能");
    assert.ok(乙清单.includes("公甲怎么用"), "乙也要列公共插件的使用说明");
    assert.ok(!乙清单.includes("专乙"), "乙没装专乙，不该列专乙的使用说明");

    const 甲开场 = 造开场提示词(技能根, 甲目录, {});
    assert.ok(甲开场.includes("【我会的技能】"), "有技能时开场要带【我会的技能】");
    assert.ok(!甲开场.includes("会修车"), "开场里也不该列别的板块的技能");
    assert.ok(
      甲开场.indexOf("【我会的技能】") < 甲开场.indexOf("【板块宪法】"),
      "技能清单要放在板块宪法前面",
    );

    const 关掉开场 = 造开场提示词(技能根, 甲目录, { 开场带技能清单: false });
    assert.ok(!关掉开场.includes("【我会的技能】"), "开关关掉以后不该出现技能清单");

    const 不列共用 = 造技能清单(技能根, 甲目录, { 清单带共用技能: false });
    assert.ok(!不列共用.includes("会记账"), "关了共用技能就不该列会记账");
    assert.ok(不列共用.includes("会做饭"), "本板块技能照常列");
    const 不列板块 = 造技能清单(技能根, 甲目录, { 清单带板块技能: false });
    assert.ok(!不列板块.includes("会做饭"), "关了本板块技能就不该列会做饭");
    assert.ok(不列板块.includes("会记账"), "共用技能照常列");
    const 不列插件 = 造技能清单(技能根, 甲目录, { 清单带插件说明: false });
    assert.ok(!不列插件.includes("公甲怎么用"), "关了插件说明就不该列公甲");
    assert.ok(不列插件.includes("会做饭"), "本板块技能照常列");
  } finally {
    fs.rmSync(技能根, { recursive: true, force: true });
  }

  // 宪法改了：发事件 + 台账多一行。
  fs.writeFileSync(path.join(板块目录, "宪法.md"), "# 甲宪法\n\n板块宪法改了\n", "utf8");
  await 管家.刷新();
  assert.equal(事件们.filter((项) => 项.名 === "宪法.板块改了").length, 1, "应该发一次宪法改动事件");
  const 台账行们 = fs
    .readFileSync(台账路径, "utf8")
    .split("\n")
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
  assert.equal(台账行们.length, 1, "宪法改动台账应该多一行");
  assert.match(台账行们[0].改前, /^sha256:/);
  assert.match(台账行们[0].改后, /^sha256:/);
  assert.notEqual(台账行们[0].改前, 台账行们[0].改后);

  // 挪进 _归档：对话关掉，但 .对话.json 和记录文件都还在。
  fs.mkdirSync(归档根, { recursive: true });
  fs.renameSync(板块目录, path.join(归档根, "甲"));
  await 管家.刷新();
  assert.ok(关过.includes("板块-甲"), "挪进 _归档 后应该关掉对话");
  assert.equal((await 管家.列表()).length, 0, "归档后不该还在列表里");
  assert.ok(
    fs.existsSync(path.join(归档根, "甲", ".对话.json")),
    "归档后 .对话.json 不该删",
  );

  console.log("板块自检通过：起对话、开场注入、技能清单、宪法报备、归档关对话都按预期");
} catch (错误) {
  console.error(`板块自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    管家.清理();
  } catch {
    // 收尾出错不盖住原来的结果。
  }
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

function 定义注入问题文本(注入) {
  return 注入.replace(/\n/g, " / ").slice(0, 300);
}

process.exit(退出码);
