// 发消息自检：用临时根，不碰项目里的待发和台账。
// 正常：默认配置只进待发；本人私聊直发（带密钥也照发）；群/多值接收人直接拒；
//   频控默认只记不拦（超频照发、台账写本次超频），改成 false 才挡下进待发。
// 坏样本：假密钥没被拒，必须报出来。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { 建发消息 } from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生发消息自检-"));

const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

let 退出码 = 0;
let 假 = null;

/** 起一个假飞书：只认取令牌和发消息，全程本地。 */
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
      请求们.push({ 路径: 请求.url, 体: 解析 });
      if (请求.url === "/open-apis/auth/v3/tenant_access_token/internal") {
        回应.writeHead(200, { "content-type": "application/json" });
        回应.end(JSON.stringify({ code: 0, tenant_access_token: "fake-token" }));
        return;
      }
      if (请求.url?.startsWith("/open-apis/im/v1/messages")) {
        回应.writeHead(200, { "content-type": "application/json" });
        回应.end(JSON.stringify({ code: 0, data: { message_id: "om_自检" } }));
        return;
      }
      if (请求.url?.startsWith("/open-apis/im/v1/images")) {
        回应.writeHead(200, { "content-type": "application/json" });
        回应.end(JSON.stringify({ code: 0, data: { image_key: "img_自检" } }));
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
    图请求() {
      return 请求们.filter((项) => 项.路径?.startsWith("/open-apis/im/v1/images"));
    },
    async 关() {
      服务器.closeAllConnections?.();
      await new Promise((好) => 服务器.close(好));
    },
  };
}

function 读拒() {
  const 文件 = path.join(根, "data", "插件", "发消息", "拒.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

try {
  // ---------- 默认配置：飞书关着，只进待发 ----------
  const 待发器 = 建发消息({ 根, 配置: {} });
  const 待发 = 待发器.待发目录;

  const 干净 = await 待发器.发({
    平台: "飞书",
    给谁: "测试的人",
    内容: "今天下午三点碰一下，地址在老地方。",
  });
  assert.equal(干净.结果, "已进待发，等主人看");
  assert.equal(干净.待发, true);
  const 文件 = fs.readdirSync(待发).filter((项) => 项.endsWith(".md"));
  assert.equal(文件.length, 1);
  const 文本 = fs.readFileSync(path.join(待发, 文件[0]), "utf8");
  assert.match(文本, /^状态：待发/);
  assert.match(文本, /发给谁：测试的人/);
  assert.match(文本, /平台：飞书/);
  assert.match(文本, /今天下午三点碰一下/);

  const 假密钥 = "sk-ant-" + "A".repeat(20);
  const 密钥结果 = await 待发器.发({ 平台: "飞书", 给谁: "测试", 内容: 假密钥 });
  const 手机结果 = await 待发器.发({
    平台: "微信",
    给谁: "测试",
    内容: "有事打 13812345678",
  });
  const 个人结果 = await 待发器.发({
    平台: "邮件",
    给谁: "测试",
    内容: "把 个人层/证件.md 发我一份",
  });

  if (是坏样本) {
    if (String(密钥结果.结果).startsWith("已拒")) {
      console.error("发消息坏样本按预期被拒：假密钥进不了待发");
      退出码 = 1;
    } else {
      console.error("发消息坏样本没被拒：假密钥居然进待发了");
      退出码 = 0;
    }
  } else {
    assert.match(密钥结果.结果, /^已拒: .*密钥/);
    assert.match(手机结果.结果, /^已拒: .*手机号/);
    assert.match(个人结果.结果, /^已拒: .*个人层/);
    assert.equal(fs.readdirSync(待发).filter((项) => 项.endsWith(".md")).length, 1, "被拒的不该写文件");
    assert.equal(密钥结果.待发, false);

    // 拒日志只留摘要，不落原文。
    const 拒行 = 读拒().at(-1);
    assert.equal(拒行.类型, "内容");
    assert.match(拒行.摘要, /^[0-9a-f]{8}\/\d+字$/);
    const 拒全文 = fs.readFileSync(path.join(根, "data", "插件", "发消息", "拒.jsonl"), "utf8");
    assert.ok(!拒全文.includes(假密钥), "拒日志不许出现密钥原文");

    // 待发列表、放行、撤回：放行后列表里少一条，文件不删，台账各记一行。
    const 列表 = 待发器.列待发();
    assert.equal(列表.length, 1);
    assert.equal(列表[0].平台, "飞书");
    const 放行 = 待发器.放行({ 文件: 列表[0].文件 });
    assert.equal(放行.放行了, true);
    assert.equal(待发器.列待发().length, 0, "放行后待发列表应该少一条");
    assert.match(fs.readFileSync(path.join(根, 列表[0].文件), "utf8"), /^状态：主人同意发/);

    const 再发 = await 待发器.发({
      平台: "邮件",
      给谁: "测试的人",
      内容: "这条要撤回。",
    });
    assert.equal(再发.待发, true);
    const 撤回 = 待发器.撤回({ 文件: 再发.文件 });
    assert.equal(撤回.撤回了, true);
    assert.equal(待发器.列待发().length, 0, "撤回后待发列表也应该少一条");
    assert.match(fs.readFileSync(path.join(根, 再发.文件), "utf8"), /^状态：已撤回/);

    const 台账 = fs
      .readFileSync(path.join(根, "共享", "台账", "对外消息.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    assert.equal(台账.length, 2, "放行和撤回各记一行");
    assert.equal(台账[0].状态, "已同意，通道未接");
    assert.equal(台账[1].状态, "已撤回");

    // ---------- 飞书只发本人：本人直发、带密钥照发、群/多值直接拒、频控默认只记不拦 ----------
    假 = await 造假飞书();
    const 直发器 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "待发",
          飞书: {
            开: true,
            app_id: "cli_自检",
            app_secret: "假密钥",
            接收人: "oc_self自检本人",
            接口地址: 假.地址,
          },
        },
      },
    });
    const 直发结果 = await 直发器.发({ 平台: "飞书", 给谁: "主人", 内容: "直发一条" });
    assert.equal(直发结果.结果, "已发");
    assert.equal(直发结果.出口, "直发");
    assert.equal(假.发请求().length, 1);

    const 第二条 = await 直发器.发({ 平台: "飞书", 给谁: "主人", 内容: "一分钟内第二条" });
    assert.equal(第二条.结果, "已发", "频控默认只记不拦，超频照样发");
    assert.equal(第二条.待发, false);
    assert.equal(假.发请求().length, 2, "只记不拦模式下两条都该真发");
    const 直发台账 = fs
      .readFileSync(path.join(根, "共享", "台账", "对外消息.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行))
      .filter((行) => 行.出口 === "直发");
    assert.match(直发台账.at(-1).备注 ?? "", /本次超频 1 条/, "超频要在台账里记清楚");

    const 群器 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "待发",
          飞书: {
            开: true,
            app_id: "cli_自检",
            app_secret: "假密钥",
            接收人: "oc_群1",
            接口地址: 假.地址,
          },
        },
      },
    });
    const 群结果 = await 群器.发({ 平台: "飞书", 给谁: "参考项目群", 内容: "群消息" });
    assert.equal(群结果.结果, "已拒：飞书只发本人");
    assert.equal(群结果.待发, false, "群消息直接拒，不许进待发");
    assert.equal(假.发请求().length, 2, "群消息不该再发请求");

    // 本人 + 密钥：照发，台账留一句「含密钥，已发本人」。
    const 密钥根 = path.join(根, "密钥场景");
    fs.mkdirSync(密钥根, { recursive: true });
    const 密钥器 = 建发消息({
      根: 密钥根,
      配置: {
        发消息: {
          出口: "待发",
          飞书: {
            开: true,
            app_id: "cli_自检",
            app_secret: "假密钥",
            接收人: "oc_self自检本人",
            接口地址: 假.地址,
          },
        },
      },
    });
    const 密钥直发 = await 密钥器.发({
      平台: "飞书",
      给谁: "主人",
      内容: `本人密钥：${假密钥}`,
    });
    assert.equal(密钥直发.结果, "已发", "本人私聊带密钥也照发");
    assert.equal(假.发请求().length, 3);
    const 密钥台账 = fs
      .readFileSync(path.join(密钥根, "共享", "台账", "对外消息.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行));
    assert.match(密钥台账.at(-1).备注 ?? "", /含密钥，已发本人/);

    // 逗号拼接的多值接收人：一律拒，一个请求都不发。
    const 多值器 = 建发消息({
      根: 密钥根,
      配置: {
        发消息: {
          出口: "待发",
          飞书: {
            开: true,
            app_id: "cli_自检",
            app_secret: "假密钥",
            接收人: "oc_self自检本人,oc_群1",
            接口地址: 假.地址,
          },
        },
      },
    });
    const 多值结果 = await 多值器.发({ 平台: "飞书", 给谁: "主人", 内容: "多值" });
    assert.equal(多值结果.结果, "已拒：飞书只发本人");
    assert.equal(假.发请求().length, 3, "多值接收人一个请求都不许发");

    // ---------- 发图：先上传拿 image_key，再发 msg_type=image ----------
    const 图目录 = path.join(根, "图");
    fs.mkdirSync(图目录, { recursive: true });
    const PNG头 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const 小图 = path.join(图目录, "小图.png");
    fs.writeFileSync(小图, Buffer.concat([PNG头, Buffer.alloc(64, 7)]));
    const 大图 = path.join(图目录, "大图.png");
    fs.writeFileSync(大图, Buffer.concat([PNG头, Buffer.alloc(4096, 7)]));
    const 假图 = path.join(图目录, "说明.txt");
    fs.writeFileSync(假图, "这不是图");

    const 图器 = 建发消息({
      根,
      配置: {
        发消息: {
          出口: "待发",
          图片: { 最大字节: 2048 },
          飞书: {
            开: true,
            app_id: "cli_自检",
            app_secret: "假密钥",
            接收人: "oc_self自检本人",
            接口地址: 假.地址,
          },
        },
      },
    });

    const 前图 = 假.图请求().length;
    const 前消息 = 假.发请求().length;
    const 图结果 = await 图器.发({ 平台: "飞书", 给谁: "主人", 内容: "看这张图", 图片: 小图 });
    assert.equal(图结果.结果, "已发", "本人私聊发图要真发");
    assert.equal(图结果.image_key, "img_自检", "要拿回并返回 image_key");
    assert.equal(假.图请求().length, 前图 + 1, "要调一次上传图片接口");
    const 新增消息 = 假.发请求().slice(前消息);
    const 图消息 = 新增消息.find((项) => 项.体?.msg_type === "image");
    assert.ok(图消息, "要发一条 msg_type=image 的消息");
    assert.equal(JSON.parse(图消息.体.content).image_key, "img_自检", "图片消息 content 里要有 image_key");
    assert.ok(
      新增消息.some((项) => 项.体?.msg_type === "text"),
      "同时带文字的要先发文字，内容不丢",
    );
    const 图台账 = fs
      .readFileSync(path.join(根, "共享", "台账", "对外消息.jsonl"), "utf8")
      .split(/\r?\n/)
      .filter((行) => 行.trim())
      .map((行) => JSON.parse(行))
      .filter((行) => 行.image_key);
    assert.equal(图台账.at(-1).状态, "已发");
    assert.equal(图台账.at(-1).image_key, "img_自检", "台账要记 image_key");
    assert.ok(图台账.at(-1).消息编号, "台账要记消息编号");
    assert.match(图台账.at(-1).图片 ?? "", /小图\.png$/, "台账要记图片路径");

    // 只给图不给文字：只发一条 image。
    const 前仅图 = 假.发请求().length;
    const 仅图 = await 图器.发({ 平台: "飞书", 给谁: "主人", 图片: 小图 });
    assert.equal(仅图.结果, "已发");
    const 仅图消息 = 假.发请求().slice(前仅图);
    assert.equal(仅图消息.length, 1, "只给图时只发一条");
    assert.equal(仅图消息[0].体?.msg_type, "image");

    // 边界：超限 / 不存在 / 非图片扩展名——各自给具体理由、进待发、记拒，都不上传。
    const 边界们 = [
      { 名: "超限", 参数: { 图片: 大图 }, 关键词: /图片太大/ },
      { 名: "不存在", 参数: { 图片: path.join(图目录, "没有这张.png") }, 关键词: /不存在/ },
      { 名: "非图片", 参数: { 图片: 假图 }, 关键词: /不是支持的图片格式/ },
    ];
    for (const 例 of 边界们) {
      const 上传前 = 假.图请求().length;
      const 拒前 = 读拒().length;
      const 结果 = await 图器.发({ 平台: "飞书", 给谁: "主人", 内容: `边界-${例.名}`, ...例.参数 });
      assert.equal(结果.待发, true, `${例.名}：内容要进待发，不能丢`);
      assert.match(结果.原因 ?? "", 例.关键词, `${例.名}：要说具体理由`);
      assert.equal(结果.已发, false, `${例.名}：不能算已发`);
      assert.equal(假.图请求().length, 上传前, `${例.名}：不该真的去上传`);
      const 拒行 = 读拒().at(-1);
      assert.equal(读拒().length, 拒前 + 1, `${例.名}：要记一行拒`);
      assert.equal(拒行.类型, "图片", `${例.名}：拒的类型是图片`);
      const 待发文本 = fs.readFileSync(path.join(根, 结果.文件), "utf8");
      assert.match(待发文本, /^状态：待发/m);
      assert.match(待发文本, /^备注：图片没能发：/m, `${例.名}：待发里要写清为什么没发`);
      assert.ok(待发文本.includes(`边界-${例.名}`), `${例.名}：文字内容不能丢`);
    }

    console.log(
      "发消息自检通过：默认待发、本人私聊直发（带密钥也照发）、发图（上传拿 image_key + msg_type=image）、发图边界（超限/不存在/非图片都带理由进待发并记拒）、频控默认只记不拦（台账记超频）、群/多值直接拒，密钥/手机号/个人层进待发前都被拒",
    );
  }
} catch (错误) {
  console.error(`发消息自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  if (假) await 假.关();
  if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 旧根;
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
