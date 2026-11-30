// MCP 插件的验收测试：假 MCP 服务器（连不上 / 启动就崩 / 不答 / 调用超时）、
// 配置驱动（加第二个 MCP 只改 JSON）、以及「把读配置那段删掉测试必须红」。
// 全程只用本机 node 起假的 stdio 服务器，不联网、不碰真 REA。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { 合设置, 起, 取真实板块名, 造工具名, 造调用处理 } from "../插件/MCP/核心.mjs";
import { 复制插件, 造临时根, 装插件, 项目根 } from "./工具.mjs";

const 假服务器 = path.resolve(import.meta.dirname, "..", "插件", "MCP", "测试", "假MCP服务器.mjs");

/** 写一个只用来跑假服务器的设置；服务器条目按需给。 */
function 造设置(服务器们, 额外 = {}) {
  return 合设置(
    { 开关: true, 连接超时毫秒: 4000, 调用超时毫秒: 5000, 工具名前缀: "mcp", 结果目录: "data/插件/MCP/结果" },
    { MCP: { 开关: true, 连接超时毫秒: 4000, 调用超时毫秒: 5000, 服务器: 服务器们, ...额外 } },
  );
}

function 假服务器条目(名字, 额外参数 = [], 其它 = {}) {
  return { 名字, 命令: process.execPath, 参数: [假服务器, ...额外参数], 开: true, ...其它 };
}

test("0. 工具名带前缀、合规、不撞", () => {
  assert.equal(造工具名({ 服务器: "rea", 工具: "analyze_javascript_application" }), "mcp_rea_analyze_javascript_application");
  assert.match(造工具名({ 服务器: "a.b", 工具: "x/y" }), /^[A-Za-z0-9_-]+$/);
  assert.notEqual(造工具名({ 服务器: "甲", 工具: "echo" }), 造工具名({ 服务器: "乙", 工具: "echo" }));
});

test("1. 连不上 / 启动就崩 / 一直不答：都只记日志跳过，不崩", async () => {
  const 日志 = [];
  const 池 = await 起({
    设置: 造设置(
      [
        { 名字: "没这个命令", 命令: "绝对没有这个命令-xyz-123", 参数: [], 开: true },
        假服务器条目("启动就崩", ["--崩"]),
        假服务器条目("一声不吭", ["--不答"]),
      ],
      { 连接超时毫秒: 1500 },
    ),
    日志: (级别, 消息) => 日志.push({ 级别, 消息 }),
  });
  try {
    assert.deepEqual(
      池.服务器们.map((项) => 项.状态),
      ["连不上", "连不上", "连不上"],
    );
    assert.equal(池.工具们.length, 0, "一个都连不上，就不该登记任何工具");
    assert.ok(日志.some((条) => 条.级别 === "连不上" && /没这个命令/.test(条.消息)));
    assert.ok(
      日志.some((条) => /启动就崩了/.test(条.消息)),
      `崩掉的服务器要把自己的 stderr 记下来：${JSON.stringify(日志)}`,
    );
    assert.ok(日志.some((条) => /连接超时/.test(条.消息)));
  } finally {
    await 池.关();
  }
});

test("2. 调用超时：返回错误、不挂死", async () => {
  const 池 = await 起({
    设置: 造设置([假服务器条目("甲", [], { 允许的板块: [] })], { 调用超时毫秒: 300 }),
    日志: () => {},
  });
  try {
    const 开始 = Date.now();
    await assert.rejects(
      () => 池.调用({ 服务器: "甲", 工具: "慢", 参数: { 毫秒: 10000 }, 板块: "脑壳" }),
      /timed out|超时/i,
      "调用超时得抛错",
    );
    const 用时 = Date.now() - 开始;
    assert.ok(用时 < 4000, `超时控制在 300 毫秒左右，别真等 10 秒；实际 ${用时} 毫秒`);
    // 超时之后这台服务器还能接着用。
    const 好 = await 池.调用({ 服务器: "甲", 工具: "echo", 参数: { 文字: "还在" }, 板块: "脑壳" });
    assert.match(好.文字, /还在/);
  } finally {
    await 池.关();
  }
});

test("3. 板块不在「允许的板块」里，调用时就被拒（装得上不等于能用）", async () => {
  const 池 = await 起({
    设置: 造设置([假服务器条目("甲", [], { 允许的板块: ["复盘"] })]),
    日志: () => {},
  });
  try {
    await assert.rejects(
      () => 池.调用({ 服务器: "甲", 工具: "echo", 参数: { 文字: "x" }, 板块: "锤子" }),
      /没有 MCP 服务器「甲」的权限/,
    );
    const 行 = await 池.调用({ 服务器: "甲", 工具: "echo", 参数: { 文字: "x" }, 板块: "复盘" });
    assert.match(行.文字, /x/);
  } finally {
    await 池.关();
  }
});

test("4. 加第二个 MCP 只改 JSON：1 台 1 个工具，2 台 2 个工具", async () => {
  const 一台 = await 起({
    设置: 造设置([假服务器条目("甲", [], { 允许的工具: ["echo"] })]),
    日志: () => {},
  });
  const 两台配置 = 造设置([
    假服务器条目("甲", [], { 允许的工具: ["echo"] }),
    假服务器条目("乙", [], { 允许的工具: ["慢"] }),
  ]);
  const 两台 = await 起({ 设置: 两台配置, 日志: () => {} });
  try {
    assert.equal(一台.工具们.length, 1);
    assert.deepEqual(一台.工具们.map((项) => 项.原名), ["echo"]);
    assert.equal(两台工具数(两台), 2, "配置里多一台服务器，就该多一份工具");
    assert.deepEqual(
      两台.工具们.map((项) => 项.服务器).sort(),
      ["乙", "甲"],
    );
    assert.equal(两台.服务器们.filter((项) => 项.状态 === "连上").length, 2);
  } finally {
    await 一台.关();
    await 两台.关();
  }
});

function 两台工具数(池) {
  return 池.工具们.length;
}

test("5. 能红：把「按配置连服务器」那段删掉，上面那条测试就得红", async () => {
  const 临时 = await 造临时根();
  try {
    复制插件(临时.根, "MCP");
    const 核心文件 = path.join(临时.根, "插件", "MCP", "核心.mjs");
    const 原文 = fs.readFileSync(核心文件, "utf8");
    const 坏样本 = 原文.replace("for (const 服务器 of 设置.服务器)", "for (const 服务器 of [])");
    assert.notEqual(坏样本, 原文, "坏样本没改到东西，测试等于没测");
    fs.writeFileSync(核心文件, 坏样本, "utf8");
    const 坏核心 = await import(`${pathToFileURL(核心文件).href}?v=${Date.now()}`);
    const 池 = await 坏核心.起({
      设置: 造设置([假服务器条目("甲", [], { 允许的工具: ["echo"] }), 假服务器条目("乙", [], { 允许的工具: ["慢"] })]),
      日志: () => {},
    });
    try {
      assert.equal(池.工具们.length, 0, "不按配置连，就不该有工具——说明第 4 条测试真能红");
      assert.equal(池.服务器们.length, 0);
    } finally {
      await 池.关();
    }
  } finally {
    await 临时.清理();
  }
});

test("6. 装进叹生：工具登记成「专属」，默认关时一个都不登记，还会走发动机的登记口", async () => {
  const 关着 = await 造临时根();
  try {
    复制插件(关着.根, "发动机");
    复制插件(关着.根, "MCP");
    const 装好 = await 装插件({ 根: 关着.根, 配置: 关着.配置 });
    try {
      const 列 = await 装好.注册表.取能力("发动机.工具列表");
      const 工具们 = await 列();
      assert.equal(
        工具们.filter((项) => 项.来源插件 === "MCP").length,
        0,
        "MCP 默认关着，不许登记任何工具",
      );
    } finally {
      await 装好.注册表.关全部();
      装好.还原根();
    }
  } finally {
    关着.清理();
  }

  const 临时 = await 造临时根({
    额外配置: {
      MCP: {
        开关: true,
        连接超时毫秒: 4000,
        调用超时毫秒: 5000,
        服务器: [
          {
            名字: "甲",
            命令: process.execPath,
            参数: [假服务器],
            允许的工具: ["echo"],
            允许的板块: [],
            开: true,
          },
        ],
      },
    },
  });
  try {
    复制插件(临时.根, "发动机");
    复制插件(临时.根, "MCP");
    const 装好 = await 装插件({ 根: 临时.根, 配置: 临时.配置 });
    try {
      const 列 = await 装好.注册表.取能力("发动机.工具列表");
      const 工具们 = (await 列()).filter((项) => 项.来源插件 === "MCP");
      assert.equal(工具们.length, 1, `应该登记 1 个工具：${JSON.stringify(工具们)}`);
      assert.equal(工具们[0].类型, "专属", "外部 MCP 工具按专属算，只有开了的板块才装得到");
      assert.match(工具们[0].工具名, /^mcp_/);

      // 发动机的登记口也得认「处理函数」，不然这套工具登记不进去。
      const 登记 = await 装好.注册表.取能力("发动机.登记工具");
      const 结果 = await 登记({
        工具名: "试一下处理函数",
        说明: "只用来确认登记口认函数",
        参数格式: { type: "object", properties: {} },
        处理函数: async () => "好",
        来源插件: "测试",
        类型: "公共",
      });
      assert.equal(结果.登记了, true);
      await assert.rejects(
        () =>
          登记({
            工具名: "什么都不给",
            说明: "应该被拒",
            参数格式: { type: "object", properties: {} },
            来源插件: "测试",
            类型: "公共",
          }),
        /能力名|处理函数/,
      );
    } finally {
      await 装好.注册表.关全部();
      装好.还原根();
    }
  } finally {
    临时.清理();
  }
});

test("7. 真配置对得上：研究装了 MCP，允许的板块写着研究，本机配置和默认设置不各说各的", async () => {
  const 根 = path.resolve(import.meta.dirname, "..");
  const 研究配置 = JSON.parse(fs.readFileSync(path.join(根, "板块", "研究", "配置.json"), "utf8"));
  assert.ok(
    Array.isArray(研究配置.专属插件) && 研究配置.专属插件.includes("MCP"),
    "研究的专属插件里要写着 MCP，否则它装不到这些工具",
  );

  const 出厂 = JSON.parse(fs.readFileSync(path.join(根, "插件", "MCP", "默认设置.json"), "utf8"));
  assert.equal(出厂.开关, false, "默认设置里必须还是关着的");
  for (const 项 of 出厂.服务器) {
    assert.equal(项.开, false, `默认设置里的「${项.名字}」默认必须关`);
    if (项.允许的板块.length > 0) {
      for (const 板块 of 项.允许的板块) {
        const 配置 = JSON.parse(fs.readFileSync(path.join(根, "板块", 板块, "配置.json"), "utf8"));
        assert.ok(
          (配置.专属插件 ?? []).includes("MCP"),
          `「${项.名字}」允许板块「${板块}」，但这个板块的专属插件里没有 MCP，两边对不上`,
        );
      }
    }
  }

  // 同一份服务器名单在默认设置和本机配置各有一份，两份必须一致（总宪法：同一笔账只许一处权威 + 一条比对测试）。
  // 刚克隆下来还没有 config/本机.json（bin/setup 才生成）：这一半跳过，出厂设置那一半照样查。
  const 本机路径 = path.join(根, "config", "本机.json");
  if (!fs.existsSync(本机路径)) return;
  const 本机 = JSON.parse(fs.readFileSync(本机路径, "utf8"));
  const 本机的MCP = 本机.MCP;
  if (本机的MCP && Array.isArray(本机的MCP.服务器)) {
    const 名字 = (列) => 列.map((项) => 项.名字).sort();
    assert.deepEqual(
      名字(本机的MCP.服务器),
      名字(出厂.服务器),
      "本机配置里的 MCP 服务器名单要和 默认设置.json 对上",
    );
    for (const 项 of 本机的MCP.服务器) {
      const 出厂那台 = 出厂.服务器.find((台) => 台.名字 === 项.名字);
      assert.deepEqual(
        [...(项.允许的工具 ?? [])].sort(),
        [...(出厂那台.允许的工具 ?? [])].sort(),
        `「${项.名字}」的允许的工具两份配置要一样`,
      );
      assert.deepEqual(
        [...(项.允许的板块 ?? [])].sort(),
        [...(出厂那台.允许的板块 ?? [])].sort(),
        `「${项.名字}」的允许的板块两份配置要一样`,
      );
    }
  }
});

test("8. 允许的工具名字必须是 REA 真有的（名单写错就得红；没装 rea 就跳过）", async (t) => {
  const 出厂 = JSON.parse(fs.readFileSync(path.join(项目根, "插件", "MCP", "默认设置.json"), "utf8"));
  const 名单 = 出厂.服务器.flatMap((项) => 项.允许的工具 ?? []);
  assert.ok(名单.length > 0, "允许的工具不能空着，也不能只写个 *");
  assert.ok(!名单.includes("*"), "写了 * 就没法核对名字真不真，得写实名");
  assert.ok(
    名单.includes("analyze_javascript_application"),
    "至少要允许 analyze_javascript_application（验收要用它）",
  );

  const 查 = spawnSync("rea", ["--version"], { encoding: "utf8", timeout: 15000 });
  if (查.error || 查.status !== 0) {
    t.skip("本机没装 rea，跳过「名字对不对」这条");
    return;
  }

  const 池 = await 起({
    设置: 合设置(
      { 开关: true, 连接超时毫秒: 15000, 调用超时毫秒: 15000, 结果目录: "data/插件/MCP/结果" },
      {
        MCP: {
          开关: true,
          服务器: [
            { 名字: "rea", 命令: "rea", 参数: ["--mcp"], 允许的工具: ["*"], 允许的板块: [], 开: true },
          ],
        },
      },
    ),
    日志: () => {},
  });
  try {
    assert.equal(池.服务器们[0]?.状态, "连上", `连不上 rea：${JSON.stringify(池.服务器们)}`);
    const 真名 = new Set(池.工具们.map((项) => 项.原名));
    assert.ok(真名.size > 100, `REA 的工具表不该这么小：${真名.size}`);
    const 假名 = 名单.filter((项) => !真名.has(项));
    assert.deepEqual(假名, [], `允许的工具里有 REA 根本不存在的名字：${假名.join("、")}`);
  } finally {
    await 池.关();
  }
});

test("9. 自检本身是活的：正常退 0，--坏样本 必须真报错", () => {
  const 自检 = path.join(项目根, "插件", "MCP", "selftest.js");
  const 正常 = spawnSync(process.execPath, [自检], { encoding: "utf8", timeout: 60000 });
  assert.equal(正常.status, 0, `自检正常跑该退 0，实际 ${正常.status}：${正常.stderr}`);
  const 坏 = spawnSync(process.execPath, [自检, "--坏样本"], { encoding: "utf8", timeout: 60000 });
  assert.notEqual(坏.status, 0, "坏样本必须真报错退非 0，否则这个自检等于没有检查");
  assert.match(`${坏.stdout}${坏.stderr}`, /AssertionError|坏样本/, "坏样本要留下报错信息");
});

// ——— 0042：调用者是「对话名」（板块-研究），白名单写的是「板块名」（研究）。
// 权威映射在「板块.找」（按对话编号查最准）。下面用一个假的「板块.找」模拟它。
function 假找板块(参数 = {}) {
  const 表 = {
    "板块-研究": { 名字: "研究", 文件夹: "研究", 对话编号: "板块-研究" },
    "板块-锤子": { 名字: "锤子", 文件夹: "锤子", 对话编号: "板块-锤子" },
  };
  const 键 = 参数.对话编号 ?? 参数.名字;
  return 表[键] ?? null;
}

test("10. 对话名带前缀也认得对板块：调用者是「板块-研究」→ 落到研究、过白名单", async () => {
  const 池 = await 起({
    设置: 造设置([假服务器条目("甲", [], { 允许的板块: ["研究"] })]),
    日志: () => {},
  });
  try {
    const 调用 = 造调用处理({ 池, 服务器: "甲", 工具: "echo", 取找板块: () => 假找板块 });
    const 文字 = await 调用({ 调用者: { 对话编号: "板块-研究", 名字: "板块-研究" }, 文字: "真研究" });
    assert.match(文字, /真研究/, `「板块-研究」应该被当成「研究」放进白名单：${文字}`);

    // 只给名字（旧调用方不给编号）也得认出来。
    const 文字2 = await 调用({ 调用者: { 名字: "板块-研究" }, 文字: "只给名字" });
    assert.match(文字2, /只给名字/);
    assert.equal(await 取真实板块名({ 对话编号: "板块-研究", 名字: "板块-研究" }, 假找板块), "研究");
  } finally {
    await 池.关();
  }
});

test("11. 归一之后才比白名单：调用者是「板块-锤子」必须被拒（锤子不在白名单）", async () => {
  const 池 = await 起({
    设置: 造设置([假服务器条目("甲", [], { 允许的板块: ["研究"] })]),
    日志: () => {},
  });
  try {
    const 调用 = 造调用处理({ 池, 服务器: "甲", 工具: "echo", 取找板块: () => 假找板块 });
    await assert.rejects(
      () => 调用({ 调用者: { 对话编号: "板块-锤子", 名字: "板块-锤子" }, 文字: "x" }),
      /没有 MCP 服务器「甲」的权限/,
      "「板块-锤子」归一成锤子后，不在白名单里，必须拒",
    );
  } finally {
    await 池.关();
  }
});

test("12. 能红：把归一化那行改回「直接用调用者名字」，第 10 条就得红", async () => {
  const 临时 = await 造临时根();
  try {
    复制插件(临时.根, "MCP");
    const 核心文件 = path.join(临时.根, "插件", "MCP", "核心.mjs");
    const 原文 = fs.readFileSync(核心文件, "utf8");
    const 坏样本 = 原文.replace(
      "const 板块名 = await 取真实板块名(调用者, typeof 找 === \"function\" ? 找 : null);",
      "const 板块名 = 调用者?.名字 ?? null;",
    );
    assert.notEqual(坏样本, 原文, "坏样本没改到归一化那行，测试等于没测");
    fs.writeFileSync(核心文件, 坏样本, "utf8");
    const 坏核心 = await import(`${pathToFileURL(核心文件).href}?v=${Date.now()}`);
    const 池 = await 坏核心.起({
      设置: 坏核心.合设置(
        { 开关: true, 连接超时毫秒: 4000, 调用超时毫秒: 5000, 工具名前缀: "mcp", 结果目录: "data/插件/MCP/结果" },
        { MCP: { 开关: true, 连接超时毫秒: 4000, 调用超时毫秒: 5000, 服务器: [假服务器条目("甲", [], { 允许的板块: ["研究"] })] } },
      ),
      日志: () => {},
    });
    try {
      const 调用 = 坏核心.造调用处理({ 池, 服务器: "甲", 工具: "echo", 取找板块: () => 假找板块 });
      await assert.rejects(
        () => 调用({ 调用者: { 对话编号: "板块-研究", 名字: "板块-研究" }, 文字: "x" }),
        /没有 MCP 服务器「甲」的权限/,
        "不归一，对话名比对白名单必然被拒——说明第 10 条测试真能红",
      );
    } finally {
      await 池.关();
    }
  } finally {
    await 临时.清理();
  }
});
