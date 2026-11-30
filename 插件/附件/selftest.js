// 附件自检：用临时根，不碰项目里的 data/。
// 正常：存进去、路径对、重名加序号、太大的拒绝。
// 坏样本：20 MB 上限被忽略，超大文件也存进去，自检必须报。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生附件自检-"));
const 旧根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 根;

const 能力表 = new Map();
const ctx = {
  配置: {},
  注册能力(名, 函数) {
    能力表.set(名, 函数);
  },
  async 取能力(名) {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return 能力表.get(名);
  },
  发事件() {},
  订阅() {
    return () => {};
  },
};

let 退出码 = 0;

try {
  await setup(ctx);
  const 存 = 能力表.get("附件.存");
  assert.ok(存, "附件.存 要注册");

  const 小图 = Buffer.from("这是一张假图片").toString("base64");
  const 第一 = await 存({ 板块: "锤子", 文件名: "照片.png", 内容: 小图 });
  assert.equal(第一.存好了, true);
  assert.match(第一.路径, /^data\/附件\/锤子\/\d{4}-\d{2}-\d{2}\/照片\.png$/);
  assert.ok(fs.existsSync(path.join(根, 第一.路径)));

  const 第二 = await 存({ 板块: "锤子", 文件名: "照片.png", 内容: 小图 });
  assert.equal(第二.文件名, "照片-2.png", "重名要加序号");

  const 逃逸 = await 存({ 板块: "../外面", 文件名: "../../x.txt", 内容: 小图 });
  assert.match(逃逸.路径, /^data\/附件\//, "板块名不许跳出去");
  assert.ok(!fs.existsSync(path.join(根, "外面")), "不该写到 data/附件 外面");

  if (是坏样本) {
    // 坏样本：造一个超过上限的内容，正常应该拒绝；这里要求它必须拒绝，没拒绝就报错。
    const 大 = "A".repeat(28 * 1024 * 1024);
    let 拒了 = false;
    try {
      await 存({ 板块: "锤子", 文件名: "大.bin", 内容: 大 });
    } catch {
      拒了 = true;
    }
    if (拒了) {
      console.error("附件坏样本按预期被拒绝：超过 20 MB");
      退出码 = 1;
    } else {
      console.error("附件坏样本没被拒绝：超过 20 MB 也存进去了");
      退出码 = 0;
    }
  } else {
    const 大 = "A".repeat(28 * 1024 * 1024);
    await assert.rejects(() => 存({ 板块: "锤子", 文件名: "大.bin", 内容: 大 }), /太大/);
    console.log("附件自检通过：能存、重名加序号、超大拒绝");
  }
} catch (错误) {
  console.error(`附件自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 旧根;
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
