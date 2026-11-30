// 命令行入口插件：在 127.0.0.1 上开一个最小的本地接口。
// POST /能力/<能力名> 调能力；GET /状态 看装了哪些插件、有哪些能力。
// 只用 Node 自带的 http，不加依赖。
import http from "node:http";

const 最大请求体 = 2 * 1024 * 1024;

function 回json(响应, 码, 东西) {
  const 文本 = JSON.stringify(东西 ?? null);
  响应.writeHead(码, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(文本),
  });
  响应.end(文本);
}

function 读请求体(请求) {
  return new Promise((解决, 拒绝) => {
    const 块 = [];
    let 长度 = 0;
    请求.on("data", (段) => {
      长度 += 段.length;
      if (长度 > 最大请求体) {
        拒绝(new Error("请求体太大了"));
        请求.destroy();
        return;
      }
      块.push(段);
    });
    请求.on("end", () => 解决(Buffer.concat(块).toString("utf8")));
    请求.on("error", 拒绝);
  });
}

export async function setup(ctx) {
  const 端口 = ctx.配置?.端口?.发动机;
  if (!Number.isInteger(端口) || 端口 < 1 || 端口 > 65535) {
    throw new Error(`命令行插件要的发动机端口不对：${端口}`);
  }

  // 内核自己提供的能力，用来给 GET /状态 回话。
  const 看状态 = await ctx.取能力("内核.看状态");

  const 服务 = http.createServer(async (请求, 响应) => {
    try {
      const 网址 = new URL(请求.url ?? "/", "http://127.0.0.1");
      const 路径 = 网址.pathname;
      let 解码路径 = 路径;
      try {
        解码路径 = decodeURIComponent(路径);
      } catch {
        // 编码坏了就按原样比，下面会回 404。
      }

      if (请求.method === "GET" && 解码路径 === "/状态") {
        回json(响应, 200, await 看状态());
        return;
      }

      if (请求.method === "GET" && 解码路径 === "/") {
        回json(响应, 200, {
          说明: "叹生本地接口。只听 127.0.0.1。",
          状态: "GET /状态",
          叫能力: "POST /能力/<能力名>，请求体是 JSON 参数",
        });
        return;
      }

      const 前缀 = "/能力/";
      if (请求.method === "POST" && 解码路径.startsWith(前缀)) {
        const 能力名 = 解码路径.slice(前缀.length);
        if (!能力名) {
          回json(响应, 400, { 错误: "没写能力名" });
          return;
        }

        let 参数 = {};
        try {
          const 文本 = (await 读请求体(请求)).trim();
          参数 = 文本 ? JSON.parse(文本) : {};
        } catch (错误) {
          回json(响应, 400, { 错误: `请求体不是合法 JSON：${错误?.message ?? 错误}` });
          return;
        }

        try {
          const 能力 = await ctx.取能力(能力名);
          回json(响应, 200, await 能力(参数));
        } catch (错误) {
          回json(响应, 500, { 错误: 错误?.message ?? String(错误) });
        }
        return;
      }

      回json(响应, 404, { 错误: `没有这个接口：${请求.method} ${解码路径}` });
    } catch (错误) {
      回json(响应, 500, { 错误: 错误?.message ?? String(错误) });
    }
  });

  await new Promise((解决, 拒绝) => {
    function 起不来(错误) {
      服务.off("listening", 起来);
      拒绝(new Error(`命令行接口在 127.0.0.1:${端口} 起不来：${错误?.message ?? 错误}`));
    }
    function 起来() {
      服务.off("error", 起不来);
      解决();
    }
    服务.once("error", 起不来);
    服务.once("listening", 起来);
    服务.listen(端口, "127.0.0.1");
  });

  // 起来之后的错只记一下，别把进程搞崩。
  服务.on("error", (错误) => {
    ctx.发事件("命令行.出错", { 错误: 错误?.message ?? String(错误) });
  });

  return () => {
    try {
      服务.closeAllConnections?.();
    } catch {
      // 老 Node 没有这个方法就只 close。
    }
    服务.close();
  };
}
