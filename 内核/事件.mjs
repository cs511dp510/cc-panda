// 事件：用 Node 自带的 EventEmitter 包一层。
// 三条：没人订阅不报错；订阅方抛错被接住、记日志，不影响发事件的人和别的订阅方；每个事件记一行日志。
import { EventEmitter } from "node:events";
import { 截短 } from "./日志.mjs";

export function 建事件总线({ 日志 } = {}) {
  const 发射器 = new EventEmitter();
  // 插件多了订阅就多，别因为超过 10 个就报警告。
  发射器.setMaxListeners(1000);

  function 记错误(名, 错误) {
    日志?.写("错误", `订阅「${名}」的处理函数出错：${错误?.message ?? String(错误)}`, {
      事件: 名,
      栈: 错误?.stack,
    });
  }

  /** 订阅一个事件，返回取消函数。 */
  function 订阅(名, 处理函数) {
    if (typeof 处理函数 !== "function") throw new Error(`订阅「${名}」要传一个函数`);

    const 包一层 = (数据) => {
      try {
        const 结果 = 处理函数(数据);
        if (结果 && typeof 结果.then === "function") {
          结果.catch((错误) => 记错误(名, 错误));
        }
      } catch (错误) {
        记错误(名, 错误);
      }
    };

    发射器.on(名, 包一层);
    return () => 发射器.off(名, 包一层);
  }

  /** 广播一个事件。数据只用来记日志，原样交给订阅方。 */
  function 发(名, 数据, 谁 = "未知") {
    日志?.事件(谁, 名, 数据);
    // EventEmitter 同步调用；订阅方都被包过，抛错不会漏出来。
    发射器.emit(名, 数据);
  }

  return {
    订阅,
    发,
    发事件: 发,
    监听数(名) {
      return 发射器.listenerCount(名);
    },
    摘要(数据) {
      return 截短(数据);
    },
  };
}
