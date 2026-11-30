// AI 口子「叹生」：界面想和叹生说话只认口子，不直接认某个模型。
// 以后换别的 AI，照着这三样再写一个文件就行。

import { 造事件流 } from "../核心/事件流.mjs";

async function 读响应(响应) {
  const 文本 = await 响应.text();
  let 数据 = null;
  if (文本) {
    try {
      数据 = JSON.parse(文本);
    } catch {
      数据 = 文本;
    }
  }
  if (!响应.ok) {
    const 原因 =
      数据 && typeof 数据 === "object" && typeof 数据.错误 === "string"
        ? 数据.错误
        : `接口回了 ${响应.status}`;
    throw new Error(原因);
  }
  if (数据 && typeof 数据 === "object" && typeof 数据.错误 === "string") {
    throw new Error(数据.错误);
  }
  return 数据;
}

function 归一地址(地址) {
  return String(地址 ?? "").replace(/\/+$/, "");
}

export function 造叹生口子(选项 = {}) {
  const 地址 = 归一地址(选项.接口地址);
  const 取 = 选项.fetch ?? globalThis.fetch;
  const 源 = 选项.EventSource ?? globalThis.EventSource;
  if (!地址) throw new Error("叹生口子要写接口地址");
  if (typeof 取 !== "function") throw new Error("这个环境没有 fetch，叹生口子起不来");

  async function 发一句(板块, 文字, 选项 = {}) {
    const 名字 = String(板块 ?? "").trim();
    const 话 = String(文字 ?? "").trim();
    if (!名字) throw new Error("要写明哪个板块");
    const 图片 = Array.isArray(选项?.图片) ? 选项.图片 : [];
    if (!话 && 图片.length === 0) throw new Error("要说点什么");
    const 体 = { 板块: 名字, 文字: 话 };
    if (图片.length > 0) 体.图片 = 图片;
    const 响应 = await 取(`${地址}/按钮/发一句话`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(体),
    });
    return 读响应(响应);
  }

  async function 看忙闲(板块) {
    const 名字 = String(板块 ?? "").trim();
    const 响应 = await 取(`${地址}/板块`);
    const 列表 = await 读响应(响应);
    const 项 = (Array.isArray(列表) ? 列表 : []).find(
      (板) => 板?.名字 === 名字 || 板?.文件夹 === 名字,
    );
    if (!项) throw new Error(`没有这个板块：${名字}`);
    return {
      板块: 项.名字 ?? 名字,
      忙: Boolean(项.忙),
      占用: 项.占用 ?? "测不出",
      状态: 项.状态 ?? "未知",
      最近一句: 项.最近一句 ?? null,
    };
  }

  /**
   * 订阅这一路的新消息。第一次会拉一遍最近的，之后靠事件流触发增量拉取。
   * 返回取消函数。
   */
  function 回复流(板块, 处理) {
    const 名字 = String(板块 ?? "").trim();
    if (!名字) throw new Error("要写明哪个板块");
    if (typeof 处理 !== "function") throw new Error("回复流要一个处理函数");
    if (typeof 源 !== "function") throw new Error("这个环境没有 EventSource，收不了回复流");

    const 见过 = new Set();
    let 关了 = false;
    let 正在拉 = false;
    let 还要再拉 = false;
    let 当前对话编号 = null;

    async function 拉一遍(最新事件 = null) {
      if (关了) return;
      if (正在拉) {
        还要再拉 = true;
        return;
      }
      正在拉 = true;
      try {
        const 响应 = await 取(
          `${地址}/对话/${encodeURIComponent(名字)}?条数=50`,
        );
        const 数据 = await 读响应(响应);
        if (typeof 数据?.对话编号 === "string" && 数据.对话编号) {
          当前对话编号 = 数据.对话编号;
        }
        const 消息们 = Array.isArray(数据?.消息) ? 数据.消息 : [];
        for (const 条 of 消息们) {
          const 时刻 = String(条?.时间 ?? "");
          const 角色 = String(条?.角色 ?? "");
          const 文字 = String(条?.文字 ?? "");
          const 思考 = String(条?.思考 ?? "");
          // 只有思考没有文字的助手消息也要交给面板：「中间过程」要数它。
          if (!文字.trim() && !思考.trim()) continue;
          const 钥匙 = `${时刻}\u0000${角色}\u0000${文字}\u0000${思考}`;
          if (见过.has(钥匙)) continue;
          见过.add(钥匙);
          const 刚说完 =
            最新事件 &&
            条?.原文角色 === "assistant" &&
            String(最新事件?.回复 ?? "").trim() === 文字.trim();
          try {
            处理({
              板块: 数据?.板块 ?? 名字,
              角色,
              原文角色: 条?.原文角色 ?? null,
              文字,
              思考: 条?.思考 ?? null,
              思考秒数: 刚说完 ? (最新事件?.思考秒数 ?? 条?.思考秒数 ?? null) : (条?.思考秒数 ?? null),
              消息编号: 刚说完 ? (最新事件?.消息编号 ?? null) : null,
              时间: 条?.时间 ?? null,
            });
          } catch (错误) {
            选项.出错?.(错误);
          }
        }
      } catch (错误) {
        选项.出错?.(错误);
      } finally {
        正在拉 = false;
        if (还要再拉 && !关了) {
          还要再拉 = false;
          void 拉一遍();
        }
      }
    }

    const 流 = 造事件流({
      地址: `${地址}/事件`,
      源工厂: (网址) => new 源(网址),
      事件类型们: ["对话", "重置"],
      重连毫秒: 选项.重连毫秒 ?? 1000,
      最多毫秒: 选项.最多毫秒 ?? 10000,
      重拉: () => void 拉一遍(),
      出错: 选项.出错,
    });

    流.订阅("对话", (数据) => {
      if (数据?.来源 === "对话.片段") {
        // 片段上没有板块名，靠对话编号认：对不上就是别的对话在说话，不接。
        if (!当前对话编号 || 数据.对话编号 !== 当前对话编号) return;
        try {
          处理({
            板块: 名字,
            片段: true,
            对话编号: 数据.对话编号,
            消息编号: 数据.消息编号 ?? null,
            类型: 数据.类型 === "思考" ? "思考" : "字",
            增量: String(数据.增量 ?? ""),
          });
        } catch (错误) {
          选项.出错?.(错误);
        }
        return;
      }
      const 说的 = 数据?.板块 ?? 数据?.文件夹 ?? "";
      if (说的 && 说的 !== 名字) return;
      void 拉一遍(数据);
    });
    流.订阅("重置", () => void 拉一遍());
    流.开();
    void 拉一遍();

    return () => {
      关了 = true;
      流.关();
    };
  }

  return {
    名字: "叹生",
    发一句,
    回复流,
    看忙闲,
  };
}
