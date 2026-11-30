// 界面接口自检：只测规则和只读接口，端口随机、根目录用临时目录。
// 正常：能读板块记忆/宪法/共享；个人层、config、登录、..、符号链接出去都读不了；
//       任务池的单子能进 /消息、/台账，开关关着和没有任务池能力时和以前一样；bin/ready 认任务池的完成单。
// 坏样本：个人层也能读，或者任务池单子不进 /消息 也算过，那说明检查是摆设，必须报。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setup } from "./index.js";
import {
  填按钮参数,
  取按钮,
  读json,
  读可读文件,
  检查可读路径,
} from "./规则.mjs";
import { 改写地址, 解析静态路径, 造地址表 } from "./静态.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生界面接口自检-"));
const 根 = path.join(临时, "项目");
const 外面 = path.join(临时, "外面");
const 范围 = 读json(path.join(插件目录, "可读范围.json"));
const 白名单 = 读json(path.join(插件目录, "按钮白名单.json"));

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

function 写单(目录, 字段, 正文) {
  const 行们 = [`# 任务 ${字段.编号}`, ""];
  for (const 名 of [
    "编号",
    "消息编号",
    "谁派的",
    "给谁",
    "同一件事",
    "时间",
    "状态",
    "谁在做",
  ]) {
    行们.push(`- ${名}: ${字段[名] ?? ""}`);
  }
  行们.push("", "## 派单原文", "", 正文 ?? "", "", "## 备注", "");
  写文件(path.join(目录, `${字段.编号}.md`), 行们.join("\n"));
}

function 找空闲端口() {
  return new Promise((解决, 拒绝) => {
    const 服务 = net.createServer();
    服务.once("error", 拒绝);
    服务.listen(0, "127.0.0.1", () => {
      const 端口 = 服务.address().port;
      服务.close(() => 解决(端口));
    });
  });
}

/** 在临时根上把界面接口起起来；没给的能力一律返回 null，走兜底。 */
async function 起接口(接口根, 额外设置 = {}, 额外能力 = {}) {
  const 端口 = await 找空闲端口();
  const 旧根 = process.env.TANSHENG_ROOT;
  process.env.TANSHENG_ROOT = 接口根;
  let 关闭;
  try {
    关闭 = await setup({
      配置: {
        端口: { 界面: 端口 },
        界面接口: { 事件轮询毫秒: 100, 心跳毫秒: 2000, ...额外设置 },
      },
      取能力: async (名) => 额外能力[名] ?? null,
      订阅: () => () => {},
      发事件: () => {},
    });
  } finally {
    if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
    else process.env.TANSHENG_ROOT = 旧根;
  }
  return {
    基址: `http://127.0.0.1:${端口}`,
    async 关() {
      try {
        关闭?.();
      } catch {
        // 关不掉不算自检失败。
      }
    },
  };
}

/** 假的「任务池.列」：照契约返回，支持 编号 筛选和 详细；单子数组可以随时往里加。 */
function 假任务池(单们) {
  return async (参数 = {}) => {
    const 要详细 = 参数?.详细 === true;
    const 编号 = typeof 参数?.编号 === "string" ? 参数.编号 : "";
    return 单们
      .filter((单) => !编号 || 单.编号 === 编号)
      .map((单) => ({
        编号: 单.编号,
        消息编号: 单.消息编号 ?? "",
        谁派的: 单.谁派的 ?? "",
        给谁: 单.给谁 ?? "",
        时间: 单.时间 ?? "",
        紧急: "普通",
        紧急理由: "",
        状态: 单.状态 ?? "",
        谁在做: 单.谁在做 ?? "",
        同一件事: 单.同一件事 ?? "",
        摘要: (单.正文 ?? "").slice(0, 30),
        文件: `共享/任务池/${单.编号}.md`,
        ...(要详细
          ? { 正文: 单.正文 ?? "", 最后动静时间: 单.时间 ?? "", 备注们: [] }
          : {}),
      }));
  };
}

async function 取(接口, 路径) {
  const 响应 = await fetch(`${接口.基址}${路径}`);
  assert.equal(响应.status, 200, `${路径} 应该返回 200`);
  return 响应.json();
}

function 解析事件块(块) {
  const 事件 = { event: null, data: null };
  for (const 行 of 块.split("\n")) {
    if (行.startsWith("event:")) 事件.event = 行.slice(6).trim();
    else if (行.startsWith("data:")) {
      const 文本 = 行.slice(5).trim();
      try {
        事件.data = JSON.parse(文本);
      } catch {
        事件.data = 文本;
      }
    }
  }
  return 事件.event ? 事件 : null;
}

/** 连上事件流，等基线记下来，往假任务池加一张单，等一条「台账」刷新通知。 */
async function 等任务池刷新(接口, 动作, 毫秒 = 8000) {
  const 控 = new AbortController();
  const 定时 = setTimeout(() => 控.abort(), 毫秒);
  try {
    const 响应 = await fetch(`${接口.基址}/事件`, { signal: 控.signal });
    const 读 = 响应.body.getReader();
    const 解码 = new TextDecoder();
    let 缓冲 = "";
    let 动过 = false;
    while (true) {
      if (!动过) {
        // 轮询第一次只记基线，等它记完再动目录。
        await new Promise((解决) => setTimeout(解决, 300));
        动过 = true;
        await 动作();
      }
      const { value, done } = await 读.read();
      if (done) break;
      缓冲 += 解码.decode(value, { stream: true });
      let 位置;
      while ((位置 = 缓冲.indexOf("\n\n")) >= 0) {
        const 块 = 缓冲.slice(0, 位置);
        缓冲 = 缓冲.slice(位置 + 2);
        const 事件 = 解析事件块(块);
        if (事件?.event === "台账" && 事件.data?.变化 === "任务池") return 事件;
      }
    }
  } finally {
    clearTimeout(定时);
    控.abort();
  }
  throw new Error("等任务池的刷新通知超时");
}

/** 第 2 条：没有消息编号的「待领」单子，字段和欠账都得对。 */
function 验第2条(消息们, 台账) {
  const 单 = 消息们.find((条) => 条.编号 === "任务0001");
  assert.ok(单, "没有消息编号的「待领」单子要进 /消息");
  assert.deepEqual(单, {
    编号: "任务0001",
    时间: "2026-11-06T10:00:00.000Z",
    谁: "脑壳",
    给谁: "锤子",
    类型: "派单",
    同一件事: "修登录",
    要回执: true,
    回的是: null,
    正文: "把登录修好",
    状态: "待领",
    原因: null,
  });

  const 锤子 = 台账.板块.find((项) => 项.名字 === "锤子");
  const 脑壳 = 台账.板块.find((项) => 项.名字 === "脑壳");
  assert.ok(锤子 && 脑壳, "两个板块都要在台账里");
  const 欠 = 锤子.我欠谁.find((条) => 条.消息编号 === "任务0001");
  assert.deepEqual(欠, {
    消息编号: "任务0001",
    编号: "0001",
    谁: "脑壳",
    给谁: "锤子",
    类型: "派单",
    同一件事: "修登录",
    时间: "2026-11-06T10:00:00.000Z",
    要回执: true,
    回的是: null,
    最后动作: "待领",
  });
  assert.ok(
    脑壳.谁欠我.some((条) => 条.消息编号 === "任务0001"),
    "派单的板块要在「谁欠我」里看到",
  );
}

let 退出码 = 0;

try {
  写文件(path.join(根, "板块", "锤子", "记忆", "私有记忆.md"), "# 私有记忆\n\n锤子的记忆\n");
  写文件(path.join(根, "板块", "锤子", "宪法.md"), "# 锤子宪法\n");
  写文件(path.join(根, "板块", "脑壳", "配置.json"), JSON.stringify({ 名字: "脑壳" }, null, 2));
  写文件(path.join(根, "共享", "待办板.md"), "# 待办板\n\n- 一件待办\n");
  写文件(path.join(根, "宪法", "总宪法.md"), "# 总宪法\n");
  写文件(path.join(根, "个人层", "证件.md"), "不能读\n");
  写文件(path.join(根, "config", "本机.json"), "{}\n");
  写文件(path.join(根, "data", "插件", "发动机", "pi", "auth.json"), "{}\n");
  // 浏览器入口用的几份假页面（/ui/* 只读这几个目录）。
  写文件(
    path.join(根, "界面", "外壳", "index.html"),
    [
      "<!doctype html><html><head>",
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src tansheng:; connect-src tansheng: http://127.0.0.1:*" />`,
      `<link rel="stylesheet" href="tansheng://shell/app.css" />`,
      `<script src="tansheng://dep/gridstack/gridstack-all.js"></script>`,
      `<script type="module" src="tansheng://shell/app.mjs"></script>`,
      "</head><body></body></html>",
    ].join("\n"),
  );
  写文件(path.join(根, "界面", "外壳", "app.css"), "body{color:#fff}\n");
  写文件(
    path.join(根, "界面", "外壳", "app.mjs"),
    `fetch("tansheng://shell/主题/ribbon.json");\nconst 面板 = "tansheng://panel/正常/index.js";\n`,
  );
  写文件(path.join(根, "界面", "外壳", "主题", "ribbon.json"), "{}\n");
  写文件(path.join(根, "界面", "面板", "正常", "index.js"), "export default () => {};\n");
  写文件(
    path.join(根, "界面", "窗口", "node_modules", "gridstack", "dist", "gridstack-all.js"),
    "// gridstack\n",
  );
  写文件(
    path.join(根, "界面", "窗口", "node_modules", "gridstack", "dist", "gridstack.js"),
    "// 没开放的依赖\n",
  );
  写文件(path.join(外面, "秘密.md"), "外面的东西\n");
  fs.symlinkSync(外面, path.join(根, "共享", "外链"), "dir");

  if (是坏样本) {
    const 结果 = 检查可读路径({ 根, 路径: "个人层/证件.md", 范围 });
    if (结果.通过) {
      console.error("界面接口坏样本没被挡住：个人层居然能读");
      退出码 = 0;
    } else {
      console.error("界面接口坏样本按预期被挡住：个人层读不了");
      退出码 = 1;
    }

    // 任务池坏样本：相当于把「任务池单子放进 /消息」那段拿掉，第 2 条必须报出来。
    const 坏能力 = {
      "任务池.列": 假任务池([
        {
          编号: "0001",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "修登录",
          时间: "2026-11-06T10:00:00.000Z",
          状态: "待领",
          谁在做: "",
          正文: "把登录修好",
        },
      ]),
    };
    const 坏接口 = await 起接口(根, { 显示任务池: false }, 坏能力);
    try {
      const 消息们 = await 取(坏接口, "/消息");
      assert.ok(
        消息们.some((条) => 条.编号 === "任务0001"),
        "任务池单子要进 /消息",
      );
      console.error("界面接口任务池坏样本没被抓住：单子不进 /消息 也算过");
      退出码 = 0;
    } catch {
      console.error("界面接口任务池坏样本按预期失败：单子不进 /消息 时第 2 条会报");
    } finally {
      await 坏接口.关();
    }

    // 静态路由坏样本：路径护栏要是漏了（../ 能走出去），那就等于整个项目都能从浏览器里翻。
    const 算出来 = 解析静态路径("../个人层/证件.md", 造地址表(根));
    if (算出来.文件) {
      console.error("界面接口静态路由坏样本没被挡住：../ 能走到项目里其他地方");
      退出码 = 0;
    } else {
      console.error("界面接口静态路由坏样本按预期被挡住：../ 走不出去");
      退出码 = 1;
    }
  } else {
    for (const 路径 of ["板块/锤子/记忆/私有记忆.md", "板块/锤子/宪法.md", "共享/待办板.md", "宪法/总宪法.md"]) {
      const 结果 = 检查可读路径({ 根, 路径, 范围 });
      assert.equal(结果.通过, true, `应该能读：${路径}，原因：${结果.原因}`);
    }

    for (const 路径 of [
      "个人层/证件.md",
      "config/本机.json",
      "data/插件/发动机/pi/auth.json",
      "../外面/秘密.md",
      "共享/../个人层/证件.md",
      "共享/外链/秘密.md",
    ]) {
      const 结果 = 检查可读路径({ 根, 路径, 范围 });
      assert.equal(结果.通过, false, `不该能读：${路径}`);
      assert.equal(结果.状态码, 403, `应该 403：${路径}`);
    }

    const 读结果 = 读可读文件({ 根, 路径: "板块/锤子/记忆/私有记忆.md", 范围 });
    assert.equal(读结果.通过, true);
    assert.match(读结果.内容, /锤子的记忆/);
    assert.equal(读结果.截断, false);

    const 大文件 = path.join(根, "共享", "大文件.txt");
    fs.writeFileSync(大文件, "长".repeat(600 * 1024), "utf8");
    const 大结果 = 读可读文件({ 根, 路径: "共享/大文件.txt", 范围 });
    assert.equal(大结果.通过, true);
    assert.equal(大结果.截断, true);
    assert.ok(大结果.大小 > 1024 * 1024, "大文件原大小要如实报");
    assert.ok(大结果.内容.length > 0, "截断也要返回前一段内容");

    assert.ok(取按钮(白名单, "发一句话"), "白名单里应该有 发一句话");
    assert.equal(取按钮(白名单, "不存在的按钮"), null);

    // ---------- 浏览器入口 /ui/* ----------
    const 静态表 = 造地址表(根);
    assert.equal(
      改写地址('href="tansheng://shell/app.css"', ".html"),
      'href="/ui/app.css"',
      "外壳的地址要换成 /ui/",
    );
    assert.equal(
      改写地址('const a = "tansheng://panel/正常/index.js";', ".mjs"),
      'const a = "/ui/panel/正常/index.js";',
      "面板的地址也要换",
    );
    assert.match(
      改写地址('<meta content="script-src tansheng:;">', ".html"),
      /script-src 'self' http:\/\/127\.0\.0\.1:\*/,
      "CSP 里的 tansheng: 要换成自家来源",
    );
    assert.equal(解析静态路径("app.css", 静态表).文件, path.join(根, "界面", "外壳", "app.css"));
    assert.equal(解析静态路径("panel/正常/index.js", 静态表).文件, path.join(根, "界面", "面板", "正常", "index.js"));
    assert.equal(解析静态路径("../个人层/证件.md", 静态表).状态码, 403, "管不住 ../ 就漏了");
    assert.equal(
      解析静态路径("dep/gridstack/gridstack.js", 静态表).状态码,
      403,
      "没开放的依赖不该能拿",
    );
    assert.equal(解析静态路径("没有这个.js", 静态表).文件, path.join(根, "界面", "外壳", "没有这个.js"));

    const 页面接口 = await 起接口(根);
    try {
      const 首页 = await fetch(`${页面接口.基址}/ui/index.html`);
      assert.equal(首页.status, 200, "/ui/index.html 要能打开");
      assert.match(首页.headers.get("content-type") ?? "", /text\/html/, "给的得是网页");
      const 首页文本 = await 首页.text();
      assert.match(首页文本, /\/ui\/app\.css/, "页面里的外壳样式要指到 /ui/");
      assert.match(首页文本, /\/ui\/dep\/gridstack\/gridstack-all\.js/, "依赖也要指到 /ui/");
      assert.doesNotMatch(首页文本, /tansheng:\/\//, "浏览器里打不开 tansheng://，一个都不该留");

      const 脚本 = await fetch(`${页面接口.基址}/ui/app.mjs`);
      assert.equal(脚本.status, 200);
      assert.match(await 脚本.text(), /\/ui\/主题\/ribbon\.json/, "app.mjs 里的主题地址也要换");

      for (const [路径, 状态] of [
        ["/ui/app.css", 200],
        ["/ui/主题/ribbon.json", 200],
        ["/ui/dep/gridstack/gridstack-all.js", 200],
        ["/ui/panel/正常/index.js", 200],
        ["/ui/dep/gridstack/gridstack.js", 403],
        ["/ui/..%2f个人层%2f证件.md", 403],
        ["/ui/没有这个文件.js", 404],
      ]) {
        const 响应 = await fetch(`${页面接口.基址}${路径}`);
        assert.equal(响应.status, 状态, `${路径} 应该返回 ${状态}`);
        await 响应.text();
      }

      const 跳转 = await fetch(`${页面接口.基址}/ui`, { redirect: "manual" });
      assert.equal(跳转.status, 302, "/ui 要跳到 /ui/index.html");

      // 浏览器里没有 preload，面板列表只能问接口；形状要跟窗口「面板:列表」一样。
      const 面列表 = await fetch(`${页面接口.基址}/面板列表`);
      assert.equal(面列表.status, 200, "/面板列表 要能打开");
      const 面列表数据 = await 面列表.json();
      assert.ok(Array.isArray(面列表数据.面板), "面板要是个数组");
      assert.ok(Array.isArray(面列表数据.问题), "问题要是个数组");
      assert.equal(typeof 面列表数据.默认页面, "object", "默认页面要给对象");
      assert.doesNotMatch(
        JSON.stringify(面列表数据),
        /\/Users\/|\/tmp\//,
        "本机绝对路径不该吐给浏览器",
      );
    } finally {
      await 页面接口.关();
    }

    const 假能力 = async (名) => {
      if (名 === "板块.对话编号") return async ({ 名字 }) => ({ 名字, 对话编号: `板块-${名字}` });
      throw new Error(`找不到能力：${名}`);
    };
    const 参数 = await 填按钮参数(
      取按钮(白名单, "发一句话"),
      { 板块: "锤子", 文字: "你好" },
      假能力,
    );
    assert.deepEqual(参数, { 对话编号: "板块-锤子", 文字: "你好" });

    let 缺参数报错 = false;
    try {
      await 填按钮参数(取按钮(白名单, "发一句话"), { 文字: "你好" }, 假能力);
    } catch {
      缺参数报错 = true;
    }
    assert.equal(缺参数报错, true, "缺板块应该报错");

    // ---------- 任务池 ----------
    const 单们 = [];
    const 接口 = await 起接口(根, {}, { "任务池.列": 假任务池(单们) });
    try {
      // 1. 任务池还没有单子：和以前一样。先留一份底。
      const 空消息 = await 取(接口, "/消息");
      const 空台账 = await 取(接口, "/台账");
      assert.deepEqual(空消息, [], "任务池还没有单子时 /消息 还是空的");

      单们.push(
        {
          编号: "0001",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "修登录",
          时间: "2026-11-06T10:00:00.000Z",
          状态: "待领",
          谁在做: "",
          正文: "把登录修好",
        },
        {
          编号: "0002",
          消息编号: "消息-9",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "有消息编号的单子",
          时间: "2026-11-06T10:01:00.000Z",
          状态: "待领",
          谁在做: "锤子",
          正文: "这条已经在台账里了",
        },
        {
          编号: "0003",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "干完的事",
          时间: "2026-11-06T10:02:00.000Z",
          状态: "完成",
          谁在做: "锤子",
          正文: "干完了",
        },
        {
          编号: "0004",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "撤掉的事",
          时间: "2026-11-06T10:03:00.000Z",
          状态: "撤了",
          谁在做: "",
          正文: "不做了",
        },
      );

      const 消息们 = await 取(接口, "/消息");
      const 台账 = await 取(接口, "/台账");
      验第2条(消息们, 台账);

      // 3. 有消息编号的不重复；完成 / 撤了 不在欠账里，/消息 里仍显示。
      assert.ok(!消息们.some((条) => 条.编号 === "任务0002"), "有消息编号的单子不重复显示");
      assert.ok(消息们.some((条) => 条.编号 === "任务0003"), "完成的单子在 /消息 里仍显示");
      assert.ok(消息们.some((条) => 条.编号 === "任务0004"), "撤了的单子在 /消息 里仍显示");
      const 欠账编号 = new Set(
        台账.板块
          .flatMap((项) => [...(项.我欠谁 ?? []), ...(项.谁欠我 ?? [])])
          .map((条) => String(条.消息编号 ?? "")),
      );
      for (const 编号 of ["任务0002", "任务0003", "任务0004"]) {
        assert.equal(欠账编号.has(编号), false, `${编号} 不该算欠账`);
      }

      // 4. 任务池的单子一变，推一条台账刷新（台账和消息两个面板都认这条）。
      await 等任务池刷新(接口, () => {
        单们.push({
          编号: "0006",
          消息编号: "",
          谁派的: "锤子",
          给谁: "脑壳",
          同一件事: "新来的单子",
          时间: "2026-11-06T10:04:00.000Z",
          状态: "待领",
          谁在做: "",
          正文: "新派的一单",
        });
      });
    } finally {
      await 接口.关();
    }

    // ---------- bin/ready 认任务池 ----------
    const ready根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生界面接口-ready-"));
    try {
      写文件(path.join(ready根, "bin", "test"), "#!/usr/bin/env node\nconsole.log('全部通过');\n");
      fs.chmodSync(path.join(ready根, "bin", "test"), 0o755);
      const ready脚本 = path.resolve(插件目录, "..", "..", "bin", "ready");
      const 跑ready = () =>
        spawnSync(process.execPath, [ready脚本, "--根", ready根], {
          encoding: "utf8",
          timeout: 60000,
        });
      const 默认池 = path.join(ready根, "共享", "任务池");

      // 6. 只有一张「完成」的纯任务池单子 → 算走完一圈。
      写单(
        默认池,
        {
          编号: "0001",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "纯任务池的一单",
          时间: "2026-11-06T11:00:00.000Z",
          状态: "完成",
          谁在做: "锤子",
        },
        "干完了",
      );
      const 完成 = 跑ready();
      assert.match(
        完成.stdout,
        /✓ 有一张派单从发出到销账/,
        "任务池里有一张「完成」的单子，也算走完一圈",
      );

      // 6. 一张「待领」→ 不算。
      写单(
        默认池,
        {
          编号: "0001",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "纯任务池的一单",
          时间: "2026-11-06T11:00:00.000Z",
          状态: "待领",
          谁在做: "",
        },
        "还没干",
      );
      const 待领 = 跑ready();
      assert.doesNotMatch(待领.stdout, /✓ 有一张派单从发出到销账/, "只有待领的单子不算走完一圈");
      assert.match(待领.stdout, /✗ [^\n]*任务池/, "缺的那条要提到任务池");

      // 任务池目录认 config/本机.json 里的设置。
      写文件(
        path.join(ready根, "config", "本机.json"),
        JSON.stringify({ 任务池: { 目录: "共享/我的任务池" } }, null, 2),
      );
      写单(
        path.join(ready根, "共享", "我的任务池"),
        {
          编号: "0007",
          消息编号: "",
          谁派的: "脑壳",
          给谁: "锤子",
          同一件事: "配置里的目录",
          时间: "2026-11-06T11:01:00.000Z",
          状态: "完成",
          谁在做: "锤子",
        },
        "干完了",
      );
      const 配置 = 跑ready();
      assert.match(配置.stdout, /✓ 有一张派单从发出到销账/, "要认本机配置里的任务池目录");
    } finally {
      fs.rmSync(ready根, { recursive: true, force: true });
    }

    console.log(
      "界面接口自检通过：可读范围、403、截断、按钮白名单、浏览器入口 /ui/*、任务池单子、刷新通知、bin/ready 都按预期",
    );
  }
} catch (错误) {
  console.error(`界面接口自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(临时, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
