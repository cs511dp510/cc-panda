// 看门狗的设置：默认值在 默认设置.json；
// config/本机.json 的「看门狗」对象或同名字段覆盖；
// 测试用环境变量 叹生_看门狗设置=<json文件>，优先级最高。
import path from "node:path";
import { 读json } from "./小工具.mjs";

export const 默认设置 = {
  间隔秒: 600,
  回执超时分钟: 30,
  重送最多次: 3,
  重送间隔分钟: [1, 5, 15],
  空转一小时轮数: 30,
  连续失败停: 3,
  交接最旧小时: 2,
  补写等待秒: 300,
  补写检查秒: 10,
  忙等待秒: 600,
  忙检查秒: 5,
  压力提醒百分比: 80,
  每周秒: 604800,
  叫能力超时秒: 60,
  换会话超时秒: 900,
  检查超时秒: 120,
  欠回执汇总: true,
  盯任务池: true,
  任务池目录: "共享/任务池",
  任务池待领超时分钟: 30,
  任务池在做超时分钟: 120,
  任务池先催一次: true,
  任务池汇总: true,
  任务池也看有消息编号的单: false,
  重启后在做的单放回待领: false,
  限制提醒次数: true,
  任务池最多提醒几次: 3,
  任务池提醒最小间隔分钟: 5,
};

/** 读插件自己的默认设置；文件不在就用代码里的兜底，坏了就抛错。 */
export function 读默认设置(代码根) {
  const 文件 = path.join(代码根, "插件", "看门狗", "默认设置.json");
  const 内容 = 读json(文件);
  if (内容 === null) return structuredClone(默认设置);
  if (typeof 内容 !== "object" || Array.isArray(内容)) {
    throw new Error("看门狗的 默认设置.json 得是一个 JSON 对象");
  }
  return { ...structuredClone(默认设置), ...内容 };
}

function 是正数(值) {
  const 数 = Number(值);
  return Number.isFinite(数) && 数 > 0;
}

function 是正数数组(值) {
  return Array.isArray(值) && 值.length > 0 && 值.every(是正数);
}

/** 把坏值换回默认值，别让一个 0 或者字符串把看门狗弄停。 */
export function 规整设置(设置) {
  const 结果 = { ...设置 };
  for (const 键 of [
    "间隔秒",
    "回执超时分钟",
    "空转一小时轮数",
    "连续失败停",
    "交接最旧小时",
    "补写等待秒",
    "补写检查秒",
    "忙等待秒",
    "忙检查秒",
    "压力提醒百分比",
    "每周秒",
    "叫能力超时秒",
    "换会话超时秒",
    "检查超时秒",
    "任务池待领超时分钟",
    "任务池在做超时分钟",
    "任务池最多提醒几次",
    "任务池提醒最小间隔分钟",
  ]) {
    if (!是正数(结果[键])) 结果[键] = 默认设置[键];
    else 结果[键] = Number(结果[键]);
  }

  const 最多次 = Number(结果.重送最多次);
  if (!Number.isInteger(最多次) || 最多次 < 0) 结果.重送最多次 = 默认设置.重送最多次;
  else 结果.重送最多次 = 最多次;

  结果.重送间隔分钟 = 是正数数组(结果.重送间隔分钟)
    ? 结果.重送间隔分钟.map(Number)
    : [...默认设置.重送间隔分钟];

  结果.任务池目录 =
    typeof 结果.任务池目录 === "string" && 结果.任务池目录.trim()
      ? 结果.任务池目录.trim()
      : 默认设置.任务池目录;

  for (const 键 of [
    "欠回执汇总",
    "盯任务池",
    "任务池先催一次",
    "任务池汇总",
    "任务池也看有消息编号的单",
    "重启后在做的单放回待领",
    "限制提醒次数",
  ]) {
    if (typeof 结果[键] !== "boolean") 结果[键] = 默认设置[键];
  }

  return 结果;
}

/** 默认设置 + config + 测试环境变量覆盖。 */
export function 读设置({ 代码根, 根, 配置路径, 环境 = process.env } = {}) {
  if (!代码根) throw new Error("读看门狗设置需要代码根");
  const 默认 = 读默认设置(代码根);

  let 配置 = {};
  if (配置路径) {
    const 内容 = 读json(配置路径);
    if (内容 !== null) {
      if (typeof 内容 !== "object" || Array.isArray(内容)) {
        throw new Error(`看门狗读的配置文件不是一个 JSON 对象：${配置路径}`);
      }
      配置 = 内容;
    }
  }

  const 覆盖 = { ...默认 };
  const 看门狗 = 配置.看门狗;
  if (看门狗 && typeof 看门狗 === "object" && !Array.isArray(看门狗)) {
    for (const 键 of Object.keys(默认)) {
      if (Object.hasOwn(看门狗, 键)) 覆盖[键] = 看门狗[键];
    }
  }
  for (const 键 of Object.keys(默认)) {
    if (Object.hasOwn(配置, 键)) 覆盖[键] = 配置[键];
  }

  const 测试设置路径 = 环境?.叹生_看门狗设置;
  if (typeof 测试设置路径 === "string" && 测试设置路径.trim()) {
    const 测试 = 读json(path.resolve(测试设置路径.trim()));
    if (测试 === null || typeof 测试 !== "object" || Array.isArray(测试)) {
      throw new Error(`环境变量 叹生_看门狗设置 指的文件不是合法 JSON 对象：${测试设置路径}`);
    }
    for (const 键 of Object.keys(默认)) {
      if (Object.hasOwn(测试, 键)) 覆盖[键] = 测试[键];
    }
  }

  return 规整设置(覆盖);
}
