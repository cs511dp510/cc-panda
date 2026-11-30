#!/usr/bin/env node
// 最小的假 MCP 服务器：stdio + 换行分隔的 JSON-RPC。
// 只实现三个方法：initialize、tools/list、tools/call。
// 用法（测试里用）：
//   node 假MCP服务器.mjs            正常：两个工具 echo / 慢
//   node 假MCP服务器.mjs --崩       启动就崩（stderr 一句话，exit 3）
//   node 假MCP服务器.mjs --不答     读消息但一句不回（测连接超时）
import readline from "node:readline";

const 参数 = process.argv.slice(2);
const 模式 = 参数.includes("--崩") ? "崩" : 参数.includes("--不答") ? "不答" : "正常";

if (模式 === "崩") {
  process.stderr.write("假MCP：我启动就崩了\n");
  process.exit(3);
}

const 工具们 = [
  {
    name: "echo",
    description: "把收到的文字原样回一句，并给一份结构化结果",
    输入: {
      type: "object",
      properties: {
        文字: { type: "string", description: "要说回去的话" },
      },
      required: ["文字"],
    },
  },
  {
    name: "慢",
    description: "过很久才回答，用来测调用超时",
    输入: {
      type: "object",
      properties: {
        毫秒: { type: "number", description: "装睡多久" },
      },
    },
  },
];

function 回(编号, 结果) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: 编号, result: 结果 })}\n`);
}

function 回错(编号, code, message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: 编号, error: { code, message } })}\n`);
}

const 读 = readline.createInterface({ input: process.stdin });

读.on("line", (行) => {
  const 文本 = 行.trim();
  if (!文本) return;
  let 消息;
  try {
    消息 = JSON.parse(文本);
  } catch {
    return;
  }
  if (模式 === "不答") return;
  // 通知（没有 id）不用回。
  if (消息.id === undefined || 消息.id === null) return;

  if (消息.method === "initialize") {
    回(消息.id, {
      protocolVersion: 消息.params?.protocolVersion ?? "2025-11-25",
      capabilities: { tools: {} },
      serverInfo: { name: "假MCP", version: "0.0.1" },
    });
    return;
  }
  if (消息.method === "tools/list") {
    回(消息.id, {
      tools: 工具们.map((项) => ({
        name: 项.name,
        description: 项.description,
        inputSchema: 项.输入,
      })),
    });
    return;
  }
  if (消息.method === "tools/call") {
    const 名字 = 消息.params?.name;
    const 入参 = 消息.params?.arguments ?? {};
    if (名字 === "echo") {
      const 文字 = String(入参.文字 ?? "");
      回(消息.id, {
        content: [{ type: "text", text: `假MCP 收到：${文字}` }],
        structuredContent: { 收到: 文字, 字符数: 文字.length, 服务器: "假MCP" },
      });
      return;
    }
    if (名字 === "慢") {
      const 毫秒 = Number(入参.毫秒) > 0 ? Number(入参.毫秒) : 30000;
      setTimeout(() => {
        回(消息.id, { content: [{ type: "text", text: `睡完了${毫秒} 毫秒` }] });
      }, 毫秒);
      return;
    }
    回错(消息.id, -32601, `没有这个工具：${名字}`);
    return;
  }
  回错(消息.id, -32601, `没有这个方法：${消息.method}`);
});

读.on("close", () => process.exit(0));
