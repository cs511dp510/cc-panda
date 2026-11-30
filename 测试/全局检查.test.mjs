// 全局检查：只有发动机碰 pi、不写死绝对路径和用户名、插件之间不互相 import、各自的自检真会报。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { 项目根 } from "./工具.mjs";

const 排除目录 = new Set([
  "node_modules",
  ".git",
  "data",
  ".副本",
  "docs",
  "任务",
  "上游底稿",
]);

const 代码后缀 = new Set([".mjs", ".js", ".cjs", ".ts"]);

function 走一遍(根, 处理) {
  if (!fs.existsSync(根)) return;
  const 栈 = [根];
  while (栈.length > 0) {
    const 当前 = 栈.pop();
    for (const 项 of fs.readdirSync(当前, { withFileTypes: true })) {
      const 位置 = path.join(当前, 项.name);
      if (项.isDirectory()) {
        if (排除目录.has(项.name)) continue;
        栈.push(位置);
      } else if (项.isFile()) {
        处理(位置, 项.name);
      }
    }
  }
}

function 相对项目(文件) {
  return path.relative(项目根, 文件).split(path.sep).join("/");
}

const 包前缀 = ["@earendil" + "-works/", "@mario" + "zechner/"];

function 找import(文本) {
  const 结果 = [];
  const 规则 = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g;
  const 直接import = /import\s+["']([^"']+)["']/g;
  for (const 规则项 of [规则, 直接import]) {
    let 匹配;
    while ((匹配 = 规则项.exec(文本)) !== null) 结果.push(匹配[1]);
  }
  return 结果;
}

function 扫pi依赖(根) {
  const 违规 = [];
  走一遍(根, (文件) => {
    if (!代码后缀.has(path.extname(文件))) return;
    const 相对 = path.relative(根, 文件).split(path.sep).join("/");
    if (相对.startsWith("插件/发动机/")) return;
    const 文本 = fs.readFileSync(文件, "utf8");
    for (const 名字 of 找import(文本)) {
      if (包前缀.some((前缀) => 名字.includes(前缀))) {
        违规.push({ 文件: 相对, 说明: `不该出现的 import：${名字}` });
      }
    }
  });
  return 违规;
}

/**
 * 这一段看起来像不像网址：往左扩到分隔符，看这一段里有没有「://」。
 * 网址里带的家目录段不是本机路径（例如查飞书开放平台文档那种网址），不该报。
 */
function 像网址(文本, 位置) {
  let 左 = 位置;
  while (左 > 0 && !/[\s"'`()<>|,;=]/.test(文本[左 - 1])) 左--;
  return 文本.slice(左, 位置).includes("://");
}

/** 文本里有没有「真的写死」这个片段：出现在网址里的一律不算。 */
function 写死了(文本, 片段) {
  let 位置 = 文本.indexOf(片段);
  while (位置 >= 0) {
    if (!像网址(文本, 位置)) return true;
    位置 = 文本.indexOf(片段, 位置 + 片段.length);
  }
  return false;
}

function 扫绝对路径(根) {
  const 用户目录 = "/Use" + "rs/";
  const 家目录 = "/ho" + "me/";
  const Windows盘 = "C:" + "\\";
  const 用户名 = os.userInfo().username;
  // config/本机.json 是唯一不查用户名的文件：库路径里会带本机用户名。
  const 不查用户名的配置 = "config/本机.json";
  const 违规 = [];

  走一遍(根, (文件) => {
    const 后缀 = path.extname(文件);
    const 相对 = path.relative(根, 文件).split(path.sep).join("/");
    const 该看 =
      代码后缀.has(后缀) ||
      相对 === "package.json" ||
      (相对.startsWith("config/") && 后缀 === ".json") ||
      (相对.startsWith("bin/") && !后缀);
    if (!该看) return;

    const 文本 = fs.readFileSync(文件, "utf8");
    for (const [说明, 片段] of [
      ["写死了本机用户目录", 用户目录],
      ["写死了 Linux 家目录", 家目录],
      ["写死了 Windows 盘符", Windows盘],
    ]) {
      if (写死了(文本, 片段)) 违规.push({ 文件: 相对, 说明: `${说明}：${片段}` });
    }
    if (用户名 && 相对 !== 不查用户名的配置 && 文本.includes(用户名)) {
      违规.push({ 文件: 相对, 说明: `出现了当前用户名：${用户名}` });
    }
  });
  return 违规;
}

// 外壳核心是共享模块（可读路径、面板说明等），各面板/插件都可以引，不算跨插件。
// 要放宽或收紧就改这一个表，别在判断里散着写。
const 跨插件放行的共享目录 = [["界面", "外壳", "核心"]];

function 在目录内(目标, 目录) {
  // 先 resolve 再用 path.sep 收尾比对，防「插件/A」误匹配「插件/A2」。
  return 目标 === 目录 || 目标.startsWith(目录 + path.sep);
}

function 扫插件跨引用(根) {
  const 插件根 = path.join(根, "插件");
  const 放行目录 = 跨插件放行的共享目录.map((段) => path.resolve(根, ...段));
  const 违规 = [];
  if (!fs.existsSync(插件根)) return 违规;

  for (const 项 of fs.readdirSync(插件根, { withFileTypes: true })) {
    if (!项.isDirectory()) continue;
    const 自己文件夹 = path.join(插件根, 项.name);
    const 栈 = [自己文件夹];
    while (栈.length > 0) {
      const 当前 = 栈.pop();
      for (const 文件项 of fs.readdirSync(当前, { withFileTypes: true })) {
        const 位置 = path.join(当前, 文件项.name);
        if (文件项.isDirectory()) {
          栈.push(位置);
          continue;
        }
        if (!代码后缀.has(path.extname(位置))) continue;
        const 文本 = fs.readFileSync(位置, "utf8");
        for (const 名字 of 找import(文本)) {
          if (!名字.startsWith(".")) continue;
          const 目标 = path.resolve(path.dirname(位置), 名字);
          if (在目录内(目标, 自己文件夹)) continue;
          if (放行目录.some((目录) => 在目录内(目标, 目录))) continue;
          违规.push({
            文件: path.relative(根, 位置).split(path.sep).join("/"),
            说明: `插件「${项.name}」import 了自己文件夹外面：${名字}`,
          });
        }
      }
    }
  }
  return 违规;
}

test("13. 只有发动机碰 pi：扫全部代码，再造一个违规样本确认会报", () => {
  const 真的 = 扫pi依赖(项目根);
  assert.deepEqual(真的, [], `发动机以外出现了 pi 的 import：${JSON.stringify(真的, null, 2)}`);

  const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检查-"));
  try {
    const 样本 = 'import { fauxProvider } from "' + 包前缀[0] + 'pi-ai";\n';
    fs.writeFileSync(path.join(临时, "坏样本.mjs"), 样本, "utf8");
    const 违规 = 扫pi依赖(临时);
    assert.equal(违规.length, 1, "造了违规样本，检查必须报出来");
    assert.match(违规[0].说明, /pi-ai/);
  } finally {
    fs.rmSync(临时, { recursive: true, force: true });
  }
});

test("14. 不写死绝对路径和用户名：扫全部代码和 config/，再造反例确认会报", () => {
  const 真的 = 扫绝对路径(项目根);
  assert.deepEqual(真的, [], `代码或 config 里写死了本机路径/用户名：${JSON.stringify(真的, null, 2)}`);

  const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检查-"));
  try {
    const 用户目录 = "/Use" + "rs/";
    const 样本 = 'const p = "' + 用户目录 + '某某/文件";\n';
    fs.writeFileSync(path.join(临时, "坏样本.mjs"), 样本, "utf8");
    const 违规 = 扫绝对路径(临时);
    assert.ok(违规.length >= 1, "造了绝对路径样本，检查必须报出来");
    assert.match(违规[0].说明, /用户目录/);
  } finally {
    fs.rmSync(临时, { recursive: true, force: true });
  }

  const 临时2 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检查-"));
  try {
    const 用户名 = os.userInfo().username;
    const 样本 = 'const 用户名 = "' + 用户名 + '";\n';
    fs.writeFileSync(path.join(临时2, "坏样本.mjs"), 样本, "utf8");
    const 违规 = 扫绝对路径(临时2);
    assert.ok(违规.some((项) => 项.说明.includes("当前用户名")), "造了用户名样本，检查必须报出来");
  } finally {
    fs.rmSync(临时2, { recursive: true, force: true });
  }

  // config/本机.json 只有这一份文件不查用户名；绝对路径照样查。
  const 临时3 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检查-"));
  try {
    const 库名 = "个人笔记";
    const 库键 = 库名 + "库";
    const 配置目录 = path.join(临时3, "config");
    fs.mkdirSync(配置目录, { recursive: true });
    const 配置路径 = path.join(配置目录, "本机.json");

    fs.writeFileSync(
      配置路径,
      JSON.stringify({ [库键]: { 路径: [`~/Library/Mobile Documents/iCloud~md~obsidian/Documents/${库名}`] } }),
      "utf8",
    );
    assert.deepEqual(扫绝对路径(临时3), [], "config/本机.json 里的库名不该被当成用户名报");

    fs.writeFileSync(
      配置路径,
      JSON.stringify({ [库键]: { 路径: ["/Use" + `rs/某人/Library/Mobile Documents/iCloud~md~obsidian/Documents/${库名}`] } }),
      "utf8",
    );
    const 违规 = 扫绝对路径(临时3);
    assert.ok(
      违规.some((项) => 项.说明.includes("用户目录")),
      "config/本机.json 里写本机用户目录绝对路径，仍然必须报",
    );
  } finally {
    fs.rmSync(临时3, { recursive: true, force: true });
  }
});

test("15. 插件之间不互相 import：出了自己文件夹就报错，造反例确认会报", () => {
  const 真的 = 扫插件跨引用(项目根);
  assert.deepEqual(真的, [], `插件之间互相 import 了：${JSON.stringify(真的, null, 2)}`);

  const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检查-"));
  try {
    const 坏插件 = path.join(临时, "插件", "坏插件");
    fs.mkdirSync(坏插件, { recursive: true });
    fs.writeFileSync(
      path.join(坏插件, "index.js"),
      'import { 东西 } from "../别人的东西.js";\nexport function setup() {}\n',
      "utf8",
    );
    const 违规 = 扫插件跨引用(临时);
    assert.equal(违规.length, 1, "造了跨插件 import 样本，检查必须报出来");
    assert.match(违规[0].说明, /自己文件夹外面/);
  } finally {
    fs.rmSync(临时, { recursive: true, force: true });
  }
});

test("15b. 引外壳核心算共享模块不报；引别的插件照样报", () => {
  const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生检查-"));
  try {
    // 共用的外壳核心模块：各插件都能引，不许报。
    const 核心 = path.join(临时, "界面", "外壳", "核心");
    fs.mkdirSync(核心, { recursive: true });
    fs.writeFileSync(path.join(核心, "可读路径.mjs"), "export const 可读路径 = [];\n", "utf8");

    // 正例：仿「申请」引 界面/外壳/核心/可读路径.mjs，不报
    const 甲 = path.join(临时, "插件", "甲");
    fs.mkdirSync(甲, { recursive: true });
    fs.writeFileSync(
      path.join(甲, "面板检查.mjs"),
      'const 模块 = await import("../../界面/外壳/核心/可读路径.mjs");\nexport default 模块;\n',
      "utf8",
    );
    fs.writeFileSync(path.join(甲, "同目录.mjs"), "export const x = 1;\n", "utf8");

    assert.deepEqual(扫插件跨引用(临时), [], "引外壳核心是自己的共享模块，不该报");

    // 反例：插件 乙 引插件 甲 的文件，必报
    const 乙 = path.join(临时, "插件", "乙");
    fs.mkdirSync(乙, { recursive: true });
    fs.writeFileSync(
      path.join(乙, "index.mjs"),
      'import { x } from "../甲/同目录.mjs";\nexport const y = x;\n',
      "utf8",
    );
    const 违规 = 扫插件跨引用(临时);
    assert.equal(违规.length, 1, `插件引插件必须报，实际：${JSON.stringify(违规, null, 2)}`);
    assert.match(违规[0].说明, /插件「乙」/);
    assert.match(违规[0].说明, /甲\/同目录\.mjs/);

    // 前缀陷阱：插件「甲2」不能被「甲」的宽限误盖住（各自文件夹判断也得 resolve）
    const 甲2 = path.join(临时, "插件", "甲2");
    fs.mkdirSync(甲2, { recursive: true });
    fs.writeFileSync(
      path.join(甲2, "index.mjs"),
      'import "../甲/同目录.mjs";\n',
      "utf8",
    );
    const 违规2 = 扫插件跨引用(临时);
    assert.equal(违规2.length, 2, `插件「甲2」引「甲」也必须报，实际：${JSON.stringify(违规2, null, 2)}`);
  } finally {
    fs.rmSync(临时, { recursive: true, force: true });
  }
});

test("19. pi 接口速查：点名的文件路径都真的存在", () => {
  const 速查 = path.join(项目根, "docs", "pi接口速查.md");
  assert.ok(fs.existsSync(速查), "docs/pi接口速查.md 不存在");

  const 文本 = fs.readFileSync(速查, "utf8");
  const 候选 = [...文本.matchAll(/`([^`\n]+)`/g)].map((匹配) => 匹配[1]);
  // 只查「看起来是路径」的代码片段：项目内路径，或 pi 的 node_modules 路径
  const 路径们 = [
    ...new Set(
      候选.filter(
        (项) =>
          /^(插件|内核|测试|bin|任务|docs|node_modules)\//.test(项) &&
          !/[<*…]/.test(项) &&
          !项.endsWith("/"),
      ),
    ),
  ];
  assert.ok(路径们.length >= 10, `速查里至少要点名十个文件，实际只有 ${路径们.length} 个`);

  // 在副本（git worktree）里跑测试时，node_modules 通常只在主目录有一份。
  // 往上找真正的依赖目录，不能因为副本里没有软链就误报。
  function 找依赖路径(相对) {
    const 段 = 相对.split("/");
    if (段[0] !== "node_modules") return path.join(项目根, 相对);
    let 当前 = 项目根;
    while (true) {
      const 候选 = path.join(当前, ...段);
      if (fs.existsSync(候选)) return 候选;
      const 上一级 = path.dirname(当前);
      if (上一级 === 当前) break;
      当前 = 上一级;
    }
    return path.join(项目根, 相对);
  }

  const 不存在 = 路径们.filter((相对) => !fs.existsSync(找依赖路径(相对)));
  assert.deepEqual(不存在, [], `速查里这些路径不存在：${不存在.join("、")}`);
});

test("4. 每个插件的自检：正常过；--坏样本 必须真报（非 0）", () => {
  const 插件根 = path.join(项目根, "插件");
  const 插件们 = fs
    .readdirSync(插件根, { withFileTypes: true })
    .filter((项) => 项.isDirectory() && fs.existsSync(path.join(插件根, 项.name, "selftest.js")))
    .map((项) => 项.name);

  assert.ok(插件们.length >= 2, `应该至少有两个带自检的插件，实际：${插件们.join("、")}`);

  for (const 名字 of 插件们) {
    const 目录 = path.join(插件根, 名字);
    const 正常 = spawnSync(process.execPath, ["selftest.js"], {
      cwd: 目录,
      encoding: "utf8",
      timeout: 60000,
      env: { ...process.env, HOME: process.env.TANSHENG_测试用HOME ?? process.env.HOME },
    });
    assert.equal(
      正常.status,
      0,
      `插件「${名字}」自检没过：\n${正常.stdout}\n${正常.stderr}`,
    );

    const 坏 = spawnSync(process.execPath, ["selftest.js", "--坏样本"], {
      cwd: 目录,
      encoding: "utf8",
      timeout: 60000,
      env: { ...process.env, HOME: process.env.TANSHENG_测试用HOME ?? process.env.HOME },
    });
    assert.ok(
      坏.status !== null && 坏.status !== 0,
      `插件「${名字}」的 --坏样本 必须非 0 退出，但它没真报：\n${坏.stdout}\n${坏.stderr}`,
    );
  }
});
