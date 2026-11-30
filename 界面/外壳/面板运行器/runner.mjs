// 面板 iframe 里的运行器：拿主题、拿工具、加载面板代码。
// 面板只能用外壳给的工具；联网被 CSP 和 sandbox 一起拦掉。

import { 面板地址 } from "../核心/地址.mjs";

const 参数 = new URLSearchParams(location.search);
const 类型 = 参数.get("类型") ?? "";
const 入口 = 参数.get("入口") ?? "index.js";
const 模式 = 参数.get("模式") ?? "格";
const 编号 = 参数.get("编号") ?? "";

const 正文 = document.getElementById("正文");
let 当前 = null;
let 设置 = {};
let 说明 = null;
let 主题 = {};
let 开始过 = false;
let 清理函数 = null;
let 请求号 = 0;
let 订阅号 = 0;
const 等待 = new Map();
const 订阅们 = new Map();

function 发(数据) {
  try {
    window.parent.postMessage(数据, "*");
  } catch {
    // 外壳已经不在了。
  }
}

function 原因文字(错误) {
  if (错误 && typeof 错误 === "object" && typeof 错误.message === "string") return 错误.message;
  return String(错误 ?? "不知道出了什么错");
}

function 报错(错误) {
  发({ 类型: "叹生面板出错", 原因: 原因文字(错误) });
}

function 请求(工具, 参数对象) {
  return new Promise((解决, 拒绝) => {
    请求号 += 1;
    const 本次 = 请求号;
    const 定时 = setTimeout(() => {
      等待.delete(本次);
      拒绝(new Error("外壳 10 秒没回话"));
    }, 10000);
    等待.set(本次, {
      解决(值) {
        clearTimeout(定时);
        解决(值);
      },
      拒绝(错误) {
        clearTimeout(定时);
        拒绝(new Error(原因文字(错误)));
      },
    });
    发({ 类型: "叹生面板要", 请求编号: 本次, 工具, 参数: 参数对象 });
  });
}

function 订阅(事件, 处理) {
  if (typeof 事件 !== "string" || typeof 处理 !== "function") return () => {};
  订阅号 += 1;
  const 本次 = 订阅号;
  订阅们.set(本次, { 事件, 处理 });
  发({ 类型: "叹生面板订阅", 请求编号: 本次, 事件 });
  return () => {
    订阅们.delete(本次);
    发({ 类型: "叹生面板取消订阅", 请求编号: 本次 });
  };
}

function 应用主题() {
  if (!主题 || typeof 主题 !== "object") return;
  for (const [键, 值] of Object.entries(主题)) {
    if (值 === undefined || 值 === null) continue;
    document.documentElement.style.setProperty(键, String(值));
  }
  document.documentElement.style.colorScheme = 当前?.主题?.深浅 === "深" ? "dark" : "light";
}

function 当前板块() {
  return 当前?.板块 ?? "";
}

function 口子() {
  const 已见 = new Set();
  return {
    名字: "叹生",
    发一句(文字, 选项 = {}) {
      const 参数 = { 板块: 当前板块(), 文字: String(文字 ?? "") };
      if (Array.isArray(选项?.图片) && 选项.图片.length > 0) 参数.图片 = 选项.图片;
      return 请求("点", { 按钮: "发一句话", 参数 });
    },
    async 看忙闲() {
      const 列表 = await 请求("读", { 路径: "/板块" });
      const 项 = (Array.isArray(列表) ? 列表 : []).find(
        (板) => 板?.名字 === 当前板块() || 板?.文件夹 === 当前板块(),
      );
      if (!项) throw new Error(`没有这个板块：${当前板块()}`);
      return {
        板块: 项.名字 ?? 当前板块(),
        忙: Boolean(项.忙),
        占用: 项.占用 ?? "测不出",
        状态: 项.状态 ?? "未知",
        最近一句: 项.最近一句 ?? null,
      };
    },
    回复流(处理) {
      if (typeof 处理 !== "function") throw new Error("回复流要一个处理函数");
      let 关了 = false;
      let 当前对话编号 = null;
      async function 拉(最新事件 = null) {
        if (关了) return;
        try {
          const 数据 = await 请求("读", {
            路径: `/对话/${encodeURIComponent(当前板块())}?条数=50`,
          });
          if (typeof 数据?.对话编号 === "string" && 数据.对话编号) {
            当前对话编号 = 数据.对话编号;
          }
          for (const 条 of Array.isArray(数据?.消息) ? 数据.消息 : []) {
            const 文字 = String(条?.文字 ?? "");
            const 思考 = String(条?.思考 ?? "");
            // 只有思考没有文字的助手消息也要交给面板：「中间过程」要数它。
            if (!文字.trim() && !思考.trim()) continue;
            const 钥匙 = `${条?.时间 ?? ""}\u0000${条?.角色 ?? ""}\u0000${文字}\u0000${思考}`;
            if (已见.has(钥匙)) continue;
            已见.add(钥匙);
            const 刚说完 =
              最新事件 &&
              条?.原文角色 === "assistant" &&
              String(最新事件?.回复 ?? "").trim() === 文字.trim();
            try {
              处理({
                板块: 数据?.板块 ?? 当前板块(),
                角色: 条?.角色 ?? "",
                原文角色: 条?.原文角色 ?? null,
                文字,
                思考: 条?.思考 ?? null,
                思考秒数: 刚说完 ? (最新事件?.思考秒数 ?? 条?.思考秒数 ?? null) : (条?.思考秒数 ?? null),
                消息编号: 刚说完 ? (最新事件?.消息编号 ?? null) : null,
                时间: 条?.时间 ?? null,
              });
            } catch (错误) {
              报错(错误);
            }
          }
        } catch (错误) {
          报错(错误);
        }
      }
      const 取消 = 订阅("对话里新的一句", (数据) => {
        if (数据?.来源 === "对话.片段") {
          // 片段上没有板块名，靠对话编号认。
          if (!当前对话编号 || 数据.对话编号 !== 当前对话编号) return;
          try {
            处理({
              板块: 当前板块(),
              片段: true,
              对话编号: 数据.对话编号,
              消息编号: 数据.消息编号 ?? null,
              类型: 数据.类型 === "思考" ? "思考" : "字",
              增量: String(数据.增量 ?? ""),
            });
          } catch (错误) {
            报错(错误);
          }
          return;
        }
        void 拉(数据);
      });
      void 拉();
      return () => {
        关了 = true;
        取消();
      };
    },
  };
}

const 工具 = {
  读: (路径) => 请求("读", { 路径 }),
  订阅,
  点: (按钮, 参数对象 = {}) => 请求("点", { 按钮, 参数: 参数对象 }),
  记: (键, 值) => 请求("记", { 键, 值 }),
  取: (键) => 请求("取", { 键 }),
  标题小字: (文字) => 发({ 类型: "叹生面板小字", 文字: String(文字 ?? "") }),
  点开: (参数对象 = {}) => 发({ 类型: "叹生面板点开", 参数: 参数对象 }),
  // 把一段文字带去对话框问 AI（打开外壳的问答层并预填）。
  聊一聊: (文字) => 发({ 类型: "叹生面板聊一聊", 文字: String(文字 ?? "") }),
  复制: (文字) => 请求("复制", { 文字: String(文字 ?? "") }),
  日志: (文字) => 发({ 类型: "叹生面板日志", 文字: String(文字 ?? "") }),
  get 当前() {
    return 当前;
  },
  get 口子() {
    return 口子();
  },
};

function 入口地址() {
  return 面板地址(类型, String(入口).split("/"));
}

async function 开始() {
  if (开始过) return;
  开始过 = true;
  try {
    const 模块 = await import(`${入口地址()}?v=${Date.now()}`);
    if (typeof 模块.default !== "function") {
      throw new Error("面板没有默认导出的渲染函数");
    }
    清理函数 = await 模块.default(正文, 设置, 工具);
    if (typeof 清理函数 === "function") {
      window.addEventListener("beforeunload", () => {
        try {
          清理函数();
        } catch {
          // 清理出错也不影响关面板。
        }
      });
    }
    发({ 类型: "叹生面板好了" });
  } catch (错误) {
    报错(错误);
  }
}

window.addEventListener("message", (事件) => {
  if (事件.source !== window.parent) return;
  const 数据 = 事件.data;
  if (!数据 || typeof 数据 !== "object") return;

  if (数据.类型 === "叹生面板初始化") {
    主题 = 数据.主题 ?? {};
    设置 = 数据.设置 ?? {};
    当前 = 数据.当前 ?? {};
    说明 = 数据.说明 ?? null;
    应用主题();
    void 开始();
    return;
  }

  if (数据.类型 === "叹生面板主题") {
    主题 = 数据.主题 ?? {};
    应用主题();
    return;
  }

  if (数据.类型 === "叹生面板回") {
    const 等 = 等待.get(数据.请求编号);
    if (!等) return;
    等待.delete(数据.请求编号);
    if (数据.错误) 等.拒绝(new Error(String(数据.错误)));
    else 等.解决(数据.结果);
    return;
  }

  if (数据.类型 === "叹生面板事件") {
    for (const 项 of 订阅们.values()) {
      if (项.事件 !== 数据.事件) continue;
      try {
        项.处理(数据.数据);
      } catch (错误) {
        报错(错误);
      }
    }
    return;
  }

  if (数据.类型 === "叹生面板按键" && 数据.键 === "发送") {
    window.dispatchEvent(new CustomEvent("叹生:发送"));
  }
});

window.addEventListener("unhandledrejection", (事件) => {
  报错(事件.reason);
});

发({ 类型: "叹生面板就绪", 类型名: 类型, 模式, 编号 });
