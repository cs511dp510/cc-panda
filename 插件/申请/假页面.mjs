// 检查面板时用的小号假页面：不开浏览器，也能确认自带假数据能把面板画出来。
// 只实现面板真用到的那点东西；和测试里的假页面是两套，避免生产代码依赖测试目录。

class 假节点 {
  constructor(标签 = "div", 文档 = null) {
    this.标签 = 标签;
    this.文档 = 文档;
    this.子们 = [];
    this.父 = null;
    this.文本 = "";
    this.属性 = {};
    this.dataset = {};
    this.类们 = [];
    this.监听 = new Map();
    this.值 = "";
    this.禁用 = false;
    this.隐藏 = false;
    this.标题 = "";
    this.id = "";
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.style = {
      setProperty() {},
      removeProperty() {},
      getPropertyValue() {
        return "";
      },
    };
  }

  get tagName() {
    return this.标签.toUpperCase();
  }

  get children() {
    return this.子们;
  }

  get className() {
    return this.类们.join(" ");
  }

  set className(值) {
    this.类们 = String(值 ?? "")
      .split(/\s+/)
      .filter(Boolean);
  }

  get classList() {
    const 自己 = this;
    return {
      add(...类们) {
        for (const 类 of 类们) if (!自己.类们.includes(类)) 自己.类们.push(类);
      },
      remove(...类们) {
        自己.类们 = 自己.类们.filter((项) => !类们.includes(项));
      },
      toggle(类, 开关) {
        const 有 = 自己.类们.includes(类);
        const 要 = 开关 === undefined ? !有 : Boolean(开关);
        if (要 && !有) 自己.类们.push(类);
        if (!要 && 有) 自己.类们 = 自己.类们.filter((项) => 项 !== 类);
        return 要;
      },
      contains(类) {
        return 自己.类们.includes(类);
      },
    };
  }

  get value() {
    return this.值;
  }

  set value(值) {
    this.值 = String(值 ?? "");
  }

  get disabled() {
    return this.禁用;
  }

  set disabled(值) {
    this.禁用 = Boolean(值);
  }

  get hidden() {
    return this.隐藏;
  }

  set hidden(值) {
    this.隐藏 = Boolean(值);
  }

  get title() {
    return this.标题;
  }

  set title(值) {
    this.标题 = String(值 ?? "");
  }

  get textContent() {
    return this.文本 + this.子们.map((子) => 子.textContent).join("");
  }

  set textContent(值) {
    this.子们 = [];
    this.文本 = String(值 ?? "");
  }

  get innerText() {
    return this.textContent;
  }

  set innerText(值) {
    this.textContent = 值;
  }

  append(...子们) {
    for (const 子 of 子们.flat(Infinity)) {
      if (子 === null || 子 === undefined) continue;
      const 节点 = typeof 子 === "string" ? this.文档.createTextNode(子) : 子;
      节点.父 = this;
      this.子们.push(节点);
    }
  }

  appendChild(子) {
    this.append(子);
    return 子;
  }

  replaceChildren(...子们) {
    this.子们 = [];
    this.文本 = "";
    this.append(...子们);
  }

  setAttribute(名, 值) {
    const 文本 = String(值 ?? "");
    this.属性[名] = 文本;
    if (名.startsWith("data-")) this.dataset[名.slice("data-".length)] = 文本;
  }

  getAttribute(名) {
    return Object.hasOwn(this.属性, 名) ? this.属性[名] : null;
  }

  addEventListener(类型, 处理) {
    if (typeof 处理 !== "function") return;
    if (!this.监听.has(类型)) this.监听.set(类型, new Set());
    this.监听.get(类型).add(处理);
  }

  removeEventListener(类型, 处理) {
    this.监听.get(类型)?.delete(处理);
  }

  dispatchEvent(事件) {
    事件.target ??= this;
    for (const 处理 of [...(this.监听.get(事件.type) ?? [])]) 处理(事件);
    if (!事件.已停 && this.父) this.父.dispatchEvent(事件);
    return true;
  }

  click() {
    return this.dispatchEvent(造事件("click"));
  }

  focus() {
    // 检查渲染不需要焦点。
  }

  querySelectorAll(选择器) {
    const 结果 = [];
    const 走 = (节点) => {
      for (const 子 of 节点.子们) {
        if (子.匹配(选择器)) 结果.push(子);
        走(子);
      }
    };
    走(this);
    return 结果;
  }

  querySelector(选择器) {
    return this.querySelectorAll(选择器)[0] ?? null;
  }

  匹配(选择器) {
    const 选 = String(选择器 ?? "").trim();
    if (!选) return false;
    if (选.startsWith("#")) return this.id === 选.slice(1);
    if (选.startsWith(".")) return this.类们.includes(选.slice(1));
    const 属性匹配 = /^([a-zA-Z0-9-]*)?\[data-([^\]=]+)(?:="([^"]*)")?\]$/.exec(选);
    if (属性匹配) {
      const 标签 = 属性匹配[1];
      if (标签 && this.标签.toLowerCase() !== 标签.toLowerCase()) return false;
      const 键 = 属性匹配[2];
      if (!Object.hasOwn(this.dataset, 键)) return false;
      return 属性匹配[3] === undefined || this.dataset[键] === 属性匹配[3];
    }
    return this.标签.toLowerCase() === 选.toLowerCase();
  }
}

function 造事件(类型, 额外 = {}) {
  return {
    type: 类型,
    target: null,
    已停: false,
    preventDefault() {},
    stopPropagation() {
      this.已停 = true;
    },
    ...额外,
  };
}

export function 造假文档() {
  const 文档 = {
    head: null,
    body: null,
    documentElement: null,
    createElement(标签) {
      return new 假节点(标签, 文档);
    },
    createTextNode(文本) {
      const 节点 = new 假节点("#text", 文档);
      节点.文本 = String(文本 ?? "");
      return 节点;
    },
    createDocumentFragment() {
      return new 假节点("#fragment", 文档);
    },
    getElementById(id) {
      return 文档.documentElement.querySelector(`#${id}`);
    },
  };
  文档.documentElement = new 假节点("html", 文档);
  文档.head = new 假节点("head", 文档);
  文档.body = new 假节点("body", 文档);
  文档.documentElement.append(文档.head, 文档.body);
  return 文档;
}

/** 把全局 document/window 换成假的；返回恢复函数。 */
export function 装假页面() {
  const 文档 = 造假文档();
  const 原来有文档 = Object.hasOwn(globalThis, "document");
  const 原来有窗口 = Object.hasOwn(globalThis, "window");
  const 原文档 = globalThis.document;
  const 原窗口 = globalThis.window;
  globalThis.document = 文档;
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    matchMedia() {
      return { matches: false, addEventListener() {}, removeEventListener() {} };
    },
  };
  return {
    文档,
    恢复() {
      if (原来有文档) globalThis.document = 原文档;
      else delete globalThis.document;
      if (原来有窗口) globalThis.window = 原窗口;
      else delete globalThis.window;
    },
  };
}

export function 造记录() {
  return {
    读: [],
    点: [],
    订阅: [],
    取消: 0,
    小字: [],
    点开: [],
    日志: [],
    记: [],
    顺序: [],
  };
}

function 解析读(假数据, 路径) {
  const 网址 = new URL(路径, "http://叹生");
  const 路径名 = decodeURIComponent(网址.pathname);

  if (路径名 === "/板块") return 假数据.板块 ?? [];
  if (路径名 === "/要你处理") return 假数据.要你处理 ?? [];
  if (路径名 === "/派活进度") return 假数据.派活进度 ?? [];
  if (路径名 === "/消息") return 假数据.消息 ?? [];
  if (路径名 === "/台账") return 假数据.台账 ?? { 板块: [] };
  if (路径名 === "/待发") return 假数据.待发 ?? [];
  if (路径名 === "/待办") return 假数据.待办 ?? [];
  if (路径名 === "/能力更新") return 假数据.能力更新 ?? [];
  if (路径名 === "/最近定了什么") return 假数据.最近定了什么 ?? [];
  if (路径名 === "/页面") return 假数据.页面们 ?? [];

  if (路径名.startsWith("/对话/")) {
    const 板块 = decodeURIComponent(路径名.slice("/对话/".length));
    return { 板块, 消息: 假数据.对话们?.[板块] ?? [] };
  }

  if (路径名.startsWith("/页面/")) {
    const 板块 = decodeURIComponent(路径名.slice("/页面/".length));
    return 假数据.页面?.[板块] ?? {};
  }

  if (路径名 === "/文件") {
    const 文件路径 = 网址.searchParams.get("路径") ?? "";
    const 内容 = 假数据.文件?.[文件路径];
    if (内容 === undefined) throw new Error(`假数据里没有这个文件：${文件路径}`);
    return { 通过: true, 路径: 文件路径, 内容 };
  }

  if (路径名 === "/目录") {
    const 目录路径 = 网址.searchParams.get("路径") ?? "";
    return { 通过: true, 路径: 目录路径, 项: 假数据.目录?.[目录路径] ?? [] };
  }

  throw new Error(`假工具不认识这个读：${路径}`);
}

function 造口子(工具, 当前, 假数据) {
  const 板块 = String(当前?.页面的AI?.板块 || 当前?.板块 || "");
  return {
    名字: "叹生",
    发一句(文字) {
      return 工具.点("发一句话", { 板块, 文字: String(文字 ?? "") });
    },
    async 看忙闲() {
      const 列表 = await 工具.读("/板块");
      const 项 = (Array.isArray(列表) ? 列表 : []).find(
        (板) => 板?.名字 === 板块 || 板?.文件夹 === 板块,
      );
      if (!项) throw new Error(`没有这个板块：${板块}`);
      return {
        板块: 项.名字 ?? 板块,
        忙: Boolean(项.忙),
        占用: 项.占用 ?? "测不出",
        状态: 项.状态 ?? "未知",
        最近一句: 项.最近一句 ?? null,
      };
    },
    回复流(处理) {
      if (typeof 处理 !== "function") throw new Error("回复流要一个处理函数");
      const 取消 = 工具.订阅("对话里新的一句", () => {});
      void (async () => {
        try {
          const 数据 = await 工具.读(`/对话/${encodeURIComponent(板块)}?条数=50`);
          for (const 条 of 数据.消息 ?? []) {
            处理({
              板块: 数据.板块 ?? 板块,
              角色: 条?.角色 ?? "",
              原文角色: 条?.原文角色 ?? null,
              文字: String(条?.文字 ?? ""),
              时间: 条?.时间 ?? null,
            });
          }
        } catch {
          // 假数据没有对话就当空，面板自己会显示空状态。
        }
      })();
      return 取消;
    },
  };
}

/** 造一份面板用的假接口：读、点、订阅、小字、点开都记下来。 */
export function 造假工具({ 假数据 = {}, 当前 = {}, 记录 = 造记录() } = {}) {
  const 工具 = {
    读: async (路径) => {
      记录.读.push(String(路径));
      记录.顺序.push({ 类型: "读", 值: String(路径) });
      return 解析读(假数据, 路径);
    },
    点: async (按钮, 参数 = {}) => {
      记录.点.push({ 按钮: String(按钮), 参数 });
      记录.顺序.push({ 类型: "点", 值: String(按钮) });
      const 结果 = 假数据.按钮结果?.[按钮];
      if (结果?.__错误) throw new Error(String(结果.__错误));
      return 结果 ?? { 好了: true };
    },
    订阅: (事件, 处理) => {
      记录.订阅.push(String(事件));
      记录.顺序.push({ 类型: "订阅", 值: String(事件) });
      const 编号 = 记录.订阅.length;
      const 取消 = () => {
        记录.取消 += 1;
      };
      取消.编号 = 编号;
      取消.处理 = 处理;
      return 取消;
    },
    记: async (键, 值) => {
      记录.记.push([键, 值]);
      return { 记好了: true };
    },
    取: async () => null,
    标题小字: (文字) => {
      记录.小字.push(String(文字));
    },
    点开: (参数 = {}) => {
      记录.点开.push(参数);
    },
    日志: (文字) => {
      记录.日志.push(String(文字));
    },
    当前,
    get 口子() {
      return 造口子(工具, 当前, 假数据);
    },
  };
  return { 工具, 记录 };
}

export { 造事件 };
