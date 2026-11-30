// 11b 的测试面板：只用来验证外壳和截图，不是正式的第一批面板。
// 所有颜色都走主题变量，面板里不写死。

function 转义(文本) {
  return String(文本 ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const 样式 = `
  .测-对话 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: 10px; }
  .测-对话记录 { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 10px; overflow: auto; padding-right: 4px; }
  .测-气泡 { max-width: 82%; padding: 10px 12px; border-radius: calc(var(--圆角) * 0.75); line-height: 1.55; }
  .测-我 { align-self: flex-end; background: color-mix(in srgb, var(--强调) 12%, transparent); color: var(--字); }
  .测-它 { align-self: flex-start; border: 1px solid var(--线); background: color-mix(in srgb, var(--面板底) 86%, var(--标签底)); }
  .测-工具 { align-self: flex-start; border-left: 2px solid var(--强调); padding: 2px 10px; color: var(--字-淡); font-family: var(--等宽); font-size: calc(var(--字号) * 0.82); }
  .测-输入 { flex: 0 0 auto; display: flex; gap: 8px; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.55); padding: 7px; background: var(--面板底); }
  .测-输入 span { flex: 1; color: var(--字-更淡); padding: 3px 6px; }
  .测-按钮 { border: 1px solid var(--线); border-radius: var(--按钮圆角); background: color-mix(in srgb, var(--标签底) 55%, var(--面板底)); color: var(--字); padding: 5px 10px; }
  .测-主按钮 { background: var(--强调); border-color: transparent; color: var(--强调字); }
  .测-板块们 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .测-板块 { border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.7); padding: 10px; min-width: 0; }
  .测-板块头 { display: flex; align-items: center; gap: 8px; }
  .测-板块名 { font-weight: var(--标题字重); }
  .测-状态 { margin-left: auto; color: var(--好); font-size: calc(var(--字号) * 0.82); }
  .测-条 { height: 3px; border-radius: 999px; background: var(--标签底); margin: 9px 0 7px; overflow: hidden; }
  .测-条 i { display: block; height: 100%; background: var(--强调); }
  .测-淡 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.82); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .测-列表 { display: flex; flex-direction: column; }
  .测-行 { display: flex; gap: 10px; padding: 9px 0; border-bottom: 1px solid color-mix(in srgb, var(--线) 65%, transparent); min-width: 0; }
  .测-行:last-child { border-bottom: 0; }
  .测-签 { flex: 0 0 auto; border-radius: 999px; background: var(--标签底); color: var(--字-淡); padding: 1px 7px; font-size: calc(var(--字号) * 0.76); height: fit-content; }
  .测-签.坏 { color: var(--坏); background: color-mix(in srgb, var(--坏) 10%, transparent); }
  .测-签.好 { color: var(--好); background: color-mix(in srgb, var(--好) 10%, transparent); }
  .测-行主 { flex: 1; min-width: 0; }
  .测-行题 { font-weight: var(--标题字重); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .测-行说 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.82); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .测-动作 { display: flex; gap: 6px; align-items: center; }
  .测-两栏 { display: grid; grid-template-columns: 88px 1fr; gap: 8px 12px; align-items: baseline; }
  .测-标签 { color: var(--字-淡); }
  .测-值 { min-width: 0; }
  .测-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin: 12px 0 4px; }
  .测-文件 { display: flex; gap: 8px; padding: 5px 0; }
  .测-文件 b { font-weight: 500; }
  .测-文件 span { margin-left: auto; color: var(--字-更淡); }
  .测-普通 { display: flex; flex-direction: column; gap: 8px; color: var(--字-淡); }
  .测-普通 strong { color: var(--字); }
`;

function 装样式() {
  if (document.getElementById("测-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "测-样式";
  标签.textContent = 样式;
  document.head.append(标签);
}

function 对话(设置) {
  const 记录 = Array.isArray(设置.对话) ? 设置.对话 : [];
  return `<div class="测-对话"><div class="测-对话记录">${记录
    .map((条) => {
      if (条.谁 === "工具") return `<div class="测-工具">${转义(条.文字)}</div>`;
      const 类 = 条.谁 === "我" ? "测-我" : "测-它";
      return `<div class="测-气泡 ${类}">${转义(条.文字)}</div>`;
    })
    .join("")}</div><div class="测-输入"><span>${转义(设置.输入提示 ?? "说点什么")}</span><button class="测-按钮 测-主按钮" type="button">发送</button></div></div>`;
}

function 板块(设置) {
  const 板块们 = Array.isArray(设置.板块) ? 设置.板块 : [];
  return `<div class="测-板块们">${板块们
    .map(
      (项) => `<div class="测-板块"><div class="测-板块头"><span class="测-板块名">${转义(
        项.名字,
      )}</span><span class="测-状态" style="color:var(--${项.色 ?? "好"})">${转义(
        项.状态 ?? "在干活",
      )}</span></div><div class="测-条"><i style="width:${Number(项.进度 ?? 30)}%"></i></div><div class="测-淡">${转义(
        项.一句 ?? "",
      )}</div><div class="测-淡">${转义(项.占用 ?? "")}</div></div>`,
    )
    .join("")}</div>`;
}

function 去重标题(条) {
  const 题 = String(条?.题 ?? "");
  if (条?.类型 === "待发") return 题.replace(/^待发：\s*/, "").replace(/\s*→\s*/g, "　");
  if (条?.类型 === "申请") return 题.replace(/^(\S+)\s*申请\s*/, "$1　");
  return 题;
}

function 要你处理(设置) {
  const 条们 = Array.isArray(设置.条) ? 设置.条 : [];
  return `<div class="测-列表">${条们
    .map((条) => {
      // 左边标签已经写了「待发 / 申请 / 待办」，右边标题不再重复；
      // 只有放行、同意这类主要动作才用强调色填满。
      const 主 = 条.主 !== false && ["放行", "同意"].includes(String(条.主动 ?? ""));
      return `<div class="测-行"><span class="测-签 ${条.坏 ? "坏" : ""}">${转义(
        条.类型,
      )}</span><div class="测-行主"><div class="测-行题">${转义(去重标题(条))}</div><div class="测-行说">${转义(
        条.说,
      )}</div></div><div class="测-动作">${
        条.按钮 === false
          ? ""
          : `<button class="测-按钮${主 ? " 测-主按钮" : ""}" type="button">${转义(条.主动 ?? "放行")}</button>${
              条.次动 === false
                ? ""
                : `<button class="测-按钮" type="button">${转义(条.次动 ?? "撤回")}</button>`
            }`
      }</div></div>`;
    })
    .join("")}</div>`;
}

function 消息(设置) {
  const 条们 = Array.isArray(设置.条) ? 设置.条 : [];
  return `<div class="测-列表">${条们
    .map(
      (条) => `<div class="测-行"><span class="测-淡">${转义(条.时间)}</span><div class="测-行主"><div class="测-行题">${转义(
        条.谁,
      )} → ${转义(条.给谁)} <span class="测-签 ${条.坏 ? "坏" : ""}">${转义(条.类型)}</span></div><div class="测-行说">${转义(
        条.说,
      )}</div></div></div>`,
    )
    .join("")}</div>`;
}

function 交接(设置) {
  const 行们 = Array.isArray(设置.行) ? 设置.行 : [];
  return `<div class="测-两栏">${行们
    .map(
      (行) => `<span class="测-标签">${转义(行.名)}</span><span class="测-值">${转义(
        行.值,
      )}</span>`,
    )
    .join("")}</div>`;
}

function 台账(设置) {
  const 我欠 = Array.isArray(设置.我欠) ? 设置.我欠 : [];
  const 谁欠 = Array.isArray(设置.谁欠) ? 设置.谁欠 : [];
  return `<div class="测-小标题">我欠谁</div>${我欠
    .map((条) => `<div class="测-文件"><b>${转义(条.谁)}</b><span>${转义(条.说明)}</span></div>`)
    .join("")}<div class="测-小标题">谁欠我</div>${
    谁欠.length
      ? 谁欠
          .map((条) => `<div class="测-文件"><b>${转义(条.谁)}</b><span>${转义(条.说明)}</span></div>`)
          .join("")
      : `<div class="测-淡">${转义(设置.空话 ?? "没有人欠你回执。")}</div>`
  }`;
}

function 记忆(设置) {
  const 组们 = Array.isArray(设置.组) ? 设置.组 : [];
  return 组们
    .map(
      (组) => `<div class="测-小标题">${转义(组.名)}</div>${(组.文件 ?? [])
        .map(
          (文件) => `<div class="测-文件"><b>${转义(文件.名)}</b><span>${转义(
            文件.大小 ?? "",
          )}</span></div>`,
        )
        .join("")}`,
    )
    .join("");
}

export default function 渲染(正文, 设置, 工具) {
  装样式();
  const 演示 = 设置.演示 ?? "普通";
  if (演示 === "对话") 正文.innerHTML = 对话(设置);
  else if (演示 === "板块") 正文.innerHTML = 板块(设置);
  else if (演示 === "要你处理") 正文.innerHTML = 要你处理(设置);
  else if (演示 === "消息") 正文.innerHTML = 消息(设置);
  else if (演示 === "交接") 正文.innerHTML = 交接(设置);
  else if (演示 === "台账") 正文.innerHTML = 台账(设置);
  else if (演示 === "记忆") 正文.innerHTML = 记忆(设置);
  else {
    正文.innerHTML = `<div class="测-普通"><strong>测试面板</strong><span>这块面板是用来验证外壳的，正式的第一批面板在 11c。</span><span>${转义(
      设置.小字 ?? "外壳、iframe 隔离、主题、事件流都从这里过一遍。",
    )}</span></div>`;
  }
  if (设置.小字) 工具.标题小字(设置.小字);
  if (设置.试联网) {
    fetch("https://example.com/").then(
      () => 工具.标题小字("联网没被拦"),
      () => 工具.标题小字("联网被拦"),
    );
  }
  return () => {
    // 测试面板没有定时器，也没有订阅，清理时什么都不用做。
  };
}
