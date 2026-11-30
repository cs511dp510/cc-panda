// 0117 试点判据（一）：连跟 20 轮，上下文曲线落在 2~6 万，不越线。
// 真 pi + pi 自带的假模型（不联网、不花钱）；临时目录，不碰项目真实数据。
// 重跑：bin/test --只跑 测试/压缩试点判据.test.mjs
//
// 为什么要造一个大开场：真锤子的开场约 9500 token，第一轮就到不了 2 万；
// 这里把开场放大到约 1.5~2 万 token，好让「整条曲线都在 2~6 万」这条判据
// 从第一轮就能成立，测的是「压不压、压完回不回得来」，不是开场大小。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 造临时根, 复制插件, 装插件, 等 } from "./工具.mjs";

const 一句长话 = "这是一段很长的话，用来让上下文涨起来，压下去，再看看它会不会越线。".repeat(350);
const 大开场 = "开场。".repeat(25000);

async function 起() {
  const 临时 = await 造临时根({
    额外配置: {
      压缩: {
        启用: true,
        目标触发线: 60000,
        保留: 20000,
        旧工具结果保留轮数: 20,
        // 故意配一个不存在的型号：压缩就走会话自己的（假）模型，测试不联网、不花钱。
        压缩模型: { 提供方: "测试", 型号: "不存在" },
      },
    },
  });
  fs.mkdirSync(path.join(临时.根, "板块", "锤子"), { recursive: true });
  fs.writeFileSync(
    path.join(临时.根, "板块", "锤子", "配置.json"),
    JSON.stringify({ 名字: "锤子", 压缩: { 开: true } }),
    "utf8",
  );
  复制插件(临时.根, "发动机");
  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: path.join(临时.根, "插件"),
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`发动机没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }
  return { 临时, ...装好, 能力: async (名) => 装好.注册表.取能力(名) };
}

test("⑧ 连跟 20 轮：每轮上下文都在 2~6 万之间，不越线", async () => {
  const 发动机 = await 起();
  const 每轮 = [];
  const 压缩完成 = [];
  let 收了 = false;
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");
    const 看 = await 发动机.能力("发动机.看对话");

    发动机.总线.订阅("发动机.压缩完成", (数据) => 压缩完成.push(数据));

    const 对话 = await 开({
      名字: "板块-锤子-20261118-051250-8527",
      开场提示词: 大开场,
      模型: { 提供方: "假", 型号: "假" },
    });
    await 排({ 对话编号: 对话.对话编号, 回答: Array.from({ length: 25 }, (_, i) => ({ 文字: `收到${i}` })) });

    const 说完 = [];
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));

    for (let 轮 = 1; 轮 <= 20; 轮 += 1) {
      const 前 = 说完.length;
      await 发({ 对话编号: 对话.对话编号, 文字: `第 ${轮} 轮：${一句长话}` });
      await 等(() => 说完.length > 前, 30000, `第 ${轮} 轮说完`);
      // 压缩那一瞬间 pi 报不出占用（tokens 是 null），等它缓过来再取。
      let 已用 = null;
      for (let 试 = 0; 试 < 20; 试 += 1) {
        const 报道 = await 看({ 对话编号: 对话.对话编号 });
        if (Number.isFinite(报道?.占用?.已用)) {
          已用 = 报道.占用.已用;
          break;
        }
        await new Promise((解决) => setTimeout(解决, 150));
      }
      // 刚压完那一轮 pi 会报不出占用（compaction 后 projection 要重建），如实记成 null，
      // 不拿它当越线，也不偷偷补一个数。
      每轮.push(Number.isFinite(已用) ? 已用 : null);
    }

    // 每轮打出来，试点后直接能看曲线（bin/test 会把它显示出来）。
    console.log(`20 轮上下文曲线（token）：${每轮.join(" → ")}`);
    console.log(`压缩次数：${压缩完成.length}；每次：${压缩完成.map((条) => `${条.压缩前token}→${条.压缩后token}`).join("，") || "无"}`);

    const 有效 = 每轮.map((值, i) => ({ 值, 轮: i + 1 })).filter((项) => Number.isFinite(项.值));
    assert.ok(有效.length >= 17, `测得出的轮次太少（${有效.length}/20），判据不成立`);
    const 最小项 = 有效.reduce((a, b) => (a.值 <= b.值 ? a : b));
    const 最大项 = 有效.reduce((a, b) => (a.值 >= b.值 ? a : b));
    assert.ok(最小项.值 >= 20000, `第 ${最小项.轮} 轮只有 ${最小项.值}，低于 2 万`);
    assert.ok(最大项.值 <= 60000, `第 ${最大项.轮} 轮到了 ${最大项.值}，超过 6 万（触发线没管住）`);
    // 触发线真的管事了：20 轮里至少压过一次，而且压缩前后对得上
    assert.ok(压缩完成.length >= 1, "20 轮应该至少触发一次压缩");
    for (const 条 of 压缩完成) {
      if (Number.isFinite(条.压缩前token) && Number.isFinite(条.压缩后token)) {
        assert.ok(条.压缩前token > 条.压缩后token, "压缩后应该比压缩前小");
        assert.ok(条.压缩后token <= 60000, "压完不该还在 6 万以上");
      }
      assert.ok(Number.isFinite(条.耗时毫秒), "要记耗时");
      assert.ok(typeof 条.用的模型 === "string" && 条.用的模型, "要记用的模型");
      // 「多花的调用次数和钱」要能单独报，字段不许漏
      assert.ok(Number.isFinite(条.多花调用次数), "要记多花调用次数");
      assert.ok("这次花费" in 条, "要记这次花费（报不出来可以是 null）");
      assert.ok(typeof 条.原因 === "string" && 条.原因, "要记压缩原因");
    }
  } finally {
    if (!收了) {
      try {
        await 发动机.注册表.关全部();
      } catch {
        // 收尾出错不盖住测试结果
      }
      发动机.还原根();
      发动机.临时.清理();
      收了 = true;
    }
  }
});
