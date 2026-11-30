// 外壳收到面板的工具请求时，每次都对照面板.json 检查一遍。
// 没声明过的东西一律拒绝，并把原因原样告诉面板。

import { 事件名, 路径在说明里 } from "./面板说明.mjs";

export function 允许工具调用({ 说明, 工具, 参数 = {}, 当前板块, 按钮名单 } = {}) {
  const 清单 = 说明 ?? {};
  const 名字 = String(工具 ?? "");

  if (名字 === "读") {
    const 路径 = typeof 参数.路径 === "string" ? 参数.路径 : "";
    if (!路径) return { 允许: false, 原因: "读什么？要写「路径」" };
    if (!路径在说明里(路径, 清单.读, 当前板块)) {
      return { 允许: false, 原因: `面板没在说明里声明要读：${路径}` };
    }
    return { 允许: true };
  }

  if (名字 === "点") {
    const 按钮 = typeof 参数.按钮 === "string" ? 参数.按钮.trim() : "";
    if (!按钮) return { 允许: false, 原因: "点哪个按钮？要写「按钮」" };
    const 声明过 = Array.isArray(清单.按钮) && 清单.按钮.includes(按钮);
    if (!声明过) return { 允许: false, 原因: `面板没在说明里声明要用按钮：${按钮}` };
    if (按钮名单 instanceof Set && !按钮名单.has(按钮)) {
      return { 允许: false, 原因: `按钮不在接口白名单里：${按钮}` };
    }
    return { 允许: true };
  }

  if (名字 === "订阅") {
    const 要的 = typeof 参数.事件 === "string" ? 参数.事件.trim() : "";
    if (!要的) return { 允许: false, 原因: "订阅什么事件？要写「事件」" };
    const 真正 = 事件名(要的);
    if (!真正) return { 允许: false, 原因: `不认识的事件：${要的}` };
    const 声明过 = (Array.isArray(清单.订阅) ? 清单.订阅 : []).some(
      (项) => 事件名(项) === 真正,
    );
    if (!声明过) return { 允许: false, 原因: `面板没在说明里声明要订阅：${要的}` };
    return { 允许: true, 事件: 真正 };
  }

  if (["记", "取", "标题小字", "点开", "日志", "复制", "口子"].includes(名字)) {
    return { 允许: true };
  }

  return { 允许: false, 原因: `外壳不认识这个工具：${名字}` };
}
