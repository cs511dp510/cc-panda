// 消息流：板块之间最近的派单、回执、商量、纠正，按时间。点开看全文、每一步和回执。
// 只读；颜色、字号、间距全走主题变量。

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
    else if (键 === "data") Object.assign(节点.dataset, 值);
    else 节点.setAttribute(键, 值);
  }
  for (const 子 of 子们.flat(Infinity)) {
    if (子 === null || 子 === undefined || 子 === false) continue;
    节点.append(子);
  }
  return 节点;
}

const 样式 = `
  .消-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(6px * var(--疏密)); }
  .消-列表 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
  .消-行 { display: flex; gap: calc(9px * var(--疏密)); align-items: flex-start; width: 100%; text-align: left; border: 0; border-bottom: 1px solid color-mix(in srgb, var(--线) 60%, transparent); background: transparent; color: var(--字); padding: calc(8px * var(--疏密)) 0; min-width: 0; }
  .消-行:last-child { border-bottom: 0; }
  .消-行:hover { background: color-mix(in srgb, var(--强调) 5%, transparent); }
  .消-时 { flex: 0 0 auto; color: var(--字-更淡); font-family: var(--等宽); font-size: calc(var(--字号) * 0.76); padding-top: 2px; }
  .消-主 { flex: 1 1 auto; min-width: 0; }
  .消-头 { display: flex; gap: 6px; align-items: baseline; min-width: 0; }
  .消-人 { font-weight: var(--标题字重); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .消-签 { flex: 0 0 auto; border-radius: 999px; background: var(--标签底); color: var(--字-淡); padding: 0 6px; font-size: calc(var(--字号) * 0.72); }
  .消-签.坏 { color: var(--坏); background: color-mix(in srgb, var(--坏) 10%, transparent); }
  .消-签.好 { color: var(--好); background: color-mix(in srgb, var(--好) 10%, transparent); }
  .消-说 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .消-空 { color: var(--字-更淡); padding: 8px 0; }
  .消-错误 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .消-详细 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(8px * var(--疏密)); }
  .消-详细头 { display: flex; gap: 8px; align-items: baseline; }
  .消-详细题 { font-weight: var(--标题字重); font-size: calc(var(--字号) * 1.05); }
  .消-字段 { display: grid; grid-template-columns: minmax(58px, auto) 1fr; gap: 3px 12px; align-items: baseline; }
  .消-名 { color: var(--字-淡); font-size: calc(var(--字号) * 0.8); }
  .消-值 { min-width: 0; word-break: break-word; }
  .消-全文 { margin: 0; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: color-mix(in srgb, var(--标签底) 38%, transparent); padding: 9px 10px; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.6; }
  .消-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin: 6px 0 2px; }
  .消-步骤 { display: flex; flex-direction: column; gap: 3px; }
  .消-步 { display: grid; grid-template-columns: 72px 44px 1fr; gap: 6px; align-items: baseline; font-size: calc(var(--字号) * 0.82); }
  .消-步时 { color: var(--字-更淡); font-family: var(--等宽); }
  .消-步动 { color: var(--字); }
  .消-步原 { color: var(--字-淡); min-width: 0; word-break: break-word; }
  .消-回执 { border-left: 2px solid var(--强调); padding: 3px 9px; color: var(--字-淡); white-space: pre-wrap; word-break: break-word; }
  .消-回执头 { color: var(--字); font-size: calc(var(--字号) * 0.84); margin-bottom: 2px; }
  .消-无 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.84); }
  button:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("消-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "消-样式";
  标签.textContent = 样式;
  document.head.append(标签);
}

function 短时间(值, 带秒 = false) {
  if (!值) return "";
  const 日期 = new Date(值);
  if (Number.isNaN(日期.getTime())) return String(值);
  const 补 = (数) => String(数).padStart(2, "0");
  const 时 = `${补(日期.getHours())}:${补(日期.getMinutes())}`;
  return 带秒 ? `${时}:${补(日期.getSeconds())}` : 时;
}

function 解析行们(文本) {
  const 结果 = [];
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (条 && typeof 条 === "object" && !Array.isArray(条)) 结果.push(条);
    } catch {
      // 坏行跳过，不因为一行坏掉整个面板。
    }
  }
  return 结果;
}

function 按时间升序(行们) {
  return [...行们].sort((甲, 乙) => String(甲.时间 ?? "").localeCompare(String(乙.时间 ?? "")));
}

function 类型类(类型) {
  if (类型 === "回执") return "好";
  if (类型 === "纠正" || 类型 === "催回执") return "坏";
  return "";
}

function 画一行(条, 工具) {
  return 建(
    "button",
    {
      类: "消-行",
      类型: "button",
      data: { 编号: String(条.编号 ?? "") },
      击: () => 工具.点开({ 编号: 条.编号 }),
    },
    建("span", { 类: "消-时", 字: 短时间(条.时间) }),
    建(
      "span",
      { 类: "消-主" },
      建(
        "span",
        { 类: "消-头" },
        建("span", { 类: "消-人", 字: `${条.谁 ?? "?"} → ${条.给谁 ?? "?"}` }),
        建("span", { 类: `消-签 ${类型类(条.类型)}`, 字: String(条.类型 ?? "") }),
      ),
      建("span", { 类: "消-说", 字: String(条.正文 ?? "").replace(/\s+/g, " ").trim() || "（没有正文）" }),
    ),
  );
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 详细 = 当前.模式 === "详细";
  const 板块 = String(设置.板块 ?? "全部").trim() || "全部";
  const 点开参数 = 当前.点开参数 ?? {};
  let 消息们 = [];
  let 原文行们 = [];
  let 取消 = null;
  let 关了 = false;

  const 内容 = 建("div", { 类: "消-列表" });
  const 根 = 建("div", { 类: "消-根" }, 内容);
  正文.replaceChildren(根);

  function 属于板块(条) {
    if (板块 === "全部") return true;
    return String(条.谁 ?? "") === 板块 || String(条.给谁 ?? "") === 板块;
  }

  function 画列表() {
    const 显示 = 按时间升序(消息们.filter(属于板块)).reverse();
    if (显示.length === 0) {
      内容.className = "消-列表";
      内容.replaceChildren(建("div", { 类: "消-空", 字: "还没有消息。" }));
      return;
    }
    内容.className = "消-列表";
    内容.replaceChildren(...显示.map((条) => 画一行(条, 工具)));
  }

  function 画步骤(编号) {
    const 步骤 = 按时间升序(原文行们.filter((行) => String(行.编号 ?? "") === String(编号)));
    if (步骤.length === 0) {
      return [建("div", { 类: "消-无", 字: "台账里还没有这条的记录。" })];
    }
    return [
      建(
        "div",
        { 类: "消-步骤" },
        ...步骤.map((行) =>
          建(
            "div",
            { 类: "消-步" },
            建("span", { 类: "消-步时", 字: 短时间(行.时间, true) }),
            建("span", { 类: "消-步动", 字: String(行.动作 ?? "") }),
            建("span", { 类: "消-步原", 字: String(行.原因 ?? 行.同一件事 ?? "") }),
          ),
        ),
      ),
    ];
  }

  function 画回执(编号) {
    const 回执们 = 按时间升序(消息们.filter((条) => String(条.回的是 ?? "") === String(编号)));
    if (回执们.length === 0) {
      return [建("div", { 类: "消-无", 字: "还没有回执。" })];
    }
    return 回执们.map((条) =>
      建(
        "div",
        { 类: "消-回执" },
        建("div", { 类: "消-回执头", 字: `${条.谁 ?? "?"} 回，${短时间(条.时间)}` }),
        建("div", { 字: String(条.正文 ?? "") || "（没有正文）" }),
      ),
    );
  }

  function 画详细(条) {
    const 块们 = [
      建(
        "div",
        { 类: "消-详细头" },
        建("span", { 类: `消-签 ${类型类(条.类型)}`, 字: String(条.类型 ?? "") }),
        建("span", { 类: "消-详细题", 字: `${条.谁 ?? "?"} → ${条.给谁 ?? "?"}` }),
      ),
      建(
        "div",
        { 类: "消-字段" },
        建("span", { 类: "消-名", 字: "时间" }),
        建("span", { 类: "消-值", 字: String(条.时间 ?? "") || "（没写）" }),
        建("span", { 类: "消-名", 字: "同一件事" }),
        建("span", { 类: "消-值", 字: String(条.同一件事 ?? "") || "（没写）" }),
        建("span", { 类: "消-名", 字: "要回执" }),
        建("span", { 类: "消-值", 字: 条.要回执 ? "要" : "不用" }),
        建("span", { 类: "消-名", 字: "状态" }),
        建("span", { 类: "消-值", 字: String(条.状态 ?? "发出") }),
      ),
      建("div", { 类: "消-小标题", 字: "正文" }),
      建("pre", { 类: "消-全文", 字: String(条.正文 ?? "") || "（没有正文）" }),
      建("div", { 类: "消-小标题", 字: "台账里的每一步" }),
      ...画步骤(条.编号),
      建("div", { 类: "消-小标题", 字: "回执" }),
      ...画回执(条.编号),
    ];
    return 建("div", { 类: "消-详细" }, ...块们);
  }

  async function 刷新() {
    if (关了) return;
    try {
      const [列表, 文件] = await Promise.all([
        工具.读("/消息?条数=50"),
        工具.读("/文件?路径=共享/台账/消息.jsonl").catch(() => ({ 内容: "" })),
      ]);
      if (关了) return;
      消息们 = Array.isArray(列表) ? 列表 : [];
      原文行们 = 解析行们(文件?.内容 ?? "");
      const 选中编号 = 详细 ? 点开参数.编号 : null;
      const 选中 = 选中编号 ? 消息们.find((条) => String(条.编号) === String(选中编号)) : null;
      if (详细) {
        内容.className = "消-详细";
        内容.replaceChildren(
          选中
            ? 画详细(选中)
            : 建("div", { 类: "消-空", 字: 选中编号 ? "这条消息不在了。" : "还没有消息。" }),
        );
      } else {
        画列表();
      }
      const 最新 = 按时间升序(消息们.filter(属于板块)).at(-1);
      工具.标题小字(
        `${板块}，最近 ${消息们.filter(属于板块).length} 条${最新?.时间 ? `，${短时间(最新.时间)}` : ""}`,
      );
    } catch (错误) {
      内容.className = "消-列表";
      内容.replaceChildren(建("div", { 类: "消-错误", 字: `读不到：${错误?.message ?? 错误}` }));
      工具.标题小字("读不到");
    }
  }

  await 刷新();
  取消 = 工具.订阅("新消息进台账", () => void 刷新());

  return () => {
    关了 = true;
    if (typeof 取消 === "function") 取消();
  };
}
