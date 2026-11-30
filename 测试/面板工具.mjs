// 面板测试用的小号假页面和小号假工具：只实现面板真用到的那点东西。
// 不装 jsdom，也不开浏览器；跑得快，坏了能一眼看出哪一步。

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
    this.style = {};
  }

  get tagName() {
    return this.标签.toUpperCase();
  }

  get children() {
    return this.子们;
  }

  get childNodes() {
    return this.子们;
  }

  get innerHTML() {
    return this.内部html ?? "";
  }

  set innerHTML(值) {
    // 面板里只有「演示块」会往 innerHTML 里塞东西：这里给个够用的解析。
    // 只认完整的标签对，残缺片段跟浏览器一样丢掉（演示块坏了要显示占位）。
    const 串 = String(值 ?? "");
    this.子们 = [];
    this.文本 = "";
    this.内部html = 串;
    for (const 节点 of 解演示html(this.文档, 串)) this.append(节点);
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

  append(...子们) {
    for (const 子 of 子们.flat(Infinity)) {
      if (子 === null || 子 === undefined) continue;
      const 节点 = typeof 子 === "string" ? this.文档.createTextNode(子) : 子;
      节点.父 = this;
      this.子们.push(节点);
    }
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

  remove() {
    const 位 = this.父?.子们?.indexOf(this) ?? -1;
    if (位 >= 0) this.父.子们.splice(位, 1);
    this.父 = null;
  }

  focus() {
    // 测试里不需要焦点。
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

const 演示元素 = /<([a-zA-Z][\w-]*)((?:\s+[^<>]*?)?)\s*\/>|<([a-zA-Z][\w-]*)((?:\s+[^<>]*?)?)\s*>([\s\S]*?)<\/\3\s*>/g;

/** 把一小段 HTML 解成节点：完整的标签对才建节点，残缺的丢掉（够演示块的测试用）。 */
function 解演示html(文档, 串) {
  const 结果 = [];
  for (const 匹配 of String(串 ?? "").matchAll(演示元素)) {
    const 标签 = 匹配[1] ?? 匹配[3];
    const 属性串 = 匹配[2] ?? 匹配[4] ?? "";
    const 节点 = 文档.createElement(标签);
    for (const 属性 of 属性串.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      const 名 = 属性[1];
      const 值 = 属性[2] ?? 属性[3] ?? 属性[4] ?? "";
      if (名 === "class") 节点.className = 值;
      else 节点.setAttribute(名, 值);
    }
    const 内部 = 匹配[5] ?? "";
    const 文字 = 内部.replace(/<[^<>]*>/g, "").trim();
    if (文字) 节点.文本 = 文字;
    结果.push(节点);
  }
  return 结果;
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
    复制: [],
    记: [],
    顺序: [],
  };
}

function 解析读(假数据, 路径) {
  const 网址 = new URL(路径, "http://叹生");
  const 路径名 = decodeURIComponent(网址.pathname);

  if (路径名 === "/板块") return 假数据.板块 ?? [];
  if (路径名 === "/可选模型") {
    return (
      假数据.可选模型 ?? [
        {
          提供方: "假",
          型号: "假",
          名字: "演示模型",
          存在: true,
          能看图: true,
          思考档位: ["off", "low", "medium", "high"],
          登录了: true,
        },
        {
          提供方: "opencode-go",
          型号: "deepseek-v4.1-flash",
          名字: "DeepSeek",
          存在: true,
          能看图: false,
          思考档位: ["off", "low", "medium", "high"],
          登录了: false,
        },
      ]
    );
  }
  if (路径名 === "/要你处理") return 假数据.要你处理 ?? [];
  if (路径名 === "/等审截图") return { 数据网址: "data:image/png;base64," };
  if (路径名 === "/消息") return 假数据.消息 ?? [];
  if (路径名 === "/台账") return 假数据.台账 ?? { 板块: [] };
  if (路径名 === "/待发") return 假数据.待发 ?? [];
  if (路径名 === "/待办") return 假数据.待办 ?? [];

  if (路径名.startsWith("/对话/")) {
    const 板块 = decodeURIComponent(路径名.slice("/对话/".length));
    return {
      板块,
      模型: 假数据.模型 ?? null,
      思考: 假数据.思考 ?? null,
      消息: 假数据.对话们?.[板块] ?? [],
    };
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

  if (路径名 === "/派活进度") {
    return 假数据.派活进度 ?? [];
  }

  if (路径名.startsWith("/页面/")) {
    const 板块 = decodeURIComponent(路径名.slice("/页面/".length));
    return 假数据.页面?.[板块] ?? {};
  }

  throw new Error(`假工具不认识这个读：${路径}`);
}

function 造口子(工具, 当前, 假数据) {
  const 板块 = String(当前?.页面的AI?.板块 || 当前?.板块 || "");
  return {
    名字: "叹生",
    发一句(文字, 选项 = {}) {
      const 参数 = { 板块, 文字: String(文字 ?? "") };
      if (Array.isArray(选项?.图片) && 选项.图片.length > 0) 参数.图片 = 选项.图片;
      return 工具.点("发一句话", 参数);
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
              思考: 条?.思考 ?? null,
              思考秒数: 条?.思考秒数 ?? null,
              时间: 条?.时间 ?? null,
            });
          }
        } catch {
          // 假工具读不到就当没有对话；面板自己会显示空状态。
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
    复制: async (文字) => {
      记录.复制.push(String(文字));
      return { 复制了: true };
    },
    当前,
    get 口子() {
      return 造口子(工具, 当前, 假数据);
    },
  };
  return { 工具, 记录 };
}
