// 记忆查看：设置里指定的板块和节，只读。点开看整份私有记忆。
// 颜色、字号、间距全走主题变量。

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
  .记-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(7px * var(--疏密)); }
  .记-滚动 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
  .记-节名 { color: var(--字-淡); font-size: calc(var(--字号) * 0.8); padding-bottom: 4px; border-bottom: 1px solid var(--线); margin-bottom: 6px; }
  .记-全文 { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.65; color: var(--字); }
  .记-空 { color: var(--字-更淡); padding: 6px 0; }
  .记-错误 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .记-说明 { flex: 0 0 auto; color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); border-top: 1px solid var(--线); padding-top: 5px; }
  .记-节们 { display: flex; flex-wrap: wrap; gap: 4px; }
  .记-节签 { color: var(--字-淡); border: 1px solid var(--线); border-radius: 999px; padding: 0 7px; font-size: calc(var(--字号) * 0.76); }
  button:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("记-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "记-样式";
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
  const 结果 = [];
  let 当前 = null;
  for (const 行 of String(文本 ?? "").split(/\r?\n/)) {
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

function 干净(文本) {
  return String(文本 ?? "")
    .replace(/\s+/g, "")
    .replace(/[：:]/g, "");
}

function 找节(节们, 想要) {
  const 要 = 干净(想要);
  if (!要 || 要 === "全文") return null;
  return 节们.find((节) => {
    const 标题 = 干净(节.标题);
    return 标题.includes(要) || 要.includes(标题);
  });
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 详细 = 当前.模式 === "详细";
  const 想要板块 = 设置.板块 && 设置.板块 !== "本页面" ? 设置.板块 : 当前.板块;
  const 想要节 = String(设置.节 ?? "§〇 当前交接").trim() || "§〇 当前交接";
  let 取消 = null;
  let 关了 = false;

  const 内容 = 建("div", { 类: "记-滚动" });
  const 根 = 建("div", { 类: "记-根" }, 内容);
  正文.replaceChildren(根);

  async function 刷新() {
    if (关了) return;
    try {
      const 板块列表 = await 工具.读("/板块");
      const 板块 = 找板块(板块列表, 想要板块);
      const 文件 = await 工具.读(`/文件?路径=板块/${板块.文件夹}/记忆/私有记忆.md`);
      const 文本 = String(文件?.内容 ?? "");
      const 节们 = 解析节们(文本);
      if (详细) {
        内容.replaceChildren(
          建("div", { 类: "记-节名", 字: `${板块.名字}　整份私有记忆` }),
          建("pre", { 类: "记-全文", 字: 文本.trim() || "这份记忆还是空的。" }),
          建("div", { 类: "记-说明", 字: "只读。" }),
        );
      } else {
        const 节 = 找节(节们, 想要节);
        if (节) {
          内容.replaceChildren(
            建("div", { 类: "记-节名", 字: `${板块.名字}　${节.标题}` }),
            建("pre", { 类: "记-全文", 字: 节.行们.join("\n").trim() || "这一节还是空的。" }),
            建("div", { 类: "记-说明", 字: "只读。点开看整份私有记忆。" }),
          );
        } else {
          const 节签们 = 节们.map((项) => 建("span", { 类: "记-节签", 字: 项.标题 }));
          内容.replaceChildren(
            建("div", { 类: "记-节名", 字: `${板块.名字}　没有这一节：${想要节}` }),
            建("div", { 类: "记-节们" }, ...节签们),
            建("div", { 类: "记-说明", 字: "设置里可以写上面任意一节的名字，或者写「全文」。" }),
          );
        }
      }
      工具.标题小字(`${板块.名字}，${详细 ? "全文" : 想要节}`);
    } catch (错误) {
      内容.replaceChildren(建("div", { 类: "记-错误", 字: `读不到记忆：${错误?.message ?? 错误}` }));
      工具.标题小字("读不到");
    }
  }

  await 刷新();
  取消 = 工具.订阅("对话里新的一句", () => void 刷新());

  return () => {
    关了 = true;
    if (typeof 取消 === "function") 取消();
  };
}
