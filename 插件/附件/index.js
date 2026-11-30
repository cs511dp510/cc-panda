// 附件插件（公共）：把界面传来的文件存进 data/附件/<板块>/<日期>/。
// 只写自己 data/附件/ 下面，不碰别人的文件；重名自动加序号。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);
const 默认设置 = { 上限字节: 20 * 1024 * 1024 };

function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 读默认设置() {
  let 文本;
  try {
    文本 = fs.readFileSync(path.join(插件目录, "默认设置.json"), "utf8");
  } catch {
    return structuredClone(默认设置);
  }
  const 内容 = JSON.parse(文本);
  if (!是对象(内容)) throw new Error("附件的 默认设置.json 得是一个 JSON 对象");
  return { ...默认设置, ...内容 };
}

function 合设置(默认, 覆盖) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.附件) ? 源.附件 : {};
  const 结果 = { ...默认, ...局部 };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(源, 键)) 结果[键] = 源[键];
  }
  const 上限 = Number(结果.上限字节);
  return {
    上限字节: Number.isFinite(上限) && 上限 > 0 ? Math.floor(上限) : 默认.上限字节,
  };
}

function 补两位(数) {
  return String(数).padStart(2, "0");
}

function 今天(现在 = new Date()) {
  return `${现在.getFullYear()}-${补两位(现在.getMonth() + 1)}-${补两位(现在.getDate())}`;
}

/** 板块名和文件名都当普通文字看，不许带路径分隔、.. 和控制字符。 */
function 弄干净(值, 兜底) {
  let 文本 = String(值 ?? "").trim();
  if (!文本) 文本 = 兜底;
  文本 = path.basename(文本.replace(/\\/g, "/"));
  文本 = 文本.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[/\\:*?"<>|]/g, "_");
  文本 = 文本.replace(/^\.+/, "").trim();
  if (!文本) 文本 = 兜底;
  return 文本;
}

function 拆base64(内容) {
  if (typeof 内容 !== "string" || !内容.trim()) throw new Error("要写「内容」，base64 编码");
  const 干净 = 内容.replace(/^data:[^;,]*;base64,/i, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(干净) || 干净.length % 4 !== 0) {
    throw new Error("「内容」不是合法的 base64");
  }
  return Buffer.from(干净, "base64");
}

/** 找一个不重名的文件：名字一样就加 -2、-3。 */
function 找空位(目录, 文件名) {
  const 扩展名 = path.extname(文件名);
  const 主名 = 扩展名 ? 文件名.slice(0, -扩展名.length) : 文件名;
  let 候选 = 文件名;
  let 序号 = 1;
  while (fs.existsSync(path.join(目录, 候选))) {
    序号 += 1;
    候选 = `${主名}-${序号}${扩展名}`;
  }
  return 候选;
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 设置 = 合设置(读默认设置(), ctx.配置 ?? {});

  async function 存(参数 = {}) {
    const 板块 = 弄干净(参数.板块, "");
    if (!板块) throw new Error("存附件要写明「板块」");
    const 文件名 = 弄干净(参数.文件名, "附件");
    const 内容 = 拆base64(参数.内容);
    if (内容.length > 设置.上限字节) {
      throw new Error(
        `附件太大：${Math.ceil(内容.length / 1024 / 1024)} MB，上限 ${Math.floor(设置.上限字节 / 1024 / 1024)} MB`,
      );
    }

    const 目录 = path.join(根, "data", "附件", 板块, 今天());
    fs.mkdirSync(目录, { recursive: true });
    const 真正名字 = 找空位(目录, 文件名);
    const 文件 = path.join(目录, 真正名字);
    fs.writeFileSync(文件, 内容);

    return {
      存好了: true,
      板块,
      文件名: 真正名字,
      大小: 内容.length,
      路径: path.relative(根, 文件).split(path.sep).join("/"),
    };
  }

  ctx.注册能力("附件.存", 存);
  return () => {};
}
