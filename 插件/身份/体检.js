// bin/check 的一项：每个板块重新生成身份卡和画像，跟现有的比，不一样就报手改。
import fs from "node:fs";
import path from "node:path";
import {
  差异,
  列出公共插件,
  列出配置专属插件,
  找板块,
  生成板块画像,
  生成身份卡,
  取板块名字,
  读配置,
  读总宪法版本,
  身份卡文件名,
  板块画像文件名,
} from "./生成.mjs";

function 一项(说明, 详情) {
  return 详情 ? { 说明, 详情 } : { 说明 };
}

function 造信息(根, 代码根, 板块目录) {
  const 配置 = 读配置(板块目录);
  return {
    总宪法版本: 读总宪法版本(根),
    插件清单: [...列出公共插件(代码根), ...列出配置专属插件(配置)],
  };
}

function 每个板块(根, 代码根) {
  return 找板块(根).map((板块目录) => {
    const 信息 = 造信息(根, 代码根, 板块目录);
    return {
      板块目录,
      名字: 取板块名字(板块目录),
      身份卡: 生成身份卡(板块目录, 信息),
      板块画像: 生成板块画像(板块目录, 信息),
    };
  });
}

/** bin/check --写 调用：把两份文件重新生成写回去。返回做了哪些事。 */
export async function 写({ 根, 代码根 }) {
  const 动作 = [];
  for (const 项 of 每个板块(根, 代码根)) {
    fs.writeFileSync(path.join(项.板块目录, 身份卡文件名), 项.身份卡, "utf8");
    fs.writeFileSync(path.join(项.板块目录, 板块画像文件名), 项.板块画像, "utf8");
    动作.push(`${项.名字}：已重新生成身份卡和板块画像`);
  }
  return 动作;
}

/** bin/check 调用：返回问题列表。没有 板块/ 就跳过，不算错。 */
export async function 体检({ 根, 代码根 }) {
  const 问题 = [];

  for (const 项 of 每个板块(根, 代码根)) {
    for (const [文件名, 标题, 期望] of [
      [身份卡文件名, "身份卡", 项.身份卡],
      [板块画像文件名, "板块画像", 项.板块画像],
    ]) {
      const 位置 = path.join(项.板块目录, 文件名);
      if (!fs.existsSync(位置)) {
        问题.push(一项(`「${项.名字}」的${标题}不见了（应该由程序生成）`));
        continue;
      }

      const 实际 = fs.readFileSync(位置, "utf8");
      if (实际 !== 期望) {
        问题.push(一项(`「${项.名字}」的${标题}被手改过`, 差异(实际, 期望)));
      }
    }
  }

  return 问题;
}
