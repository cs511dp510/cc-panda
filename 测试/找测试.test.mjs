// 验收「找测试 + 执行计划」抽成共享模块 + bin/test 主体化（任务：抽找测试共享模块）。
// 这个文件是 bin/test 的观测面：以前把 selftest 的 --坏样本 那趟删掉，没有任何东西会红。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";
import { 执行计划, 清单 } from "../bin/共用/找测试.mjs";
import { 主体, 解析选项 } from "../bin/跑测试.mjs";

function 临时目录() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "找测试-"));
}

function 写(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

function 相对(根, 文件) {
  return path.relative(根, 文件).split(path.sep).join("/");
}

/**
 * 历史基准对账：基准里的每一条都必须在「现在」里；「现在」多出来的算新增。
 * 只判方向，不维护任何文件白名单——项目长出新测试是常态，基准少一条才是事故。
 */
function 对账(基准, 现在) {
  const 现在集 = new Set(现在);
  const 基准集 = new Set(基准);
  return {
    缺失: 基准.filter((一) => !现在集.has(一)),
    新增: 现在.filter((一) => !基准集.has(一)),
  };
}

/** 一条相对路径是不是「三处遍历范围」里的合法测试文件（范围的定义在 bin/共用/找测试.mjs）。 */
function 是合法测试路径(相对路径) {
  if (/^测试\/(?:.+\/)*[^/]+\.test\.mjs$/.test(相对路径)) return true;
  return /^插件\/[^/]+\/(?:测试\/(?:.+\/)*[^/]+\.test\.mjs|selftest\.js)$/.test(相对路径);
}

/** 造一个够用的假根：三处标记各一个（测试/、插件/<名字>/测试/、插件/<名字>/selftest.js）。 */
function 造假根({ 正常退出码 = 0 } = {}) {
  const 根 = 临时目录();
  写(
    path.join(根, "测试", "__标记甲.test.mjs"),
    'import test from "node:test";\ntest("假根甲", () => {});\n',
  );
  写(
    path.join(根, "插件", "假插件", "测试", "__标记乙.test.mjs"),
    'import test from "node:test";\ntest("假根乙", () => {});\n',
  );
  写(
    path.join(根, "插件", "假插件", "selftest.js"),
    [
      "// 假插件自检：正常退 0，带 --坏样本 退 1。",
      `const 坏 = process.argv.includes("--坏样本");`,
      "console.log(坏 ? \"坏样本按预期报错\" : \"正常通过\");",
      `process.exit(坏 ? 1 : ${正常退出码});`,
      "",
    ].join("\n"),
  );
  return 根;
}

test("1. 清单(根)：测试/、插件/<名字>/测试/、插件/<名字>/selftest.js 三处都要收，而且要带类型", () => {
  const 根 = 造假根();
  try {
    const 结果 = 清单(根);
    const 按相对 = 结果.map((一) => ({ 路径: 相对(根, 一.路径), 类型: 一.类型 }));
    assert.deepEqual(
      按相对,
      [
        { 路径: "插件/假插件/selftest.js", 类型: "selftest.js" },
        { 路径: "插件/假插件/测试/__标记乙.test.mjs", 类型: "test.mjs" },
        { 路径: "测试/__标记甲.test.mjs", 类型: "test.mjs" },
      ],
      "少一个分支（测试/ 递归、插件 */测试/ 递归、selftest.js）这里就会对不上",
    );
    for (const 一 of 结果) {
      assert.ok(path.isAbsolute(一.路径), "清单里给的是绝对路径，调用方不用再猜根");
      assert.ok(["test.mjs", "selftest.js"].includes(一.类型), "每条都必须带类型");
    }
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("2. 清单(真项目)：历史基准（2026-11-11 那 85 条）一条都不许少；新增测试允许，但必须真存在、真在范围内", () => {
  const 落盘 = JSON.parse(
    fs.readFileSync(path.join(项目根, "板块", "锤子", "任务", "改前清单-20261111.json"), "utf8"),
  );
  const 现在 = 清单(项目根).map((一) => 相对(项目根, 一.路径));
  assert.equal(new Set(现在).size, 现在.length, "清单里出现重复条目：三处遍历互相捞了");

  const { 缺失, 新增 } = 对账(落盘.清单, 现在);
  // 基准是「那天在跑的那批」，不是永久完整清单：新增测试不该让这条红，基准少一条才该红。
  assert.deepEqual(缺失, [], `基准里的测试少了 ${缺失.length} 条（遍历范围被改坏或文件被删，不是新增）：\n${缺失.join("\n")}`);

  // 不维护新增白名单：只要每条都真在磁盘上、真落在三处范围里，就放行。
  for (const 一 of 新增) {
    assert.ok(fs.existsSync(path.join(项目根, 一)), `清单里有、磁盘上没有：${一}`);
    assert.ok(是合法测试路径(一), `新增的这条不在三处遍历范围内，说明它被别的分支捞进来了：${一}`);
  }

  // 反向：别让 是合法测试路径 变成永远返回 true 的空断言。
  for (const 看着像 of ["插件/甲/别的/x.test.mjs", "测试/x.test.js", "插件/甲/selftest.mjs", "插件/甲/测试/x.mjs"]) {
    assert.ok(!是合法测试路径(看着像), `「${看着像}」不在遍历范围里，却被判成合法`);
  }
});

test("3. 执行计划：一个 selftest 必须两趟，且坏样本那趟期望失败；.test.mjs 合成一趟跑", () => {
  const 根 = 造假根();
  try {
    const 项们 = 清单(根);
    const 自检项 = 项们.find((一) => 一.类型 === "selftest.js");
    const 趟们 = 执行计划(自检项);
    assert.deepEqual(
      趟们.map((一) => ({ 参数: 一.参数, 期望成功: 一.期望成功 })),
      [
        { 参数: ["selftest.js"], 期望成功: true },
        { 参数: ["selftest.js", "--坏样本"], 期望成功: false },
      ],
      "把 --坏样本 那趟删掉、或者把它改成期望成功，这里要红",
    );
    for (const 一 of 趟们) {
      assert.equal(一.工作目录, path.dirname(自检项.路径), "自检要在插件自己文件夹里跑");
      assert.ok(一.超时毫秒 > 0, "自检那两趟要带自己的超时");
    }

    const 全部趟 = 执行计划(项们);
    const 测试趟 = 全部趟.filter((一) => 一.工作目录 === null);
    assert.equal(测试趟.length, 1, ".test.mjs 合成一趟跑，别一个文件开一个 node");
    assert.deepEqual(
      测试趟[0].参数.slice(0, 3),
      ["--test", "--test-force-exit", "--test-concurrency=1"],
      // --test-force-exit 是 2026-11-17 加的：跑完就退，不等残留句柄（那天挂到 600 秒被超时杀掉）。
      "测试那一趟的参数要跟以前一样",
    );
    assert.equal(测试趟[0].期望成功, true);
    assert.equal(全部趟.length, 1 + 2, "两个 .test.mjs 一趟 + 一个自检两趟");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("4. 默认值：不传选项解析出来就是旧默认（硬编码四个期望值）", () => {
  assert.deepEqual(解析选项({}), { 只跑: null, 快照: true, 超时: 600000, 报错即停: false });
  assert.deepEqual(解析选项(), { 只跑: null, 快照: true, 超时: 600000, 报错即停: false });
  // 传了的要认，写「开/关」也认（配置和命令行里都是这么写的）。
  assert.deepEqual(解析选项({ 只跑: ["测试/甲.test.mjs"], 快照: "关", 超时: 1000, 报错即停: "开" }), {
    只跑: ["测试/甲.test.mjs"],
    快照: false,
    超时: 1000,
    报错即停: true,
  });
  assert.throws(() => 解析选项({ 超时: 0 }), /超时/, "超时写 0 或负数不该被默默接受");
});

test("5. 端到端（真 spawn）：假根里全过 → 没过 0", () => {
  const 根 = 造假根();
  const 原日志 = console.log;
  const 原错 = console.error;
  const 输出 = [];
  const 收一收 = (一) => 输出.push(String(一));
  const 原写 = process.stdout.write;
  const 原错写 = process.stderr.write;
  console.log = 收一收;
  console.error = 收一收;
  // 主体 把子进程的 stdout 原样转发（process.stdout.write），不是走 console，两边都得接住。
  process.stdout.write = (一) => (收一收(一), true);
  process.stderr.write = (一) => (收一收(一), true);
  try {
    const 结果 = 主体(根, { 快照: "关" });
    assert.equal(结果.没过, 0, "假根里测试和自检都有坏样本退 1，应该全过");
    assert.equal(结果.清单条数, 3);
    assert.equal(结果.趟数, 1 + 2, "两个 .test.mjs 一趟 + 自检两趟，一趟都不许少");
    // 反向：被外层测试套件传染就悄悄跳过文件（假通过）。这里真的看见两个测试跑过才算数。
    const 全文 = 输出.join("\n");
    assert.ok(全文.includes("假根甲") && 全文.includes("假根乙"), `两个 .test.mjs 必须真跑：\n${全文}`);
    assert.ok(!全文.includes("skipping running files"), "被当成嵌套测试跳过文件了，那是假通过");
  } finally {
    console.log = 原日志;
    console.error = 原错;
    process.stdout.write = 原写;
    process.stderr.write = 原错写;
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("6. 端到端（真 spawn）：自检正常也退 1 → 没过 1，且只跑两趟就够判", () => {
  const 根 = 造假根({ 正常退出码: 1 });
  const 原日志 = console.log;
  const 原错 = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    const 结果 = 主体(根, { 快照: "关" });
    assert.equal(结果.没过, 1, "正常自检退 1，必须算没过");
  } finally {
    console.log = 原日志;
    console.error = 原错;
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("7. 只跑 只过滤清单，不绕开执行计划：只给 selftest.js 也照样跑两趟", () => {
  const 根 = 造假根();
  const 原日志 = console.log;
  const 原错 = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    const 结果 = 主体(根, { 快照: "关", 只跑: ["插件/假插件/selftest.js"] });
    assert.equal(结果.没过, 0);
    assert.equal(结果.清单条数, 1, "只跑 把清单过滤成一条");
    assert.equal(结果.趟数, 2, "一条 selftest 也要正常 + 坏样本两趟，不许少跑");

    const 不认得 = 主体(根, { 快照: "关", 只跑: ["插件/没有这个/selftest.js"] });
    assert.ok(不认得.没过 >= 1, "只跑指向清单上没有的文件，不能当通过");
  } finally {
    console.log = 原日志;
    console.error = 原错;
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("8. 报错即停：第一趟不过就停，后面的趟不跑", () => {
  const 根 = 造假根({ 正常退出码: 1 });
  const 原日志 = console.log;
  const 原错 = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    const 结果 = 主体(根, { 快照: "关", 报错即停: "开" });
    assert.equal(结果.没过, 1);
    // 第一趟是全部测试（过），第二趟是自检正常（没过）→ 坏样本那趟就不跑了，共 2 趟而不是 3 趟。
    assert.equal(结果.趟数, 2, "开着报错即停时，自检正常没过就不该再跑坏样本那趟");
  } finally {
    console.log = 原日志;
    console.error = 原错;
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("9. bin/test 只是一层薄入口：不许再写第二份遍历/判定/spawn", () => {
  const 原文 = fs.readFileSync(path.join(项目根, "bin", "test"), "utf8");
  for (const 片段 of ["readdirSync", "spawnSync", "--test-concurrency", 'endsWith(".test.mjs")', "selftest.js"]) {
    assert.ok(!原文.includes(片段), `bin/test 里不该出现「${片段}」：这说明逻辑漏在入口里了`);
  }
  assert.ok(原文.includes("主体(根, 选项)"), "入口最后要调 主体(根, 选项)");
  assert.ok(!fs.readFileSync(path.join(项目根, "bin", "check"), "utf8").includes("endsWith(\".test.mjs\")"),
    "bin/check 里也不许再留自己那份遍历，去找 bin/共用/找测试.mjs");
});

test("10. 新长出来的测试真能被发现；基准少一条必红（假根里走一遍对账）", () => {
  const 根 = 造假根();
  try {
    const 改前 = 清单(根).map((一) => 相对(根, 一.路径));
    // 项目正常长新测试：一个在插件的测试/ 子目录，一个在顶层测试/ 的子目录。
    写(
      path.join(根, "插件", "假插件", "测试", "子目录", "__新来.test.mjs"),
      'import test from "node:test";\ntest("新来", () => {});\n',
    );
    写(
      path.join(根, "测试", "子目录", "__深处.test.mjs"),
      'import test from "node:test";\ntest("深处", () => {});\n',
    );
    const 改后 = 清单(根).map((一) => 相对(根, 一.路径));
    const 长出来 = 对账(改前, 改后);
    assert.deepEqual(长出来.缺失, [], "只是新增，不该报基准缺失");
    assert.deepEqual(
      [...长出来.新增].sort(),
      ["插件/假插件/测试/子目录/__新来.test.mjs", "测试/子目录/__深处.test.mjs"].sort(),
      "新长出来的测试必须真被清单收到，漏一个就是新测试被静默丢掉",
    );

    // 反向：基准里少一条必须报出来，否则这套对账形同虚设。
    const 少了 = 改后.filter((一) => 一 !== "测试/__标记甲.test.mjs");
    assert.deepEqual(对账(改后, 少了).缺失, ["测试/__标记甲.test.mjs"], "基准缺一条必须红");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
