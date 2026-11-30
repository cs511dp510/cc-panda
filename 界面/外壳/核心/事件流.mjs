// 事件流：断了就带着「上次编号」重连，服务端会把漏掉的补回来。
// 浏览器里用 EventSource，测试里换一个假的源工厂，逻辑一样。

export function 造事件流(选项 = {}) {
  const 地址 = String(选项.地址 ?? "");
  const 源工厂 = 选项.源工厂;
  if (!地址) throw new Error("事件流要写地址");
  if (typeof 源工厂 !== "function") throw new Error("事件流要一个源工厂");

  const 类型们 = [...new Set(选项.事件类型们 ?? [])];
  const 重连毫秒 = Number.isInteger(选项.重连毫秒) ? 选项.重连毫秒 : 1000;
  const 最多毫秒 = Number.isInteger(选项.最多毫秒) ? 选项.最多毫秒 : 10000;
  const 定时 = 选项.定时 ?? setTimeout;
  const 清定时 = 选项.清定时 ?? clearTimeout;
  const 本地 = new Map();
  let 源 = null;
  let 重连器 = null;
  let 已关 = false;
  let 等毫秒 = 重连毫秒;
  let 上次编号 = Number.isFinite(选项.初始编号) ? 选项.初始编号 : null;

  function 取编号(事件) {
    const 原 = 事件?.lastEventId;
    if (原 === undefined || 原 === null || 原 === "") return;
    const 数 = Number(原);
    if (Number.isFinite(数)) {
      上次编号 = 数;
      try {
        选项.存编号?.(数);
      } catch {
        // 存不上不影响收事件。
      }
    }
  }

  function 分发(名, 数据) {
    for (const 处理 of 本地.get(名) ?? []) {
      try {
        处理(数据);
      } catch (错误) {
        选项.出错?.(错误, 名);
      }
    }
  }

  function 连() {
    if (已关) return;
    let 网址;
    try {
      网址 = new URL(地址);
      if (上次编号 !== null) 网址.searchParams.set("上次编号", String(上次编号));
    } catch {
      网址 = null;
    }

    源 = 源工厂(网址 ? 网址.toString() : 地址);
    const 这一个 = 源;

    for (const 名 of 类型们) {
      这一个.addEventListener(名, (事件) => {
        if (已关 || 源 !== 这一个) return;
        取编号(事件);
        let 数据 = 事件?.data;
        if (typeof 数据 === "string") {
          try {
            数据 = JSON.parse(数据);
          } catch {
            // 不是 JSON 就原文递过去。
          }
        }
        if (名 === "重置") {
          try {
            选项.重拉?.();
          } catch {
            // 重拉失败交给下一次事件。
          }
        }
        分发(名, 数据);
      });
    }

    这一个.addEventListener("open", () => {
      if (已关 || 源 !== 这一个) return;
      等毫秒 = 重连毫秒;
      try {
        选项.连上?.();
      } catch {
        // 连上回调出错不影响收事件。
      }
    });

    这一个.addEventListener("error", () => {
      if (已关 || 源 !== 这一个) return;
      try {
        这一个.close();
      } catch {
        // 已经关了就算了。
      }
      源 = null;
      try {
        选项.断开?.();
      } catch {
        // 断开回调出错不影响重连。
      }
      if (重连器 !== null) return;
      重连器 = 定时(() => {
        重连器 = null;
        连();
      }, 等毫秒);
      等毫秒 = Math.min(最多毫秒, Math.round(等毫秒 * 1.6));
    });
  }

  return {
    开() {
      if (已关 || 源) return;
      连();
    },
    关() {
      已关 = true;
      if (重连器 !== null) {
        清定时(重连器);
        重连器 = null;
      }
      if (源) {
        try {
          源.close();
        } catch {
          // 已经断了就算了。
        }
        源 = null;
      }
      本地.clear();
    },
    订阅(事件, 处理) {
      if (typeof 事件 !== "string" || typeof 处理 !== "function") return () => {};
      if (!本地.has(事件)) 本地.set(事件, new Set());
      本地.get(事件).add(处理);
      return () => {
        本地.get(事件)?.delete(处理);
      };
    },
    取上次编号: () => 上次编号,
    现在连上了吗: () => Boolean(源),
  };
}
