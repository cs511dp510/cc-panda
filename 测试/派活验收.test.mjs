// 06b 验收：派活、三档验收、合并队列、后台审核退回、测试退出码。
// 全部用临时目录里的临时 git 仓库；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根, 复制插件, 等, 等异步, 装插件, 造临时根 } from "./工具.mjs";
import { 建派活, 猜范围 } from "../插件/派活/核心.mjs";
import {
  默认设置,
  验证分支,
  合设置,
  解析仓库,
  读派活范围,
  算判档,
  建验收,
  取不合,
  判审核回答,
} from "../插件/验收/核心.mjs";

const 默认插件们 = ["发动机", "身份", "板块", "共享层", "交流", "记忆", "派活", "验收"];
const 七样基础工具 = ["read", "write", "edit", "bash", "grep", "find", "ls"];

function 造板块(根, 名字, { 专属插件 = [] } = {}) {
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
        工具: 七样基础工具,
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

function 验收设置(覆盖 = {}) {
  return {
    小档最多行: 50,
    小档最多文件: 3,
    相关测试命令: ["node", "相关测试.mjs"],
    // 副本里只跑相关测试；合完在主目录跑全量（默认是 bin/test，临时仓库里没有它，换成同一份假测试）。
    合后全量命令: ["node", "相关测试.mjs"],
    审核模型: { 提供方: "假", 型号: "假" },
    默认验收板块: "脑壳",
    默认干活板块: "锤子",
    等回执毫秒: 20000,
    等审核毫秒: 20000,
    审核准备毫秒: 300,
    测试超时毫秒: 60000,
    审核开关: true,
    审核最多字: 4000,
    ...覆盖,
  };
}

async function 起环境({ 验收 = {}, 板块们 = ["脑壳", "锤子"] } = {}) {
  const 临时 = await 造临时根({
    额外配置: {
      验收: 验收设置(验收),
      派活: { 默认工具: "假" },
    },
  });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of 板块们) 造板块(临时.根, 名字, { 专属插件: 名字 === "锤子" ? ["派活"] : [] });
  for (const 名字 of 默认插件们) 复制插件(临时.根, 名字);

  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`有插件没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }

  const 环境 = { 临时, 装好, 能力: (名) => 装好.注册表.取能力(名) };
  await 等(async () => (await (await 环境.能力("板块.列表"))({})).length >= 板块们.length, 10000, "等板块起来");
  await 等异步(
    async () => {
      const 列 = await (await 环境.能力("板块.列表"))({});
      const 锤子 = 列.find((项) => 项.名字 === "锤子");
      if (!锤子) return false;
      const 看 = await 环境.能力("发动机.看对话");
      const 信息 = await 看({ 对话编号: 锤子.对话编号 });
      return Array.isArray(信息?.工具) && 信息.工具.includes("派活");
    },
    10000,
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

function 跑git(目录, 参数) {
  return spawnSync("git", ["-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
  });
}

function 造目标仓库(环境, { 相关测试参数 = "过" } = {}) {
  const 仓库 = path.join(环境.临时.根, "目标仓库");
  fs.mkdirSync(仓库, { recursive: true });
  const 初始化 = spawnSync("git", ["init", "-b", "main", 仓库], {
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(初始化.status, 0, `git init 应该成功：${初始化.stderr}`);

  const 写 = (相对, 内容) => {
    const 位置 = path.join(仓库, 相对);
    fs.mkdirSync(path.dirname(位置), { recursive: true });
    fs.writeFileSync(位置, 内容, "utf8");
  };

  const 自检 = (名字) =>
    [
      'const fs = require("node:fs");',
      "const 标记 = process.env.TANSHENG_验收记录;",
      'const 坏 = process.argv.includes("--坏样本");',
      "if (标记) fs.appendFileSync(标记, `自检:${__filename}:${坏 ? \"坏\" : \"正常\"}\\n`);",
      "process.exit(坏 ? 1 : 0);",
      "",
    ].join("\n");

  写(".gitignore", ".副本/\n");
  写("说明.txt", "初始内容\n");
  写("相关测试.mjs", [
    'import fs from "node:fs";',
    "const 标记 = process.env.TANSHENG_验收记录;",
    'const 参数 = process.argv.includes("不过") ? "不过" : "过";',
    "if (标记) fs.appendFileSync(标记, `相关测试:${参数}\\n`);",
    'process.exit(参数 === "不过" ? 1 : 0);',
    "",
  ].join("\n"));

  for (const [名字, 类型] of [
    ["专属件", "专属"],
    ["公共件", "公共"],
    ["底座件", "底座"],
  ]) {
    写(`插件/${名字}/plugin.json`, JSON.stringify({ 名字, 类型, 版本: "0.1.0" }));
    写(`插件/${名字}/README.md`, `# ${名字}\n`);
    写(`插件/${名字}/实现.txt`, "初始\n");
    写(`插件/${名字}/selftest.js`, 自检(名字));
  }

  跑git(仓库, ["add", "--", "."]);
  const 提交 = 跑git(仓库, [
    "-c",
    "user.name=叹生测试",
    "-c",
    "user.email=测试@example.invalid",
    "commit",
    "-m",
    "初始",
  ]);
  assert.equal(提交.status, 0, `初始提交应该成功：${提交.stderr}`);

  return { 仓库, 相关测试参数 };
}

/** 只起派活核心，不装整套插件：三条检查都在核心里，这样跑得快。 */
async function 起轻派活() {
  const 临时 = await 造临时根({ 额外配置: { 派活: { 默认工具: "假" } } });
  const 事件们 = [];
  const 派活 = 建派活({
    根: 临时.根,
    插件目录: path.join(项目根, "插件", "派活"),
    配置: { 派活: { 默认工具: "假" } },
    发事件: (名, 数据) => {
      事件们.push({ 名, 数据 });
    },
  });
  const 仓库 = 造目标仓库({ 临时 }).仓库;
  return { 临时, 派活, 事件们, 仓库 };
}

/** 收掉一个副本和它的分支，模拟人工清理，好让同一个名字再试一次。 */
function 收掉副本(仓库, 名字) {
  const 副本 = path.join(仓库, ".副本", 名字);
  const 收 = 跑git(仓库, ["worktree", "remove", "--force", 副本]);
  if (收.status !== 0) {
    fs.rmSync(副本, { recursive: true, force: true });
    跑git(仓库, ["worktree", "prune"]);
  }
  跑git(仓库, ["branch", "-D", `派活/${名字}`]);
}

function 数出现(文本, 子串) {
  return String(文本 ?? "").split(子串).length - 1;
}

function 造分支(仓库, 名字, 文件们) {
  const 切 = 跑git(仓库, ["checkout", "-b", 名字, "main"]);
  assert.equal(切.status, 0, `切分支应该成功：${切.stderr}`);
  for (const [相对, 内容] of Object.entries(文件们)) {
    const 位置 = path.join(仓库, 相对);
    fs.mkdirSync(path.dirname(位置), { recursive: true });
    fs.writeFileSync(位置, 内容, "utf8");
  }
  跑git(仓库, ["add", "--", "."]);
  const 提交 = 跑git(仓库, [
    "-c",
    "user.name=叹生测试",
    "-c",
    "user.email=测试@example.invalid",
    "commit",
    "-m",
    `分支 ${名字}`,
  ]);
  assert.equal(提交.status, 0, `分支提交应该成功：${提交.stderr}`);
  const 回 = 跑git(仓库, ["checkout", "main"]);
  assert.equal(回.status, 0, `切回 main 应该成功：${回.stderr}`);
  return 名字;
}

async function 派(环境, 参数) {
  const 派活 = await 环境.能力("派活.派");
  return 派活({ 工具: "假", 调用者: { 名字: "锤子" }, ...参数 });
}

function 读验收台账(环境) {
  const 文件 = path.join(环境.临时.根, "共享", "台账", "验收.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 读消息台账(环境) {
  const 文件 = path.join(环境.临时.根, "共享", "台账", "消息.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

async function 等验收(环境, 条件, 毫秒 = 30000, 说明 = "等验收结果") {
  await 等异步(() => 条件(读验收台账(环境)), 毫秒, 说明);
}

function 等事件(环境, 名, 判断, 毫秒 = 30000) {
  return new Promise((解决, 拒绝) => {
    let 定时;
    let 取消;
    let 结束 = false;
    const 收工 = (函数, 值) => {
      if (结束) return;
      结束 = true;
      clearTimeout(定时);
      try {
        取消?.();
      } catch {
        // 取消订阅失败不影响结果。
      }
      函数(值);
    };
    try {
      取消 = 环境.装好.总线.订阅(名, (数据) => {
        try {
          if (判断(数据)) 收工(解决, 数据);
        } catch {
          // 判断出错不算匹配。
        }
      });
    } catch (错误) {
      收工(拒绝, 错误);
    }
    定时 = setTimeout(() => 收工(拒绝, new Error(`等「${名}」超时`)), 毫秒);
  });
}

async function 排(环境, 对话编号, 回答们) {
  const 排回答 = await 环境.能力("发动机.假模型.排回答");
  await 排回答({ 对话编号, 回答: 回答们 });
}

function 自动审过(环境, 文字 = "通过：没问题") {
  return 环境.装好.总线.订阅("验收.审核开始", (数据) => {
    void (async () => {
      await 排(环境, 数据.对话编号, [{ 文字 }]);
    })().catch(() => {});
  });
}

async function 找对话(环境, 名字) {
  const 列 = await (await 环境.能力("板块.列表"))({});
  const 项 = 列.find((一条) => 一条.名字 === 名字);
  assert.ok(项, `应该有板块「${名字}」：${JSON.stringify(列)}`);
  return 项;
}

test("1. 锤子调派活工具：马上返回，副本里有提交，干完自动判小档、跑测试、合进主分支", async () => {
  const 环境 = await 起环境();
  const 标记 = path.join(环境.临时.根, "验收标记.log");
  process.env.TANSHENG_验收记录 = 标记;
  const 取消审核 = 自动审过(环境);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    const 锤子 = await 找对话(环境, "锤子");

    await 排(环境, 锤子.对话编号, [
      {
        工具: "派活",
        参数: { 仓库, 名字: "小活", 提示: "改 说明.txt：改好了", 工具: "假" },
      },
      { 文字: "派完了" },
    ]);

    const 说完 = [];
    const 取消说完 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
      if (数据.对话编号 === 锤子.对话编号) 说完.push(数据);
    });
    try {
      const 开始 = Date.now();
      const 发 = await 环境.能力("发动机.发一句话");
      await 发({ 对话编号: 锤子.对话编号, 文字: "开始干活" });
      await 等(() => 说完.length > 0, 20000, "等锤子派完活");
      const 用时 = Date.now() - 开始;
      assert.ok(用时 < 5000, `派活应该马上返回，实际用了 ${用时} 毫秒`);
      assert.equal(说完[0].回复, "派完了");
    } finally {
      取消说完();
    }

    const 副本 = path.join(仓库, ".副本", "小活");
    assert.ok(fs.existsSync(副本), "副本应该建出来");
    await 等(
      () => {
        const 数 = 跑git(副本, ["rev-list", "--count", "HEAD"]);
        return 数.status === 0 && Number(String(数.stdout).trim()) >= 2;
      },
      10000,
      "等假派活在副本里提交",
    );
    assert.ok(fs.existsSync(path.join(副本, "说明.txt")), "假派活应该在副本里改文件");
    const 提交数 = 跑git(副本, ["rev-list", "--count", "HEAD"]);
    assert.equal(Number(提交数.stdout.trim()), 2, "副本里应该多一个提交");

    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/小活" && 行.结果 === "已合"),
      30000,
      "等小档自动合",
    );
    const 合并行 = 读验收台账(环境).find((行) => 行.分支 === "派活/小活" && 行.结果 === "已合");
    assert.equal(合并行.档, "小");
    assert.ok(合并行.合并提交, "台账里要有合并提交");
    assert.equal(fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"), "改好了\n");

    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/小活" && 行.结果 === "审核通过"),
      30000,
      "等后台审完",
    );
    // 改的是 说明.txt（挑不出对应测试）：副本里不跑，台账里写清「没找到对应测试，按没测处理」。
    const 小行 = 读验收台账(环境).find((行) => 行.分支 === "派活/小活" && 行.结果 === "已合");
    assert.equal(小行.相关测试?.结果, "没找到对应测试，按没测处理", `台账要写清没找到测试：${JSON.stringify(小行)}`);
    assert.equal(小行.合后全量, "通过", "合后全量要在主目录跑过并且写进台账");
  } finally {
    取消审核();
    delete process.env.TANSHENG_验收记录;
    await 收(环境);
  }
});

test("2. 80 行改动判中档：跑了插件自检和相关测试才合", async () => {
  const 环境 = await 起环境();
  const 标记 = path.join(环境.临时.根, "验收标记.log");
  process.env.TANSHENG_验收记录 = 标记;
  const 取消审核 = 自动审过(环境);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    const 八十行 = Array.from({ length: 80 }, (_, 序) => `第 ${序 + 1} 行`).join("\n");
    await 派(环境, {
      仓库,
      名字: "中活",
      提示: `改 插件/专属件/实现.txt：${八十行}`,
    });

    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/中活" && 行.结果 === "已合"),
      30000,
      "等中档合入",
    );
    const 行 = 读验收台账(环境).find((项) => 项.分支 === "派活/中活" && 项.结果 === "已合");
    assert.equal(行.档, "中");
    assert.ok(行.行数 >= 80, `应该算到 80 行左右，实际 ${行.行数}`);

    const 记录 = fs.readFileSync(标记, "utf8");
    assert.match(记录, /自检:.*专属件.*:正常/, "中档要跑插件自检");
    assert.match(记录, /自检:.*专属件.*:坏/, "中档要跑 --坏样本");
    assert.match(记录, /相关测试:过/, "中档要跑相关测试");

    const 内容 = fs.readFileSync(path.join(仓库, "插件", "专属件", "实现.txt"), "utf8");
    assert.match(内容, /第 80 行/);
  } finally {
    取消审核();
    delete process.env.TANSHENG_验收记录;
    await 收(环境);
  }
});

test("3. 改公共插件判大档：先不合，脑壳回执「通过」后才合", async () => {
  const 环境 = await 起环境();
  const 取消审核 = 自动审过(环境);
  const 脑壳 = await 找对话(环境, "脑壳");
  await 排(环境, 脑壳.对话编号, [{ 文字: "收到验收派单" }]);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    const 派单事件 = 等事件(
      环境,
      "交流.送达",
      (数据) => 数据?.类型 === "派单" && 数据?.给谁 === "脑壳",
    );

    await 派(环境, {
      仓库,
      名字: "公共活",
      提示: "改 插件/公共件/实现.txt：公共插件改了",
    });

    const 派单 = await 派单事件;
    assert.match(派单.正文, /验收 派活\/公共活/);
    assert.equal(
      fs.readFileSync(path.join(仓库, "插件", "公共件", "实现.txt"), "utf8"),
      "初始\n",
      "大档没通过前不许合",
    );
    assert.ok(
      !读验收台账(环境).some((行) => 行.结果 === "已合"),
      "大档没通过前不该有已合",
    );

    await 排(环境, 脑壳.对话编号, [{ 文字: "收到回执" }]);
    const 发消息 = await 环境.能力("交流.发");
    const 回执 = await 发消息({
      对方: 派单.谁,
      类型: "回执",
      结论: "通过",
      证据: "看过了分支，没碰别的",
      放在哪: "分支 派活/公共活",
      还差什么: "没有",
      回的是: 派单.消息编号,
      调用者: { 名字: "脑壳" },
    });
    assert.equal(回执.结果, "已送达");

    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/公共活" && 行.结果 === "已合"),
      30000,
      "等大档通过后合入",
    );
    const 行 = 读验收台账(环境).find((项) => 项.分支 === "派活/公共活" && 项.结果 === "已合");
    assert.equal(行.档, "大");
    assert.equal(
      fs.readFileSync(path.join(仓库, "插件", "公共件", "实现.txt"), "utf8"),
      "公共插件改了\n",
    );
    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/公共活" && 行.结果 === "审核通过"),
      30000,
      "等大档后台审完",
    );
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("3b. 派单的人就是脑壳：大档仍然派给脑壳验收，不换给别人点头", async () => {
  const 环境 = await 起环境();
  const 取消审核 = 自动审过(环境);
  const 脑壳 = await 找对话(环境, "脑壳");
  await 排(环境, 脑壳.对话编号, [{ 文字: "收到验收派单" }]);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    // 大档派单必须到脑壳；派的人也是脑壳时，旧代码会换给锤子。
    const 派单事件 = 等事件(
      环境,
      "交流.送达",
      (数据) => 数据?.类型 === "派单" && 数据?.给谁 === "脑壳" && /验收 派活\//.test(数据?.正文),
    );

    await 派(环境, {
      调用者: { 名字: "脑壳" },
      仓库,
      名字: "脑壳派的大活",
      提示: "改 插件/公共件/实现.txt：公共插件改了",
    });

    const 派单 = await 派单事件;
    assert.match(派单.正文, /验收 派活\/脑壳派的大活/);
    assert.equal(
      fs.readFileSync(path.join(仓库, "插件", "公共件", "实现.txt"), "utf8"),
      "初始\n",
      "大档没通过前不许合",
    );
    assert.ok(
      !读验收台账(环境).some((行) => 行.结果 === "已合"),
      "大档没通过前不该有已合",
    );

    await 排(环境, 脑壳.对话编号, [{ 文字: "收到回执" }]);
    const 发消息 = await 环境.能力("交流.发");
    const 回执 = await 发消息({
      对方: 派单.谁,
      类型: "回执",
      结论: "通过",
      证据: "看过了分支，没碰别的",
      放在哪: "分支 派活/脑壳派的大活",
      还差什么: "没有",
      回的是: 派单.消息编号,
      调用者: { 名字: "脑壳" },
    });
    assert.equal(回执.结果, "已送达");

    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/脑壳派的大活" && 行.结果 === "已合"),
      30000,
      "等脑壳点头后合入",
    );
    const 行 = 读验收台账(环境).find(
      (项) => 项.分支 === "派活/脑壳派的大活" && 项.结果 === "已合",
    );
    assert.equal(行.档, "大");
    assert.equal(
      fs.readFileSync(path.join(仓库, "插件", "公共件", "实现.txt"), "utf8"),
      "公共插件改了\n",
    );
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("4. 碰底座插件：拒，没合，给派的人发纠正", async () => {
  const 环境 = await 起环境();
  const 锤子 = await 找对话(环境, "锤子");
  await 排(环境, 锤子.对话编号, [{ 文字: "收到验收结果" }]);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    const 纠正事件 = 等事件(
      环境,
      "交流.送达",
      (数据) => 数据?.类型 === "纠正" && 数据?.给谁 === "锤子",
    );

    await 派(环境, {
      仓库,
      名字: "底座活",
      提示: "改 插件/底座件/实现.txt：不该碰",
    });

    const 纠正 = await 纠正事件;
    assert.match(纠正.正文, /底座/);
    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/底座活" && 行.档 === "拒"),
      20000,
      "等拒的结论",
    );
    assert.equal(
      fs.readFileSync(path.join(仓库, "插件", "底座件", "实现.txt"), "utf8"),
      "初始\n",
      "底座插件改动不该合",
    );
    assert.ok(
      !读验收台账(环境).some((行) => 行.结果 === "已合"),
      "拒的时候不该合",
    );
  } finally {
    await 收(环境);
  }
});

test("5. 后台审核「不通过」：合并被 revert，修复派单进台账，干活板块 §五 多一行", async () => {
  const 环境 = await 起环境();
  const 锤子 = await 找对话(环境, "锤子");
  await 排(环境, 锤子.对话编号, [{ 文字: "收到修复单" }]);

  const 取消审核 = 环境.装好.总线.订阅("验收.审核开始", (数据) => {
    void (async () => {
      await 排(环境, 数据.对话编号, [{ 文字: "不通过：改到了不该改的" }]);
    })().catch(() => {});
  });
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    const 修复事件 = 等事件(
      环境,
      "交流.送达",
      (数据) => 数据?.类型 === "派单" && 数据?.给谁 === "锤子" && /修复：/.test(数据?.正文),
      30000,
    );

    await 派(环境, {
      仓库,
      名字: "审核活",
      提示: "改 说明.txt：审核要退的",
    });

    const 修复 = await 修复事件;
    assert.match(修复.正文, /修复：/);
    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/审核活" && 行.结果 === "审核不通过，已退回"),
      30000,
      "等审核退回",
    );

    assert.equal(
      fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"),
      "初始内容\n",
      "审核不通过后应该退回原来的内容",
    );
    const 末行 = 跑git(仓库, ["log", "-1", "--format=%s"]);
    assert.match(末行.stdout, /Revert/);

    const 消息行们 = 读消息台账(环境);
    const 修复行 = 消息行们.find((行) => 行.动作 === "发出" && 行.类型 === "派单" && 行.给谁 === "锤子");
    assert.ok(修复行, "修复派单应该进消息台账");

    const 记忆 = fs.readFileSync(
      path.join(环境.临时.根, "板块", "锤子", "记忆", "私有记忆.md"),
      "utf8",
    );
    assert.match(记忆, /验收审核不通过：改到了不该改的/);
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("6. 相关测试直接退出 1：不合并，不能靠管道藏退出码", async () => {
  const 环境 = await 起环境({ 验收: { 相关测试命令: ["node", "相关测试.mjs", "不过"] } });
  const 标记 = path.join(环境.临时.根, "验收标记.log");
  process.env.TANSHENG_验收记录 = 标记;
  const 锤子 = await 找对话(环境, "锤子");
  await 排(环境, 锤子.对话编号, [{ 文字: "收到验收结果" }]);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    await 派(环境, {
      仓库,
      名字: "测试没过活",
      提示: "改 插件/专属件/实现.txt：不该合",
    });

    await 等验收(
      环境,
      (行们) => 行们.some((行) => 行.分支 === "派活/测试没过活" && 行.结果 === "测试没过，没合"),
      30000,
      "等测试没过的结论",
    );
    assert.equal(
      fs.readFileSync(path.join(仓库, "插件", "专属件", "实现.txt"), "utf8"),
      "初始\n",
      "相关测试退出 1 时不该合",
    );
    assert.match(fs.readFileSync(标记, "utf8"), /相关测试:不过/);
    assert.ok(
      !读验收台账(环境).some((行) => 行.结果 === "已合"),
      "测试没过不该有已合",
    );
  } finally {
    delete process.env.TANSHENG_验收记录;
    await 收(环境);
  }
});

test("7. 两个分支改的文件不重叠：都合进去，没有一个卡住另一个", async () => {
  const 环境 = await 起环境();
  const 取消审核 = 自动审过(环境);
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    await Promise.all([
      派(环境, { 仓库, 名字: "甲活", 提示: "改 甲.txt：甲改好了" }),
      派(环境, { 仓库, 名字: "乙活", 提示: "改 乙.txt：乙改好了" }),
    ]);

    await 等验收(
      环境,
      (行们) =>
        行们.filter((行) => 行.结果 === "已合" && ["派活/甲活", "派活/乙活"].includes(行.分支))
          .length >= 2,
      40000,
      "等两个分支都合入",
    );

    assert.equal(fs.readFileSync(path.join(仓库, "甲.txt"), "utf8"), "甲改好了\n");
    assert.equal(fs.readFileSync(path.join(仓库, "乙.txt"), "utf8"), "乙改好了\n");
    const 合行们 = 读验收台账(环境).filter((行) => 行.结果 === "已合");
    assert.equal(合行们.length, 2);
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("8. 判档边界：内核、需求文档、两个板块、新专属插件、底座、公共插件", async () => {
  const 环境 = await 起环境();
  try {
    const 仓库 = 造目标仓库(环境).仓库;
    const 判档 = await 环境.能力("验收.判档");

    const 内核 = 造分支(仓库, "检查-内核", { "内核/新增.txt": "碰内核\n" });
    assert.equal((await 判档({ 仓库, 分支: 内核 })).档, "拒");

    const 文档 = 造分支(仓库, "检查-文档", { "docs/需求与设计.md": "手改需求\n" });
    assert.equal((await 判档({ 仓库, 分支: 文档 })).档, "拒");

    const 两板块 = 造分支(仓库, "检查-两板块", {
      "板块/甲/新.txt": "甲\n",
      "板块/乙/新.txt": "乙\n",
    });
    assert.equal((await 判档({ 仓库, 分支: 两板块 })).档, "大");

    const 新专属 = 造分支(仓库, "检查-新专属", {
      "插件/新专属/plugin.json": JSON.stringify({ 名字: "新专属", 类型: "专属", 版本: "0.1.0" }),
      "插件/新专属/README.md": "# 新专属\n",
    });
    assert.equal((await 判档({ 仓库, 分支: 新专属 })).档, "中");

    const 底座 = 造分支(仓库, "检查-底座", { "插件/底座件/另一个.txt": "碰底座\n" });
    assert.equal((await 判档({ 仓库, 分支: 底座 })).档, "拒");

    const 公共 = 造分支(仓库, "检查-公共", { "插件/公共件/另一个.txt": "碰公共\n" });
    assert.equal((await 判档({ 仓库, 分支: 公共 })).档, "大");

    const 小 = 造分支(仓库, "检查-小", { "小.txt": "小改\n" });
    assert.equal((await 判档({ 仓库, 分支: 小 })).档, "小");
  } finally {
    await 收(环境);
  }
});

test("9. 同时开着的活超过 3 个：第 4 个拒开，报出现在开着哪几个", async () => {
  const 环境 = await 起轻派活();
  try {
    const 名字们 = ["并发甲", "并发乙", "并发丙"];
    for (const 名字 of 名字们) {
      await 环境.派活.派({
        仓库: 环境.仓库,
        名字,
        提示: `改 ${名字}.txt：好`,
        工具: "假",
      });
    }
    await 等(
      () => 环境.事件们.filter((项) => 项.名 === "派活.干完").length >= 3,
      15000,
      "等三个假派活干完",
    );

    let 错误 = null;
    try {
      await 环境.派活.派({
        仓库: 环境.仓库,
        名字: "并发丁",
        提示: "改 并发丁.txt：好",
        工具: "假",
      });
    } catch (错) {
      错误 = 错;
    }

    assert.ok(错误, "已经有 3 个副本时，第 4 个应该拒开");
    for (const 名字 of 名字们) {
      assert.match(String(错误.message), new RegExp(名字), `拒开说明里要列出「${名字}」`);
    }
    assert.match(String(错误.message), /最多 3 个/);
    assert.match(String(错误.message), /先等一个干完/);
    assert.ok(
      !fs.existsSync(path.join(环境.仓库, ".副本", "并发丁")),
      "拒开时不该建副本",
    );
    assert.notEqual(
      跑git(环境.仓库, ["show-ref", "--verify", "--quiet", "refs/heads/派活/并发丁"]).status,
      0,
      "拒开时不该建分支",
    );
  } finally {
    环境.临时.清理();
  }
});

test("10. 任务单缺项：缺「怎么验」直接退回，不建副本", async () => {
  const 环境 = await 起轻派活();
  try {
    let 缺一项 = null;
    try {
      await 环境.派活.派({
        仓库: 环境.仓库,
        名字: "缺项活",
        提示: "现象：说明.txt 要改\n照哪做：改 说明.txt：好",
        工具: "假",
      });
    } catch (错) {
      缺一项 = 错;
    }
    assert.ok(缺一项, "缺「怎么验」应该退回");
    assert.match(String(缺一项.message), /缺「怎么验」/);
    assert.ok(
      !fs.existsSync(path.join(环境.仓库, ".副本", "缺项活")),
      "缺项时不该建副本",
    );
    assert.notEqual(
      跑git(环境.仓库, ["show-ref", "--verify", "--quiet", "refs/heads/派活/缺项活"]).status,
      0,
      "缺项时不该建分支",
    );

    let 三样全缺 = null;
    try {
      await 环境.派活.派({
        仓库: 环境.仓库,
        名字: "随口活",
        提示: "帮我弄一下",
        工具: "假",
      });
    } catch (错) {
      三样全缺 = 错;
    }
    assert.ok(三样全缺, "随口一句、三样都没有，应该退回");
    assert.match(String(三样全缺.message), /现象、照哪做、怎么验/);
    assert.ok(
      !fs.existsSync(path.join(环境.仓库, ".副本", "随口活")),
      "三样全缺时也不该建副本",
    );
  } finally {
    环境.临时.清理();
  }
});

test("11. 同一个名字连续失败 2 次：挂起、待办板只占一行、再派拒开", async () => {
  const 环境 = await 起轻派活();
  const 名字 = "老失败";
  const 待办 = path.join(环境.临时.根, "共享", "待办板.md");
  const 干完们 = (谁) =>
    环境.事件们.filter((项) => 项.名 === "派活.干完" && 项.数据?.名字 === 谁);
  // 老式一行活也收；假派活只改副本里的文件，改 ../ 会故意失败。
  const 失败提示 = "改 ../外面.txt：坏";

  try {
    await 环境.派活.派({ 仓库: 环境.仓库, 名字, 提示: 失败提示, 工具: "假" });
    await 等(() => 干完们(名字).length >= 1, 15000, "等第一次失败");
    assert.notEqual(干完们(名字)[0].数据.退出码, 0, "第一次应该是真失败");
    assert.ok(
      !fs.existsSync(待办) || !fs.readFileSync(待办, "utf8").includes(`派活「${名字}」连续失败`),
      "只失败 1 次还不该进待办板",
    );
    收掉副本(环境.仓库, 名字);

    await 环境.派活.派({ 仓库: 环境.仓库, 名字, 提示: 失败提示, 工具: "假" });
    await 等(() => 干完们(名字).length >= 2, 15000, "等第二次失败");
    const 第二次 = 干完们(名字)[1].数据;
    assert.equal(第二次.连续失败, 2);
    assert.equal(第二次.挂起, true);

    const 待办文本 = fs.readFileSync(待办, "utf8");
    assert.equal(数出现(待办文本, `派活「${名字}」连续失败`), 1, "同一件事只该占一行");
    收掉副本(环境.仓库, 名字);

    let 挂起错误 = null;
    try {
      await 环境.派活.派({ 仓库: 环境.仓库, 名字, 提示: 失败提示, 工具: "假" });
    } catch (错) {
      挂起错误 = 错;
    }
    assert.ok(挂起错误, "挂起后再派同样的名字应该拒开");
    assert.match(String(挂起错误.message), /已挂起/);
    assert.ok(
      !fs.existsSync(path.join(环境.仓库, ".副本", 名字)),
      "挂起后再派不该建副本",
    );
    assert.notEqual(
      跑git(环境.仓库, ["show-ref", "--verify", "--quiet", `refs/heads/派活/${名字}`]).status,
      0,
      "挂起后再派不该建分支",
    );
    assert.equal(
      数出现(fs.readFileSync(待办, "utf8"), `派活「${名字}」连续失败`),
      1,
      "拒开时不该再写一行待办",
    );

    // 待办板里已经有同一件事时，第二次失败也不重复写。
    const 乙 = "老失败乙";
    const 已有 = fs.readFileSync(待办, "utf8").trimEnd();
    fs.writeFileSync(
      待办,
      `${已有}\n要主人处理：派活「${乙}」连续失败 2 次，已挂起\n`,
      "utf8",
    );
    await 环境.派活.派({ 仓库: 环境.仓库, 名字: 乙, 提示: 失败提示, 工具: "假" });
    await 等(() => 干完们(乙).length >= 1, 15000, "等乙第一次失败");
    收掉副本(环境.仓库, 乙);
    await 环境.派活.派({ 仓库: 环境.仓库, 名字: 乙, 提示: 失败提示, 工具: "假" });
    await 等(() => 干完们(乙).length >= 2, 15000, "等乙第二次失败");
    assert.equal(
      数出现(fs.readFileSync(待办, "utf8"), `派活「${乙}」连续失败`),
      1,
      "待办板已有同一件事时不该重复写",
    );
  } finally {
    环境.临时.清理();
  }
});

test("猜范围：从任务单里捡出「只改」那行写的文件，没写就是空", () => {
  const 有 = [
    "现象：x 不对。",
    "照哪做：改 插件/派活/核心.mjs。",
    "怎么验：跑 node --test 测试/派活验收.test.mjs。",
    "只改 插件/派活/核心.mjs、插件/派活/index.js（必要时同步 测试/派活验收.test.mjs）。别动 内核/。",
  ].join("\n");
  assert.deepEqual(猜范围(有).sort(), [
    "插件/派活/index.js",
    "插件/派活/核心.mjs",
    "测试/派活验收.test.mjs",
  ].sort());

  const 没写 = "现象：x\n照哪做：照着文档改\n怎么验：跑测试";
  assert.deepEqual(猜范围(没写), [], "没写「只改」就别瞎猜范围");
});

// ─────── 0021 验收纯函数喂坏输入：喂坏了必须报错或明确拒绝，不许静默当成通过 ───────

/** 只造一个临时文件夹 + 一个真 git 仓库（主分支一次初始提交），给纯函数喂坏输入用。 */
function 造临时盒子() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生验收坏输入-"));
  const 仓库 = path.join(根, "仓库");
  fs.mkdirSync(仓库, { recursive: true });
  const 初始化 = spawnSync("git", ["init", "-b", "main", 仓库], {
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(初始化.status, 0, `git init 应该成功：${初始化.stderr}`);

  const 写并提交 = (文件们, 分支) => {
    if (分支) {
      const 切 = 跑git(仓库, ["checkout", "-b", 分支, "main"]);
      assert.equal(切.status, 0, `切分支应该成功：${切.stderr}`);
    }
    for (const [相对, 内容] of Object.entries(文件们)) {
      const 位置 = path.join(仓库, 相对);
      fs.mkdirSync(path.dirname(位置), { recursive: true });
      fs.writeFileSync(位置, 内容, "utf8");
    }
    跑git(仓库, ["add", "--", "."]);
    const 提交 = 跑git(仓库, [
      "-c",
      "user.name=叹生测试",
      "-c",
      "user.email=测试@example.invalid",
      "commit",
      "-m",
      分支 ? `分支 ${分支}` : "初始",
    ]);
    assert.equal(提交.status, 0, `提交应该成功：${提交.stderr}`);
    if (分支) {
      const 回 = 跑git(仓库, ["checkout", "main"]);
      assert.equal(回.status, 0, `切回 main 应该成功：${回.stderr}`);
    }
  };

  写并提交({ "说明.txt": "初始\n" });
  return {
    根,
    仓库: fs.realpathSync(仓库),
    写并提交,
    清理: () => fs.rmSync(根, { recursive: true, force: true }),
  };
}

/** 只起验收核心（不装整套插件）：板块列表、发消息、订阅都换成假的，好在本地看大档的两值判断。 */
function 造假验收({ 板块们 = ["脑壳", "锤子"], 回执, 设置覆盖 = {} } = {}) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生验收假-"));
  const 订阅表 = new Map();
  const 消息们 = [];
  const 事件们 = [];
  const 台账文件 = path.join(根, "共享", "台账", "消息.jsonl");
  // 学真交流记台账：每发一条就记一行「谁、给谁、类型、动作（发出/退回）」。
  const 记消息台账 = (发送方, 参数, 动作, 原因) => {
    fs.mkdirSync(path.dirname(台账文件), { recursive: true });
    fs.appendFileSync(
      台账文件,
      `${JSON.stringify({
        谁: 发送方,
        给谁: 参数?.对方 ?? null,
        类型: 参数?.类型 ?? null,
        动作,
        ...(原因 ? { 原因 } : {}),
      })}\n`,
      "utf8",
    );
  };
  const 读消息台账 = () => {
    if (!fs.existsSync(台账文件)) return [];
    return fs
      .readFileSync(台账文件, "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
  };
  const 验收 = 建验收({
    根,
    插件目录: path.join(项目根, "插件", "验收"),
    配置: { 验收: { ...验收设置(), 等回执毫秒: 800, ...设置覆盖 } },
    取能力: async (名) => {
      if (名 === "板块.列表") return async () => 板块们.map((名字) => ({ 名字 }));
      if (名 === "交流.发")
        return async (参数) => {
          消息们.push(参数);
          // 真交流只给板块发消息：发起方不是板块就以「没有这个板块」退回。
          const 发送方 = String(参数?.调用者?.名字 ?? "").trim();
          if (!板块们.includes(发送方)) {
            const 原因 = `没有这个板块：${发送方}`;
            记消息台账(发送方, 参数, "退回", 原因);
            return { 消息编号: "假消息-0", 结果: `已退回: ${原因}` };
          }
          记消息台账(发送方, 参数, "发出");
          if (回执) {
            for (const 处理 of 订阅表.get("交流.送达") ?? []) 处理(回执);
          }
          return { 结果: "已送达", 消息编号: "假消息-1" };
        };
      throw new Error(`假验收没有「${名}」`);
    },
    订阅: (名, 处理) => {
      const 组 = 订阅表.get(名) ?? [];
      组.push(处理);
      订阅表.set(名, 组);
      return () => {
        const 剩 = (订阅表.get(名) ?? []).filter((项) => 项 !== 处理);
        订阅表.set(名, 剩);
      };
    },
    发事件: (名, 数据) => 事件们.push({ 名, 数据 }),
  });
  return {
    根,
    验收,
    消息们,
    事件们,
    读消息台账,
    清理: () => fs.rmSync(根, { recursive: true, force: true }),
  };
}

test("12. 验证分支：空、开头横线、带 ..、带空格和命令的坏分支名都报错", () => {
  const 坏们 = [
    null,
    undefined,
    "",
    "   ",
    "\t",
    "-x",
    "--upload-pack=x",
    "a..b",
    "/开头",
    "结尾/",
    "带 空格",
    "a\nb",
    "a;rm -rf /",
    "a|b",
    "a`b`",
    "$(x)",
  ];
  for (const 坏 of 坏们) {
    assert.throws(
      () => 验证分支(坏),
      undefined,
      `坏分支名应该报错：${JSON.stringify(坏)}`,
    );
  }
  assert.equal(验证分支("  派活/名字  "), "派活/名字", "好名字只去前后空格");
  assert.equal(验证分支("功能/中文-名字_1.x"), "功能/中文-名字_1.x");

  // 理由也要对：空名字必须说「要写明分支」，不是跟别的坏名字混成一句。
  for (const 空 of [null, undefined, "", "   "]) {
    assert.throws(
      () => 验证分支(空),
      /要写明「分支」/,
      `空名字要报「要写明分支」：${JSON.stringify(空)}`,
    );
  }
  for (const 怪 of ["-x", "a..b", "/开头", "结尾/", "带 空格", "a;rm -rf /", "$(x)"]) {
    assert.throws(
      () => 验证分支(怪),
      /分支名不对|分支名只能用/,
      `怪名字要说清哪里不对：${JSON.stringify(怪)}`,
    );
  }
});

test("13. 合设置：覆盖是 null/数组/字符串，或字段类型不对、越界，一律兜底成明确的值", () => {
  for (const 坏覆盖 of [null, undefined, [], [1, 2], "字符串", 42, true]) {
    assert.deepEqual(
      合设置(默认设置, 坏覆盖),
      合设置(),
      `覆盖是 ${JSON.stringify(坏覆盖)} 时该当没覆盖：${JSON.stringify(合设置(默认设置, 坏覆盖))}`,
    );
  }

  const 坏 = 合设置(默认设置, {
    小档最多行: "五十",
    小档最多文件: -3,
    等回执毫秒: 0,
    等审核毫秒: "abc",
    测试超时毫秒: NaN,
    审核最多字: -10,
    默认验收板块: "   ",
    默认干活板块: 123,
    相关测试命令: ["  ", 123, ""],
    任务池终态: [null, "", 3],
    审核开关: "false",
    拒改开场文件夹: "no",
    派单走任务池: "是",
    进不了池就走消息: 0,
  });
  assert.equal(坏.小档最多行, 默认设置.小档最多行, "小档最多行写成字，要退回默认");
  assert.equal(坏.小档最多文件, 默认设置.小档最多文件, "负数上限要退回默认");
  assert.equal(坏.等回执毫秒, 默认设置.等回执毫秒, "等回执 0 毫秒要退回默认");
  assert.equal(坏.等审核毫秒, 默认设置.等审核毫秒);
  assert.equal(坏.测试超时毫秒, 默认设置.测试超时毫秒, "NaN 超时要退回默认");
  assert.equal(坏.审核最多字, 默认设置.审核最多字);
  assert.equal(坏.默认验收板块, "脑壳", "空白板块名要退回默认");
  assert.equal(坏.默认干活板块, "锤子", "数字板块名要退回默认");
  assert.deepEqual(坏.相关测试命令, [...默认设置.相关测试命令], "命令里只剩空串就要退回默认");
  assert.deepEqual(坏.任务池终态, [...默认设置.任务池终态], "终态只剩垃圾就要退回默认");
  assert.equal(坏.审核开关, true, "「false」这种字符串不算关，宁可多审");
  assert.equal(坏.拒改开场文件夹, true, "不写明确的 false 就照旧拒改开场");
  assert.equal(坏.派单走任务池, false, "「是」这种字符串不算开");
  assert.equal(坏.进不了池就走消息, true, "0 不算 true，退回默认（默认是开着）");

  const 好 = 合设置(默认设置, {
    小档最多行: "30",
    相关测试命令: "node --test 测试/x.test.mjs",
    等回执毫秒: "5000",
    任务池终态: [" 完成 ", "", null],
    审核开关: false,
  });
  assert.equal(好.小档最多行, 30, "写成数字的字符串要认");
  assert.deepEqual(好.相关测试命令, ["node --test 测试/x.test.mjs"], "单条命令要包成列表");
  assert.equal(好.等回执毫秒, 5000);
  assert.deepEqual(好.任务池终态, ["完成"], "终态要 trim、去掉垃圾");
  assert.equal(好.审核开关, false, "明确写 false 才关审核");

  const 空值 = 合设置(默认设置, { 小档最多行: null, 小档最多文件: null });
  assert.equal(空值.小档最多行, 0, "上限写 null 等于收到 0：改一点点就判中档，不会静默当小档放行");
  assert.equal(空值.小档最多文件, 0);
});

test("14. 解析仓库：路径不存在、指向文件、不是 git 仓库、根是 null，都报错", () => {
  const 盒 = 造临时盒子();
  try {
    assert.throws(() => 解析仓库(盒.根, "没有这个文件夹"), /找不到仓库/);
    fs.writeFileSync(path.join(盒.根, "一个文件.txt"), "x", "utf8");
    assert.throws(() => 解析仓库(盒.根, "一个文件.txt"), /不是一个文件夹/);
    fs.mkdirSync(path.join(盒.根, "空文件夹"));
    assert.throws(() => 解析仓库(盒.根, "空文件夹"), /不是 git 仓库/);
    assert.throws(() => 解析仓库(盒.根, null), /不是 git 仓库/, "参数 null 当「.」用，根不是仓库就报错");
    assert.throws(() => 解析仓库(null, null), TypeError, "根是 null 不能糊过去");
    assert.equal(解析仓库(盒.根, "仓库"), 盒.仓库, "正常仓库要返回真实路径");
  } finally {
    盒.清理();
  }
});

test("15. 算判档：分支没写/分支名带 ..、仓库或分支不存在都报错；阈值喂 NaN 判中档不判小档", async () => {
  const 盒 = 造临时盒子();
  try {
    盒.写并提交({ "说明.txt": "改一行\n" }, "派活/坏输入");
    const 仓库 = 盒.仓库;
    // 算判档 本身不管分支名（它假定调用的人已经验过）；分支喂坏就是 git 报错，
    // 不会静默当零改动；真正挡住坏分支名的是 验证分支（测 12）和 验并合。
    assert.throws(() => 算判档({ 仓库, 分支: undefined, 设置: 合设置() }), /失败/);
    assert.throws(() => 算判档({ 仓库, 分支: null, 设置: 合设置() }), /失败/);
    assert.throws(() => 算判档({ 仓库, 分支: "a..b", 设置: 合设置() }), /失败/);
    assert.throws(
      () => 算判档({ 仓库: path.join(盒.根, "没有这个仓库"), 分支: "main", 设置: 合设置() }),
      /失败/,
      "仓库不存在要报错，不能判个空档混过去",
    );
    assert.throws(
      () => 算判档({ 仓库, 分支: "没有这条分支", 设置: 合设置() }),
      /失败/,
      "分支不存在要报错，不能当零改动判小档",
    );
    assert.throws(
      () => 算判档({ 仓库, 分支: "派活/坏输入", 设置: null }),
      TypeError,
      "设置喂 null 要当场炸，不能静默按默认放行",
    );

    const 坏阈值 = { ...合设置(), 小档最多行: NaN, 小档最多文件: NaN };
    const 判 = 算判档({ 仓库, 分支: "派活/坏输入", 设置: 坏阈值 });
    assert.ok(判.行数 > 0, `坏输入分支得有改动：${JSON.stringify(判)}`);
    assert.equal(判.档, "中", "阈值坏了不能判小档放过去");

    // 验并合 才是先验分支名、再判档的那道门：坏分支名要直接拒，不去合。
    const 假 = 造假验收();
    try {
      const 拒名 = await 假.验收.验并合({ 仓库, 分支: "a..b" });
      assert.equal(拒名.档, "拒");
      assert.match(String(拒名.理由), /分支名不对/);
      const 拒空 = await 假.验收.验并合({ 仓库, 分支: undefined });
      assert.equal(拒空.档, "拒", "分支没写要拒，不能当 main 去合");
      assert.match(String(拒空.理由), /要写明「分支」/);
      const 拒仓 = await 假.验收.验并合({ 仓库: path.join(盒.根, "没有这个仓库"), 分支: "main" });
      assert.equal(拒仓.档, "拒");
      assert.match(String(拒仓.理由), /找不到仓库/);
    } finally {
      假.清理();
    }
  } finally {
    盒.清理();
  }
});

test("16. 读派活范围：分支空、名字带斜杠、范围文件坏了，都明确返回 null/空，不瞎猜范围", () => {
  const 盒 = 造临时盒子();
  try {
    const 目录 = path.join(盒.仓库, "data", "插件", "派活", "范围");
    fs.mkdirSync(目录, { recursive: true });
    assert.equal(读派活范围(盒.仓库, null), null, "分支 null 就不检查，不能猜成「什么都能改」");
    assert.equal(读派活范围(盒.仓库, ""), null);
    assert.equal(读派活范围(盒.仓库, "派活/甲/乙"), null, "名字里带斜杠不能去拼路径");
    assert.equal(读派活范围(盒.仓库, "派活/没写范围"), null);
    fs.writeFileSync(path.join(目录, "坏了.json"), "{不是 json", "utf8");
    assert.equal(读派活范围(盒.仓库, "派活/坏了"), null, "范围文件坏了不能当成「什么都能改」");
    fs.writeFileSync(
      path.join(目录, "不是数组.json"),
      JSON.stringify({ 范围: "插件/甲/核心.mjs" }),
      "utf8",
    );
    assert.deepEqual(读派活范围(盒.仓库, "派活/不是数组"), [], "范围写成字符串就当没写范围");
    fs.writeFileSync(
      path.join(目录, "杂.json"),
      JSON.stringify({ 范围: [" 插件/甲/核心.mjs ", "", 3, null] }),
      "utf8",
    );
    assert.deepEqual(读派活范围(盒.仓库, "派活/杂"), ["插件/甲/核心.mjs"], "范围里只留非空字符串");
  } finally {
    盒.清理();
  }
});

test("17. 请人验收（大档两值判断）：回执空/null/带否定前缀都算不通过，不许静默放过", async () => {
  const 判 = { 档: "大", 文件数: 2, 合并基点: "0123456789abcdef" };
  const 回 = (正文) => ({ 类型: "回执", 回的是: "假消息-1", 正文 });
  const 情况们 = [
    { 名: "正文是空串", 回执: 回(""), 通过: false },
    { 名: "正文是 null", 回执: 回(null), 通过: false },
    { 名: "正文是 undefined", 回执: { 类型: "回执", 回的是: "假消息-1" }, 通过: false },
    { 名: "说「不通过」", 回执: 回("不通过：改了不该改的"), 通过: false },
    { 名: "说「未通过」", 回执: 回("未通过：测试没跑"), 通过: false },
    { 名: "说「没通过」（没冒号）", 回执: 回("没通过"), 通过: false },
    { 名: "「通过」和「不通过」都有", 回执: 回("通过？不通过：有问题"), 通过: false },
    { 名: "回执整个是 null", 回执: null, 通过: false },
    { 名: "说「通过」", 回执: 回("通过"), 通过: true },
    { 名: "说「通过：小档合理」", 回执: 回("通过：小档合理"), 通过: true },
  ];

  for (const 情况 of 情况们) {
    const 假 = 造假验收({ 回执: 情况.回执 });
    try {
      const 结果 = await 假.验收.请人验收({
        仓库: 假.根,
        分支: "派活/甲",
        名字: "甲",
        判,
        派的人: "锤子",
      });
      assert.equal(
        结果.通过,
        情况.通过,
        `${情况.名}：不该判成${情况.通过 ? "不通过" : "通过"}（${JSON.stringify(结果)}）`,
      );
      if (!情况.通过) assert.ok(结果.理由, `${情况.名}：不通过必须写清理由`);
    } finally {
      假.清理();
    }
  }
});

test("18. 请人验收：板块列表里没有脑壳就直接不通过，不硬合也不瞎发派单", async () => {
  const 假 = 造假验收({ 板块们: ["锤子"] });
  try {
    const 结果 = await 假.验收.请人验收({
      仓库: 假.根,
      分支: "派活/甲",
      名字: "甲",
      判: { 档: "大", 文件数: 1, 合并基点: "0123456789abcdef" },
      派的人: "锤子",
    });
    assert.equal(结果.通过, false, "没人能点头时必须判不通过");
    assert.match(String(结果.理由), /没有脑壳/, "理由要说清是没有验收板块");
    assert.equal(假.消息们.length, 0, "没人能点头就不该发派单");
  } finally {
    假.清理();
  }
});

test("19. 发修复派单：意见的「不通过：」前缀要摘掉；没派的人就不发", async () => {
  const 假 = 造假验收();
  try {
    await 假.验收.发修复派单({ 派的人: "锤子", 分支: "派活/甲", 意见: "不通过：改掉多余的空行" });
    assert.equal(假.消息们[0]?.现象, "修复：改掉多余的空行", "前缀不该重复带进修复单");
    await 假.验收.发修复派单({ 派的人: "锤子", 分支: "派活/甲", 意见: "未通过: 测试没跑" });
    assert.equal(假.消息们[1]?.现象, "修复：测试没跑", "英文冒号的前缀也要摘");
    await 假.验收.发修复派单({ 派的人: "锤子", 分支: "派活/甲", 意见: 123 });
    assert.equal(假.消息们[2]?.现象, "修复：123", "意见是数字也得拼成文字，不能拼出 undefined");
    await 假.验收.发修复派单({ 派的人: "", 分支: "派活/甲", 意见: "不通过：x" });
    assert.equal(假.消息们.length, 3, "没派的人就老老实实不发，不发给空名字");
  } finally {
    假.清理();
  }
});

// ─────── 0022 审核两值与退回接线：不通过 / 两值缺 / 没回话 都不许合 ───────

/** 让后台审核那条对话按指定文字回话；文字写 null 就一句话都不排（模拟没回话）。 */
function 审核这样回(环境, 文字) {
  return 环境.装好.总线.订阅("验收.审核开始", (数据) => {
    if (文字 === null) return;
    void (async () => {
      await 排(环境, 数据.对话编号, [{ 文字 }]);
    })().catch(() => {});
  });
}

/** 后台审核跑完一条派活后，主目录里那份文件应该还是原来的内容。 */
async function 派完看有没有合回去(环境, 名字, 期待结果) {
  const 仓库 = 造目标仓库(环境).仓库;
  await 派(环境, {
    仓库,
    名字,
    提示: `改 说明.txt：${名字}要退的`,
  });
  await 等验收(
    环境,
    (行们) => 行们.some((行) => 行.分支 === `派活/${名字}` && 行.结果 === 期待结果),
    30000,
    `等「${期待结果}」`,
  );
  assert.equal(
    fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"),
    "初始内容\n",
    `${期待结果}：不许留在主目录里`,
  );
  const 末行 = 跑git(仓库, ["log", "-1", "--format=%s"]);
  assert.match(末行.stdout, /Revert/, `${期待结果}：应该用 revert 退回`);
  return 读验收台账(环境).filter((行) => 行.分支 === `派活/${名字}`);
}

test("20. 审核两值（a）：回「不通过」不许合，合并被 revert", async () => {
  const 环境 = await 起环境();
  const 锤子 = await 找对话(环境, "锤子");
  await 排(环境, 锤子.对话编号, [{ 文字: "收到修复单" }]);
  const 取消审核 = 审核这样回(环境, "不通过：改到了不该改的");
  try {
    const 行们 = await 派完看有没有合回去(环境, "两值甲", "审核不通过，已退回");
    const 末条 = 行们[行们.length - 1];
    assert.match(String(末条.审核), /改到了不该改的/, "台账要留下审核原话");
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("21. 审核两值（b）：回答里「通过」「不通过」都没写，按不通过处理，合并被 revert", async () => {
  const 环境 = await 起环境();
  const 锤子 = await 找对话(环境, "锤子");
  await 排(环境, 锤子.对话编号, [{ 文字: "收到修复单" }]);
  // 这是原来会被静默当成「审核通过」的写法：不含否定词，也不含「通过」。
  const 取消审核 = 审核这样回(环境, "看过了，没什么问题");
  try {
    const 行们 = await 派完看有没有合回去(环境, "两值乙", "审核没看懂，已退回");
    assert.ok(
      !行们.some((行) => 行.结果 === "审核通过"),
      "解析不出两值的时候不许记成审核通过",
    );
    assert.match(String(行们[行们.length - 1].审核), /按不通过处理/, "台账要写清是按不通过处理的");
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("22. 审核两值（c）：审核一直没回话（超时/出错），按不通过处理，合并被 revert", async () => {
  const 环境 = await 起环境({ 验收: { 等审核毫秒: 800, 审核准备毫秒: 100 } });
  const 锤子 = await 找对话(环境, "锤子");
  await 排(环境, 锤子.对话编号, [{ 文字: "收到修复单" }]);
  // 一句话都不排：审核对话要么马上出错，要么一直等到超时，两条都落在「没回话」。
  const 取消审核 = 审核这样回(环境, null);
  try {
    const 行们 = await 派完看有没有合回去(环境, "两值丙", "审核没回话，已退回");
    assert.ok(
      !行们.some((行) => 行.结果 === "审核通过"),
      "没回话的时候不许记成审核通过",
    );
  } finally {
    取消审核();
    await 收(环境);
  }
});

test("23. 判审核回答：两值缺一、都缺、空的都算不通过；只有「通过」算过", () => {
  const 情况们 = [
    { 名: "空串", 文字: "", 通过: false },
    { 名: "null", 文字: null, 通过: false },
    { 名: "undefined", 文字: undefined, 通过: false },
    { 名: "只有空白", 文字: "   \n", 通过: false },
    { 名: "什么值都没写", 文字: "看过了，没什么问题", 通过: false },
    { 名: "说「不通过」", 文字: "不通过：改到了不该改的", 通过: false },
    { 名: "说「未通过」", 文字: "未通过：测试没跑", 通过: false },
    { 名: "说「没通过」", 文字: "没通过", 通过: false },
    { 名: "两值都写了", 文字: "通过？不通过：有问题", 通过: false },
    { 名: "说「通过」", 文字: "通过", 通过: true },
    { 名: "说「通过：小档合理」", 文字: "通过：小档合理", 通过: true },
  ];

  for (const 情况 of 情况们) {
    const 结果 = 判审核回答(情况.文字);
    assert.equal(
      结果.通过,
      情况.通过,
      `${情况.名}：判错了（${JSON.stringify(结果)}）`,
    );
    if (!情况.通过) assert.ok(结果.结果, `${情况.名}：不通过要给台账用的结果标签`);
  }

  assert.equal(判审核回答("不通过：x").结果, "审核不通过");
  assert.equal(判审核回答("看过了，没什么问题").结果, "审核没看懂", "解析不出两值的都归「没看懂」");
  assert.equal(判审核回答("").结果, "审核没看懂", "空回答也归「没看懂」");
});

test("24. 修复派单借板块名发：「谁」得是真板块（不是验收）、派单能送到；一个都借不到就不发", async () => {
  const 假 = 造假验收();
  try {
    const 结果 = await 假.验收.发修复派单({
      派的人: "锤子",
      分支: "派活/甲",
      意见: "不通过：改掉多余的空行",
    });
    assert.ok(结果, "有板块能借名就该真发出去");
    assert.notEqual(
      结果.结果,
      "已退回",
      `修复派单不该被退回（${JSON.stringify(结果)}）`,
    );
    assert.equal(结果.结果, "已送达", "借到板块名就该送到");

    const 行们 = 假.读消息台账();
    const 派单行 = 行们.find((行) => 行.类型 === "派单" && 行.给谁 === "锤子");
    assert.ok(派单行, "修复派单应该进消息台账");
    assert.notEqual(
      派单行.谁,
      "验收",
      "不能拿「验收」当发起方：验收不是板块，回执没处送，会造死账",
    );
    assert.ok(
      ["脑壳", "锤子"].includes(派单行.谁),
      `台账里的「谁」得是真板块名：${派单行.谁}`,
    );
    assert.equal(派单行.动作, "发出", "记成发出，不是退回");
    assert.equal(派单行.谁, "脑壳", "优先借默认验收板块（脑壳）的名字");
  } finally {
    假.清理();
  }

  // 板块只有一个、又正好是收件人：借不到能当发起方的名字，宁可不发。
  const 窄 = 造假验收({ 板块们: ["锤子"] });
  try {
    const 结果 = await 窄.验收.发修复派单({
      派的人: "锤子",
      分支: "派活/甲",
      意见: "不通过：改掉多余的空行",
    });
    assert.equal(结果, null, "借不到名字就不发，不许退回用「验收」顶");
    assert.equal(窄.消息们.length, 0, "一条都不该发出去");
  } finally {
    窄.清理();
  }
});

// ─────── 0108 (3)：派活说「干活期间主目录被动了手」→ 验收判不合、不往下验、只挡合并不动档位 ───────

test("25. 收到派活的「主目录被动了手」结论：判不合、逐条点名、不跑测试、不合并，档位照旧记录", async () => {
  const 盒 = 造临时盒子();
  const 标记 = path.join(盒.根, "测试跑过.log");
  // 相关测试一跑就留痕：没留痕就能证明「不往下验」是真的没跑，不是跑了再装作没跑。
  盒.写并提交({
    ".gitignore": ".副本/\n",
    "说明.txt": "初始\n",
    "数一数.mjs": [
      'import fs from "node:fs";',
      `fs.appendFileSync(${JSON.stringify(标记)}, "相关测试跑了\n");`,
      "process.exit(0);",
      "",
    ].join("\n"),
  });
  盒.写并提交({ "说明.txt": "改好了\n" }, "派活/小活");
  const 分支 = "派活/小活";
  const 假 = 造假验收({ 设置覆盖: { 相关测试命令: ["node", "数一数.mjs"] } });
  const 仓库 = 盒.仓库;
  const 合前提交数 = Number(String(跑git(仓库, ["rev-list", "--count", "main"]).stdout).trim());
  try {
    const 结果 = await 假.验收.验并合({
      仓库,
      分支,
      名字: "小活",
      派的人: "锤子",
      不合: true,
      主目录改动: ["界面/面板/对话/index.js"],
      不合理由: "干活期间主目录被动了手：界面/面板/对话/index.js",
    });

    assert.equal(结果.结果, "不合，没合", `收到主目录改动就判不合：${JSON.stringify(结果)}`);
    assert.match(结果.理由, /界面\/面板\/对话\/index\.js/, "理由里要逐条点名那个文件，不能只写「主目录变了」");
    assert.equal(结果.档, "小", "档位照旧记录：不合只挡合并，不改档位");
    assert.deepEqual(结果.主目录改动, ["界面/面板/对话/index.js"], "清单从事件字段读，不自己再采一遍");

    // 没跑测试：假测试一次都没被叫起来。
    assert.ok(!fs.existsSync(标记), "判不合时不许往下跑测试");
    // 没合并：主分支还是原来那份内容，也没有多出合并提交。
    assert.equal(fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"), "初始\n", "判不合时不许合并");
    assert.equal(
      Number(String(跑git(仓库, ["rev-list", "--count", "main"]).stdout).trim()),
      合前提交数,
      "主分支不该多出提交",
    );

    // 台账记了一行：档位照旧、结果是不合、清单在（全清单进台账，提醒里只放摘要）。
    const 台账 = fs
      .readFileSync(path.join(假.根, "共享", "台账", "验收.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    const 条 = 台账.find((行) => 行.分支 === "派活/小活");
    assert.ok(条, `台账要有一行：${JSON.stringify(台账)}`);
    assert.equal(条.档, "小", "台账里的档位是判档结果，不是「拒」");
    assert.equal(条.结果, "不合，没合");
    assert.deepEqual(条.主目录改动, ["界面/面板/对话/index.js"]);
    assert.match(条.理由, /界面\/面板\/对话\/index\.js/);
    // 派的人收到一条纠正，摘要里点名文件。
    const 纠正 = 假.消息们.find((一) => 一.类型 === "纠正" && 一.对方 === "锤子");
    assert.ok(纠正, `要给派的人发一条纠正：${JSON.stringify(假.消息们)}`);
    assert.match(纠正.正文, /界面\/面板\/对话\/index\.js/);
  } finally {
    假.清理();
    盒.清理();
  }
});

test("25b. 大档照样先判不合：没跑测试、也没请人验收；只有「不合」那一条字段就够", async () => {
  const 盒 = 造临时盒子();
  盒.写并提交({ ".gitignore": ".副本/\n", "说明.txt": "初始\n" });
  // 碰公共插件 = 大档（平时要请脑壳点头）：先判不合，就不该有人被叫起来。
  盒.写并提交(
    { "插件/公共件/plugin.json": '{"名字":"公共件","类型":"公共","版本":"0.2.0"}' },
    "派活/大活",
  );
  const 分支 = "派活/大活";
  const 假 = 造假验收();
  try {
    const 结果 = await 假.验收.验并合({
      仓库: 盒.仓库,
      分支,
      名字: "大活",
      派的人: "锤子",
      不合: true,
      主目录改动: ["界面/面板/对话/index.js", "插件/飞书收/核心.mjs"],
    });
    assert.equal(结果.结果, "不合，没合");
    assert.equal(结果.档, "大", "大档也照旧记档");
    assert.match(结果.理由, /插件\/飞书收\/核心\.mjs/, "两个文件都要点名");
    const 请验收 = 假.消息们.find((一) => 一.类型 === "派单");
    assert.ok(!请验收, `判不合时不该再请人验收：${JSON.stringify(假.消息们)}`);
    assert.ok(!假.事件们.some((一) => 一.名 === "验收.大档没过"), "也没走到大档那一段");
  } finally {
    假.清理();
    盒.清理();
  }
});

test("25c. 取不合：没带这条结论就返回 null（不做任何额外判断）；不带清单时用 不合理由", () => {
  assert.equal(取不合({ 退出码: 0, 分支: "派活/小活" }), null, "没带 不合/主目录改动 就当没这回事");
  assert.equal(取不合({ 不合: false, 主目录改动: [] }), null);
  assert.deepEqual(取不合({ 不合: true, 主目录改动: ["a.js", " b.js ", ""] }), {
    文件们: ["a.js", "b.js"],
    理由: "不合：干活期间主目录被动了手：a.js、b.js",
  });
  assert.deepEqual(取不合({ 不合: true, 不合理由: "干活期间主目录被动了手：x.js" }), {
    文件们: [],
    理由: "不合：干活期间主目录被动了手：x.js",
  });
});
