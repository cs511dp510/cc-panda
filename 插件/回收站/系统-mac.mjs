// macOS 的系统废纸篓：让 Finder 把东西挪进去，能像平时一样从废纸篓拖回来。
// 别的系统以后各加一个文件；拿不到系统废纸篓时，回收站插件会自己挪进 data/回收站/。
import { execFileSync } from "node:child_process";

/** 把路径里的反斜杠和双引号转义，免得拼坏 AppleScript。 */
function 转义(文本) {
  return String(文本 ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * 挪进 macOS 的系统废纸篓。
 * 返回 {成功: true} 或 {成功: false, 原因}，不抛错，让调用方决定要不要兜底。
 */
export function 移进系统废纸篓(路径) {
  if (process.platform !== "darwin") {
    return { 成功: false, 原因: "不是 macOS，没有系统废纸篓" };
  }
  if (typeof 路径 !== "string" || !路径.trim()) {
    return { 成功: false, 原因: "路径是空的" };
  }

  const 脚本 = `tell application "Finder" to delete POSIX file "${转义(路径)}"`;
  try {
    execFileSync("osascript", ["-e", 脚本], {
      encoding: "utf8",
      timeout: 15000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { 成功: true };
  } catch (错误) {
    return {
      成功: false,
      原因: String(错误?.stderr ?? 错误?.message ?? 错误).trim() || "调用 Finder 失败",
    };
  }
}
