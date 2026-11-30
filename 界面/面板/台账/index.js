// 台账：我欠谁、谁欠我。点开一笔看它的来往记录。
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
  .台-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(6px * var(--疏密)); }
  .台-滚动 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
  .台-板块 { margin-bottom: calc(10px * var(--疏密)); }
  .台-板块:last-child { margin-bottom: 0; }
  .台-板块名 { font-weight: var(--标题字重); color: var(--字); padding-bottom: 3px; border-bottom: 1px solid var(--线); }
  .台-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); margin: 8px 0 2px; }
  .台-债 { display: flex; gap: calc(10px * var(--疏密)); align-items: baseline; width: 100%; text-align: left; border: 0; border-bottom: 1px solid color-mix(in srgb, var(--线) 55%, transparent); background: transparent; color: var(--字); padding: calc(7px * var(--疏密)) 0; min-width: 0; }
  .台-债:last-child { border-bottom: 0; }
  .台-债:hover { background: color-mix(in srgb, var(--强调) 5%, transparent); }
  .台-谁 { flex: 0 1 auto; max-width: 42%; font-weight: var(--标题字重); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .台-签 { flex: 0 0 auto; border-radius: 999px; background: var(--标签底); color: var(--字-淡); padding: 0 6px; font-size: calc(var(--字号) * 0.72); }
  .台-说 { flex: 1 1 auto; min-width: 0; color: var(--字-更淡); font-size: calc(var(--字号) * 0.82); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .台-时 { flex: 0 0 auto; color: var(--字-更淡); font-family: var(--等宽); font-size: calc(var(--字号) * 0.74); }
  .台-空 { color: var(--字-更淡); padding: 6px 0; }
  .台-错误 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .台-详细 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(8px * var(--疏密)); }
  .台-详细头 { display: flex; gap: 8px; align-items: baseline; }
  .台-详细题 { font-weight: var(--标题字重); font-size: calc(var(--字号) * 1.05); }
  .台-字段 { display: grid; grid-template-columns: minmax(58px, auto) 1fr; gap: 3px 12px; align-items: baseline; }
  .台-名 { color: var(--字-淡); font-size: calc(var(--字号) * 0.8); }
  .台-值 { min-width: 0; word-break: break-word; }
  .台-全文 { margin: 0; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: color-mix(in srgb, var(--标签底) 38%, transparent); padding: 9px 10px; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.6; }
  .台-步骤 { display: flex; flex-direction: column; gap: 3px; }
  .台-步 { display: grid; grid-template-columns: 72px 44px 1fr; gap: 6px; align-items: baseline; font-size: calc(var(--字号) * 0.82); }
  .台-步时 { color: var(--字-更淡); font-family: var(--等宽); }
  .台-步动 { color: var(--字); }
  .台-步原 { color: var(--字-淡); min-width: 0; word-break: break-word; }
  .台-回执 { border-left: 2px solid var(--强调); padding: 3px 9px; color: var(--字-淡); white-space: pre-wrap; word-break: break-word; }
  .台-回执头 { color: var(--字); font-size: calc(var(--字号) * 0.84); margin-bottom: 2px; }
  .台-无 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.84); }
  .台-小标题 + .台-空 { margin-top: 0; }
  button:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("台-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "台-样式";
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

function 多久(值) {
  if (!值) return "";
  const 日期 = new Date(值);
  if (Number.isNaN(日期.getTime())) return "";
  const 毫秒 = Math.max(0, Date.now() - 日期.getTime());
  const 分 = Math.floor(毫秒 / 60000);
  if (分 < 1) return "刚刚";
  if (分 < 60) return `${分} 分钟`;
  const 时 = Math.floor(分 / 60);
  if (时 < 24) return `${时} 小时`;
  return `${Math.floor(时 / 24)} 天`;
}

function 解析行们(文本) {
  const 结果 = [];
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
    if (!行.trim()) continue;
    try {
      const 条 = JSON.parse(行);
      if (条 && typeof 条 === "object" && !Array.isArray(条)) 结果.push(条);
    } catch {
      // 坏行跳过。
    }
  }
  return 结果;
}

function 按时间升序(行们) {
  return [...行们].sort((甲, 乙) => String(甲.时间 ?? "").localeCompare(String(乙.时间 ?? "")));
}

function 算总数(台账, 板块) {
  const 编号们 = new Set();
  for (const 项 of 台账.板块 ?? []) {
    if (!(板块 === "全部" || 项.名字 === 板块)) continue;
    for (const 方向 of ["我欠谁", "谁欠我"]) {
      for (const 条 of 项[方向] ?? []) {
        编号们.add(String(条.消息编号 ?? 条.编号 ?? ""));
      }
    }
  }
  return 编号们.size;
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 详细 = 当前.模式 === "详细";
  const 板块 = String(设置.板块 ?? "全部").trim() || "全部";
  const 点开参数 = 当前.点开参数 ?? {};
  let 台账 = { 板块: [] };
  let 消息们 = [];
  let 原文行们 = [];
  let 取消 = null;
  let 关了 = false;

  const 内容 = 建("div", { 类: "台-滚动" });
  const 根 = 建("div", { 类: "台-根" }, 内容);
  正文.replaceChildren(根);

  function 对方(条, 方向) {
    return 方向 === "我欠谁" ? 条.谁 : 条.给谁;
  }

  function 画债(条, 方向, 名字) {
    return 建(
      "button",
      {
        类: "台-债",
        类型: "button",
        data: { 消息编号: String(条.消息编号 ?? 条.编号 ?? ""), 方向 },
        击: () =>
          工具.点开({
            消息编号: 条.消息编号 ?? 条.编号,
            方向,
            板块: 名字,
          }),
      },
      建("span", { 类: "台-谁", 字: `${对方(条, 方向) ?? "?"}` }),
      建("span", { 类: "台-签", 字: String(条.类型 ?? "") }),
      建("span", {
        类: "台-说",
        字: String(条.同一件事 ?? "").trim() || `等了 ${多久(条.时间)}`,
      }),
      建("span", { 类: "台-时", 字: 多久(条.时间) }),
    );
  }

  function 画一笔(条) {
    const 编号 = String(条.消息编号 ?? 条.编号 ?? "");
    return 建(
      "button",
      {
        类: "台-债",
        类型: "button",
        data: { 消息编号: 编号 },
        击: () => 工具.点开({ 消息编号: 编号 }),
      },
      建("span", { 类: "台-谁", 字: `${条.谁 ?? "?"} → ${条.给谁 ?? "?"}` }),
      建("span", { 类: "台-签", 字: String(条.类型 ?? "") }),
      建("span", {
        类: "台-说",
        字: String(条.同一件事 ?? "").trim() || "（没写事由）",
      }),
      建("span", { 类: "台-时", 字: 多久(条.时间) }),
    );
  }

  function 画板块(项) {
    const 我欠 = Array.isArray(项.我欠谁) ? 项.我欠谁 : [];
    const 谁欠 = Array.isArray(项.谁欠我) ? 项.谁欠我 : [];
    return 建(
      "div",
      { 类: "台-板块" },
      建("div", { 类: "台-板块名", 字: String(项.名字 ?? "") }),
      建("div", { 类: "台-小标题", 字: "我欠谁" }),
      我欠.length
        ? 建("div", {}, ...我欠.map((条) => 画债(条, "我欠谁", 项.名字)))
        : 建("div", { 类: "台-空", 字: "没有。" }),
      建("div", { 类: "台-小标题", 字: "谁欠我" }),
      谁欠.length
        ? 建("div", {}, ...谁欠.map((条) => 画债(条, "谁欠我", 项.名字)))
        : 建("div", { 类: "台-空", 字: "没有。" }),
    );
  }

  function 画列表() {
    if (板块 === "全部") {
      const 表 = new Map();
      for (const 项 of 台账.板块 ?? []) {
        for (const 方向 of ["我欠谁", "谁欠我"]) {
          for (const 条 of 项[方向] ?? []) {
            const 编号 = String(条.消息编号 ?? 条.编号 ?? "");
            if (编号 && !表.has(编号)) 表.set(编号, 条);
          }
        }
      }
      const 全部条 = [...表.values()].sort((甲, 乙) =>
        String(乙.时间 ?? "").localeCompare(String(甲.时间 ?? "")),
      );
      if (全部条.length === 0) {
        内容.className = "台-滚动";
        内容.replaceChildren(建("div", { 类: "台-空", 字: "没有欠账，闲。" }));
        return;
      }
      内容.className = "台-滚动";
      内容.replaceChildren(...全部条.map(画一笔));
      return;
    }

    const 板块们 = (台账.板块 ?? []).filter(
      (项) =>
        (板块 === "全部" || 项.名字 === 板块) &&
        ((项.我欠谁?.length ?? 0) > 0 || (项.谁欠我?.length ?? 0) > 0),
    );
    if (板块们.length === 0) {
      内容.className = "台-滚动";
      内容.replaceChildren(建("div", { 类: "台-空", 字: "没有欠账，闲。" }));
      return;
    }
    内容.className = "台-滚动";
    内容.replaceChildren(...板块们.map(画板块));
  }

  function 找一笔(编号) {
    for (const 项 of 台账.板块 ?? []) {
      for (const 方向 of ["我欠谁", "谁欠我"]) {
        const 条 = (项[方向] ?? []).find(
          (债) => String(债.消息编号 ?? 债.编号) === String(编号),
        );
        if (条) return { 条, 方向, 名字: 项.名字 };
      }
    }
    return null;
  }

  function 画步骤(编号) {
    const 步骤 = 按时间升序(原文行们.filter((行) => String(行.编号 ?? "") === String(编号)));
    if (步骤.length === 0) return [建("div", { 类: "台-无", 字: "台账里还没有这条的记录。" })];
    return [
      建(
        "div",
        { 类: "台-步骤" },
        ...步骤.map((行) =>
          建(
            "div",
            { 类: "台-步" },
            建("span", { 类: "台-步时", 字: 短时间(行.时间, true) }),
            建("span", { 类: "台-步动", 字: String(行.动作 ?? "") }),
            建("span", { 类: "台-步原", 字: String(行.原因 ?? 行.同一件事 ?? "") }),
          ),
        ),
      ),
    ];
  }

  function 画回执(编号) {
    const 回执们 = 按时间升序(消息们.filter((条) => String(条.回的是 ?? "") === String(编号)));
    if (回执们.length === 0) return [建("div", { 类: "台-无", 字: "还没有回执。" })];
    return 回执们.map((条) =>
      建(
        "div",
        { 类: "台-回执" },
        建("div", { 类: "台-回执头", 字: `${条.谁 ?? "?"} 回，${短时间(条.时间)}` }),
        建("div", { 字: String(条.正文 ?? "") || "（没有正文）" }),
      ),
    );
  }

  function 画详细(选中) {
    const { 条, 方向, 名字 } = 选中;
    const 编号 = String(条.消息编号 ?? 条.编号 ?? "");
    const 消息 = 消息们.find((项) => String(项.编号) === 编号);
    return 建(
      "div",
      { 类: "台-详细" },
      建(
        "div",
        { 类: "台-详细头" },
        建("span", { 类: "台-签", 字: String(条.类型 ?? "") }),
        建("span", { 类: "台-详细题", 字: `${对方(条, 方向) ?? "?"}　${方向}` }),
      ),
      建(
        "div",
        { 类: "台-字段" },
        建("span", { 类: "台-名", 字: "板块" }),
        建("span", { 类: "台-值", 字: String(名字 ?? "") }),
        建("span", { 类: "台-名", 字: "同一件事" }),
        建("span", { 类: "台-值", 字: String(条.同一件事 ?? "") || "（没写）" }),
        建("span", { 类: "台-名", 字: "时间" }),
        建("span", { 类: "台-值", 字: String(条.时间 ?? "") || "（没写）" }),
        建("span", { 类: "台-名", 字: "等了" }),
        建("span", { 类: "台-值", 字: 多久(条.时间) || "不知道" }),
        建("span", { 类: "台-名", 字: "最后动作" }),
        建("span", { 类: "台-值", 字: String(条.最后动作 ?? "发出") }),
      ),
      建("div", { 类: "台-小标题", 字: "派单原文" }),
      建("pre", { 类: "台-全文", 字: String(消息?.正文 ?? "") || "消息正文不在最近 200 条里。" }),
      建("div", { 类: "台-小标题", 字: "台账里的每一步" }),
      ...画步骤(编号),
      建("div", { 类: "台-小标题", 字: "回执" }),
      ...画回执(编号),
    );
  }

  async function 刷新() {
    if (关了) return;
    try {
      const [台账数据, 消息数据, 文件] = await Promise.all([
        工具.读("/台账"),
        工具.读("/消息?条数=200"),
        工具.读("/文件?路径=共享/台账/消息.jsonl").catch(() => ({ 内容: "" })),
      ]);
      if (关了) return;
      台账 = 台账数据 && typeof 台账数据 === "object" ? 台账数据 : { 板块: [] };
      消息们 = Array.isArray(消息数据) ? 消息数据 : [];
      原文行们 = 解析行们(文件?.内容 ?? "");
      const 数 = 算总数(台账, 板块);
      if (详细) {
        内容.className = "台-详细";
        const 选中编号 = String(点开参数.消息编号 ?? "");
        const 选中 = 选中编号 ? 找一笔(选中编号) : null;
        内容.replaceChildren(
          选中
            ? 画详细(选中)
            : 建("div", { 类: "台-空", 字: 选中编号 ? "这笔账已经销了。" : "没有欠账，闲。" }),
        );
      } else {
        画列表();
      }
      工具.标题小字(`${数} 笔没销账`);
    } catch (错误) {
      内容.className = "台-滚动";
      内容.replaceChildren(建("div", { 类: "台-错误", 字: `读不到：${错误?.message ?? 错误}` }));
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
