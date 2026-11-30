// 交接：这个板块的 §〇 当前交接。格子里看摘要，点开看整份私有记忆。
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
  .交-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(8px * var(--疏密)); }
  .交-滚动 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
  .交-行 { display: grid; grid-template-columns: minmax(64px, auto) 1fr; gap: 4px 12px; padding: 7px 0; border-bottom: 1px solid color-mix(in srgb, var(--线) 62%, transparent); align-items: baseline; }
  .交-行:last-child { border-bottom: 0; }
  .交-名 { color: var(--字-淡); font-size: calc(var(--字号) * 0.86); }
  .交-值 { min-width: 0; word-break: break-word; }
  .交-段 { color: var(--字-淡); line-height: 1.6; margin: 4px 0; white-space: pre-wrap; word-break: break-word; }
  .交-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin: 10px 0 2px; }
  .交-空 { color: var(--字-更淡); padding: 6px 0; }
  .交-全文 { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.65; color: var(--字); }
  .交-说明 { flex: 0 0 auto; color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); border-top: 1px solid var(--线); padding-top: 6px; }
  .交-错 { color: var(--坏); padding: 8px 0; }
  button:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("交-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "交-样式";
  标签.textContent = 样式;
  document.head.append(标签);
}

function 找板块(列表, 名字) {
  const 干净 = String(名字 ?? "").trim();
  const 找到 = (Array.isArray(列表) ? 列表 : []).find(
    (项) => 项?.名字 === 干净 || 项?.文件夹 === 干净,
  );
  return 找到 ?? { 名字: 干净, 文件夹: 干净 };
}

function 解析节们(文本) {
  const 行们 = String(文本 ?? "").split(/\r?\n/);
  const 结果 = [];
  let 当前 = null;
  for (const 行 of 行们) {
    const 标题 = /^##\s+(.+?)\s*$/.exec(行);
    if (标题) {
      if (当前) 结果.push(当前);
      当前 = { 标题: 标题[1], 行们: [] };
      continue;
    }
    if (当前) 当前.行们.push(行);
  }
  if (当前) 结果.push(当前);
  return 结果;
}

function 找交接(节们) {
  return (
    节们.find((节) => /§〇|当前交接/.test(节.标题)) ??
    节们.find((节) => /交接/.test(节.标题)) ??
    null
  );
}

function 取时间(文本) {
  const 匹配 =
    /(?:上次交接|更新|时间)[:：]\s*([0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2})/.exec(
      String(文本 ?? ""),
    ) ??
    /(?:上次交接|更新|时间)[:：]\s*([0-9]{1,2}:[0-9]{2})/.exec(String(文本 ?? ""));
  if (匹配) return 匹配[1].replace("T", " ");
  const 日期 = /([0-9]{4}-[0-9]{2}-[0-9]{2})/.exec(String(文本 ?? ""));
  if (日期) return 日期[1];
  return "刚刚";
}

function 画节内容(节) {
  const 容器 = 建("div", { 类: "交-滚动" });
  const 行们 = (节?.行们 ?? []).filter((行) => 行.trim() !== "");
  if (行们.length === 0) {
    容器.append(建("div", { 类: "交-空", 字: "这一节还是空的。" }));
    return 容器;
  }
  const 普通行们 = [];
  const 刷普通 = () => {
    if (普通行们.length === 0) return;
    容器.append(建("div", { 类: "交-段", 字: 普通行们.join("\n").trim() }));
    普通行们.length = 0;
  };
  for (const 原文 of 行们) {
    const 行 = 原文.trim();
    const 小标题 = /^###\s+(.+)$/.exec(行);
    if (小标题) {
      刷普通();
      容器.append(建("div", { 类: "交-小标题", 字: 小标题[1] }));
      continue;
    }
    const 条 = /^[-*]\s*([^：:]+)[：:]\s*(.*)$/.exec(行);
    if (条) {
      刷普通();
      容器.append(
        建(
           "div",
           { 类: "交-行" },
          建("span", { 类: "交-名", 字: 条[1].trim() }),
          建("span", { 类: "交-值", 字: 条[2].trim() || "（没写）" }),
        ),
      );
      continue;
    }
    普通行们.push(行);
  }
  刷普通();
  return 容器;
}

function 画全文(文本) {
  return 建(
    "div",
    { 类: "交-滚动" },
    建("pre", { 类: "交-全文", 字: String(文本 ?? "").trim() || "这份记忆还是空的。" }),
  );
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 详细 = 当前.模式 === "详细";
  const 想要 = 设置.板块 && 设置.板块 !== "本页面" ? 设置.板块 : 当前.板块;
  const 根 = 建("div", { 类: "交-根" });
  正文.replaceChildren(根);
  let 取消 = null;
  let 关了 = false;

  async function 刷新() {
    if (关了) return;
    try {
      const 板块列表 = await 工具.读("/板块");
      const 板块 = 找板块(板块列表, 想要);
      const 文件 = await 工具.读(
        `/文件?路径=板块/${板块.文件夹}/记忆/私有记忆.md`,
      );
      const 文本 = String(文件?.内容 ?? "");
      const 节们 = 解析节们(文本);
      const 交接 = 找交接(节们);
      const 时间 = 取时间(交接 ? 交接.行们.join("\n") : 文本);

      工具.标题小字(`${板块.名字}，${时间}`);
      根.replaceChildren(
        详细 ? 画全文(文本) : 画节内容(交接),
        建("div", {
          类: "交-说明",
          字: 详细 ? "整份私有记忆，只读。" : "只读。点开看整份私有记忆。",
        }),
      );
    } catch (错误) {
      工具.标题小字("读不到");
      根.replaceChildren(
        建("div", { 类: "交-错", 字: `读不到交接：${错误?.message ?? 错误}` }),
        建("div", { 类: "交-说明", 字: "名字或路径可能不对，也可能这个板块还没有记忆文件。" }),
      );
    }
  }

  await 刷新();
  取消 = 工具.订阅("对话里新的一句", () => void 刷新());

  return () => {
    关了 = true;
    if (取消) 取消();
  };
}
