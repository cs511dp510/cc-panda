// 宪法插件自检：用临时目录，不碰项目里的宪法和登记。
// 正常：好宪法通过并登记；删一节报错；改内容不升版本报错；升版本通过并登记新指纹。
// 坏样本：故意删一节，检查必须报；没报就说明检查不可靠，自检失败（退出 0 让 bin/test 判没过）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 体检总宪法, 解析总宪法, 读登记 } from "./校验.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);
const 项目根 = path.resolve(插件目录, "../..");
const 是坏样本 = process.argv.includes("--坏样本");

const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生宪法自检-"));
const 宪法目录 = path.join(根, "宪法");
const 宪法路径 = path.join(宪法目录, "总宪法.md");
fs.mkdirSync(宪法目录, { recursive: true });

const 原文 = fs.readFileSync(path.join(项目根, "宪法", "总宪法.md"), "utf8");
const 当前版本 = 解析总宪法(原文).版本;
if (!Number.isInteger(当前版本)) {
  throw new Error("总宪法里读不出版本号，自检没法继续");
}
const 下一个版本 = 当前版本 + 1;

function 写宪法(文本) {
  fs.writeFileSync(宪法路径, 文本, "utf8");
}

/** 删掉一节（节里现在是空的，删标题就够了）。 */
function 去节(文本, 节名) {
  return 文本
    .split(/\r?\n/)
    .filter((行) => 行.trim() !== `## ${节名}`)
    .join("\n");
}

let 退出码 = 0;

try {
  if (是坏样本) {
    写宪法(去节(原文, "自动注入"));
    const 结果 = 体检总宪法({ 根 });
    if (结果.问题.some((一条) => 一条.includes("自动注入"))) {
      console.error("坏样本按预期报错：总宪法少了「自动注入」，检查抓住了");
      退出码 = 1;
    } else {
      console.error("坏样本没有报错：总宪法少了一节，检查却没抓住");
      退出码 = 0;
    }
  } else {
    写宪法(原文);

    const 第一次 = 体检总宪法({ 根 });
    if (第一次.问题.length > 0) throw new Error(`好宪法不该报错：${第一次.问题.join("；")}`);
    if (!第一次.已登记) throw new Error("第一次体检应该自动登记版本 1 的指纹");

    const 第二次 = 体检总宪法({ 根 });
    if (第二次.问题.length > 0) throw new Error(`同一份宪法第二次不该报错：${第二次.问题.join("；")}`);

    写宪法(去节(原文, "自动注入"));
    const 缺节 = 体检总宪法({ 根 });
    if (!缺节.问题.some((一条) => 一条.includes("自动注入"))) {
      throw new Error("删掉一节后应该报少了「自动注入」");
    }

    写宪法(原文);
    const 改内容 = 体检总宪法({ 根 });
    if (改内容.问题.length > 0) {
      throw new Error(`恢复原文后不该报错：${改内容.问题.join("；")}`);
    }

    写宪法(原文.replace("## 自动注入", "## 自动注入\n\n这是一句故意加的改动。"));
    const 没升版本 = 体检总宪法({ 根 });
    if (!没升版本.问题.some((一条) => 一条.includes("没升版本"))) {
      throw new Error("改了内容却没升版本，检查必须报");
    }

    写宪法(
      原文
        .replace("## 自动注入", "## 自动注入\n\n这是一句故意加的改动。")
        .replace(new RegExp(`^版本: ${当前版本}$`, "m"), `版本: ${下一个版本}`),
    );
    const 升版本 = 体检总宪法({ 根 });
    if (升版本.问题.length > 0) {
      throw new Error(`升到第 ${下一个版本} 版后不该报错：${升版本.问题.join("；")}`);
    }
    if (!升版本.已登记) throw new Error(`升到第 ${下一个版本} 版后应该自动登记新指纹`);
    const 登记 = 读登记(根);
    if (!Object.hasOwn(登记.表, String(下一个版本))) {
      throw new Error(`登记表里应该有第 ${下一个版本} 版`);
    }

    console.log("宪法自检通过：缺节、改内容不升版本都会报，升版本会登记新指纹");
  }
} catch (错误) {
  console.error(`宪法自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
