// 05a 验收：交流工具、六种消息、长度和四件事、台账、欠账、重送催回执、小会、宪法报备、体检。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";
import { 体检 } from "../插件/交流/体检.js";
import { 列动作 } from "../插件/看门狗/扫一遍.mjs";

const 默认插件们 = ["发动机", "身份", "板块", "共享层", "交流"];

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆"), { recursive: true });
  fs.writeFileSync(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`, "utf8");
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify({ 名字, 模型: { 提供方: "假", 型号: "假" } }, null, 2),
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

async function 等工具装好(环境) {
  const 列 = await 环境.能力("板块.列表");
  const 列表 = await 列({});
  for (const 项 of 列表) {
    await 等异步(
      async () => {
        const 看 = await 环境.能力("发动机.看对话");
        const 信息 = await 看({ 对话编号: 项.对话编号 });
        return Array.isArray(信息?.工具) && 信息.工具.includes("发消息给板块");
      },
      10000,
      `等「${项.名字}」装上发消息工具`,
    );
  }
  return 列表;
}

async function 起环境({
  板块们 = ["脑壳", "锤子", "版本之子"],
  额外插件们 = [],
  交流设置,
  改交流文件,
} = {}) {
  const 临时 = await 造临时根();
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  if (交流设置 && typeof 交流设置 === "object") {
    临时.配置.交流 = { ...(临时.配置.交流 ?? {}), ...交流设置 };
  }
  for (const 名字 of 板块们) 造板块(临时.根, 名字);
  for (const 名字 of [...默认插件们, ...额外插件们]) 复制插件(临时.根, 名字);
  // 验收第 2 条要「把 我欠谁 里那行筛选改坏」：只在副本上改，改完这条测试自己还原。
  if (typeof 改交流文件 === "function") {
    const 交流目录 = path.join(临时.根, "插件", "交流");
    const 原文本 = new Map();
    for (const 文件 of fs.readdirSync(交流目录)) {
      const 路径 = path.join(交流目录, 文件);
      if (fs.statSync(路径).isFile()) 原文本.set(路径, fs.readFileSync(路径, "utf8"));
    }
    改交流文件(交流目录);
    临时.还原交流 = () => {
      for (const [路径, 文本] of 原文本) fs.writeFileSync(路径, 文本, "utf8");
    };
  }

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }

  const 环境 = { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
  await 等工具装好(环境);
  return 环境;
}

async function 收(环境) {
  try {
    环境.临时.还原交流?.();
  } catch {
    // 还原副本文件出错也不算测试失败。
  }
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

async function 读记录(环境, 对话编号) {
  const 看 = await 环境.能力("发动机.看对话");
  const 信息 = await 看({ 对话编号 });
  assert.ok(信息?.记录文件, `对话「${对话编号}」应该有记录文件`);
  return fs.readFileSync(信息.记录文件, "utf8");
}

async function 说一句(环境, 对话编号, 文字, 回复) {
  await 排(环境, 对话编号, [{ 文字: 回复 }]);
  const 说完 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  try {
    const 发 = await 环境.能力("发动机.发一句话");
    await 发({ 对话编号, 文字 });
    await 等(() => 说完.length > 0, 20000, "等对话回答");
    return 说完[0];
  } finally {
    取消();
  }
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

test("1. 工具装到每个板块；锤子发派单叫醒版本之子；回执自动销账；欠账对", async () => {
  const 环境 = await 起环境();
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 锤子 = 列表.find((项) => 项.名字 === "锤子");
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    assert.ok(锤子 && 版本之子, "锤子和版本之子都应该在");

    const 看 = await 环境.能力("发动机.看对话");
    const 锤子信息 = await 看({ 对话编号: 锤子.对话编号 });
    assert.ok(
      锤子信息.工具.includes("发消息给板块"),
      `锤子应该自动装上发消息工具，实际：${JSON.stringify(锤子信息.工具)}`,
    );

    await 排(环境, 版本之子.对话编号, [{ 文字: "版本之子收到" }]);
    await 排(环境, 锤子.对话编号, [
      {
        工具: "发消息给板块",
        参数: {
          对方: "版本之子",
          类型: "派单",
          现象: "现在没有测试",
          照哪做: "照任务单 05a 做",
          怎么验: "跑 bin/test 看到全部通过",
          回一句: "做完回一句",
        },
      },
      { 文字: "发完了" },
    ]);

    const 送达 = [];
    const 取消送达 = 环境.装好.总线.订阅("交流.送达", (数据) => 送达.push(数据));
    const 说完 = [];
    const 版本说完 = [];
    const 取消说完 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 说完.push(数据);
      if (数据.对话编号 === 版本之子.对话编号) 版本说完.push(数据);
    });
    try {
      const 发 = await 环境.能力("发动机.发一句话");
      await 发({ 对话编号: 锤子.对话编号, 文字: "开始干活" });
      await 等(
        () => 说完.length > 0 && 版本说完.length > 0,
        20000,
        "等锤子发完、版本之子收到",
      );
      assert.equal(说完[0].回复, "发完了");
      assert.equal(版本说完[0].回复, "版本之子收到");
    } finally {
      取消送达();
      取消说完();
    }

    const 台账 = 读台账(环境);
    const 派单 = 台账.find((行) => 行.动作 === "发出" && 行.类型 === "派单");
    assert.ok(派单, `台账里应该有一条派单：${JSON.stringify(台账)}`);
    assert.equal(派单.谁, "锤子");
    assert.equal(派单.给谁, "版本之子");
    assert.equal(派单.要回执, true);
    assert.ok(台账.some((行) => 行.编号 === 派单.编号 && 行.动作 === "送达"));
    assert.equal(送达.length, 1, "应该发一次交流.送达");
    assert.equal(送达[0].消息编号, 派单.编号);
    assert.match(送达[0].正文, /现象：现在没有测试/);

    const 版本记录 = await 读记录(环境, 版本之子.对话编号);
    assert.match(版本记录, /【来自 锤子 · 派单 · 编号 /);
    assert.match(版本记录, /要回执/);
    assert.match(版本记录, /现象：现在没有测试/);
    assert.match(版本记录, /【结束】/);

    const 我欠谁 = await 环境.能力("交流.我欠谁");
    const 谁欠我 = await 环境.能力("交流.谁欠我");
    assert.equal((await 我欠谁({ 名字: "版本之子" })).length, 1);
    assert.equal((await 谁欠我({ 名字: "锤子" })).length, 1);

    await 排(环境, 锤子.对话编号, [{ 文字: "收到回执" }]);
    const 收到回执 = [];
    const 取消收到回执 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 收到回执.push(数据);
    });
    let 回执;
    try {
      const 发消息 = await 环境.能力("交流.发");
      回执 = await 发消息({
        对方: "锤子",
        类型: "回执",
        结论: "做完了",
        证据: "bin/test 全部通过",
        放在哪: "任务/05a-交流与台账.md",
        还差什么: "没有",
        回的是: 派单.编号,
        调用者: { 名字: "版本之子" },
      });
      await 等(() => 收到回执.length > 0, 20000, "等锤子收到回执");
    } finally {
      取消收到回执();
    }
    assert.equal(回执.结果, "已送达");
    assert.equal((await 我欠谁({ 名字: "版本之子" })).length, 0);
    assert.equal((await 谁欠我({ 名字: "锤子" })).length, 0);

    const 台账2 = 读台账(环境);
    assert.ok(
      台账2.some((行) => 行.编号 === 派单.编号 && 行.动作 === "销账"),
      "收到回执后应该自动销账",
    );
    assert.ok(
      台账2.some(
        (行) => 行.编号 === 回执.消息编号 && 行.动作 === "回执" && 行.回的是 === 派单.编号,
      ),
      "回执行应该指向被回的消息",
    );

    const 锤子记录 = await 读记录(环境, 锤子.对话编号);
    assert.match(锤子记录, /不用回/);
  } finally {
    await 收(环境);
  }
});

test("2. 公告不叫醒对方，只进通知板；像派单会警告", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "版本之子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    await 说一句(环境, 版本之子.对话编号, "预热", "好");
    const 记录前 = await 读记录(环境, 版本之子.对话编号);

    const 发消息 = await 环境.能力("交流.发");
    const 公告 = await 发消息({
      对方: "版本之子",
      类型: "公告",
      正文: "请你改一下通知板",
      调用者: { 名字: "锤子" },
    });
    assert.equal(公告.结果, "已送达");
    assert.match(公告.警告 ?? "", /像派单/);

    const 记录后 = await 读记录(环境, 版本之子.对话编号);
    assert.equal(记录后, 记录前, "公告不该叫醒对方");

    const 通知板 = fs.readFileSync(path.join(环境.临时.根, "共享", "通知板.md"), "utf8");
    assert.match(通知板, /锤子 · 请你改一下通知板/);

    const 台账 = 读台账(环境);
    const 公告行 = 台账.find((行) => 行.动作 === "发出" && 行.类型 === "公告");
    assert.ok(公告行, "公告也要进台账");
    assert.equal(公告行.要回执, false);
    assert.ok(台账.some((行) => 行.编号 === 公告行.编号 && 行.动作 === "送达"));
  } finally {
    await 收(环境);
  }
});

test("3. 默认只提醒：151 字商量、缺「怎么验」的派单照样送达并带警告", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "版本之子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    await 排(环境, 版本之子.对话编号, [{ 文字: "好" }, { 文字: "好" }]);

    const 发消息 = await 环境.能力("交流.发");
    const 长结果 = await 发消息({
      对方: "版本之子",
      类型: "商量",
      正文: "长".repeat(151),
      调用者: { 名字: "锤子" },
    });
    assert.equal(长结果.结果, "已送达", JSON.stringify(长结果));
    assert.match(长结果.警告 ?? "", /超长/);
    assert.match(长结果.警告 ?? "", /150/);

    const 缺结果 = await 发消息({
      对方: "版本之子",
      类型: "派单",
      现象: "现在没测",
      照哪做: "照单做",
      回一句: "回一句",
      调用者: { 名字: "锤子" },
    });
    assert.equal(缺结果.结果, "已送达", JSON.stringify(缺结果));
    assert.match(缺结果.警告 ?? "", /派单缺/);
    assert.match(缺结果.警告 ?? "", /怎么验/);

    await 等异步(
      async () => {
        const 记录 = await 读记录(环境, 版本之子.对话编号);
        return 记录.includes("怎么验：（没写）");
      },
      20000,
      "等版本之子收到缺件派单",
    );

    const 台账 = 读台账(环境);
    assert.equal(台账.filter((行) => 行.动作 === "发出").length, 2, "两条都算发出去");
    assert.equal(台账.filter((行) => 行.动作 === "退回").length, 0, "提醒不算退回");
  } finally {
    await 收(环境);
  }
});

test("3b. 开关改成「退回」：超长、缺件还是退回，不叫醒对方", async () => {
  const 环境 = await 起环境({
    板块们: ["锤子", "版本之子"],
    交流设置: { 四件事不全: "退回", 超长: "退回", 派单超条数: "退回" },
  });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    await 说一句(环境, 版本之子.对话编号, "预热", "好");
    const 记录前 = await 读记录(环境, 版本之子.对话编号);

    const 发消息 = await 环境.能力("交流.发");
    const 长结果 = await 发消息({
      对方: "版本之子",
      类型: "商量",
      正文: "长".repeat(151),
      调用者: { 名字: "锤子" },
    });
    assert.match(长结果.结果, /^已退回: .*150/);

    const 缺结果 = await 发消息({
      对方: "版本之子",
      类型: "派单",
      现象: "现在没测",
      照哪做: "照单做",
      回一句: "回一句",
      调用者: { 名字: "锤子" },
    });
    assert.match(缺结果.结果, /^已退回: .*怎么验/);

    const 记录后 = await 读记录(环境, 版本之子.对话编号);
    assert.equal(记录后, 记录前, "退回不该叫醒对方");

    const 台账 = 读台账(环境);
    assert.equal(台账.filter((行) => 行.动作 === "发出").length, 0, "退回不算发出去");
    const 退回们 = 台账.filter((行) => 行.动作 === "退回");
    assert.equal(退回们.length, 2);
    assert.ok(退回们.every((行) => typeof 行.原因 === "string" && 行.原因.length > 0));
  } finally {
    await 收(环境);
  }
});

test("4. 商量同一件事第 6 次：照发，发开会.小会，待办板只加一行", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "版本之子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    await 排(
      环境,
      版本之子.对话编号,
      Array.from({ length: 6 }, () => ({ 文字: "好" })),
    );

    const 小会 = [];
    const 取消 = 环境.装好.总线.订阅("开会.小会", (数据) => 小会.push(数据));
    try {
      const 发消息 = await 环境.能力("交流.发");
      for (let 序 = 1; 序 <= 6; 序++) {
        const 结果 = await 发消息({
          对方: "版本之子",
          类型: "商量",
          正文: `第 ${序} 次商量`,
          同一件事: "事-小会",
          调用者: { 名字: "锤子" },
        });
        assert.equal(结果.结果, "已送达");
      }
    } finally {
      取消();
    }

    assert.equal(小会.length, 1, "第 6 次应该发一次小会事件");
    assert.equal(小会[0].同一件事, "事-小会");
    assert.equal(小会[0].谁, "锤子");
    assert.equal(小会[0].给谁, "版本之子");

    const 待办 = fs.readFileSync(path.join(环境.临时.根, "共享", "待办板.md"), "utf8");
    assert.equal(
      待办.split("\n").filter((行) => 行.includes("小会：锤子和版本之子就事-小会商量超过 5 次"))
        .length,
      1,
      "同一件事只许一行",
    );

    const 台账 = 读台账(环境);
    assert.equal(台账.filter((行) => 行.动作 === "发出" && 行.类型 === "商量").length, 6);
  } finally {
    await 收(环境);
  }
});

test("5. 收到「不用回」后再回：被拒，不叫醒", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "版本之子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    await 说一句(环境, 版本之子.对话编号, "预热", "好");
    const 记录前 = await 读记录(环境, 版本之子.对话编号);

    const 发消息 = await 环境.能力("交流.发");
    const 公告 = await 发消息({
      对方: "版本之子",
      类型: "公告",
      正文: "只是通知",
      调用者: { 名字: "锤子" },
    });
    assert.equal(公告.结果, "已送达");

    const 回执 = await 发消息({
      对方: "锤子",
      类型: "回执",
      结论: "好了",
      证据: "没有",
      放在哪: "通知板",
      还差什么: "没有",
      回的是: 公告.消息编号,
      调用者: { 名字: "版本之子" },
    });
    assert.match(回执.结果, /^已退回: .*不用回/);

    const 台账 = 读台账(环境);
    assert.ok(
      台账.some((行) => 行.动作 === "退回" && 行.回的是 === 公告.消息编号),
      "退回行要写清回的是哪条",
    );
    assert.equal(
      台账.filter((行) => 行.动作 === "发出" && 行.类型 === "回执").length,
      0,
      "被拒的回执不算发出去",
    );
    assert.equal(await 读记录(环境, 版本之子.对话编号), 记录前, "被拒不该叫醒任何人");
  } finally {
    await 收(环境);
  }
});

test("6. 重送、催回执各记一行；派单同一件事超过 3 条默认只提醒", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "版本之子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    await 排(
      环境,
      版本之子.对话编号,
      Array.from({ length: 4 }, () => ({ 文字: "好" })),
    );
    await 排(环境, 锤子对话(列表).对话编号, [{ 文字: "收到" }]);

    const 发消息 = await 环境.能力("交流.发");
    const 派单 = await 发消息({
      对方: "版本之子",
      类型: "派单",
      现象: "没测",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      同一件事: "事-重送",
      调用者: { 名字: "锤子" },
    });
    assert.equal(派单.结果, "已送达");

    const 重送 = await 环境.能力("交流.重送");
    assert.equal((await 重送({ 消息编号: 派单.消息编号 })).结果, "已送达");

    const 催 = await 环境.能力("交流.催回执");
    assert.equal((await 催({ 消息编号: 派单.消息编号 })).结果, "已送达");

    const 台账 = 读台账(环境);
    const 这条 = 台账.filter((行) => 行.编号 === 派单.消息编号);
    assert.equal(
      这条.filter((行) => 行.动作 === "送达").length,
      2,
      "发出后送达一次，重送再送达一次",
    );
    assert.equal(这条.filter((行) => 行.动作 === "催").length, 1);

    const 回执 = await 发消息({
      对方: "锤子",
      类型: "回执",
      结论: "好了",
      证据: "测试过了",
      放在哪: "任务单",
      还差什么: "没有",
      回的是: 派单.消息编号,
      调用者: { 名字: "版本之子" },
    });
    assert.equal(回执.结果, "已送达");

    const 收尾 = await 发消息({
      对方: "版本之子",
      类型: "公告",
      正文: "收尾",
      同一件事: "事-重送",
      调用者: { 名字: "锤子" },
    });
    assert.equal(收尾.结果, "已送达");

    const 第四条 = await 发消息({
      对方: "版本之子",
      类型: "派单",
      现象: "再来一次",
      照哪做: "照单做",
      怎么验: "跑测试",
      回一句: "回一句",
      同一件事: "事-重送",
      调用者: { 名字: "锤子" },
    });
    assert.equal(第四条.结果, "已送达", JSON.stringify(第四条));
    assert.match(第四条.警告 ?? "", /最多 3 条/);
  } finally {
    await 收(环境);
  }
});

function 锤子对话(列表) {
  return 列表.find((项) => 项.名字 === "锤子");
}

test("7. 板块宪法改了：脑壳收到一条报备", async () => {
  const 环境 = await 起环境({ 板块们: ["脑壳", "锤子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 脑壳 = 列表.find((项) => 项.名字 === "脑壳");
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到报备" }]);

    const 说完 = [];
    const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 脑壳.对话编号) 说完.push(数据);
    });
    try {
      const 宪法路径 = path.join(环境.临时.根, "板块", "锤子", "宪法.md");
      fs.writeFileSync(宪法路径, "# 锤子宪法\n\n改了一条\n", "utf8");
      // 触发板块插件重新扫，认出宪法指纹变了。
      await (await 环境.能力("板块.列表"))({});
      await 等(() => 说完.length > 0, 20000, "等脑壳收到报备");
    } finally {
      取消();
    }

    const 台账 = 读台账(环境);
    const 报备 = 台账.find((行) => 行.动作 === "发出" && 行.类型 === "报备");
    assert.ok(报备, `应该有报备：${JSON.stringify(台账)}`);
    assert.equal(报备.谁, "锤子");
    assert.equal(报备.给谁, "脑壳");
    assert.equal(报备.要回执, false);

    const 记录 = await 读记录(环境, 脑壳.对话编号);
    assert.match(记录, /【来自 锤子 · 报备 · 编号 /);
    assert.match(记录, /我改了宪法，改前 /);
    assert.match(记录, /不用回/);
    assert.match(记录, /改前 [0-9a-f]{8}，改后 [0-9a-f]{8}/);
  } finally {
    await 收(环境);
  }
});

test("8. 体检：台账坏行、回执指向不存在的消息都要报", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生交流体检-"));
  try {
    const 台账 = path.join(根, "共享", "台账", "消息.jsonl");
    fs.mkdirSync(path.dirname(台账), { recursive: true });
    fs.writeFileSync(
      台账,
      [
        JSON.stringify({
          编号: "1",
          时间: "2026-01-01T00:00:00Z",
          动作: "发出",
          谁: "甲",
          给谁: "乙",
          类型: "派单",
          同一件事: "事-1",
          要回执: true,
        }),
        JSON.stringify({
          编号: "2",
          时间: "2026-01-01T00:01:00Z",
          动作: "回执",
          谁: "乙",
          给谁: "甲",
          类型: "回执",
          同一件事: "事-1",
          要回执: false,
          回的是: "没有这个编号",
        }),
        "{坏行",
        "",
      ].join("\n"),
      "utf8",
    );

    const 问题 = await 体检({ 根 });
    assert.ok(
      问题.some((项) => /不是合法 JSON/.test(String(项))),
      `坏行应该报：${JSON.stringify(问题)}`,
    );
    assert.ok(
      问题.some((项) => /回执指向不存在的消息/.test(String(项))),
      `回执指向不存在应该报：${JSON.stringify(问题)}`,
    );
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("7. 被退回的单不重送：台账里有退回行就不许再送一遍", async () => {
  const 环境 = await 起环境();
  try {
    const 发 = await 环境.能力("交流.发");
    const 结果 = await 发({
      对方: "锤子",
      类型: "派单",
      现象: "这块还没人干",
      照哪做: "照文档做",
      怎么验: "跑测试",
      回一句: "回一句",
      调用者: { 名字: "脑壳" },
    });
    assert.equal(结果.结果, "已送达");

    // 造一条退回记录（就像正文太长被交流挡回来那样），看重送会不会再送一遍。
    const 台账路径 = path.join(环境.临时.根, "共享", "台账", "消息.jsonl");
    fs.appendFileSync(
      台账路径,
      `${JSON.stringify({
        编号: 结果.消息编号,
        时间: new Date().toISOString(),
        动作: "退回",
        谁: "脑壳",
        给谁: "锤子",
        类型: "派单",
        原因: "正文 250 字，超过 200 字上限",
      })}\n`,
      "utf8",
    );

    const 重送 = await 环境.能力("交流.重送");
    const 再送 = await 重送({ 消息编号: 结果.消息编号 });
    assert.match(再送.结果, /^已退回/, `退回过的不许重送：${JSON.stringify(再送)}`);
    assert.match(再送.结果, /不重送/);
  } finally {
    await 收(环境);
  }
});

/** 让锤子的常驻对话关掉，再从脑壳发一条商量过去，逼交流开分身代接。 */
async function 让锤子被代接(环境, 正文 = "你那边叫得到吗") {
  const 列表 = await (await 环境.能力("板块.列表"))({});
  const 锤子 = 列表.find((项) => 项.名字 === "锤子");
  assert.ok(锤子, "锤子应该在线");
  await (await 环境.能力("发动机.关对话"))({ 对话编号: 锤子.对话编号 });
  const 发 = await 环境.能力("交流.发");
  const 结果 = await 发({
    对方: "锤子",
    类型: "商量",
    正文,
    调用者: { 名字: "脑壳" },
  });
  return { 锤子, 发, 结果 };
}

function 这条台账(环境, 编号) {
  return 读台账(环境).filter((行) => 行.编号 === 编号);
}

test("8. 叫不到本人就开分身代接：报「已代接」，台账有已代接、没有送达、没有销账", async () => {
  const 环境 = await 起环境({ 额外插件们: ["帮手", "记忆"] });
  try {
    const { 结果 } = await 让锤子被代接(环境);
    assert.equal(结果.结果, "已代接", `代接不算送达：${JSON.stringify(结果)}`);
    assert.ok(结果.代接, `报结果时要带上是谁代的：${JSON.stringify(结果)}`);

    const 行们 = 这条台账(环境, 结果.消息编号);
    const 动作们 = 行们.map((行) => 行.动作);
    assert.ok(动作们.includes("已代接"), `台账要记一行已代接：${JSON.stringify(行们)}`);
    assert.equal(动作们.includes("送达"), false, `代接不许记「送达」：${JSON.stringify(行们)}`);
    assert.equal(动作们.includes("销账"), false, `代接不许记「销账」：${JSON.stringify(行们)}`);
    const 代接行 = 行们.find((行) => 行.动作 === "已代接");
    assert.equal(代接行.分身, 结果.代接, "「已代接」那行要写分身名字");

    // 分身确实开了、带着记忆、也真收到了那条话——不是空报一句已代接。
    const 编号表 = JSON.parse(
      fs.readFileSync(path.join(环境.临时.根, "data", "插件", "帮手", "编号.json"), "utf8"),
    );
    const 分身 = 编号表.帮手.find((项) => 项.板块 === "锤子" && 项.代说 === true);
    assert.ok(分身, `该给锤子开一个代说的分身：${JSON.stringify(编号表.帮手)}`);
    assert.equal(分身.名字, 结果.代接, "报的代办人就是开出来的那个分身");
    assert.equal(分身.带记忆, true, "分身默认带记忆");

    const 开场 = fs.readFileSync(
      path.join(环境.临时.根, "data", "插件", "帮手", "开场", `${分身.名字}.md`),
      "utf8",
    );
    assert.match(开场, /【当前交接】/);
    assert.match(开场, /交接-锤子/, "分身要带锤子的 §〇 交接");
    await 等异步(
      async () =>
        Boolean(分身.记录文件) &&
        fs.existsSync(分身.记录文件) &&
        fs.readFileSync(分身.记录文件, "utf8").includes("你那边叫得到吗"),
      10000,
      "分身要把那条消息收到",
    );
  } finally {
    await 收(环境);
  }
});

test("8b. 代接之后欠账还在：我欠谁、谁欠我里这条都没消失", async () => {
  const 环境 = await 起环境({ 额外插件们: ["帮手", "记忆"] });
  try {
    const { 结果 } = await 让锤子被代接(环境);
    assert.equal(结果.结果, "已代接", `代接不算送达：${JSON.stringify(结果)}`);

    const 我欠谁 = await 环境.能力("交流.我欠谁");
    const 锤子欠的 = await 我欠谁({ 名字: "锤子" });
    assert.ok(
      锤子欠的.some((项) => 项.编号 === 结果.消息编号),
      `代接不等于送到，锤子还欠着这条：${JSON.stringify(锤子欠的)}`,
    );
    const 谁欠我 = await 环境.能力("交流.谁欠我");
    const 脑壳被欠的 = await 谁欠我({ 名字: "脑壳" });
    assert.ok(
      脑壳被欠的.some((项) => 项.编号 === 结果.消息编号),
      `代接不算销账，脑壳这里照旧欠着：${JSON.stringify(脑壳被欠的)}`,
    );

    // 看门狗只认「销账」行：这条既没销账、也没送达，所以它还会再催、再重送。
    const 动作们 = 这条台账(环境, 结果.消息编号).map((行) => 行.动作);
    assert.equal(动作们.includes("送达"), false, `代接不许记「送达」：${JSON.stringify(动作们)}`);
    assert.equal(动作们.includes("销账"), false, `代接不许销账：${JSON.stringify(动作们)}`);
  } finally {
    await 收(环境);
  }
});

test("8c. 代接不挡真回执：本人后来回了回执，照旧销账、欠账清空", async () => {
  const 环境 = await 起环境({ 额外插件们: ["帮手", "记忆"] });
  try {
    const { 发, 结果 } = await 让锤子被代接(环境);
    assert.equal(结果.结果, "已代接", `代接不算送达：${JSON.stringify(结果)}`);

    const 回执 = await 发({
      对方: "脑壳",
      类型: "回执",
      回的是: 结果.消息编号,
      正文: "干完了，看过了",
      调用者: { 名字: "锤子" },
    });
    assert.equal(回执.结果, "已送达", `本人真回了就该正常送达：${JSON.stringify(回执)}`);

    const 动作们 = 这条台账(环境, 结果.消息编号).map((行) => 行.动作);
    assert.ok(动作们.includes("销账"), `真回执到了要销账：${JSON.stringify(动作们)}`);

    const 我欠谁 = await 环境.能力("交流.我欠谁");
    const 锤子欠的 = await 我欠谁({ 名字: "锤子" });
    assert.equal(
      锤子欠的.some((项) => 项.编号 === 结果.消息编号),
      false,
      `真回执到了，欠账该清：${JSON.stringify(锤子欠的)}`,
    );
  } finally {
    await 收(环境);
  }
});

test("9. 撤：没人回的可撤、已回过回执的拒、别人不许撤；停：看门狗不再催", async () => {
  const 环境 = await 起环境({ 板块们: ["锤子", "版本之子"] });
  try {
    const 列表 = await (await 环境.能力("板块.列表"))({});
    const 版本之子 = 列表.find((项) => 项.名字 === "版本之子");
    const 锤子 = 列表.find((项) => 项.名字 === "锤子");
    // 假模型一句写长一点，光出字就够慢，能让对话咕嗒地忙上一阵。
    await 排(
      环境,
      版本之子.对话编号,
      Array.from({ length: 20 }, () => ({ 文字: "长".repeat(400) })),
    );
    await 排(环境, 锤子.对话编号, [{ 文字: "收到" }]);
    // 先让版本之子忙起来：不忙的话派单会直接开新的一轮，不进排队。
    const 看对话 = await 环境.能力("发动机.看对话");
    const 发话 = await 环境.能力("发动机.发一句话");
    await 发话({ 对话编号: 版本之子.对话编号, 文字: "先忙起来" });
    await 等异步(
      async () => (await 看对话({ 对话编号: 版本之子.对话编号 })).忙 === true,
      5000,
      "等版本之子忙起来",
    );

    const 发 = await 环境.能力("交流.发");
    const 撤 = await 环境.能力("交流.撤");
    const 停止 = await 环境.能力("交流.停止");
    const 全撤 = await 环境.能力("交流.全撤");
    const 看排队 = await 环境.能力("发动机.看排队");
    assert.ok(撤 && 停止 && 全撤, "交流.撤 / 交流.停止 / 交流.全撤 都要注册");
    assert.ok(看排队, "发动机要看得了排队");

    // 这条编号现在还在版本之子的队伍里吗（送到忙的对话会进排队）
    async function 在海(编号) {
      const 排 = await 看排队({ 对话编号: 版本之子.对话编号 });
      return [...(排?.插话 ?? []), ...(排?.排队 ?? [])].some(
        (项) => typeof 项 === "string" && 项.includes(编号),
      );
    }

    function 发派单(同一件事) {
      return 发({
        对方: "版本之子",
        类型: "派单",
        现象: "没测",
        照哪做: "照单做",
        怎么验: "跑测试",
        回一句: "回一句",
        同一件事,
        调用者: { 名字: "锤子" },
      });
    }

    // 撤一条没人回的：成。而且真从对方排队里拿掉，不只是改台账。
    const 甲 = await 发派单("事-撤甲");
    assert.equal(甲.结果, "已送达");
    assert.equal(await 在海(甲.消息编号), true, "送到忙的对话应该先进排队");
    const 撤结果 = await 撤({ 消息编号: 甲.消息编号, 调用者: { 名字: "锤子" } });
    assert.equal(撤结果.结果, "已撤回", JSON.stringify(撤结果));
    assert.equal(撤结果.从排队拿掉, 1, "要真从排队里拿掉一条");
    assert.equal(await 在海(甲.消息编号), false, "撤完排队里不许还有这条");
    const 甲行们 = 读台账(环境).filter((行) => 行.编号 === 甲.消息编号);
    assert.equal(甲行们.filter((行) => 行.动作 === "撤回").length, 1, "台账要记一行撤回");
    assert.equal(甲行们.filter((行) => 行.动作 === "销账").length, 1, "撤回要让看门狗认账");
    // 撤过的消息不在欠账里了。
    assert.equal((await (await 环境.能力("交流.谁欠我"))({ 名字: "锤子" })).length, 0);
    // 再撤一次：不重复记。
    assert.equal(
      (await 撤({ 消息编号: 甲.消息编号, 调用者: { 名字: "锤子" } })).结果,
      "已撤回",
    );
    assert.equal(
      读台账(环境).filter((行) => 行.编号 === 甲.消息编号 && 行.动作 === "撤回").length,
      1,
      "撤过的不许重复记撤回",
    );

    // 不是发起方：拒。
    const 乙 = await 发派单("事-撤乙");
    const 别人撤 = await 撤({ 消息编号: 乙.消息编号, 调用者: { 名字: "版本之子" } });
    assert.match(别人撤.结果, /^已拒绝/, JSON.stringify(别人撤));
    assert.match(别人撤.结果, /只有发起方/);
    assert.equal(
      读台账(环境).filter((行) => 行.编号 === 乙.消息编号 && 行.动作 === "撤回").length,
      0,
      "别人撤不掉",
    );

    // 已回过回执的：拒。
    const 回执 = await 发({
      对方: "锤子",
      类型: "回执",
      结论: "好了",
      证据: "测试过了",
      放在哪: "任务单",
      还差什么: "没有",
      回的是: 乙.消息编号,
      调用者: { 名字: "版本之子" },
    });
    assert.equal(回执.结果, "已送达");
    const 撤已回 = await 撤({ 消息编号: 乙.消息编号, 调用者: { 名字: "锤子" } });
    assert.match(撤已回.结果, /^已拒绝/, JSON.stringify(撤已回));
    assert.match(撤已回.结果, /回过回执/);

    // 停：消息还在，看门狗不再催。
    const 丙 = await 发派单("事-停丙");
    assert.equal(丙.结果, "已送达");
    const 停结果 = await 停止({ 消息编号: 丙.消息编号, 调用者: { 名字: "锤子" } });
    assert.equal(停结果.结果, "已停止催", JSON.stringify(停结果));
    const 丙行们 = 读台账(环境).filter((行) => 行.编号 === 丙.消息编号);
    assert.equal(丙行们.filter((行) => 行.动作 === "停止").length, 1, "台账要记一行停止");
    assert.equal(丙行们.filter((行) => 行.动作 === "销账").length, 1, "停催要让看门狗认账");
    assert.ok(
      丙行们.some((行) => 行.动作 === "发出"),
      "停不是撤：发出那条还在，消息本身还在",
    );

    // 全撤：一次把排队里的两条都撤掉，台账两条各一行撤回。
    const 丁 = await 发派单("事-全撤丁");
    const 戊 = await 发派单("事-全撤戊");
    assert.equal(丁.结果, "已送达");
    assert.equal(戊.结果, "已送达");
    assert.equal(await 在海(丁.消息编号), true);
    assert.equal(await 在海(戊.消息编号), true);

    // 权限：别的板块调 → 拒，队伍里的一条也不许动。
    const 别人全撤 = await 全撤({ 给谁: "版本之子", 调用者: { 名字: "版本之子" } });
    assert.match(别人全撤.结果, /^已拒绝/, JSON.stringify(别人全撤));
    assert.match(别人全撤.结果, /只有主人和发单的板块能全撤/);
    assert.equal(await 在海(丁.消息编号), true, "被拒了不许偷偷撤掉");

    // 主人 → 能撤
    const 主人全撤 = await 全撤({ 给谁: "版本之子", 调用者: { 名字: "主人" } });
    assert.equal(主人全撤.结果, "已全部撤掉", JSON.stringify(主人全撤));
    assert.ok(主人全撤.撤回.includes(丁.消息编号), JSON.stringify(主人全撤));
    assert.ok(主人全撤.撤回.includes(戊.消息编号), JSON.stringify(主人全撤));
    assert.equal(await 在海(丁.消息编号), false, "全撤完排队里不许还有");
    assert.equal(await 在海(戊.消息编号), false, "全撤完排队里不许还有");
    for (const 条 of [丁, 戊]) {
      assert.equal(
        读台账(环境).filter((行) => 行.编号 === 条.消息编号 && 行.动作 === "撤回").length,
        1,
        `全撤的 ${条.消息编号} 要记一行撤回`,
      );
    }

    // 已回过回执、但还压在对方队列里的：全撤也要能撤。
    const 己 = await 发派单("事-已回还排队");
    assert.equal(己.结果, "已送达");
    const 回己 = await 发({
      对方: "锤子",
      类型: "回执",
      结论: "干完了",
      证据: "没测",
      放在哪: "无",
      还差什么: "没有",
      回的是: 己.消息编号,
      调用者: { 名字: "版本之子" },
    });
    assert.equal(回己.结果, "已送达");
    assert.equal(await 在海(己.消息编号), true, "回执不该把队列里的消息带走");
    const 撤已回排队 = await 全撤({ 给谁: "版本之子", 调用者: { 名字: "主人" } });
    assert.equal(撤已回排队.结果, "已全部撤掉", JSON.stringify(撤已回排队));
    assert.ok(
      撤已回排队.撤回.includes(己.消息编号),
      `回过回执但还在排队的也要撤掉：${JSON.stringify(撤已回排队)}`,
    );
    assert.equal(await 在海(己.消息编号), false, "回过回执但还在排队的，全撤要清掉");

    // 没有可撤的：不报错。
    const 空撤 = await 全撤({ 给谁: "版本之子", 调用者: { 名字: "主人" } });
    assert.equal(空撤.结果, "已全部撤掉");
    assert.deepEqual(空撤.撤回, []);

    // 拿真台账喂看门狗：超时很久也不许再催这条。
    const 台账 = 读台账(环境);
    const 计划 = 列动作({
      台账行们: 台账,
      事件行们: [],
      动作行们: [],
      快照行们: [],
      设置: { 回执超时分钟: 30, 重送最多次: 0, 空转一小时轮数: 999, 连续失败停: 99 },
      现在: new Date(Date.now() + 10 * 60 * 60 * 1000),
      上次扫描: null,
    }).计划;
    const 催的 = 计划.filter((项) => 项.类型 === "催回执");
    assert.equal(
      催的.some((项) => 项.消息编号 === 丙.消息编号),
      false,
      `停过的单不该再催：${JSON.stringify(计划)}`,
    );
    assert.equal(
      催的.some((项) => 项.消息编号 === 甲.消息编号),
      false,
      `撤过的单不该再催：${JSON.stringify(计划)}`,
    );
  } finally {
    await 收(环境);
  }
});

// ===== 任务 0018：欠回执提醒（板块/复盘/任务/交流欠账提醒-验收标准.md 五条 + 补充判据）=====
// 铁律：条数一律现调 交流.我欠谁 拿，不手写；只看关键字在不在。

const 提醒标 = /还欠 (\d+) 条回执/;

/** 拿返回里的「还欠 N 条回执」条数；没有这句就 null。 */
function 取提醒条数(结果) {
  const 匹配 = 提醒标.exec(String(结果?.警告 ?? ""));
  return 匹配 ? Number(匹配[1]) : null;
}

/** 替日期只给测试用：环境变量 叹生_今天。返回还原函数。 */
function 替日期(日期) {
  const 旧 = process.env.叹生_今天;
  process.env.叹生_今天 = 日期;
  return () => {
    if (旧 === undefined) delete process.env.叹生_今天;
    else process.env.叹生_今天 = 旧;
  };
}

/**
 * 造 2 条「版本之子欠锤子回执」：版本之子发两条要回执的给锤子，锤子不回。
 * 默认用商量；要「发的人自己也在欠账里」又不想撞上「一天一次」时传 派单（派单不提醒、不记账）。
 */
async function 造两条欠账(环境, 类型 = "商量") {
  const 发 = await 环境.能力("交流.发");
  const 编号们 = [];
  for (const 序 of [1, 2]) {
    const 派单件 = {
      对方: "锤子",
      类型: "派单",
      现象: `第 ${序} 条，等你说句话`,
      照哪做: "照技能里备份怎么验",
      怎么验: "跑一遍看到全部通过",
      回一句: "做完回一句",
      调用者: { 名字: "版本之子" },
    };
    const 结果 = await 发(
      类型 === "派单"
        ? 派单件
        : {
            对方: "锤子",
            类型: "商量",
            正文: `第 ${序} 条，等你说句话`,
            调用者: { 名字: "版本之子" },
          },
    );
    assert.equal(结果.结果, "已送达", `造欠账的第 ${序} 条要送达：${JSON.stringify(结果)}`);
    编号们.push(结果.消息编号);
  }
  return 编号们;
}

async function 锤子欠谁(环境) {
  const 我欠谁 = await 环境.能力("交流.我欠谁");
  return 我欠谁({ 名字: "锤子" });
}

async function 锤子发公告(环境, 正文 = "通知一下进度") {
  const 发 = await 环境.能力("交流.发");
  return 发({ 对方: "版本之子", 类型: "公告", 正文, 调用者: { 名字: "锤子" } });
}

test("欠账提醒 1：欠账条数对得上，且列出编号、编号在前欠主在后", async () => {
  const 环境 = await 起环境();
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 欠 = await 锤子欠谁(环境);
    assert.equal(欠.length, 2, `锤子该欠 2 条，实际：${JSON.stringify(欠)}`);

    const 公告 = await 锤子发公告(环境);
    assert.equal(公告.结果, "已送达");
    const 条数 = 取提醒条数(公告);
    assert.equal(条数, 欠.length, `提醒条数要等于现调 我欠谁 的条数：${JSON.stringify(公告)}`);
    for (const 项 of 欠) {
      assert.ok(
        公告.警告.includes(项.编号),
        `警告里要列出编号 ${项.编号}：${公告.警告}`,
      );
      assert.ok(
        公告.警告.includes(`${项.编号}（版本之子）`),
        `编号在前、欠主在后：${公告.警告}`,
      );
    }
    assert.match(公告.警告, /该用回执回/);
    assert.match(公告.警告, /不认这条请让对方停止/);
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 2：等式断言——把 我欠谁 那行筛选改坏，提醒条数跟着变", async () => {
  // 先在不改坏的副本上量一次真实的条数。
  let 正常条数 = null;
  {
    const 环境 = await 起环境();
    const 还原日期 = 替日期("2026-11-08");
    try {
      await 造两条欠账(环境, "派单");
      const 发 = await 环境.能力("交流.发");
      // 锤子也发出去一条要回执的，让「按名字筛选」和「不筛选」数出来的不一样。
      // 用派单：派单不提醒，不会先把公告那条「今天已提醒」占掉。
      await 发({
        对方: "版本之子",
        类型: "派单",
        现象: "备份该跑了",
        照哪做: "照技能里备份怎么验",
        怎么验: "跑一遍看到全部通过",
        回一句: "做完回一句",
        调用者: { 名字: "锤子" },
      });
      const 欠 = await 锤子欠谁(环境);
      assert.equal(欠.length, 2, `锤子该欠 2 条：${JSON.stringify(欠)}`);
      const 公告 = await 锤子发公告(环境);
      正常条数 = 取提醒条数(公告);
      assert.equal(正常条数, 欠.length, `提醒条数要等于 我欠谁：${JSON.stringify(公告)}`);
      assert.equal(正常条数, 2);
    } finally {
      还原日期();
      await 收(环境);
    }
  }

  // 再在改坏的副本上量一次：筛选那行去掉后，提醒必须跟着变。
  const 环境 = await 起环境({
    改交流文件(交流目录) {
      const 文件 = path.join(交流目录, "台账.mjs");
      const 原 = fs.readFileSync(文件, "utf8");
      const 坏 = 原.replace(
        "    if (项.字段[方向] !== 名字) continue;",
        "    if (项.字段[方向] !== 名字 && false) continue;",
      );
      assert.notEqual(坏, 原, "得真改到那行筛选上，没匹配到就说明台账.mjs 变了");
      fs.writeFileSync(文件, 坏, "utf8");
    },
  });
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境, "派单");
    const 发 = await 环境.能力("交流.发");
    await 发({
      对方: "版本之子",
      类型: "派单",
      现象: "备份该跑了",
      照哪做: "照技能里备份怎么验",
      怎么验: "跑一遍看到全部通过",
      回一句: "做完回一句",
      调用者: { 名字: "锤子" },
    });
    const 欠 = await 锤子欠谁(环境);
    const 公告 = await 锤子发公告(环境);
    const 坏条数 = 取提醒条数(公告);
    assert.equal(坏条数, 欠.length, `改坏之后提醒也得跟 我欠谁 一致：${JSON.stringify(公告)}`);
    assert.notEqual(
      坏条数,
      正常条数,
      `筛选被改坏后提醒条数必须跟着变（正常 ${正常条数}，改坏 ${坏条数}）；没变说明还有第二处算法`,
    );
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 3：同一天连发三条公告，只有第一条带这句", async () => {
  const 环境 = await 起环境();
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 第一条 = await 锤子发公告(环境, "第一条公告");
    assert.ok(取提醒条数(第一条) > 0, `第一条要带提醒：${JSON.stringify(第一条)}`);
    for (const 序 of [2, 3]) {
      const 结果 = await 锤子发公告(环境, `第 ${序} 条公告`);
      assert.equal(结果.结果, "已送达");
      assert.equal(取提醒条数(结果), null, `同一天第 ${序} 条不许再提醒：${JSON.stringify(结果)}`);
    }
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 4：销一条少一条，全销后连「欠」字都不出现", async () => {
  const 环境 = await 起环境();
  let 还原日期 = 替日期("2026-11-08");
  try {
    const 编号们 = await 造两条欠账(环境);
    const 第一条 = await 锤子发公告(环境, "先把账报给你");
    assert.equal(取提醒条数(第一条), 2, `一开始该报 2 条：${JSON.stringify(第一条)}`);

    // 锤子回一条回执，销掉一条账。
    const 发 = await 环境.能力("交流.发");
    const 回执 = await 发({
      对方: "版本之子",
      类型: "回执",
      结论: "看见了",
      证据: "我看了那条商量",
      放在哪: "共享/通知板.md",
      还差什么: "没有",
      回的是: 编号们[0],
      调用者: { 名字: "锤子" },
    });
    assert.equal(回执.结果, "已送达");
    const 剩 = await 锤子欠谁(环境);
    assert.equal(剩.length, 1, `销一条后该剩 1 条：${JSON.stringify(剩)}`);

    // 换一天再发，免得撞上「一天一次」。
    还原日期();
    还原日期 = 替日期("2026-11-09");
    const 第二条 = await 锤子发公告(环境, "再报一次账");
    assert.equal(
      取提醒条数(第二条),
      剩.length,
      `销一条后提醒要少 1（现调我欠谁 ${剩.length}）：${JSON.stringify(第二条)}`,
    );

    // 销掉最后一条。
    const 回执2 = await 发({
      对方: "版本之子",
      类型: "回执",
      结论: "也看见了",
      证据: "我看了另一条",
      放在哪: "共享/通知板.md",
      还差什么: "没有",
      回的是: 编号们[1],
      调用者: { 名字: "锤子" },
    });
    assert.equal(回执2.结果, "已送达");
    assert.equal((await 锤子欠谁(环境)).length, 0);

    还原日期();
    还原日期 = 替日期("2026-11-10");
    const 第三条 = await 锤子发公告(环境, "账清了再说一句");
    assert.equal(
      /欠/.test(JSON.stringify(第三条)),
      false,
      `全销后连「欠」字都不许出现：${JSON.stringify(第三条)}`,
    );
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 5：欠着账时发派单和回执，两者都不带这句", async () => {
  const 环境 = await 起环境();
  const 还原日期 = 替日期("2026-11-08");
  try {
    const 编号们 = await 造两条欠账(环境);
    const 发 = await 环境.能力("交流.发");
    assert.equal((await 锤子欠谁(环境)).length, 2);

    const 派单 = await 发({
      对方: "版本之子",
      类型: "派单",
      现象: "备份该跑了",
      照哪做: "照技能里的备份怎么验",
      怎么验: "跑一遍看到全部通过",
      回一句: "做完回一句",
      调用者: { 名字: "锤子" },
    });
    assert.equal(派单.结果, "已送达", JSON.stringify(派单));
    assert.equal(取提醒条数(派单), null, `派单不许带提醒：${JSON.stringify(派单)}`);
    assert.equal(/还欠/.test(JSON.stringify(派单)), false, `派单里不该有这句：${JSON.stringify(派单)}`);

    const 回执 = await 发({
      对方: "版本之子",
      类型: "回执",
      结论: "看见了",
      证据: "我看了那条商量",
      放在哪: "共享/通知板.md",
      还差什么: "没有",
      回的是: 编号们[0],
      调用者: { 名字: "锤子" },
    });
    assert.equal(回执.结果, "已送达");
    assert.equal(取提醒条数(回执), null, `回执不许带提醒：${JSON.stringify(回执)}`);
    assert.equal(/还欠/.test(JSON.stringify(回执)), false, `回执里不该有这句：${JSON.stringify(回执)}`);
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 6：没送达的那次不许记账——超长退回后，当天正常公告仍要提醒", async () => {
  const 环境 = await 起环境({ 交流设置: { 超长: "退回" } });
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);

    const 发 = await 环境.能力("交流.发");
    const 长公告 = await 发({
      对方: "版本之子",
      类型: "公告",
      正文: "长".repeat(201),
      调用者: { 名字: "锤子" },
    });
    assert.match(String(长公告.结果), /^已退回/, `超长公告该退回：${JSON.stringify(长公告)}`);

    const 正常 = await 锤子发公告(环境, "退回之后发一条正常的");
    assert.equal(正常.结果, "已送达");
    const 条数 = 取提醒条数(正常);
    assert.equal(条数, (await 锤子欠谁(环境)).length, `失败那次不许记账：${JSON.stringify(正常)}`);
    assert.ok(条数 > 0, `退回一次之后这句仍要出现：${JSON.stringify(正常)}`);
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 7：这句只在 警告 里，不进正文、不进别的字段、不落盘进正文", async () => {
  const 环境 = await 起环境();
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 公告 = await 锤子发公告(环境, "只报账的通知");
    assert.ok(取提醒条数(公告) > 0, `这条该带提醒：${JSON.stringify(公告)}`);

    for (const [键, 值] of Object.entries(公告)) {
      if (键 === "警告") continue;
      assert.equal(
        /还欠/.test(String(值 ?? "")),
        false,
        `「警告」之外的字段 ${键} 里不许有这句：${JSON.stringify(公告)}`,
      );
    }

    const 通知板 = fs.readFileSync(path.join(环境.临时.根, "共享", "通知板.md"), "utf8");
    assert.equal(/还欠/.test(通知板), false, `通知板正文里不许有这句：${通知板}`);

    const 消息库 = path.join(环境.临时.根, "data", "插件", "交流", "消息.jsonl");
    assert.equal(
      /还欠/.test(fs.readFileSync(消息库, "utf8")),
      false,
      "消息库里不许有这句",
    );
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 8：状态落盘，进程重启后仍算今天提醒过", async () => {
  const 环境 = await 起环境();
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 第一条 = await 锤子发公告(环境, "第一次报账");
    assert.ok(取提醒条数(第一条) > 0, JSON.stringify(第一条));

    // 直接读落盘的状态：编号 → 2026-11-08。
    const 状态文件 = path.join(环境.临时.根, "data", "插件", "交流", "欠账提醒.json");
    const 状态 = JSON.parse(fs.readFileSync(状态文件, "utf8"));
    const 欠 = await 锤子欠谁(环境);
    for (const 项 of 欠) assert.equal(状态[项.编号], "2026-11-08", `编号 ${项.编号} 该记成今天`);

    // 把状态文件删掉（等于状态没落盘 / 只放在内存里）：同一天再发，这句必须再出现。
    fs.rmSync(状态文件, { force: true });
    const 再发 = await 锤子发公告(环境, "状态文件没了再报一次");
    assert.ok(
      取提醒条数(再发) > 0,
      `提醒只认盘上的状态文件，删掉就该再提醒：${JSON.stringify(再发)}`,
    );

    // 重新装一遍交流插件（等于进程重启）：内存没了，状态还在盘上。
    const 再装 = await 环境.能力("交流.发");
    assert.ok(typeof 再装 === "function");
    await 环境.装好.注册表.关全部();
    const 装好2 = await 装插件({
      根: 环境.临时.根,
      配置: 环境.临时.配置,
      插件目录: path.join(环境.临时.根, "插件"),
    });
    try {
      const 发2 = await 装好2.注册表.取能力("交流.发");
      const 第二条 = await 发2({
        对方: "版本之子",
        类型: "公告",
        正文: "重启之后再报一次",
        调用者: { 名字: "锤子" },
      });
      assert.equal(第二条.结果, "已送达", JSON.stringify(第二条));
      assert.equal(
        取提醒条数(第二条),
        null,
        `重启后同一个编号不许再提醒（状态得落盘）：${JSON.stringify(第二条)}`,
      );
    } finally {
      await 装好2.注册表.关全部();
      装好2.还原根();
    }
  } finally {
    还原日期();
    await 收(环境);
  }
});

// ===== 欠账提醒改成配置项（开 / 最多列几条 / 几天一次）=====
// 铁律：条数一律现调 交流.我欠谁 拿，不手写；只认「还欠 N 条回执」那句。

/** 取出「还欠 N 条回执：……，该用回执回」这一段；没有就 null。 */
function 取提醒段(结果) {
  const 匹配 = /还欠 \d+ 条回执：[^；]*/.exec(String(结果?.警告 ?? ""));
  return 匹配 ? 匹配[0] : null;
}

/** 那句里列了几个编号（按「、」分）。 */
function 列了几条(结果) {
  const 段 = 取提醒段(结果);
  return 段 ? 段.split("、").length : 0;
}

test("欠账提醒 9：最多列几条配 1 只列 1 条并写「等 1 条」，配回 2 列 2 条", async () => {
  const 只列一条 = await 起环境({ 交流设置: { 欠账提醒: { 开: true, 最多列几条: 1, 几天一次: 1 } } });
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(只列一条);
    assert.equal((await 锤子欠谁(只列一条)).length, 2, "锤子该欠 2 条");
    const 公告 = await 锤子发公告(只列一条);
    assert.equal(公告.结果, "已送达");
    assert.ok(取提醒条数(公告) > 0, `该带提醒：${JSON.stringify(公告)}`);
    assert.equal(列了几条(公告), 1, `最多列几条=1 只许列 1 条：${取提醒段(公告)}`);
    assert.match(取提醒段(公告), /等 1 条/, `多出来的要写「等 1 条」：${取提醒段(公告)}`);
  } finally {
    还原日期();
    await 收(只列一条);
  }

  const 列两条 = await 起环境({ 交流设置: { 欠账提醒: { 开: true, 最多列几条: 2, 几天一次: 1 } } });
  const 还原日期2 = 替日期("2026-11-08");
  try {
    await 造两条欠账(列两条);
    const 公告 = await 锤子发公告(列两条);
    assert.equal(列了几条(公告), 2, `最多列几条=2 该列 2 条：${取提醒段(公告)}`);
    assert.equal(/等 \d+ 条/.test(取提醒段(公告)), false, `没多出来的不许写「等 N 条」：${取提醒段(公告)}`);
  } finally {
    还原日期2();
    await 收(列两条);
  }
});

test("欠账提醒 10：开设成 false，有欠账也完全不提醒", async () => {
  const 环境 = await 起环境({ 交流设置: { 欠账提醒: { 开: false, 最多列几条: 2, 几天一次: 1 } } });
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    assert.equal((await 锤子欠谁(环境)).length, 2, "账是真的欠着");
    for (const 正文 of ["关掉之后第一条", "关掉之后第二条"]) {
      const 公告 = await 锤子发公告(环境, 正文);
      assert.equal(公告.结果, "已送达");
      assert.equal(取提醒条数(公告), null, `开=false 不许提醒：${JSON.stringify(公告)}`);
      assert.equal(/还欠/.test(JSON.stringify(公告)), false, `开=false 不许有这句：${JSON.stringify(公告)}`);
    }
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 11：几天一次配 2，第二天不提醒、第三天提醒", async () => {
  const 环境 = await 起环境({ 交流设置: { 欠账提醒: { 开: true, 最多列几条: 2, 几天一次: 2 } } });
  let 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 第一天 = await 锤子发公告(环境, "第一天的账");
    assert.ok(取提醒条数(第一天) > 0, `第一次该提醒：${JSON.stringify(第一天)}`);

    还原日期();
    还原日期 = 替日期("2026-11-09");
    const 第二天 = await 锤子发公告(环境, "第二天的账");
    assert.equal(
      取提醒条数(第二天),
      null,
      `几天一次=2，隔一天不许提醒：${JSON.stringify(第二天)}`,
    );

    还原日期();
    还原日期 = 替日期("2026-11-10");
    const 第三天 = await 锤子发公告(环境, "第三天的账");
    assert.ok(
      取提醒条数(第三天) > 0,
      `几天一次=2，隔两天该提醒：${JSON.stringify(第三天)}`,
    );
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 12：能红——把「最多列几条」读回写死的 2，第 9 条必须红", async () => {
  const 环境 = await 起环境({
    交流设置: { 欠账提醒: { 开: true, 最多列几条: 1, 几天一次: 1 } },
    改交流文件(交流目录) {
      const 文件 = path.join(交流目录, "index.js");
      const 原 = fs.readFileSync(文件, "utf8");
      const 坏 = 原.replace(".slice(0, 选项.最多列几条)", ".slice(0, 2)");
      assert.notEqual(坏, 原, "得真改到「最多列几条」那一行，没匹配到就说明接线变了");
      fs.writeFileSync(文件, 坏, "utf8");
    },
  });
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 公告 = await 锤子发公告(环境, "改坏之后的公告");
    assert.equal(
      列了几条(公告),
      2,
      `读回写死的 2 之后就该列 2 条（这样第 9 条才会红）：${取提醒段(公告)}`,
    );
    assert.equal(/等 \d+ 条/.test(取提醒段(公告)), false, `写死 2 时不该有「等 N 条」：${取提醒段(公告)}`);
  } finally {
    还原日期();
    await 收(环境);
  }
});

test("欠账提醒 13：配置坏值（负数、字符串、缺项）退回默认，不报错", async () => {
  const 环境 = await 起环境({
    交流设置: { 欠账提醒: { 最多列几条: -1, 几天一次: "两天" } },
  });
  const 还原日期 = 替日期("2026-11-08");
  try {
    await 造两条欠账(环境);
    const 公告 = await 锤子发公告(环境, "坏配置也要照常");
    assert.equal(公告.结果, "已送达", `坏配置不许把发送弄挂：${JSON.stringify(公告)}`);
    assert.equal(列了几条(公告), 2, `坏值退回默认 2，该列 2 条：${取提醒段(公告)}`);
  } finally {
    还原日期();
    await 收(环境);
  }
});
