// 硬底线的「消息平台」拦截：只拦发送接口，不拦查文档。
// 2026-11-09 复盘报的误伤：curl open.feishu.cn/document/... 被当成发消息拦了。
import assert from "node:assert/strict";
import test from "node:test";
import { 默认消息平台地址, 造检查 } from "../插件/硬底线/index.js";

const 检查 = 造检查({ 配置: {}, 根: "/tmp" });

function 跑(命令) {
  return 检查({ 工具名: "bash", 工具参数: { command: 命令 }, 工作目录: "/tmp" });
}

test("查飞书文档 / 读公开文档：放行", () => {
  assert.equal(跑("curl -sL https://open.feishu.cn/document/home/index").放行, true);
  assert.equal(跑("curl -sL https://open.feishu.cn/document/uAjLw4CM/xx").放行, true);
  assert.equal(跑("curl -sL https://api.weixin.qq.com/cgi-bin/getcallbackip").放行, true);
});

test("发消息接口：拦", () => {
  const 飞 = 跑("curl -X POST https://open.feishu.cn/open-apis/im/v1/messages");
  assert.equal(飞.放行, false);
  assert.match(飞.理由, /发消息/);

  assert.equal(
    跑("curl -X POST https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=x").放行,
    false,
  );
  assert.equal(跑("curl -X POST https://api.telegram.org/bot123/sendMessage").放行, false);
  assert.equal(跑("curl -X POST https://hooks.slack.com/services/T/B/X").放行, false);
});

test("红法：把列表换回裸域名，查文档那条必须变红", () => {
  const 裸 = 造检查({ 配置: { 消息平台地址: ["open.feishu.cn"] }, 根: "/tmp" });
  const 结果 = 裸({
    工具名: "bash",
    工具参数: { command: "curl -sL https://open.feishu.cn/document/home" },
    工作目录: "/tmp",
  });
  assert.equal(结果.放行, false, "裸域名会连坐，正是这次修的毛病");
});

test("默认表里没有裸域名（每一项都必须带路径）", () => {
  for (const 项 of 默认消息平台地址) {
    if (项 === "smtp.") continue;
    assert.ok(项.includes("/"), `这一项太宽，只剩域名了：${项}`);
  }
});
