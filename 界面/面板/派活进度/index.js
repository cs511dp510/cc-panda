// 派活进度：帮手、任务池里挂着的单、最近的派活验收，合成一张列表。
// 只读：不带按钮，点开一行看详情。数据只走一个聚合路由 /派活进度（界面接口拼好给的），
// 面板不直接读 /能力/…，那些路径不在面板可读名单里。

function 建(标签, 属性 = {}, ...子们) {
  const 节点 = document.createElement(标签);
  for (const [键, 值] of Object.entries(属性)) {
    if (值 === undefined || 值 === null || 值 === false) continue;
    if (键 === "类") 节点.className = 值;
    else if (键 === "字") 节点.textContent = 值;
    else if (键 === "击") 节点.addEventListener("click", 值);
    else if (键 === "键") 节点.addEventListener("keydown", 值);
    else if (键 === "data") Object.assign(节点.dataset, 值);
    else if (键 === "role") 节点.setAttribute("role", 值);
    else if (键 === "tabindex") 节点.setAttribute("tabindex", 值);
    else 节点.setAttribute(键, 值);
  }
  for (const 子 of 子们.flat(Infinity)) {
    if (子 === null || 子 === undefined || 子 === false) continue;
    节点.append(子);
  }
  return 节点;
}

const 样式 = `
  .派-根 { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: calc(7px * var(--疏密)); }
  .派-提示 { flex: 0 0 auto; min-height: 1.2em; color: var(--字-淡); font-size: calc(var(--字号) * 0.8); }
  .派-提示.派-坏 { color: var(--坏); }
  .派-列表 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
  .派-行 { display: flex; flex-direction: column; gap: calc(5px * var(--疏密)); padding: calc(8px * var(--疏密)) 0; border-bottom: 1px solid color-mix(in srgb, var(--线) 60%, transparent); min-width: 0; cursor: pointer; }
  .派-行:last-child { border-bottom: 0; }
  .派-行:hover { background: color-mix(in srgb, var(--强调) 5%, transparent); }
  .派-行.派-超 { background: color-mix(in srgb, var(--坏) 8%, transparent); }
  .派-签.派-超签 { background: color-mix(in srgb, var(--坏) 18%, transparent); color: var(--坏); font-weight: var(--标题字重); }
  .派-进步.派-超字 { color: var(--坏); }
  .派-行上 { display: flex; gap: calc(9px * var(--疏密)); align-items: baseline; min-width: 0; }
  .派-行下 { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; min-width: 0; padding-left: 2px; }
  .派-段 { flex: 0 0 auto; display: inline-flex; gap: 2px; align-items: center; }
  .派-格 { display: block; width: 13px; height: 4px; border-radius: 2px; background: var(--线); }
  .派-格.派-亮 { background: var(--强调); }
  .派-格.派-坏 { background: var(--坏); }
  .派-格.派-淡 { background: var(--字-更淡); }
  .派-段大 { display: flex; width: 100%; gap: 4px; }
  .派-段大 .派-格 { flex: 1 1 0; width: auto; height: 8px; border-radius: 3px; }
  .派-进文字 { flex: 0 0 auto; color: var(--字-淡); font-size: calc(var(--字号) * 0.78); }
  .派-进步 { flex: 0 0 auto; color: var(--字-更淡); font-size: calc(var(--字号) * 0.76); }
  .派-签 { flex: 0 0 auto; border-radius: 999px; background: var(--标签底); color: var(--字-淡); padding: 1px 7px; font-size: calc(var(--字号) * 0.74); }
  .派-签.派-帮手 { color: var(--强调); }
  .派-签.派-任务 { color: var(--字); }
  .派-行主 { flex: 1 1 auto; min-width: 0; }
  .派-题 { font-weight: var(--标题字重); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .派-说 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .派-态 { flex: 0 0 auto; color: var(--字-淡); font-size: calc(var(--字号) * 0.78); }
  .派-空 { color: var(--字-更淡); padding: 8px 0; }
  .派-错误 { color: var(--坏); padding: 4px 0; font-size: calc(var(--字号) * 0.84); white-space: pre-wrap; }
  .派-详细 { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: calc(9px * var(--疏密)); }
  .派-详细头 { display: flex; align-items: baseline; gap: 8px; }
  .派-详细题 { font-weight: var(--标题字重); font-size: calc(var(--字号) * 1.06); min-width: 0; word-break: break-word; }
  .派-字段 { display: grid; grid-template-columns: minmax(58px, auto) 1fr; gap: 4px 12px; align-items: baseline; }
  .派-名 { color: var(--字-淡); font-size: calc(var(--字号) * 0.82); }
  .派-值 { min-width: 0; word-break: break-word; }
  .派-小标题 { color: var(--字-更淡); font-size: calc(var(--字号) * 0.8); margin: 8px 0 2px; }
  .派-步骤 { display: flex; flex-direction: column; gap: 5px; }
  .派-一步 { display: flex; gap: 8px; align-items: baseline; }
  .派-一步签 { flex: 0 0 auto; color: var(--字-更淡); font-size: calc(var(--字号) * 0.76); }
  .派-一步文 { flex: 1 1 auto; min-width: 0; word-break: break-word; font-size: calc(var(--字号) * 0.88); }
  .派-全文 { margin: 0; border: 1px solid var(--线); border-radius: calc(var(--圆角) * 0.5); background: color-mix(in srgb, var(--标签底) 40%, transparent); padding: 9px 10px; white-space: pre-wrap; word-break: break-word; font-family: var(--标题字体); font-size: var(--字号); line-height: 1.6; }
  .派-底部 { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 6px; border-top: 1px solid var(--线); padding-top: 8px; }
  .派-按钮 { border: 1px solid var(--线); border-radius: var(--按钮圆角); background: transparent; color: var(--字); padding: 2px 8px; font-size: calc(var(--字号) * 0.78); }
  .派-按钮:hover { background: var(--标签底); }
  button:focus-visible, [role="button"]:focus-visible { outline: 2px solid var(--强调); outline-offset: 2px; }
`;

function 装样式() {
  if (document.getElementById("派-样式")) return;
  const 标签 = document.createElement("style");
  标签.id = "派-样式";
  标签.textContent = 样式;
  document.head.append(标签);
}

function 截(文字, 上限) {
  const 干净 = String(文字 ?? "").replace(/\s+/g, " ").trim();
  return 干净.length > 上限 ? `${干净.slice(0, 上限)}…` : 干净;
}

/** 已干分钟只认整数；拿不到（null）就是拿不到，不填 0。 */
function 数或空(值) {
  if (值 === null || 值 === undefined) return null;
  const 数 = Number(值);
  return Number.isFinite(数) ? 数 : null;
}

/** 「已干 42 分钟」；拿不到开始时间就不给这句（不拿 0 充数）。 */
function 已干文字(项) {
  return 项.已干分钟 === null ? "" : `已干 ${项.已干分钟} 分钟`;
}

/** 把聚合路由返回的数组翻成列表要用的行。 */
function 排队(数据) {
  const 行们 = [];
  for (const 项 of Array.isArray(数据) ? 数据 : []) {
    const 类型 = String(项?.类型 ?? "");
    if (类型 === "帮手") {
      const 对话编号 = String(项.对话编号 ?? "");
      const 状态 = String(项.状态 ?? "");
      行们.push({
        键: `帮手:${对话编号}`,
        类型,
        名字: String(项.名字 ?? "没名字的帮手"),
        状态,
        摘要: String(项.最后一步 ?? ""),
        对话编号,
        记录文件: 项.记录文件 ?? null,
        步骤: Array.isArray(项.步骤) ? 项.步骤 : [],
        步数: Number(项.步数 ?? 0) || (Array.isArray(项.步骤) ? 项.步骤.length : 0),
        这一件要做到什么: String(项.这一件要做到什么 ?? ""),
        全文: String(项.全文 ?? ""),
        已干分钟: 数或空(项.已干分钟),
        超时: 项.超时 === true,
      });
    } else if (类型 === "任务") {
      const 编号 = String(项.编号 ?? "");
      const 标题 = String(项.标题 ?? "");
      const 最近备注 = String(项.最近备注 ?? "");
      行们.push({
        键: `任务:${编号}`,
        类型,
        名字: `任务 ${编号}`,
        题: 标题 || `任务 ${编号}`,
        状态: String(项.状态 ?? ""),
        摘要: 最近备注,
        标题,
        编号,
        谁在做: String(项.谁在做 ?? ""),
        现象: String(项.现象 ?? ""),
        最近备注,
        总步数: Number(项.总步数 ?? 0) || 0,
        已到步: Number(项.已到步 ?? 0) || 0,
        步骤行: Array.isArray(项.步骤行) ? 项.步骤行.filter((行) => String(行 ?? "").trim()) : [],
        单子文件: `共享/任务池/${编号}.md`,
        这一件要做到什么: String(项.这一件要做到什么 ?? ""),
        全文: String(项.全文 ?? ""),
        已干分钟: 数或空(项.已干分钟),
        超时: 项.超时 === true,
      });
    } else if (类型 === "派活") {
      const 分支 = String(项.分支 ?? "");
      const 时间 = String(项.时间 ?? "");
      行们.push({
        键: `派活:${分支}:${时间}`,
        类型,
        名字: 分支 || "（没写分支）",
        状态: String(项.结果 ?? ""),
        摘要: [String(项.档 ?? "") && `${String(项.档 ?? "")}档`, 时间.slice(5, 16).replace("T", " ")]
          .filter(Boolean)
          .join("，"),
        分支,
        档: String(项.档 ?? ""),
        结果: String(项.结果 ?? ""),
        时间,
        这一件要做到什么: String(项.这一件要做到什么 ?? ""),
        全文: String(项.全文 ?? ""),
        已干分钟: 数或空(项.已干分钟),
        超时: 项.超时 === true,
      });
    }
  }
  return 行们;
}

/** 四段是什么色、走到第几段、百分比多少。不编：只按状态定，没有半格。 */
function 阶段(项) {
  const 状态 = String(项?.状态 ?? "");
  if (项?.类型 === "任务") {
    if (状态 === "待领") return { 格数: 1, 色: "派-亮", 字: "待领", 百分比: 0 };
    if (状态 === "在做") return { 格数: 2, 色: "派-亮", 字: "在做", 百分比: 33 };
    if (状态 === "待合") return { 格数: 3, 色: "派-亮", 字: "待合", 百分比: 66 };
    if (状态 === "完成") return { 格数: 4, 色: "派-亮", 字: "完成", 百分比: 100 };
    if (状态 === "卡住") return { 格数: 2, 色: "派-坏", 字: "卡住", 百分比: null };
    if (状态 === "撤了") return { 格数: 1, 色: "派-淡", 字: "撤了", 百分比: null };
    return null;
  }
  if (项?.类型 === "帮手") {
    if (状态 === "在干") return { 格数: 2, 色: "派-亮", 字: "在干", 百分比: 33 };
    if (状态 === "闲") return { 格数: 4, 色: "派-亮", 字: "闲", 百分比: 100 };
    return null;
  }
  if (项?.类型 === "派活") {
    if (/通过/.test(状态)) return { 格数: 4, 色: "派-亮", 字: "已合", 百分比: 100 };
    return { 格数: 2, 色: "派-坏", 字: "没过", 百分比: null };
  }
  return null;
}

/** 四格分段条：只用主题变量，待领 1 格、在做 2 格、待合 3 格、完成 4 格。 */
function 画分段条(项, 大 = false) {
  const 阶 = 阶段(项);
  if (!阶) return null;
  const 格们 = [];
  for (let 号 = 1; 号 <= 4; 号 += 1) {
    const 类 = ["派-格"];
    if (号 <= 阶.格数) 类.push(阶.色);
    格们.push(建("span", { 类: 类.join(" "), "aria-hidden": "true" }));
  }
  return 建(
    "span",
    { 类: 大 ? "派-段 派-段大" : "派-段", data: { 分段: String(阶.格数) } },
    ...格们,
  );
}

/** 状态文字 + 百分比；卡住和撤了不给数字，不编。 */
function 进度文字(阶) {
  if (!阶) return "";
  return 阶.百分比 === null ? String(阶.字) : `${阶.字} ${阶.百分比}%`;
}

/** 条右边那句：任务看「已到 3/6 步」，帮手看「已干 N 步」。 */
function 步数文字(项) {
  if (项.类型 === "任务" && Number(项.总步数) > 0) return `已到 ${Number(项.已到步) || 0}/${Number(项.总步数)} 步`;
  if (项.类型 === "帮手" && Number(项.步数) > 0) return `已干 ${Number(项.步数)} 步`;
  return "";
}

export default async function 渲染(正文, 设置, 工具) {
  装样式();
  const 当前 = 工具.当前 ?? {};
  const 点开参数 = 当前.点开参数 ?? {};
  const 详细 = 当前.模式 === "详细" && Boolean(点开参数.键);

  let 行们 = [];
  let 读错了 = "";

  const 提示 = 建("div", { 类: "派-提示" });
  const 内容 = 建("div", { 类: "派-列表" });
  const 根 = 建("div", { 类: "派-根" }, 提示, 内容);
  正文.replaceChildren(根);

  function 设置提示(文字, 坏 = false) {
    提示.className = `派-提示${坏 ? " 派-坏" : ""}`;
    提示.textContent = String(文字 ?? "");
    if (提示.textContent) 工具.标题小字(提示.textContent);
  }

  function 画一行(项) {
    // 列表行先说这一件要做到什么（接口已截在 60 字内）；没这句就退回最近动静。
    const 摘要 = 截(项.这一件要做到什么 || 项.摘要, 56) || "（还没有动静）";
    const 阶 = 阶段(项);
    const 下 = [];
    const 条 = 画分段条(项);
    if (条) 下.push(条);
    if (阶) 下.push(建("span", { 类: "派-进文字", 字: 进度文字(阶) }));
    const 步 = 步数文字(项);
    if (步) 下.push(建("span", { 类: "派-进步", 字: 步 }));
    const 已干 = 已干文字(项);
    if (已干) 下.push(建("span", { 类: 项.超时 ? "派-进步 派-超字" : "派-进步", 字: 已干 }));
    if (项.超时) 下.push(建("span", { 类: "派-签 派-超签", 字: "超时" }));
    if (!阶) 下.push(建("span", { 类: "派-态", 字: 项.状态 }));
    return 建(
      "div",
      {
        类: 项.超时 ? "派-行 派-超" : "派-行",
        data: { 类型: 项.类型, 键: 项.键 },
        role: "button",
        tabindex: "0",
        击: () => 工具.点开({ 键: 项.键, 类型: 项.类型 }),
        键: (事件) => {
          if (事件?.key === "Enter" || 事件?.key === " ") {
            事件.preventDefault?.();
            工具.点开({ 键: 项.键, 类型: 项.类型 });
          }
        },
      },
      建(
        "div",
        { 类: "派-行上" },
        建("span", { 类: `派-签 派-${项.类型}`, 字: 项.类型 }),
        建(
          "div",
          { 类: "派-行主" },
          建("div", { 类: "派-题", 字: 项.题 ?? 项.名字 }),
          建("div", { 类: "派-说", 字: 摘要 }),
        ),
      ),
      建("div", { 类: "派-行下" }, ...下),
    );
  }

  function 画列表() {
    内容.className = "派-列表";
    const 块们 = [];
    if (行们.length === 0) {
      块们.push(建("div", { 类: "派-空", 字: "没有在跑的活" }));
    } else {
      块们.push(...行们.map(画一行));
    }
    if (读错了) 块们.push(建("div", { 类: "派-错误", 字: 读错了 }));
    内容.replaceChildren(...块们);
  }

  function 画字段(名, 值) {
    return 建(
      "div",
      { 类: "派-字段" },
      建("span", { 类: "派-名", 字: 名 }),
      建("span", { 类: "派-值", 字: String(值 ?? "") || "（没写）" }),
    );
  }

  function 画详细(项) {
    const 阶 = 阶段(项);
    const 条们 = [];
    const 大条 = 画分段条(项, true);
    if (大条) 条们.push(大条);
    if (阶) {
      const 步 = 步数文字(项);
      条们.push(
        建(
          "div",
          { 类: "派-行下" },
          建("span", { 类: "派-进文字", 字: 进度文字(阶) }),
          步 ? 建("span", { 类: "派-进步", 字: 步 }) : null,
        ),
      );
    }

    const 块们 = [
      建(
        "div",
        { 类: "派-详细头" },
        建("span", { 类: `派-签 派-${项.类型}`, 字: 项.类型 }),
        建("span", { 类: "派-详细题", 字: 项.名字 }),
      ),
      // 顶上先说人话：这一件要做到什么（全文，不截），下面才是命令流水。
      画字段("这一件要做到什么", 项.全文),
      画字段("状态", 项.状态),
      ...条们,
    ];
    const 已干 = 已干文字(项);
    if (已干) {
      块们.push(
        建(
          "div",
          { 类: "派-行下" },
          建("span", { 类: 项.超时 ? "派-进步 派-超字" : "派-进步", 字: 已干 }),
          项.超时 ? 建("span", { 类: "派-签 派-超签", 字: "超时" }) : null,
        ),
      );
    }

    let 复制文字 = "";
    if (项.类型 === "帮手") {
      块们.push(画字段("对话编号", 项.对话编号));
      块们.push(画字段("记录文件", 项.记录文件 ?? "（还没落盘）"));
      const 步骤们 = 项.步骤.slice(0, 5);
      块们.push(建("div", { 类: "派-小标题", 字: `最近 ${步骤们.length} 步，最近的在前` }));
      if (步骤们.length === 0) {
        块们.push(建("div", { 类: "派-空", 字: "这个帮手还没留下可以看的步骤。" }));
      } else {
        块们.push(
          建(
            "div",
            { 类: "派-步骤" },
            ...步骤们.map((步) =>
              建(
                "div",
                { 类: "派-一步" },
                建("span", {
                  类: "派-一步签",
                  字: `${String(步?.类型 ?? "")}　${String(步?.时间 ?? "").slice(11, 19)}`,
                }),
                建("span", { 类: "派-一步文", 字: String(步?.摘要 ?? "") }),
              ),
            ),
          ),
        );
      }
      复制文字 = `${项.名字}（${项.状态}）\n对话编号 ${项.对话编号}\n记录文件 ${项.记录文件 ?? ""}\n${项.全文}\n${步骤们
        .map((步) => `[${String(步?.类型 ?? "")}] ${String(步?.摘要 ?? "")}`)
        .join("\n")}`;
    } else if (项.类型 === "任务") {
      块们.push(画字段("单号", 项.名字.replace(/^任务\s*/, "")));
      块们.push(画字段("谁在做", 项.谁在做));
      块们.push(画字段("现象", 项.现象));
      块们.push(画字段("最近备注", 项.最近备注));
      块们.push(画字段("单子文件", 项.单子文件));
      块们.push(建("div", { 类: "派-小标题", 字: "这一单" }));
      块们.push(建("pre", { 类: "派-全文", 字: 项.标题 || "这张单没写摘要。" }));
      if (项.步骤行.length > 0) {
        块们.push(建("div", { 类: "派-小标题", 字: `单子里写的 ${项.步骤行.length} 步，按写下的顺序` }));
        块们.push(
          建(
            "div",
            { 类: "派-步骤" },
            ...项.步骤行.map((行, 序) =>
              建(
                "div",
                { 类: "派-一步" },
                建("span", { 类: "派-一步签", 字: `第 ${序 + 1} 条` }),
                建("span", { 类: "派-一步文", 字: 行 }),
              ),
            ),
          ),
        );
      }
      复制文字 = `任务 ${项.编号}（${项.状态}）\n谁在做 ${项.谁在做}\n现象 ${项.现象}\n最近备注 ${项.最近备注}\n单子文件 ${项.单子文件}\n${项.标题}`;
    } else {
      块们.push(画字段("分支", 项.分支));
      块们.push(画字段("档", 项.档));
      块们.push(画字段("结果", 项.结果));
      块们.push(画字段("时间", 项.时间));
      复制文字 = `派活 ${项.分支}\n档 ${项.档}\n结果 ${项.结果}\n时间 ${项.时间}`;
    }

    块们.push(
      建(
        "div",
        { 类: "派-底部" },
        建("button", {
          类: "派-按钮",
          类型: "button",
          字: "复制整段",
          data: { 复制: "整段" },
          击: () => {
            try {
              工具.复制(复制文字);
              工具.标题小字("已复制");
            } catch (错误) {
              工具.标题小字(`复制不了：${错误?.message ?? 错误}`);
            }
          },
        }),
      ),
    );
    return 建("div", { 类: "派-详细" }, ...块们);
  }

  async function 刷新() {
    读错了 = "";
    let 数据 = [];
    try {
      数据 = await 工具.读("/派活进度");
    } catch (错误) {
      读错了 = `派活进度读不到：${错误?.message ?? 错误}`;
      数据 = [];
    }
    行们 = 排队(数据);

    const 选中 = 详细 ? 行们.find((项) => 项.键 === String(点开参数.键)) : null;
    if (详细) {
      内容.className = "派-详细";
      if (!选中) {
        内容.replaceChildren(
          建("div", {
            类: "派-空",
            字: "这一行已经不在了：可能刚干完、或者单已经交了。关掉重开看最新的。",
          }),
        );
      } else {
        内容.replaceChildren(画详细(选中));
      }
    } else {
      画列表();
    }
    const 数 = (类型) => 行们.filter((项) => 项.类型 === 类型).length;
    设置提示(
      `帮手 ${数("帮手")}，任务 ${数("任务")}，派活 ${数("派活")}`,
      Boolean(读错了),
    );
  }

  await 刷新();
  return () => {};
}
