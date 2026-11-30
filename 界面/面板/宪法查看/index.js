// 宪法查看：总宪法或某个板块的宪法，只读。点开看全文和最近的改动记录。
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
  .宪-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(7px * var(--疏密)); }
  .宪-滚动 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
  .宪-头 { display: flex; gap: 8px; align-items: baseline; border-bottom: 1px solid var(--线); padding-bottom: 4px; margin-bottom: 6px; }
  .宪-名 { font-weight: var(--标题字重); }
  .宪-版 { color: var(--字-淡); font-size: calc(var(--字号) * 0.8); margin-left: auto; }
  .宪-按钮 { margin-left: auto; border: 1px solid var(--线); border-radius: var(--按钮圆角); background: transparent; color: var(--字); padding: 2px 10px; font-size: calc(var(--字号) * 0.8); cursor: pointer; }
  .宪-主 { background: var(--强调); border-color: transparent; color: var(--强调字); }
  .宪-编辑 { width: 100%; min-height: 30vh; box-sizing: border-box; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: var(--面板底); color: var(--字); padding: 10px; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.65; resize: vertical; }
  /* 编辑行吸底：格子矮的时候「保存/取消」也不许被挤到可视区下面（主人 2026-11-08）。 */
  .宪-编辑行 { position: sticky; bottom: 0; display: flex; gap: 8px; background: var(--面板底); padding: 6px 0; z-index: 2; }
  .宪-编辑行 .宪-按钮 { margin-left: 0; }
  .宪-详细 .宪-编辑 { min-height: 45vh; }
  .宪-全文 { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.65; color: var(--字); }
  .宪-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin: 10px 0 3px; border-top: 1px solid var(--线); padding-top: 6px; }
  .宪-改动 { display: flex; flex-direction: column; gap: 3px; }
  .宪-一条 { display: grid; grid-template-columns: 72px 80px 1fr; gap: 6px; align-items: baseline; font-size: calc(var(--字号) * 0.8); }
  .宪-时 { color: var(--字-更淡); font-family: var(--等宽); }
  .宪-谁 { color: var(--字-淡); }
  .宪-指 { color: var(--字-更淡); font-family: var(--等宽); word-break: break-all; }
  .宪-无 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.84); }
  .宪-错误 { color: var(--坏); padding: 8px 0; white-space: pre-wrap; }
  .宪-说明 { flex: 0 0 auto; color: var(--字-更淡); font-size: calc(var(--字号) * 0.78); border-top: 1px solid var(--线); padding-top: 5px; }
  button:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
`;

function 装样式() {
  if (document.getElementById("宪-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "宪-样式";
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

// 判断「存宪法」到底成没成：抛错、返回里没有像样的回执、或者 结果 不是成功，都算没存上。
// 返回空字符串表示成功，否则返回要显示给主人的原因。
function 看回执(回) {
  if (回 === undefined || 回 === null) return "接口没有返回结果";
  if (typeof 回 !== "object") return String(回) || "接口返回的不是结果对象";
  if (Object.prototype.hasOwnProperty.call(回, "结果")) {
    const 原 = 回.结果;
    const 文 = String(原 ?? "").trim();
    const 算成功 =
      原 === true || /^(成功|好了|已存|ok|true)$/i.test(文) || 文.includes("成功");
    if (!算成功) return 文 || "返回里的结果不是成功";
  }
  if (typeof 回.错误 === "string" && 回.错误.trim()) return 回.错误.trim();
  return "";
}

function 取版本(文本) {
  const 匹配 = /(?:版本|第)\s*[:：]?\s*([0-9]+)\s*版?/.exec(String(文本 ?? ""));
  return 匹配 ? `第 ${匹配[1]} 版` : "版本没写";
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

function 短时间(值) {
  if (!值) return "";
  const 日期 = new Date(值);
  if (Number.isNaN(日期.getTime())) return String(值).slice(0, 16);
  const 补 = (数) => String(数).padStart(2, "0");
  return `${日期.getFullYear()}-${补(日期.getMonth() + 1)}-${补(日期.getDate())} ${补(
    日期.getHours(),
  )}:${补(日期.getMinutes())}`;
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 详细 = 当前.模式 === "详细";
  const 范围 = String(设置.范围 ?? "总宪法").trim();
  const 是板块 = 范围.includes("板块");
  const 想要板块 = 设置.板块 && 设置.板块 !== "本页面" ? 设置.板块 : 当前.板块;

  const 滚动 = 建("div", { 类: "宪-滚动" });
  const 根 = 建("div", { 类: 详细 ? "宪-根 宪-详细" : "宪-根" }, 滚动);
  正文.replaceChildren(根);

  async function 画(提示 = "") {
  try {
    let 名称 = "总宪法";
    let 文件夹 = "";
    let 文本 = "";
    if (是板块) {
      const 板块列表 = await 工具.读("/板块");
      const 板块 = 找板块(板块列表, 想要板块);
      名称 = 板块.名字;
      文件夹 = 板块.文件夹;
      const 文件 = await 工具.读(`/文件?路径=板块/${板块.文件夹}/宪法.md`);
      文本 = String(文件?.内容 ?? "");
    } else {
      const 文件 = await 工具.读("/文件?路径=宪法/总宪法.md");
      文本 = String(文件?.内容 ?? "");
    }

    const 版本 = 取版本(文本);
    const 块们 = [
      建(
        "div",
        { 类: "宪-头" },
        建("span", { 类: "宪-名", 字: 名称 }),
        建("span", { 类: "宪-版", 字: 版本 }),
      ),
      建("pre", { 类: "宪-全文", 字: 文本.trim() || "这份宪法还是空的。" }),
    ];

    if (详细) {
      const 改动文件 = await 工具.读("/文件?路径=共享/台账/宪法改动.jsonl").catch(() => ({
        内容: "",
      }));
      const 改动们 = 解析行们(改动文件?.内容 ?? "")
        .filter((条) => {
          if (是板块) return String(条.板块 ?? "") === 名称;
          return String(条.板块 ?? "") === "总宪法" || String(条.谁 ?? "").includes("总宪法");
        })
        .sort((甲, 乙) => String(乙.时间 ?? "").localeCompare(String(甲.时间 ?? "")))
        .slice(0, 8);
      块们.push(建("div", { 类: "宪-小标题", 字: "最近的改动记录" }));
      if (改动们.length === 0) {
        块们.push(建("div", { 类: "宪-无", 字: "还没有改动记录。" }));
      } else {
        块们.push(
          建(
            "div",
            { 类: "宪-改动" },
            ...改动们.map((条) =>
              建(
                "div",
                { 类: "宪-一条" },
                建("span", { 类: "宪-时", 字: 短时间(条.时间) }),
                建("span", { 类: "宪-谁", 字: String(条.谁 ?? "") }),
                建("span", {
                  类: "宪-指",
                  字: `${String(条.改前 ?? "").slice(0, 10)} → ${String(条.改后 ?? "").slice(0, 10)}`,
                }),
              ),
            ),
          ),
        );
      }
    }

    滚动.replaceChildren(
      ...块们,
      建("div", {
        类: "宪-说明",
        字: 详细 ? "点「改」能改。总宪法存的时候版本号自动加 1，旧版在宪法归档里。" : "点开看全文、改动记录，也能改。",
      }),
    );
    // 格子和详细层都能改：主人 2026-11-08 发现格子里点「改」后，保存按钮被挤到可视区下面看不见。
    // 主人能改（2026-11-03）：总宪法存的时候版本号自动加 1、旧版归档；板块宪法先存快照。
    const 哪份 = 是板块 ? 文件夹 : "总宪法";
    const 改按钮 = 建("button", { 类: "宪-按钮", type: "button", 字: "改" });
    块们[0].append(改按钮);
    改按钮.addEventListener("click", () => {
      const 框 = 建("textarea", { 类: "宪-编辑" });
      框.value = 文本;
      const 结果 = 建("div", { 类: "宪-说明" });
      const 存 = 建("button", { 类: "宪-按钮 宪-主", type: "button", 字: "保存" });
      const 不改 = 建("button", { 类: "宪-按钮", type: "button", 字: "取消" });
      const 版节点 = 块们[0].querySelector(".宪-版");
      存.addEventListener("click", async () => {
        if (存.disabled) return;
        // 先给即时反馈：按钮和结果行都写「保存中…」，不然点了像没反应。
        存.disabled = true;
        存.textContent = "保存中…";
        结果.className = "宪-说明";
        结果.textContent = "保存中…";
        结果.scrollIntoView?.({ block: "nearest" });
        try {
          const 回 = await 工具.点("存宪法", { 哪份, 内容: 框.value });
          const 原因 = 看回执(回);
          if (原因) throw new Error(原因);
          const 版号 = 回?.版本 ?? 回?.新版本;
          结果.className = "宪-说明";
          结果.textContent = 版号 ? `存好了，现在是第 ${版号} 版。` : "存好了。";
          if (版号 && 版节点) 版节点.textContent = `第 ${版号} 版`;
          存.disabled = false;
          存.textContent = "保存";
        } catch (错误) {
          // 失败不清空编辑框：主人写的字原样留着，只说清为什么没存上。
          结果.className = "宪-错误";
          结果.textContent = `没存上：${错误?.message ?? 错误}`;
          存.disabled = false;
          存.textContent = "保存";
        }
        结果.scrollIntoView?.({ block: "nearest" });
      });
      不改.addEventListener("click", () => void 画());
      改按钮.hidden = true;
      滚动.replaceChildren(块们[0], 框, 建("div", { 类: "宪-编辑行" }, 存, 不改), 结果);
      框.focus?.();
    });

    if (提示) 滚动.prepend(建("div", { 类: "宪-说明", 字: 提示 }));
    工具.标题小字(`${名称}，${版本}`);
  } catch (错误) {
    滚动.replaceChildren(建("div", { 类: "宪-错误", 字: `读不到宪法：${错误?.message ?? 错误}` }));
    工具.标题小字("读不到");
  }
  }
  await 画();

  return () => {
    // 没有定时器，也没有订阅。
  };
}
