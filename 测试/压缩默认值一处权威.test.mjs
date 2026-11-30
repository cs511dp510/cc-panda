// 0118 压缩默认值只许一处权威：插件/发动机/默认设置.json 的「压缩」节。
// 起因：同一组值写过三份（默认设置.json 的压缩节、压缩.mjs 的 压缩默认值、折叠旧工具结果里的 = 20），
// 其中 默认设置.json 那份当时没有任何代码读，是「没人读的第二个账本」。
//
// 夹具四条：
//   1. 两条路径相等：合压缩配置({}, {}) 算出的四样 == 默认设置.json 的「压缩」节。
//   2. 折叠旧工具结果 不传保留轮数时，行为 == 传 默认设置.json 的 旧工具结果保留轮数。
//   3. 算压缩设置 不传目标触发线/保留时，也用 默认设置.json 的值（第三条路径，同一条账）。
//   4. 结构：压缩.mjs 必须真的读 默认设置.json，且源码里不许再写这些默认值的字面量。
//
// 反向验证（交回时实测过，写在任务单里）：
//   - 删 默认设置.json 的「保留」那一行 → 第 1/3 条红（模块当场报「缺字段」）。
//   - 把 压缩.mjs 的 压缩默认值 改回写死 目标触发线: 1 → 第 1/3 条红。
//   - 折叠旧工具结果 默认值改回写死 20、同时把 JSON 的 旧工具结果保留轮数 改成 5 → 第 2 条红。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { 合压缩配置, 算压缩设置, 折叠旧工具结果 } from "../插件/发动机/压缩.mjs";

const 项目根 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const 默认设置文件 = path.join(项目根, "插件", "发动机", "默认设置.json");
const 压缩文件 = path.join(项目根, "插件", "发动机", "压缩.mjs");

/** 每次都现读文件，不用模块缓存的副本——测试要看的就是「文件里写的」。 */
function 读权威压缩节() {
  return JSON.parse(fs.readFileSync(默认设置文件, "utf8")).压缩;
}

/** 造 n 轮 assistant + toolResult，折叠测试用。 */
function 造消息(n) {
  const 们 = [];
  for (let i = 1; i <= n; i += 1) {
    们.push({
      role: "assistant",
      content: [
        { type: "text", text: `第 ${i} 轮` },
        { type: "toolCall", id: `t${i}`, name: "bash", arguments: { command: `echo ${i}` } },
      ],
    });
    们.push({
      role: "toolResult",
      toolCallId: `t${i}`,
      toolName: "bash",
      content: [{ type: "text", text: `第 ${i} 轮结果\n二行\n三行` }],
    });
  }
  return 们;
}

/** 只看「折了哪几条」，折叠摘要里带轮数距离，内容本来就会一样，比条数和位置最实。 */
function 折叠概况(结果) {
  return {
    条数: 结果.折叠条数 ?? 0,
    文本: JSON.stringify(结果),
  };
}

test("1-1 合压缩配置({}, {}) 的四样 == 默认设置.json 的「压缩」节", () => {
  const 权威 = 读权威压缩节();
  const 算出 = 合压缩配置({}, {});
  assert.equal(算出.目标触发线, 权威.目标触发线);
  assert.equal(算出.保留, 权威.保留);
  assert.equal(算出.旧工具结果保留轮数, 权威.旧工具结果保留轮数);
  assert.deepEqual(算出.压缩模型, 权威.压缩模型);
  assert.equal(算出.启用, 权威.启用, "总开关的默认值也得跟 JSON 一致");
});

test("1-2 折叠旧工具结果 不传保留轮数 == 传 JSON 的 旧工具结果保留轮数", () => {
  const 权威 = 读权威压缩节();
  const 轮数 = 权威.旧工具结果保留轮数;
  // 轮数要够多才折得动：多给 5 轮，折的正好是这 5 轮
  const 总数 = 轮数 + 5;
  const 默认 = 折叠旧工具结果(造消息(总数));
  const 明说 = 折叠旧工具结果(造消息(总数), { 保留轮数: 轮数 });
  assert.deepEqual(折叠概况(默认), 折叠概况(明说));
  assert.equal(默认.折叠条数, 5, `默认应该按 JSON 的 ${轮数} 轮保留，折 5 条`);
});

test("1-3 算压缩设置 不传目标触发线/保留 == 用 JSON 的值算出来", () => {
  const 权威 = 读权威压缩节();
  const 窗口 = 1000000;
  const 默认 = 算压缩设置({ 窗口 });
  const 明说 = 算压缩设置({ 窗口, 目标触发线: 权威.目标触发线, 保留: 权威.保留 });
  assert.deepEqual(默认, 明说);
  assert.equal(默认.触发点, 权威.目标触发线);
  assert.equal(默认.keepRecentTokens, 权威.保留);
});

test("1-4 结构：压缩.mjs 真读 默认设置.json，源码里没有写死的默认值", () => {
  const 源码 = fs.readFileSync(压缩文件, "utf8");
  assert.ok(源码.includes("默认设置.json"), "压缩.mjs 必须从 默认设置.json 取值");
  const 权威 = 读权威压缩节();
  for (const 键 of ["目标触发线", "保留", "旧工具结果保留轮数"]) {
    const 数 = 权威[键];
    assert.equal(
      new RegExp(`(?<!\\d)${数}(?!\\d)`).test(源码),
      false,
      `压缩.mjs 里不该再写死 ${键} = ${数}，那又是一份账本`,
    );
  }
  const 型号 = 权威.压缩模型.型号;
  assert.equal(源码.includes(型号), false, `压缩.mjs 里不该再写死压缩模型 ${型号}`);
});
