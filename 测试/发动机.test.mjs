// 发动机的验收测试：两条对话同时跑、发完马上返回、看对话、卡死。
// 全部用真 pi + pi 自带的假模型，不调真模型、不联网。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 默认设置, 合设置, 读默认设置, 换算占用 } from "../插件/发动机/index.js";
import {
  复制插件,
  等,
  装插件,
  造临时根,
} from "./工具.mjs";

const 长话 = "这是一段很长的话，用来让上下文有东西可以压缩。".repeat(40);

async function 起发动机() {
  const 临时 = await 造临时根({ 压缩: { 保留最近token: 1 } });
  复制插件(临时.根, "发动机");
  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: 临时.根 + "/插件",
  });
  if (装好.注册表.跳过().length > 0) {
    throw new Error(`发动机没装上：${JSON.stringify(装好.注册表.跳过())}`);
  }
  const 能力 = async (名) => 装好.注册表.取能力(名);
  return { 临时, ...装好, 能力 };
}

async function 收(发动机) {
  try {
    await 发动机.注册表.关全部();
  } catch {
    // 收尾出错不盖住测试结果。
  }
  发动机.还原根();
  发动机.临时.清理();
}

test("9. 两条对话同时跑：名字不同，回复各自回来，不串", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");
    const 列 = await 发动机.能力("发动机.列对话");

    // 甲不传模型，用 config/本机.json 里的默认模型（测试里默认是假模型）。
    const 甲 = await 开({ 名字: "甲", 开场提示词: "你是甲。" });
    const 乙 = await 开({ 名字: "乙", 开场提示词: "你是乙。", 模型: { 提供方: "假", 型号: "假" } });
    assert.notEqual(甲.对话编号, 乙.对话编号);

    await 排({ 对话编号: 甲.对话编号, 回答: [{ 文字: "我是甲的回答" }] });
    await 排({ 对话编号: 乙.对话编号, 回答: [{ 文字: "我是乙的回答" }] });

    const 说完 = [];
    const 出错 = [];
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));
    发动机.总线.订阅("对话.出错", (数据) => 出错.push(数据));

    const 甲发 = await 发({ 对话编号: 甲.对话编号, 文字: "甲，说一句" });
    const 乙发 = await 发({ 对话编号: 乙.对话编号, 文字: "乙，说一句" });
    assert.equal(甲发.已收下, true);
    assert.equal(乙发.已收下, true);

    await 等(() => 说完.length >= 2, 15000, "两条对话都说完");
    assert.deepEqual(出错, []);

    const 按编号 = new Map(说完.map((项) => [项.对话编号, 项]));
    assert.equal(按编号.get(甲.对话编号)?.回复, "我是甲的回答");
    assert.equal(按编号.get(甲.对话编号)?.名字, "甲");
    assert.equal(按编号.get(乙.对话编号)?.回复, "我是乙的回答");
    assert.equal(按编号.get(乙.对话编号)?.名字, "乙");

    const 列表 = await 列({});
    assert.equal(列表.length, 2);
    assert.deepEqual(列表.map((项) => 项.名字).sort(), ["乙", "甲"]);

    // 对话记录要落盘；关对话不许删记录文件。
    const 对话目录 = path.join(发动机.临时.根, "data", "插件", "发动机", "对话");
    const 记录文件 = fs.readdirSync(对话目录).filter((名字) => 名字.endsWith(".jsonl"));
    assert.ok(记录文件.length >= 2, `两条对话应该各有一个记录文件，实际：${记录文件.join("、")}`);

    const 关 = await 发动机.能力("发动机.关对话");
    await 关({ 对话编号: 甲.对话编号 });
    await 关({ 对话编号: 乙.对话编号 });
    for (const 文件 of 记录文件) {
      assert.ok(fs.existsSync(path.join(对话目录, 文件)), `关对话后记录文件不该被删：${文件}`);
    }
    assert.equal((await 列({})).length, 0, "关完应该一条对话都不剩");
  } finally {
    await 收(发动机);
  }
});

test("10. 发完马上返回；对方忙时再发一句，两句回复都回来（排队不丢）", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");

    const 对话 = await 开({ 名字: "慢对话", 开场提示词: "慢慢说。", 模型: { 提供方: "假", 型号: "假" } });
    const 第一句 = "长".repeat(400);
    await 排({
      对话编号: 对话.对话编号,
      回答: [{ 文字: 第一句 }, { 文字: "第二句" }],
    });

    const 说完 = [];
    const 出错 = [];
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));
    发动机.总线.订阅("对话.出错", (数据) => 出错.push(数据));

    const 开始 = performance.now();
    const 第一次 = await 发({ 对话编号: 对话.对话编号, 文字: "第一句，慢慢说" });
    const 用时 = performance.now() - 开始;
    assert.ok(用时 < 50, `「发一句话」应该 50 毫秒内返回，实际 ${用时.toFixed(1)} 毫秒`);
    assert.deepEqual(第一次, { 已收下: true, 对方忙: false, 轮次: 1, 消息来源: "板块" });

    const 第二次 = await 发({ 对话编号: 对话.对话编号, 文字: "第二句，排队" });
    assert.equal(第二次.已收下, true);
    assert.equal(第二次.对方忙, true, "第一条还在跑，第二条应该看到「对方忙」");

    await 等(() => 说完.length >= 2, 20000, "两句回复都回来");
    assert.deepEqual(出错, []);
    assert.equal(说完[0].回复, 第一句);
    assert.equal(说完[1].回复, "第二句");
  } finally {
    await 收(发动机);
  }
});

test("10b. 对方忙时用「插话」也不丢消息", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");

    const 对话 = await 开({ 名字: "插话对话", 开场提示词: "慢慢说。", 模型: { 提供方: "假", 型号: "假" } });
    const 第一句 = "长".repeat(200);
    await 排({
      对话编号: 对话.对话编号,
      回答: [{ 文字: 第一句 }, { 文字: "插话回复" }],
    });

    const 说完 = [];
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));

    await 发({ 对话编号: 对话.对话编号, 文字: "第一句，慢慢说" });
    // 等第一条真的开始流式输出，再插话，才走 steer 而不是排队。
    await new Promise((解决) => setTimeout(解决, 300));
    const 插话 = await 发({ 对话编号: 对话.对话编号, 文字: "插一句", 方式: "插话" });
    assert.equal(插话.已收下, true);
    assert.equal(插话.对方忙, true);

    await 等(() => 说完.length >= 2, 20000, "插话也进来");
    assert.equal(说完[0].回复, 第一句);
    assert.equal(说完[1].回复, "插话回复");
  } finally {
    await 收(发动机);
  }
});

test("11. 看对话：回答过程中忙，说完后不忙；测不出就说测不出", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");
    const 看 = await 发动机.能力("发动机.看对话");

    const 对话 = await 开({ 名字: "忙不忙", 开场提示词: "慢慢说。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({ 对话编号: 对话.对话编号, 回答: [{ 文字: "长".repeat(400) }] });

    let 说完 = 0;
    发动机.总线.订阅("对话.说完了", () => {
      说完 += 1;
    });

    await 发({ 对话编号: 对话.对话编号, 文字: "开始" });
    const 忙时 = await 看({ 对话编号: 对话.对话编号 });
    assert.equal(忙时.名字, "忙不忙");
    assert.equal(忙时.忙, true, "回答过程中应该忙");
    assert.ok(
      忙时.占用 === "测不出" ||
        (typeof 忙时.占用 === "object" && Number.isFinite(忙时.占用.已用)),
      `占用应该是对象或「测不出」：${JSON.stringify(忙时.占用)}`,
    );

    await 等(() => 说完 >= 1, 20000, "说完");
    const 闲时 = await 看({ 对话编号: 对话.对话编号 });
    assert.equal(闲时.忙, false, "说完后应该不忙");

    assert.equal(换算占用(undefined), "测不出");
    assert.equal(换算占用({ tokens: null, contextWindow: 128000, percent: null }), "测不出");
    assert.equal(换算占用({ tokens: 100, contextWindow: null, percent: 1 }), "测不出");
    assert.deepEqual(换算占用({ tokens: 100, contextWindow: 1000, percent: 10 }), {
      已用: 100,
      上限: 1000,
      百分比: 10,
    });
  } finally {
    await 收(发动机);
  }
});

async function 跑卡死场景(回答, 等回复) {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");

    const 对话 = await 开({ 名字: "卡死测试", 开场提示词: "测试压缩。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({ 对话编号: 对话.对话编号, 回答 });

    const 卡死 = [];
    const 说完 = [];
    const 压缩开始 = [];
    const 压缩结束 = [];
    发动机.总线.订阅("对话.卡死", (数据) => 卡死.push(数据));
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));
    发动机.总线.订阅("对话.压缩开始", (数据) => 压缩开始.push(数据));
    发动机.总线.订阅("对话.压缩结束", (数据) => 压缩结束.push(数据));

    for (let 序 = 0; 序 < 4; 序++) {
      await 发({ 对话编号: 对话.对话编号, 文字: `第 ${序 + 1} 句：${长话}` });
    }

    if (等回复) {
      await 等(() => 说完.length >= 1, 20000, "救回来后说完");
      await new Promise((解决) => setTimeout(解决, 300));
    } else {
      await 等(() => 卡死.length >= 1, 20000, "等「对话.卡死」");
    }

    return { 卡死, 说完, 压缩开始, 压缩结束 };
  } finally {
    await 收(发动机);
  }
}

test("12. 两次超限 → 收到「对话.卡死」；一次超限救回来 → 不许收到", async () => {
  const 卡死结果 = await 跑卡死场景(
    [
      { 文字: "一" },
      { 文字: "二" },
      { 文字: "三" },
      { 超限: true },
      { 文字: "摘要" },
      { 超限: true },
      { 文字: "摘要2" },
    ],
    false,
  );
  assert.equal(卡死结果.卡死.length, 1, "两次超限应该报一次「对话.卡死」");
  assert.match(卡死结果.卡死[0].原因, /overflow|too long|超限/i);
  assert.ok(卡死结果.压缩开始.length >= 1, "应该有压缩开始事件");
  assert.ok(卡死结果.压缩结束.length >= 1, "应该有压缩结束事件");

  const 救回结果 = await 跑卡死场景(
    [
      { 文字: "一" },
      { 文字: "二" },
      { 文字: "三" },
      { 超限: true },
      { 文字: "摘要" },
      { 文字: "普通" },
      { 文字: "摘要2" },
    ],
    true,
  );
  assert.equal(救回结果.卡死.length, 0, "一次超限救回来后不该报「对话.卡死」");
  assert.ok(救回结果.说完.length >= 1, "救回来后应该有「对话.说完了」");
});

test("假模型开关：没允许假模型时，不注册「发动机.假模型.排回答」", async () => {
  const 临时 = await 造临时根({
    允许假模型: false,
    默认模型: { 提供方: "opencode-go", 型号: "deepseek-v4.1-flash" },
  });
  复制插件(临时.根, "发动机");
  const 装好 = await 装插件({
    根: 临时.根,
    配置: 临时.配置,
    插件目录: 临时.根 + "/插件",
  });
  try {
    assert.ok(装好.注册表.已装().some((项) => 项.名字 === "发动机"));
    await assert.rejects(
      装好.注册表.取能力("发动机.假模型.排回答"),
      /发动机\.假模型\.排回答/,
    );
  } finally {
    try {
      await 装好.注册表.关全部();
    } finally {
      装好.还原根();
      临时.清理();
    }
  }
});

test("工具参数名是中文时，给模型看的全换成英文代号，调回来能翻回中文（2026-11-04：脑壳的工具收不到参数）", async () => {
  const { 换成英文参数 } = await import("../插件/发动机/index.js");
  const 原 = {
    type: "object",
    properties: {
      项目: { type: "string" },
      块: { type: "array", items: { type: "object", properties: { 给谁: { type: "string" }, 现象: { type: "string" } }, required: ["给谁"] } },
    },
    required: ["项目"],
  };
  const { 格式, 还原 } = 换成英文参数(原);
  assert.doesNotMatch(JSON.stringify(Object.keys(格式.properties)), /[^\x00-\x7f]/, "给模型的参数名里不能有中文");
  assert.doesNotMatch(JSON.stringify(Object.keys(格式.properties.a2.items.properties)), /[^\x00-\x7f]/);
  assert.match(格式.properties.a1.description, /项目/);
  assert.deepEqual(还原({ a1: "参考项目", a2: [{ a1: "锤子", a2: "x" }] }), { 项目: "参考项目", 块: [{ 给谁: "锤子", 现象: "x" }] });
  assert.deepEqual(还原({ 项目: "直接用中文也收得到" }), { 项目: "直接用中文也收得到" });
});

test("工具名是中文时，给模型看的全换成英文名（2026-11-04：帮手连报 4 次 400，一句话说不出来）", async () => {
  const { 换成英文工具名, 换回中文工具名 } = await import("../插件/发动机/index.js");
  const 现在的工具名 = [
    "发对外消息", "记对齐", "拆活", "派活", "开帮手", "组合结论", "备份",
    "申请改页面", "申请装面板", "提议改进", "开会", "收话题", "删进回收站",
    "发消息给板块", "巡检", "换会话", "以后新加的没写英文名",
  ];
  const 英文 = 现在的工具名.map((名) => 换成英文工具名(名));
  for (const [序, 名] of 英文.entries()) {
    assert.match(名, /^[a-zA-Z0-9_-]+$/, `「${现在的工具名[序]}」给模型的工具名里有非法字符：${名}`);
  }
  assert.equal(new Set(英文).size, 英文.length, `工具名撞了：${JSON.stringify(英文)}`);
  assert.deepEqual(英文.map((名) => 换回中文工具名(名)), 现在的工具名, "英文名要能翻回中文原名");
  assert.equal(换成英文工具名("read"), "read", "本来就是英文的基础工具照原样");
  assert.equal(换回中文工具名("read"), "read");
});

test("工具英文代号按名字定，跟注册顺序无关（2026-11-10：重启后 tool_16 变成了「追加决策」）", async () => {
  const 模块地址 = new URL("../插件/发动机/index.js", import.meta.url).href;
  // 每份都是全新的模块实例，工具名表是空的，等于「换一次加载顺序重新注册」
  const 开一份 = () => import(`${模块地址}?v=${Date.now()}-${Math.random()}`);

  const 甲 = await 开一份();
  const 顺序1 = ["甲的测试工具", "乙的测试工具", "丙的测试工具"];
  const 号1 = new Map(顺序1.map((名) => [名, 甲.换成英文工具名(名)]));

  const 乙 = await 开一份();
  const 顺序2 = ["丙的测试工具", "甲的测试工具", "乙的测试工具"];
  const 号2 = new Map(顺序2.map((名) => [名, 乙.换成英文工具名(名)]));

  for (const 名 of 顺序1) {
    assert.equal(号2.get(名), 号1.get(名), `「${名}」换了注册顺序就换了代号：${号1.get(名)} → ${号2.get(名)}`);
    assert.match(号1.get(名), /^[a-zA-Z0-9_-]+$/, `「${名}」的代号里有非法字符：${号1.get(名)}`);
  }
  assert.equal(new Set(号1.values()).size, 顺序1.length, `不同工具撞号了：${JSON.stringify([...号1])}`);
  assert.deepEqual([...号2.values()].map((代号) => 乙.换回中文工具名(代号)).sort(), [...顺序1].sort(), "代号要能翻回中文原名");

  // 手写英文名的照旧优先，不能被兜底改掉
  assert.equal(甲.换成英文工具名("发对外消息"), "send_outside_message");
  assert.equal(乙.换成英文工具名("发对外消息"), "send_outside_message");
  assert.equal(甲.换成英文工具名("read"), "read");

  // 同一份模块里再问一次，还是同一个号
  assert.equal(甲.换成英文工具名("甲的测试工具"), 号1.get("甲的测试工具"));
});

test("13. 看排队能看到排队的两句话，清排队只留指定那句（真从排队里拿掉）", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");
    const 看排 = await 发动机.能力("发动机.看排队");
    const 清排 = await 发动机.能力("发动机.清排队");

    const 对话 = await 开({ 名字: "排队对话", 开场提示词: "慢慢说。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({
      对话编号: 对话.对话编号,
      回答: [{ 文字: "长".repeat(400) }, { 文字: "留下的那句的回复" }],
    });

    const 说完 = [];
    const 出错 = [];
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));
    发动机.总线.订阅("对话.出错", (数据) => 出错.push(数据));

    await 发({ 对话编号: 对话.对话编号, 文字: "第一句，慢慢说" });
    // 等第一条真的开始流式输出，后面发的才会进排队而不是直接跑。
    await new Promise((解决) => setTimeout(解决, 300));
    await 发({ 对话编号: 对话.对话编号, 文字: "要撤的这句" });
    await 发({ 对话编号: 对话.对话编号, 文字: "留下的那句" });

    const 排着 = await 看排({ 对话编号: 对话.对话编号 });
    assert.equal(排着.对话编号, 对话.对话编号);
    assert.equal(排着.忙, true, "第一条还在跑，应该忙");
    assert.deepEqual(排着.插话, [], "这两句都是排队，不是插话");
    assert.deepEqual(排着.排队, ["要撤的这句", "留下的那句"]);

    const 清 = await 清排({ 对话编号: 对话.对话编号, 留下: ["留下的那句"] });
    assert.deepEqual(清.清掉, { 插话: 0, 排队: 1 });
    assert.deepEqual(清.放回, { 插话: 0, 排队: 1 });

    const 清完 = await 看排({ 对话编号: 对话.对话编号 });
    assert.deepEqual(清完.排队, ["留下的那句"], "撤掉的那句不该还留在排队里");
    assert.deepEqual(清完.插话, []);

    await 等(() => 说完.length >= 2, 20000, "第一句和留下的那句都说完");
    assert.deepEqual(出错, []);
    assert.equal(说完[0].回复, "长".repeat(400));
    assert.equal(说完[1].回复, "留下的那句的回复");

    // 空对话/没排队：计数都是 0，不报错。
    const 排完了 = await 看排({ 对话编号: 对话.对话编号 });
    assert.equal(排完了.忙, false);
    assert.deepEqual(排完了.排队, []);
    assert.deepEqual(排完了.插话, []);
    const 清空 = await 清排({ 对话编号: 对话.对话编号 });
    assert.deepEqual(清空.清掉, { 插话: 0, 排队: 0 });
    assert.deepEqual(清空.放回, { 插话: 0, 排队: 0 });

    // 对话不存在照现有规矩报错。
    await assert.rejects(看排({ 对话编号: "没这条" }), /找不到对话/);
    await assert.rejects(清排({ 对话编号: "没这条" }), /找不到对话/);
  } finally {
    await 收(发动机);
  }
});

test("14. 看进度：从记录文件末尾取最近几步，工具和回答都在，最近的在前", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");
    const 看进度 = await 发动机.能力("发动机.看进度");

    const 对话 = await 开({ 名字: "看进度对话", 开场提示词: "看看进度。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({
      对话编号: 对话.对话编号,
      回答: [{ 工具: "read", 参数: { path: "AGENTS.md" } }, { 文字: "先看一眼清单，清单在三行里" }],
    });

    let 说完 = 0;
    发动机.总线.订阅("对话.说完了", () => {
      说完 += 1;
    });
    await 发({ 对话编号: 对话.对话编号, 文字: "说说做到哪了" });
    await 等(() => 说完 >= 1, 20000, "说完");

    const 进度 = await 看进度({ 对话编号: 对话.对话编号 });
    assert.equal(进度.对话编号, 对话.对话编号);
    assert.equal(typeof 进度.忙, "boolean");
    assert.ok(Array.isArray(进度.步骤), "步骤要是一个数组");
    assert.ok(进度.步骤.length >= 1, `步骤一条都没有：${JSON.stringify(进度)}`);

    for (const 步 of 进度.步骤) {
      assert.ok(["工具", "回答"].includes(步.类型), `类型不对：${步.类型}`);
      assert.equal(typeof 步.摘要, "string");
      assert.ok(步.摘要.trim().length > 0, `摘要空着：${JSON.stringify(步)}`);
      assert.ok(步.摘要.length <= 81, `摘要最长 80 字：${步.摘要.length}`);
    }

    const 全部摘要 = 进度.步骤.map((步) => 步.摘要).join("\n");
    assert.ok(
      进度.步骤.some((步) => 步.类型 === "工具" && 步.摘要.includes("read") && 步.摘要.includes("AGENTS.md")),
      `工具那一步没取到名字和参数：${全部摘要}`,
    );
    assert.match(全部摘要, /清单在三行里/, `回答没取到：${全部摘要}`);
    // 最近的在前：最后那句回答排第一，工具那步排在它后面。
    assert.match(进度.步骤[0].摘要, /清单在三行里/, `最近的步骤该在最前：${JSON.stringify(进度.步骤)}`);

    // 条数只取最近的几条消息，不会比全量更多。
    const 一步 = await 看进度({ 对话编号: 对话.对话编号, 条数: 1 });
    assert.ok(一步.步骤.length >= 1, "取一条消息也要有东西");
    assert.ok(一步.步骤.length <= 进度.步骤.length, "取了更少的消息不该变多");
    assert.match(一步.步骤[0].摘要, /清单在三行里/, "取一条消息要拿到最近的那句");

    await assert.rejects(看进度({ 对话编号: "没这条" }), /找不到对话/);
  } finally {
    await 收(发动机);
  }
});

test("15. DeepSeek 官方型号在选择列表里，默认模型没被动过（任务 0029）", (t) => {
  // 这条比的是「本机配好的默认模型」；刚克隆、还没配模型时跳过，不算失败。
  const 本机路径 = path.join(process.cwd(), "config", "本机.json");
  if (!fs.existsSync(本机路径)) {
    t.skip("还没有 config/本机.json（bin/setup 才生成），跳过");
    return;
  }
  const 本机 = JSON.parse(fs.readFileSync(本机路径, "utf8"));
  if (!本机.默认模型?.提供方 || !本机.默认模型?.型号) {
    t.skip("本机还没配默认模型（config/本机.json），跳过");
    return;
  }

  const 官方 = [
    { 提供方: "deepseek", 型号: "deepseek-flash" },
    { 提供方: "deepseek", 型号: "deepseek-v4-pro" },
  ];
  const 有 = (清单) =>
    官方.every((要) => 清单.some((项) => 项.提供方 === 要.提供方 && 项.型号 === 要.型号));

  assert.ok(有(默认设置.可选模型), `index.js 的默认可选模型缺 DeepSeek 官方：${JSON.stringify(默认设置.可选模型)}`);
  assert.ok(有(读默认设置().可选模型), `默认设置.json 里缺 DeepSeek 官方：${JSON.stringify(读默认设置().可选模型)}`);

  // 本机配置里的列表会盖掉默认列表，所以要连本机配置一起看。
  const 生效 = 合设置(读默认设置(), 本机.发动机).可选模型;
  assert.ok(有(生效), `叹生实际能选的列表里缺 DeepSeek 官方：${JSON.stringify(生效)}`);

  // 加型号不许顺手改默认模型。
  assert.equal(本机.默认模型?.提供方, "opencode-go", "默认模型的提供方被改了");
  assert.equal(本机.默认模型?.型号, "deepseek-v4.1-flash", "默认模型的型号被改了");
});

test("16. 每条消息自带来源、回答跟着触发它的那条走（来源: 飞书 / 板块）", async () => {
  const 发动机 = await 起发动机();
  try {
    const 开 = await 发动机.能力("发动机.开对话");
    const 排 = await 发动机.能力("发动机.假模型.排回答");
    const 发 = await 发动机.能力("发动机.发一句话");

    const 对话 = await 开({ 名字: "专线对话", 开场提示词: "慢慢说。", 模型: { 提供方: "假", 型号: "假" } });
    await 排({
      对话编号: 对话.对话编号,
      回答: [{ 文字: "回给飞书的那句" }, { 文字: "回给板块的那句" }],
    });

    const 说完 = [];
    发动机.总线.订阅("对话.说完了", (数据) => 说完.push(数据));

    // 第一条：飞书的私聊
    const 甲 = await 发({ 对话编号: 对话.对话编号, 文字: "飞书问的那句", 来源: "飞书" });
    assert.equal(甲.消息来源, "飞书", "返回里要带这条消息的来源");
    assert.equal(甲.轮次, 1, "返回里要带这条消息的轮次");

    // 第二轮：板块的活排在后面
    await 发({ 对话编号: 对话.对话编号, 文字: "板块报的那句", 来源: "板块" });

    await 等(() => 说完.length >= 2, 20000, "两句回答都该回来");
    assert.equal(说完[0].轮次, 1);
    assert.equal(说完[0].消息来源, "飞书", "第一句回答跟着飞书那条消息走");
    assert.equal(说完[1].轮次, 2);
    assert.equal(说完[1].消息来源, "板块", "第二句回答跟着板块那条消息走");

    // 发进对话的原文第一行固定是 来源: xxx
    const 记录文本 = fs.readFileSync(
      path.isAbsolute(对话.记录文件) ? 对话.记录文件 : path.join(发动机.临时.根, 对话.记录文件),
      "utf8",
    );
    assert.match(记录文本, /来源: 飞书\\n飞书问的那句/, "飞书那条要带来源");
    assert.match(记录文本, /来源: 板块\\n板块报的那句/, "板块那条要带来源");
  } finally {
    await 收(发动机);
  }
});
