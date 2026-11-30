// 跑测试的失败清单（任务 0108，定案见 共享/话题/会-1794957014714-0266.md）
//
// 这条测试守三件事：
//   1. 每个失败条目都得有名字——包括以前「有用自检的插件都没找到」那种凭空 +1、却叫不出名字的来源；
//   2. 末行那个 N 就是清单长度（同一笔账一处权威），不许再从输出里数一遍；
//   3. 「每趟结束打一遍」和「末尾汇总」读的是同一份缓存，不是各算一遍。
//
// 反向（人工核）：把「没有找到任何插件自检」那条 push 删掉 → 第 3 条必须红（N 从 3 变 2）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 主体, 造无名条目, 失败清单默认, 取失败清单 } from "../bin/跑测试.mjs";

function 临时目录() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "跑测试失败清单-"));
}

function 写(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

/** 造一个根：两条故意失败的测试（有名字）+ 一条通过的；带自检就再加一个自检插件。
 *  坏样本行为可指定：`坏样本输出` 决定它在 --坏样本 趟往 stderr 打什么、`坏样本退出码` 是几。 */
function 造假根({ 带自检 = false, 带失败测试 = true, 坏样本输出 = "坏样本按预期报错", 坏样本退出码 = 1 } = {}) {
  const 根 = 临时目录();
  if (带失败测试) {
    写(
      path.join(根, "测试", "造失败.test.mjs"),
      [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'test("甲：故意失败一", () => { assert.equal(1, 2); });',
        'test("乙：故意失败二", () => { assert.equal("a", "b"); });',
        'test("丙：应当通过", () => {});',
        "",
      ].join("\n"),
    );
  }
  if (带自检) {
    写(
      path.join(根, "插件", "假插件", "selftest.js"),
      [
        'const 坏 = process.argv.includes("--坏样本");',
        坏样本输出 === "" ? 'console.log(坏 ? "" : "正常通过");' : `console.log(坏 ? ${JSON.stringify(坏样本输出)} : "正常通过");`,
        `process.exit(坏 ? ${坏样本退出码} : 0);`,
        "",
      ].join("\n"),
    );
  }
  return 根;
}

/** 跑一趟 主体，把 console 和子进程输出都收起来（子进程输出走 process.stdout.write，不走 console）。 */
function 跑一遍(根, 选项 = {}) {
  const 原表 = [console.log, console.error, process.stdout.write, process.stderr.write];
  const 行们 = [];
  const 收 = (一) => (行们.push(String(一)), true);
  console.log = 收;
  console.error = 收;
  process.stdout.write = 收;
  process.stderr.write = 收;
  try {
    const 结 = 主体(根, { 快照: "关", ...选项 });
    return { 结, 输出: 行们.join("\n") };
  } finally {
    [console.log, console.error, process.stdout.write, process.stderr.write] = 原表;
  }
}

/** node spec reporter 的原样输出（摘自 2026-11-17 版本之子那份造失败样本）。 */
const 真样本 = [
  "✖ 甲：故意失败一 (0.454708ms)",
  "✖ 乙：故意失败二 (0.079708ms)",
  "✔ 丙：应当通过 (0.045375ms)",
  "ℹ fail 2",
  "",
  "✖ failing tests:",
  "",
  "test at 测试/造失败.test.mjs:3:1",
  "✖ 甲：故意失败一 (0.454708ms)",
  "✖ 乙：故意失败二 (0.079708ms)",
  "不碰 ~/.pi：真的 ~/.pi 没有测试引起的变化",
  "有 3 条没过",
  "",
].join("\n");

test("1. 取失败清单：从 node 的 ✖ 行里取名字，正文和汇总段的重复去掉", () => {
  assert.deepEqual(
    取失败清单(真样本),
    ["甲：故意失败一", "乙：故意失败二"],
    "正文一次 + ✖ failing tests 汇总一次，同一名字只算一条；段标题「✖ failing tests:」不算",
  );
  // 去重是为了让清单长度能跟末行 N 对齐；不去重就会比 N 长。
  assert.equal(取失败清单(真样本).length, 2);
  assert.deepEqual(取失败清单("全部通过\n"), [], "没有失败就是空清单");
  assert.deepEqual(取失败清单(""), []);
});

test("2. 同一份输出解析两次，结果完全相等（读的是同一份数据，不是各算一遍）", () => {
  const 一 = 取失败清单(真样本);
  const 二 = 取失败清单(真样本);
  assert.deepEqual(一, 二);
  assert.notEqual(一, 二, "两次都该是新数组，但内容必须一模一样");
});

test("3. 端到端：两个有名 + 一个无名来源 → 清单 3 条、末行 N=3、N 就是清单长度", () => {
  const 根 = 造假根({ 带自检: false });
  try {
    const { 结, 输出 } = 跑一遍(根);
    assert.equal(结.失败们.length, 3, `清单要正好 3 条：${JSON.stringify(结.失败们)}`);
    const 名字们 = 结.失败们.map((一) => 一.名字);
    assert.ok(名字们.some((一) => 一.includes("甲：故意失败一")), `要点名第一条失败：${名字们.join("、")}`);
    assert.ok(名字们.some((一) => 一.includes("乙：故意失败二")), `要点名第二条失败：${名字们.join("、")}`);
    assert.ok(
      名字们.includes("没有找到任何插件自检"),
      `原来凭空 +1 的那处必须变成一条有名条目：${名字们.join("、")}`,
    );
    assert.equal(结.没过, 结.失败们.length, "末行 N 必须取清单长度，不许从输出里再数一遍");
    assert.match(输出, /有 3 条没过/);
    // 末尾真的把三条都打出来了（人要看得见，不用回头翻中间那 800 行）。
    const 清单段 = 输出.slice(输出.indexOf("== 没过清单"));
    assert.match(清单段, /共 3 条/);
    for (const 一 of 名字们) assert.ok(清单段.includes(一), `末尾清单里要有「${一}」：\n${清单段}`);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("4. 反向：同一个根补上一个正常自检插件 → 无名来源那条消失，N 从 3 变 2", () => {
  const 根 = 造假根({ 带自检: true });
  try {
    const { 结, 输出 } = 跑一遍(根);
    assert.equal(结.没过, 2, `有自检插件了就不该再有「没有找到任何插件自检」：${JSON.stringify(结.失败们)}`);
    assert.ok(
      !结.失败们.some((一) => 一.名字 === "没有找到任何插件自检"),
      "这条只在真的没找到自检时才进清单，不许每趟都 +1",
    );
    assert.match(输出, /有 2 条没过/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("5. 末尾清单有上限：失败清单最多条 可调，超了写「…还有 M 条」并指向完整清单", () => {
  assert.equal(失败清单默认.最多条, 20, "默认 20 条");
  const 根 = 造假根({ 带自检: false });
  try {
    const { 结, 输出 } = 跑一遍(根, { 失败清单最多条: 1 });
    assert.equal(结.没过, 3, "截断只影响「打几条」，不影响 N");
    const 清单段 = 输出.slice(输出.indexOf("== 没过清单"));
    assert.equal(清单段.split("\n").filter((一) => /^\d+\. /.test(一)).length, 1, `只打 1 条：\n${清单段}`);
    assert.match(清单段, /…还有 2 条，完整清单见上方 ✖ failing tests:/, `截断要指向完整清单：\n${清单段}`);
    assert.match(输出, /有 3 条没过/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("6. 自检趟的失败也带名字（正常趟 / 坏样本趟各叫各的）", () => {
  const 根 = 造假根({ 带自检: true });
  try {
    // 正常自检故意退 1：这条必须叫「自检 假插件（正常）」，不许是个没名字的 +1。
    写(
      path.join(根, "插件", "假插件", "selftest.js"),
      ["const 坏 = process.argv.includes(\"--坏样本\");", "console.log(坏 ? \"坏样本按预期报错\" : \"正常却退了 1\");", "process.exit(1);", ""].join(
        "\n",
      ),
    );
    const { 结 } = 跑一遍(根);
    const 名字们 = 结.失败们.map((一) => 一.名字);
    assert.ok(名字们.includes("自检 假插件（正常）"), `正常趟没过要带名字：${名字们.join("、")}`);
    assert.equal(结.没过, 结.失败们.length);
    assert.equal(结.没过, 2 + 1, "两条有名测试失败 + 一条自检趟失败");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("7. 造无名条目：名字空着也要有名字，不许出现空名字的条目", () => {
  assert.deepEqual(造无名条目("快照核对：真的 ~/.pi 变了", "快照核对"), {
    名字: "快照核对：真的 ~/.pi 变了",
    趟: "快照核对",
  });
  assert.deepEqual(造无名条目("", "自检 假插件（坏样本）"), {
    名字: "自检 假插件（坏样本）",
    趟: "自检 假插件（坏样本）",
  });
  assert.equal(造无名条目("", "").名字, "没说明的失败", "名字和趟都空着也要有个说法，不能是空串");
});

// ── 坏样本趟的判据（任务 0111）──
// 「退出码非 0」不够：坏样本自己抛 AssertionError 也是非 0，那是**没抓住**，不是按预期。
// 判据：退出非 0 **且** 输出里没有 AssertionError / 自检出错。
test("7. 坏样本趟：输出里带 AssertionError 的，不算按预期（哪怕退出码是 1）", () => {
  const 根 = 造假根({
    带自检: true,
    坏样本输出: "自检出错：AssertionError [ERR_ASSERTION]: 坏样本那条断言自己红了",
    坏样本退出码: 1,
  });
  const { 结, 输出 } = 跑一遍(根);
  assert.ok(结.没过 >= 1, `带了断言错误的坏样本趟必须判不过：${输出}`);
  assert.match(输出, /坏样本趟抛了断言错误，不算按预期/, "理由要说清是「抛了断言错误」，不能只说没按预期");
});

test("8. 坏样本趟：输出里只含「自检出错」的，同样不算按预期", () => {
  const 根 = 造假根({ 带自检: true, 坏样本输出: "自检出错：别的错", 坏样本退出码: 1 });
  const { 结, 输出 } = 跑一遍(根);
  assert.ok(结.没过 >= 1, `「自检出错」出现就必须判不过：${输出}`);
});

test("9. 坏样本趟：退出 1 且输出干净 → 按预期过（对照组，别把正常坏样本一起判死）", () => {
  const 根 = 造假根({ 带自检: true, 带失败测试: false });
  const { 结, 输出 } = 跑一遍(根);
  assert.equal(结.没过, 0, `干净的坏样本趟不该判不过：${输出}`);
  assert.match(输出, /按预期报错/);
});

// ── 坏样本趟还要认出「真抓住了」的标记（任务 0113）──
// 只有趟.坏样本 === true 的趟才要求输出里有「按预期」：光看退出非 0，空输出 / 崩了都能冒充。
test("10. 坏样本趟：退出 1 但输出里没有「按预期」标记 → 判不过", () => {
  const 根 = 造假根({ 带自检: true, 坏样本输出: "随随便便就退出了", 坏样本退出码: 1 });
  const { 结, 输出 } = 跑一遍(根);
  assert.ok(结.没过 >= 1, `没有「按预期」标记的坏样本趟必须判不过：${输出}`);
  assert.match(输出, /没打出「按预期」标记/, "理由要说清缺的是标记");
});

test("11. 正常趟不要求这个标记（只有坏样本趟才要）", () => {
  // 正常趟：一个干净自检（正常退出 0、输出里没有「按预期」）+ 一条通过的测试。
  const 根 = 造假根({ 带自检: true, 带失败测试: false, 坏样本输出: "坏样本按预期报错" });
  写(path.join(根, "测试", "干净.test.mjs"), 'import test from "node:test";\ntest("好好的", () => {});\n');
  const { 结, 输出 } = 跑一遍(根);
  assert.equal(结.没过, 0, `正常趟不该因为没「按预期」被判不过：${输出}`);
});
