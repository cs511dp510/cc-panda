// 身份插件自检：用临时板块和临时宪法，不碰项目里的板块。
// 正常：--写 生成两份文件、连写两次一字不差、体检通过、手改一个字能报出差异。
// 坏样本：手改身份卡后检查必须报；没报就说明检查不可靠，自检失败（退出 0 让 bin/test 判没过）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 写, 体检 } from "./体检.js";
import { 身份卡文件名, 板块画像文件名 } from "./生成.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);
const 代码根 = path.resolve(插件目录, "../..");
const 是坏样本 = process.argv.includes("--坏样本");

const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生身份自检-"));
const 板块目录 = path.join(根, "板块", "测试板块");

fs.mkdirSync(path.join(根, "宪法"), { recursive: true });
fs.copyFileSync(
  path.join(代码根, "宪法", "总宪法.md"),
  path.join(根, "宪法", "总宪法.md"),
);
fs.mkdirSync(path.join(板块目录, "技能"), { recursive: true });
fs.writeFileSync(path.join(板块目录, "技能", "会测试.md"), "# 会测试\n", "utf8");
fs.writeFileSync(
  path.join(板块目录, "名片.md"),
  "# 测试板块\n\n## 擅长什么\n\n- 会测试\n- 会写文档\n",
  "utf8",
);
fs.writeFileSync(path.join(板块目录, "宪法.md"), "# 测试板块宪法\n", "utf8");
fs.writeFileSync(
  path.join(板块目录, "配置.json"),
  JSON.stringify({ 名字: "测试板块", 模型: { 提供方: "假", 型号: "假" }, 专属插件: ["测试专属"] }, null, 2),
  "utf8",
);

const 身份卡路径 = path.join(板块目录, 身份卡文件名);
const 画像路径 = path.join(板块目录, 板块画像文件名);

function 找问题(问题们, 关键字) {
  return 问题们.some((项) => String(项?.说明 ?? 项).includes(关键字));
}

let 退出码 = 0;

try {
  await 写({ 根, 代码根 });

  if (!fs.existsSync(身份卡路径)) throw new Error("--写 后身份卡没生成");
  if (!fs.existsSync(画像路径)) throw new Error("--写 后板块画像没生成");

  const 第一次身份卡 = fs.readFileSync(身份卡路径, "utf8");
  const 第一次画像 = fs.readFileSync(画像路径, "utf8");
  if (第一次身份卡.split("\n")[0] !== "程序生成，手改无效") {
    throw new Error("身份卡第一行不是「程序生成，手改无效」");
  }
  if (第一次画像.split("\n")[0] !== "程序生成，手改无效") {
    throw new Error("板块画像第一行不是「程序生成，手改无效」");
  }

  await 写({ 根, 代码根 });
  if (fs.readFileSync(身份卡路径, "utf8") !== 第一次身份卡) {
    throw new Error("同样的输入生成两次，身份卡内容不一样");
  }
  if (fs.readFileSync(画像路径, "utf8") !== 第一次画像) {
    throw new Error("同样的输入生成两次，板块画像内容不一样");
  }

  const 干净 = await 体检({ 根, 代码根 });
  if (干净.length > 0) throw new Error(`刚生成完不该报错：${JSON.stringify(干净)}`);

  fs.appendFileSync(身份卡路径, "这一行是手改的\n", "utf8");
  const 手改 = await 体检({ 根, 代码根 });

  if (是坏样本) {
    if (找问题(手改, "身份卡被手改过")) {
      console.error("坏样本按预期报错：身份卡被手改，检查抓住了");
      退出码 = 1;
    } else {
      console.error("坏样本没有报错：身份卡被手改，检查却没抓住");
      退出码 = 0;
    }
  } else {
    if (!找问题(手改, "身份卡被手改过")) throw new Error("手改身份卡后检查没报");
    const 差异项 = 手改.find((项) => String(项?.说明 ?? 项).includes("身份卡被手改过"));
    if (!String(差异项?.详情 ?? "").includes("这一行是手改的")) {
      throw new Error("报错里没附上差异内容");
    }

    await 写({ 根, 代码根 });
    const 修好 = await 体检({ 根, 代码根 });
    if (修好.length > 0) throw new Error(`重新生成后还报错：${JSON.stringify(修好)}`);

    console.log("身份自检通过：生成稳定，手改身份卡会报错并附差异，--写 能修好");
  }
} catch (错误) {
  console.error(`身份自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
