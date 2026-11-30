// 04 验收：四个板块、共享层权限、个人层隔离、公共工具自动装、单一真源。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 合设置 as 合板块设置, 造开场提示词 } from "../插件/板块/核心.mjs";
import { 合设置 as 合发动机设置 } from "../插件/发动机/index.js";
import { 写插件, 项目根, 复制插件, 等, 装插件, 造临时根, 跑启动 } from "./工具.mjs";

const 默认插件们 = ["发动机", "快照", "硬底线", "身份", "板块", "记忆", "共享层"];
const 七样基础工具 = ["read", "write", "edit", "bash", "grep", "find", "ls"];

function 造小板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}的宪法\n\n只写违反过一次的教训，现在还没有。\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify(
      { 名字, 模型: null, 工具: 七样基础工具, 专属插件: [] },
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(
    path.join(目录, "记忆", "私有记忆.md"),
    [
      "# 私有记忆",
      "",
      "## 核心职责",
      "",
      `- 管：${名字}的活`,
      "",
      "## §〇 当前交接",
      "",
      "## §一 职责边界",
      "",
      "## §二 现状与接口",
      "",
      "## §五 决策与坑",
      "",
    ].join("\n"),
    "utf8",
  );
  return 目录;
}

async function 起环境({
  板块们 = ["甲"],
  插件们 = 默认插件们,
  复制真板块 = false,
  额外造插件,
  额外配置,
} = {}) {
  const 临时 = await 造临时根({ 额外配置 });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  if (复制真板块) {
    fs.cpSync(path.join(项目根, "板块"), path.join(临时.根, "板块"), { recursive: true });
    // 真板块的配置里写着真模型（opencode-go / DeepSeek…）。测试只许用假模型，
    // 复制过来以后统一清成 null，让它们跟临时根的「默认模型」（假）走。
    const 板块根 = path.join(临时.根, "板块");
    for (const 项 of fs.readdirSync(板块根, { withFileTypes: true })) {
      if (!项.isDirectory()) continue;
      const 配置路径 = path.join(板块根, 项.name, "配置.json");
      if (!fs.existsSync(配置路径)) continue;
      const 配置 = JSON.parse(fs.readFileSync(配置路径, "utf8"));
      配置.模型 = null;
      fs.writeFileSync(配置路径, JSON.stringify(配置, null, 2), "utf8");
    }
  } else {
    for (const 名字 of 板块们) 造小板块(临时.根, 名字);
  }
  for (const 名字 of 插件们) 复制插件(临时.根, 名字);
  if (额外造插件) 额外造插件(临时.根);

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }
  return { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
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

async function 读记录(环境, 对话编号) {
  const 看 = await 环境.能力("发动机.看对话");
  const 信息 = await 看({ 对话编号 });
  assert.ok(信息?.记录文件, `对话「${对话编号}」应该有记录文件`);
  return fs.readFileSync(信息.记录文件, "utf8");
}

/** 让假模型调一次工具，再回一句话；返回这轮结束后的对话记录全文。 */
async function 跑工具(环境, { 对话编号, 工具, 参数 = {}, 回答 = "好了" }) {
  const 排 = await 环境.能力("发动机.假模型.排回答");
  const 发 = await 环境.能力("发动机.发一句话");
  await 排({ 对话编号, 回答: [{ 工具, 参数 }, { 文字: 回答 }] });

  const 说完 = [];
  const 出错 = [];
  const 取消说完 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  const 取消出错 = 环境.装好.总线.订阅("对话.出错", (数据) => {
    if (数据.对话编号 === 对话编号) 出错.push(数据);
  });

  try {
    await 发({ 对话编号, 文字: "开始干活" });
    await 等(() => 说完.length > 0 || 出错.length > 0, 20000, "等这一轮结束");
    assert.deepEqual(出错, [], `对话不该出错：${JSON.stringify(出错)}`);
    assert.equal(说完[0].回复, 回答);
  } finally {
    取消说完();
    取消出错();
  }

  return 读记录(环境, 对话编号);
}

test("1. 四个板块都有常驻对话；开场有身份卡和名片；七样基础工具全都有", async () => {
  const 环境 = await 起环境({ 复制真板块: true });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    // 板块数量跟着 板块/ 下的文件夹走，别写死 4（加了「研究」就会红）。至少 4 个是底线。
    assert.ok(列表.length >= 4, `至少要有四个板块：${JSON.stringify(列表)}`);
    // 这四个必须有；多出来的（研究）不算错。
    const 名字集 = new Set(列表.map((项) => 项.名字));
    for (const 必有 of ["脑壳", "锤子", "版本之子", "复盘"]) {
      assert.ok(名字集.has(必有), `应该在列表里：${必有}，实际：${JSON.stringify([...名字集])}`);
    }

    const 看 = await 环境.能力("发动机.看对话");
    const 找 = await 环境.能力("板块.找");

    for (const 项 of 列表) {
      assert.equal(项.状态, "在", `「${项.名字}」的常驻对话应该起来`);
      const 信息 = await 看({ 对话编号: 项.对话编号 });
      for (const 工具名 of 七样基础工具) {
        assert.ok(
          信息.工具.includes(工具名),
          `「${项.名字}」应该有基础工具 ${工具名}，实际：${JSON.stringify(信息.工具)}`,
        );
      }
      assert.ok(
        信息.工具.includes("换会话"),
        `「${项.名字}」应该有公共工具「换会话」，实际：${JSON.stringify(信息.工具)}`,
      );

      const 找到 = await 找({ 名字: 项.名字 });
      const 注入 = 找到.开场提示词;
      for (const 必须有 of [
        "【身份卡】",
        "【名片】",
        "【总宪法】",
        "【板块宪法】",
        `常驻对话：${项.对话编号}`,
        `# ${项.名字}`,
        "## 擅长什么",
        "## 不管什么",
        "## 接哪类活",
        "## 东西在哪",
        "## 遇到什么话去哪",
        "## 上次干到哪",
      ]) {
        assert.ok(注入.includes(必须有), `「${项.名字}」的开场里应该有「${必须有}」`);
      }
    }

    for (const 名字 of ["脑壳", "锤子", "版本之子", "复盘"]) {
      assert.ok(
        fs.existsSync(path.join(环境.临时.根, "共享", "区域", `${名字}.md`)),
        `应该自动建 共享/区域/${名字}.md`,
      );
    }
    assert.ok(fs.existsSync(path.join(环境.临时.根, "个人层")), "个人层文件夹应该在启动时建好");
    assert.deepEqual(
      JSON.parse(fs.readFileSync(path.join(环境.临时.根, "共享", "项目清单.json"), "utf8")),
      { 项目: {} },
      "项目清单应该从空开始",
    );
  } finally {
    await 收(环境);
  }
});

test("2. 个人层只有复盘能碰；锤子改画像被拒、参考版能写", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "复盘"] });
  try {
    const 个人文件 = path.join(环境.临时.根, "个人层", "资料.md");
    fs.mkdirSync(path.dirname(个人文件), { recursive: true });
    fs.writeFileSync(个人文件, "私人内容\n", "utf8");

    // 锤子读不到；复盘读得到。
    let 记录 = await 跑工具(环境, {
      对话编号: "板块-锤子",
      工具: "read",
      参数: { path: "个人层/资料.md" },
    });
    assert.match(记录, /个人层只有复盘能碰/);
    assert.doesNotMatch(记录, /私人内容/, "锤子不该读到个人层的内容");

    记录 = await 跑工具(环境, {
      对话编号: "板块-复盘",
      工具: "read",
      参数: { path: "个人层/资料.md" },
    });
    assert.match(记录, /私人内容/, "复盘应该读得到个人层");

    // bash 也照拦：锤子 cat 被拒，复盘 cat 能读。
    记录 = await 跑工具(环境, {
      对话编号: "板块-锤子",
      工具: "bash",
      参数: { command: "cat 个人层/资料.md" },
    });
    assert.match(记录, /个人层只有复盘能碰/);

    记录 = await 跑工具(环境, {
      对话编号: "板块-复盘",
      工具: "bash",
      参数: { command: "cat 个人层/资料.md" },
    });
    assert.match(记录, /私人内容/, "复盘用 bash 也应该读得到");

    // 复盘能写个人层。
    await 跑工具(环境, {
      对话编号: "板块-复盘",
      工具: "write",
      参数: { path: "个人层/新资料.md", content: "复盘写的\n" },
    });
    assert.ok(fs.existsSync(path.join(环境.临时.根, "个人层", "新资料.md")));

    // 锤子改权威画像被拒；参考版能写。
    const 画像路径 = path.join(环境.临时.根, "共享", "主人画像.md");
    const 画像原文 = fs.readFileSync(画像路径, "utf8");
    记录 = await 跑工具(环境, {
      对话编号: "板块-锤子",
      工具: "write",
      参数: { path: "共享/主人画像.md", content: "锤子乱改\n" },
    });
    assert.match(记录, /只有脑壳和复盘能改/);
    assert.match(记录, /参考/, "拒绝理由里要告诉它可以写参考版");
    assert.equal(fs.readFileSync(画像路径, "utf8"), 画像原文, "被拒后画像不该变");

    记录 = await 跑工具(环境, {
      对话编号: "板块-锤子",
      工具: "write",
      参数: { path: "共享/主人画像-参考.md", content: "参考版写的一行\n" },
    });
    assert.match(
      fs.readFileSync(path.join(环境.临时.根, "共享", "主人画像-参考.md"), "utf8"),
      /参考版写的一行/,
      "参考版应该让锤子写",
    );
    assert.doesNotMatch(记录, /出错/);
  } finally {
    await 收(环境);
  }
});

test("3. 新放第五个板块：自动有全部公共插件和公共工具", async () => {
  const 环境 = await 起环境({
    板块们: ["戊"],
    额外造插件(根) {
      const 目录 = 写插件(根, "示例公共", {
        名字: "示例公共",
        类型: "公共",
        需要: ["发动机.登记工具"],
        提供: [],
        入口内容: `
          export async function setup(ctx) {
            const 登记 = await ctx.取能力("发动机.登记工具");
            await 登记({
              工具名: "示例.看状态",
              说明: "看现在装了哪些插件、有哪些能力",
              参数格式: { type: "object", properties: {} },
              能力名: "内核.看状态",
              来源插件: "示例公共",
              类型: "公共",
            });
          }
        `,
      });
      return 目录;
    },
  });
  try {
    // 等板块插件发现公共工具晚装上来，把对话重开带上。
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 戊 = 列表.find((项) => 项.名字 === "戊");
    assert.ok(戊, "应该有第五个板块「戊」");

    const 工具列表 = await (await 环境.能力("发动机.工具列表"))({});
    assert.ok(
      工具列表.some((项) => 项.工具名 === "示例.看状态" && 项.类型 === "公共"),
      `公共工具应该登记上了：${JSON.stringify(工具列表)}`,
    );

    const 看 = await 环境.能力("发动机.看对话");
    const 信息 = await 看({ 对话编号: 戊.对话编号 });
    assert.ok(
      信息.工具.includes("示例.看状态"),
      `新板块应该自动有公共工具，实际：${JSON.stringify(信息.工具)}`,
    );
    for (const 工具 of 七样基础工具) {
      assert.ok(信息.工具.includes(工具), `新板块也该有基础工具「${工具}」`);
    }

    const 身份卡 = fs.readFileSync(path.join(环境.临时.根, "板块", "戊", "身份卡.md"), "utf8");
    assert.match(身份卡, /公共插件：.*示例公共/, "身份卡里应该列出新公共插件");
    assert.ok(
      fs.existsSync(path.join(环境.临时.根, "共享", "区域", "戊.md")),
      "新板块应该自动有区域文件",
    );

    const 记录 = await 跑工具(环境, {
      对话编号: 戊.对话编号,
      工具: "示例.看状态",
      参数: {},
      回答: "看完了",
    });
    assert.doesNotMatch(记录, /工具「示例\.看状态」出错/, "登记的工具应该真的能调");
    assert.match(记录, /发动机\.登记工具/, "工具应该把内核状态交回给模型");
  } finally {
    await 收(环境);
  }
});

test("4. 发动机登记工具：能力抛错标错误不崩；登记来的工具也过执行前钩子；没登记的名字报清楚", async () => {
  const 环境 = await 起环境({
    板块们: [],
    插件们: ["发动机"],
    额外造插件(根) {
      写插件(根, "硬底线", {
        名字: "硬底线",
        类型: "底座",
        提供: ["硬底线.检查"],
        入口内容: `
          export function setup(ctx) {
            ctx.注册能力("硬底线.检查", async (参数) => {
              if (参数.工具名 === "示例.看状态") {
                return { 放行: false, 理由: "测试：登记工具也要过钩子" };
              }
              return { 放行: true };
            });
          }
        `,
      });
    },
  });
  try {
    const 登记 = await 环境.能力("发动机.登记工具");
    const 列 = await 环境.能力("发动机.工具列表");
    await 登记({
      工具名: "示例.看状态",
      说明: "看现在装了哪些插件",
      参数格式: { type: "object", properties: {} },
      能力名: "内核.看状态",
      来源插件: "示例",
      类型: "公共",
    });
    await 登记({
      工具名: "示例.出错",
      说明: "故意要一个没有的能力，看会不会崩",
      参数格式: { type: "object", properties: {} },
      能力名: "没有.这个能力",
      来源插件: "示例",
      类型: "公共",
    });

    const 列表 = await 列({});
    assert.equal(列表.filter((项) => 项.来源插件 === "示例").length, 2);

    const 开 = await 环境.能力("发动机.开对话");
    const 对话 = await 开({
      名字: "登记工具测试",
      开场提示词: "你是测试对话。",
      工具: ["示例.看状态", "示例.出错"],
    });

    // 能力抛错：工具结果标错误，模型照样拿到回答，发动机不崩。
    let 记录 = await 跑工具(环境, {
      对话编号: 对话.对话编号,
      工具: "示例.出错",
      参数: {},
      回答: "还活着",
    });
    assert.match(记录, /工具「示例\.出错」出错：找不到能力/);

    // 登记来的工具也走执行前钩子：假硬底线把它拦了。
    记录 = await 跑工具(环境, {
      对话编号: 对话.对话编号,
      工具: "示例.看状态",
      参数: {},
      回答: "被拦住了",
    });
    assert.match(记录, /测试：登记工具也要过钩子/);

    // 写了没登记过的工具名：开对话直接报错，并说清是哪个名字。
    await assert.rejects(
      开({ 名字: "乱写工具", 开场提示词: "测试", 工具: ["没有.这个工具"] }),
      /没有\.这个工具/,
    );
  } finally {
    await 收(环境);
  }
});

test("5. bin/check：项目清单和名片归属对不上、总索引有死条目都要报", async () => {
  const 临时 = await 造临时根();
  try {
    const 写 = (相对, 内容) => {
      const 位置 = path.join(临时.根, 相对);
      fs.mkdirSync(path.dirname(位置), { recursive: true });
      fs.writeFileSync(位置, 内容, "utf8");
    };

    写(
      "共享/项目清单.json",
      `${JSON.stringify(
        { 项目: { 测试项目: { 归谁: "脑壳", 记忆: "板块/脑壳/记忆/项目记忆/测试项目.md" } } },
        null,
        2,
      )}\n`,
    );
    写("板块/脑壳/记忆/项目记忆/测试项目.md", "项目记忆\n");
    写("板块/脑壳/名片.md", "# 脑壳\n\n## 负责的项目\n\n- 测试项目\n");
    写("板块/锤子/名片.md", "# 锤子\n\n## 负责的项目\n\n- 测试项目：归 锤子\n");
    写(
      "共享/总索引.md",
      [
        "这份文件回答：东西都在哪。",
        "",
        "# 总索引",
        "",
        "## 项目",
        "- 测试项目：归 脑壳",
        "",
        "## 指针",
        "- `共享/项目清单.json`",
        "- `共享/没有这个文件.md`",
        "",
      ].join("\n"),
    );

    const 结果 = spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 临时.根], {
      cwd: 项目根,
      encoding: "utf8",
      timeout: 60000,
    });
    assert.notEqual(结果.status, 0, "有归属冲突和死条目时 bin/check 应该报错");
    assert.match(结果.stdout, /名片里说「测试项目」归「锤子」/);
    assert.match(结果.stdout, /死条目/);
    assert.match(结果.stdout, /共享\/没有这个文件\.md/);

    // 改成一致、指针也改成真文件：共享层这一项就不再报。
    写("板块/锤子/名片.md", "# 锤子\n\n## 负责的项目\n\n- （还没有）\n");
    写(
      "共享/总索引.md",
      [
        "这份文件回答：东西都在哪。",
        "",
        "# 总索引",
        "",
        "## 项目",
        "- 测试项目：归 脑壳",
        "",
        "## 指针",
        "- `共享/项目清单.json`",
        "",
      ].join("\n"),
    );
    const 复查 = spawnSync(
      process.execPath,
      [path.join(项目根, "bin", "check"), "--根", 临时.根],
      { cwd: 项目根, encoding: "utf8", timeout: 60000 },
    );
    assert.doesNotMatch(复查.stdout, /名片里说「测试项目」/);
    assert.doesNotMatch(复查.stdout, /死条目/);
  } finally {
    临时.清理();
  }
});

test("6. 共享层权限出错、超时、乱返回都拦；没装时启动小结醒目提示", async () => {
  const 变体们 = [
    {
      名字: "抛错",
      入口: `
        export function setup(ctx) {
          ctx.注册能力("共享层.检查权限", async () => { throw new Error("权限坏了"); });
        }
      `,
      配置: {},
      要匹配: /权限坏了/,
    },
    {
      名字: "超时",
      入口: `
        export function setup(ctx) {
          ctx.注册能力("共享层.检查权限", () => new Promise(() => {}));
        }
      `,
      配置: { 保护超时毫秒: 200 },
      要匹配: /超时/,
    },
    {
      名字: "乱返回",
      入口: `
        export function setup(ctx) {
          ctx.注册能力("共享层.检查权限", async () => ({}));
        }
      `,
      配置: {},
      要匹配: /放行/,
    },
  ];

  for (const 变体 of 变体们) {
    const 临时 = await 造临时根({ 额外配置: 变体.配置 });
    let 装好;
    try {
      复制插件(临时.根, "发动机");
      写插件(临时.根, "共享层", {
        名字: "共享层",
        类型: "公共",
        提供: ["共享层.检查权限"],
        入口内容: 变体.入口,
      });
      fs.writeFileSync(path.join(临时.根, "放行检查.txt"), "看得到\n", "utf8");

      装好 = await 装插件({
        根: 临时.根,
        配置: 临时.配置,
        插件目录: path.join(临时.根, "插件"),
      });
      assert.deepEqual(装好.注册表.跳过(), [], `${变体.名字}：插件应该都装上`);
      const 环境 = { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
      const { 对话编号 } = await (await 环境.能力("发动机.开对话"))({
        名字: "权限坏掉",
        开场提示词: "测试",
        工具: ["read"],
      });

      const 记录 = await 跑工具(环境, {
        对话编号,
        工具: "read",
        参数: { path: "放行检查.txt" },
        回答: "知道了",
      });
      assert.match(记录, /保护插件出错，先不执行/, `${变体.名字}：应该拦下`);
      assert.match(记录, 变体.要匹配, `${变体.名字}：理由里要有原因`);
      assert.doesNotMatch(记录, /看得到/, `${变体.名字}：拦下了就不该读到文件`);
    } finally {
      try {
        await 装好?.注册表.关全部();
      } catch {
        // 收尾出错不盖住测试结果。
      }
      装好?.还原根();
      临时.清理();
    }
  }

  // 没装共享层：启动小结要醒目提示。
  const 临时 = await 造临时根();
  try {
    复制插件(临时.根, "发动机");
    const 启动 = 跑启动(["--退出", "--根", 临时.根, "--配置", 临时.配置路径]);
    assert.equal(启动.status, 0, `启动应该成功：\n${启动.stdout}\n${启动.stderr}`);
    assert.match(启动.stdout, /⚠ 共享层权限没装，板块之间没有隔离/);
  } finally {
    临时.清理();
  }
});

test("7. 身份卡可以用工具写进去，但 bin/check 会报「被手改过」", async () => {
  // 带上命令行插件，临时目录里的公共插件清单才跟真项目一致，bin/check 不会误报别的。
  const 环境 = await 起环境({ 复制真板块: true, 插件们: [...默认插件们, "命令行"] });
  try {
    // 真板块的对话编号可能带时间戳（换过会话），不能写死「板块-锤子」。
    const 锤子 = await (await 环境.能力("板块.找"))({ 名字: "锤子" });
    assert.ok(锤子?.对话编号, "应该找得到锤子的常驻对话");
    const 记录 = await 跑工具(环境, {
      对话编号: 锤子.对话编号,
      工具: "write",
      参数: { path: "板块/锤子/身份卡.md", content: "手改的身份卡\n" },
      回答: "改好了",
    });
    assert.doesNotMatch(记录, /只由程序生成|谁都不能用工具写/, "身份卡不该再被权限拦");
    const 身份卡路径 = path.join(环境.临时.根, "板块", "锤子", "身份卡.md");
    assert.equal(fs.readFileSync(身份卡路径, "utf8"), "手改的身份卡\n", "工具应该真写进去");

    const 结果 = spawnSync(
      process.execPath,
      [path.join(项目根, "bin", "check"), "--根", 环境.临时.根],
      { cwd: 项目根, encoding: "utf8", timeout: 60000 },
    );
    assert.notEqual(结果.status, 0, `手改身份卡后 bin/check 应该报错：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /「锤子」的身份卡被手改过/);
  } finally {
    await 收(环境);
  }
});

test("8. 本机配置按路径覆盖权限：个人层读改成所有，锤子能读、还是不能写", async () => {
  const 环境 = await 起环境({
    板块们: ["锤子", "复盘"],
    额外配置: { 共享层权限: { "个人层/": { 读: "所有" } } },
  });
  try {
    const 个人文件 = path.join(环境.临时.根, "个人层", "资料.md");
    fs.mkdirSync(path.dirname(个人文件), { recursive: true });
    fs.writeFileSync(个人文件, "私人内容\n", "utf8");

    let 记录 = await 跑工具(环境, {
      对话编号: "板块-锤子",
      工具: "read",
      参数: { path: "个人层/资料.md" },
    });
    assert.match(记录, /私人内容/, "本机配置放开读以后，锤子应该读得到个人层");

    记录 = await 跑工具(环境, {
      对话编号: "板块-锤子",
      工具: "write",
      参数: { path: "个人层/锤子写的.md", content: "不该写进来\n" },
    });
    assert.match(记录, /个人层只有复盘能碰/, "只改了读，写还应该只有复盘能写");
    assert.ok(
      !fs.existsSync(path.join(环境.临时.根, "个人层", "锤子写的.md")),
      "被拒后不该真的写进去",
    );
  } finally {
    await 收(环境);
  }
});

test("9. 04 的默认设置能被本机配置覆盖", () => {
  assert.deepEqual(
    合板块设置(undefined, {
      默认基础工具: ["read"],
      刷新防抖毫秒: 30,
      定时刷新毫秒: 200,
    }),
    {
      默认基础工具: ["read"],
      刷新防抖毫秒: 30,
      定时刷新毫秒: 200,
      换会话交接最旧分钟: 5,
      交接上限字节: 4096,
      // 任务 18（开场文件夹）加的默认设置。
      开场文件夹: true,
      // 任务 0067（开场【主人最近在意】）：开关 + 字数上限，都可调。
      开场带最近在意: true,
      画像摘录最多字: 120,
      共用开场目录: "开场",
      板块开场目录: "开场",
      跳过下划线开头: true,
      单个开场文件上限字: 4000,
      开场总上限字: 12000,
      每轮重读开场: true,
      // 任务 0064（块 3）：开场常驻记忆，数字都可调。
      开场: {
        "§五最近条数": 3,
        "§五最多字数": 2000,
        常驻画像节: true,
        常驻纠正汇总: true,
        常驻最多字数: 4000,
      },
    },
  );
  assert.deepEqual(
    合发动机设置(undefined, { 基础工具: ["read", "bash"], 保护超时毫秒: 123 }),
    {
      基础工具: ["read", "bash"],
      保护超时毫秒: 123,
      可选模型: [
        { 提供方: "opencode-go", 型号: "deepseek-v4.1-flash" },
        { 提供方: "opencode-go", 型号: "glm-5.3-flash" },
        { 提供方: "opencode-go", 型号: "glm-5.3" },
        { 提供方: "openai", 型号: "gpt-6.1-sol" },
        { 提供方: "openai", 型号: "gpt-6.1-terra" },
        // 任务 0029 加的 DeepSeek 官方两条。
        { 提供方: "deepseek", 型号: "deepseek-flash" },
        { 提供方: "deepseek", 型号: "deepseek-v4-pro" },
      ],
      图片上限: 4,
      图片最大字节: 10 * 1024 * 1024,
    },
  );
});

test("10. 画像节对所有板块都常驻；普通板块（甲）读得到、写不了共享/主人画像.md（权限表仍是脑壳+复盘）", async () => {
  // 「甲」不是脑壳、也不是复盘：画像节默认就进它的开场；但改画像一律被共享层拒。
  const 环境 = await 起环境({ 板块们: ["甲"] });
  try {
    const 设置 = 合板块设置(undefined, {});

    const 根 = 环境.临时.根;
    // 共享层装好时给的画像模板是空的，这里直接写一份带「你要我怎么干活」的（测试自己在写字，不是板块在写）。
    const 画像路径 = path.join(根, "共享", "主人画像.md");
    fs.writeFileSync(
      画像路径,
      [
        "# 主人画像（权威版）",
        "",
        "## 二、你要我怎么干活",
        "",
        "1. **先对齐再动手。**",
        "",
        "## 三、你现在在意什么",
        "",
        "不该进开场",
        "",
      ].join("\n"),
      "utf8",
    );
    const 提示词 = 造开场提示词(根, path.join(根, "板块", "甲"), 设置);
    assert.ok(提示词.includes("【你要我怎么干活】"), "非脑壳板块的开场也要有画像节");
    assert.ok(提示词.includes("先对齐再动手"), "画像节里是真内容，不是空标题");
    // 任务 0067 后，「三、你现在在意什么」进【主人最近在意】那一段，下面是那一段的活。
    assert.ok(提示词.includes("【主人最近在意】"), "任务 0067：「三、你现在在意什么」进这一段");
    const 常驻起 = 提示词.indexOf("【你要我怎么干活】");
    const 常驻止 = 提示词.indexOf("【§〇 当前交接（");
    assert.ok(!提示词.slice(常驻起, 常驻止).includes("不该进开场"), "常驻画像节不混进「三、你现在在意什么」");
    // 默认值对所有板块都是开着的（不是只有脑壳）。
    assert.equal(设置.开场.常驻画像节, true, "画像节默认对所有板块开着");

    // 同一个板块去改权威画像：必须被拒（照共享层现有的写法）。
    const 画像原文 = fs.readFileSync(画像路径, "utf8");
    const 记录 = await 跑工具(环境, {
      对话编号: "板块-甲",
      工具: "write",
      参数: { path: "共享/主人画像.md", content: "甲乱改\n" },
    });
    assert.match(记录, /只有脑壳和复盘能改/);
    assert.equal(fs.readFileSync(画像路径, "utf8"), 画像原文, "被拒后画像不该变");

    // 读不拦：画像是只读的，但可以读。
    const 读记录 = await 跑工具(环境, {
      对话编号: "板块-甲",
      工具: "read",
      参数: { path: "共享/主人画像.md" },
    });
    assert.match(读记录, /先对齐再动手/, "甲读画像是放行的");
  } finally {
    await 收(环境);
  }
});

test("11. 共享/长期记忆.md 所有板块都能读，只有脑壳能写（写只放行脑壳，不含复盘）", async () => {
  // 任务 0074（长期记忆 L1）。夹具里的「甲」不是脑壳：读放行，写一律被拒；脑壳写放行。
  const 环境 = await 起环境({ 板块们: ["甲", "脑壳"] });
  try {
    const 根 = 环境.临时.根;
    const 记忆路径 = path.join(根, "共享", "长期记忆.md");
    fs.mkdirSync(path.join(根, "共享"), { recursive: true });
    const 原文 = [
      "# 长期记忆",
      "",
      "## 一、他是谁",
      "",
      "### 一条测试用的记忆",
      "",
      "- 关键词：测试、夹具",
      "",
    ].join("\n");
    fs.writeFileSync(记忆路径, 原文, "utf8");

    // ① 非脑壳（甲）写 → 被拒，文件不许变。
    const 写记录 = await 跑工具(环境, {
      对话编号: "板块-甲",
      工具: "write",
      参数: { path: "共享/长期记忆.md", content: "甲乱改\n" },
    });
    assert.match(写记录, /只有脑壳能改/);
    assert.equal(fs.readFileSync(记忆路径, "utf8"), 原文, "被拒后长期记忆不该变");

    // ② 同一个板块（甲）读 → 放行。
    const 读记录 = await 跑工具(环境, {
      对话编号: "板块-甲",
      工具: "read",
      参数: { path: "共享/长期记忆.md" },
    });
    assert.match(读记录, /一条测试用的记忆/, "甲读长期记忆是放行的");

    // ③ 脑壳写 → 放行。
    const 新文 = "# 长期记忆\n\n## 一、他是谁\n\n脑壳加的一条\n";
    await 跑工具(环境, {
      对话编号: "板块-脑壳",
      工具: "write",
      参数: { path: "共享/长期记忆.md", content: 新文 },
    });
    assert.match(fs.readFileSync(记忆路径, "utf8"), /脑壳加的一条/, "脑壳写长期记忆是放行的");
  } finally {
    await 收(环境);
  }
});
