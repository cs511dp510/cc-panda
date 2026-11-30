// bin/check 的一项：界面接口的几份名单能读、能解析，按钮都指向真能力。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const 插件目录 = path.dirname(fileURLToPath(import.meta.url));

function 读json(路径) {
  return JSON.parse(fs.readFileSync(路径, "utf8"));
}

export async function 体检({ 代码根 } = {}) {
  const 问题 = [];
  const 范围路径 = path.join(插件目录, "可读范围.json");
  const 白名单路径 = path.join(插件目录, "按钮白名单.json");
  const 设置路径 = path.join(插件目录, "默认设置.json");

  let 范围;
  let 白名单;
  let 设置;
  for (const [名, 路径, 接收] of [
    ["可读范围.json", 范围路径, (值) => (范围 = 值)],
    ["按钮白名单.json", 白名单路径, (值) => (白名单 = 值)],
    ["默认设置.json", 设置路径, (值) => (设置 = 值)],
  ]) {
    try {
      接收(读json(路径));
    } catch (错误) {
      问题.push(`界面接口的 ${名} 读不了：${错误?.message ?? 错误}`);
    }
  }

  if (范围) {
    const 允许 = Array.isArray(范围.允许) ? 范围.允许.map((项) => 项?.前缀) : [];
    for (const 必须有 of ["板块/", "共享/", "宪法/"]) {
      if (!允许.includes(必须有)) 问题.push(`界面接口的可读范围少了：${必须有}`);
    }
    const 禁止 = Array.isArray(范围.禁止) ? 范围.禁止.map((项) => 项?.前缀) : [];
    for (const 必须有 of ["个人层/", "config/", "data/插件/发动机/", "data/插件/快照/"]) {
      if (!禁止.includes(必须有)) 问题.push(`界面接口的可读范围没有明确禁止：${必须有}`);
    }
  }

  if (白名单) {
    let 能力名表 = {};
    try {
      能力名表 = 读json(path.join(代码根, "内核", "能力名表.json"));
    } catch (错误) {
      问题.push(`界面接口体检读不到能力名表：${错误?.message ?? 错误}`);
    }
    const 按钮 = 白名单.按钮 && typeof 白名单.按钮 === "object" ? 白名单.按钮 : null;
    if (!按钮) {
      问题.push("界面接口的 按钮白名单.json 里没有「按钮」对象");
    } else {
      for (const [名字, 配置] of Object.entries(按钮)) {
        if (!配置 || typeof 配置.能力 !== "string" || !配置.能力.trim()) {
          问题.push(`界面接口的按钮「${名字}」没写能力`);
        } else if (!Object.hasOwn(能力名表, 配置.能力)) {
          问题.push(`界面接口的按钮「${名字}」指向的能力不在能力名表里：${配置.能力}`);
        }
      }
    }
  }

  if (设置) {
    for (const 键 of ["事件轮询毫秒", "事件缓存条数", "心跳毫秒"]) {
      const 数 = Number(设置[键]);
      if (!Number.isFinite(数) || 数 <= 0) 问题.push(`界面接口的默认设置「${键}」不对：${设置[键]}`);
    }
  }

  return 问题;
}
