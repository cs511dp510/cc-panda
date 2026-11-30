// 测试用的假模型回答。
// 注意：回答要写成「用到时才生成」的函数。事先生成好的回答时间戳会早于压缩，
// pi 会当成旧消息跳过，就测不出卡死了。
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai";

export const 超限文字 = "prompt is too long: 300000 tokens > 200000 maximum";

/** 把 {文字: "..."}、{工具: "write", 参数: {...}} 或 {超限: true} 变成假模型排队用的一步。 */
export function 造回答(条目) {
  if (typeof 条目 === "string") {
    const 文字 = 条目;
    return () => fauxAssistantMessage([fauxText(文字)]);
  }

  if (!条目 || typeof 条目 !== "object" || Array.isArray(条目)) {
    throw new Error("假回答每一条都得是 {文字}、{工具, 参数} 或 {超限: true}");
  }

  if (条目.超限 === true) {
    return () =>
      fauxAssistantMessage([], {
        stopReason: "error",
        errorMessage: 超限文字,
      });
  }

  if (typeof 条目.工具 === "string" && 条目.工具.trim()) {
    const 工具 = 条目.工具.trim();
    const 参数 = 条目.参数 ?? {};
    if (!参数 || typeof 参数 !== "object" || Array.isArray(参数)) {
      throw new Error("假回答里的「参数」得是一个对象");
    }
    return () => fauxAssistantMessage([fauxToolCall(工具, 参数)], { stopReason: "toolUse" });
  }

  if (typeof 条目.文字 !== "string") {
    throw new Error("假回答每一条都得有「文字」（字符串）、「工具」（名字）或者「超限: true」");
  }

  const 文字 = 条目.文字;
  return () => fauxAssistantMessage([fauxText(文字)]);
}
