// 帮手：板块为一件活开一条干净的新对话，给它派单、项目记忆和项目规矩，不给私有记忆。
// 帮手交回执后只关对话，不删记录。不 import 别的插件的代码，只按能力名字说话。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 项目名规则 = /^[\u3400-\u9fffA-Za-z0-9-]+$/;
const 本插件目录 = path.dirname(fileURLToPath(import.meta.url));

/** 默认设置：跟 默认设置.json 的内容保持一致；config/本机.json 的「帮手」字段可以覆盖。 */
export const 默认设置 = {
  认任务编号: true,
  校验给谁: true,
  状态变了就关帮手: true,
  终态: ["完成", "卡住", "撤了"],
  通用分身: true,
  结果交回: true,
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
    throw new Error(`帮手的 默认设置.json 不是合法 JSON：${错误?.message ?? 错误}`);
  }
  if (!是对象(内容)) throw new Error("帮手的 默认设置.json 得是一个 JSON 对象");
  return { ...structuredClone(默认设置), ...内容 };
}

/** 默认设置 + config/本机.json 的「帮手」字段覆盖；坏值按默认算。 */
export function 合设置(默认 = 默认设置, 覆盖 = {}) {
  const 源 = 是对象(覆盖) ? 覆盖 : {};
  const 局部 = 是对象(源.帮手) ? 源.帮手 : 源;
  const 结果 = { ...structuredClone(默认) };
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(局部, 键)) 结果[键] = 局部[键];
  }
  return {
    认任务编号: 取开关(结果.认任务编号, 默认.认任务编号),
    校验给谁: 取开关(结果.校验给谁, 默认.校验给谁),
    状态变了就关帮手: 取开关(结果.状态变了就关帮手, 默认.状态变了就关帮手),
    终态: 取名单(结果.终态, 默认.终态),
    通用分身: 取开关(结果.通用分身, 默认.通用分身),
    结果交回: 取开关(结果.结果交回, 默认.结果交回),
  };
}

/** 项目记忆按项目清单的「归谁」找板块；清单没有就按脑壳算（老行为不丢）。 */
export function 项目归谁(根, 项目) {
  const 清单 = 读json(path.join(根, "共享", "项目清单.json"));
  const 项 = 清单 && typeof 清单 === "object" ? 清单.项目?.[项目] : null;
  const 归谁 = 项 && typeof 项.归谁 === "string" ? 项.归谁.trim() : "";
  return 归谁 || "脑壳";
}
const 默认基础工具 = ["read", "write", "edit", "bash", "grep", "find", "ls"];
const 只读基础工具 = ["read", "grep", "find", "ls"];
const 只读禁用工具 = new Set(["write", "edit", "bash"]);
/** 开会分身只许看和说话，跟原来直接开的分身一致。 */
const 会议工具 = ["read", "grep", "find", "ls", "说话"];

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

/** 板块-锤子 → 锤子；锤子-帮手-1 → 锤子；板块-锤子-话题-X → 锤子。 */
export function 规整板块名(名字) {
  let 结果 = String(名字 ?? "").trim();
  if (结果.startsWith("板块-")) 结果 = 结果.slice("板块-".length);
  for (const 分隔 of ["-帮手-", "-话题-"]) {
    const 位置 = 结果.indexOf(分隔);
    if (位置 >= 0) 结果 = 结果.slice(0, 位置);
  }
  return 结果.trim();
}

/** 这条名字是不是一个帮手 / 分身；分身不能再开分身，也不能管别的分身。 */
export function 是分身名字(名字) {
  const 文本 = String(名字 ?? "").trim();
  return 文本.includes("-帮手-") || 文本.includes("-话题-");
}

/** 从分身的最后一段回复里取「结果 / 证据 / 还没做完」；没按格式写就整段当结果。 */
export function 解析交回(回复) {
  const 文本 = String(回复 ?? "").trim();
  const 字段 = {};
  for (const 行 of 文本.split(/\r?\n/)) {
    const 匹配 = /^\s*[-*]?\s*(结果|证据|还没做完|未完成|还差什么)\s*[：:]\s*(.*)$/u.exec(行);
    if (!匹配) continue;
    const 键 = 匹配[1] === "未完成" || 匹配[1] === "还差什么" ? "还没做完" : 匹配[1];
    if (!Object.hasOwn(字段, 键)) 字段[键] = 匹配[2].trim();
  }
  const 卡住 = /【\s*卡住\s*】/u.test(文本);
  const 交回 = /【\s*交回\s*】/u.test(文本);
  return {
    有标记: 卡住 || 交回,
    状态: 卡住 ? "卡住" : 交回 ? "完成" : null,
    内容: 字段.结果 || 文本 || "（没写结果）",
    证据: 字段.证据 || "（没写证据）",
    还没做完: 字段.还没做完 || (卡住 ? "（没写）" : "无"),
  };
}

/** 分身到终态没有：还开着，或状态还不是这四个终态之一，就算没终结。 */
export function 还没终结(项) {
  if (!项 || typeof 项 !== "object") return false;
  if (项.开着 === true) return true;
  return !["完成", "卡住", "撤了", "已中断"].includes(项.状态);
}

/**
 * 回执该认哪个分身（「回的是」对不上派单编号时的兜底）。两步，按优先级：
 * 一、同板块里还没终结的分身恰好一个 → 认它，并且关对话；
 * 二、还没终结的一个都没有（会话已经关了）→ 认「已经终结、结果还空着」的那个，
 *     同样必须恰好一个；会话早没了，不再关对话，只把账补上。
 * 两步都是 0 个或多个就不认——宁可不补，也不补错人。
 * 返回 { 项, 步骤 }：步骤 1 是还没终结的、2 是给已终结的补账；不认时 项 是 null。
 * 会话还开着的才需要关对话，调用方照 项.开着 判。
 */
export function 选回执要认的分身(表, 板块) {
  const 名字 = 规整板块名(板块);
  if (!名字) return { 项: null, 步骤: null };
  const 全部 = Array.isArray(表?.帮手) ? 表.帮手 : [];
  const 同板块 = 全部.filter((项) => 项 && typeof 项 === "object" && 项.板块 === 名字);

  const 没终结的 = 同板块.filter((项) => 还没终结(项));
  if (没终结的.length === 1) return { 项: 没终结的[0], 步骤: 1 };
  if (没终结的.length > 1) return { 项: null, 步骤: null };

  // 已经交过账的（结果非空）不许被后到的回执覆盖，所以这里只挑结果还空着的。
  const 等补账的 = 同板块.filter((项) => !还没终结(项) && (项.结果 === null || 项.结果 === undefined));
  if (等补账的.length === 1) return { 项: 等补账的[0], 步骤: 2 };
  return { 项: null, 步骤: null };
}

export function 检查项目名(项目) {
  const 名字 = typeof 项目 === "string" ? 项目.trim() : "";
  if (!名字) throw new Error("要写明项目名字");
  if (!项目名规则.test(名字)) {
    throw new Error(`项目名只许中文、字母、数字和 -：${项目}`);
  }
  return 名字;
}

/** 从 Markdown 里取一节的内容（不含标题），到同级或更高级标题为止。 */
export function 取节(文本, 标题) {
  if (typeof 文本 !== "string" || !文本) return "";
  const 行们 = 文本.split(/\r?\n/);
  let 开始 = -1;
  let 级别 = 0;
  for (let 序 = 0; 序 < 行们.length; 序++) {
    const 匹配 = /^(#{1,6})\s+(.*?)\s*$/.exec(行们[序]);
    if (匹配 && 匹配[2].trim() === 标题) {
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

/** 读交流插件自己存的消息正文；这里只读，不改。 */
export function 读消息库(根) {
  const 文件 = path.join(根, "data", "插件", "交流", "消息.jsonl");
  const 文本 = 读文本(文件) ?? "";
  const 表 = new Map();
  for (const 行 of 文本.split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (条 && typeof 条 === "object" && typeof 条.编号 === "string") {
        表.set(条.编号, 条);
      }
    } catch {
      // 坏行跳过；交流的体检会报。
    }
  }
  return 表;
}

/** 开场只拼这几样：身份、派单原文、项目记忆、项目规矩、回执规矩；分身再带上交接。 */
export function 造开场提示词({
  板块,
  派单记录,
  项目记忆,
  项目规矩,
  当前交接,
  代说,
  只读,
  任务编号 = "",
  任务有消息编号 = false,
}) {
  const 派单原文 = 派单记录
    ? [
        `【来自 ${派单记录.谁 ?? "未知"} · ${派单记录.类型 ?? "派单"} · 编号 ${派单记录.编号}】`,
        // 任务池的单子不写「要回执 / 不用回」，回执规矩在下面单独说。
        ...(派单记录.类型 === "任务"
          ? []
          : [派单记录.要回执 === true ? "要回执" : "不用回"]),
        String(派单记录.正文 ?? "").trim(),
        "【结束】",
      ].join("\n")
    : "（这一回没有派单：你是代说的分身）";

  const 行们 = [
    代说
      ? `你是 ${板块} 的分身：${板块} 的常驻对话这时叫不到（可能在忙），这一回由你代它说话、代它接话。`
      : `你是 ${板块} 的帮手。`,
    ...(只读 ? ["你是只读帮手，不许改文件、不许跑命令"] : []),
    "",
    "【派单原文】",
    派单原文,
    "",
  ];

  if (当前交接) 行们.push("【当前交接】", 当前交接, "");

  行们.push(
    "【项目记忆】",
    String(项目记忆 ?? "").trim() || "（这次没带项目记忆）",
    "",
    "【项目规矩】",
    项目规矩?.trim() || "（没有项目规矩）",
    "",
  );

  if (代说) {
    行们.push(
      "【分身规矩】",
      `只说 ${板块} 该说的那一句，不拉新活、不长时间干活；说完就停。`,
      "",
    );
  }

  行们.push(
    "【回执规矩】",
    代说
      ? `代说完不用发回执；就在当前这件事里把话说清楚。`
      : 任务编号 && !任务有消息编号
        ? `干完用 发消息给板块 给 ${板块} 发一条报备，开头写上『任务 ${任务编号}』，说清结论、证据、还差什么。`
        : `干完用 发消息给板块 给 ${板块} 发回执，四件事各一句。`,
    "",
  );

  return 行们.join("\n");
}

/** 通用分身：板块自己的开场打底（里面已有 §〇 当前交接），再放任务说明；项目按需带。 */
export function 造通用开场提示词({
  板块,
  板块开场,
  任务说明,
  项目记忆,
  项目规矩,
  只读,
}) {
  const 行们 = [
    `你是 ${板块} 的分身，替 ${板块} 去办一件具体的事。`,
    ...(只读 ? ["你是只读分身，只许查资料，不许改文件、不许跑命令。"] : []),
    "",
    "【身份与背景】",
    String(板块开场 ?? "").trim() || `你是${板块}。`,
    "",
    "【任务说明】",
    String(任务说明 ?? "").trim(),
    "",
  ];

  if (项目记忆 !== undefined || 项目规矩 !== undefined) {
    行们.push(
      "【项目记忆】",
      String(项目记忆 ?? "").trim() || "（这次没带项目记忆）",
      "",
      "【项目规矩】",
      String(项目规矩 ?? "").trim() || "（没有项目规矩）",
      "",
    );
  }

  行们.push(
    "【分身规矩】",
    `只办这一件事，不去改别的板块、不碰个人层资料。`,
    `要动手就照硬底线、权限和快照来；需要 ${板块} 本人拿主意时，先把问题说清楚。`,
    "",
    "【交回规矩】",
    "干完最后一段写：",
    "【交回】",
    "结果：……",
    "证据：……",
    "还没做完：……",
    "卡住就先写【卡住】，再把这三样写清。",
    "",
  );
  return 行们.join("\n");
}

/** 开会分身：板块开场打底，加上这一场话题到目前的全部内容；只读、只发言。 */
export function 造会议开场提示词({ 板块, 板块开场, 话题编号, 任务说明 }) {
  return [
    "【身份与背景】",
    String(板块开场 ?? "").trim() || `你是${板块}。`,
    "",
    `【话题 ${话题编号}】`,
    String(任务说明 ?? "").trim(),
    "",
    `你在这次会里是 ${板块} 的分身。只聊天：不写文件、不派活、不改别人的记忆。`,
    `要说话就调「说话」工具，话题编号写 ${话题编号}；直接回答也行，这边会当成你说的话。`,
    "",
  ].join("\n");
}

export function 建帮手({
  根,
  取能力,
  插件目录 = 本插件目录,
  配置 = {},
  订阅 = null,
} = {}) {
  if (!根) throw new Error("帮手需要项目根");
  if (typeof 取能力 !== "function") throw new Error("帮手需要取能力");

  const 设置 = 合设置(读默认设置(插件目录), 配置);
  const 编号路径 = path.join(根, "data", "插件", "帮手", "编号.json");
  const 开场目录 = path.join(根, "data", "插件", "帮手", "开场");

  async function 拿能力(名) {
    const 能力 = await 取能力(名);
    if (typeof 能力 !== "function") throw new Error(`能力「${名}」不是函数`);
    return 能力;
  }

  function 读编号表() {
    const 内容 = 读json(编号路径);
    if (内容 === undefined) return { 下一个: 1, 帮手: [] };
    if (!内容 || typeof 内容 !== "object" || Array.isArray(内容)) {
      throw new Error("data/插件/帮手/编号.json 得是一个 JSON 对象");
    }
    const 帮手们 = Array.isArray(内容.帮手) ? 内容.帮手 : [];
    let 下一个 = Number(内容.下一个);
    if (!Number.isInteger(下一个) || 下一个 < 1) {
      let 最大 = 0;
      for (const 项 of 帮手们) {
        const 匹配 = /-帮手-(\d+)$/.exec(String(项?.名字 ?? ""));
        if (匹配) 最大 = Math.max(最大, Number(匹配[1]));
      }
      下一个 = 最大 + 1;
    }
    return { ...内容, 下一个, 帮手: 帮手们 };
  }

  function 取要装的工具(板块配置, 工具列表, 只读 = false, 指定工具 = null) {
    const 原始配置工具 = Array.isArray(板块配置?.工具)
      ? 板块配置.工具.filter((名) => typeof 名 === "string" && 名.trim()).map((名) => 名.trim())
      : [...默认基础工具];
    // 只读帮手只留四样读工具；公共工具照旧，回执还要靠它们发。
    const 配置工具 = 只读
      ? [...new Set([...原始配置工具.filter((名) => !只读禁用工具.has(名)), ...只读基础工具])]
      : 原始配置工具;
    const 专属名 = new Set(
      (Array.isArray(工具列表) ? 工具列表 : [])
        .filter((项) => 项?.类型 === "专属" && typeof 项.工具名 === "string")
        .map((项) => 项.工具名),
    );
    const 公共名 = (Array.isArray(工具列表) ? 工具列表 : [])
      .filter((项) => 项?.类型 === "公共" && typeof 项.工具名 === "string")
      .map((项) => 项.工具名);
    let 结果 = [
      ...new Set([
        ...配置工具.filter((名) => !专属名.has(名)),
        ...公共名,
      ]),
    ];
    // 通用分身可以按任务再收窄；只准从板块本来就有的工具和公共工具里挑，专属工具仍然拿不到。
    if (Array.isArray(指定工具)) {
      const 允许 = new Set(
        指定工具.filter((名) => typeof 名 === "string" && 名.trim()).map((名) => 名.trim()),
      );
      结果 = 结果.filter((名) => 允许.has(名));
    }
    return 结果;
  }

  // 开帮手和收回执都改同一份编号表，串起来做，免得互相盖掉。
  let 锁 = Promise.resolve();
  function 串行(活) {
    const 任务 = 锁.then(活);
    锁 = 任务.catch(() => {});
    return 任务;
  }

  async function 真开(参数 = {}) {
    const 调用者原名 = String(参数.调用者?.名字 ?? "").trim();
    if (是分身名字(调用者原名)) {
      throw new Error("帮手不能再开帮手；要协作请让板块再拆一张单");
    }

    const 板块 = 规整板块名(参数.板块 ?? 调用者原名);
    if (!板块) throw new Error("要写明是哪个板块开帮手");
    const 用途输入 = typeof 参数.用途 === "string" ? 参数.用途.trim() : "";
    const 只读 = 参数.只读 === true;
    const 项目 = typeof 参数.项目 === "string" && 参数.项目.trim() ? 检查项目名(参数.项目) : "";

    const 派单消息编号 =
      typeof 参数.派单消息编号 === "string" ? 参数.派单消息编号.trim() : "";
    const 任务编号 =
      typeof 参数.任务编号 === "string" ? 参数.任务编号.trim().replace(/\.md$/u, "") : "";
    const 任务说明 =
      typeof 参数.任务说明 === "string" ? 参数.任务说明.trim() : "";
    const 话题编号 =
      typeof 参数.话题编号 === "string" ? 参数.话题编号.trim() : "";

    let 模式;
    if (用途输入 === "会议") {
      模式 = "会议";
    } else if (用途输入 === "代说") {
      模式 = "代说";
    } else if (用途输入 === "通用") {
      模式 = "通用";
    } else if (任务编号 || 派单消息编号) {
      模式 = "干活";
    } else if (任务说明) {
      模式 = "通用";
    } else {
      // 老调用方什么都没填时，保持原来的报错，旧脚本和旧提示词不用改。
      throw new Error("要写明任务编号或派单消息编号");
    }

    if (模式 === "通用" && 设置.通用分身 !== true) throw new Error("没开通用分身");
    if (模式 === "通用" && !任务说明) throw new Error("通用分身要写「任务说明」");
    if (模式 === "会议" && !话题编号) throw new Error("会议分身要写「话题编号」");
    if (模式 === "会议" && (/[\\/]/.test(话题编号) || 话题编号.includes(".."))) {
      throw new Error(`话题编号不能带路径：${话题编号}`);
    }
    if (模式 === "会议" && !任务说明) throw new Error("会议分身要写这场会的内容");
    if (模式 === "干活" && !任务编号 && !派单消息编号) {
      throw new Error("要写明任务编号或派单消息编号");
    }
    if (任务编号 && 设置.认任务编号 !== true) throw new Error("没开任务编号");

    const 找板块 = await 拿能力("板块.找");
    const 板块信息 = await 找板块({ 名字: 板块 });
    if (!板块信息) throw new Error(`没有这个板块：${板块}`);

    let 派单记录 = null;
    let 单子 = null;
    if (模式 === "干活" && 任务编号) {
      // 以任务编号为准：问任务池要这一张单子，不用自己读文件；单子里的消息编号只用来核对。
      let 列任务 = null;
      try {
        列任务 = await 拿能力("任务池.列");
      } catch {
        列任务 = null;
      }
      const 查到的 = 列任务 ? await 列任务({ 编号: 任务编号, 详细: true }) : [];
      单子 = Array.isArray(查到的) ? 查到的[0] ?? null : null;
      if (!单子) throw new Error(`找不到任务：${任务编号}`);
      if (设置.校验给谁 && 规整板块名(单子.给谁) !== 板块) {
        throw new Error(`任务 ${单子.编号} 是给「${单子.给谁}」的，不是给「${板块}」的`);
      }
      if (单子.状态 === "完成" || 单子.状态 === "撤了") {
        throw new Error(`任务 ${单子.编号} 已经是 ${单子.状态}，不开帮手`);
      }
      if (派单消息编号 && 单子.消息编号 && 派单消息编号 !== 单子.消息编号) {
        throw new Error(
          `任务 ${单子.编号} 的消息编号是 ${单子.消息编号}，和填的 ${派单消息编号} 对不上`,
        );
      }
      派单记录 = {
        谁: 单子.谁派的 || "未知",
        类型: "任务",
        编号: 单子.编号,
        正文: 单子.正文,
      };
    } else if (模式 === "干活" && 派单消息编号) {
      派单记录 = 读消息库(根).get(派单消息编号);
      if (!派单记录) throw new Error(`找不到派单：${派单消息编号}`);
      if (派单记录.类型 !== "派单") throw new Error(`消息 ${派单消息编号} 不是派单`);
      if (规整板块名(派单记录.给谁) !== 板块) {
        throw new Error(`派单 ${派单消息编号} 是给「${派单记录.给谁}」的，不是给「${板块}」的`);
      }
    }

    let 项目记忆 = null;
    if (项目) {
      const 读项目 = await 拿能力("记忆.读项目");
      const 板块名 = 项目归谁(根, 项目);
      项目记忆 = await 读项目({ 板块: 板块名, 项目 });
      if (!项目记忆?.存在) throw new Error(`项目记忆不在：${项目}（按 ${板块名} 找，根 ${根}）`);
    }

    // 代说，或老干活帮手明确传了「带记忆」，才单独读 §〇；通用和会议靠板块自己的程序生成开场。
    const 带记忆 = 参数.带记忆 === true || 模式 === "代说" || 模式 === "通用" || 模式 === "会议";
    let 当前交接 = "";
    if (模式 === "代说" || (模式 === "干活" && 带记忆)) {
      const 读记忆 = await 拿能力("记忆.读");
      const 私有 = await 读记忆({ 板块 });
      当前交接 = 取节(私有?.内容 ?? "", "§〇 当前交接");
    }

    const 板块配置 =
      读json(path.join(根, "板块", 板块信息.文件夹 ?? 板块, "配置.json")) ?? {};
    const 列工具 = await 拿能力("发动机.工具列表");
    const 工具列表 = await 列工具();
    const 项目规矩 = 取节(项目记忆?.内容 ?? "", "项目规矩");

    let 工具;
    let 开场提示词;
    if (模式 === "会议") {
      工具 = [...会议工具];
      let 板块开场 = "";
      try {
        const 拿开场 = await 拿能力("板块.开场提示词");
        板块开场 = await 拿开场({ 名字: 板块 });
      } catch {
        // 板块开场取不到就退回一句最简单的话，不让一场会开不起来。
      }
      开场提示词 = 造会议开场提示词({
        板块,
        板块开场,
        话题编号,
        任务说明,
      });
    } else if (模式 === "通用") {
      工具 = 取要装的工具(板块配置, 工具列表, 只读, 参数.工具);
      let 板块开场 = "";
      try {
        const 拿开场 = await 拿能力("板块.开场提示词");
        板块开场 = await 拿开场({ 名字: 板块 });
      } catch {
        // 取不到板块开场时，至少把任务说明和规矩带上。
      }
      开场提示词 = 造通用开场提示词({
        板块,
        板块开场,
        任务说明,
        项目记忆: 项目 ? 项目记忆?.内容 : undefined,
        项目规矩: 项目 ? 项目规矩 : undefined,
        只读,
      });
    } else {
      工具 = 取要装的工具(板块配置, 工具列表, 只读);
      开场提示词 = 造开场提示词({
        板块,
        派单记录,
        项目记忆: 项目记忆?.内容,
        项目规矩,
        当前交接,
        代说: 模式 === "代说",
        只读,
        任务编号: 单子 ? 单子.编号 : "",
        任务有消息编号: Boolean(单子?.消息编号),
      });
    }

    const 表 = 读编号表();
    let 名字;
    let 序号 = 0;
    if (模式 === "会议") {
      // 跟原来直接开的话题分身同名，同一场会的座位不变。
      名字 = `板块-${板块}-话题-${话题编号}`;
    } else {
      序号 = 表.下一个;
      const 用过的名字 = new Set(表.帮手.map((项) => 项?.名字));
      while (用过的名字.has(`${板块}-帮手-${序号}`)) 序号++;
      名字 = `${板块}-帮手-${序号}`;
    }

    const 基础项 = {
      名字,
      分身编号: 名字,
      板块,
      项目: 项目 || null,
      任务编号: 单子 ? 单子.编号 : null,
      // 用任务编号开、单子又带消息编号时也记上，现有的「收到回执就关帮手」就能直接用。
      派单消息编号: 单子 ? 单子.消息编号 || null : 派单消息编号 || null,
      任务说明: 任务说明 || null,
      话题编号: 模式 === "会议" ? 话题编号 : null,
      用途: 模式,
      代说: 模式 === "代说",
      带记忆,
      只读,
      开的时间: new Date().toISOString(),
      关的时间: null,
      最近动静时间: new Date().toISOString(),
      中断: false,
      结果: null,
      通知: null,
      本人已读: false,
      错误: null,
    };

    function 记一项(补充) {
      // 会议座位名字是固定的：重开时更新原来那条，不重复插一条。
      const 已有 = 表.帮手.find((项) => 项?.名字 === 名字);
      if (已有) Object.assign(已有, 基础项, 补充);
      else 表.帮手.push({ ...基础项, ...补充 });
      if (模式 !== "会议") 表.下一个 = 序号 + 1;
      写json安全(编号路径, 表);
    }

    let 结果;
    try {
      const 开 = await 拿能力("发动机.开对话");
      结果 = await 开({
        名字,
        对话编号: 名字,
        开场提示词,
        工具,
      });
    } catch (错误) {
      记一项({
        对话编号: null,
        记录文件: null,
        开着: false,
        状态: "开失败",
        错误: 错误?.message ?? String(错误),
        关的时间: new Date().toISOString(),
      });
      throw 错误;
    }

    const 对话编号 = 结果?.对话编号 ?? 名字;
    const 记录文件 = 结果?.记录文件 ?? null;
    记一项({
      对话编号,
      记录文件,
      开着: true,
      状态: 模式 === "会议" ? "在会" : "在做",
    });
    写文本安全(path.join(开场目录, `${名字}.md`), 开场提示词);

    // 开会分身只等议题，不自动说「开工」；别的分身先把第一句递进去，发完马上返回。
    if (模式 !== "会议" || (typeof 参数.第一句 === "string" && 参数.第一句.trim())) {
      const 第一句 =
        typeof 参数.第一句 === "string" && 参数.第一句.trim() ? 参数.第一句.trim() : "开工";
      try {
        const 发 = await 拿能力("发动机.发一句话");
        await 发({ 对话编号, 文字: 第一句 });
      } catch (错误) {
        try {
          const 关 = await 拿能力("发动机.关对话");
          await 关({ 对话编号 });
        } catch {
          // 关不掉也要把失败记下来，别让编号表一直说它开着。
        }
        const 表现在的 = 读编号表();
        const 这一条 = 表现在的.帮手.find((项) => 项?.名字 === 名字);
        if (这一条) {
          Object.assign(这一条, {
            开着: false,
            状态: "发不出去",
            错误: 错误?.message ?? String(错误),
            关的时间: new Date().toISOString(),
          });
          写json安全(编号路径, 表现在的);
        }
        throw 错误;
      }
    }

    return {
      对话编号,
      名字,
      分身编号: 名字,
      用途: 模式,
      带记忆,
      只读,
      记录文件,
    };
  }

  function 开(参数 = {}) {
    return 串行(() => 真开(参数));
  }

  function 找分身(参数 = {}) {
    const 编号 = String(参数.分身编号 ?? 参数.对话编号 ?? "").trim();
    if (!编号) throw new Error("要写明分身编号");
    const 表 = 读编号表();
    const 项 = 表.帮手.find((一条) => 一条?.名字 === 编号 || 一条?.对话编号 === 编号);
    if (!项) throw new Error(`找不到分身：${编号}`);
    return { 表, 项 };
  }

  /** 只有所属板块（或主人）能看、能说、能关；分身自己不能管别的分身。 */
  function 查归属(参数 = {}, 项) {
    const 原名 = String(参数.调用者?.名字 ?? 参数.谁 ?? "").trim();
    if (!原名) throw new Error("不知道你是谁：调用时要带上调用者");
    if (原名 === "主人") return;
    if (是分身名字(原名)) {
      throw new Error("分身不能管别的分身；要结束请让所属板块来");
    }
    const 调用板块 = 规整板块名(原名);
    if (调用板块 !== 项.板块) {
      throw new Error(`分身「${项.名字}」是 ${项.板块} 的，${原名} 管不了`);
    }
  }

  function 标记中断(项) {
    if (!项) return;
    项.开着 = false;
    项.中断 = true;
    if (!["完成", "卡住", "已关", "撤了"].includes(项.状态)) 项.状态 = "已中断";
    项.关的时间 = 项.关的时间 || new Date().toISOString();
  }

  async function 发交回通知(项) {
    if (!项?.结果) return { 发出: false, 原因: "还没有结果" };
    let 对话编号 = "";
    try {
      const 编 = await 拿能力("板块.对话编号");
      const 结果 = await 编({ 名字: 项.板块 });
      对话编号 = typeof 结果?.对话编号 === "string" ? 结果.对话编号.trim() : "";
    } catch (错误) {
      const 原因 = `找不到 ${项.板块} 的常驻对话：${错误?.message ?? String(错误)}`;
      项.通知 = {
        ...(项.通知 ?? {}),
        状态: "待交",
        时间: new Date().toISOString(),
        错误: 原因,
        试了几次: Number(项.通知?.试了几次 ?? 0) + 1,
      };
      return { 发出: false, 原因 };
    }
    if (!对话编号) {
      const 原因 = `找不到 ${项.板块} 的常驻对话`;
      项.通知 = {
        ...(项.通知 ?? {}),
        状态: "待交",
        时间: new Date().toISOString(),
        错误: 原因,
        试了几次: Number(项.通知?.试了几次 ?? 0) + 1,
      };
      return { 发出: false, 原因 };
    }

    const 文字 = [
      `【分身 ${项.名字} ${项.结果.状态 === "卡住" ? "卡住了" : "交回了"}】`,
      `结果：${项.结果.内容}`,
      `证据：${项.结果.证据}`,
      `还没做完：${项.结果.还没做完}`,
      ...(项.记录文件 ? [`记录：${项.记录文件}`] : []),
    ].join("\n");

    try {
      const 发 = await 拿能力("发动机.发一句话");
      const 发出结果 = await 发({ 对话编号, 文字 });
      if (发出结果?.已收下 === false) {
        throw new Error(发出结果?.说明 || "对方没收到");
      }
      项.通知 = {
        状态: "已发出",
        时间: new Date().toISOString(),
        对方忙: 发出结果?.对方忙 === true,
        试了几次: Number(项.通知?.试了几次 ?? 0) + 1,
        错误: null,
      };
      // 发出去不等于本人读过了；这里只记「已发出」，不把「已读」改成 true。
      项.本人已读 = false;
      return { 发出: true };
    } catch (错误) {
      const 原因 = 错误?.message ?? String(错误);
      项.通知 = {
        ...(项.通知 ?? {}),
        状态: "待交",
        时间: new Date().toISOString(),
        错误: 原因,
        试了几次: Number(项.通知?.试了几次 ?? 0) + 1,
      };
      return { 发出: false, 原因 };
    }
  }

  async function 真重交通知(参数 = {}) {
    const 编号 = String(参数.分身编号 ?? 参数.对话编号 ?? "").trim();
    const 表 = 读编号表();
    const 要发 = 表.帮手.filter(
      (项) =>
        项 &&
        项.通知?.状态 === "待交" &&
        (!编号 || 项.名字 === 编号 || 项.对话编号 === 编号),
    );
    const 重交 = [];
    for (const 项 of 要发) {
      const 结果 = await 发交回通知(项);
      重交.push({ 分身编号: 项.名字, 成功: 结果.发出, 原因: 结果.原因 ?? null });
    }
    if (要发.length > 0) 写json安全(编号路径, 表);
    return { 重交 };
  }

  function 重交通知(参数 = {}) {
    return 串行(() => 真重交通知(参数));
  }

  async function 真看(参数 = {}) {
    const { 项 } = 找分身(参数);
    查归属(参数, 项);

    let 忙 = null;
    if (项.开着 === true && 项.对话编号) {
      try {
        const 看 = await 拿能力("发动机.看对话");
        const 信息 = await 看({ 对话编号: 项.对话编号 });
        if (!信息) throw new Error("对话不在");
        忙 = 信息.忙 === true;
        if (typeof 信息.记录文件 === "string" && 信息.记录文件) 项.记录文件 = 信息.记录文件;
      } catch {
        // 进程重启或对话被关掉：不重开、不重跑，只把状态改成中断，结果和记录都留着。
        const 表 = 读编号表();
        const 这一条 = 表.帮手.find((一条) => 一条?.名字 === 项.名字);
        标记中断(这一条);
        写json安全(编号路径, 表);
      }
    }

    if (项.通知?.状态 === "待交") await 真重交通知({ 分身编号: 项.名字 });
    const 最新 = 读编号表().帮手.find((一条) => 一条?.名字 === 项.名字) ?? 项;
    return {
      分身编号: 最新.名字,
      板块: 最新.板块,
      用途: 最新.用途 ?? null,
      状态: 最新.状态 ?? (最新.开着 ? "在做" : "已关"),
      开着: 最新.开着 === true,
      忙,
      任务说明: 最新.任务说明 ?? null,
      话题编号: 最新.话题编号 ?? null,
      项目: 最新.项目 ?? null,
      任务编号: 最新.任务编号 ?? null,
      记录文件: 最新.记录文件 ?? null,
      结果: 最新.结果 ?? null,
      通知: 最新.通知 ?? null,
      本人已读: 最新.本人已读 === true,
      中断: 最新.中断 === true,
      错误: 最新.错误 ?? null,
      开的时间: 最新.开的时间 ?? null,
      关的时间: 最新.关的时间 ?? null,
    };
  }

  function 看(参数 = {}) {
    return 串行(() => 真看(参数));
  }

  async function 真说(参数 = {}) {
    const { 项 } = 找分身(参数);
    查归属(参数, 项);
    if (项.开着 !== true) throw new Error(`分身「${项.名字}」已经关了，发不进去`);
    const 文字 = String(参数.内容 ?? 参数.文字 ?? "").trim();
    if (!文字) throw new Error("要写补充要求");
    const 方式 = 参数.方式 === "插话" ? "插话" : "排队";
    let 结果;
    try {
      const 发 = await 拿能力("发动机.发一句话");
      结果 = await 发({ 对话编号: 项.对话编号, 文字, 方式 });
    } catch (错误) {
      const 表 = 读编号表();
      const 这一条 = 表.帮手.find((一条) => 一条?.名字 === 项.名字);
      if (这一条) {
        标记中断(这一条);
        这一条.错误 = 错误?.message ?? String(错误);
        写json安全(编号路径, 表);
      }
      throw new Error(`给分身「${项.名字}」发不进去：${错误?.message ?? String(错误)}`);
    }
    const 表 = 读编号表();
    const 这一条 = 表.帮手.find((一条) => 一条?.名字 === 项.名字);
    if (这一条) {
      这一条.状态 = 这一条.用途 === "会议" ? "在会" : "在做";
      这一条.最近动静时间 = new Date().toISOString();
      写json安全(编号路径, 表);
    }
    return {
      分身编号: 项.名字,
      已收下: 结果?.已收下 !== false,
      对方忙: 结果?.对方忙 === true,
      方式: 结果?.方式 ?? (结果?.对方忙 ? "排队" : "直接"),
    };
  }

  function 说(参数 = {}) {
    return 串行(() => 真说(参数));
  }

  async function 真关(参数 = {}) {
    const { 项 } = 找分身(参数);
    查归属(参数, 项);
    if (项.开着 !== true) {
      return { 分身编号: 项.名字, 已关: true, 已经关了: true, 记录文件: 项.记录文件 ?? null };
    }
    try {
      const 关 = await 拿能力("发动机.关对话");
      await 关({ 对话编号: 项.对话编号 });
    } catch (错误) {
      const 表 = 读编号表();
      const 这一条 = 表.帮手.find((一条) => 一条?.名字 === 项.名字);
      if (这一条) {
        // 对话本来就没了：按关掉算，状态写「已中断」，别一直说开着。
        if (/没有这个对话|找不到|not found/i.test(String(错误?.message ?? ""))) {
          标记中断(这一条);
          写json安全(编号路径, 表);
          return {
            分身编号: 项.名字,
            已关: true,
            已经关了: true,
            状态: 这一条.状态 ?? "已中断",
            记录文件: 这一条.记录文件 ?? 项.记录文件 ?? null,
          };
        }
        这一条.状态 = "关失败";
        这一条.错误 = 错误?.message ?? String(错误);
        写json安全(编号路径, 表);
      }
      throw new Error(`关分身「${项.名字}」没关成：${错误?.message ?? String(错误)}`);
    }
    const 表 = 读编号表();
    const 这一条 = 表.帮手.find((一条) => 一条?.名字 === 项.名字);
    if (这一条) {
      这一条.开着 = false;
      这一条.关的时间 = new Date().toISOString();
      if (!["完成", "卡住", "已关", "撤了", "已中断"].includes(这一条.状态)) 这一条.状态 = "已关";
      写json安全(编号路径, 表);
    }
    return {
      分身编号: 项.名字,
      已关: true,
      状态: 这一条?.状态 ?? "已关",
      记录文件: 这一条?.记录文件 ?? 项.记录文件 ?? null,
    };
  }

  function 关(参数 = {}) {
    return 串行(() => 真关(参数));
  }

  /** 对话说完一轮：只有明确写了【交回】或【卡住】才记结果并通知；普通回话继续做。 */
  async function 真说完了(数据 = {}) {
    if (设置.结果交回 !== true) return { 记了: false };
    const 对话编号 = String(数据?.对话编号 ?? "").trim();
    if (!对话编号) return { 记了: false };
    const 表 = 读编号表();
    const 项 = 表.帮手.find((一条) => 一条?.对话编号 === 对话编号);
    if (!项 || 项.用途 !== "通用") return { 记了: false };

    const 结果 = 解析交回(数据?.回复);
    if (结果.有标记 !== true) {
      // 补充交流、中途回答都不算交回；状态保持在做，不通知、不标终态。
      项.最近动静时间 = new Date().toISOString();
      写json安全(编号路径, 表);
      return { 记了: false, 分身编号: 项.名字, 原因: "没有【交回】或【卡住】，继续做" };
    }

    项.结果 = { ...结果, 时间: new Date().toISOString() };
    项.状态 = 结果.状态;
    项.最近动静时间 = new Date().toISOString();
    写json安全(编号路径, 表);
    await 发交回通知(项);
    写json安全(编号路径, 表);
    return { 记了: true, 分身编号: 项.名字, 状态: 结果.状态, 通知: 项.通知 ?? null };
  }

  function 说完了(数据 = {}) {
    return 串行(() => 真说完了(数据));
  }

  /** 模型调用出错：通用分身记「卡住」、保留错误并交给本人；通知失败仍走待交。 */
  async function 真出错了(数据 = {}) {
    if (设置.结果交回 !== true) return { 记了: false };
    const 对话编号 = String(数据?.对话编号 ?? "").trim();
    if (!对话编号) return { 记了: false };
    const 表 = 读编号表();
    const 项 = 表.帮手.find((一条) => 一条?.对话编号 === 对话编号);
    if (!项 || 项.用途 !== "通用") return { 记了: false };

    const 错误 = String(数据?.错误 ?? "模型调用出错").trim() || "模型调用出错";
    项.错误 = 错误;
    项.结果 = {
      有标记: true,
      状态: "卡住",
      内容: `模型调用失败：${错误}`,
      证据: `对话.出错：${错误}`,
      还没做完: "（没写）",
      时间: new Date().toISOString(),
    };
    项.状态 = "卡住";
    项.最近动静时间 = new Date().toISOString();
    写json安全(编号路径, 表);
    await 发交回通知(项);
    写json安全(编号路径, 表);
    return {
      记了: true,
      分身编号: 项.名字,
      状态: "卡住",
      错误,
      通知: 项.通知 ?? null,
    };
  }

  function 出错了(数据 = {}) {
    return 串行(() => 真出错了(数据));
  }

  /** 这一轮被停下：通用分身标「已停」，不冒充完成；老模式不动。 */
  async function 真停了(数据 = {}) {
    const 对话编号 = String(数据?.对话编号 ?? "").trim();
    if (!对话编号) return { 记了: false };
    const 表 = 读编号表();
    const 项 = 表.帮手.find((一条) => 一条?.对话编号 === 对话编号);
    if (!项 || 项.用途 !== "通用") return { 记了: false };

    const 原因 = String(数据?.原因 ?? "").trim();
    项.最近动静时间 = new Date().toISOString();
    if (项.状态 !== "卡住") {
      项.状态 = "已停";
      if (原因) 项.错误 = 原因;
    }
    写json安全(编号路径, 表);
    return { 记了: true, 分身编号: 项.名字, 状态: 项.状态, 原因: 原因 || null };
  }

  function 停了(数据 = {}) {
    return 串行(() => 真停了(数据));
  }

  /** 启动时对照发动机真实开着的对话：旧分身不误报「还在运行」，也不擅自重开。 */
  async function 启动核对() {
    let 开着们 = null;
    try {
      const 列 = await 拿能力("发动机.列对话");
      开着们 = await 列();
    } catch {
      开着们 = null;
    }
    if (!Array.isArray(开着们)) return { 核对: false, 原因: "发动机不能列对话" };

    const 现在开着 = new Set(
      开着们
        .map((项) => (typeof 项?.对话编号 === "string" ? 项.对话编号 : ""))
        .filter(Boolean),
    );
    const 表 = 读编号表();
    const 中断们 = [];
    for (const 项 of 表.帮手) {
      if (!项 || 项.开着 !== true) continue;
      if (现在开着.has(项.对话编号)) continue;
      标记中断(项);
      中断们.push(项.名字);
    }
    if (中断们.length > 0) 写json安全(编号路径, 表);

    // 上次没交到的结果，重启后再试一次；还是不行就继续留着待交。
    try {
      await 真重交通知({});
    } catch {
      // 通知失败不挡启动，待交记录还在。
    }
    return { 核对: true, 中断: 中断们 };
  }


  /** 回执正文该怎么记：带【交回】/【卡住】的照 解析交回 解，没带的整段进内容。 */
  function 造回执结果(正文) {
    const 解 = 解析交回(正文);
    if (解.有标记 === true) {
      return { ...解, 状态: "完成", 时间: new Date().toISOString() };
    }
    return {
      有标记: true,
      状态: "完成",
      内容: 正文 || "（没写结果）",
      证据: "（没写证据）",
      还没做完: "无",
      时间: new Date().toISOString(),
    };
  }

  async function 真收回执(数据 = {}) {
    if (数据?.类型 !== "回执") return { 关了: [] };
    const 回的是 = typeof 数据.回的是 === "string" ? 数据.回的是.trim() : "";

    const 表 = 读编号表();
    // 一、按派单消息编号认人（老办法，命中就照旧）。
    let 要关的 = 回的是
      ? 表.帮手.filter((项) => {
          if (!项 || 项.开着 !== true) return false;
          if (项.派单消息编号 !== 回的是) return false;
          if (数据.谁 && 规整板块名(数据.谁) !== 项.板块) return false;
          return true;
        })
      : [];
    // 二、兜底：回执里填的「回的是」对不上（甚至是空的）时，按 选回执要认的分身 挑人：
    //     先在还没终结的里挑，会话已经关了（一个都没终结的）就退一步给「已终结、结果还空着」的补账；
    //     两条路都要恰好一个，0 个或多个都不认——宁可不补，也不补错人。
    let 靠兜底 = false;
    if (要关的.length === 0) {
      const 选 = 选回执要认的分身(表, 数据.谁);
      if (!选.项) return { 关了: [] };
      要关的 = [选.项];
      靠兜底 = true;
    }

    const 关 = 要关的.some((项) => 项.开着 === true) ? await 拿能力("发动机.关对话") : null;
    const 正文 = typeof 数据.正文 === "string" ? 数据.正文.trim() : "";
    const 关了 = [];
    for (const 项 of 要关的) {
      // 会话已经关了的（开着 false）不再关一次，只把账补上。
      if (项.开着 === true) {
        try {
          await 关({ 对话编号: 项.对话编号 });
        } catch {
          // 会话可能刚好已经没了；关不掉不影响把账补上。
        }
      }
      项.开着 = false;
      项.关的时间 = 项.关的时间 || new Date().toISOString();
      if (靠兜底) {
        // 已经有结果的（早就交过账了）不许被后到的回执覆盖，只当多说了几句。
        if (项.结果 === null || 项.结果 === undefined) {
          项.状态 = "完成";
          项.结果 = 造回执结果(正文);
          项.最近动静时间 = new Date().toISOString();
        }
      } else if (!["完成", "卡住", "撤了", "已中断"].includes(项.状态)) {
        项.状态 = "已关";
      }
      关了.push(项.名字);
    }
    写json安全(编号路径, 表);
    return { 关了 };
  }

  function 收回执(数据 = {}) {
    return 串行(() => 真收回执(数据));
  }

  /** 任务池的单子到了终态：关掉记着这张单编号的帮手。 */
  async function 真按状态关(数据 = {}) {
    if (设置.状态变了就关帮手 !== true) return { 关了: [] };
    const 单编号 = String(数据?.编号 ?? "")
      .trim()
      .replace(/\.md$/u, "");
    const 状态 = typeof 数据?.状态 === "string" ? 数据.状态.trim() : "";
    if (!单编号 || !状态) return { 关了: [] };
    if (!设置.终态.includes(状态)) return { 关了: [] };

    const 表 = 读编号表();
    const 要关的 = 表.帮手.filter(
      (项) => 项 && 项.开着 === true && 项.任务编号 === 单编号
    );
    if (要关的.length === 0) return { 关了: [] };

    const 关 = await 拿能力("发动机.关对话");
    const 关了 = [];
    for (const 项 of 要关的) {
      await 关({ 对话编号: 项.对话编号 });
      项.开着 = false;
      项.关的时间 = new Date().toISOString();
      if (!["完成", "卡住", "撤了", "已中断"].includes(项.状态)) 项.状态 = "已关";
      关了.push(项.名字);
    }
    写json安全(编号路径, 表);
    return { 关了 };
  }

  function 状态变了(数据 = {}) {
    return 串行(() => 真按状态关(数据));
  }

  /** 对话被关掉了（杂话/分身说完）：编号表里跟着记一笔，别一直挂着「开着」。 */
  async function 记关了(数据 = {}) {
    const 编号 =
      typeof 数据.对话编号 === "string" ? 数据.对话编号 : "";
    const 名字 = typeof 数据.名字 === "string" ? 数据.名字 : "";
    if (!编号 && !名字) return { 改了: 0 };
    const 表 = 读编号表();
    let 改了 = 0;
    for (const 项 of 表.帮手) {
      if (!项 || 项.开着 !== true) continue;
      if (编号 && 项.对话编号 !== 编号 && 项.名字 !== 编号) continue;
      if (!编号 && 项.名字 !== 名字) continue;
      项.开着 = false;
      项.关的时间 = new Date().toISOString();
      if (!["完成", "卡住", "撤了", "已中断", "已关"].includes(项.状态)) 项.状态 = "已关";
      改了 += 1;
    }
    if (改了 > 0) 写json安全(编号路径, 表);
    return { 改了 };
  }

  function 关了(数据 = {}) {
    return 串行(() => 记关了(数据));
  }

  // 任务池现在还没发这个事件；没人发就什么也不发生，订阅本身不报错。
  if (设置.状态变了就关帮手 === true && typeof 订阅 === "function") {
    订阅("任务池.状态变了", (数据) =>
      状态变了(数据).catch(() => ({ 关了: [] })),
    );
  }

  return {
    设置,
    开,
    看,
    说,
    关,
    收回执,
    关了,
    状态变了,
    说完了,
    出错了,
    停了,
    重交通知,
    启动核对,
  };
}
