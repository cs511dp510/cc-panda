// 10 界面接口验收：读数据、按钮白名单、通用读文件、事件流。
// 全部用临时目录；对话用真 pi + pi 自带的假模型，不联网、不花钱。
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  复制插件,
  等异步,
  找空闲端口,
  装插件,
  造临时根,
  项目根,
} from "./工具.mjs";

const 默认插件们 = [
  "检索",
  "发动机",
  "身份",
  "板块",
  "共享层",
  "交流",
  "记忆",
  "快照",
  "发消息",
  "申请",
  "界面接口",
];

function 造板块(根, 名字) {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "记忆", "项目记忆"), { recursive: true });
  fs.mkdirSync(path.join(目录, "记忆", "归档"), { recursive: true });
  fs.mkdirSync(path.join(目录, "技能"), { recursive: true });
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
      `旧交接-${名字}`,
      "",
      "## §五 决策与坑",
      "",
      `旧坑-${名字}`,
      "",
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(path.join(目录, "心跳.md"), "", "utf8");
  return 目录;
}

async function 起环境() {
  const 界面端口 = await 找空闲端口();
  const 临时 = await 造临时根({
    界面端口,
    额外配置: {
      界面接口: { 事件轮询毫秒: 100, 心跳毫秒: 500 },
      申请: { 截图开关: false },
    },
  });
  fs.mkdirSync(path.join(临时.根, "宪法"), { recursive: true });
  fs.copyFileSync(
    path.join(项目根, "宪法", "总宪法.md"),
    path.join(临时.根, "宪法", "总宪法.md"),
  );
  for (const 名字 of ["脑壳", "锤子"]) 造板块(临时.根, 名字);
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
  await 等异步(
    async () => {
      try {
        const 响应 = await fetch(`http://127.0.0.1:${临时.界面端口}/状态`);
        return 响应.ok;
      } catch {
        return false;
      }
    },
    15000,
    "界面接口起来",
  );
  环境.板块们 = await (await 环境.能力("板块.列表"))({});
  assert.equal(环境.板块们.length, 2, "应该有两个板块");
  for (const 板块 of 环境.板块们) {
    assert.ok(板块.对话编号, `板块「${板块.名字}」的常驻对话要起来`);
  }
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

function 地址(环境, 路径) {
  return `http://127.0.0.1:${环境.临时.界面端口}${路径}`;
}

async function 取(环境, 路径, 方法 = "GET", 体) {
  const 响应 = await fetch(地址(环境, 路径), {
    method: 方法,
    headers: 体 === undefined ? undefined : { "content-type": "application/json" },
    body: 体 === undefined ? undefined : JSON.stringify(体),
  });
  const 文本 = await 响应.text();
  let 数据;
  try {
    数据 = 文本 ? JSON.parse(文本) : null;
  } catch {
    数据 = 文本;
  }
  return { 状态: 响应.status, 数据 };
}

async function 排(环境, 对话编号, 回答们) {
  const 排回答 = await 环境.能力("发动机.假模型.排回答");
  await 排回答({ 对话编号, 回答: 回答们 });
}

async function 读记录(环境, 对话编号) {
  const 看 = await 环境.能力("发动机.看对话");
  const 信息 = await 看({ 对话编号 });
  if (!信息?.记录文件) return "";
  try {
    return fs.readFileSync(信息.记录文件, "utf8");
  } catch {
    return "";
  }
}

function 板块(环境, 名字) {
  const 项 = 环境.板块们.find((板) => 板.名字 === 名字);
  assert.ok(项, `应该有板块「${名字}」`);
  return 项;
}

function 造事件读取器(响应) {
  const 读 = 响应.body.getReader();
  const 解码 = new TextDecoder();
  let 缓冲 = "";

  async function 下一个(超时 = 5000) {
    const 截止 = Date.now() + 超时;
    while (true) {
      const 位置 = 缓冲.indexOf("\n\n");
      if (位置 >= 0) {
        const 块 = 缓冲.slice(0, 位置);
        缓冲 = 缓冲.slice(位置 + 2);
        const 事件 = { id: null, event: null, data: null };
        for (const 行 of 块.split("\n")) {
          if (行.startsWith("id:")) 事件.id = Number(行.slice(3).trim());
          else if (行.startsWith("event:")) 事件.event = 行.slice(6).trim();
          else if (行.startsWith("data:")) {
            const 文本 = 行.slice(5).trim();
            try {
              事件.data = JSON.parse(文本);
            } catch {
              事件.data = 文本;
            }
          }
        }
        if (事件.event) return 事件;
        continue;
      }

      const 剩余 = 截止 - Date.now();
      if (剩余 <= 0) throw new Error("等事件超时");
      let 定时;
      try {
        const 结果 = await Promise.race([
          读.read(),
          new Promise((_, 拒绝) => {
            定时 = setTimeout(() => 拒绝(new Error("等事件超时")), 剩余);
          }),
        ]);
        if (结果.done) throw new Error("事件流断了");
        缓冲 += 解码.decode(结果.value, { stream: true });
      } finally {
        if (定时) clearTimeout(定时);
      }
    }
  }

  return {
    下一个,
    async 关() {
      try {
        await 读.cancel();
      } catch {
        // 已经断了就算了。
      }
    },
  };
}

test("20. 界面接口：板块、台账、待发、要你处理、对话；按钮白名单；发一句话；放行；存页面能退回", async () => {
  const 环境 = await 起环境();
  try {
    const 板块们 = await 取(环境, "/板块");
    assert.equal(板块们.状态, 200);
    assert.equal(板块们.数据.length, 2);
    for (const 项 of 板块们.数据) {
      assert.ok("忙" in 项, "每个板块要有忙不忙");
      assert.ok("占用" in 项, "每个板块要有占用");
      assert.ok("最近一句" in 项, "每个板块要有最近一句");
    }

    const 台账 = await 取(环境, "/台账");
    assert.equal(台账.状态, 200);
    assert.equal(台账.数据.板块.length, 2);
    assert.ok(Array.isArray(台账.数据.板块[0].我欠谁));

    const 页面 = await 取(环境, "/页面");
    assert.equal(页面.状态, 200);
    assert.equal(页面.数据.length, 2);
    assert.deepEqual(页面.数据[0].页面, {});

    const 对话 = await 取(环境, "/对话/锤子");
    assert.equal(对话.状态, 200);
    assert.equal(对话.数据.板块, "锤子");
    assert.ok(Array.isArray(对话.数据.消息));

    // 待发：发一条干净消息，能从 /待发 和 /要你处理 看到。
    const 发消息 = await 环境.能力("发消息.发");
    const 待发 = await 发消息({
      平台: "飞书",
      给谁: "测试的人",
      内容: "下午三点碰一下。",
    });
    assert.equal(待发.待发, true);
    const 待发列表 = await 取(环境, "/待发");
    assert.equal(待发列表.状态, 200);
    assert.equal(待发列表.数据.length, 1);
    assert.equal(待发列表.数据[0].文件, 待发.文件);

    const 要你处理 = await 取(环境, "/要你处理");
    assert.equal(要你处理.状态, 200);
    assert.ok(要你处理.数据.some((项) => 项.类型 === "待发"));

    // 待办里「要主人处理」也要进 /要你处理。
    const 待办板 = path.join(环境.临时.根, "共享", "待办板.md");
    fs.writeFileSync(
      待办板,
      "# 待办板\n\n要主人处理：看一下备份\n\n普通待办：不用管\n",
      "utf8",
    );
    const 要你处理2 = await 取(环境, "/要你处理");
    const 待办项 = 要你处理2.数据.find((项) => 项.类型 === "待办");
    assert.ok(待办项, "待办里要主人处理的要进要你处理");

    // 白名单外的按钮 403。
    const 乱按 = await 取(环境, "/按钮/乱按", "POST", {});
    assert.equal(乱按.状态, 403);
    assert.match(乱按.数据.错误, /白名单/);

    // 发一句话：对应板块真收到。
    const 锤子 = 板块(环境, "锤子");
    await 排(环境, 锤子.对话编号, [{ 文字: "收到" }]);
    const 发一句 = await 取(环境, "/按钮/发一句话", "POST", {
      板块: "锤子",
      文字: "你好，界面来的",
    });
    assert.equal(发一句.状态, 200, JSON.stringify(发一句.数据));
    await 等异步(
      async () => (await 读记录(环境, 锤子.对话编号)).includes("你好，界面来的"),
      15000,
      "锤子收到界面发的话",
    );

    // 待发.放行：待发少一条，文件状态改成同意发。
    const 放行 = await 取(环境, "/按钮/待发.放行", "POST", { 文件: 待发.文件 });
    assert.equal(放行.状态, 200, JSON.stringify(放行.数据));
    const 放行后 = await 取(环境, "/待发");
    assert.equal(放行后.数据.length, 0, "放行后 /待发 应该少一条");
    assert.match(
      fs.readFileSync(path.join(环境.临时.根, 待发.文件), "utf8"),
      /^状态：主人同意发/,
    );

    // 待办.已处理：那一行没了。
    const 已处理 = await 取(环境, "/按钮/待办.已处理", "POST", { 编号: 待办项.编号 });
    assert.equal(已处理.状态, 200, JSON.stringify(已处理.数据));
    assert.equal(
      fs.readFileSync(待办板, "utf8").includes("要主人处理：看一下备份"),
      false,
    );

    // 存页面：先快照再写；快照能退回。
    const 存页面 = await 取(环境, "/按钮/存页面", "POST", {
      板块: "锤子",
      页面: { 面板: [{ 名字: "台账" }] },
    });
    assert.equal(存页面.状态, 200, JSON.stringify(存页面.数据));
    const 页面文件 = path.join(环境.临时.根, "板块", "锤子", "页面.json");
    assert.ok(fs.existsSync(页面文件));
    assert.deepEqual(JSON.parse(fs.readFileSync(页面文件, "utf8")), {
      面板: [{ 名字: "台账" }],
    });
    const 快照编号 = 存页面.数据.快照编号;
    assert.ok(快照编号, "存页面要返回快照编号");
    const 快照列表 = await (await 环境.能力("快照.列表"))({ 路径: "板块/锤子/页面.json" });
    assert.ok(快照列表.some((项) => 项.编号 === 快照编号), "快照列表里要有这一条");
    const 退回 = await 取(环境, "/按钮/退回", "POST", { 快照编号 });
    assert.equal(退回.状态, 200, JSON.stringify(退回.数据));
    assert.equal(fs.existsSync(页面文件), false, "新建的页面文件退回后应该进归档");

    // 申请.同意：改页面申请能批，页面文件写出来。
    const 申请提 = await 环境.能力("申请.提");
    const 新页面 = {
      名字: "锤子",
      AI: { 口子: "叹生", 板块: "锤子" },
      列数: 12,
      面板: [],
    };
    const 申请 = await 申请提({
      类型: "改页面",
      板块: "锤子",
      理由: "把台账放第一排",
      页面: 新页面,
    });
    const 要你处理3 = await 取(环境, "/要你处理");
    assert.ok(
      要你处理3.数据.some((项) => 项.类型 === "申请" && 项.编号 === 申请.编号),
      "待处理的申请要进要你处理",
    );
    const 同意 = await 取(环境, "/按钮/申请.同意", "POST", { 编号: 申请.编号 });
    assert.equal(同意.状态, 200, JSON.stringify(同意.数据));
    assert.ok(fs.existsSync(页面文件), "同意后页面文件要写出来");
    assert.deepEqual(JSON.parse(fs.readFileSync(页面文件, "utf8")), 新页面);
    assert.match(
      fs.readFileSync(path.join(环境.临时.根, "共享", "能力更新记录.md"), "utf8"),
      /同意锤子改页面/,
    );

    // 申请.拒绝：状态改成已拒绝。
    const 申请2 = await 申请提({
      类型: "改页面",
      板块: "锤子",
      理由: "换个颜色",
      页面: { 面板: [] },
    });
    const 拒绝 = await 取(环境, "/按钮/申请.拒绝", "POST", {
      编号: 申请2.编号,
      原因: "现在不换",
    });
    assert.equal(拒绝.状态, 200, JSON.stringify(拒绝.数据));
    const 申请列 = await (await 环境.能力("申请.列"))({ 状态: "已拒绝" });
    assert.equal(申请列.length, 1);
    assert.equal(申请列[0].编号, 申请2.编号);

    // 待装面板：进要你处理，带「检查」；点了检查后变成待处理申请。
    const 待装目录 = path.join(环境.临时.根, "界面", "待装面板", "天气");
    fs.mkdirSync(待装目录, { recursive: true });
    fs.writeFileSync(
      path.join(待装目录, "面板.json"),
      JSON.stringify(
        {
          名字: "天气",
          说明: "每天出门看一眼天气，只读。",
          来源: "板块:锤子",
          入口: "index.js",
          读: [],
          按钮: [],
          订阅: [],
          设置项: [],
        },
        null,
        2,
      ),
      "utf8",
    );
    fs.writeFileSync(
      path.join(待装目录, "index.js"),
      "export default function 渲染(正文) { 正文.textContent = '今天晴'; return () => {}; }\n",
      "utf8",
    );
    fs.writeFileSync(path.join(待装目录, "假数据.json"), "{}\n", "utf8");

    const 待装 = await 取(环境, "/待装面板");
    assert.equal(待装.状态, 200);
    assert.ok(待装.数据.some((项) => 项.名字 === "天气" && 项.状态 === "待检查"));

    const 要你处理4 = await 取(环境, "/要你处理");
    const 待装条 = 要你处理4.数据.find((项) => 项.类型 === "待装面板");
    assert.ok(待装条, "待装面板要进要你处理");
    assert.deepEqual(待装条.按钮, ["检查面板"]);

    const 检查 = await 取(环境, "/按钮/检查面板", "POST", { 面板: "天气" });
    assert.equal(检查.状态, 200, JSON.stringify(检查.数据));
    assert.equal(检查.数据.合格, true);

    const 要你处理5 = await 取(环境, "/要你处理");
    assert.ok(
      要你处理5.数据.some(
        (项) => 项.类型 === "申请" && 项.数据?.类型 === "装面板" && 项.数据?.面板 === "天气",
      ),
      "检查合格后要变成装面板申请",
    );
    assert.ok(
      !要你处理5.数据.some((项) => 项.类型 === "待装面板" && 项.编号 === 待装条.编号),
      "已经有待处理申请，就别再显示待装面板本身",
    );

    // 停下等审：只认派单脚本写的等审记录（副本得在）。
    const 副本目录 = path.join(环境.临时.根, ".副本", "11d-测试");
    const 副本截图 = path.join(副本目录, "docs", "界面", "截图");
    fs.mkdirSync(副本截图, { recursive: true });
    fs.writeFileSync(path.join(副本截图, "11d-Ribbon-浅.png"), "假图", "utf8");
    const 等审目录 = path.join(环境.临时.根, "data", "派单", "等审");
    fs.mkdirSync(等审目录, { recursive: true });
    fs.writeFileSync(path.join(等审目录, "11d-测试.json"), JSON.stringify({ 名字: "11d-测试", 原因: "改了界面程序", 副本: ".副本/11d-测试", 截图们: ["docs/界面/截图/11d-Ribbon-浅.png"] }));
    // 只有副本、没有等审记录的（比如正在干活）不该出现。
    fs.mkdirSync(path.join(环境.临时.根, ".副本", "正在干活"), { recursive: true });
    const 要你处理6 = await 取(环境, "/要你处理");
    const 停审 = 要你处理6.数据.find((项) => 项.类型 === "停下等审");
    assert.ok(停审, "停下的副本要进要你处理");
    assert.deepEqual(停审.数据.截图们, ["docs/界面/截图/11d-Ribbon-浅.png"]);
    assert.equal(要你处理6.数据.filter((项) => 项.类型 === "停下等审").length, 1, "正在干活、没停下的副本不算");
  } finally {
    await 收(环境);
  }
});

test("21. 通用读文件：板块记忆和宪法能读；个人层、config、登录、..、符号链接出去一律 403", async () => {
  const 环境 = await 起环境();
  try {
    fs.mkdirSync(path.join(环境.临时.根, "个人层"), { recursive: true });
    fs.writeFileSync(path.join(环境.临时.根, "个人层", "证件.md"), "私密\n", "utf8");
    fs.mkdirSync(path.join(环境.临时.根, "data", "插件", "发动机", "pi"), { recursive: true });
    fs.writeFileSync(
      path.join(环境.临时.根, "data", "插件", "发动机", "pi", "auth.json"),
      "{}\n",
      "utf8",
    );
    const 外面 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生界面外面-"));
    fs.writeFileSync(path.join(外面, "秘密.md"), "外面的东西\n", "utf8");
    fs.symlinkSync(外面, path.join(环境.临时.根, "共享", "外链"), "dir");

    try {
      const 记忆 = await 取(环境, `/文件?路径=${encodeURIComponent("板块/锤子/记忆/私有记忆.md")}`);
      assert.equal(记忆.状态, 200, JSON.stringify(记忆.数据));
      assert.match(记忆.数据.内容, /核心职责-锤子/);
      assert.equal(记忆.数据.截断, false);

      const 宪法 = await 取(环境, `/文件?路径=${encodeURIComponent("宪法/总宪法.md")}`);
      assert.equal(宪法.状态, 200);

      const 目录 = await 取(环境, `/目录?路径=${encodeURIComponent("板块/锤子")}`);
      assert.equal(目录.状态, 200);
      assert.ok(目录.数据.项.some((项) => 项.名字 === "记忆"));

      for (const 路径 of [
        "个人层/证件.md",
        "config/本机.json",
        "data/插件/发动机/pi/auth.json",
        "../外面/秘密.md",
        "共享/../个人层/证件.md",
        "共享/外链/秘密.md",
      ]) {
        const 结果 = await 取(环境, `/文件?路径=${encodeURIComponent(路径)}`);
        assert.equal(结果.状态, 403, `应该 403：${路径}，实际 ${结果.状态} ${JSON.stringify(结果.数据)}`);
        assert.match(结果.数据.错误, /不能读|不许|只允许|外面/);
      }
    } finally {
      fs.rmSync(外面, { recursive: true, force: true });
    }
  } finally {
    await 收(环境);
  }
});

test("23. 边说边出字：事件流先收到若干片段，最后收到整句", async () => {
  const 环境 = await 起环境();
  let 控制器 = null;
  let 读取器 = null;
  try {
    const 锤子 = 板块(环境, "锤子");
    const 回复 = "这段话要一个字一个字地冒出来。".repeat(8);
    await 排(环境, 锤子.对话编号, [{ 文字: 回复 }]);

    控制器 = new AbortController();
    const 响应 = await fetch(地址(环境, "/事件"), { signal: 控制器.signal });
    assert.equal(响应.status, 200);
    读取器 = 造事件读取器(响应);

    const 发了 = await 取(环境, "/按钮/发一句话", "POST", {
      板块: "锤子",
      文字: "慢慢说一段",
    });
    assert.equal(发了.状态, 200, JSON.stringify(发了.数据));

    const 片段们 = [];
    let 整句 = null;
    const 截止 = Date.now() + 20000;
    while (Date.now() < 截止) {
      const 事件 = await 读取器.下一个(8000);
      if (事件.event !== "对话") continue;
      if (事件.data?.来源 === "对话.片段" && 事件.data.对话编号 === 锤子.对话编号) {
        片段们.push(事件.data);
        continue;
      }
      if (
        事件.data?.来源 === "对话.说完了" &&
        事件.data.对话编号 === 锤子.对话编号 &&
        事件.data.回复 === 回复
      ) {
        整句 = 事件.data;
        break;
      }
    }

    assert.ok(整句, "最后要收到整句");
    assert.ok(片段们.length >= 3, `片段太少了：${片段们.length}`);
    assert.equal(片段们.map((项) => 项.增量).join(""), 回复, "片段接起来要和整句一样");
    assert.equal(
      new Set(片段们.map((项) => String(项.消息编号))).size,
      1,
      "同一条消息的片段消息编号要一样",
    );
    assert.equal(整句.消息编号, 片段们[0].消息编号, "整句要带同一个消息编号");
    for (const 片段 of 片段们) {
      assert.ok(片段.类型 === "字" || 片段.类型 === "思考", `类型不对：${片段.类型}`);
    }
  } finally {
    if (读取器) await 读取器.关();
    if (控制器) 控制器.abort();
    await 收(环境);
  }
});

test("22b. 界面接口端口被占：setup 不抛错，插件照常装上，别的插件不受影响", async () => {
  const 被占端口 = await 找空闲端口();
  const 占位 = await new Promise((解决, 拒绝) => {
    const 服务 = net.createServer();
    服务.once("error", 拒绝);
    服务.listen(被占端口, "127.0.0.1", () => 解决(服务));
  });
  const 临时 = await 造临时根({ 界面端口: 被占端口 });
  try {
    复制插件(临时.根, "界面接口");
    const 装好 = await 装插件({
      根: 临时.根,
      配置: 临时.配置,
      插件目录: path.join(临时.根, "插件"),
    });
    assert.deepEqual(装好.注册表.跳过(), [], "端口被占不该让界面接口插件被跳过");
    assert.ok(
      装好.注册表.已装().some((项) => 项.名字 === "界面接口"),
      "界面接口插件应该照常装上",
    );
    await 装好.注册表.关全部();
    装好.还原根();
  } finally {
    占位.close();
    临时.清理();
  }
});

test("22. 事件流：新消息 1 秒内收到；断开重连带上次编号补发漏掉的", async () => {
  const 环境 = await 起环境();
  let 控制器 = null;
  let 读取器 = null;
  try {
    const 锤子 = 板块(环境, "锤子");
    const 脑壳 = 板块(环境, "脑壳");
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到" }]);
    await 排(环境, 脑壳.对话编号, [{ 文字: "收到" }]);

    控制器 = new AbortController();
    const 响应 = await fetch(地址(环境, "/事件"), { signal: 控制器.signal });
    assert.equal(响应.status, 200);
    读取器 = 造事件读取器(响应);

    const 交流发 = await 环境.能力("交流.发");
    const 第一条 = await 交流发({
      对方: "脑壳",
      类型: "商量",
      正文: "界面事件流测试一",
      调用者: { 名字: "锤子" },
    });
    assert.equal(第一条.结果, "已送达");

    let 事件 = null;
    const 截止 = Date.now() + 3000;
    while (Date.now() < 截止) {
      const 下一条 = await 读取器.下一个(3000);
      if (下一条.event === "台账" && 下一条.data?.消息编号 === 第一条.消息编号) {
        事件 = 下一条;
        break;
      }
    }
    assert.ok(事件, "应该收到第一条消息的台账事件");
    assert.ok(事件.id > 0);

    await 读取器.关();
    读取器 = null;
    控制器.abort();
    控制器 = null;

    const 第二条 = await 交流发({
      对方: "脑壳",
      类型: "商量",
      正文: "界面事件流测试二",
      调用者: { 名字: "锤子" },
    });
    assert.equal(第二条.结果, "已送达");

    await new Promise((解决) => setTimeout(解决, 200));

    控制器 = new AbortController();
    const 重连响应 = await fetch(
      地址(环境, `/事件?上次编号=${事件.id}`),
      { signal: 控制器.signal },
    );
    assert.equal(重连响应.status, 200);
    读取器 = 造事件读取器(重连响应);

    let 补发 = null;
    const 重连截止 = Date.now() + 3000;
    while (Date.now() < 重连截止) {
      const 下一条 = await 读取器.下一个(3000);
      if (下一条.event === "台账" && 下一条.data?.消息编号 === 第二条.消息编号) {
        补发 = 下一条;
        break;
      }
    }
    assert.ok(补发, "重连后应该补发第二条消息的事件");
    assert.ok(补发.id > 事件.id, "补发事件的编号要比上次大");
  } finally {
    if (读取器) await 读取器.关();
    if (控制器) 控制器.abort();
    await 收(环境);
  }
});

test("24. 对话历史里的图片能带回来；超单张、超总量的只留「没带回」标记", async () => {
  const 环境 = await 起环境();
  try {
    const 默认设置 = JSON.parse(
      fs.readFileSync(path.join(项目根, "插件", "界面接口", "默认设置.json"), "utf8"),
    );
    assert.equal(默认设置.图片单张上限字节, 2 * 1024 * 1024, "单张上限默认 2MB");
    assert.equal(默认设置.图片历史总上限字节, 6 * 1024 * 1024, "历史总量默认 6MB");

    const 锤子 = 板块(环境, "锤子");
    const 看 = await 环境.能力("发动机.看对话");
    const 信息 = await 看({ 对话编号: 锤子.对话编号 });
    assert.ok(信息?.记录文件, "要能拿到对话记录文件");

    const 小图 = Buffer.from("小图").toString("base64");
    const 中图 = "A".repeat(2097152); // 约 1.5MB
    const 大图 = "A".repeat(3495254); // 约 2.5MB
    const 写 = (文字, 数据们) => {
      const 内容 = [
        { type: "text", text: 文字 },
        ...数据们.map((数据) => ({ type: "image", data: 数据, mimeType: "image/png" })),
      ];
      fs.appendFileSync(
        信息.记录文件,
        `${JSON.stringify({
          type: "message",
          timestamp: new Date().toISOString(),
          message: { role: "user", content: 内容 },
        })}\n`,
        "utf8",
      );
    };
    写("最早中图", [中图]);
    写("第二中图", [中图]);
    写("第三中图", [中图]);
    写("第四中图", [中图]);
    写("太大的一张", [大图]);
    写("小图一张", [小图]);

    const 对话 = await 取(环境, "/对话/锤子");
    assert.equal(对话.状态, 200);
    const 找 = (文字) => 对话.数据.消息.find((条) => 条.文字 === 文字);

    const 小 = 找("小图一张");
    assert.ok(小?.图片?.[0]?.数据, "小图要带 base64 回来");
    assert.equal(小.图片[0].媒体类型, "image/png", "字段名要跟面板认的一致");

    const 太大 = 找("太大的一张");
    assert.equal(太大?.图片?.[0]?.太大, true, "超单张上限要标记太大");
    assert.equal(太大.图片[0].数据, undefined, "超上限的不能把 base64 塞回来");
    assert.match(太大.图片[0].文件名, /太大，没带回/);

    const 老 = 找("最早中图");
    assert.equal(老?.图片?.[0]?.太大, true, "总量超限时先保最近的，老的标记没带回");
    assert.equal(老.图片[0].数据, undefined);

    for (const 名 of ["第二中图", "第三中图", "第四中图"]) {
      const 条 = 找(名);
      assert.ok(条?.图片?.[0]?.数据, `最近的「${名}」要带回来`);
    }
  } finally {
    await 收(环境);
  }
});

test("25. 发一句话时把可能相关的长期记忆贴在他那句话前面（贴在动静之后、【主人说】之前）", async () => {
  const 环境 = await 起环境();
  try {
    const 文件 = path.join(环境.临时.根, "共享", "长期记忆.md");
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    fs.writeFileSync(
      文件,
      [
        "# 长期记忆",
        "",
        "---",
        "",
        "## 一、他的事",
        "",
        "### 重启时机：重启、换会话我们自己判，判完告诉他",
        "- 关键词：重启、换会话、看门狗、要不要重启",
        "- 出处：夹具",
        "",
        "### 飞书只发他本人私聊",
        "- 关键词：飞书、发消息、发给谁、本人",
        "- 出处：夹具",
        "",
      ].join("\n"),
      "utf8",
    );
    const 锤子 = 板块(环境, "锤子");
    await 排(环境, 锤子.对话编号, [{ 文字: "行。" }]);
    const 发了 = await 取(环境, "/按钮/发一句话", "POST", {
      板块: "锤子",
      文字: "现在要不要重启一下",
    });
    assert.equal(发了.状态, 200, JSON.stringify(发了.数据));
    const 记录 = await 读记录(环境, 锤子.对话编号);
    assert.match(记录, /【可能相关的长期记忆】/, "记录里该有长期记忆块");
    assert.match(记录, /重启时机：重启、换会话我们自己判/, "该贴到相关的那条");
    assert.equal(/飞书只发他本人私聊/.test(记录), false, "不相关的飞书那条不该被带出来");
    // 原话还在【主人说】后面，模样跟动静那套一致。
    assert.match(记录, /【主人说】\\n现在要不要重启一下/, "原话要留在【主人说】后面");
  } finally {
    await 收(环境);
  }
});
