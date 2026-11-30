// bin/check 的一项：备份目的地有没有配、上次备份是不是超过两天没更新。
// 临时目录里的测试根没有 config/本机.json，或者没写「备份目的地」，不算错，免得误报。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 该备份的源 } from "./核心.mjs";

const 插件目录 = path.dirname(fileURLToPath(import.meta.url));

const 默认设置 = {
  备份目的地: "",
  超过几天没更新就报: 2,
};

function 读json(路径) {
  try {
    return JSON.parse(fs.readFileSync(路径, "utf8"));
  } catch {
    return null;
  }
}

function 取天数(毫秒) {
  return 毫秒 / (24 * 60 * 60 * 1000);
}


// ── 每日快照的三项检查（周会 会-1794139286178-0279 采纳项 4） ──
// ①最新快照要含前一天快照的全部相对路径（超集）
// ②四个源目录都要在，且各自至少 1 个文件
// ③当天清单要在，且清单里记的快照路径跟实际目录对得上（同一笔账只许一处）
// 这三项之前一个都没有：备份坏掉时体检全绿，等于没有检查。
// 超集比对时跳过的目录（2026-11-11，脑壳派单 1794355500260-1194）：
// 共享/待发/ 是临时投递箱，文件被发送/撤掉/清理都是常态，拿它做「今天必须包含昨天」必然误报。
// 注意：**快照本身照旧把它拷进去**，只跳过「比对」这一步。
const 超集不比对的目录 = ["共享/待发/"];

function 列子目录(目录) {
  try {
    return fs
      .readdirSync(目录, { withFileTypes: true })
      .filter((项) => 项.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(项.name))
      .map((项) => 项.name)
      .sort();
  } catch {
    return [];
  }
}

function 列全部文件(目录, 相对 = "") {
  const 结果 = [];
  let 项们;
  try {
    项们 = fs.readdirSync(path.join(目录, 相对), { withFileTypes: true });
  } catch {
    return 结果;
  }
  for (const 项 of 项们) {
    const 子 = 相对 ? `${相对}/${项.name}` : 项.name;
    if (项.isDirectory()) 结果.push(...列全部文件(目录, 子));
    else 结果.push(子);
  }
  return 结果;
}

function 查每日快照(目的地, 默认, 根) {
  const 问题 = [];
  const 每日根 = path.join(目的地, 默认.每日快照目录);
  const 日期们 = 列子目录(每日根);
  if (日期们.length === 0) {
    return [`备份：${默认.每日快照目录} 下没有任何 YYYY-MM-DD 快照目录`];
  }

  const 最新 = 日期们.at(-1);
  const 最新目录 = path.join(每日根, 最新);

  // ② 源目录：只要求「这次本来该备份的」那些源（问 核心.该备份的源，唯一一处权威）。
  const 应有 = new Set(
    该备份的源(根).map((项) => path.relative(根, 项).split(path.sep).join("/")),
  );
  for (const 源 of 默认.快照必含源) {
    if (!应有.has(源)) continue;
    const 源目录 = path.join(最新目录, 源);
    if (!fs.existsSync(源目录) || !fs.statSync(源目录).isDirectory()) {
      问题.push(`备份：最新快照 ${最新} 缺源目录「${源}」`);
      continue;
    }
    if (列全部文件(源目录).length === 0) {
      问题.push(`备份：最新快照 ${最新} 的「${源}」是空的`);
    }
  }

  // ① 超集
  if (日期们.length >= 2) {
    const 上一份 = 日期们.at(-2);
    const 旧集合 = new Set(列全部文件(path.join(每日根, 上一份)));
    const 新集合 = new Set(列全部文件(最新目录));
    const 缺 = [...旧集合].filter(
      (项) => !新集合.has(项) && !超集不比对的目录.some((目录) => 项.startsWith(目录)),
    );
    if (缺.length > 0) {
      问题.push(
        `备份：最新快照 ${最新} 不含 ${上一份} 里的 ${缺.length} 个文件（例：${缺
          .slice(0, 3)
          .join("、")}）（待发目录不参与超集比对）`,
      );
    }
  }

  // ③ 清单对得上
  const 清单路径 = path.join(目的地, "叹生备份", `清单-${最新}.json`);
  if (!fs.existsSync(清单路径)) {
    问题.push(`备份：最新快照 ${最新} 没有对应的 清单-${最新}.json`);
  } else {
    const 清单 = 读json(清单路径);
    const 快照字段 = 清单?.每日快照;
    // 这个字段可能是字符串路径，也可能是对象（{路径,保留天数,清掉了}），两种都认。
    const 记的路径 =
      typeof 快照字段 === "string"
        ? 快照字段
        : typeof 快照字段?.路径 === "string"
          ? 快照字段.路径
          : null;
    if (typeof 记的路径 !== "string" || path.basename(记的路径) !== 最新) {
      问题.push(
        `备份：清单-${最新}.json 里记的快照是「${记的路径 ?? "（没写）"}」，跟目录 ${最新} 对不上`,
      );
    }
  }

  return 问题;
}

export async function 体检({ 根 } = {}) {
  if (!根) throw new Error("备份体检需要项目根");
  const 配置路径 = path.join(根, "config", "本机.json");
  if (!fs.existsSync(配置路径)) return [];

  const 配置 = 读json(配置路径);
  if (!配置 || typeof 配置 !== "object" || Array.isArray(配置)) {
    return ["备份：config/本机.json 读不了，备份目的地没法确认"];
  }

  // 没写这个键的临时测试根不报；真项目装了备份插件，就按「没配」报。
  const 装了备份插件 = fs.existsSync(path.join(根, "插件", "备份", "plugin.json"));
  if (!Object.hasOwn(配置, "备份目的地") && !装了备份插件) return [];

  const 默认 = { ...默认设置, ...(读json(path.join(插件目录, "默认设置.json")) ?? {}) };
  const 目的地 =
    typeof 配置.备份目的地 === "string" ? 配置.备份目的地.trim() : "";
  const 阈值数 = Number(配置.超过几天没更新就报 ?? 默认.超过几天没更新就报);
  const 阈值 = Number.isFinite(阈值数) && 阈值数 >= 0 ? 阈值数 : 默认.超过几天没更新就报;

  if (!目的地) {
    return ["备份目的地没配，要主人定：备份放哪"];
  }

  const 上次路径 = path.join(根, "data", "插件", "备份", "上次.json");
  if (!fs.existsSync(上次路径)) {
    return ["备份还没跑过（备份目的地已配）"];
  }

  const 上次 = 读json(上次路径);
  const 时间 = Date.parse(上次?.时间 ?? "");
  if (!Number.isFinite(时间)) {
    return ["备份的上次记录读不了（data/插件/备份/上次.json）"];
  }

  const 天数 = 取天数(Date.now() - 时间);
  if (天数 > 阈值) {
    return [
      `备份 ${Math.floor(天数)} 天没更新（上次 ${上次.时间}，超过 ${阈值} 天）`,
    ];
  }

  const 展开 = 目的地.startsWith("~") ? path.join(process.env.HOME ?? "", 目的地.slice(1)) : 目的地;
  return 查每日快照(展开, 默认, 根);
}
