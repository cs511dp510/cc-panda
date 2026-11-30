// 顶栏要用的几件小事：板块怎么排、状态怎么说、欠几笔回执、通知新增了什么。
// 都不碰 DOM，测试直接跑。

export function 排板块(列表) {
  const 源 = Array.isArray(列表) ? [...列表] : [];
  const 脑壳位置 = 源.findIndex((项) => 项?.名字 === "脑壳");
  if (脑壳位置 > 0) {
    const [脑壳] = 源.splice(脑壳位置, 1);
    源.unshift(脑壳);
  }
  // 除脑壳外按接口给的顺序，不另外按拼音排，免得页面顺序跳来跳去。
  return 源;
}

/**
 * 按本机存下的板块名字顺序排；新板块（存的顺序里没有）追加到末尾；
 * 存的顺序里有、但现在不存在的名字直接忽略（它们不在列表里，自然不会出现）。
 * 拖动排序和启动渲染都走这一份，不另算一份。
 */
export function 排序板块(列表, 存的位置) {
  const 源 = Array.isArray(列表) ? [...列表] : [];
  const 顺序 = Array.isArray(存的位置) ? 存的位置 : [];
  const 位置 = new Map();
  for (const 名 of 顺序) {
    if (typeof 名 !== "string" || 位置.has(名)) continue;
    位置.set(名, 位置.size);
  }
  const 已排 = 源
    .filter((项) => 项 && 位置.has(项.名字))
    .sort((甲, 乙) => 位置.get(甲.名字) - 位置.get(乙.名字));
  const 没提到 = 源.filter((项) => !(项 && 位置.has(项.名字)));
  return [...已排, ...没提到];
}

export function 算状态(板块) {
  // 全界面只用三个状态词：在干活、闲、等你。对话没起来、报错这类情况都算「等你」，
  // 具体原因放在 title 里，不另造第四个词。
  if (!板块 || 板块.状态 !== "在" || 板块.错误) {
    return { 字: "等你", 色: "等", 说明: 板块?.错误 || 板块?.状态 || "对话没起来，等你看看" };
  }
  if (板块.忙) return { 字: "在干活", 色: "好", 说明: "正在干活" };
  return { 字: "闲", 色: "更淡", 说明: "等活" };
}

export function 欠回执数(台账, 板块名) {
  const 板块们 = Array.isArray(台账?.板块) ? 台账.板块 : [];
  const 项 = 板块们.find((板) => 板?.名字 === 板块名);
  return Array.isArray(项?.我欠谁) ? 项.我欠谁.length : 0;
}

/**
 * 第一次拿到列表不通知；以后多出来的才通知。
 * 上次是 null 表示第一次，返回的新增为空。
 */
export function 算新增要你处理(上次编号们, 列表) {
  const 现在 = (Array.isArray(列表) ? 列表 : []).filter(
    (项) => 项 && typeof 项.编号 === "string",
  );
  const 现在编号 = nowIds(现在);
  if (上次编号们 === null || 上次编号们 === undefined) {
    return { 新增: [], 编号们: 现在编号 };
  }
  const 上次 = new Set(Array.isArray(上次编号们) ? 上次编号们 : [...上次编号们]);
  return {
    新增: 现在.filter((项) => !上次.has(项.编号)),
    编号们: 现在编号,
  };
}

function nowIds(列表) {
  return new Set(列表.map((项) => 项.编号));
}

export function 数要你处理(列表) {
  return Array.isArray(列表) ? 列表.length : 0;
}
