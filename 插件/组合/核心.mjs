// 组合：脑壳专属。收回各块的回执，更新项目记忆；所有块都交回来就叫醒脑壳；
// 整体验收后写通知板、改项目状态，或者只把没过的块重新派出去。
// 不 import 别的插件的代码；记忆、交流、发动机、板块都按能力名字说话。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 项目名规则 = /^[\u3400-\u9fffA-Za-z0-9-]+$/;
const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「组合」字段可以覆盖。 */
export const 默认设置 = {
  认任务池通知: true,
  终态: ["完成", "卡住", "撤了"],
  重派走任务池: false,
  认等用户: true,
  等用户信号: ["等主人", "要授权", "要填密钥", "等用户输入", "需要主人操作"],
};

function 是对象(东西) {
  return 东西 && typeof 东西 === "object" && !Array.isArray(东西);
}

function 取开关(值, 兜底) {
  if (值 === undefined || 值 === null) return 兜底;
  return 值 !== false;
}

function 取名单(值, 兜底) {
  if (!Array.isArray(值)) return [...兜底];
  const 结果 = 值
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => 项.trim());
  return 结果.length > 0 ? [...new Set(结果)] : [...兜底];
}

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(插件目录 = 本插件目录) {
  const 文件 = path.join(插件目录, "默认设置.json");
  if (!fs.existsSync(文件)) return structuredClone(默认设置);
  let 内容;
  try {
    内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch (错误) {
    throw new Error(`组合的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("组合的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「组合」字段覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.组合) ? 源.组合 : 源;
  const 结果 = { ...structuredClone(默认) };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(局部, 键)) 结果[键] = 局部[键];
  }
  return {
    认任务池通知: 取开关(结果.认任务池通知, 默认.认任务池通知),
    终态: 取名单(结果.终态, 默认.终态),
    重派走任务池: 取开关(结果.重派走任务池, 默认.重派走任务池),
    认等用户: 取开关(结果.认等用户, 默认.认等用户),
    等用户信号: 取名单(结果.等用户信号, 默认.等用户信号),
  };
}
const 块行规则 =
  /^块(\d+)\s*·\s*([^·]+?)\s*·\s*([^·]+?)\s*·\s*状态:(已派|已回执|派失败|等用户)\s*$/;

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

export function 检查项目名(项目) {
  const 名字 = typeof 项目 === "string" ? 项目.trim() : "";
  if (!名字) throw new Error("要写明项目名字");
  if (!项目名规则.test(名字)) {
    throw new Error(`项目名只许中文、字母、数字和 -：${项目}`);
  }
  return 名字;
}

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

export function 取节(文本, 标题) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 行们 = 文本.split(/\r?\n/);
  const 范围 = 找节范围(行们, 标题);
  if (!范围) return "";
  return 行们.slice(范围.开始 + 1, 范围.结尾).join("\n").trim();
}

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

/** 从「## 拆活」里读出每一块；详情行（缩进的回执）跟着上一块。 */
export function 解析拆活(文本) {
  const 行们 = 取节(文本, "拆活").split(/\r?\n/);
  const 块们 = [];
  let 当前 = null;
  for (const 原行 of 行们) {
    const 行 = 原行.trim();
    const 匹配 = 块行规则.exec(行);
    if (匹配) {
      当前 = {
        块: Number(匹配[1]),
        给谁: 匹配[2].trim(),
        消息编号: 匹配[3].trim(),
        状态: 匹配[4],
        详情: [],
      };
      块们.push(当前);
    } else if (当前 && /^\s+\S/.test(原行)) {
      当前.详情.push(行);
    }
  }
  return 块们;
}

export function 拼拆活(块们) {
  return 块们
    .map((块) => {
      const 头 = `块${块.块} · ${块.给谁} · ${块.消息编号} · 状态:${块.状态}`;
      const 详情 = (块.详情 ?? []).filter(Boolean).map((行) => `  ${行}`).join("\n");
      return 详情 ? `${头}\n${详情}` : 头;
    })
    .join("\n");
}

/** 回执正文里的四件事。 */
export function 拆回执(正文) {
  const 四件 = {};
  for (const 行 of String(正文 ?? "").split(/\r?\n/)) {
    const 匹配 = /^(结论|证据|放在哪|还差什么)[：:]\s*(.*)$/.exec(行.trim());
    if (匹配) 四件[匹配[1]] = 匹配[2].trim();
  }
  return 四件;
}

export function 拼回执详情(正文) {
  const 四件 = 拆回执(正文);
  return [
    `回执：结论：${四件.结论 ?? ""}`,
    `证据：${四件.证据 ?? ""}`,
    `放在哪：${四件.放在哪 ?? ""}`,
    `还差什么：${四件.还差什么 ?? ""}`,
  ].join("；");
}

export function 取块结论(块) {
  const 等用户行 = (块.详情 ?? []).find((行) => 行.startsWith("等用户："));
  if (等用户行) return 等用户行.replace(/^等用户：/, "");
  const 详情 = (块.详情 ?? []).find((行) => 行.startsWith("回执："));
  if (!详情) return "已回执";
  const 匹配 = /^回执：结论：([\s\S]*?)；证据：/.exec(详情);
  return 匹配?.[1]?.trim() || "已回执";
}

/** 从交流的消息库里找一条消息正文，拿原来那块的「照哪做 / 怎么验 / 回一句」。 */
export function 读消息(根, 编号) {
  const 文件 = path.join(根, "data", "插件", "交流", "消息.jsonl");
  const 文本 = 读文本(文件) ?? "";
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (条?.编号 === 编号) return 条;
    } catch {
      // 坏行跳过；交流的体检会报。
    }
  }
  return null;
}

function 拆派单正文(正文) {
  const 四件 = {};
  for (const 行 of String(正文 ?? "").split(/\r?\n/)) {
    const 匹配 = /^(现象|照哪做|怎么验|回一句)[：:]\s*(.*)$/.exec(行.trim());
    if (匹配) 四件[匹配[1]] = 匹配[2].trim();
  }
  return 四件;
}

/**
 * 这段文字里有没有「要等用户（主人）出手」的信号。
 * 命中就返回 { 等谁, 等什么, 信号 }，没命中返回 null。
 * 只看整行里的信号词，等谁按那一行有没有写「主人」分。
 */
export function 判等用户(文本, 信号们 = 默认设置.等用户信号) {
  const 名单 = Array.isArray(信号们) && 信号们.length > 0 ? 信号们 : 默认设置.等用户信号;
  for (const 原行 of String(文本 ?? "").split(/\r?\n/)) {
    const 行 = 原行.trim();
    if (!行) continue;
    for (const 信号 of 名单) {
      if (!行.includes(信号)) continue;
      // 只看带信号的那一小段（用；分），别把整行回执或整句说明都当成「等什么」。
      const 段 =
        行.split(/[；;]/).find((项) => 项.includes(信号)) ?? 行;
      const 等谁 = /主人/.test(段) || /主人/.test(行) ? "主人" : "用户";
      const 去掉标签 = 段.trim().replace(/^[^：:]{1,10}[：:]\s*/, "");
      const 等什么 = 单行(去掉标签);
      return { 等谁, 等什么, 信号 };
    }
  }
  return null;
}

export function 建组合({
  根,
  取能力,
  插件目录 = 本插件目录,
  配置 = {},
} = {}) {
  if (!根) throw new Error("组合需要项目根");
  if (typeof 取能力 !== "function") throw new Error("组合需要取能力");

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

  function 改项目状态(项目, 状态) {
    const 清单 = 读项目清单();
    const 原 = 清单.项目[项目] && typeof 清单.项目[项目] === "object" ? 清单.项目[项目] : {};
    清单.项目[项目] = {
      ...原,
      归谁: 原.归谁 ?? "脑壳",
      项目记忆: 原.项目记忆 ?? 项目记忆相对路径(项目),
      状态,
    };
    写json安全(项目清单路径(), 清单);
  }

  /** 在 Markdown 标题下面加一行；标题不在就加在最前面。 */
  function 板顶加一行(文件, 行, { 默认文本 = "" } = {}) {
    const 文本 = 读文本(文件) ?? 默认文本;
    const 行们 = 文本.split(/\r?\n/);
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

  async function 叫醒脑壳(项目, 块们) {
    const 各块结论 = 块们.map((块) => `块${块.块}：${取块结论(块)}`).join("；");
    const 文字 = `${项目}各块都交回来了：${各块结论}。请对照『## 对齐』里的『做到什么程度算完、怎么验』整体验一遍，然后用 组合结论 工具给结论`;
    const 查编号 = await 拿能力("板块.对话编号");
    const 结果 = await 查编号({ 名字: "脑壳" });
    if (!结果?.对话编号) throw new Error("脑壳的常驻对话没起来，叫不醒");
    const 发 = await 拿能力("发动机.发一句话");
    await 发({ 对话编号: 结果.对话编号, 文字 });
  }

  async function 记一块已回执(项目, 块号, 详情行) {
    const 读结果 = await 读项目记忆(项目);
    if (!读结果?.存在) return { 处理了: false, 原因: "项目记忆不在" };

    const 块们 = 解析拆活(读结果.内容 ?? "");
    const 目标 = 块们.find((块) => 块.块 === 块号);
    if (!目标) return { 处理了: false, 原因: "项目记忆里没有这一块" };
    if (目标.状态 === "已回执") return { 处理了: false, 原因: "这一块已经回过执了" };

    const 之前全回执 = 块们.length > 0 && 块们.every((块) => 块.状态 === "已回执");
    目标.状态 = "已回执";
    目标.详情 = [详情行];
    const 新内容 = 替换节(读结果.内容, "拆活", 拼拆活(块们));
    await 写项目记忆(项目, 新内容);

    const 现在全回执 = 块们.every((块) => 块.状态 === "已回执");
    if (!之前全回执 && 现在全回执) await 叫醒脑壳(项目, 块们);

    return { 处理了: true, 项目, 块: 块号, 全回执: 现在全回执 };
  }

  async function 收回执(数据 = {}) {
    if (数据?.类型 !== "回执") return { 处理了: false, 原因: "不是回执" };

    const 匹配 = /^(.+)-块(\d+)$/.exec(String(数据.同一件事 ?? ""));
    if (!匹配) return { 处理了: false, 原因: "同一件事不是 <项目>-块<n>" };

    let 项目;
    try {
      项目 = 检查项目名(匹配[1]);
    } catch {
      return { 处理了: false, 原因: "项目名不对" };
    }
    const 块号 = Number(匹配[2]);

    return 记一块已回执(项目, 块号, 拼回执详情(数据.正文));
  }

  /** 任务池「状态变了」：没有消息编号的单，到终态也当成这一块交回来了。 */
  async function 收任务池通知(数据 = {}) {
    if (设置.认任务池通知 !== true) {
      return { 处理了: false, 原因: "任务池通知关着" };
    }

    const 状态 = String(数据?.状态 ?? "").trim();
    if (!设置.终态.includes(状态)) {
      return { 处理了: false, 原因: "不是终态" };
    }
    if (String(数据?.消息编号 ?? "").trim()) {
      return { 处理了: false, 原因: "有消息编号，等回执消息" };
    }

    const 匹配 = /^(.+)-块(\d+)$/.exec(String(数据.同一件事 ?? ""));
    if (!匹配) return { 处理了: false, 原因: "同一件事不是 <项目>-块<n>" };

    let 项目;
    try {
      项目 = 检查项目名(匹配[1]);
    } catch {
      return { 处理了: false, 原因: "项目名不对" };
    }
    const 块号 = Number(匹配[2]);
    const 备注 = 是一句(数据?.备注) ? 单行(数据.备注) : "（没写）";
    const 详情行 = `回执：结论：${状态}；证据：${备注}；放在哪：任务池 ${单行(数据?.编号)}；还差什么：`;

    return 记一块已回执(项目, 块号, 详情行);
  }

  function 取差的块(值, 块们) {
    if (!Array.isArray(值) || 值.length === 0) {
      throw new Error("没过的时候要写「差的块」，至少一个块编号");
    }
    const 编号们 = [];
    for (const 项 of 值) {
      const 数 = Number(项);
      if (!Number.isInteger(数) || 数 < 1) throw new Error(`块编号不对：${项}`);
      if (!块们.some((块) => 块.块 === 数)) throw new Error(`项目记忆里没有块 ${数}`);
      if (!编号们.includes(数)) 编号们.push(数);
    }
    return 编号们;
  }

  /** 找原来这块的派单正文：任务编号问任务池要单子，消息编号读交流消息库。 */
  async function 读原派单(块) {
    const 编号 = String(块.消息编号 ?? "").trim();
    const 任务匹配 = /^任务(\d+)$/.exec(编号);
    if (任务匹配) {
      try {
        const 列 = await 拿能力("任务池.列");
        const 单们 = await 列({ 编号: 任务匹配[1], 详细: true });
        return 拆派单正文(Array.isArray(单们) ? 单们[0]?.正文 : "");
      } catch {
        // 任务池没装、取不到或单子不在，都照原来「读不到原消息」处理。
        return 拆派单正文(undefined);
      }
    }
    const 原消息 = 读消息(根, 编号);
    return 拆派单正文(原消息?.正文);
  }

  async function 组合结论(参数 = {}) {
    const 项目 = 检查项目名(参数.项目);
    if (typeof 参数.过了 !== "boolean") throw new Error("「过了」得是 true 或 false");
    if (!是一句(参数.说明)) throw new Error("要写一句「说明」");

    const 读结果 = await 读项目记忆(项目);
    if (!读结果?.存在) throw new Error(`项目记忆不在：${项目}`);
    const 块们 = 解析拆活(读结果.内容 ?? "");

    if (参数.过了) {
      const 新内容 = 替换节(读结果.内容, "状态", "完成");
      await 写项目记忆(项目, 新内容);
      板顶加一行(
        path.join(根, "共享", "通知板.md"),
        `${new Date().toISOString()} · 脑壳 · ${项目}做完了：${单行(参数.说明)}`,
        {
          默认文本: "这份文件回答：最近发生了什么，最新的一条写在最上面。\n\n# 通知板\n\n",
        },
      );
      改项目状态(项目, "完成");
      return { 过了: true, 项目, 状态: "完成" };
    }

    const 差的块 = 取差的块(参数.差的块, 块们);
    const 用任务池 = 设置.重派走任务池 === true;
    const 发 = 用任务池 ? null : await 拿能力("交流.发");
    const 重派了 = [];
    const 等用户们 = [];
    const 失败们 = [];

    // 验收说明里就带着「等主人」这类信号：这次整体验收本身要等用户，差的块都不重派。
    const 说明命中 = 设置.认等用户 === true ? 判等用户(参数.说明, 设置.等用户信号) : null;

    for (const 块号 of 差的块) {
      const 块 = 块们.find((项) => 项.块 === 块号);

      // 「等用户」是终止态：这一块的回执里写着等主人/要授权/要填密钥时不重派，也不再自动重试。
      // 已经是「等用户」的块不再判信号——用户就绪后把同一张单再跑一次组合结论，就是放行的入口。
      const 命中 =
        设置.认等用户 === true && 块.状态 !== "等用户"
          ? 判等用户((块.详情 ?? []).join("\n"), 设置.等用户信号) ?? 说明命中
          : null;
      if (命中) {
        块.状态 = "等用户";
        块.详情 = [`等用户：等${命中.等谁}；${命中.等什么}`];
        等用户们.push({ 块: 块号, 等谁: 命中.等谁, 等什么: 命中.等什么 });
        continue;
      }

      const 原 = await 读原派单(块);
      const 派单 = {
        给谁: 块.给谁,
        同一件事: `${项目}-块${块号}`,
        现象: `整体验收没过：${单行(参数.说明)}，重做这块`,
        照哪做: 原.照哪做 || "照原来的派单重做这块",
        怎么验: 原.怎么验 || "按原来的怎么验再验一遍",
        回一句: 原.回一句 || "重做完回执：结论、证据、放在哪、还差什么",
      };

      if (用任务池) {
        let 结果 = null;
        let 出错 = "";
        try {
          const 放 = await 拿能力("任务池.放");
          结果 = await 放({ ...派单, 谁派的: "脑壳" });
        } catch (错误) {
          出错 = String(错误?.message ?? 错误);
        }

        if (!出错 && 结果?.收了 === true && 是一句(String(结果.编号 ?? ""))) {
          const 编号 = String(结果.编号).trim();
          块.状态 = "已派";
          块.消息编号 = `任务${编号}`;
          块.详情 = [];
          重派了.push({ 块: 块号, 消息编号: `任务${编号}`, 任务编号: 编号 });
        } else {
          const 原因 =
            出错 || String(结果?.原因 ?? 结果?.结果 ?? "任务池没收").replace(/^已退回:\s*/, "");
          块.状态 = "派失败";
          块.详情 = [`重派失败：${原因}`];
          失败们.push({ 块: 块号, 原因 });
        }
        continue;
      }

      const 结果 = await 发({
        对方: 派单.给谁,
        类型: "派单",
        同一件事: 派单.同一件事,
        现象: 派单.现象,
        照哪做: 派单.照哪做,
        怎么验: 派单.怎么验,
        回一句: 派单.回一句,
        调用者: { 名字: "脑壳" },
      });

      if (结果?.结果 === "已送达" && 结果.消息编号) {
        块.状态 = "已派";
        块.消息编号 = 结果.消息编号;
        块.详情 = [];
        重派了.push({ 块: 块号, 消息编号: 结果.消息编号 });
      } else {
        const 原因 = String(结果?.结果 ?? "没有返回结果").replace(/^已退回:\s*/, "");
        块.状态 = "派失败";
        块.详情 = [`重派失败：${原因}`];
        失败们.push({ 块: 块号, 原因 });
      }
    }

    await 写项目记忆(项目, 替换节(读结果.内容, "拆活", 拼拆活(块们)));
    const 返回 = { 过了: false, 重派了 };
    if (等用户们.length > 0) 返回.等用户们 = 等用户们;
    if (失败们.length > 0) 返回.失败们 = 失败们;
    return 返回;
  }

  return { 收回执, 收任务池通知, 组合结论 };
}
