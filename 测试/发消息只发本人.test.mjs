// 发消息：飞书只发本人私聊。
// 本人私聊 + 干净内容/带密钥 → 真发；别人/群/多值拼接 → 已拒：飞书只发本人；
// 频控默认「只记不拦」：超频照发、台账写「本次超频 N 条」；改成 false 才落待发。阈值从 config/本机.json → 发消息.直发 读，改了就变。
// 全程用临时根 + 本地假飞书服务，不连真飞书、不联网、不花钱。
// 红法：
//   - 删掉 核心.mjs 里「是不是私聊本人」的前缀判定行（return 值.startsWith(前缀)），至少红 3 条；
//   - 删掉「是不是私聊本人」里的多值强校验（if (多个) return false），第 5 条必须红。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 建发消息 } from "../插件/发消息/核心.mjs";

const 本人 = "oc_self测试本人";
const 群 = "oc_group测试群";
const 干净话 = "今天下午三点碰一下，地址在老地方。";

/** 起一个假飞书：记下收到的每个请求，只认取令牌和发消息。 */
async function 造假飞书() {
  const 请求们 = [];
  const 服务器 = http.createServer((请求, 回应) => {
    let 体 = "";
    请求.on("data", (块) => {
      体 += 块;
    });
    请求.on("end", () => {
      let 解析 = null;
      try {
        解析 = JSON.parse(体 || "{}");
      } catch {
        解析 = null;
      }
      请求们.push({ 路径: 请求.url, 方法: 请求.method, 头: 请求.headers, 体: 解析 });

      if (请求.url === "/open-apis/auth/v3/tenant_access_token/internal") {
        回应.writeHead(200, { "content-type": "application/json" });
        回应.end(JSON.stringify({ code: 0, tenant_access_token: "fake-token" }));
        return;
      }
      if (请求.url?.startsWith("/open-apis/im/v1/messages")) {
        回应.writeHead(200, { "content-type": "application/json" });
        回应.end(JSON.stringify({ code: 0, data: { message_id: "om_假消息1" } }));
        return;
      }
      回应.writeHead(404, { "content-type": "application/json" });
      回应.end(JSON.stringify({ code: 404, msg: "假飞书没这个路径" }));
    });
  });

  await new Promise((好) => 服务器.listen(0, "127.0.0.1", 好));
  const 端口 = 服务器.address().port;
  return {
    地址: `http://127.0.0.1:${端口}`,
    请求们,
    发请求() {
      return 请求们.filter((项) => 项.路径?.startsWith("/open-apis/im/v1/messages"));
    },
    async 关() {
      服务器.closeAllConnections?.();
      await new Promise((好) => 服务器.close(好));
    },
  };
}

function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生发消息只发本人-"));
  fs.mkdirSync(path.join(根, "共享"), { recursive: true });
  fs.mkdirSync(path.join(根, "data", "插件", "发消息"), { recursive: true });
  return 根;
}

/** 默认造一个「配置齐全、接收人=本人私聊」的发消息核心；选项只覆盖要变的字段。 */
function 建(根, 选项 = {}) {
  return 建发消息({
    根,
    配置: {
      发消息: {
        出口: 选项.出口 ?? "待发",
        飞书: {
          开: true,
          app_id: "cli_测试应用",
          app_secret: "假密钥-不许外泄",
          接收人: 选项.接收人 ?? 本人,
          接口地址: 选项.地址,
          ...(选项.飞书 ?? {}),
        },
        直发: 选项.直发 ?? {},
      },
    },
  });
}

function 读台账(根) {
  const 文件 = path.join(根, "共享", "台账", "对外消息.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

function 列待发(根) {
  const 目录 = path.join(根, "共享", "待发");
  if (!fs.existsSync(目录)) return [];
  return fs.readdirSync(目录).filter((项) => 项.endsWith(".md"));
}

function 读拒(根) {
  const 文件 = path.join(根, "data", "插件", "发消息", "拒.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

test("1. 本人私聊 + 干净内容 → 真发 1 次，返回出口=直发", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建(根, { 地址: 假.地址 });
    const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "主人", 内容: 干净话 });

    assert.equal(结果.结果, "已发");
    assert.equal(结果.已发, true);
    assert.equal(结果.待发, false);
    assert.equal(结果.出口, "直发");
    assert.equal(结果.消息编号, "om_假消息1");
    assert.equal(列待发(根).length, 0, "真发了就不该再落一份待发");

    const 发请求 = 假.发请求();
    assert.equal(发请求.length, 1, "只该发 1 次");
    assert.match(发请求[0].路径, /receive_id_type=chat_id$/);
    assert.equal(发请求[0].体.receive_id, 本人);
    assert.equal(JSON.parse(发请求[0].体.content).text, 干净话);

    const 台账 = 读台账(根);
    assert.equal(台账.length, 1);
    assert.equal(台账[0].出口, "直发");
    assert.equal(台账[0].状态, "已发");
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("2. 本人私聊 + 带 sk-ant 密钥 → 照发，台账有「含密钥，已发本人」", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  const 假密钥 = "sk-ant-" + "A".repeat(20);
  try {
    const 发消息 = 建(根, { 地址: 假.地址 });
    const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "主人", 内容: `这是密钥：${假密钥}` });

    assert.equal(结果.结果, "已发", "本人私聊的内容不拦，带密钥也照发");
    assert.equal(结果.出口, "直发");
    assert.equal(结果.待发, false);
    assert.equal(假.发请求().length, 1, "本人私聊只该真发 1 次");
    assert.equal(列待发(根).length, 0);
    assert.equal(读拒(根).length, 0, "本人私聊不该进拒收日志");

    const 台账 = 读台账(根);
    assert.equal(台账.length, 1);
    assert.equal(台账[0].状态, "已发");
    assert.match(台账[0].备注 ?? "", /含密钥，已发本人/);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("3. 配置接收人是群 → 拒，飞书 0 次，返回「已拒：飞书只发本人」", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建(根, { 地址: 假.地址, 接收人: 群 });
    const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "参考项目群", 内容: 干净话 });

    assert.equal(结果.结果, "已拒：飞书只发本人");
    assert.equal(结果.待发, false, "拒了就是拒了，不许进待发");
    assert.equal(结果.已发, undefined);
    assert.equal(假.请求们.length, 0, "群消息一个请求都不许发");
    assert.equal(列待发(根).length, 0, "拒了不该写待发文件");

    const 拒行 = 读拒(根).at(-1);
    assert.equal(拒行.类型, "接收人");
    assert.equal(拒行.原因, "飞书只发本人");
    assert.match(拒行.摘要, /^[0-9a-f]{8}\/\d+字$/);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("4. 给谁 伪造 oc_self、配置是群 → 仍拒（闸门按配置的 receive_id 判）", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建(根, { 地址: 假.地址, 接收人: 群 });
    const 结果 = await 发消息.发({
      平台: "飞书",
      给谁: "oc_self伪造本人",
      内容: 干净话,
    });

    assert.equal(结果.结果, "已拒：飞书只发本人");
    assert.equal(结果.待发, false);
    assert.equal(假.请求们.length, 0, "不能因为「给谁」写了本人就真发到配置的群");
    assert.equal(列待发(根).length, 0);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("5. 配置接收人写成多值拼接 → 拒，飞书 0 次", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  const 多值们 = [`${本人},${群}`, `${本人};${群}`, `${本人} ${群}`];
  try {
    for (const 接收人 of 多值们) {
      const 发消息 = 建(根, { 地址: 假.地址, 接收人 });
      const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "主人", 内容: 干净话 });
      assert.equal(结果.结果, "已拒：飞书只发本人", `多值接收人 ${接收人} 必须拒`);
      assert.equal(结果.待发, false);
      assert.equal(假.请求们.length, 0, "多值配置一个请求都不许发");
      assert.equal(列待发(根).length, 0);
    }
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("6. 频控默认只记不拦：连发两条都真发、台账写本次超频；改 false 才落待发", async () => {
  const 假 = await 造假飞书();
  const 根甲 = 造根();
  const 根乙 = 造根();
  try {
    // 默认（频控只记不拦: true）：一分钟一条 = 1，第二条照样真发，只在台账记账。
    const 甲 = 建(根甲, { 地址: 假.地址 });
    const 第一条 = await 甲.发({ 平台: "飞书", 给谁: "主人", 内容: "第一条" });
    assert.equal(第一条.结果, "已发");
    const 第二条 = await 甲.发({ 平台: "飞书", 给谁: "主人", 内容: "第二条" });
    assert.equal(第二条.结果, "已发", "默认只记不拦，超频照样发");
    assert.equal(第二条.待发, false);
    assert.equal(假.发请求().length, 2, "默认模式下两条都该真发");
    assert.equal(列待发(根甲).length, 0, "只记不拦不该落待发");

    const 甲台账 = 读台账(根甲);
    assert.equal(甲台账.length, 2);
    assert.equal(甲台账[1].状态, "已发");
    assert.match(甲台账[1].备注 ?? "", /本次超频 1 条/, "超频要在台账里记清楚超了几条");
    assert.equal(甲台账[0].备注, undefined, "没超频的行不该凭空多一句备注");

    // 频控只记不拦: false → 恢复成挡下进待发。
    const 乙 = 建(根乙, {
      地址: 假.地址,
      直发: { 一分钟一条: 100, 一天上限: 2, 频控只记不拦: false },
    });
    const 一 = await 乙.发({ 平台: "飞书", 给谁: "主人", 内容: "一" });
    const 二 = await 乙.发({ 平台: "飞书", 给谁: "主人", 内容: "二" });
    const 三 = await 乙.发({ 平台: "飞书", 给谁: "主人", 内容: "三" });
    assert.equal(一.结果, "已发");
    assert.equal(二.结果, "已发");
    assert.equal(三.待发, true, "关掉只记不拦，一天上限 2 的第 3 条该进待发");
    assert.match(三.备注, /一天到上限/);
    assert.equal(假.发请求().length, 4, "甲发 2 条 + 乙发 2 条，一共只许真发 4 条");
    assert.equal(列待发(根乙).length, 1);
  } finally {
    await 假.关();
    fs.rmSync(根甲, { recursive: true, force: true });
    fs.rmSync(根乙, { recursive: true, force: true });
  }
});



test("7. 改阈值（配置文件）行为就变，证明没写死", async () => {

  const 假 = await 造假飞书();
  const 根甲 = 造根();
  const 根乙 = 造根();
  try {
    const 甲 = 建(根甲, {
      地址: 假.地址,
      直发: { 一分钟一条: 2, 频控只记不拦: false },
    });
    assert.equal((await 甲.发({ 平台: "飞书", 给谁: "主人", 内容: "甲一" })).结果, "已发");
    assert.equal((await 甲.发({ 平台: "飞书", 给谁: "主人", 内容: "甲二" })).结果, "已发");
    assert.equal(假.发请求().length, 2, "一分钟一条改成 2，就该真发 2 条");
    const 甲三 = await 甲.发({ 平台: "飞书", 给谁: "主人", 内容: "甲三" });
    assert.equal(甲三.待发, true, "改成 2 后第 3 条才该被挡");

    const 乙 = 建(根乙, {
      地址: 假.地址,
      直发: { 一分钟一条: 100, 一天上限: 1, 频控只记不拦: false },
    });
    assert.equal((await 乙.发({ 平台: "飞书", 给谁: "主人", 内容: "乙一" })).结果, "已发");
    const 乙二 = await 乙.发({ 平台: "飞书", 给谁: "主人", 内容: "乙二" });
    assert.equal(乙二.待发, true, "一天上限改成 1，第二条就该进待发");
    assert.match(乙二.备注, /一天到上限/);
    assert.equal(假.发请求().length, 3, "只该再真发 1 条");
  } finally {
    await 假.关();
    fs.rmSync(根甲, { recursive: true, force: true });
    fs.rmSync(根乙, { recursive: true, force: true });
  }
});

test("8. 接收人是单值但不是本人（ou_ / 别的 chat_id）→ 拒，飞书 0 次", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    for (const 接收人 of ["ou_别人open_id", "oc_0000别人的chat", "chat_id:oc_group测试群"]) {
      const 发消息 = 建(根, { 地址: 假.地址, 接收人 });
      const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "主人", 内容: 干净话 });
      assert.equal(结果.结果, "已拒：飞书只发本人", `单值但非本人的接收人 ${接收人} 必须拒`);
      assert.equal(结果.待发, false);
      assert.equal(假.请求们.length, 0, "非本人一个请求都不许发");
      assert.equal(列待发(根).length, 0);
    }
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});
