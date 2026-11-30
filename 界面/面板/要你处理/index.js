// 要你处理：待发、待办、停下等审、板块申请。每条带按钮，点开看全文和预览。
// 只有放行、同意用强调色填满；别的按钮都是普通按钮。

function 建(标签, 属性 = {}, ...子们) {
  const 节点 = document.createElement(标签);
  for (const [键, 值] of Object.entries(属性)) {
    if (值 === undefined || 值 === null || 值 === false) continue;
    if (键 === "类") 节点.className = 值;
    else if (键 === "字") 节点.textContent = 值;
    else if (键 === "击") 节点.addEventListener("click", 值);
    else if (键 === "键") 节点.addEventListener("keydown", 值);
    else if (键 === "值") 节点.value = 值;
    else if (键 === "禁") 节点.disabled = Boolean(值);
    else if (键 === "标") 节点.title = 值;
    else if (键 === "id") 节点.id = 值;
    else if (键 === "源") 节点.src = 值;
    else if (键 === "载入失败") 节点.addEventListener("error", 值);
    else if (键 === "data") Object.assign(节点.dataset, 值);
    else 节点.setAttribute(键, 值);
  }
  for (const 子 of 子们.flat(Infinity)) {
    if (子 === null || 子 === undefined || 子 === false) continue;
    节点.append(子);
  }
  return 节点;
}

const 类型顺序 = ["待发", "待办", "待装面板", "申请", "停下等审"];

const 按钮表 = {
  "待发.放行": { 字: "放行", 主: true },
  "待发.撤回": { 字: "撤回", 主: false },
  "待办.已处理": { 字: "已处理", 主: false },
  "申请.同意": { 字: "同意", 主: true },
  "申请.拒绝": { 字: "拒绝", 主: false },
  "检查面板": { 字: "检查", 主: true },
  "划掉": { 字: "划掉", 主: false },
  "聊一聊": { 字: "聊一聊", 主: false },
};

const 样式 = `
  .要-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(7px * var(--疏密)); }
  .要-提示 { flex: 0 0 auto; min-height: 1.2em; color: var(--字-淡); font-size: calc(var(--字号) * 0.8); }
  .要-提示.要-坏 { color: var(--坏); }
  .要-列表 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
  .要-行 { display: flex; gap: calc(9px * var(--疏密)); align-items: flex-start; padding: calc(8px * var(--疏密)) 0; border-bottom: 1px solid color-mix(in srgb, var(--线) 60%, transparent); min-width: 0; cursor: pointer; }
  .要-行:last-child { border-bottom: 0; }
  .要-行:hover { background: color-mix(in srgb, var(--强调) 5%, transparent); }
  .要-签 { flex: 0 0 auto; border-radius: 999px; background: var(--标签底); color: var(--字-淡); padding: 1px 7px; font-size: calc(var(--字号) * 0.74); height: fit-content; }
  .要-行主 { flex: 1 1 auto; min-width: 0; }
  .要-题 { font-weight: var(--标题字重); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .要-说 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .要-动作 { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
  .要-按钮 { border: 1px solid var(--线); border-radius: var(--按钮圆角); background: transparent; color: var(--字); padding: 2px 8px; font-size: calc(var(--字号) * 0.78); }
  .要-按钮:hover { background: var(--标签底); }
  .要-主 { background: var(--强调); border-color: transparent; color: var(--强调字); }
  .要-主:hover { background: var(--强调); filter: brightness(1.04); }
  .要-空 { color: var(--字-更淡); padding: 8px 0; }
  .要-错误 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .要-详细 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(9px * var(--疏密)); }
  .要-截图 { margin: 0; display: flex; flex-direction: column; gap: 4px; }
  .要-截图 figcaption { color: var(--字-淡); font-size: calc(var(--字号) * 0.85); }
  .要-截图 img { max-width: 100%; border-radius: 6px; border: 1px solid var(--线); }
  .要-详细头 { display: flex; align-items: baseline; gap: 8px; }
  .要-详细题 { font-weight: var(--标题字重); font-size: calc(var(--字号) * 1.06); min-width: 0; }
  .要-字段 { display: grid; grid-template-columns: minmax(58px, auto) 1fr; gap: 4px 12px; align-items: baseline; }
  .要-名 { color: var(--字-淡); font-size: calc(var(--字号) * 0.82); }
  .要-值 { min-width: 0; word-break: break-word; }
  .要-全文 { margin: 0; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: color-mix(in srgb, var(--标签底) 40%, transparent); padding: 9px 10px; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.6; }
  .要-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin: 8px 0 2px; }
  .要-预览 { color: var(--字-淡); font-size: calc(var(--字号) * 0.84); white-space: pre-wrap; word-break: break-word; }
  .要-面板表 { display: flex; flex-direction: column; gap: 3px; }
  .要-面板行 { display: flex; gap: 8px; font-size: calc(var(--字号) * 0.8); color: var(--字-淡); }
  .要-面板行 b { color: var(--字); font-weight: 500; }
  .要-截图 { max-width: 100%; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: var(--面板底); display: block; }
  .要-拒绝行 { display: flex; gap: 6px; align-items: center; }
  .要-输入 { flex: 1 1 auto; min-width: 0; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: var(--面板底); color: var(--字); padding: 5px 8px; }
  .要-底部 { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 6px; border-top: 1px solid var(--线); padding-top: 8px; }
  button:focus-visible, input:focus-visible, [role="button"]:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("要-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "要-样式";
  标签.textContent = 样式;
  document.head.append(标签);
}

function 去重标题(条) {
  if (!条) return "";
  if (条.类型 === "待发") {
    const 平台 = String(条.数据?.平台 ?? "").trim();
    const 给谁 = String(条.数据?.发给谁 ?? "").trim();
    if (平台 || 给谁) return `${平台 || "没写平台"}　${给谁 || "没写发给谁"}`;
    return String(条.标题 ?? "").replace(/^待发：\s*/, "").replace(/\s*→\s*/g, "　").trim();
  }
  if (条.类型 === "申请") {
    const 板块 = String(条.数据?.板块 ?? "").trim();
    const 类型 = String(条.数据?.类型 ?? "").trim();
    const 面板 = String(条.数据?.面板 ?? "").trim();
    if (板块 || 类型) {
      return `${板块 || "没写板块"}　${类型 || "申请"}${面板 ? `「${面板}」` : ""}`;
    }
    return String(条.标题 ?? "").replace(/^申请：?\s*/, "").trim();
  }
  if (条.类型 === "待装面板") {
    const 名字 = String(条.数据?.名字 ?? "").trim();
    return 名字 ? `待装面板「${名字}」` : String(条.标题 ?? "").trim();
  }
  if (条.类型 === "待办") return String(条.数据?.内容 ?? 条.标题 ?? "").trim();
  if (条.类型 === "停下等审") return String(条.数据?.名字 ?? 条.标题 ?? "").trim();
  return String(条.标题 ?? "").trim();
}

function 属于板块(条, 板块) {
  if (!板块 || 板块 === "全部") return true;
  if (条?.类型 === "申请") return String(条.数据?.板块 ?? "") === 板块;
  if (条?.类型 === "待装面板") {
    const 来源 = String(条.数据?.来源 ?? "");
    if (来源.startsWith("板块:")) return 来源.slice("板块:".length).trim() === 板块;
    return true;
  }
  if (条?.类型 === "停下等审") {
    return String(条.数据?.名字 ?? 条.数据?.编号 ?? "").includes(板块);
  }
  return true;
}

function 造参数(条, 按钮, 原因 = "") {
  if (按钮 === "待发.放行" || 按钮 === "待发.撤回") {
    return { 文件: String(条.数据?.文件 ?? "") };
  }
  if (按钮 === "待办.已处理") {
    return { 编号: String(条.数据?.编号 ?? 条.编号 ?? "") };
  }
  if (按钮 === "申请.同意") {
    return { 编号: String(条.数据?.编号 ?? 条.编号 ?? "") };
  }
  if (按钮 === "申请.拒绝") {
    return { 编号: String(条.数据?.编号 ?? 条.编号 ?? ""), 原因: String(原因 ?? "").trim() };
  }
  if (按钮 === "检查面板") {
    return { 面板: String(条.数据?.名字 ?? "") };
  }
  if (按钮 === "划掉") {
    return { 编号: String(条.编号 ?? "") };
  }
  return {};
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 点开参数 = 当前.点开参数 ?? {};
  // 顶栏「要你处理」按钮是拿「详细」模式打开、但不带编号的。
  // 那种要画列表；以前判成详细又找不到单条，就显示「没有要你处理的，闲」，跟顶栏数字对不上。
  const 详细 = 当前.模式 === "详细" && Boolean(点开参数.编号);
  const 板块 = String(设置.板块 ?? "全部").trim() || "全部";
  let 条们 = [];
  let 取消们 = [];
  let 关了 = false;
  let 最近提示 = "";
  let 提示坏 = false;

  const 提示 = 建("div", { 类: "要-提示" });
  const 内容 = 建("div", { 类: "要-列表" });
  const 根 = 建("div", { 类: "要-根" }, 提示, 内容);
  正文.replaceChildren(根);

  function 画提示() {
    提示.className = `要-提示${提示坏 ? " 要-坏" : ""}`;
    提示.textContent = 最近提示;
  }

  function 设置提示(文字, 坏 = false) {
    最近提示 = String(文字 ?? "");
    提示坏 = 坏;
    画提示();
    if (最近提示) 工具.标题小字(最近提示);
  }

  async function 执行(条, 按钮, 原因 = "") {
    const 说明 = 按钮表[按钮];
    if (按钮 === "申请.拒绝" && !String(原因 ?? "").trim()) {
      设置提示("拒绝要写一句原因。", true);
      return false;
    }
    try {
      await 工具.点(按钮, 造参数(条, 按钮, 原因));
      设置提示(`已${说明?.字 ?? "处理"}。`);
      await 刷新();
      return true;
    } catch (错误) {
      设置提示(`没成：${错误?.message ?? 错误}`, true);
      return false;
    }
  }

  function 一条的文字(条) {
    const 题 = String(条.标题 ?? "").trim();
    const 说 = String(条.详情 ?? "").trim();
    return `${题}${说 && 说 !== "待办板里的事" ? `\n${说}` : ""}\n\n（上面是「要你处理」里的一条，${String(条.类型 ?? "")}）`;
  }

  function 画动作(条) {
    const 按钮们 = Array.isArray(条.按钮) ? [...条.按钮] : [];
    // 哪一类都补一个「聊一聊」：把这条带去对话框问 AI。
    if (!按钮们.includes("聊一聊")) 按钮们.push("聊一聊");
    return 建(
      "div",
      { 类: "要-动作" },
      ...按钮们.map((按钮) => {
        const 说明 = 按钮表[按钮] ?? { 字: 按钮, 主: false };
        return 建("button", {
          类: `要-按钮${说明.主 ? " 要-主" : ""}`,
          类型: "button",
          字: 说明.字,
          data: { 按钮, 编号: String(条.编号 ?? "") },
          击: (事件) => {
            事件?.stopPropagation?.();
            if (按钮 === "申请.拒绝") {
              工具.点开({ 编号: 条.编号, 拒绝: true });
              return;
            }
            if (按钮 === "聊一聊") {
              工具.聊一聊(一条的文字(条));
              return;
            }
            void 执行(条, 按钮);
          },
        });
      }),
    );
  }

  function 画一行(条) {
    return 建(
      "div",
      {
        类: "要-行",
        data: { 类型: String(条.类型 ?? ""), 编号: String(条.编号 ?? "") },
        role: "button",
        tabindex: "0",
        击: () => 工具.点开({ 编号: 条.编号 }),
        键: (事件) => {
          if (事件?.key === "Enter" || 事件?.key === " ") {
            事件.preventDefault?.();
            工具.点开({ 编号: 条.编号 });
          }
        },
      },
      建("span", { 类: "要-签", 字: String(条.类型 ?? "") }),
      建(
        "div",
        { 类: "要-行主" },
        建("div", { 类: "要-题", 字: 去重标题(条) }),
        建("div", { 类: "要-说", 字: String(条.详情 ?? "").replace(/\s+/g, " ").trim() }),
      ),
      画动作(条),
    );
  }

  function 排序(条们) {
    return [...条们].sort((甲, 乙) => {
      const 甲序 = 类型顺序.indexOf(String(甲.类型 ?? ""));
      const 乙序 = 类型顺序.indexOf(String(乙.类型 ?? ""));
      return (甲序 < 0 ? 99 : 甲序) - (乙序 < 0 ? 99 : 乙序);
    });
  }

  // 详情页编号对不上时，用它按标题兜底。
  const 记着的条们 = new Map();

  function 画列表() {
    if (条们.length === 0) {
      内容.className = "要-列表";
      内容.replaceChildren(建("div", { 类: "要-空", 字: "没有要你处理的，闲。" }));
      return;
    }
    内容.className = "要-列表";
    记着的条们.clear();
    for (const 条 of 条们) 记着的条们.set(String(条.编号 ?? ""), { 标题: String(条.标题 ?? "") });
    内容.replaceChildren(...排序(条们).map(画一行));
  }

  function 画字段(名, 值) {
    return 建(
      "div",
      { 类: "要-字段" },
      建("span", { 类: "要-名", 字: 名 }),
      建("span", { 类: "要-值", 字: String(值 ?? "") || "（没写）" }),
    );
  }

  function 画申请预览(条) {
    const 数据 = 条.数据 ?? {};
    const 块们 = [];
    if (数据.预览) {
      块们.push(建("div", { 类: "要-小标题", 字: "预览" }));
      块们.push(建("div", { 类: "要-预览", 字: String(数据.预览) }));
    }
    if (数据.预览截图) {
      块们.push(建("div", { 类: "要-小标题", 字: "面板预览" }));
      块们.push(
        建("img", {
           类: "要-截图",
           源: String(数据.预览截图),
           标: `待装面板 ${String(数据.面板 ?? "")} 的预览`,
           载入失败: () => {
              块们.push(建("div", { 类: "要-预览", 字: "预览图显示不出来，看下面的说明。" }));
            },
         }),
      );
    } else if (String(数据.类型 ?? "") === "装面板" && 数据.预览截图说明) {
      块们.push(建("div", { 类: "要-小标题", 字: "面板预览" }));
      块们.push(建("div", { 类: "要-预览", 字: String(数据.预览截图说明) }));
    }
    const 面板们 = Array.isArray(数据.页面?.面板) ? 数据.页面.面板 : [];
    if (面板们.length > 0) {
      块们.push(建("div", { 类: "要-小标题", 字: `新页面有 ${面板们.length} 块面板` }));
      块们.push(
        建(
           "div",
          { 类: "要-面板表" },
          ...面板们.map((面板) =>
            建(
               "div",
              { 类: "要-面板行" },
              建("b", { 字: String(面板.标题 ?? 面板.类型 ?? "面板") }),
              建("span", { 字: String(面板.类型 ?? "") }),
              建("span", { 字: Array.isArray(面板.位置) ? 面板.位置.join("，") : "" }),
            ),
          ),
        ),
      );
    }
    if (块们.length === 0) 块们.push(建("div", { 类: "要-预览", 字: "这条申请没带预览。" }));
    return 块们;
  }

  function 画详细(条) {
    const 块们 = [
      建(
        "div",
        { 类: "要-详细头" },
        建("span", { 类: "要-签", 字: String(条.类型 ?? "") }),
        建("span", { 类: "要-详细题", 字: 去重标题(条) }),
      ),
    ];

    if (条.类型 === "待发") {
      const 数据 = 条.数据 ?? {};
      块们.push(画字段("平台", 数据.平台));
      块们.push(画字段("发给谁", 数据.发给谁));
      块们.push(画字段("时间", 数据.时间));
      块们.push(建("div", { 类: "要-小标题", 字: "完整内容" }));
      块们.push(建("pre", { 类: "要-全文", 字: String(数据.内容 ?? 条.详情 ?? "") }));
    } else if (条.类型 === "待办") {
      const 数据 = 条.数据 ?? {};
      块们.push(画字段("在哪", `待办板第 ${数据.行 ?? "?"} 行`));
      块们.push(建("div", { 类: "要-小标题", 字: "这一条" }));
      块们.push(建("pre", { 类: "要-全文", 字: String(数据.内容 ?? 条.标题 ?? "") }));
    } else if (条.类型 === "申请") {
      const 数据 = 条.数据 ?? {};
      块们.push(画字段("板块", 数据.板块));
      块们.push(画字段("申请", 数据.类型));
      块们.push(画字段("时间", 数据.时间));
      块们.push(画字段("理由", 数据.理由));
      块们.push(...画申请预览(条));
    } else if (条.类型 === "待装面板") {
      const 数据 = 条.数据 ?? {};
      块们.push(画字段("面板", 数据.名字));
      块们.push(画字段("来源", 数据.来源));
      块们.push(画字段("放在哪", 数据.目录));
      块们.push(画字段("状态", 数据.状态));
      块们.push(建("div", { 类: "要-小标题", 字: "说明" }));
      块们.push(建("pre", { 类: "要-全文", 字: String(数据.说明 ?? 条.详情 ?? "还没写说明") }));
      块们.push(建("div", { 类: "要-预览", 字: "点「检查」后，程序会查说明、按钮、网址和假数据；合格才进同意 / 拒绝。" }));
    } else if (条.类型 === "停下等审") {
      const 数据 = 条.数据 ?? {};
      块们.push(画字段("为什么停", 数据.原因 || 条.详情));
      块们.push(画字段("副本", 数据.路径));
      const 截图们 = Array.isArray(数据.截图们) ? 数据.截图们 : [];
      for (const 图 of 截图们) {
        const 图框 = 建("figure", { 类: "要-截图" }, 建("figcaption", { 字: 图.split("/").pop() }));
        块们.push(图框);
        工具
          .读(`/等审截图?名字=${encodeURIComponent(数据.名字)}&图=${encodeURIComponent(图)}`)
          .then((结果) => {
            if (!结果?.数据网址) return;
            const 图片 = document.createElement("img");
            图片.src = 结果.数据网址;
            图片.alt = 图;
            图框.append(图片);
          })
          .catch(() => {});
      }
    } else {
      块们.push(建("pre", { 类: "要-全文", 字: String(条.详情 ?? 条.标题 ?? "") }));
    }

    const 要拒绝 = 条.类型 === "申请" && (点开参数.拒绝 === true || 条.按钮?.includes("申请.拒绝"));
    if (要拒绝 && 条.按钮?.includes("申请.拒绝")) {
      const 原因输入 = 建("input", {
        类: "要-输入",
        类型: "text",
        提示: "写一句拒绝原因",
        data: { 输入: "拒绝原因" },
      });
      const 确认 = 建("button", {
        类: "要-按钮",
        类型: "button",
        字: "拒绝",
        data: { 按钮: "申请.拒绝", 编号: String(条.编号 ?? "") },
        击: () => void 执行(条, "申请.拒绝", 原因输入.value),
      });
      块们.push(建("div", { 类: "要-小标题", 字: "不同意就写一句原因" }));
      块们.push(建("div", { 类: "要-拒绝行" }, 原因输入, 确认));
    }

    const 按钮们 = (Array.isArray(条.按钮) ? 条.按钮 : []).filter(
      (按钮) => !(要拒绝 && 按钮 === "申请.拒绝"),
    );
    块们.push(
      建(
        "div",
        { 类: "要-底部" },
        ...按钮们.map((按钮) => {
          const 说明 = 按钮表[按钮] ?? { 字: 按钮, 主: false };
          return 建("button", {
            类: `要-按钮${说明.主 ? " 要-主" : ""}`,
            类型: "button",
            字: 说明.字,
            data: { 按钮 },
            击: () => void 执行(条, 按钮),
          });
        }),
      ),
    );

    return 建("div", { 类: "要-详细" }, ...块们);
  }

  async function 刷新() {
    if (关了) return;
    try {
      const 数据 = await 工具.读("/要你处理");
      if (关了) return;
      条们 = (Array.isArray(数据) ? 数据 : []).filter((条) => 属于板块(条, 板块));
      const 选中编号 = 详细 ? 点开参数.编号 : null;
      let 选中 = 选中编号 ? 条们.find((条) => String(条.编号) === String(选中编号)) : null;
      // 编号对不上时按标题再找一次（待办的编号是内容哈希，内容改一个字就变）。
      if (!选中 && 选中编号) {
        const 记着 = 记着的条们.get(String(选中编号));
        if (记着?.标题) 选中 = 条们.find((条) => String(条.标题) === String(记着.标题)) ?? null;
      }
      if (详细) {
        内容.className = "要-详细";
        内容.replaceChildren(
          选中
            ? 画详细(选中)
            : 建("div", { 类: "要-空", 字: 选中编号 ? "这一条已经不在了：可能刚被处理过，或者待办板改过一行。关掉重开看最新的。" : "没有要你处理的，闲。" }),
        );
      } else {
        画列表();
      }
      工具.标题小字(`${条们.length} 件，${条们.length ? "等你" : "闲"}`);
    } catch (错误) {
      内容.className = "要-列表";
      内容.replaceChildren(建("div", { 类: "要-错误", 字: `读不到：${错误?.message ?? 错误}` }));
      工具.标题小字("读不到");
    }
  }

  画提示();
  await 刷新();
  取消们 = ["新的申请", "待发变了", "待办变了", "待装面板变了", "等审变了"].map((事件) =>
    工具.订阅(事件, () => void 刷新()),
  );

  return () => {
    关了 = true;
    for (const 取消 of 取消们) {
      if (typeof 取消 === "function") 取消();
    }
  };
}
