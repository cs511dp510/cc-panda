// 项目进度：这个板块负责的项目、各自状态。点开看一个项目的项目记忆。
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
  .项-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(6px * var(--疏密)); }
  .项-列表 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(7px * var(--疏密)); }
  .项-卡 { display: flex; flex-direction: column; gap: 3px; width: 100%; text-align: left; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.55); background: transparent; color: var(--字); padding: calc(8px * var(--疏密)) calc(10px * var(--疏密)); min-width: 0; }
  .项-卡:hover { background: color-mix(in srgb, var(--强调) 5%, transparent); }
  .项-头 { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
  .项-名 { font-weight: var(--标题字重); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .项-签 { flex: 0 0 auto; border-radius: 999px; background: var(--标签底); color: var(--字-淡); padding: 0 7px; font-size: calc(var(--字号) * 0.74); margin-left: auto; }
  .项-签.好 { color: var(--好); background: color-mix(in srgb, var(--好) 10%, transparent); }
  .项-签.等 { color: var(--等); background: color-mix(in srgb, var(--等) 10%, transparent); }
  .项-说 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .项-空 { color: var(--字-更淡); padding: 8px 0; }
  .项-错误 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .项-详细 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(8px * var(--疏密)); }
  .项-详细头 { display: flex; gap: 8px; align-items: baseline; }
  .项-详细题 { font-weight: var(--标题字重); font-size: calc(var(--字号) * 1.05); }
  .项-字段 { display: grid; grid-template-columns: minmax(58px, auto) 1fr; gap: 3px 12px; align-items: baseline; }
  .项-名淡 { color: var(--字-淡); font-size: calc(var(--字号) * 0.8); }
  .项-值 { min-width: 0; word-break: break-word; }
  .项-全文 { margin: 0; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: color-mix(in srgb, var(--标签底) 38%, transparent); padding: 9px 10px; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.6; }
  .项-说明 { flex: 0 0 auto; color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); border-top: 1px solid var(--线); padding-top: 5px; }
  button:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("项-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "项-样式";
  标签.textContent = 样式;
  document.head.append(标签);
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

function 取节(文本, 关键字) {
  const 节 = 解析节们(文本).find((项) => 项.标题.includes(关键字));
  if (!节) return "";
  return 节.行们.join("\n").trim();
}

function 取一行(文本) {
  const 行 = String(文本 ?? "")
    .split(/\r?\n/)
    .map((项) => 项.replace(/^[-*]\s*/, "").trim())
    .find(Boolean);
  return 行 ?? "";
}

function 类(状态) {
  if (状态.includes("进行") || 状态.includes("在干")) return "好";
  if (状态.includes("暂停") || 状态.includes("等")) return "等";
  return "";
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 详细 = 当前.模式 === "详细";
  const 板块 = String(设置.板块 ?? "锤子").trim() || "锤子";
  const 点开参数 = 当前.点开参数 ?? {};

  const 内容 = 建("div", { 类: "项-列表" });
  const 根 = 建("div", { 类: "项-根" }, 内容);
  正文.replaceChildren(根);

  async function 读项目们() {
    const 文件 = await 工具.读("/文件?路径=共享/项目清单.json");
    const 清单 = 文件?.内容 ? JSON.parse(文件.内容) : { 项目: {} };
    const 项目们 = Object.entries(清单?.项目 ?? {}).map(([名字, 项]) => ({
      名字,
      归谁: String(项?.归谁 ?? ""),
      项目记忆: String(项?.项目记忆 ?? ""),
      状态: String(项?.状态 ?? ""),
    }));
    const 选中的 = 项目们.filter((项) => 板块 === "全部" || 项.归谁 === 板块);
    return Promise.all(
      选中的.map(async (项) => {
        let 记忆 = "";
        if (项.项目记忆) {
          try {
            const 读 = await 工具.读(`/文件?路径=${项.项目记忆}`);
            记忆 = String(读?.内容 ?? "");
          } catch {
            记忆 = "";
          }
        }
        const 状态 = 取一行(取节(记忆, "状态")) || 项.状态 || "状态没写";
        const 一句话 = 取一行(取节(记忆, "一句话"));
        const 下一步 = 取一行(取节(记忆, "下一步"));
        return { ...项, 记忆, 状态, 一句话, 下一步 };
      }),
    );
  }

  function 画卡(项) {
    return 建(
      "button",
      {
        类: "项-卡",
        类型: "button",
        data: { 项目: 项.名字 },
        击: () => 工具.点开({ 项目: 项.名字 }),
      },
      建(
        "span",
        { 类: "项-头" },
        建("span", { 类: "项-名", 字: 项.名字 }),
        建("span", { 类: `项-签 ${类(项.状态)}`, 字: 项.状态 }),
      ),
      建("span", {
        类: "项-说",
        字: 项.下一步 ? `下一步：${项.下一步}` : 项.一句话 || "还没有写下一步。",
      }),
    );
  }

  function 画列表(项目们) {
    const 排好 = [...项目们].sort((甲, 乙) => {
      const 甲好 = 类(甲.状态) === "好" ? 0 : 1;
      const 乙好 = 类(乙.状态) === "好" ? 0 : 1;
      return 甲好 - 乙好 || 甲.名字.localeCompare(乙.名字, "zh");
    });
    if (排好.length === 0) {
      内容.replaceChildren(建("div", { 类: "项-空", 字: `${板块}还没有项目。` }));
      return;
    }
    内容.replaceChildren(...排好.map(画卡));
  }

  function 画详细(项) {
    return 建(
      "div",
      { 类: "项-详细" },
      建(
        "div",
        { 类: "项-详细头" },
        建("span", { 类: "项-详细题", 字: 项.名字 }),
        建("span", { 类: `项-签 ${类(项.状态)}`, 字: 项.状态 }),
      ),
      建(
        "div",
        { 类: "项-字段" },
        建("span", { 类: "项-名淡", 字: "归谁" }),
        建("span", { 类: "项-值", 字: 项.归谁 || "（没写）" }),
        建("span", { 类: "项-名淡", 字: "记忆" }),
        建("span", { 类: "项-值", 字: 项.项目记忆 || "（没写）" }),
        建("span", { 类: "项-名淡", 字: "下一步" }),
        建("span", { 类: "项-值", 字: 项.下一步 || "（没写）" }),
      ),
      建("div", { 类: "项-名淡", 字: "项目记忆" }),
      建("pre", { 类: "项-全文", 字: 项.记忆.trim() || "项目记忆还没有写。" }),
    );
  }

  try {
    const 项目们 = await 读项目们();
    工具.标题小字(`${板块}，${项目们.length} 个项目`);
    if (详细) {
      const 要的 = String(点开参数.项目 ?? "");
      const 选中 = 要的 ? 项目们.find((项) => 项.名字 === 要的) : null;
      内容.className = "项-详细";
      if (选中) {
        内容.replaceChildren(画详细(选中));
      } else {
        画列表(项目们);
        内容.append(建("div", { 类: "项-说明", 字: "点一个项目看它的项目记忆。" }));
      }
    } else {
      内容.className = "项-列表";
      画列表(项目们);
    }
  } catch (错误) {
    内容.className = "项-列表";
    内容.replaceChildren(建("div", { 类: "项-错误", 字: `读不到项目：${错误?.message ?? 错误}` }));
    工具.标题小字("读不到");
  }

  return () => {
    // 没有定时器，也没有订阅。
  };
}
