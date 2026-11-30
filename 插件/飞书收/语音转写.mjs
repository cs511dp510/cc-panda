// 飞书语音转文字：把飞书的 audio 消息下载下来，ffmpeg 转成 16k 单声道 wav，再交给 whisper-cli 转写。
// 只干一件事，不碰网络以外的世界：不 import 别的插件、不改别的板块、不发消息。
//
// 为什么要它：主人在飞书按住说话，以前只看到一个「[audio] 文件名」，等于没说（2026-11-19 会上定的）。
//
// 三条硬约束（写在最前面，改代码时先看这里）：
//   1. 音频原文件下载下来就留着、不删、保留原文件名 —— 出事能对账（谁说了什么，回听）。
//   2. 临时 wav 用完就删，不留一地碎文件。
//   3. **任何一步失败都不许把消息弄丢**：调用方拿到「成功:false」，照旧用原来的 [audio] 文件名往下走。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

/** 跟 核心.mjs 的 默认设置 保持一致；路径和命令一律从设置来，代码里不写死。 */
export const 默认语音设置 = {
  语音转写: true,
  语音转写超时毫秒: 60000,
  whisper命令: "whisper-cli",
  whisper模型: "~/.local/share/whisper/ggml-small.bin",
  语音目录: "data/插件/飞书收/语音",
  ffmpeg命令: "ffmpeg",
  // 给 whisper 的 --prompt：不带它，同一段普通话会被转成繁体（「你幫我把今天的備份跑一遍」），
  // 人名也会写歪（「探生」）。这句话是默认值，设置里能改（飞书收.语音提示词）。
  语音提示词: "以下是普通话的句子，用简体中文转写。人名：叹生。",
};

function 正整数(值, 兜底) {
  const 数 = Number(值);
  return Number.isInteger(数) && 数 > 0 ? 数 : 兜底;
}

/** 「~/xxx」展开成家目录；别的一律原样。模型路径常这么写，不展开就会找不到模型文件。 */
export function 展开家目录(路径) {
  const 文本 = String(路径 ?? "").trim();
  if (!文本) return "";
  if (文本 === "~") return os.homedir();
  if (文本.startsWith("~/")) return path.join(os.homedir(), 文本.slice(2));
  return 文本;
}

/** 落盘用的文件名：只用原文件名本身（去掉目录、挡住 ../），没有就用 message_id。 */
export function 安全文件名(文件名, message_id) {
  const 原 = String(文件名 ?? "").trim();
  const 底 = 原 ? path.basename(原).replace(/^\.+/, "") : "";
  if (底) return 底;
  const 编号 = String(message_id ?? "").trim();
  return 编号 ? `${编号.replace(/[^\w.-]+/g, "_")}.audio` : `语音-${Date.now()}.audio`;
}

/** whisper 的输出：去掉时间戳（-nt 本来没有，保险起见）、去掉空行，留换行。 */
export function 清理文字(输出) {
  return String(输出 ?? "")
    .split(/\r?\n/)
    .map((行) => 行.replace(/^\s*\[\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[.,]\d{3}\]\s*/, "").trim())
    .filter(Boolean)
    .join("\n");
}

/** 把 SDK 的下载应答落成文件：新版 SDK 有 writeFile，老版给流，两种都认。 */
async function 落盘(应答, 目标, 文件系统) {
  if (typeof 应答?.writeFile === "function") return 应答.writeFile(目标);
  const 数据 = 应答?.data ?? 应答;
  if (Buffer.isBuffer(数据)) {
    文件系统.writeFileSync(目标, 数据);
    return;
  }
  if (typeof 数据?.pipe === "function") {
    const { pipeline } = await import("node:stream/promises");
    await pipeline(数据, 文件系统.createWriteStream(目标));
    return;
  }
  throw new Error("拿不到音频内容（应答里既没有 writeFile 也不是流/缓冲）");
}

/**
 * 造一个转写器：async ({ message_id, file_key, file_name, 客户端, 设置值 }) =>
 *   { 成功:true, 文字, 用时毫秒, 文件 } 或 { 成功:false, 阶段, 错误, 用时毫秒 }
 *
 * 不抛错：所有异常都收成「成功:false + 阶段」，让调用方回退到原来的 [audio] 文件名。
 * 依赖都能注入（spawn / 文件系统 / 时钟），自检不联网、不装 whisper。
 */
export function 建语音转写器({ 根 = process.cwd(), spawn: 造进程 = spawn, 文件系统 = fs, 时钟 = () => Date.now() } = {}) {
  function 跑命令(命令, 参数, 超时毫秒) {
    return new Promise((决定) => {
      let 已结束 = false;
      let 计时 = null;
      const 收尾 = (结果) => {
        if (已结束) return;
        已结束 = true;
        if (计时) clearTimeout(计时);
        决定(结果);
      };
      let 子 = null;
      try {
        子 = 造进程(命令, 参数, { stdio: ["ignore", "pipe", "pipe"] });
      } catch (错误) {
        收尾({ 成功: false, 阶段: "启动命令", 错误: String(错误?.message ?? 错误).slice(0, 200) });
        return;
      }
      let 出 = "";
      let 错 = "";
      子?.stdout?.on("data", (块) => {
        出 += String(块);
      });
      子?.stderr?.on("data", (块) => {
        错 += String(块);
      });
      子?.on?.("error", (错误) => {
        const 码 = 错误?.code;
        收尾({
          成功: false,
          阶段: 码 === "ENOENT" ? "命令不存在" : "运行命令",
          错误: `${码 ? `${码} ` : ""}${错误?.message ?? 错误}`.trim().slice(0, 200),
        });
      });
      子?.on?.("close", (码, 信号) => {
        if (码 === 0) {
          收尾({ 成功: true, stdout: 出, stderr: 错 });
          return;
        }
        const 尾巴 = 错.trim().slice(0, 200);
        收尾({
          成功: false,
          阶段: "命令非零退出",
          错误: `退出码 ${码 ?? "?"}${信号 ? `/${信号}` : ""}${尾巴 ? `：${尾巴}` : ""}`,
        });
      });
      计时 = setTimeout(() => {
        try {
          子?.kill?.("SIGKILL");
        } catch {
          // 杀不掉也照样判超时，别把整条消息卡在这。
        }
        收尾({ 成功: false, 阶段: "超时", 错误: `超过 ${超时毫秒}ms 没跑完` });
      }, 超时毫秒);
    });
  }

  return async function 转写({ message_id, file_key, file_name, 客户端, 设置值 = 默认语音设置 } = {}) {
    const 开始 = 时钟();
    const 超时毫秒 = 正整数(设置值?.语音转写超时毫秒, 默认语音设置.语音转写超时毫秒);
    const 目录设置 = String(设置值?.语音目录 ?? 默认语音设置.语音目录).trim() || 默认语音设置.语音目录;
    const 目录 = path.isAbsolute(目录设置) ? 目录设置 : path.join(根, 目录设置);
    const 原文件 = path.join(目录, 安全文件名(file_name, message_id));
    const wav = `${原文件}.16k.wav`;
    const 失败 = (阶段, 错误) => ({
      成功: false,
      阶段,
      错误: String(错误?.message ?? 错误 ?? "").slice(0, 200),
      用时毫秒: Math.max(0, 时钟() - 开始),
    });

    try {
      文件系统.mkdirSync(目录, { recursive: true });
    } catch (错误) {
      return 失败("建目录", 错误);
    }

    // 1) 下载原文件：保留原文件名、不删。
    const 资源 = 客户端?.im?.v1?.messageResource;
    if (typeof 资源?.get !== "function") return 失败("下载", "客户端没有 messageResource.get，拿不到音频");
    if (!message_id || !file_key) return 失败("下载", "缺 message_id 或 file_key");
    try {
      const 应答 = await 资源.get({ path: { message_id, file_key }, params: { type: "file" } });
      await 落盘(应答, 原文件, 文件系统);
    } catch (错误) {
      return 失败("下载", 错误);
    }

    try {
      // 2) 转码：16k 单声道 wav（whisper 只吃这个）。
      const 转码 = await 跑命令(
        String(设置值?.ffmpeg命令 ?? 默认语音设置.ffmpeg命令),
        ["-y", "-i", 原文件, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav],
        超时毫秒,
      );
      if (!转码.成功) return 失败(`转码：${转码.阶段}`, 转码.错误);

      // 3) 转写：whisper-cli，-nt 不要时间戳，--prompt 钉住简体和人名。
      const 模型 = 展开家目录(设置值?.whisper模型 ?? 默认语音设置.whisper模型);
      // 提示词取设置；取不到或空着就用默认那句（空着一律回默认，别把空串递给 whisper）。
      const 提示词 = String(设置值?.语音提示词 ?? "").trim() || 默认语音设置.语音提示词;
      const 结果 = await 跑命令(
        String(设置值?.whisper命令 ?? 默认语音设置.whisper命令),
        ["-m", 模型, "-l", "zh", "-f", wav, "-nt", "--prompt", 提示词],
        超时毫秒,
      );
      if (!结果.成功) return 失败(`转写：${结果.阶段}`, 结果.错误);
      const 文字 = 清理文字(结果.stdout);
      if (!文字) return 失败("转写", "whisper 跑通了但转出来是空的");
      return { 成功: true, 文字, 用时毫秒: Math.max(0, 时钟() - 开始), 文件: 原文件 };
    } finally {
      // 临时 wav 用完就删；原文件留着对账。
      try {
        文件系统.unlinkSync(wav);
      } catch {
        // 没有就没有（超时被 kill 掉时可能还没生成），不留痕。
      }
    }
  };
}
