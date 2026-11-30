// 自进化自检：用临时目录，不碰项目里的台账和 data。
// 正常：合设置、找改到的插件、解析派单、技能沉淀提醒（单子问 任务池.列 要）、能力更新记录、修复单走任务池、任务池新单认缺口都按预期。
// 坏样本：订阅 任务池.新单 那段等于被去掉，第 2 条（任务池新单认缺口）必须失败；没失败就退出码 0。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  建自进化,
  合设置,
  安全名字,
  找改到的插件,
  板顶加一行,
  检查四件套,
  解析派单正文,
  算技能提醒,
} from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化自检-"));

function 写到(基准, 相对, 内容) {
  const 位置 = path.join(基准, 相对);
  fs.mkdirSync(path.dirname(位置), { recursive: true });
  fs.writeFileSync(位置, 内容, "utf8");
}

function 写(相对, 内容) {
  写到(根, 相对, 内容);
}

function 读jsonl(文件) {
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => {
      try {
        return JSON.parse(行);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** 造一个自进化器，能力表和订阅都记下来，方便断言。 */
function 造件({ 基准根 = 根, 配置 = {}, 能力表 = {} } = {}) {
  const 订阅们 = new Map();
  const 自进化 = 建自进化({
    根: 基准根,
    配置: { 自进化: 配置 },
    取能力: async (名) => {
      if (!Object.hasOwn(能力表, 名)) throw new Error(`找不到能力：${名}`);
      return 能力表[名];
    },
    订阅: (名, 处理) => {
      const 表 = 订阅们.get(名) ?? [];
      表.push(处理);
      订阅们.set(名, 表);
      return () => {};
    },
  });
  return { 自进化, 订阅们 };
}

function 造派单能力(记录) {
  return {
    "交流.发": async (参数) => {
      记录.消息.push(参数);
      return { 消息编号: `消息-${记录.消息.length}`, 结果: "已送达" };
    },
    "任务池.放": async (参数) => {
      记录.池.push(参数);
      return typeof 记录.池行为 === "function"
        ? 记录.池行为(参数)
        : { 收了: true, 编号: "0001", 状态: "待领" };
    },
  };
}

/** 第 2 条：任务池.新单 里的缺口要认出来。坏样本去掉订阅就会在这里失败。 */
async function 验任务池新单(自进化, 订阅们) {
  const 处理们 = 订阅们.get("任务池.新单");
  assert.ok(Array.isArray(处理们) && 处理们.length > 0, "应该订阅 任务池.新单");
  const 结果 = await 处理们[0]({
    编号: "0001",
    消息编号: "",
    谁派的: "脑壳",
    给谁: "锤子",
    同一件事: "p-缺口1",
    正文:
      "现象：缺能力：看图片\n照哪做：写一个看图插件\n怎么验：能返回图片里的字\n回一句：回执",
  });
  assert.equal(结果.记录了, true, "任务池新单里的缺口要记下");
  assert.equal(结果.缺什么, "看图片");
}

/** 造一张 任务池.列 给的单子（详细:true 的形状）。 */
function 造单(给谁, 照哪做, 状态 = "完成") {
  return {
    给谁,
    状态,
    正文: `现象：一件活\n照哪做：${照哪做}\n怎么验：跑测试\n回一句：回执`,
  };
}

/** 造老路径（消息回执）的数据。 */
function 造回执(基准, 编号们, 照哪做) {
  const 正文 = `现象：缺能力：不会报时\n照哪做：${照哪做}\n怎么验：跑 bin/test\n回一句：回执`;
  写到(
    基准,
    "data/插件/交流/消息.jsonl",
    编号们
      .map((编号) =>
        JSON.stringify({ 编号, 谁: "脑壳", 给谁: "锤子", 类型: "派单", 正文 }),
      )
      .join("\n") + "\n",
  );
  写到(
    基准,
    "共享/台账/消息.jsonl",
    [
      ...编号们.map((编号) =>
        JSON.stringify({ 编号, 动作: "发出", 类型: "派单", 给谁: "锤子" }),
      ),
      ...编号们.map((编号) =>
        JSON.stringify({ 编号: `回-${编号}`, 动作: "回执", 回的是: 编号 }),
      ),
    ].join("\n") + "\n",
  );
}

let 退出码 = 0;

try {
  if (是坏样本) {
    // 坏样本：订阅一个都不记下来，等于把「订阅 任务池.新单」那段去掉；
    // 验任务池新单 必须失败（说明第 2 条真在检查订阅）。
    try {
      const 坏 = 建自进化({
        根,
        配置: { 自进化: {} },
        取能力: async () => {
          throw new Error("坏样本不取能力");
        },
        订阅: () => () => {},
      });
      await 验任务池新单(坏, new Map());
      console.error("自进化坏样本没被抓住：去掉订阅 任务池.新单 那段，第 2 条居然也过了");
      退出码 = 0;
    } catch {
      console.error("自进化坏样本按预期失败：去掉订阅 任务池.新单 那段，第 2 条过不了");
      退出码 = 1;
    }
  } else {
    // 1. 合设置：本机覆盖生效，坏值回到默认。
    assert.equal(合设置(undefined, { 自进化: { 连续出错几次退回: 5 } }).连续出错几次退回, 5);
    assert.equal(合设置(undefined, { 连续出错几次退回: 0 }).连续出错几次退回, 1);
    assert.equal(合设置(undefined, { 自进化: { 自动退回: false } }).自动退回, false);
    assert.equal(合设置(undefined, {}).修复单走任务池, false);
    assert.equal(合设置(undefined, {}).进不了池就走消息, true);
    assert.equal(合设置(undefined, {}).认任务池新单, true);
    assert.equal(合设置(undefined, {}).技能沉淀也数任务池, true);

    // 2. 从改动里认出插件文件夹。
    assert.deepEqual(
      找改到的插件(["插件/报时/index.js", "README.md", "插件/自进化/README.md"]),
      ["报时", "自进化"],
    );

    // 3. 派单正文里的四件事。
    const 四件 = 解析派单正文(
      "现象：缺能力：不会报时\n照哪做：写一个插件，能做 不会报时\n怎么验：自检\n回一句：回执",
    );
    assert.equal(四件.现象, "缺能力：不会报时");
    assert.equal(四件.照哪做, "写一个插件，能做 不会报时");

    // 4. 同一类派单回执满 3 次，提醒写技能。
    const 正文 = "现象：缺能力：不会报时\n照哪做：照任务单 08 做\n怎么验：跑 bin/test\n回一句：回执";
    写(
      "data/插件/交流/消息.jsonl",
      ["甲", "乙", "丙"]
        .map((编号) =>
          JSON.stringify({ 编号, 谁: "脑壳", 给谁: "锤子", 类型: "派单", 正文 }),
        )
        .join("\n") + "\n",
    );
    写(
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

    const 提醒 = 算技能提醒({ 根, 设置: 合设置(), 已提醒: {} });
    assert.equal(提醒.length, 1, `应该提醒一次：${JSON.stringify(提醒)}`);
    assert.equal(提醒[0].板块, "锤子");
    assert.equal(提醒[0].次数, 3);
    assert.match(提醒[0].文件, /^技能\/.+\.md$/);
    assert.equal(提醒[0].文件, `技能/${安全名字("照任务单 08 做")}.md`);

    const 冷却 = 算技能提醒({
      根,
      设置: 合设置(),
      已提醒: { [提醒[0].键]: new Date().toISOString() },
    });
    assert.equal(冷却.length, 0, "刚提醒过，冷却里不该再提醒");

    // 5. 能力更新记录写在标题下面。
    const 记录文件 = path.join(根, "共享", "能力更新记录.md");
    写("共享/能力更新记录.md", "这份文件回答：叹生这周长了什么新本事。\n\n# 能力更新记录\n\n");
    板顶加一行(记录文件, "2026-11-03 · 新本事：报时");
    const 记录 = fs.readFileSync(记录文件, "utf8");
    assert.match(记录, /# 能力更新记录\n+2026-11-03 · 新本事：报时/);

    // 6. 四件套齐全的插件不报缺。
    const 好目录 = path.join(根, "插件", "好插件");
    fs.mkdirSync(好目录, { recursive: true });
    for (const 名 of ["plugin.json", "index.js", "README.md", "selftest.js"]) {
      fs.writeFileSync(path.join(好目录, 名), "", "utf8");
    }
    assert.deepEqual(检查四件套(好目录), []);

    // 7. 修复单：开关关着走交流.发，和以前一样。
    {
      const 记录 = { 消息: [], 池: [] };
      const { 自进化 } = 造件({
        配置: { 修复单走任务池: false },
        能力表: 造派单能力(记录),
      });
      const 成了 = await 自进化.派修复单({
        名字: "坏插件",
        原因: "缺 selftest.js",
        分支: "派活/坏插件",
      });
      assert.equal(成了, true);
      assert.equal(记录.池.length, 0, "开关关着不该调任务池.放");
      assert.equal(记录.消息.length, 1);
      assert.equal(记录.消息[0].对方, "锤子");
      assert.equal(记录.消息[0].类型, "派单");
      assert.equal(记录.消息[0].调用者.名字, "脑壳");
      assert.match(记录.消息[0].现象, /坏插件/);
    }

    // 7b. 修复单：开关开着放进任务池，不传消息编号和正文。
    {
      const 记录 = { 消息: [], 池: [] };
      const { 自进化 } = 造件({
        配置: { 修复单走任务池: true },
        能力表: 造派单能力(记录),
      });
      const 成了 = await 自进化.派修复单({
        名字: "坏插件",
        原因: "缺 selftest.js",
        分支: "派活/坏插件",
      });
      assert.equal(成了, true);
      assert.equal(记录.池.length, 1, "开关开着要调任务池.放");
      assert.equal(记录.消息.length, 0, "任务池收了就不该再发消息");
      const 放 = 记录.池[0];
      assert.equal(放.谁派的, "脑壳");
      assert.equal(放.给谁, "锤子");
      assert.equal(放.同一件事, "修复-坏插件");
      assert.match(放.现象, /坏插件/);
      assert.equal(typeof 放.照哪做, "string");
      assert.equal(typeof 放.怎么验, "string");
      assert.equal(typeof 放.回一句, "string");
      assert.equal(Object.hasOwn(放, "消息编号"), false, "不该传消息编号");
      assert.equal(Object.hasOwn(放, "正文"), false, "不传正文，让任务池自己拼");
    }

    // 7c. 任务池收不了 + 退回开关开着：退回交流.发。
    {
      const 记录 = {
        消息: [],
        池: [],
        池行为: () => ({ 收了: false, 原因: "任务池没开" }),
      };
      const { 自进化 } = 造件({
        配置: { 修复单走任务池: true, 进不了池就走消息: true },
        能力表: 造派单能力(记录),
      });
      const 成了 = await 自进化.派修复单({ 名字: "坏插件2", 原因: "缺自检", 分支: "" });
      assert.equal(成了, true);
      assert.equal(记录.池.length, 1);
      assert.equal(记录.消息.length, 1, "收不了要退回去发消息");
    }

    // 7d. 任务池被拒：返回 false，不退回去发消息。
    {
      const 记录 = {
        消息: [],
        池: [],
        池行为: () => ({ 收了: false, 被拒: true, 原因: "派单缺：怎么验" }),
      };
      const { 自进化 } = 造件({
        配置: { 修复单走任务池: true },
        能力表: 造派单能力(记录),
      });
      const 成了 = await 自进化.派修复单({ 名字: "坏插件3", 原因: "缺自检", 分支: "" });
      assert.equal(成了, false);
      assert.equal(记录.池.length, 1);
      assert.equal(记录.消息.length, 0, "被拒不该退回去发消息");
    }

    // 8. 任务池.新单：认缺口、不是缺口不记、同一个缺口不记两遍。
    {
      const { 自进化, 订阅们 } = 造件();
      await 验任务池新单(自进化, 订阅们);
      const 缺口文件 = path.join(根, "data", "插件", "自进化", "缺口.jsonl");
      const 条数 = () =>
        读jsonl(缺口文件).filter((行) => 行.同一件事 === "p-缺口1").length;
      assert.equal(条数(), 1, "应该记下一个缺口");

      const 非缺口 = await 自进化.处理新单({
        给谁: "锤子",
        同一件事: "p-普通活",
        正文: "现象：做个页面\n照哪做：照任务单做\n怎么验：看页面\n回一句：回执",
      });
      assert.equal(非缺口.记录了, false, "不是缺口不该记");

      const 重复 = await 自进化.处理新单({
        给谁: "锤子",
        同一件事: "p-缺口1",
        正文: "现象：缺能力：看图片\n照哪做：写一个看图插件\n怎么验：能返回图片里的字\n回一句：回执",
      });
      assert.equal(重复.记录了, false, "同一个缺口不该记两遍");
      assert.equal(条数(), 1, "缺口文件里只留一条");

      const 关 = 造件({ 配置: { 认任务池新单: false } });
      assert.equal(关.订阅们.has("任务池.新单"), false, "关掉就不订阅 任务池.新单");
    }

    // 10. 技能沉淀也数任务池里「完成」的单子（单子由 任务池.列 给，不自己读文件）。
    {
      // 10a. 查技能沉淀先问 任务池.列 要完成单；三张同板块同照哪做 → 提醒，次数 3。
      const 甲根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化池技能-"));
      try {
        const 问过 = [];
        const 提醒消息 = [];
        const { 自进化 } = 造件({
          基准根: 甲根,
          能力表: {
            "任务池.列": async (参数) => {
              问过.push(参数);
              return [
                造单("锤子", "照池单做"),
                造单("锤子", "照池单做"),
                造单("锤子", "照池单做"),
              ];
            },
            "交流.发": async (参数) => {
              提醒消息.push(参数);
              return { 消息编号: "提醒-1", 结果: "已送达" };
            },
          },
        });
        const 查结果 = await 自进化.查技能沉淀();
        assert.deepEqual(问过[0], { 状态: "完成", 详细: true }, "问任务池要完成的单，要带正文");
        assert.equal(查结果.提醒了.length, 1, `应该提醒一次：${JSON.stringify(查结果)}`);
        assert.equal(查结果.提醒了[0].板块, "锤子");
        assert.equal(查结果.提醒了[0].照哪做, "照池单做");
        assert.equal(查结果.提醒了[0].次数, 3);
        assert.equal(查结果.提醒了[0].文件, `技能/${安全名字("照池单做")}.md`);
        assert.equal(提醒消息.length, 1);
      } finally {
        fs.rmSync(甲根, { recursive: true, force: true });
      }

      // 没有台账的根：只算传进来的任务单。
      const 空根 = path.join(根, "没有这个目录");

      // 10f. 回执行和任务池单子数到同一类活：各算一次，加起来。
      const 己根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生自进化池技能合-"));
      try {
        造回执(己根, ["甲", "乙", "丙"], "照同一件做");
        const 提醒们 = 算技能提醒({
          根: 己根,
          设置: 合设置(),
          已提醒: {},
          任务单们: [
            造单("锤子", "照同一件做"),
            造单("锤子", "照同一件做"),
            造单("锤子", "照同一件做"),
          ],
        });
        assert.equal(提醒们.length, 1);
        assert.equal(提醒们[0].次数, 6, "回执 3 次 + 完成单 3 张，各算一次");
      } finally {
        fs.rmSync(己根, { recursive: true, force: true });
      }
    }

    console.log(
      "自进化自检通过：合设置、找插件、解析派单、技能沉淀提醒、能力更新记录、修复单走任务池、任务池新单认缺口都按预期",
    );
  }
} catch (错误) {
  console.error(`自进化自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
