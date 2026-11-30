// 发动机自检：用真 pi + pi 自带的假模型。
// 正常：两次超限 → 必须收到「对话.卡死」。
// 坏样本：一次超限救回来 → 不该收到「对话.卡死」，自检必须报出来（退出非 0）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生发动机自检-"));
const 原根 = process.env.TANSHENG_ROOT;
process.env.TANSHENG_ROOT = 临时根;

fs.mkdirSync(path.join(临时根, "config"), { recursive: true });
fs.writeFileSync(
  path.join(临时根, "config", "本机.json"),
  JSON.stringify(
    {
      端口: { 发动机: 47873, 界面: 47871 },
      默认模型: { 提供方: "假", 型号: "假" },
      允许假模型: true,
      压缩: { 保留最近token: 1 },
    },
    null,
    2,
  ),
  "utf8",
);

const 配置 = {
  端口: { 发动机: 47873, 界面: 47871 },
  默认模型: { 提供方: "假", 型号: "假" },
  允许假模型: true,
  压缩: { 保留最近token: 1 },
};

const 订阅表 = new Map();
const 能力表 = new Map();

const ctx = {
  插件名: "发动机",
  配置,
  发事件(名, 数据) {
    for (const 处理 of [...(订阅表.get(名) ?? [])]) {
      try {
        处理(数据);
      } catch {
        // 自检里订阅方出错不往外冒。
      }
    }
  },
  订阅(名, 处理) {
    const 表 = 订阅表.get(名) ?? [];
    表.push(处理);
    订阅表.set(名, 表);
    return () => {
      const 现在 = 订阅表.get(名) ?? [];
      const 位置 = 现在.indexOf(处理);
      if (位置 >= 0) 现在.splice(位置, 1);
    };
  },
  注册能力(名, 函数) {
    能力表.set(名, 函数);
  },
  async 取能力(名) {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return (...参数) => 能力表.get(名)(...参数);
  },
  读文件() {
    throw new Error("自检用不到读文件");
  },
  写文件() {
    throw new Error("自检用不到写文件");
  },
};

function 等(条件, 毫秒, 说明) {
  return new Promise((解决, 拒绝) => {
    const 开始 = Date.now();
    const 定时 = setInterval(() => {
      if (条件()) {
        clearInterval(定时);
        解决();
      } else if (Date.now() - 开始 > 毫秒) {
        clearInterval(定时);
        拒绝(new Error(`等超时了：${说明}`));
      }
    }, 20);
  });
}

const 长话 = "这是一段很长的话，用来让上下文有东西可以压缩。".repeat(40);

async function 跑一轮(回答, 等回复) {
  const { 对话编号 } = await 能力表.get("发动机.开对话")({
    名字: 是坏样本 ? "自检坏样本" : "自检正常",
    开场提示词: "你是发动机自检用的对话。",
    模型: { 提供方: "假", 型号: "假" },
  });
  await 能力表.get("发动机.假模型.排回答")({ 对话编号, 回答 });

  let 卡死 = null;
  const 说完 = [];
  const 取消卡死 = ctx.订阅("对话.卡死", (数据) => {
    卡死 = 数据;
  });
  const 取消说完 = ctx.订阅("对话.说完了", (数据) => {
    if (数据.对话编号 === 对话编号) 说完.push(数据);
  });

  try {
    for (let 序 = 0; 序 < 4; 序++) {
      await 能力表.get("发动机.发一句话")({ 对话编号, 文字: `第 ${序 + 1} 句：${长话}` });
    }
    if (等回复) {
      if (等回复 === true) {
        await 等(() => 说完.length > 0, 15000, "等这一轮说完");
      } else {
        await 等(() => 说完.some((项) => 项.回复 === 等回复), 15000, `等回复「${等回复}」`);
      }
      // 再等一小会儿，确认没有迟到的「卡死」。
      await new Promise((解决) => setTimeout(解决, 300));
    } else {
      await 等(() => Boolean(卡死), 15000, "等「对话.卡死」");
    }
  } finally {
    取消卡死();
    取消说完();
    try {
      await 能力表.get("发动机.关对话")({ 对话编号 });
    } catch {
      // 已经关了就算了。
    }
  }
  return { 卡死, 说完 };
}

let 清理 = null;
let 退出码 = 0;

try {
  清理 = await setup(ctx);

  if (是坏样本) {
    // 坏样本：只超限一次，压缩后救回来了。自检要求「必须收到卡死」，这里收不到，
    // 所以自检会失败——这正是我们要证明的：检查真会报。
    const 结果 = await 跑一轮(
      [
        { 文字: "一" },
        { 文字: "二" },
        { 文字: "三" },
        { 超限: true },
        { 文字: "摘要" },
        { 文字: "普通" },
        { 文字: "摘要2" },
      ],
      true,
    );
    if (结果.卡死) {
      console.error("坏样本居然也报「卡死」了：同样的检查没抓住坏样本");
      // 坏样本“过了”，说明检查不可靠；退出 0 让 bin/test 把这条判成没过。
      退出码 = 0;
    } else {
      console.error("坏样本按预期没通过自检（一次超限救回来，不该报卡死）");
      退出码 = 1;
    }
  } else {
    const 结果 = await 跑一轮([
      { 文字: "一" },
      { 文字: "二" },
      { 文字: "三" },
      { 超限: true },
      { 文字: "摘要" },
      { 超限: true },
      { 文字: "摘要2" },
    ]);
    if (!结果.卡死) {
      console.error("自检没过：两次超限后没收到「对话.卡死」");
      退出码 = 1;
    } else {
      console.log("发动机自检通过：两次超限会报「对话.卡死」");
    }
  }
} catch (错误) {
  console.error(`发动机自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    清理?.();
  } catch {
    // 收尾出错不盖住原来的结果。
  }
  if (原根 === undefined) delete process.env.TANSHENG_ROOT;
  else process.env.TANSHENG_ROOT = 原根;
  try {
    fs.rmSync(临时根, { recursive: true, force: true });
  } catch {
    // 临时文件删不掉不算自检失败。
  }
}

process.exit(退出码);
