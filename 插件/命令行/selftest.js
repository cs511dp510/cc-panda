// 命令行插件自检：真开一个 http 服务，真发请求。
// 正常：/状态 能回、能叫能力、叫不存在的能力会报错。
// 坏样本：端口先被占住，服务起不来 → 自检必须报（退出非 0）。
import net from "node:net";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");

function 找空闲端口() {
  return new Promise((解决, 拒绝) => {
    const 服务 = net.createServer();
    服务.once("error", 拒绝);
    服务.listen(0, "127.0.0.1", () => {
      const 端口 = 服务.address().port;
      服务.close(() => 解决(端口));
    });
  });
}

function 占住端口(端口) {
  return new Promise((解决, 拒绝) => {
    const 服务 = net.createServer();
    服务.once("error", 拒绝);
    服务.listen(端口, "127.0.0.1", () => 解决(服务));
  });
}

const 状态 = {
  插件: [{ 名字: "命令行", 类型: "公共", 版本: "0.1.0" }],
  能力: ["内核.看状态"],
};

const ctx = {
  插件名: "命令行",
  配置: { 端口: { 发动机: 0, 界面: 0 } },
  发事件() {},
  订阅() {
    return () => {};
  },
  注册能力() {},
  async 取能力(名) {
    if (名 === "内核.看状态") return async () => 状态;
    throw new Error(`找不到能力：${名}`);
  },
  读文件() {
    throw new Error("自检用不到读文件");
  },
  写文件() {
    throw new Error("自检用不到写文件");
  },
};

let 退出码 = 0;
let 清理 = null;
let 占位服务 = null;

try {
  const 端口 = await 找空闲端口();
  ctx.配置.端口.发动机 = 端口;

  if (是坏样本) {
    占位服务 = await 占住端口(端口);
  }

  try {
    清理 = await setup(ctx);
  } catch (错误) {
    if (是坏样本) {
      console.error(`坏样本按预期起不来：${错误?.message ?? 错误}`);
      退出码 = 1;
    } else {
      throw 错误;
    }
  }

  if (清理) {
    // 正常样本要真的能回话。
    const 根地址 = `http://127.0.0.1:${端口}`;
    const 状态响应 = await fetch(`${根地址}/状态`);
    const 状态结果 = await 状态响应.json();
    if (状态响应.status !== 200 || !Array.isArray(状态结果.能力)) {
      throw new Error(`GET /状态 不对：${状态响应.status} ${JSON.stringify(状态结果)}`);
    }

    const 能力响应 = await fetch(`${根地址}/能力/${encodeURIComponent("内核.看状态")}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const 能力结果 = await 能力响应.json();
    if (能力响应.status !== 200 || !Array.isArray(能力结果.插件)) {
      throw new Error(`POST /能力/内核.看状态 不对：${能力响应.status} ${JSON.stringify(能力结果)}`);
    }

    const 坏响应 = await fetch(`${根地址}/能力/${encodeURIComponent("不存在.能力")}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const 坏结果 = await 坏响应.json();
    if (坏响应.status !== 500 || !String(坏结果.错误).includes("不存在.能力")) {
      throw new Error(`叫不存在的能力应该报错并带名字：${坏响应.status} ${JSON.stringify(坏结果)}`);
    }

    if (是坏样本) {
      console.error("坏样本居然起来了（端口没占住？）：同样的检查没抓住坏样本");
      // 坏样本“过了”，说明检查不可靠；退出 0 让 bin/test 把这条判成没过。
      退出码 = 0;
    } else {
      console.log("命令行自检通过：/状态、叫能力、叫不存在的能力都按预期");
    }
  }
} catch (错误) {
  console.error(`命令行自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    清理?.();
  } catch {
    // 收尾出错不盖住原来的结果。
  }
  if (占位服务) {
    await new Promise((解决) => 占位服务.close(() => 解决()));
  }
}

process.exit(退出码);
