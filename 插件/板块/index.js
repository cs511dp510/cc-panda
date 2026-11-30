// 板块插件：放一个文件夹进 板块/，它就是一个板块；这里负责起常驻对话、注入身份、管归档。
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 建板块管家, 合设置, 读默认设置, 取节, 造开场提示词 } from "./核心.mjs";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 交接必须有这五小节；跟看门狗换会话用的名字一致。 */
export const 交接小节名 = ["上次交接", "当前项目", "记忆变更", "下一步与卡点", "全貌"];

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/板块 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(本文件), "..", "..");
}

/** 代码根：bin/rotate 在这里。测试里项目根是临时目录，代码根仍指回真项目。 */
function 算代码根() {
  if (process.env.TANSHENG_CODE_ROOT) return path.resolve(process.env.TANSHENG_CODE_ROOT);
  const 候选 = [path.resolve(插件目录, "..", ".."), process.cwd()];
  for (const 目录 of 候选) {
    if (fs.existsSync(path.join(目录, "bin", "rotate"))) return 目录;
  }
  return 候选[0];
}

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 读文本(文件) {
  try {
    return fs.readFileSync(文件, "utf8");
  } catch {
    return null;
  }
}

/** 页面配置存成普通 JSON；路径只按板块文件夹往下算，不许跑出项目。 */
export async function setup(ctx) {
  const 根 = 算项目根();
  const 代码根 = 算代码根();
  const 设置 = 合设置(读默认设置(插件目录), ctx.配置?.板块);
  const 管家 = 建板块管家({
    根,
    配置: 设置,
    取能力: (名) => ctx.取能力(名),
    发事件: (名, 数据) => ctx.发事件(名, 数据),
  });

  async function 取板块(参数 = {}) {
    const 名字 =
      typeof 参数.板块 === "string"
        ? 参数.板块.trim()
        : typeof 参数.名字 === "string"
          ? 参数.名字.trim()
          : "";
    if (!名字) throw new Error("要写明板块");
    const 找到 = await 管家.找({ 名字 });
    if (!找到) throw new Error(`没有这个板块：${名字}`);
    return 找到;
  }

  function 页面路径(板块) {
    return path.join(根, "板块", 板块.文件夹, "页面.json");
  }

  function 项目相对(文件) {
    return path.relative(根, 文件).split(path.sep).join("/");
  }

  async function 存页面(参数 = {}) {
    const 板块 = await 取板块(参数);
    const 页面 = 参数.页面;
    if (!是对象(页面)) throw new Error("页面得是一个 JSON 对象");
    const 文本 = `${JSON.stringify(页面, null, 2)}\n`;
    if (Buffer.byteLength(文本) > 1024 * 1024) throw new Error("页面配置超过 1 MB，先精简一下");

    const 文件 = 页面路径(板块);
    let 快照;
    try {
      快照 = await ctx.取能力("快照.存");
    } catch {
      throw new Error("快照插件没装，先不写页面（改不了就退不回）");
    }
    const 快照结果 = await 快照({
      对话编号: "界面",
      名字: typeof 参数.名字 === "string" && 参数.名字.trim() ? 参数.名字.trim() : "界面",
      路径: 文件,
    });
    if (!快照结果 || typeof 快照结果.快照编号 !== "string" || !快照结果.快照编号.trim()) {
      throw new Error("快照没存上，先不写页面");
    }

    fs.mkdirSync(path.dirname(文件), { recursive: true });
    fs.writeFileSync(文件, 文本, "utf8");
    ctx.发事件("页面.配置改了", {
      板块: 板块.名字,
      文件夹: 板块.文件夹,
      文件: 项目相对(文件),
    });

    // 页面一变，身份卡和板块画像里「在界面上怎么摆」就对不上了，bin/check 会报「被手改过」。
    // 所以写完立刻重生一次（要读刚写下去的页面配置）。走「身份.刷新」：它跟 bin/check
    // 用的是同一份生成逻辑，插件清单口径不会两处各算；身份插件没装或生成失败都不拦着存页面。
    let 身份卡重生 = false;
    try {
      const 刷新身份 = await ctx.取能力("身份.刷新");
      if (刷新身份) {
        await 刷新身份();
        身份卡重生 = true;
      }
    } catch {
      // 拿不到能力、生成失败都不影响页面已经存好；再跑一次 bin/check --写 能补上。
    }

    return {
      存好了: true,
      板块: 板块.名字,
      文件: 项目相对(文件),
      快照编号: 快照结果.快照编号,
      身份卡重生,
    };
  }

  async function 读页面(参数 = {}) {
    const 板块 = await 取板块(参数);
    const 文件 = 页面路径(板块);
    let 页面 = {};
    try {
      页面 = JSON.parse(fs.readFileSync(文件, "utf8"));
    } catch (错误) {
      if (错误?.code !== "ENOENT") throw new Error(`页面配置读不了：${错误?.message ?? 错误}`);
    }
    return { 板块: 板块.名字, 文件: 项目相对(文件), 页面 };
  }

  // ---------- 换会话：只安排，等这一轮说完再交给 bin/rotate ----------

  // 对话编号 → {板块, 文件夹, 安排时间}
  const 安排换会话 = new Map();
  let 已清理 = false;

  async function 按调用找板块(参数 = {}) {
    const 调用者 = 是对象(参数.调用者) ? 参数.调用者 : {};
    const 编号 =
      typeof 参数.对话编号 === "string" && 参数.对话编号.trim()
        ? 参数.对话编号.trim()
        : typeof 调用者.对话编号 === "string" && 调用者.对话编号.trim()
          ? 调用者.对话编号.trim()
          : "";
    if (编号) {
      const 找到 = await 管家.找({ 对话编号: 编号 });
      if (找到) return 找到;
    }

    let 名字 = typeof 参数.板块 === "string" ? 参数.板块.trim() : "";
    if (!名字 && typeof 调用者.名字 === "string" && 调用者.名字.startsWith("板块-")) {
      名字 = 调用者.名字.slice("板块-".length);
    }
    if (!名字) return null;
    return 管家.找({ 名字 });
  }

  function 检查交接(文本, mtime) {
    const 问题 = [];
    const 交接 = 取节(文本, ["§〇 当前交接", "§〇", "当前交接"]);
    if (!交接) {
      问题.push("§〇 当前交接还没写");
      return { 通过: false, 问题, 字节: 0, 交接 };
    }
    const 字节 = Buffer.byteLength(交接, "utf8");
    if (字节 > 设置.交接上限字节) {
      问题.push(`§〇 有 ${字节} 字节，超过上限 ${设置.交接上限字节} 字节`);
    }
    const 缺 = 交接小节名.filter((名) => !交接.includes(名));
    if (缺.length > 0) 问题.push(`§〇 缺这几小节：${缺.join("、")}`);
    const 分钟 = (Date.now() - Number(mtime || 0)) / 60000;
    if (分钟 > 设置.换会话交接最旧分钟) {
      问题.push(
        `交接是 ${Math.max(1, Math.round(分钟))} 分钟前写的，超过 ${设置.换会话交接最旧分钟} 分钟`,
      );
    }
    return { 通过: 问题.length === 0, 问题, 字节, 交接 };
  }

  /** 只「安排」：这一轮还没完，直接换会等死自己。 */
  async function 换会话(参数 = {}) {
    const 板块 = await 按调用找板块(参数);
    if (!板块) return { 要换: false, 说明: "找不到是哪个板块，没法换会话" };
    const 对话编号 = 板块.对话编号 ?? `板块-${板块.名字}`;
    const 记忆文件 = path.join(根, "板块", 板块.文件夹, "记忆", "私有记忆.md");
    let 文本;
    let mtime = 0;
    try {
      文本 = fs.readFileSync(记忆文件, "utf8");
      mtime = fs.statSync(记忆文件).mtimeMs;
    } catch {
      return { 要换: false, 说明: "没找到 记忆/私有记忆.md，先把交接写进去" };
    }
    const 检查 = 检查交接(文本, mtime);
    if (!检查.通过) {
      return { 要换: false, 说明: `交接还不合格：${检查.问题.join("；")}` };
    }
    安排换会话.set(对话编号, {
      板块: 板块.名字,
      文件夹: 板块.文件夹,
      对话编号,
      安排时间: Date.now(),
    });
    return {
      要换: true,
      板块: 板块.名字,
      对话编号,
      说明: "这一轮说完就换",
    };
  }

  function 读新对话编号(文件夹) {
    try {
      const 内容 = JSON.parse(
        fs.readFileSync(path.join(根, "板块", 文件夹, ".对话.json"), "utf8"),
      );
      return typeof 内容?.对话编号 === "string" && 内容.对话编号.trim()
        ? 内容.对话编号.trim()
        : null;
    } catch {
      return null;
    }
  }

  /** 真换交给现有的 bin/rotate --go；看门狗是底座，这边不改也不复制。 */
  function 跑换会话(安排) {
    const 脚本 = path.join(代码根, "bin", "rotate");
    return new Promise((解决) => {
      if (!fs.existsSync(脚本)) {
        ctx.发事件("对话.换会话失败", {
          板块: 安排.板块,
          旧对话编号: 安排.对话编号,
          错误: `找不到 bin/rotate：${脚本}`,
        });
        解决();
        return;
      }
      const 子 = spawn(
        process.execPath,
        [
          脚本,
          String(安排.板块),
          "--go",
          "--根",
          根,
          "--配置",
          path.join(根, "config", "本机.json"),
        ],
        {
          cwd: 代码根,
          env: process.env,
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        },
      );
      let 输出 = "";
      const 收 = (段) => {
        if (输出.length < 20000) 输出 += String(段);
      };
      子.stdout?.on("data", 收);
      子.stderr?.on("data", 收);
      const 定时 = setTimeout(() => {
        try {
          子.kill("SIGTERM");
        } catch {
          // 已经退出了就算了。
        }
      }, 15 * 60 * 1000);
      if (typeof 定时.unref === "function") 定时.unref();
      子.on("error", (错误) => {
        clearTimeout(定时);
        ctx.发事件("对话.换会话失败", {
          板块: 安排.板块,
          旧对话编号: 安排.对话编号,
          错误: 错误?.message ?? String(错误),
        });
        解决();
      });
      子.on("close", (码) => {
        clearTimeout(定时);
        const 新编号 = 读新对话编号(安排.文件夹);
        if (新编号 && 新编号 !== 安排.对话编号) {
          ctx.发事件("对话.换了", {
            板块: 安排.板块,
            名字: `板块-${安排.板块}`,
            旧对话编号: 安排.对话编号,
            新对话编号: 新编号,
            提示: 码 === 0 ? null : 输出.slice(-800) || `换会话进程退出码 ${码}`,
          });
        } else {
          ctx.发事件("对话.换会话失败", {
            板块: 安排.板块,
            旧对话编号: 安排.对话编号,
            错误: 输出.slice(-800) || `换会话进程退出码 ${码}`,
          });
        }
        解决();
      });
    });
  }

  /** 这一轮结束了：正常说完（对话.说完了）或者被停下/出错（对话.停了）都算。 */
  function 这一轮结束(数据) {
    if (已清理) return;
    const 编号 = typeof 数据?.对话编号 === "string" ? 数据.对话编号 : "";
    const 安排 = 编号 ? 安排换会话.get(编号) : null;
    if (!安排) return;
    安排换会话.delete(编号);
    void 跑换会话(安排);
  }

  ctx.订阅("对话.说完了", 这一轮结束);
  // 被停下的那一轮发动机不发「说完了」；不接住它，换会话的安排会一直挂着。
  ctx.订阅("对话.停了", 这一轮结束);
  // 对话都关了，安排就没意义了，别留着以后误换。
  ctx.订阅("对话.关了", (数据) => {
    const 编号 = typeof 数据?.对话编号 === "string" ? 数据.对话编号 : "";
    if (编号) 安排换会话.delete(编号);
  });

  // 模型是公共工具：让每个板块都能在对话里调「换会话」。
  try {
    const 登记 = await ctx.取能力("发动机.登记工具");
    await 登记({
      工具名: "换会话",
      说明:
        "主人要你换会话时用：先把交接写好（干到哪、下一步、卡在哪），再调这个工具。它只安排，这一轮说完才换。",
      参数格式: { type: "object", properties: {}, required: [] },
      能力名: "板块.换会话",
      来源插件: "板块",
      类型: "公共",
    });
  } catch (错误) {
    console.log(`⚠ 换会话工具没登记上：${错误?.message ?? 错误}；别的照常跑`);
  }

  // 启动时先扫一遍：该起的对话起来，已有的接着用，挪走的关掉。
  await 管家.刷新();
  管家.开监听();
  管家.启动定时();

  ctx.注册能力("板块.列表", () => 管家.列表());
  ctx.注册能力("板块.找", (参数) => 管家.找(参数));
  ctx.注册能力("板块.对话编号", (参数) => 管家.对话编号(参数));
  ctx.注册能力("板块.换会话", 换会话);
  // 别的插件（例如话题开分身）要一段干净的开场提示词时按名字来取。
  ctx.注册能力("板块.开场提示词", async (参数 = {}) => {
    const 板块 = await 取板块(参数);
    return 造开场提示词(根, path.join(根, "板块", 板块.文件夹), 设置);
  });
  ctx.注册能力("页面.存", 存页面);
  ctx.注册能力("页面.读", 读页面);

  return () => {
    已清理 = true;
    安排换会话.clear();
    管家.清理();
  };
}
