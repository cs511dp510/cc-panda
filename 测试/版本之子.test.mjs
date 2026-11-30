// 07 验收：回收站、巡检、备份、认机器。
// 全部用临时目录和假模型；不碰真废纸篓、真备份、真家目录。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  写插件,
  项目根,
  复制插件,
  等,
  等异步,
  装插件,
  造临时根,
} from "./工具.mjs";
import { 体检 as 备份体检 } from "../插件/备份/体检.js";

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

async function 造根(额外配置 = {}) {
  const 临时 = await 造临时根({ 额外配置: { 回收站: "项目内", ...额外配置 } });
  fs.mkdirSync(path.join(临时.根, "共享", "台账"), { recursive: true });
  return 临时;
}

function 造假发动机(根) {
  写插件(根, "假发动机", {
    名字: "假发动机",
    类型: "公共",
    提供: ["发动机.登记工具"],
    入口内容:
      'export function setup(ctx) { ctx.注册能力("发动机.登记工具", async (参数 = {}) => ({ 登记了: true, 工具名: 参数.工具名 ?? null })); }\n',
  });
}

async function 装(临时, 插件们, 额外造) {
  for (const 名字 of 插件们) 复制插件(临时.根, 名字);
  if (额外造) 额外造(临时.根);
  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  assert.deepEqual(
    装好.注册表.跳过(),
    [],
    `有插件没装上：${JSON.stringify(装好.注册表.跳过(), null, 2)}`,
  );
  return 装好;
}

async function 收(装好, 临时) {
  try {
    await 装好.注册表.关全部();
  } catch {
    // 收尾出错不盖住测试结果。
  }
  装好.还原根();
  临时.清理();
}

function 造板块(根, 名字, 专属插件 = []) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify(
      {
        名字,
        模型: { 提供方: "假", 型号: "假" },
        工具: ["read", "write", "edit", "bash", "grep", "find", "ls"],
        专属插件,
      },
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

function 读台账(根, 名字) {
  const 文件 = path.join(根, "共享", "台账", 名字);
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

test("1. 回收站：删文件进兜底、台账一行、能找回；个人层和资料库拒删", async () => {
  const 库键 = "个人笔记" + "库";
  const 库目录 = path.join(os.tmpdir(), `叹生假资料库-${process.pid}-${Date.now()}`);
  const 临时 = await 造根({ [库键]: { 路径: [库目录], 允许读: false } });
  const 装好 = await 装(临时, ["回收站"], 造假发动机);
  try {
    const 文件 = path.join(临时.根, "垃圾", "甲.txt");
    写文件(文件, "甲的内容");

    const 删 = await 装好.注册表.取能力("回收站.删");
    const 结果 = await 删({
      路径: 文件,
      为什么: "测试：清掉甲",
      谁要删的: "锤子",
    });
    assert.equal(结果.删了, true);
    assert.equal(结果.方式, "项目内兜底");
    assert.equal(fs.existsSync(文件), false);
    assert.ok(fs.existsSync(结果.现在在哪));

    const 台账 = 读台账(临时.根, "清理.jsonl");
    assert.equal(台账.length, 1);
    const 行 = 台账[0];
    for (const 键 of ["时间", "什么", "原位置", "现在在哪", "多大KB", "为什么", "谁要删的"]) {
      assert.ok(行[键] !== undefined && 行[键] !== null, `台账缺字段：${键}`);
    }
    assert.equal(行.原位置, 文件);
    assert.equal(行.为什么, "测试：清掉甲");
    assert.equal(行.谁要删的, "锤子");

    const 找回 = await 装好.注册表.取能力("回收站.找回");
    const 找回结果 = await 找回({ 编号: 结果.编号 });
    assert.equal(找回结果.找回了, true);
    assert.equal(fs.readFileSync(文件, "utf8"), "甲的内容");

    // 原位置有东西：不覆盖。
    const 删2 = await 删({ 路径: 文件, 为什么: "再删一次", 谁要删的: "版本之子" });
    写文件(文件, "后来放的东西");
    const 找回2 = await 找回({ 编号: 删2.编号 });
    assert.equal(找回2.找回了, false);
    assert.match(找回2.原因, /不覆盖/);

    // 个人层拒删。
    const 隐私 = path.join(临时.根, "个人层", "隐私.txt");
    写文件(隐私, "隐私");
    await assert.rejects(
      删({ 路径: 隐私, 为什么: "测试", 谁要删的: "锤子" }),
      /个人层/,
    );
    assert.ok(fs.existsSync(隐私));

    // 原来的资料库拒删。
    const 库文件 = path.join(库目录, "资料.md");
    写文件(库文件, "资料");
    await assert.rejects(
      删({ 路径: 库文件, 为什么: "测试", 谁要删的: "锤子" }),
      /资料库|Obsidian/,
    );
    assert.ok(fs.existsSync(库文件));
  } finally {
    await 收(装好, 临时);
    try {
      fs.rmSync(库目录, { recursive: true, force: true });
    } catch {
      // 临时目录删不掉不算测试失败。
    }
  }
});

test("2. 锤子发派单给版本之子要删文件：版本之子用工具删进回收站，台账一行", async () => {
  const 临时 = await 造根();
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  造板块(临时.根, "锤子");
  造板块(临时.根, "版本之子", ["回收站"]);

  const 装好 = await 装(临时, ["发动机", "身份", "板块", "共享层", "交流", "回收站"]);
  try {
    const 能力 = (名) => 装好.注册表.取能力(名);
    let 列表 = [];
    await 等异步(
      async () => {
        列表 = await (await 能力("板块.列表"))({});
        if (列表.length < 2) return false;
        const 看 = await 能力("发动机.看对话");
        for (const [名字, 工具] of [
          ["锤子", "发消息给板块"],
          ["版本之子", "删进回收站"],
        ]) {
          const 项 = 列表.find((条) => 条.名字 === 名字);
          if (!项?.对话编号) return false;
          const 信息 = await 看({ 对话编号: 项.对话编号 });
          if (!Array.isArray(信息?.工具) || !信息.工具.includes(工具)) return false;
        }
        return true;
      },
      25000,
      "等锤子和版本之子都装上各自的工具",
    );

    const 锤子 = 列表.find((项) => 项.名字 === "锤子");
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    const 文件 = path.join(临时.根, "要删的.txt");
    写文件(文件, "锤子说这个可以删");

    const 排 = await 能力("发动机.假模型.排回答");
    await 排({
      对话编号: 版本之子.对话编号,
      回答: [
        { 工具: "删进回收站", 参数: { 路径: 文件, 为什么: "锤子派单要删" } },
        { 文字: "删好了" },
      ],
    });
    await 排({
      对话编号: 锤子.对话编号,
      回答: [
        {
          工具: "发消息给板块",
          参数: {
            对方: "版本之子",
            类型: "派单",
            现象: "有个测试文件要删",
            照哪做: "用删进回收站",
            怎么验: "看清理台账一行",
            回一句: "删完回一句",
          },
        },
        { 文字: "派出去了" },
      ],
    });

    const 说完 = [];
    const 取消 = 装好.总线.订阅("对话.说完了", (数据) => 说完.push(数据));
    try {
      const 发 = await 能力("发动机.发一句话");
      await 发({ 对话编号: 锤子.对话编号, 文字: "开始干活" });
      await 等(
        () =>
          说完.some((项) => 项.对话编号 === 锤子.对话编号) &&
          说完.some((项) => 项.对话编号 === 版本之子.对话编号),
        30000,
        "等锤子派完、版本之子删完",
      );
    } finally {
      取消();
    }

    assert.equal(fs.existsSync(文件), false, "版本之子应该把文件删进回收站");
    const 台账 = 读台账(临时.根, "清理.jsonl");
    assert.equal(台账.length, 1);
    assert.equal(台账[0].为什么, "锤子派单要删");
    assert.equal(台账[0].谁要删的, "版本之子");
    assert.ok(fs.existsSync(台账[0].现在在哪));

    const 看 = await 能力("发动机.看对话");
    const 版本信息 = await 看({ 对话编号: 版本之子.对话编号 });
    const 记录 = fs.readFileSync(版本信息.记录文件, "utf8");
    assert.match(记录, /现象：有个测试文件要删/);
  } finally {
    await 收(装好, 临时);
  }
});

test("3. 巡检：找出大户和缓存，只看看不删，主动删时进回收站并写共享层", async () => {
  const 临时 = await 造根({ 主动删: false });
  const 范围 = path.join(临时.根, "巡检区");
  写文件(path.join(范围, "大户", "大文件.bin"), "大".repeat(300 * 1024));
  写文件(path.join(范围, "项目", "node_modules", "包", "index.js"), "包".repeat(100 * 1024));
  写文件(path.join(范围, "项目", "日志.log"), "日志".repeat(10 * 1024));
  临时.配置.巡检范围 = [范围];
  临时.配置.巡检深度 = 4;

  const 装好 = await 装(临时, ["回收站", "巡检", "记忆"], 造假发动机);
  try {
    const 能力 = (名) => 装好.注册表.取能力(名);
    const 巡检 = await 能力("巡检.跑");

    const 只看 = await 巡检({ 主动删: false });
    assert.equal(只看.磁盘.错误, undefined, `磁盘信息应该能读到：${只看.磁盘.错误 ?? ""}`);
    assert.ok(只看.磁盘.总量KB > 0);
    assert.ok(
      只看.大户.some((项) => 项.路径.endsWith(`${path.sep}大户`)),
      `大户里应该有「大户」：${JSON.stringify(只看.大户)}`,
    );
    assert.ok(只看.可再生.some((项) => 项.名称 === "node_modules"));
    assert.ok(只看.可再生.some((项) => 项.名称 === "日志.log"));
    assert.ok(fs.existsSync(path.join(范围, "项目", "node_modules")), "只看不删时不该动东西");

    const 结果 = await 巡检({ 主动删: true });
    assert.ok(结果.清理.清了几样 >= 2, `主动删应该至少清两样：${JSON.stringify(结果.清理)}`);
    assert.equal(fs.existsSync(path.join(范围, "项目", "node_modules")), false);
    assert.equal(fs.existsSync(path.join(范围, "项目", "日志.log")), false);

    const 台账 = 读台账(临时.根, "清理.jsonl");
    assert.ok(台账.length >= 2, "巡检清理也应该记清理台账");
    assert.ok(台账.every((行) => 行.为什么 === "巡检：可再生的垃圾"));

    const 快照 = JSON.parse(fs.readFileSync(path.join(临时.根, "共享", "体检快照.json"), "utf8"));
    for (const 键 of ["时间", "磁盘", "大户", "可再生"]) {
      assert.ok(快照[键] !== undefined, `体检快照缺字段：${键}`);
    }
    const 区域 = fs.readFileSync(path.join(临时.根, "共享", "区域", "版本之子.md"), "utf8");
    assert.match(区域, /## 现状/);
    assert.match(区域, /巡检时间/);
    const 通知 = fs.readFileSync(path.join(临时.根, "共享", "通知板.md"), "utf8");
    assert.match(通知, /版本之子 · 清了 \d+ 样/);
  } finally {
    await 收(装好, 临时);
  }
});

test("4. 备份：跑两次第二次只跳过，改一个只复制一个，删了源目标还在，没配要报", async () => {
  const 目的地 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份目的地-"));
  const 临时 = await 造根({ 备份目的地: 目的地 });
  写文件(path.join(临时.根, "板块", "甲", "记忆", "私有记忆.md"), "甲的记忆\n");
  写文件(path.join(临时.根, "共享", "通知板.md"), "通知\n");
  写文件(path.join(临时.根, "个人层", "资料.md"), "私人资料\n");
  写文件(path.join(临时.根, "宪法", "总宪法.md"), "宪法\n");
  写文件(path.join(临时.根, "data", "插件", "快照", "台账.jsonl"), "{}\n");

  const 装好 = await 装(临时, ["备份"], 造假发动机);
  try {
    const 能力 = (名) => 装好.注册表.取能力(名);
    const 备份 = await 能力("备份.跑");

    const 第一次 = await 备份();
    assert.equal(第一次.备份了, true, JSON.stringify(第一次));
    assert.ok(第一次.复制 >= 5);
    assert.ok(fs.existsSync(path.join(目的地, "叹生备份", "个人层", "资料.md")));
    assert.ok(fs.existsSync(path.join(目的地, "叹生备份", "data", "插件", "快照", "台账.jsonl")));
    assert.ok(fs.existsSync(第一次.清单));
    assert.ok(fs.existsSync(path.join(临时.根, "data", "插件", "备份", "上次.json")));
    assert.deepEqual(await 备份体检({ 根: 临时.根 }), []);

    const 第二次 = await 备份();
    assert.equal(第二次.复制, 0);
    assert.ok(第二次.跳过 >= 5);

    const 共享文件 = path.join(临时.根, "共享", "通知板.md");
    fs.writeFileSync(共享文件, "通知改了\n", "utf8");
    fs.utimesSync(共享文件, new Date(), new Date(Date.now() + 2000));
    const 第三次 = await 备份();
    assert.equal(第三次.复制, 1);
    assert.equal(
      fs.readFileSync(path.join(目的地, "叹生备份", "共享", "通知板.md"), "utf8"),
      "通知改了\n",
    );

    fs.rmSync(共享文件);
    await 备份();
    assert.ok(
      fs.existsSync(path.join(目的地, "叹生备份", "共享", "通知板.md")),
      "源删了，备份里应该还留着",
    );

    // 上次记录改成 3 天前：体检要报。
    const 上次路径 = path.join(临时.根, "data", "插件", "备份", "上次.json");
    const 上次 = JSON.parse(fs.readFileSync(上次路径, "utf8"));
    上次.时间 = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    fs.writeFileSync(上次路径, `${JSON.stringify(上次, null, 2)}\n`, "utf8");
    const 旧体检 = await 备份体检({ 根: 临时.根 });
    assert.ok(旧体检.some((项) => /天没更新/.test(项)), JSON.stringify(旧体检));

    // 没配目的地：能力和体检都报，待办只占一行。
    const 没配根 = await 造根({ 备份目的地: "" });
    try {
      写文件(path.join(没配根.根, "共享", "甲.md"), "甲\n");
      const 没配装好 = await 装(没配根, ["备份"], 造假发动机);
      try {
        const 没配备份 = await (await 没配装好.注册表.取能力("备份.跑"))();
        assert.equal(没配备份.错误, "备份目的地没配");
        await (await 没配装好.注册表.取能力("备份.跑"))();
        const 待办 = fs.readFileSync(path.join(没配根.根, "共享", "待办板.md"), "utf8");
        assert.equal(
          待办.split(/\r?\n/).filter((行) => 行.includes("要主人定：备份放哪")).length,
          1,
        );
        assert.ok((await 备份体检({ 根: 没配根.根 })).some((项) => /备份目的地没配/.test(项)));
      } finally {
        await 收(没配装好, 没配根);
      }
    } catch (错误) {
      没配根.清理();
      throw 错误;
    }
  } finally {
    await 收(装好, 临时);
    try {
      fs.rmSync(目的地, { recursive: true, force: true });
    } catch {
      // 临时目录删不掉不算测试失败。
    }
  }
});

test("5. 认机器：改了机器名，旧机器知识进归档，写新机器并重新巡检", async () => {
  const 临时 = await 造根();
  const 范围 = path.join(临时.根, "巡检区");
  fs.mkdirSync(范围, { recursive: true });
  临时.配置.巡检范围 = [范围];
  临时.配置.巡检深度 = 2;

  const 板块目录 = 造板块(临时.根, "版本之子", ["回收站", "巡检", "备份"]);
  const 记忆路径 = path.join(板块目录, "记忆", "私有记忆.md");
  const 记忆原文 = fs
    .readFileSync(记忆路径, "utf8")
    .replace(
      "## §二 现状与接口\n\n接口-版本之子",
      "## §二 现状与接口\n\n- 磁盘：旧盘\n- 软件：旧软件\n- 目录：旧目录",
    );
  fs.writeFileSync(记忆路径, 记忆原文, "utf8");

  写文件(
    path.join(临时.根, "data", "插件", "巡检", "机器.json"),
    JSON.stringify(
      {
        机器名: "旧机器",
        磁盘标识: "旧盘",
        第一次见: new Date(Date.now() - 86400000).toISOString(),
        最近见: new Date(Date.now() - 86400000).toISOString(),
      },
      null,
      2,
    ),
  );

  const 旧机器名 = process.env["叹生_机器名"];
  process.env["叹生_机器名"] = "新机器";
  const 装好 = await 装(临时, ["记忆", "快照", "回收站", "巡检"], 造假发动机);
  try {
    await 等异步(
      async () =>
        fs.existsSync(path.join(临时.根, "共享", "体检快照.json")) &&
        JSON.parse(fs.readFileSync(path.join(临时.根, "data", "插件", "巡检", "机器.json"), "utf8"))
          .机器名 === "新机器",
      20000,
      "等换机器后重新巡检完",
    );

    const 机器 = JSON.parse(
      fs.readFileSync(path.join(临时.根, "data", "插件", "巡检", "机器.json"), "utf8"),
    );
    assert.equal(机器.机器名, "新机器");
    assert.equal(typeof 机器.磁盘标识, "string");

    const 记忆新 = fs.readFileSync(记忆路径, "utf8");
    assert.match(记忆新, /这是哪台机器：新机器/);
    assert.doesNotMatch(记忆新, /旧盘|旧软件|旧目录/);

    const 归档目录 = path.join(板块目录, "记忆", "归档");
    assert.ok(fs.existsSync(归档目录), "应该建归档目录");
    const 归档们 = fs.readdirSync(归档目录);
    assert.ok(归档们.some((名) => 名.startsWith("机器-旧机器-")), `归档文件名不对：${归档们}`);
    const 归档文本 = fs.readFileSync(path.join(归档目录, 归档们[0]), "utf8");
    assert.match(归档文本, /旧盘|旧软件|旧目录/);

    const 通知 = fs.readFileSync(path.join(临时.根, "共享", "通知板.md"), "utf8");
    assert.match(通知, /发现换了机器：旧机器 → 新机器/);
  } finally {
    await 收(装好, 临时);
    if (旧机器名 === undefined) delete process.env["叹生_机器名"];
    else process.env["叹生_机器名"] = 旧机器名;
  }
});

test("6. bin/check：备份目的地没配要报出来", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生体检备份-"));
  try {
    写文件(path.join(根, "config", "本机.json"), JSON.stringify({ 备份目的地: "" }, null, 2));
    const 结果 = spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 根], {
      cwd: 项目根,
      encoding: "utf8",
      timeout: 60000,
    });
    assert.notEqual(结果.status, 0, "没配备份目的地，bin/check 应该报");
    assert.match(结果.stdout, /备份目的地没配/);
  } finally {
    try {
      fs.rmSync(根, { recursive: true, force: true });
    } catch {
      // 临时目录删不掉不算测试失败。
    }
  }
});
