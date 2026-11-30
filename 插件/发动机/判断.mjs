// 判断 pi 的压缩结果算不算「卡死」。
// 卡死只有一种：因为超限（overflow）压缩，压完还不重试，而且带错误信息。
// 一次超限、压缩后救回来（会重试）不算卡死。

export function 是卡死(事件) {
  if (!事件 || typeof 事件 !== "object") return false;
  if (事件.type !== "compaction_end") return false;
  if (事件.reason !== "overflow") return false;
  if (事件.willRetry !== false) return false;
  return typeof 事件.errorMessage === "string" && 事件.errorMessage.trim().length > 0;
}
