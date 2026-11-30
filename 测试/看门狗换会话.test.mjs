// 05b 验收：看门狗重送、催回执、空转、连续失败、重启续派、卡死换会话；
// bin/rotate 的计划/补写/真换；杀主进程后看门狗还在；体检。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { spawn, spawnSync } from "node:child_process";
import { 项目根, 复制插件, 等, 等异步, 造临时根 } from "./工具.mjs";
import { 体检 } from "../插件/看门狗/体检.js";
import { 扫一遍 } from "../插件/看门狗/扫一遍.mjs";
import { 检查交接 } from "../插件/看门狗/换会话.mjs";

// 帮手不装：这个文件测的是「对方真叫不到」时的重送/催/换会话；
// 装了帮手，交流会开分身代接，就测不到叫不到那条路了。
const 插件名单 = fs
  .readdirSync(path.join(项目根, "插件"), { withFileTypes: true })
  .filter((项) => 项.isDirectory())
  .map((项) => 项.name)
  .filter((名) => 名 !== "帮手")
  .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));

function 造板块(根, 名字, { 上次交接 } = {}) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆", "归档"), { recursive: true });
  fs.mkdirSync(path.join(目录, "记忆", "项目记忆"), { recursive: true });
  fs.mkdirSync(path.join(目录, "技能"), { recursive: true });

  fs.writeFileSync(
    path.join(目录, "名片.md"),
    `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`,
    "utf8",
  );
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify({ 名字, 模型: { 提供方: "假", 型号: "假" } }, null, 2),
    "utf8",
  );

  const 交接时间 = 上次交接 ?? new Date().toISOString();
  fs.writeFileSync(
    path.join(目录, "记忆", "私有记忆.md"),
    [
      "# 私有记忆",
      "",
      "## 核心职责",
      "",
      `- 会${名字}`,
      "",
      "## §〇 当前交接",
      "",
      `上次交接：${交接时间}`,
      "当前项目：测试项目",
      "记忆变更：没有",
      "下一步与卡点：没有",
      "全貌：测试板块",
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

async function 准备根({ 板块们 = ["锤子", "版本之子"], 上次交接 } = {}) {
  const 临时 = await 造临时根();
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of 板块们) 造板块(临时.根, 名字, { 上次交接 });
  for (const 名字 of 插件名单) 复制插件(临时.根, 名字);
  return 临时;
}

// 用 Node 自带的 http，不用 fetch：叹生被杀掉/重启时，undici 偶尔会抛
// setTypeOfService EINVAL，把测试弄成假红。http.request 稳定得多。
function 叫(临时, 能力名, 参数 = {}) {
  return new Promise((解决, 拒绝) => {
    const 体 = JSON.stringify(参数 ?? {});
    const 请求 = http.request(
      {
        hostname: "127.0.0.1",
        port: 临时.端口,
        path: `/${encodeURIComponent("能力")}/${encodeURIComponent(能力名)}`,
        method: "POST",
        agent: false,
        timeout: 10000,
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(体),
        },
      },
      (响应) => {
        const 块 = [];
        响应.on("data", (段) => 块.push(段));
        响应.on("end", () => {
          const 文本 = Buffer.concat(块).toString("utf8");
          let 结果;
          try {
            结果 = 文本 ? JSON.parse(文本) : null;
          } catch {
            结果 = 文本;
          }
          if (响应.statusCode < 200 || 响应.statusCode >= 300) {
            const 错误 = typeof 结果 === "object" && 结果 ? (结果.错误 ?? 结果) : 结果;
            拒绝(
              new Error(
                `能力「${能力名}」没调通：${typeof 错误 === "string" ? 错误 : JSON.stringify(错误)}`,
              ),
            );
            return;
          }
          解决(结果);
        });
      },
    );
    请求.on("error", 拒绝);
    请求.on("timeout", () => 请求.destroy(new Error(`能力「${能力名}」请求超时`)));
    请求.end(体);
  });
}

function 起叹生(临时) {
  const 子 = spawn(
    "bash",
    [
      path.join(项目根, "bin", "start"),
      "--根",
      临时.根,
      "--配置",
      临时.配置路径,
    ],
    {
      cwd: 项目根,
      env: { ...process.env, TANSHENG_ROOT: 临时.根, TANSHENG_CONFIG: 临时.配置路径 },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let 输出 = "";
  子.stdout.on("data", (段) => {
    输出 += 段;
  });
  子.stderr.on("data", (段) => {
    输出 += 段;
  });
  return { 子, 取输出: () => 输出 };
}

async function 停子(子) {
  if (!子 || 子.exitCode !== null) return;
  子.kill("SIGTERM");
  await new Promise((解决) => {
    const 定时 = setTimeout(() => {
      try {
        子.kill("SIGKILL");
      } catch {
        // 已经退了就算了。
      }
      解决();
    }, 8000);
    子.once("exit", () => {
      clearTimeout(定时);
      解决();
    });
  });
}

async function 等叹生起来(临时, 数量) {
  await 等异步(
    async () => {
      const 列表 = await 叫(临时, "板块.列表");
      return (
        Array.isArray(列表) &&
        列表.length === 数量 &&
        列表.every((项) => 项.状态 === "在")
      );
    },
    30000,
    "等叹生和板块常驻对话起来",
  );
}

function 台账路径(根) {
  return path.join(根, "共享", "台账", "消息.jsonl");
}

function 读台账(根) {
  const 文件 = 台账路径(根);
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 写台账(根, 行们) {
  fs.mkdirSync(path.dirname(台账路径(根)), { recursive: true });
  fs.writeFileSync(
    台账路径(根),
    行们.map((行) => JSON.stringify(行)).join("\n") + "\n",
    "utf8",
  );
}

function 读动作(根) {
  const 文件 = path.join(根, "data", "插件", "看门狗", "动作.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 读文件(根, 相对) {
  return fs.readFileSync(path.join(根, 相对), "utf8");
}

function 追加事件(根, 事件) {
  const 文件 = path.join(根, "data", "插件", "看门狗", "事件.jsonl");
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.appendFileSync(文件, `${JSON.stringify(事件)}\n`, "utf8");
}

function 写设置文件(临时, 覆盖) {
  const 文件 = path.join(
    临时.根,
    `看门狗设置-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  fs.writeFileSync(文件, JSON.stringify(覆盖, null, 2), "utf8");
  return 文件;
}

function 跑看门狗一次(临时, 覆盖 = {}) {
  const 设置文件 = 写设置文件(临时, 覆盖);
  return spawnSync(
    process.execPath,
    [
      path.join(项目根, "bin", "watchdog"),
      "--一次",
      "--根",
      临时.根,
      "--配置",
      临时.配置路径,
    ],
    {
      cwd: 项目根,
      encoding: "utf8",
      timeout: 60000,
      env: { ...process.env, 叹生_看门狗设置: 设置文件 },
    },
  );
}

function 起看门狗(临时, 覆盖 = {}) {
  const 设置文件 = 写设置文件(临时, 覆盖);
  const 子 = spawn(
    process.execPath,
    [
      path.join(项目根, "bin", "watchdog"),
      "--根",
      临时.根,
      "--配置",
      临时.配置路径,
    ],
    {
      cwd: 项目根,
      env: { ...process.env, 叹生_看门狗设置: 设置文件 },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let 输出 = "";
  子.stdout.on("data", (段) => {
    输出 += 段;
  });
  子.stderr.on("data", (段) => {
    输出 += 段;
  });
  return { 子, 取输出: () => 输出 };
}

async function 等心跳(临时, 看门狗) {
  await 等(
    () => {
      const 文件 = path.join(临时.根, "data", "插件", "看门狗", "运行.json");
      if (!fs.existsSync(文件)) return false;
      try {
        return JSON.parse(fs.readFileSync(文件, "utf8")).pid === 看门狗.子.pid;
      } catch {
        return false;
      }
    },
    10000,
    "等看门狗心跳",
  );
}

async function 发派单(临时, { 谁 = "锤子", 给谁 = "版本之子", 同一件事 } = {}) {
  const 列表 = await 叫(临时, "板块.列表");
  const 对方 = 列表.find((项) => 项.名字 === 给谁);
  assert.ok(对方, `找不到板块「${给谁}」`);
  await 叫(临时, "发动机.假模型.排回答", {
    对话编号: 对方.对话编号,
    回答: [{ 文字: "收到了" }],
  });
  const 结果 = await 叫(临时, "交流.发", {
    对方: 给谁,
    类型: "派单",
    现象: "测试现象",
    照哪做: "照测试单做",
    怎么验: "跑测试",
    回一句: "回一句",
    ...(同一件事 ? { 同一件事 } : {}),
    调用者: { 名字: 谁 },
  });
  assert.equal(结果.结果, "已送达", JSON.stringify(结果));
  return 结果;
}

function 快照目录(根) {
  const 结果 = [];
  const 栈 = [根];
  while (栈.length > 0) {
    const 当前 = 栈.pop();
    for (const 项 of fs.readdirSync(当前, { withFileTypes: true })) {
      const 位置 = path.join(当前, 项.name);
      const 相对 = path.relative(根, 位置).split(path.sep).join("/");
      if (项.isDirectory()) {
        结果.push(`D ${相对}`);
        栈.push(位置);
      } else if (项.isFile()) {
        const 状态 = fs.statSync(位置);
        结果.push(`F ${相对} ${状态.size} ${状态.mtimeMs}`);
      }
    }
  }
  return 结果.sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
}

test("1. 没送达的单重送 3 次后停，间隔递增", async () => {
  const 临时 = await 准备根();
  let 叹生;
  try {
    叹生 = 起叹生(临时);
    await 等叹生起来(临时, 2);

    const 派单 = await 发派单(临时, { 同一件事: "事-重送" });
    const 列表 = await 叫(临时, "板块.列表");
    const 对方 = 列表.find((项) => 项.名字 === "版本之子");
    await 叫(临时, "发动机.关对话", { 对话编号: 对方.对话编号 });

    const 全部 = 读台账(临时.根);
    const 发出 = 全部.find((行) => 行.编号 === 派单.消息编号 && 行.动作 === "发出");
    assert.ok(发出, "台账里应该有一条发出");
    const 旧失败 = {
      ...发出,
      动作: "送达失败",
      时间: new Date(Date.now() - 60 * 1000).toISOString(),
      原因: "测试：对方没起来",
    };
    写台账(临时.根, [
      ...全部.filter((行) => 行.编号 !== 派单.消息编号),
      发出,
      旧失败,
    ]);

    const 设置 = {
      重送间隔分钟: [0.001, 0.002, 0.003],
      重送最多次: 3,
      回执超时分钟: 60,
      空转一小时轮数: 999,
      连续失败停: 99,
    };

    let 结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    await 等(
      () => 读动作(临时.根).filter((行) => 行.动作 === "重送" && 行.对象 === 派单.消息编号).length === 1,
      10000,
      "等第一次重送",
    );

    await new Promise((解决) => setTimeout(解决, 300));
    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    await 等(
      () => 读动作(临时.根).filter((行) => 行.动作 === "重送" && 行.对象 === 派单.消息编号).length === 2,
      10000,
      "等第二次重送",
    );

    await new Promise((解决) => setTimeout(解决, 700));
    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    await 等(
      () => 读动作(临时.根).filter((行) => 行.动作 === "重送" && 行.对象 === 派单.消息编号).length === 3,
      10000,
      "等第三次重送",
    );

    // 第四次立刻扫，已经到 3 次，不该再送。
    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    const 重送动作们 = 读动作(临时.根).filter(
      (行) => 行.动作 === "重送" && 行.对象 === 派单.消息编号,
    );
    assert.equal(重送动作们.length, 3, "最多重送 3 次");
    assert.ok(
      重送动作们.every((行) => 行.成功 === false),
      "对方对话关着，三次重送都应该失败（但看门狗继续活着）",
    );

    const 时间们 = 重送动作们.map((行) => Date.parse(行.时间));
    assert.ok(
      时间们[1] - 时间们[0] >= 200,
      `第二次重送应该等够了再送：${JSON.stringify(时间们)}`,
    );
    assert.ok(
      时间们[2] - 时间们[1] >= 500,
      `第三次重送应该等得更久：${JSON.stringify(时间们)}`,
    );

    const 失败行们 = 读台账(临时.根).filter(
      (行) => 行.编号 === 派单.消息编号 && 行.动作 === "送达失败",
    );
    assert.ok(失败行们.length >= 4, "初始一次 + 3 次重送失败都要记进台账");
  } finally {
    if (叹生) await 停子(叹生.子);
    临时.清理();
  }
});

test("2. 超时没回执：催一次；再扫进待办板，只一行", async () => {
  const 临时 = await 准备根();
  let 叹生;
  try {
    叹生 = 起叹生(临时);
    await 等叹生起来(临时, 2);

    const 派单 = await 发派单(临时, { 同一件事: "事-回执" });
    const 全部 = 读台账(临时.根);
    const 发出 = 全部.find((行) => 行.编号 === 派单.消息编号 && 行.动作 === "发出");
    assert.ok(发出);
    const 送达 = {
      ...发出,
      动作: "送达",
      时间: new Date(Date.now() - 61 * 60 * 1000).toISOString(),
    };
    写台账(临时.根, [
      ...全部.filter((行) => 行.编号 !== 派单.消息编号),
      发出,
      送达,
    ]);

    const 设置 = {
      回执超时分钟: 30,
      重送最多次: 0,
      空转一小时轮数: 999,
      连续失败停: 99,
    };

    let 结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    await 等(
      () => 读台账(临时.根).some((行) => 行.编号 === 派单.消息编号 && 行.动作 === "催"),
      10000,
      "等催回执",
    );
    assert.equal(
      读文件(临时.根, "共享/待办板.md").split("\n").filter((行) => 行.includes("一条回执")).length,
      0,
      "第一次只催，不进待办板",
    );

    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    const 待办 = 读文件(临时.根, "共享/待办板.md");
    assert.equal(
      待办.split("\n").filter((行) => 行.includes("欠回执：版本之子有 1 张单超时没回")).length,
      1,
      "催过还不回，按板块汇总进待办板一行",
    );
    assert.equal(
      待办.split("\n").filter((行) => 行.includes("要主人处理：版本之子欠锤子一条回执")).length,
      0,
      "不该再一单一行",
    );

    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.equal(
      读文件(临时.根, "共享/待办板.md")
        .split("\n")
        .filter((行) => 行.includes("欠回执：版本之子有 1 张单超时没回")).length,
      1,
      "同一板块只许一行",
    );
    const 动作们 = 读动作(临时.根);
    assert.equal(动作们.filter((行) => 行.动作 === "催回执").length, 1);
    assert.equal(动作们.filter((行) => 行.动作 === "回执超时").length, 1);
  } finally {
    if (叹生) await 停子(叹生.子);
    临时.清理();
  }
});

test("2b. 三张锤子超时没回：待办板只一行汇总、数字是 3；回执都到了就消失", async () => {
  const 临时 = await 造临时根();
  try {
    const 现在 = new Date();
    const 很早 = new Date(现在.getTime() - 61 * 60 * 1000).toISOString();
    const 催时 = new Date(现在.getTime() - 40 * 60 * 1000).toISOString();
    const 基础 = (编号) => ({
      编号,
      谁: "脑壳",
      给谁: "锤子",
      类型: "派单",
      同一件事: `事-${编号}`,
      要回执: true,
    });
    const 编号们 = ["M-1", "M-2", "M-3"];
    const 台账 = [];
    for (const 编号 of 编号们) {
      台账.push({ ...基础(编号), 动作: "发出", 时间: 很早 });
      台账.push({ ...基础(编号), 动作: "送达", 时间: 很早 });
      台账.push({ ...基础(编号), 动作: "催", 时间: 催时 });
    }
    写台账(临时.根, 台账);

    async function 假叫(能力名) {
      if (能力名 === "板块.列表") return { 成功: true, 没在跑: false, 结果: [] };
      return { 成功: false, 没在跑: false, 错误: `自检没准备这个能力：${能力名}` };
    }

    const 设置 = {
      回执超时分钟: 30,
      重送最多次: 0,
      空转一小时轮数: 999,
      连续失败停: 99,
    };
    await 扫一遍({ 根: 临时.根, 设置, 叫能力: 假叫, 现在 });

    const 待办 = 读文件(临时.根, "共享/待办板.md");
    const 汇总行们 = 待办.split("\n").filter((行) => 行.includes("欠回执：锤子"));
    assert.equal(汇总行们.length, 1, `三张单只许一行汇总：\n${待办}`);
    assert.match(汇总行们[0], /欠回执：锤子有 3 张单超时没回/);
    assert.equal(
      待办.split("\n").filter((行) => 行.includes("要主人处理：锤子欠脑壳一条回执")).length,
      0,
      "不该再一单一行",
    );

    // 三条回执都到了：写销账，下一轮汇总数字变 0，这一行要拿掉。
    const 后来的 = new Date(现在.getTime() + 60 * 1000);
    const 全台账 = [
      ...台账,
      ...编号们.map((编号) => ({
        ...基础(编号),
        动作: "销账",
        时间: 后来的.toISOString(),
        要回执: false,
      })),
    ];
    写台账(临时.根, 全台账);
    await 扫一遍({ 根: 临时.根, 设置, 叫能力: 假叫, 现在: 后来的 });

    const 待办后 = 读文件(临时.根, "共享/待办板.md");
    assert.equal(
      待办后.split("\n").filter((行) => 行.includes("欠回执：锤子")).length,
      0,
      `回执都到了，汇总行要消失：\n${待办后}`,
    );
  } finally {
    临时.清理();
  }
});

test("3. 空转、连续失败 3 次：各进待办板一行，不再重送", async () => {
  const 临时 = await 造临时根();
  try {
    const 现在 = new Date().toISOString();
    const 基础 = {
      编号: "M-坏",
      时间: 现在,
      谁: "锤子",
      给谁: "版本之子",
      类型: "派单",
      同一件事: "事-坏",
      要回执: true,
    };
    写台账(临时.根, [
      { ...基础, 动作: "发出" },
      { ...基础, 动作: "送达失败", 原因: "第一次坏了" },
      { ...基础, 动作: "送达失败", 原因: "第二次坏了" },
      { ...基础, 动作: "送达失败", 原因: "第三次坏了" },
    ]);
    for (let 序 = 0; 序 < 3; 序++) {
      追加事件(临时.根, {
        时间: 现在,
        事件: "对话.说完了",
        对话编号: "板块-锤子",
        名字: "板块-锤子",
      });
    }

    const 设置 = {
      空转一小时轮数: 2,
      连续失败停: 3,
      回执超时分钟: 60,
      重送最多次: 3,
    };

    let 结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    const 待办 = 读文件(临时.根, "共享/待办板.md");
    assert.match(待办, /要主人处理：锤子可能在空转/);
    assert.match(待办, /要主人处理：同一件事「事-坏」连续失败 3 次，已停止重送/);

    const 动作们 = 读动作(临时.根);
    assert.ok(动作们.some((行) => 行.动作 === "空转"));
    assert.ok(动作们.some((行) => 行.动作 === "连续失败"));
    assert.ok(
      !动作们.some((行) => 行.动作 === "重送" && 行.对象 === "M-坏"),
      "连续失败 3 次以后不该再安排重送",
    );

    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    const 待办2 = 读文件(临时.根, "共享/待办板.md");
    assert.equal(
      待办2.split("\n").filter((行) => 行.includes("要主人处理：锤子可能在空转")).length,
      1,
      "空转只加一行",
    );
    assert.equal(
      待办2
        .split("\n")
        .filter((行) => 行.includes("要主人处理：同一件事「事-坏」连续失败 3 次")).length,
      1,
      "连续失败只加一行",
    );
    const 动作们2 = 读动作(临时.根);
    assert.equal(动作们2.filter((行) => 行.动作 === "空转").length, 1);
    assert.equal(动作们2.filter((行) => 行.动作 === "连续失败").length, 1);
  } finally {
    临时.清理();
  }
});

test("4. 对话.卡死：看门狗自动换会话，新对话开场有交接，旧记录还在", async () => {
  const 临时 = await 准备根({ 板块们: ["锤子"] });
  let 叹生;
  try {
    叹生 = 起叹生(临时);
    await 等叹生起来(临时, 1);
    const 列表 = await 叫(临时, "板块.列表");
    const 锤子 = 列表.find((项) => 项.名字 === "锤子");

    await 叫(临时, "发动机.假模型.排回答", {
      对话编号: 锤子.对话编号,
      回答: [{ 文字: "好" }],
    });
    await 叫(临时, "发动机.发一句话", { 对话编号: 锤子.对话编号, 文字: "预热" });
    await 等异步(
      async () => Boolean((await 叫(临时, "发动机.看对话", { 对话编号: 锤子.对话编号 })).记录文件),
      10000,
      "等旧对话落盘",
    );
    const 旧记录 = (await 叫(临时, "发动机.看对话", { 对话编号: 锤子.对话编号 }))
      .记录文件;
    assert.ok(旧记录 && fs.existsSync(旧记录), "旧对话记录文件应该已经在了");

    追加事件(临时.根, {
      时间: new Date().toISOString(),
      事件: "对话.卡死",
      对话编号: 锤子.对话编号,
      名字: "板块-锤子",
      原因: "测试卡死",
    });

    const 设置 = {
      补写等待秒: 5,
      补写检查秒: 0.1,
      忙等待秒: 10,
      忙检查秒: 0.1,
      换会话超时秒: 60,
      回执超时分钟: 60,
      空转一小时轮数: 999,
      连续失败停: 99,
    };

    let 结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);

    const 对话文件 = JSON.parse(读文件(临时.根, "板块/锤子/.对话.json"));
    assert.notEqual(对话文件.对话编号, 锤子.对话编号, "应该换成新对话");
    assert.ok(fs.existsSync(旧记录), "旧对话记录文件必须还在（只停不删）");
    await assert.rejects(
      叫(临时, "发动机.看对话", { 对话编号: 锤子.对话编号 }),
      /找不到对话/,
      "旧对话应该已经停了",
    );
    const 新看 = await 叫(临时, "发动机.看对话", { 对话编号: 对话文件.对话编号 });
    assert.ok(新看, "新对话应该在跑");

    const 归档 = 读文件(临时.根, "板块/锤子/记忆/归档/会话归档.jsonl")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    const 最后归档 = 归档.at(-1);
    assert.equal(最后归档.状态, "已归档");
    assert.equal(最后归档.旧对话编号, 锤子.对话编号);
    assert.match(最后归档.开场提示词, /当前项目：测试项目/);
    assert.match(最后归档.开场提示词, /上次交接/);

    assert.match(读文件(临时.根, "共享/通知板.md"), /锤子换了会话/);

    const 动作们 = 读动作(临时.根);
    assert.ok(
      动作们.some((行) => 行.动作 === "卡死换会话" && 行.成功 === true),
      `应该记一笔成功的卡死换会话：${JSON.stringify(动作们)}`,
    );

    // 再扫一次：同一个卡死事件不重复换。
    结果 = 跑看门狗一次(临时, 设置);
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    const 对话文件2 = JSON.parse(读文件(临时.根, "板块/锤子/.对话.json"));
    assert.equal(对话文件2.对话编号, 对话文件.对话编号, "不该再换一次");
  } finally {
    if (叹生) await 停子(叹生.子);
    临时.清理();
  }
});

test("5. bin/rotate 不带 --go：只打印计划，什么都没动", async () => {
  const 临时 = await 准备根({ 板块们: ["锤子"] });
  try {
    const 前 = 快照目录(临时.根);
    const 结果 = spawnSync(
      process.execPath,
      [
        path.join(项目根, "bin", "rotate"),
        "锤子",
        "--根",
        临时.根,
        "--配置",
        临时.配置路径,
      ],
      { cwd: 项目根, encoding: "utf8", timeout: 30000 },
    );
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /什么都没动/);
    assert.match(结果.stdout, /会开一条新对话/);

    const 后 = 快照目录(临时.根);
    assert.deepEqual(后, 前, "不带 --go 不该动任何文件");
    assert.ok(
      !fs.existsSync(path.join(临时.根, "板块", "锤子", ".对话.json")),
      "不带 --go 不该写 .对话.json",
    );
  } finally {
    临时.清理();
  }
});

test("6. 交接 3 小时没更新：rotate --go 先让它补写，再换", async () => {
  const 三小时前 = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const 临时 = await 准备根({ 板块们: ["锤子"], 上次交接: 三小时前.toISOString() });
  const 记忆路径 = path.join(临时.根, "板块", "锤子", "记忆", "私有记忆.md");
  fs.utimesSync(记忆路径, 三小时前, 三小时前);

  let 叹生;
  try {
    叹生 = 起叹生(临时);
    await 等叹生起来(临时, 1);
    const 列表 = await 叫(临时, "板块.列表");
    const 锤子 = 列表.find((项) => 项.名字 === "锤子");

    const 旧私有 = fs.readFileSync(记忆路径, "utf8");
    const 新私有 = 旧私有.replace(
      /上次交接：.*/,
      `上次交接：${new Date().toISOString()}`,
    );
    await 叫(临时, "发动机.假模型.排回答", {
      对话编号: 锤子.对话编号,
      回答: [
        {
          工具: "write",
          参数: {
            path: "板块/锤子/记忆/私有记忆.md",
            content: 新私有,
          },
        },
        { 文字: "交接写好了" },
      ],
    });

    const 设置文件 = 写设置文件(临时, {
      补写等待秒: 10,
      补写检查秒: 0.1,
      忙等待秒: 10,
      忙检查秒: 0.1,
      换会话超时秒: 60,
      检查超时秒: 120,
    });
    const 结果 = spawnSync(
      process.execPath,
      [
        path.join(项目根, "bin", "rotate"),
        "锤子",
        "--go",
        "--根",
        临时.根,
        "--配置",
        临时.配置路径,
      ],
      {
        cwd: 项目根,
        encoding: "utf8",
        timeout: 90000,
        env: { ...process.env, 叹生_看门狗设置: 设置文件 },
      },
    );
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /先让它补写/);
    assert.match(结果.stdout, /换会话完成/);

    const 对话文件 = JSON.parse(读文件(临时.根, "板块/锤子/.对话.json"));
    assert.notEqual(对话文件.对话编号, 锤子.对话编号, "补写完应该换成新对话");

    const 新看 = await 叫(临时, "发动机.看对话", { 对话编号: 对话文件.对话编号 });
    assert.ok(新看, "新对话应该在跑");

    // 旧对话记录里应该有「先写交接」这句。
    const 旧对话文件 = 读文件(临时.根, "板块/锤子/记忆/归档/会话归档.jsonl")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行))
      .at(-1);
    assert.ok(旧对话文件.旧记录文件, "归档记录里应该写旧对话记录文件");
    const 旧记录全文 = fs.readFileSync(path.join(临时.根, 旧对话文件.旧记录文件), "utf8");
    assert.match(旧记录全文, /先写交接/);

    assert.match(旧对话文件.开场提示词, /当前项目：测试项目/);
    assert.match(读文件(临时.根, "共享/通知板.md"), /锤子换了会话/);
  } finally {
    if (叹生) await 停子(叹生.子);
    临时.清理();
  }
});

test("6b. 体检里别的项不对（备份目的地没配）不影响换会话", async () => {
  const 临时 = await 准备根({ 板块们: ["锤子"] });
  let 叹生;
  try {
    叹生 = 起叹生(临时);
    await 等叹生起来(临时, 1);

    const 配置 = JSON.parse(读文件(临时.根, "config/本机.json"));
    assert.equal(
      Object.hasOwn(配置, "备份目的地"),
      false,
      "这个测试根要故意不配备份目的地",
    );
    const 查 = spawnSync(
      process.execPath,
      [path.join(项目根, "bin", "check"), "--根", 临时.根],
      { cwd: 项目根, encoding: "utf8", timeout: 60000 },
    );
    assert.equal(查.status, 1, `${查.stdout}\n${查.stderr}`);
    assert.match(查.stdout, /备份目的地没配/, "体检里要有一项和换会话无关的不过");

    const 列表 = await 叫(临时, "板块.列表");
    const 锤子 = 列表.find((项) => 项.名字 === "锤子");
    const 设置文件 = 写设置文件(临时, {
      补写等待秒: 10,
      补写检查秒: 0.1,
      忙等待秒: 10,
      忙检查秒: 0.1,
      换会话超时秒: 60,
      检查超时秒: 120,
    });
    const 结果 = spawnSync(
      process.execPath,
      [
        path.join(项目根, "bin", "rotate"),
        "锤子",
        "--go",
        "--根",
        临时.根,
        "--配置",
        临时.配置路径,
      ],
      {
        cwd: 项目根,
        encoding: "utf8",
        timeout: 90000,
        env: { ...process.env, 叹生_看门狗设置: 设置文件 },
      },
    );
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /换会话完成/);
    assert.match(结果.stdout, /板块已经认领新对话/, "换完要让板块先认领新对话");

    const 对话文件 = JSON.parse(读文件(临时.根, "板块/锤子/.对话.json"));
    assert.notEqual(对话文件.对话编号, 锤子.对话编号, "应该换成新对话");
    const 身份卡 = 读文件(临时.根, "板块/锤子/身份卡.md");
    assert.match(身份卡, /^程序生成，手改无效$/m);
    assert.ok(
      身份卡.includes(`- 常驻对话：${对话文件.对话编号}`),
      `身份卡里的常驻对话应该是新编号：\n${身份卡}`,
    );

    const 待办 = 读文件(临时.根, "共享/待办板.md");
    assert.equal(
      待办
        .split(/\r?\n/)
        .filter((行) => /锤子换会话后体检有 1 项不对/.test(行)).length,
      1,
      `体检只有备份这一项不对，要记一行待办：\n${待办}`,
    );
    assert.doesNotMatch(待办, /重新生成身份卡失败/, "别的体检项不该算成身份卡失败");
  } finally {
    if (叹生) await 停子(叹生.子);
    临时.清理();
  }
});

test("7. 杀掉主进程，看门狗还在；主进程起来后补做中断的派单", async () => {
  const 临时 = await 准备根();
  let 叹生;
  let 看门狗;
  try {
    叹生 = 起叹生(临时);
    try {
      await 等叹生起来(临时, 2);
    } catch (错误) {
      console.error(`第一次叹生没起来，输出：\n${叹生.取输出()}`);
      try {
        console.error(`板块.列表：${JSON.stringify(await 叫(临时, "板块.列表"))}`);
      } catch (列表错误) {
        console.error(`板块.列表失败：${列表错误?.stack ?? 列表错误}`);
      }
      const 运行日志 = path.join(临时.根, "data", "插件", "板块", "运行.jsonl");
      if (fs.existsSync(运行日志)) console.error(`板块运行日志：\n${fs.readFileSync(运行日志, "utf8")}`);
      const 模块日志 = path.join(临时.根, "data", "日志");
      if (fs.existsSync(模块日志)) {
        for (const 文件 of fs.readdirSync(模块日志)) {
          console.error(`日志 ${文件}：\n${fs.readFileSync(path.join(模块日志, 文件), "utf8")}`);
        }
      }
      throw 错误;
    }
    const 派单 = await 发派单(临时, { 同一件事: "事-重启" });

    // 假装上次扫描发生在这次启动之后，且这次启动已经处理过。
    const 事件们 = fs
      .readFileSync(path.join(临时.根, "data", "插件", "看门狗", "事件.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    const 启动 = 事件们.filter((件) => 件.事件 === "叹生启动").at(-1);
    assert.ok(启动, "应该有叹生启动事件");
    fs.mkdirSync(path.join(临时.根, "data", "插件", "看门狗"), { recursive: true });
    fs.writeFileSync(
      path.join(临时.根, "data", "插件", "看门狗", "上次扫描.json"),
      JSON.stringify(
        { 时间: new Date().toISOString(), 启动事件已处理: 启动.时间 },
        null,
        2,
      ),
      "utf8",
    );

    const 设置 = {
      间隔秒: 0.2,
      回执超时分钟: 60,
      重送间隔分钟: [5, 10, 15],
      空转一小时轮数: 999,
      连续失败停: 99,
    };
    看门狗 = 起看门狗(临时, 设置);
    await 等心跳(临时, 看门狗);
    const 体检前 = await 体检({ 根: 临时.根 });
    assert.ok(
      !体检前.some((项) => String(项).includes("看门狗没在跑")),
      `看门狗在跑时不该报没在跑：${JSON.stringify(体检前)}`,
    );

    await 停子(叹生.子);
    await new Promise((解决) => setTimeout(解决, 500));
    assert.equal(看门狗.子.exitCode, null, "叹生挂了，看门狗进程还应该活着");
    process.kill(看门狗.子.pid, 0);

    叹生 = 起叹生(临时);
    try {
      await 等叹生起来(临时, 2);
    } catch (错误) {
      console.error(`重启后叹生没起来，输出：\n${叹生.取输出()}`);
      throw 错误;
    }

    await 等(
      () =>
        读动作(临时.根).some(
          (行) => 行.动作 === "重启续派" && 行.对象 === 派单.消息编号 && 行.成功 === true,
        ),
      30000,
      "等看门狗补做中断的派单",
    );

    const 送达们 = 读台账(临时.根).filter(
      (行) => 行.编号 === 派单.消息编号 && 行.动作 === "送达",
    );
    assert.ok(送达们.length >= 2, "重启后应该再叫醒一次对方");

    await 停子(看门狗.子);
    看门狗 = null;
    const 体检后 = await 体检({ 根: 临时.根 });
    assert.ok(
      体检后.some((项) => String(项).includes("看门狗没在跑")),
      `看门狗停了应该报没在跑：${JSON.stringify(体检后)}`,
    );
  } finally {
    if (看门狗) await 停子(看门狗.子);
    if (叹生) await 停子(叹生.子);
    临时.清理();
  }
});

test("9. 每周宪法改动进待办板；占用 ≥80% 给板块自己发提醒，只提醒一次", async () => {
  const 临时 = await 造临时根();
  try {
    const 现在 = new Date();
    const 八天前 = new Date(现在.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const 数据 = path.join(临时.根, "data", "插件", "看门狗");
    fs.mkdirSync(数据, { recursive: true });
    fs.writeFileSync(
      path.join(数据, "上次每周.json"),
      JSON.stringify({ 时间: 八天前 }, null, 2),
      "utf8",
    );
    const 宪法改动 = path.join(临时.根, "共享", "台账", "宪法改动.jsonl");
    fs.mkdirSync(path.dirname(宪法改动), { recursive: true });
    fs.writeFileSync(
      宪法改动,
      `${JSON.stringify({
        时间: 现在.toISOString(),
        板块: "锤子",
        文件夹: "锤子",
        谁: "板块-锤子",
        改前: "sha256:aaaa",
        改后: "sha256:bbbb",
      })}\n`,
      "utf8",
    );

    const 发出去的 = [];
    async function 假叫(能力名, 参数 = {}) {
      if (能力名 === "板块.列表") {
        return {
          成功: true,
          没在跑: false,
          结果: [{ 名字: "锤子", 文件夹: "锤子", 对话编号: "板块-锤子", 状态: "在" }],
        };
      }
      if (能力名 === "发动机.看对话") {
        return {
          成功: true,
          没在跑: false,
          结果: { 名字: "锤子", 忙: false, 占用: { 百分比: 85 } },
        };
      }
      if (能力名 === "发动机.发一句话") {
        发出去的.push(参数);
        return { 成功: true, 没在跑: false, 结果: { 已收下: true } };
      }
      return { 成功: false, 没在跑: false, 错误: `自检没准备这个能力：${能力名}` };
    }

    const 设置 = {
      每周秒: 604800,
      压力提醒百分比: 80,
      空转一小时轮数: 999,
      连续失败停: 99,
    };

    await 扫一遍({ 根: 临时.根, 设置, 叫能力: 假叫, 现在 });
    const 待办 = 读文件(临时.根, "共享/待办板.md");
    assert.equal(
      待办.split("\n").filter((行) => /这周改过的宪法：锤子（\d{4}-\d{2}-\d{2}）/.test(行))
        .length,
      1,
      "每周宪法改动要进待办板一行",
    );
    assert.equal(发出去的.length, 1, "压力到 80% 要给板块发一句");
    assert.equal(发出去的[0].对话编号, "板块-锤子");
    assert.match(发出去的[0].文字, /先把交接写新鲜/);

    const 动作们 = 读动作(临时.根);
    assert.ok(动作们.some((行) => 行.动作 === "每周宪法" && 行.成功 === true));
    assert.ok(动作们.some((行) => 行.动作 === "压力提醒" && 行.成功 === true));

    // 再扫一遍：同一周不重复列，同一条对话不重复提醒。
    await 扫一遍({ 根: 临时.根, 设置, 叫能力: 假叫, 现在 });
    assert.equal(
      读文件(临时.根, "共享/待办板.md")
        .split("\n")
        .filter((行) => /这周改过的宪法：锤子（\d{4}-\d{2}-\d{2}）/.test(行)).length,
      1,
      "同一周只列一行",
    );
    assert.equal(发出去的.length, 1, "同一条对话只提醒一次");
  } finally {
    临时.清理();
  }
});

test("10. 交接检查：五小节缺一不可，超过 4 KB 要报", () => {
  const 好 = [
    "上次交接：2026-11-03T00:00:00.000Z",
    "当前项目：测试",
    "记忆变更：没有",
    "下一步与卡点：没有",
    "全貌：测试",
  ].join("\n");
  assert.equal(检查交接(好).通过, true);
  assert.match(检查交接("上次交接：只有一节").问题.join("；"), /缺这几小节/);
  assert.match(检查交接("长".repeat(5000)).问题.join("；"), /超过上限/);
});

test("8. 体检：事件/动作文件坏行要报；没起过看门狗不报", async () => {
  const 临时 = await 造临时根();
  try {
    const 数据 = path.join(临时.根, "data", "插件", "看门狗");
    fs.mkdirSync(数据, { recursive: true });
    fs.writeFileSync(
      path.join(数据, "事件.jsonl"),
      `${JSON.stringify({ 时间: new Date().toISOString(), 事件: "叹生启动" })}\n`,
      "utf8",
    );
    fs.writeFileSync(
      path.join(数据, "动作.jsonl"),
      `${JSON.stringify({ 时间: new Date().toISOString(), 动作: "看门狗启动", 对象: "进程", 结果: "ok" })}\n`,
      "utf8",
    );

    const 没问题 = await 体检({ 根: 临时.根 });
    assert.deepEqual(没问题, [], `没起过看门狗不该报：${JSON.stringify(没问题)}`);

    fs.appendFileSync(path.join(数据, "事件.jsonl"), "{坏行\n", "utf8");
    fs.appendFileSync(path.join(数据, "动作.jsonl"), "不是 JSON\n", "utf8");
    const 有问题 = await 体检({ 根: 临时.根 });
    assert.ok(
      有问题.some((项) => String(项).includes("事件文件") && String(项).includes("不是合法 JSON")),
      `事件文件坏行要报：${JSON.stringify(有问题)}`,
    );
    assert.ok(
      有问题.some((项) => String(项).includes("动作文件") && String(项).includes("不是合法 JSON")),
      `动作文件坏行要报：${JSON.stringify(有问题)}`,
    );

    fs.writeFileSync(
      path.join(数据, "运行.json"),
      JSON.stringify(
        {
          pid: 999999,
          启动时间: new Date().toISOString(),
          最近扫描: new Date().toISOString(),
          间隔秒: 600,
        },
        null,
        2,
      ),
      "utf8",
    );
    const 死了 = await 体检({ 根: 临时.根 });
    assert.ok(
      死了.some((项) => String(项).includes("看门狗没在跑")),
      `心跳里的进程不在了要报：${JSON.stringify(死了)}`,
    );
  } finally {
    临时.清理();
  }
});
