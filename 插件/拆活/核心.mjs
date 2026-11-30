// 拆活：脑壳跟主人对齐后，把对齐段和拆活段写进项目记忆，把各块派出去，把缺口记下来。
// 不 import 别的插件的代码；记忆、交流、任务池、发动机都按能力名字说话。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 项目名规则 = /^[\u3400-\u9fffA-Za-z0-9-]+$/;
const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「拆活」字段可以覆盖。 */
export const 默认设置 = {
  派单走任务池: false,
  进不了池就走消息: true,
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 取开关(值, 兜底) {
  if (值 === undefined || 值 === null) return 兜底;
  return 值 !== false;
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录 = 本插件目录) {
  const 文件 = path.join(插件目录, "默认设置.json");
  if (!fs.existsSync(文件)) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch (错误) {
    throw new Error(`拆活的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("拆活的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「拆活」字段覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.拆活) ? 源.拆活 : 源;
  const 结果 = { ...structuredClone(默认) };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(局部, 键)) 结果[键] = 局部[键];
  }
  return {
    派单走任务池: 取开关(结果.派单走任务池, 默认.派单走任务池),
    进不了池就走消息: 取开关(结果.进不了池就走消息, 默认.进不了池就走消息),
  };
}

function 读文本(路径) {
  try {
    return fs.readFileSync(路径, "utf8");
  } catch {
    return null;
  }
}

function 读json(路径) {
  const 文本 = 读文本(路径);
  if (文本 === null) return undefined;
  try {
    return JSON.parse(文本);
  } catch {
    throw new Error(`${路径} 不是合法 JSON`);
  }
}

function 写文本安全(路径, 文本) {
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

function 写json安全(路径, 东西) {
  写文本安全(路径, `${JSON.stringify(东西, null, 2)}\n`);
}

function 是一句(值) {
  return typeof 值 === "string" && 值.trim().length > 0;
}

function 单行(值) {
  return String(值 ?? "")
    .replace(/\r?\n/g, " ")
    .trim();
}

/** 项目名只许中文、字母、数字和 -，因为要直接拿来当文件名。 */
export function 检查项目名(项目) {
  const 名字 = typeof 项目 === "string" ? 项目.trim() : "";
  if (!名字) throw new Error("要写明项目名字");
  if (!项目名规则.test(名字)) {
    throw new Error(`项目名只许中文、字母、数字和 -：${项目}`);
  }
  return 名字;
}

/** 找一节的范围：标题文字完全一样，级别不限。 */
function 找节范围(行们, 标题) {
  let 开始 = -1;
  let 级别 = 0;
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+(.*?)\s*$/.exec(行们[序]);
    if (!匹配) continue;
    if (匹配[2].trim() === 标题) {
      开始 = 序;
      级别 = 匹配[1].length;
      break;
    }
  }
  if (开始 < 0) return null;
  let 结尾 = 行们.length;
  for (let 序 = 开始 + 1; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+/.exec(行们[序]);
    if (匹配 && 匹配[1].length <= 级别) {
      结尾 = 序;
      break;
    }
  }
  return { 开始, 结尾 };
}

/** 取一节的内容（不含标题），到同级或更高级标题为止。 */
export function 取节(文本, 标题) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 标题);
  if (!范围) return "";
  return 行们.slice(范围.开始 + 1, 范围.结尾).join("\n").trim();
}

/** 替换一节；没有这一节就加在文件末尾。保留同级其它节。 */
export function 替换节(文本, 标题, 内容) {
  const 行们 = String(文本 ?? "").split(/\r?\n/);
  const 内容行 = String(内容 ?? "").split(/\r?\n/);
  const 范围 = 找节范围(行们, 标题);
  const 新行 = [`## ${标题}`, "", ...内容行, ""];
  if (范围) {
    行们.splice(范围.开始, 范围.结尾 - 范围.开始, ...新行);
  } else {
    while (行们.length > 0 && 行们[行们.length - 1] === "") 行们.pop();
    行们.push("", ...新行);
  }
  let 结果 = 行们.join("\n").replace(/[ \t]+$/gm, "");
  if (!结果.endsWith("\n")) 结果 += "\n";
  return 结果;
}

/** 项目记忆模板：需求第六节定的七样。 */
export function 空项目记忆(项目) {
  return [
    `# ${项目} 项目记忆`,
    "",
    "## 状态",
    "",
    "进行中",
    "",
    "## 一句话",
    "",
    "## 成果证据",
    "",
    "## 下一步",
    "",
    "## 坑",
    "",
    "## 项目规矩",
    "",
    "## 已有档案",
    "",
  ].join("\n");
}

/** 「## 对齐」下面固定五行。 */
export function 拼对齐段(参数) {
  return [
    `- 项目：${单行(参数.项目)}`,
    `- 主人原话：${单行(参数.主人原话)}`,
    `- 要什么：${单行(参数.要什么)}`,
    `- 做到什么程度算完：${单行(参数.做到什么程度算完)}`,
    `- 怎么验：${单行(参数.怎么验)}`,
  ].join("\n");
}

export function 建拆活({ 根, 取能力, 插件目录, 配置 } = {}) {
  if (!根) throw new Error("拆活需要项目根");
  if (typeof 取能力 !== "function") throw new Error("拆活需要取能力");

  const 设置 = 合设置(读默认设置(插件目录), 配置);

  async function 拿能力(名) {
    const 能力 = await 取能力(名);
    if (typeof 能力 !== "function") throw new Error(`能力「${名}」不是函数`);
    return 能力;
  }

  async function 读项目记忆(项目) {
    const 读 = await 拿能力("记忆.读项目");
    return 读({ 板块: "脑壳", 项目 });
  }

  async function 写项目记忆(项目, 内容) {
    const 写 = await 拿能力("记忆.写项目");
    return 写({
      板块: "脑壳",
      调用者: "脑壳",
      项目,
      内容,
      // 程序整理整份项目记忆，不是模型一次零星写回。
      程序写: true,
    });
  }

  function 项目记忆相对路径(项目) {
    return `板块/脑壳/记忆/项目记忆/${项目}.md`;
  }

  function 项目清单路径() {
    return path.join(根, "共享", "项目清单.json");
  }

  function 读项目清单() {
    const 内容 = 读json(项目清单路径());
    if (内容 === undefined) return { 项目: {} };
    if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) {
      throw new Error("共享/项目清单.json 得是一个 JSON 对象");
    }
    if (内容.项目 === undefined) return { ...内容, 项目: {} };
    if (!内容.项目 || typeof 内容.项目 !== "object" || Array.isArray(内容.项目)) {
      throw new Error("共享/项目清单.json 里的「项目」得是一个对象");
    }
    return 内容;
  }

  function 登记项目(项目) {
    const 清单 = 读项目清单();
    清单.项目[项目] = {
      归谁: "脑壳",
      项目记忆: 项目记忆相对路径(项目),
      状态: "进行中",
    };
    写json安全(项目清单路径(), 清单);
  }

  /** 在 Markdown 标题下面加一行；标题不在就加在最前面。 */
  function 板顶加一行(文件, 行, { 去重 = false, 默认文本 = "" } = {}) {
    const 文本 = 读文本(文件) ?? 默认文本;
    const 行们 = 文本.split(/\r?\n/);
    if (去重 && 行们.some((项) => 项.trim() === 行.trim())) return;
    const 标题位置 = 行们.findIndex((项) => /^#\s+/.test(项));
    if (标题位置 < 0) {
      行们.unshift(行);
    } else {
      let 插入 = 标题位置 + 1;
      while (插入 < 行们.length && 行们[插入].trim() === "") 插入++;
      行们.splice(插入, 0, 行);
    }
    写文本安全(文件, 行们.join("\n"));
  }

  async function 记对齐(参数 = {}) {
    const 项目 = 检查项目名(参数.项目);
    for (const 键 of ["主人原话", "要什么", "做到什么程度算完", "怎么验"]) {
      if (!是一句(参数[键])) throw new Error(`「${键}」不能空着`);
    }

    const 读结果 = await 读项目记忆(项目);
    let 原文 = 读结果?.存在 && 读结果.内容?.trim() ? 读结果.内容 : 空项目记忆(项目);
    原文 = 替换节(原文, "对齐", 拼对齐段({ ...参数, 项目 }));
    // 重新对齐一个做完的项目，状态回到进行中。
    原文 = 替换节(原文, "状态", "进行中");

    await 写项目记忆(项目, 原文);
    登记项目(项目);
    return { 写好了: true, 项目, 文件: 项目记忆相对路径(项目) };
  }

  function 查块(块, 序) {
    if (!块 || typeof 块 !== "object" || Array.isArray(块)) {
      throw new Error(`第 ${序} 块得是一个对象`);
    }
    const 结果 = {};
    for (const 键 of ["给谁", "现象", "照哪做", "怎么验", "回一句"]) {
      if (!是一句(块[键])) throw new Error(`第 ${序} 块缺「${键}」`);
      结果[键] = 单行(块[键]);
    }
    return 结果;
  }

  function 查缺口(缺口, 序) {
    if (!缺口 || typeof 缺口 !== "object" || Array.isArray(缺口)) {
      throw new Error(`第 ${序} 个缺口得是一个对象`);
    }
    if (!是一句(缺口.缺什么)) throw new Error(`第 ${序} 个缺口缺「缺什么」`);
    const 选 = typeof 缺口.选 === "string" ? 缺口.选.trim() : "";
    if (!["去补", "换路子", "问主人"].includes(选)) {
      throw new Error(`第 ${序} 个缺口的「选」只能是 去补 / 换路子 / 问主人`);
    }
    return {
      缺什么: 单行(缺口.缺什么),
      选,
      说明: 单行(缺口.说明),
    };
  }

  /** 原来的路：调交流.发 发一张派单。 */
  async function 发派单消息(派单) {
    const 发 = await 拿能力("交流.发");
    const 结果 = await 发({
      对方: 派单.给谁,
      类型: "派单",
      同一件事: 派单.同一件事,
      现象: 派单.现象,
      照哪做: 派单.照哪做,
      怎么验: 派单.怎么验,
      回一句: 派单.回一句,
      // 这个工具只装给脑壳；派单的发起人固定写脑壳。
      调用者: { 名字: "脑壳" },
    });
    if (结果?.结果 === "已送达" && 结果.消息编号) {
      return { 成功: true, 编号: 结果.消息编号, 来源: "消息" };
    }
    const 原因 = String(结果?.结果 ?? "没有返回结果").replace(/^已退回:\s*/, "");
    return { 成功: false, 来源: "消息", 原因 };
  }

  /**
   * 派一张单：开关开着就放进任务池，任务池收不了再按开关退回交流.发。
   * 返回 {成功, 编号, 来源:"任务池"|"消息", 警告?, 原因?}。
   */
  async function 派一张(派单) {
    if (设置.派单走任务池 !== true) return 发派单消息(派单);

    let 池结果 = null;
    let 出错 = "";
    try {
      // 用到才取：没装任务池的机器照样能拆活。
      const 放 = await 拿能力("任务池.放");
      池结果 = await 放({
        谁派的: "脑壳",
        给谁: 派单.给谁,
        同一件事: 派单.同一件事,
        现象: 派单.现象,
        照哪做: 派单.照哪做,
        怎么验: 派单.怎么验,
        回一句: 派单.回一句,
        // 不传消息编号和正文：任务池自己用四样拼正文。
      });
    } catch (错误) {
      // 抛错当成「收不了」处理。
      出错 = String(错误?.message ?? 错误);
    }

    if (出错) {
      if (设置.进不了池就走消息 !== true) {
        return { 成功: false, 来源: "任务池", 原因: 出错 };
      }
      return 发派单消息(派单);
    }

    // 被拒就是派失败，不退回消息。
    if (池结果?.被拒 === true) {
      const 原因 = String(池结果.原因 ?? "任务池拒了").trim() || "任务池拒了";
      return { 成功: false, 来源: "任务池", 原因 };
    }

    const 新编号 = String(池结果?.编号 ?? "").trim();
    if (池结果?.收了 === true && 新编号) {
      const 返回 = { 成功: true, 编号: `任务${新编号}`, 来源: "任务池" };
      if (typeof 池结果.警告 === "string" && 池结果.警告.trim()) 返回.警告 = 池结果.警告;
      return 返回;
    }

    // 没开、不在名单、额度用完：看开关要不要退回发消息。
    const 原因 = String(池结果?.原因 ?? "任务池没收").trim() || "任务池没收";
    if (设置.进不了池就走消息 !== true) {
      return { 成功: false, 来源: "任务池", 原因 };
    }
    return 发派单消息(派单);
  }

  async function 拆活(参数 = {}) {
    const 项目 = 检查项目名(参数.项目);

    const 读结果 = await 读项目记忆(项目);
    if (!读结果?.存在 || !取节(读结果.内容 ?? "", "对齐").trim()) {
      throw new Error("先跟主人对齐，用 记对齐 写下来");
    }
    const 原内容 = 读结果.内容;

    if (!Array.isArray(参数.块) || 参数.块.length === 0) {
      throw new Error("要拆成至少一块");
    }
    const 块们 = 参数.块.map((块, 序) => 查块(块, 序 + 1));

    let 缺口们 = null;
    if (参数.缺口 !== undefined) {
      if (!Array.isArray(参数.缺口)) throw new Error("「缺口」得是一个列表");
      缺口们 = 参数.缺口.map((缺口, 序) => 查缺口(缺口, 序 + 1));
    }

    const 拆活行们 = [];
    const 消息编号们 = [];
    const 失败们 = [];
    const 警告们 = [];
    let 走任务池几块 = 0;

    for (let 序 = 0; 序 < 块们.length; 序++) {
      const 块 = 块们[序];
      const 块号 = 序 + 1;
      const 结果 = await 派一张({
        给谁: 块.给谁,
        同一件事: `${项目}-块${块号}`,
        现象: 块.现象,
        照哪做: 块.照哪做,
        怎么验: 块.怎么验,
        回一句: 块.回一句,
      });
      if (结果.成功) {
        消息编号们.push(结果.编号);
        if (结果.来源 === "任务池") 走任务池几块 += 1;
        if (是一句(结果.警告)) 警告们.push(结果.警告);
        拆活行们.push(`块${块号} · ${块.给谁} · ${结果.编号} · 状态:已派`);
      } else {
        const 原因 = String(结果.原因 ?? "没有返回结果");
        失败们.push({ 块: 块号, 给谁: 块.给谁, 原因 });
        拆活行们.push(`块${块号} · ${块.给谁} · 派失败：${原因} · 状态:派失败`);
      }
    }

    let 新内容 = 替换节(原内容, "拆活", 拆活行们.join("\n"));

    if (缺口们) {
      const 缺口行们 = [];
      for (let 序 = 0; 序 < 缺口们.length; 序++) {
        const 缺口 = 缺口们[序];
        let 行 = `- ${缺口.缺什么} · ${缺口.选}`;
        if (缺口.说明) 行 += ` · 说明：${缺口.说明}`;

        if (缺口.选 === "问主人") {
          板顶加一行(
            path.join(根, "共享", "待办板.md"),
            `要主人定：${项目}缺${缺口.缺什么}`,
            {
              去重: true,
              默认文本: "这份文件回答：全局还有哪些事要做；同一件事只许占一行。\n\n# 待办板\n\n",
            },
          );
        }

        if (缺口.选 === "去补") {
          const 结果 = await 派一张({
            给谁: "锤子",
            同一件事: `${项目}-缺口${序 + 1}`,
            现象: `缺能力：${缺口.缺什么}`,
            照哪做: `写一个插件，能做 ${缺口.缺什么}${缺口.说明 ? `；说明：${缺口.说明}` : ""}`,
            怎么验: "插件自检正常通过、--坏样本 会报；相关测试和全部测试通过",
            回一句: "写完回执：结论、证据、放在哪、还差什么",
          });
          if (结果.成功) {
            行 += ` · 派单：${结果.编号}`;
            if (是一句(结果.警告)) 警告们.push(结果.警告);
          } else {
            行 += ` · 派单失败：${String(结果.原因 ?? "没有返回结果")}`;
          }
        }

        缺口行们.push(行);
      }
      新内容 = 替换节(新内容, "缺口", 缺口行们.join("\n") || "（这次没有缺口）");
    }

    await 写项目记忆(项目, 新内容);

    const 返回 = { 派出去几块: 消息编号们.length, 消息编号们, 走任务池几块 };
    if (失败们.length > 0) 返回.失败们 = 失败们;
    if (警告们.length > 0) 返回.警告们 = 警告们;
    return 返回;
  }

  return { 记对齐, 拆活 };
}
