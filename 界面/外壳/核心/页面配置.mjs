// 页面配置：默认摆法、gridstack 坐标换算、撤销重做。
// 这里不碰 DOM，测试可以直接跑。

export function 是对象(东西) {
  return Boolean(东西) && typeof 东西 === "object" && !Array.isArray(东西);
}

function 深复制(东西) {
  return JSON.parse(JSON.stringify(东西));
}

function 取正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isInteger(数) && 数 > 0 ? 数 : 兜底;
}

function 取位置(值) {
  if (!Array.isArray(值) || 值.length < 4) return null;
  const [列, 行, 宽, 高] = 值.map((项) => Number(项));
  if (![列, 行, 宽, 高].every((项) => Number.isInteger(项) && 项 > 0)) return null;
  return [列, 行, 宽, 高];
}

function 规整面板(面板, 序) {
  if (!是对象(面板)) return null;
  const 编号 =
    typeof 面板.编号 === "string" && 面板.编号.trim() ? 面板.编号.trim() : `面板-${序 + 1}`;
  const 类型 = typeof 面板.类型 === "string" ? 面板.类型.trim() : "";
  if (!类型) return null;
  const 位置 = 取位置(面板.位置) ?? [((序 * 4) % 12) + 1, Math.floor(序 / 3) * 3 + 1, 4, 3];
  return {
    编号,
    类型,
    标题: typeof 面板.标题 === "string" && 面板.标题.trim() ? 面板.标题.trim() : 类型,
    位置,
    设置: 是对象(面板.设置) ? 深复制(面板.设置) : {},
  };
}

/** 规矩里的默认摆法；11c 会把更细的默认页面放进界面/面板/_默认页面，这里有兜底就不怕空。 */
export function 默认页面(板块) {
  const 名字 = typeof 板块 === "string" && 板块.trim() ? 板块.trim() : "脑壳";
  const 是总览 = 名字 === "脑壳";
  const 面板 = 是总览
    ? [
        { 编号: "脑壳-对话", 类型: "对话", 标题: "和脑壳说", 位置: [1, 1, 7, 8], 设置: {} },
        {
          编号: "脑壳-要你处理",
          类型: "要你处理",
          标题: "要你处理",
          位置: [8, 1, 5, 4],
          设置: {},
        },
        {
          编号: "脑壳-消息流",
          类型: "消息流",
          标题: "板块间消息",
          位置: [8, 5, 5, 4],
          设置: {},
        },
      ]
    : [
        {
          编号: `${名字}-对话`,
          类型: "对话",
          标题: `和${名字}说`,
          位置: [1, 1, 7, 8],
          设置: {},
        },
        {
          编号: `${名字}-交接`,
          类型: "交接",
          标题: "交接",
          位置: [8, 1, 5, 3],
          设置: {},
        },
        {
          编号: `${名字}-台账`,
          类型: "台账",
          标题: "我欠谁 / 谁欠我",
          位置: [8, 4, 5, 3],
          设置: {},
        },
        {
          编号: `${名字}-消息流`,
          类型: "消息流",
          标题: "和这件事有关的消息",
          位置: [8, 7, 5, 2],
          设置: {},
        },
      ];
  return {
    名字,
    AI: { 口子: "叹生", 板块: 名字 },
    列数: 12,
    面板,
  };
}

/**
 * 把接口读到的页面配置整理成外壳能直接用的样子。
 * 没配置（{}）就用默认摆法；配置里明确写了「面板: []」就尊重空页面。
 */
export function 规整页面(板块, 配置) {
  const 默认 = 默认页面(板块);
  if (!是对象(配置)) return 默认;
  const 有面板字段 = Array.isArray(配置.面板);
  if (!有面板字段 && Object.keys(配置).length === 0) return 默认;

  const 名字 =
    typeof 配置.名字 === "string" && 配置.名字.trim() ? 配置.名字.trim() : 默认.名字;
  const AI = 是对象(配置.AI) && typeof 配置.AI.口子 === "string" && 配置.AI.口子.trim()
    ? {
        口子: 配置.AI.口子.trim(),
        板块:
          typeof 配置.AI.板块 === "string" && 配置.AI.板块.trim()
            ? 配置.AI.板块.trim()
            : 名字,
      }
    : { 口子: "叹生", 板块: 名字 };

  const 面板 = (有面板字段 ? 配置.面板 : 默认.面板)
    .map((项, 序) => 规整面板(项, 序))
    .filter(Boolean);

  return {
    名字,
    AI,
    列数: 取正整数(配置.列数, 12),
    面板,
  };
}

/** 页面里的 [列,行,宽,高] → gridstack 的 x/y/w/h；列和行从 1 开始，gridstack 从 0 开始。 */
export function 成网格节点(面板) {
  const [列, 行, 宽, 高] = 面板.位置;
  return {
    id: 面板.编号,
    x: 列 - 1,
    y: 行 - 1,
    w: 宽,
    h: 高,
    类型: 面板.类型,
    标题: 面板.标题,
    设置: 深复制(面板.设置 ?? {}),
  };
}

/** gridstack 的 x/y/w/h → 页面里的 [列,行,宽,高]。 */
export function 成页面面板(节点) {
  return {
    编号: String(节点.id),
    类型: 节点.类型,
    标题: 节点.标题,
    位置: [Number(节点.x) + 1, Number(节点.y) + 1, Number(节点.w), Number(节点.h)],
    设置: 深复制(节点.设置 ?? {}),
  };
}

/** 页面里最靠右的边；坐标伸出去也照实际渲染，不画歪。 */
export function 算实际列数(页面) {
  const 列数 = 取正整数(页面?.列数, 12);
  let 最右 = 列数;
  for (const 面板 of 页面?.面板 ?? []) {
    const 位置 = 取位置(面板?.位置);
    if (位置) 最右 = Math.max(最右, 位置[0] + 位置[2] - 1);
  }
  return 最右;
}

/** 列数或 8 行装不下时，标题栏标「位置越界」，但照实际渲染。 */
export function 有越界(面板, 列数, 行数 = 8) {
  const 位置 = 取位置(面板?.位置);
  if (!位置) return true;
  const [列, 行, 宽, 高] = 位置;
  return 列 + 宽 - 1 > 列数 || 行 + 高 - 1 > 行数;
}

export function 序列化页面(页面) {
  return JSON.stringify(页面);
}

/** 撤销/重做只存在外壳内存里；存不存页面由外壳另外延时做。 */
export function 造历史(初始) {
  let 当前 = 深复制(初始);
  let 撤销栈 = [];
  let 重做栈 = [];
  const 上限 = 50;

  function 记(新页面) {
    const 下一个 = 深复制(新页面);
    if (序列化页面(下一个) === 序列化页面(当前)) return false;
    撤销栈.push(当前);
    if (撤销栈.length > 上限) 撤销栈 = 撤销栈.slice(撤销栈.length - 上限);
    当前 = 下一个;
    重做栈 = [];
    return true;
  }

  function 撤销() {
    if (撤销栈.length === 0) return null;
    重做栈.push(当前);
    当前 = 撤销栈.pop();
    return 深复制(当前);
  }

  function 重做() {
    if (重做栈.length === 0) return null;
    撤销栈.push(当前);
    当前 = 重做栈.pop();
    return 深复制(当前);
  }

  return {
    取当前: () => 深复制(当前),
    记,
    撤销,
    重做,
    能撤销: () => 撤销栈.length > 0,
    能重做: () => 重做栈.length > 0,
  };
}
