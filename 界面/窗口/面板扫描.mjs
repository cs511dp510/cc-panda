// 窗口主进程扫 界面/面板/：只读每个面板的 面板.json，不合规矩的不加载。
// 目录一变就重扫，不重启窗口、不重新打包。

import fs from "node:fs";
import path from "node:path";
import { 规整说明 } from "../外壳/核心/面板说明.mjs";

function 在目录里(目录, 目标) {
  const 根 = path.resolve(目录);
  return 目标 === 根 || 目标.startsWith(根 + path.sep);
}

export function 读按钮名单(文件) {
  try {
    const 内容 = JSON.parse(fs.readFileSync(文件, "utf8"));
    return new Set(Object.keys(内容?.按钮 ?? {}));
  } catch {
    return new Set();
  }
}

/** 扫一遍。返回 {面板, 问题, 时间}；问题里写清哪个文件夹、哪一条不合规矩。 */
export function 扫面板({ 根们 = [], 按钮名单 = new Set() } = {}) {
  const 面板 = [];
  const 问题 = [];
  const 见过的类型 = new Set();

  for (const 根 of 根们) {
    let 项们 = [];
    try {
      项们 = fs.readdirSync(根, { withFileTypes: true });
    } catch {
      continue;
    }
    项们
      .filter((项) => 项.isDirectory() && !项.name.startsWith(".") && !项.name.startsWith("_"))
      .sort((甲, 乙) => 甲.name.localeCompare(乙.name, "zh"))
      .forEach((项) => {
        const 类型 = 项.name;
        const 目录 = path.join(根, 类型);
        if (见过的类型.has(类型)) {
          问题.push({ 类型, 原因: `面板类型「${类型}」重了，后面的没有加载` });
          return;
        }
        const 文件 = path.join(目录, "面板.json");
        let 原文;
        try {
          原文 = JSON.parse(fs.readFileSync(文件, "utf8"));
        } catch (错误) {
          const 原因 =
            错误?.code === "ENOENT"
              ? "缺 面板.json"
              : `面板.json 读不了：${错误?.message ?? 错误}`;
          问题.push({ 类型, 原因 });
          return;
        }

        const 检查 = 规整说明(类型, 原文, { 按钮名单 });
        if (!检查.合格) {
          问题.push({ 类型, 原因: 检查.问题.join("；") });
          return;
        }
        const 说明 = 检查.说明;

        const 入口绝对 = path.resolve(目录, 说明.入口);
        if (!在目录里(目录, 入口绝对) || !fs.existsSync(入口绝对)) {
          问题.push({ 类型, 原因: `入口文件不存在：${说明.入口}` });
          return;
        }
        if (说明.点开 && 说明.点开 !== 说明.入口) {
          const 点开绝对 = path.resolve(目录, 说明.点开);
          if (!在目录里(目录, 点开绝对) || !fs.existsSync(点开绝对)) {
            问题.push({ 类型, 原因: `点开文件不存在：${说明.点开}` });
            return;
          }
        }

        见过的类型.add(类型);
        面板.push({ ...说明, 位置: 目录 });
      });
  }

  面板.sort((甲, 乙) => 甲.名字.localeCompare(乙.名字, "zh"));
  return { 面板, 问题, 时间: new Date().toISOString() };
}

/**
 * 11c 会把四个板块的默认页面放在 界面/面板/_默认页面/。
 * 两种写法都认：<板块>.json，或 <板块>/页面.json。
 */
export function 读默认页面(根们 = []) {
  const 结果 = {};
  for (const 根 of 根们) {
    const 目录 = path.join(根, "_默认页面");
    let 项们 = [];
    try {
      项们 = fs.readdirSync(目录, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const 项 of 项们) {
      const 文件 = 项.isDirectory()
        ? path.join(目录, 项.name, "页面.json")
        : 项.isFile() && 项.name.endsWith(".json")
          ? path.join(目录, 项.name)
          : null;
      if (!文件) continue;
      let 页面;
      try {
        页面 = JSON.parse(fs.readFileSync(文件, "utf8"));
      } catch {
        continue;
      }
      if (!页面 || typeof 页面 !== "object" || Array.isArray(页面)) continue;
      const 名字 = 项.isDirectory()
        ? 项.name
        : 项.name === "页面.json"
          ? String(页面.名字 ?? 页面.板块 ?? "").trim()
          : path.basename(项.name, ".json");
      if (名字) 结果[名字] = 页面;
    }
  }
  return 结果;
}

/** 给渲染进程的那一份不带本机绝对路径。 */
export function 给界面(结果, 默认页面 = {}) {
  return {
    面板: (结果?.面板 ?? []).map(({ 位置, ...其余 }) => 其余),
    问题: 结果?.问题 ?? [],
    默认页面: 默认页面 && typeof 默认页面 === "object" ? 默认页面 : {},
    时间: 结果?.时间 ?? null,
  };
}

/**
 * 监听目录变化。macOS 支持 recursive；不支持就监听每个根目录本身，新加文件夹也能发现。
 */
export function 造面板扫描器({
  根们 = [],
  白名单文件,
  变化回调 = () => {},
  延时毫秒 = 300,
  watch = true,
} = {}) {
  let 上次 = null;
  let 定时 = null;
  const 监听器们 = [];
  let 关了 = false;

  function 取() {
    const 结果 = 扫面板({ 根们, 按钮名单: 读按钮名单(白名单文件) });
    上次 = 结果;
    return 结果;
  }

  function 比较键(结果) {
    const 给 = 给界面(结果, 读默认页面(根们));
    return JSON.stringify({ 面板: 给.面板, 问题: 给.问题, 默认页面: 给.默认页面 });
  }

  function 安排() {
    if (关了) return;
    if (定时) clearTimeout(定时);
    定时 = setTimeout(() => {
      定时 = null;
      if (关了) return;
      const 上次键 = 上次 ? 比较键(上次) : null;
      const 新的 = 取();
      if (上次键 === null || 比较键(新的) !== 上次键) {
        try {
          变化回调(新的);
        } catch {
          // 通知界面失败不影响继续监听。
        }
      }
    }, 延时毫秒);
  }

  if (watch) {
    for (const 根 of 根们) {
      try {
        fs.mkdirSync(根, { recursive: true });
      } catch {
        continue;
      }
      try {
        const 监听 = fs.watch(根, { recursive: true }, () => 安排());
        监听器们.push(监听);
      } catch {
        try {
          const 监听 = fs.watch(根, () => 安排());
          监听器们.push(监听);
        } catch {
          // 有的系统不让监听，靠打开设置页时重扫兜底。
        }
      }
    }
  }

  return {
    取,
    重新扫: 安排,
    关() {
      关了 = true;
      if (定时) clearTimeout(定时);
      定时 = null;
      for (const 监听 of 监听器们) {
        try {
          监听.close();
        } catch {
          // 已经关了就算了。
        }
      }
      监听器们.length = 0;
    },
  };
}
