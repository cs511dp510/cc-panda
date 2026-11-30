// 12 对话基本功能的验收：换模型/思考、停止、引导、换会话、附件和图片、中文路径。
// 全部用真 pi + pi 自带的假模型，不联网、不花钱；文件都放临时目录。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  复制插件,
  等,
  等异步,
  找空闲端口,
  装插件,
  造临时根,
  项目根,
} from "./工具.mjs";

function 写文件(文件, 内容) {
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 内容, "utf8");
}

function 写json(文件, 内容) {
  写文件(文件, `${JSON.stringify(内容, null, 2)}\n`);
}

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆", "归档"), { recursive: true });
  fs.mkdirSync(path.join(目录, "记忆", "项目记忆"), { recursive: true });
  fs.mkdirSync(path.join(目录, "技能"), { recursive: true });
  写文件(path.join(目录, "名片.md"), `# ${名字}\n\n## 擅长什么\n\n- 会${名字}\n`);
  写文件(path.join(目录, "宪法.md"), `# ${名字}宪法\n\n板块宪法-${名字}\n`);
  写json(path.join(目录, "配置.json"), {
    名字,
    模型: { 提供方: "假", 型号: "假" },
    思考: "off",
  });
  写文件(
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
      `上次交接：${new Date().toISOString()}`,
      "当前项目：测试项目",
      "记忆变更：没有",
      "下一步与卡点：没有",
      "全貌：测试板块",
      "",
      "## §一 职责边界",
      "",
      `边界-${名字}`,
      "",
      "## §五 决策与坑",
      "",
      `坑-${名字}`,
      "",
    ].join("\n"),
  );
  return 目录;
}

async function 起环境({ 插件们 = ["发动机"], 板块们 = [], 额外配置 = {} } = {}) {
  const 临时 = await 造临时根({ 额外配置 });
  for (const 名字 of 板块们) 造板块(临时.根, 名字);
  for (const 名字 of 插件们) 复制插件(临时.根, 名字);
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

async function 等说完(环境, 对话编号, 毫秒 = 15000) {
  const 说完 = [];
  const 取消 = 环境.装好.总线.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });
  try {
    await 等(() => 说完.length > 0, 毫秒, "等这一轮说完");
    return 说完[0];
  } finally {
    取消();
  }
}

test("1. 可选模型来自 pi；换模型后看对话是新模型，配置写回并且有快照", async () => {
  const 环境 = await 起环境({ 插件们: ["发动机", "快照"], 板块们: ["锤子"] });
  try {
    const 开 = await 环境.能力("发动机.开对话");
    const 可选 = await 环境.能力("发动机.可选模型");
    const 换 = await 环境.能力("发动机.换模型");
    const 看 = await 环境.能力("发动机.看对话");

    const 清单 = await 可选({});
    assert.ok(Array.isArray(清单) && 清单.length >= 5, "可选模型至少要有设置里的五个");
    const deepseek = 清单.find((项) => 项.提供方 === "opencode-go" && 项.型号 === "deepseek-v4.1-flash");
    assert.ok(deepseek, "清单里要有 deepseek-v4.1-flash");
    assert.equal(deepseek.存在, true, "pi 1.5.0 的模型目录里要有它");
    assert.equal(typeof deepseek.名字, "string");
    assert.equal(typeof deepseek.能看图, "boolean");
    assert.ok(Array.isArray(deepseek.思考档位) && deepseek.思考档位.length > 0);
    assert.equal(typeof deepseek.登录了, "boolean");

    const 对话 = await 开({ 名字: "板块-锤子", 开场提示词: "你是锤子。", 模型: { 提供方: "假", 型号: "假" } });
    const 结果 = await 换({ 对话编号: 对话.对话编号, 提供方: "假", 型号: "假", 思考: "off" });
    assert.equal(结果.已换, true);
    assert.equal(结果.写回了, true, `配置要写回：${JSON.stringify(结果)}`);
    assert.equal(结果.模型.提供方, "假");
    assert.equal(结果.思考, "off");

    const 配置 = JSON.parse(fs.readFileSync(path.join(环境.临时.根, "板块", "锤子", "配置.json"), "utf8"));
    assert.deepEqual(配置.模型, { 提供方: "假", 型号: "假" });
    assert.equal(配置.思考, "off");

    const 信息 = await 看({ 对话编号: 对话.对话编号 });
    assert.equal(信息.模型.型号, "假");
    assert.equal(信息.思考, "off");

    const 快照 = await 环境.能力("快照.列表");
    const 快照们 = await 快照({ 路径: "板块/锤子/配置.json" });
    assert.ok(快照们.length >= 1, "写配置前要存快照");
  } finally {
    await 收(环境);
  }
});

test("2. 停：干活中能停，停下后看对话不忙；闲着再停返回「没在干活」", async () => {
  const 环境 = await 起环境();
  try {
    const 开 = await 环境.能力("发动机.开对话");
    const 排 = await 环境.能力("发动机.假模型.排回答");
    const 发 = await 环境.能力("发动机.发一句话");
    const 看 = await 环境.能力("发动机.看对话");
    const 停 = await 环境.能力("发动机.停");

    const 对话 = await 开({ 名字: "停一下", 开场提示词: "慢慢说。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({ 对话编号: 对话.对话编号, 回答: [{ 文字: "长".repeat(500) }] });
    const 出错 = [];
    const 取消 = 环境.装好.总线.订阅("对话.出错", (数据) => 出错.push(数据));
    try {
      await 发({ 对话编号: 对话.对话编号, 文字: "开始" });
      await 等异步(async () => (await 看({ 对话编号: 对话.对话编号 })).忙, 5000, "等它忙起来");

      const 停了 = await 停({ 对话编号: 对话.对话编号 });
      assert.equal(停了.已停, true);
      await 等异步(async () => !(await 看({ 对话编号: 对话.对话编号 })).忙, 5000, "停完要闲下来");
      const 再停 = await 停({ 对话编号: 对话.对话编号 });
      assert.equal(再停.已停, false);
      assert.equal(再停.说明, "没在干活");
      assert.deepEqual(出错, [], "主动停不算出错");
    } finally {
      取消();
    }
  } finally {
    await 收(环境);
  }
});

test("3. 引导：界面接口在对方忙时自动用插话", async () => {
  const 界面端口 = await 找空闲端口();
  const 环境 = await 起环境({
    插件们: ["发动机", "身份", "板块", "快照", "共享层", "界面接口"],
    板块们: ["锤子"],
    额外配置: {
      界面端口,
      界面接口: { 事件轮询毫秒: 100, 心跳毫秒: 500 },
    },
  });
  const 地址 = (路径) => `http://127.0.0.1:${环境.临时.界面端口}${路径}`;
  try {
    await 等异步(async () => {
      try {
        return (await fetch(地址("/状态"))).ok;
      } catch {
        return false;
      }
    }, 15000, "界面接口起来");
    const 板块们 = await (await 环境.能力("板块.列表"))({});
    const 锤子 = 板块们.find((项) => 项.名字 === "锤子");
    assert.ok(锤子?.对话编号, "锤子常驻对话要起来");
    const 排 = await 环境.能力("发动机.假模型.排回答");
    await 排({
      对话编号: 锤子.对话编号,
      回答: [{ 文字: "长".repeat(400) }, { 文字: "插话收到了" }],
    });
    const 发按钮 = (文字) =>
      fetch(地址("/按钮/发一句话"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ 板块: "锤子", 文字 }),
      }).then((响应) => 响应.json());

    const 第一 = await 发按钮("先做第一件");
    assert.equal(第一.已收下, true);
    await new Promise((解决) => setTimeout(解决, 300));
    const 第二 = await 发按钮("顺便看一下第二件");
    assert.equal(第二.对方忙, true, "第二句发出去时它应该还在干活");
    assert.equal(第二.方式, "插话", "忙的时候界面接口要自动用插话");

    const 可选 = await (await fetch(地址("/可选模型"))).json();
    assert.ok(Array.isArray(可选) && 可选.length >= 1);
    for (const 路径 of ["/对话/锤子", `/对话/${encodeURIComponent("锤子")}`]) {
      const 响应 = await fetch(地址(路径));
      assert.equal(响应.status, 200, `${路径} 中文不管编不编码都要认`);
    }
  } finally {
    await 收(环境);
  }
});

test("4. 换会话：交接合格才安排；这一轮说完换成，新对话开场带交接", async () => {
  const 环境 = await 起环境({
    插件们: ["发动机", "身份", "板块", "快照", "命令行"],
    板块们: ["锤子"],
  });
  const 旧环境 = process.env.叹生_看门狗设置;
  try {
    await 等异步(async () => {
      try {
        return (await fetch(`http://127.0.0.1:${环境.临时.端口}/状态`)).ok;
      } catch {
        return false;
      }
    }, 15000, "命令行接口起来");
    const 板块们 = await (await 环境.能力("板块.列表"))({});
    const 锤子 = 板块们.find((项) => 项.名字 === "锤子");
    assert.ok(锤子?.对话编号);

    const 换会话 = await 环境.能力("板块.换会话");
    const 安排 = await 换会话({ 调用者: { 对话编号: 锤子.对话编号, 名字: "板块-锤子" } });
    assert.equal(安排.要换, true, `交接合格应该安排：${JSON.stringify(安排)}`);
    assert.match(安排.说明, /这一轮说完就换/);

    const 设置文件 = path.join(环境.临时.根, "看门狗设置.json");
    写json(设置文件, {
      忙等待秒: 10,
      忙检查秒: 0.1,
      补写等待秒: 10,
      补写检查秒: 0.1,
      换会话超时秒: 60,
      检查超时秒: 120,
    });
    process.env.叹生_看门狗设置 = 设置文件;

    const 换了 = [];
    const 取消 = 环境.装好.总线.订阅("对话.换了", (数据) => 换了.push(数据));
    try {
      const 排 = await 环境.能力("发动机.假模型.排回答");
      await 排({ 对话编号: 锤子.对话编号, 回答: [{ 文字: "好，这段说完就换。" }] });
      const 发 = await 环境.能力("发动机.发一句话");
      await 发({
        对话编号: 锤子.对话编号,
        文字: "这一轮说完再换。",
      });
      await 等(() => 换了.length > 0, 60000, "换会话完成");
    } finally {
      取消();
    }

    const 事件 = 换了[0];
    assert.equal(事件.板块, "锤子");
    assert.equal(事件.旧对话编号, 锤子.对话编号);
    assert.ok(事件.新对话编号 && 事件.新对话编号 !== 锤子.对话编号, "要换成新对话");

    const 对话文件 = JSON.parse(
      fs.readFileSync(path.join(环境.临时.根, "板块", "锤子", ".对话.json"), "utf8"),
    );
    assert.equal(对话文件.对话编号, 事件.新对话编号);
    const 看 = await 环境.能力("发动机.看对话");
    const 新看 = await 看({ 对话编号: 事件.新对话编号 });
    assert.equal(新看.名字, "板块-锤子");

    const 归档 = fs
      .readFileSync(path.join(环境.临时.根, "板块", "锤子", "记忆", "归档", "会话归档.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行))
      .at(-1);
    assert.match(归档.开场提示词, /当前项目：测试项目/, "新对话开场要带交接");
    assert.match(归档.开场提示词, /下一步与卡点：没有/);
    assert.notEqual(归档.旧对话编号, 归档.新对话编号);
  } finally {
    if (旧环境 === undefined) delete process.env.叹生_看门狗设置;
    else process.env.叹生_看门狗设置 = 旧环境;
    await 收(环境);
  }
});

test("4b. 换会话碰上被停下：这一轮被停，也要把会话换掉（不能空转）", async () => {
  const 环境 = await 起环境({
    插件们: ["发动机", "身份", "板块", "快照", "命令行"],
    板块们: ["锤子"],
  });
  const 旧环境 = process.env.叹生_看门狗设置;
  try {
    const 板块们 = await (await 环境.能力("板块.列表"))({});
    const 锤子 = 板块们.find((项) => 项.名字 === "锤子");
    assert.ok(锤子?.对话编号);

    const 换会话 = await 环境.能力("板块.换会话");
    const 安排 = await 换会话({ 调用者: { 对话编号: 锤子.对话编号, 名字: "板块-锤子" } });
    assert.equal(安排.要换, true, `交接合格应该安排：${JSON.stringify(安排)}`);

    const 设置文件 = path.join(环境.临时.根, "看门狗设置.json");
    写json(设置文件, {
      忙等待秒: 10,
      忙检查秒: 0.1,
      补写等待秒: 10,
      补写检查秒: 0.1,
      换会话超时秒: 60,
      检查超时秒: 120,
    });
    process.env.叹生_看门狗设置 = 设置文件;

    const 换了 = [];
    const 取消 = 环境.装好.总线.订阅("对话.换了", (数据) => 换了.push(数据));
    const 取消失败 = 环境.装好.总线.订阅("对话.换会话失败", (数据) => 换了.push({ 失败: 数据 }));
    try {
      const 排 = await 环境.能力("发动机.假模型.排回答");
      const 发 = await 环境.能力("发动机.发一句话");
      const 看 = await 环境.能力("发动机.看对话");
      const 停 = await 环境.能力("发动机.停");
      await 排({ 对话编号: 锤子.对话编号, 回答: [{ 文字: "长".repeat(500) }] });
      await 发({ 对话编号: 锤子.对话编号, 文字: "这一轮说完再换，但我会按停止。" });
      await 等异步(async () => (await 看({ 对话编号: 锤子.对话编号 })).忙, 5000, "等它忙起来");
      const 停了 = await 停({ 对话编号: 锤子.对话编号 });
      assert.equal(停了.已停, true);
      await 等(() => 换了.length > 0, 60000, "被停下以后也要换会话");
    } finally {
      取消();
      取消失败();
    }

    const 事件 = 换了[0];
    assert.ok(!事件.失败, `换会话不该失败：${JSON.stringify(事件)}`);
    assert.equal(事件.板块, "锤子");
    assert.equal(事件.旧对话编号, 锤子.对话编号);
    assert.ok(事件.新对话编号 && 事件.新对话编号 !== 锤子.对话编号, "要换成新对话");
  } finally {
    if (旧环境 === undefined) delete process.env.叹生_看门狗设置;
    else process.env.叹生_看门狗设置 = 旧环境;
    await 收(环境);
  }
});

test("5. 附件：存到 data/附件、重名加序号；图片能进 pi，看不了图的模型被拦", async () => {
  const 环境 = await 起环境({ 插件们: ["发动机", "附件"] });
  try {
    const 存 = await 环境.能力("附件.存");
    const 小图 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const 第一 = await 存({ 板块: "锤子", 文件名: "照片.png", 内容: 小图 });
    assert.equal(第一.存好了, true);
    assert.match(第一.路径, /^data\/附件\/锤子\/\d{4}-\d{2}-\d{2}\/照片\.png$/);
    assert.ok(fs.existsSync(path.join(环境.临时.根, 第一.路径)));
    const 第二 = await 存({ 板块: "锤子", 文件名: "照片.png", 内容: 小图 });
    assert.equal(第二.文件名, "照片-2.png");

    const 开 = await 环境.能力("发动机.开对话");
    const 排 = await 环境.能力("发动机.假模型.排回答");
    const 发 = await 环境.能力("发动机.发一句话");
    const 看 = await 环境.能力("发动机.看对话");

    const 对话 = await 开({ 名字: "看图", 开场提示词: "你能看图。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({ 对话编号: 对话.对话编号, 回答: [{ 文字: "看到了" }] });
    const 说完 = 等说完(环境, 对话.对话编号);
    const 结果 = await 发({
      对话编号: 对话.对话编号,
      文字: "看看这张图",
      图片: [{ 数据: 小图, 媒体类型: "image/png" }],
    });
    assert.equal(结果.已收下, true);
    await 说完;
    const 信息 = await 看({ 对话编号: 对话.对话编号 });
    const 记录 = fs.readFileSync(信息.记录文件, "utf8");
    assert.match(记录, /"type":"image"/, "图片要真传给 pi");
    assert.match(记录, new RegExp(小图.slice(0, 20)));

    const 瞎 = await 开({
      名字: "看不了图",
      开场提示词: "你看不了图。",
      模型: { 提供方: "假", 型号: "假" },
      假模型: { 能看图: false },
    });
    const 拦 = await 发({
      对话编号: 瞎.对话编号,
      文字: "看看这张图",
      图片: [{ 数据: 小图, 媒体类型: "image/png" }],
    });
    assert.equal(拦.已收下, false);
    assert.equal(拦.图片没发, true);
    assert.match(拦.说明, /看不了图/);

    const 大 = "A".repeat(28 * 1024 * 1024);
    await assert.rejects(() => 存({ 板块: "锤子", 文件名: "大.bin", 内容: 大 }), /太大/);
  } finally {
    await 收(环境);
  }
});
