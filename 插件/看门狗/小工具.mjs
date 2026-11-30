// 看门狗自己用的小工具：读文件、写文件、取节、往板子上加一行。
// 插件之间不互相 import；这里只给 插件/看门狗/ 自己用。
import fs from "node:fs";
import path from "node:path";

export function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
  } catch {
    return null;
  }
}

export function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return null;
  try {
    return JSON.parse(文本);
  } catch {
    return null;
  }
}

/** 先写临时文件再改名，写到一半断电也不会留下半截 JSON。 */
export function 写文本(路径, 文本) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  const 临时 = `${路径}.临时-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(临时, 文本, "utf8");
    fs.renameSync(临时, 路径);
  } catch (错误) {
    try {
      fs.rmSync(临时, { force: true });
    } catch {
      // 临时文件删不掉不影响报原来的错。
    }
    throw 错误;
  }
}

export function 写json(路径, 东西) {
  写文本(路径, `${JSON.stringify(东西, null, 2)}\n`);
}

export function 追加文本(路径, 文本) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.appendFileSync(路径, 文本, "utf8");
}

export function 字节数(文本) {
  return Buffer.byteLength(String(文本 ?? ""), "utf8");
}

export function 补零(数, 宽 = 2) {
  return String(数).padStart(宽, "0");
}

/** 文件夹名用的时间：20261103-021530。 */
export function 时间戳(日期 = new Date()) {
  return [
    `${日期.getFullYear()}${补零(日期.getMonth() + 1)}${补零(日期.getDate())}`,
    `${补零(日期.getHours())}${补零(日期.getMinutes())}${补零(日期.getSeconds())}`,
  ].join("-");
}

/** 对话名变成板块名：板块-锤子 → 锤子；锤子-帮手-1 → 锤子。 */
export function 规整名字(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  const 位置 = 结果.indexOf("-帮手-");
  if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  return 结果.trim();
}

/** 从 Markdown 里取一节的内容（不含节标题），到同级或更高级标题为止。 */
export function 取节(文本, 关键字们) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 关键字 = (Array.isArray(关键字们) ? 关键字们 : [关键字们]).filter(Boolean);
  if (关键字.length === 0) return "";

  const 行们 = 文本.split(/\r?\n/);
  let 开始 = -1;
  let 级别 = 0;
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+(.*?)\s*$/.exec(行们[序]);
    if (!匹配) continue;
    if (关键字.some((词) => 匹配[2].includes(词))) {
      开始 = 序;
      级别 = 匹配[1].length;
      break;
    }
  }
  if (开始 < 0) return "";

  let 结尾 = 行们.length;
  for (let 序 = 开始 + 1; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+/.exec(行们[序]);
    if (匹配 && 匹配[1].length <= 级别) {
      结尾 = 序;
      break;
    }
  }
  return 行们.slice(开始 + 1, 结尾).join("\n").trim();
}

/** 在 Markdown 标题下面加一行；去重时同一行只留一份，也可以按一段字去重。 */
export function 板顶加一行(
  文件,
  行,
  { 去重 = false, 去重包含 = null, 默认文本 = "" } = {},
) {
  const 文本 = 读文本(文件) ?? 默认文本;
  const 行们 = 文本.split(/\r?\n/);
  if (去重 && 行们.some((项) => 项.trim() === String(行).trim())) return false;
  if (
    typeof 去重包含 === "string" &&
    去重包含.trim() &&
    行们.some((项) => 项.includes(去重包含))
  ) {
    return false;
  }

  const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
  if (标题位置 < 0) {
    行们.unshift(行);
  } else {
    let 插入 = 标题位置 + 1;
    while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
    行们.splice(插入, 0, 行);
  }
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  fs.writeFileSync(文件, 行们.join("\n"), "utf8");
  return true;
}

/**
 * 汇总行共用的写法：把旧的汇总行全拿掉，再按这次算出来的分组各写一行；
 * 分组为空就只拿掉不写。返回有没有真改动。
 */
function 更新汇总行(文件, 汇总们, 默认文本, 是汇总行) {
  const 旧文本 = 读文本(文件) ?? 默认文本;
  const 旧行们 = 旧文本.split(/\r?\n/);
  const 留下 = 旧行们.filter((行) => !是汇总行(行));

  const 新行们 = (Array.isArray(汇总们) ? 汇总们 : [])
    .map((项) => (typeof 项?.行 === "string" ? 项.行.trim() : ""))
    .filter(Boolean);

  let 结果行们;
  const 标题位置 = 留下.findIndex((项) => /^#\s+/.test(项));
  if (标题位置 < 0) {
    结果行们 = [...新行们, ...留下];
  } else {
    let 插入 = 标题位置 + 1;
    while (插入 < 留下.length && 留下[插入].trim() === "") 插入++;
    结果行们 = [...留下.slice(0, 插入), ...新行们, ...留下.slice(插入)];
  }

  const 新文本 = 结果行们.join("\n");
  if (新文本 === 旧文本) return { 改变: false, 新增: 0, 删掉: 0 };
  写文本(文件, 新文本);
  const 旧汇总数 = 旧行们.filter((行) => 是汇总行(行)).length;
  return { 改变: true, 新增: 新行们.length, 删掉: 旧汇总数 };
}

/**
 * 按板块汇总欠回执：把旧的汇总行（还有老版本一单一行那种）全拿掉，再按这次算出来的
 * 分组各写一行；分组为空就只拿掉不写。返回有没有真改动。
 */
export function 更新欠回执汇总(文件, 汇总们 = [], 默认文本 = 待办板默认文本) {
  return 更新汇总行(
    文件,
    汇总们,
    默认文本,
    (行) =>
      /^欠回执：/.test(行.trim()) ||
      /^要主人处理：.*欠.*一条回执（编号.*）/.test(行.trim()),
  );
}

/** 任务池停滞的汇总行：只认「任务池停滞：」开头的，别碰欠回执那些行。 */
export function 更新任务池汇总(文件, 汇总们 = [], 默认文本 = 待办板默认文本) {
  return 更新汇总行(文件, 汇总们, 默认文本, (行) => /^任务池停滞：/.test(行.trim()));
}

export function 读待办板(根) {
  return 读文本(path.join(根, "共享", "待办板.md")) ?? "";
}

export function 读通知板(根) {
  return 读文本(path.join(根, "共享", "通知板.md")) ?? "";
}

/** 待办板的默认抬头，跟交流插件保持一致。 */
export const 待办板默认文本 = "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n";

/** 通知板的默认抬头，跟交流插件保持一致。 */
export const 通知板默认文本 =
  "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n";
