// 发消息的出口：默认「待发」行为不变；「飞书」先过同一道内容检查再真发。
// 全程用临时根 + 本地假飞书服务，不连真飞书、不联网、不花钱。
// 红法：去掉 核心.mjs 里「先过内容检查」那行，含密钥那条必须红。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 建发消息 } from "../插件/发消息/核心.mjs";

/** 起一个假飞书：记下收到的每个请求，按 模式 作答。 */
async function 造假飞书(模式 = "正常") {
  const 请求们 = [];
  const 悬着的 = new Set();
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
      请求们.push({
        路径: 请求.url,
        方法: 请求.method,
        头: 请求.headers,
        体: 解析,
      });

      if (请求.url === "/open-apis/auth/v3/tenant_access_token/internal") {
        if (模式 === "令牌500") {
          回应.writeHead(500, { "content-type": "application/json" });
          回应.end(JSON.stringify({ code: 99991663, msg: "假的令牌服务挂了" }));
          return;
        }
        if (模式 === "令牌超时") {
          // 挂着不回，等客户端自己断。
          悬着的.add(回应);
          return;
        }
        回应.writeHead(200, { "content-type": "application/json" });
        回应.end(JSON.stringify({ code: 0, tenant_access_token: "fake-token-t1" }));
        return;
      }

      if (请求.url?.startsWith("/open-apis/im/v1/messages")) {
        if (模式 === "发送500") {
          回应.writeHead(500, { "content-type": "application/json" });
          回应.end(JSON.stringify({ code: 230001, msg: "假的发消息挂了" }));
          return;
        }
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
    async 关() {
      for (const 回应 of 悬着的) {
        try {
          回应.destroy();
        } catch {
          // 挂着的连接断了就算了。
        }
      }
      悬着的.clear();
      服务器.closeAllConnections?.();
      await new Promise((好) => 服务器.close(好));
    },
  };
}

/** 临时根：只建发消息要用的目录。 */
function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生发消息出口-"));
  fs.mkdirSync(path.join(根, "共享"), { recursive: true });
  fs.mkdirSync(path.join(根, "data", "插件", "发消息"), { recursive: true });
  return 根;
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

const 干净话 = "今天下午三点碰一下，地址在老地方。";

test("出口=待发（默认）：只进待发，一个请求都不发", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建发消息({ 根, 配置: {} });
    assert.equal(发消息.设置.出口, "待发", "默认出口得是待发");
    assert.equal(发消息.设置.飞书.开, false, "飞书默认得关着");

    const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "测试的人", 内容: 干净话 });
    assert.equal(结果.结果, "已进待发，等主人看");
    assert.equal(结果.待发, true);
    assert.equal(结果.出口, "待发");
    assert.equal(列待发(根).length, 1);
    assert.equal(假.请求们.length, 0, "出口是待发就不该碰网络");
    assert.equal(读台账(根).length, 0, "进待发的行为跟以前一样，不记对外台账");

    // 就算配置指向假飞书，出口还是「待发」也不许发。
    const 假2 = 建发消息({
      根: 造根(),
      配置: { 发消息: { 飞书: { 开: true, app_id: "cli_x", app_secret: "s", 接收人: "ou_x", 接口地址: 假.地址 } } },
    });
    const 结果2 = await 假2.发({ 平台: "飞书", 给谁: "测试", 内容: 干净话 });
    assert.equal(结果2.出口, "待发");
    assert.equal(假.请求们.length, 0);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("出口=飞书、配置齐全：假飞书收到那条内容，台账写已发", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "飞书",
          飞书: {
            开: true,
            app_id: "cli_假应用",
            app_secret: "假密钥-不许外泄",
            接收人: "ou_假接收人",
            接口地址: 假.地址,
          },
        },
      },
    });

    const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "测试的人", 内容: 干净话 });
    assert.equal(结果.结果, "已发");
    assert.equal(结果.已发, true);
    assert.equal(结果.待发, false);
    assert.equal(结果.消息编号, "om_假消息1");
    assert.equal(列待发(根).length, 0, "真发了就不该再落一份待发");

    assert.equal(假.请求们.length, 2, "先取令牌，再发消息");
    const [取令牌, 发消息请求] = 假.请求们;
    assert.equal(取令牌.路径, "/open-apis/auth/v3/tenant_access_token/internal");
    assert.equal(取令牌.体.app_id, "cli_假应用");
    assert.equal(取令牌.体.app_secret, "假密钥-不许外泄");
    assert.match(发消息请求.路径, /^\/open-apis\/im\/v1\/messages\?receive_id_type=open_id$/);
    assert.equal(发消息请求.头.authorization, "Bearer fake-token-t1");
    assert.equal(发消息请求.体.receive_id, "ou_假接收人");
    assert.equal(发消息请求.体.msg_type, "text");
    assert.equal(JSON.parse(发消息请求.体.content).text, 干净话);

    const 台账 = 读台账(根);
    assert.equal(台账.length, 1);
    assert.equal(台账[0].状态, "已发");
    assert.equal(台账[0].出口, "飞书");
    assert.equal(台账[0].内容, 干净话);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("chat_id 写法认 oc_ 开头的接收人", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "飞书",
          飞书: { 开: true, app_id: "cli_x", app_secret: "s", 接收人: "oc_群", 接口地址: 假.地址 },
        },
      },
    });
    await 发消息.发({ 平台: "飞书", 给谁: "群", 内容: 干净话 });
    assert.match(假.请求们[1].路径, /receive_id_type=chat_id$/);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("内容含密钥：两种出口都拒，一个请求都不发", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  const 假密钥 = "sk-" + "A".repeat(24);
  try {
    const 待发出口 = 建发消息({ 根, 配置: {} });
    const 待发结果 = await 待发出口.发({ 平台: "飞书", 给谁: "测试", 内容: 假密钥 });
    assert.match(待发结果.结果, /^已拒: .*密钥/);
    assert.equal(待发结果.待发, false);

    const 飞书出口 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "飞书",
          飞书: { 开: true, app_id: "cli_x", app_secret: "s", 接收人: "ou_x", 接口地址: 假.地址 },
        },
      },
    });
    const 飞书结果 = await 飞书出口.发({ 平台: "飞书", 给谁: "测试", 内容: 假密钥 });
    assert.match(飞书结果.结果, /^已拒: .*密钥/);
    assert.equal(飞书结果.已发, undefined);
    assert.equal(飞书结果.待发, false);

    assert.equal(假.请求们.length, 0, "被拒的内容一个请求都不许发");
    assert.equal(列待发(根).length, 0, "被拒的不该写待发文件");
    assert.equal(读台账(根).length, 0);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("飞书挂了：500 和超时都记台账写失败，返回说清原因，不崩", async () => {
  const 根 = 造根();
  try {
    for (const [模式, 关键词] of [
      ["令牌500", "tenant_access_token"],
      ["发送500", "飞书发消息失败"],
      ["令牌超时", "tenant_access_token"],
    ]) {
      const 假 = await 造假飞书(模式);
      try {
        const 发消息 = 建发消息({
          根,
          配置: {
            发消息: {
              出口: "飞书",
              飞书: {
                开: true,
                app_id: "cli_x",
                app_secret: "s",
                接收人: "ou_x",
                接口地址: 假.地址,
                超时毫秒: 150,
              },
            },
          },
        });
        const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "测试", 内容: 干净话 });
        assert.equal(结果.已发, false, `${模式}：不该算发成功`);
        assert.equal(结果.待发, false, `${模式}：失败了也不许悄悄退回待发`);
        assert.match(结果.结果, /^发送失败: /, `${模式}：要明说失败`);
        assert.ok(String(结果.原因).includes(关键词), `${模式}：原因要说清是 ${关键词}，实际是 ${结果.原因}`);

        const 台账 = 读台账(根);
        const 最后 = 台账[台账.length - 1];
        assert.equal(最后.状态, "发送失败", `${模式}：台账要记失败`);
        assert.ok(String(最后.原因).length > 0, `${模式}：台账要写清原因`);
      } finally {
        await 假.关();
      }
    }
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("飞书关着或配置不齐：行为跟现在完全一样，只进待发", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 关着 = 建发消息({
      根,
      配置: { 发消息: { 出口: "飞书", 飞书: { 开: false, app_id: "cli_x", app_secret: "s", 接收人: "ou_x", 接口地址: 假.地址 } } },
    });
    const 缺件 = 建发消息({
      根,
      配置: { 发消息: { 出口: "飞书", 飞书: { 开: true, app_id: "cli_x", app_secret: "", 接收人: "", 接口地址: 假.地址 } } },
    });
    assert.equal((await 关着.发({ 平台: "飞书", 给谁: "甲", 内容: 干净话 })).出口, "待发");
    assert.equal((await 缺件.发({ 平台: "飞书", 给谁: "乙", 内容: 干净话 })).出口, "待发");
    assert.equal(假.请求们.length, 0);
    assert.equal(列待发(根).length, 2);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("app_secret 不写在 config：从 data/插件/发消息/飞书密钥.json 读（data/ 不进 git）", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    fs.writeFileSync(
      path.join(根, "data", "插件", "发消息", "飞书密钥.json"),
      JSON.stringify({ app_secret: "藏在data里的密钥" }),
      "utf8",
    );
    const 发消息 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "飞书",
          飞书: { 开: true, app_id: "cli_x", app_secret: "", 接收人: "ou_x", 接口地址: 假.地址 },
        },
      },
    });
    const 结果 = await 发消息.发({ 平台: "飞书", 给谁: "测试", 内容: 干净话 });
    assert.equal(结果.结果, "已发");
    assert.equal(假.请求们[0].体.app_secret, "藏在data里的密钥");
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("不认识的出口按待发算：宁可多等主人，不许悄悄真发", async () => {
  const 假 = await 造假飞书();
  const 根 = 造根();
  try {
    const 发消息 = 建发消息({
      根,
      配置: { 发消息: { 出口: "微信", 飞书: { 开: true, app_id: "cli_x", app_secret: "s", 接收人: "ou_x", 接口地址: 假.地址 } } },
    });
    assert.equal(发消息.设置.出口, "待发");
    assert.equal((await 发消息.发({ 平台: "微信", 给谁: "测试", 内容: 干净话 })).出口, "待发");
    assert.equal(假.请求们.length, 0);
  } finally {
    await 假.关();
    fs.rmSync(根, { recursive: true, force: true });
  }
});
