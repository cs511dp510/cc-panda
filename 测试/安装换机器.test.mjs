// 10 安装与换机器验收：bin/setup 计划/真装/端口被占，bin/ready 缺什么。
// 全部用临时目录；测试里一律 --不装自启，不往真的 ~/Library/LaunchAgents 写东西。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";

function 找真实依赖(起点) {
  let 当前 = path.resolve(起点);
  while (true) {
    const 候选 = path.join(当前, "node_modules");
    if (fs.existsSync(候选)) return 候选;
    const 上一级 = path.dirname(当前);
    if (上一级 === 当前) return null;
    当前 = 上一级;
  }
}

function 复制项目到临时目录() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生换机器-"));
  const 排除 = new Set([".git", "node_modules", "data", ".副本"]);
  fs.cpSync(项目根, 根, {
    recursive: true,
    filter(源) {
      const 相对 = path.relative(项目根, 源);
      if (!相对) return true;
      const 第一段 = 相对.split(path.sep)[0];
      return !排除.has(第一段);
    },
  });
  const 依赖 = 找真实依赖(项目根);
  if (依赖) fs.symlinkSync(依赖, path.join(根, "node_modules"), "dir");
  fs.rmSync(path.join(根, "config", "本机.json"), { force: true });
  return 根;
}

function 跑脚本(根, 脚本, 参数 = [], 环境 = {}) {
  return spawnSync(process.execPath, [path.join(根, 脚本), ...参数], {
    cwd: 根,
    encoding: "utf8",
    timeout: 600000,
    // 跑的是「根」里那份脚本，体检就要看这一份根的数据。外层 shell 可能带着真的 TANSHENG_ROOT，
    // 不盖掉的话 bin/check 会跑去体检真项目（备份目的地也按临时 HOME 算），红得莫名其妙。
    env: { ...process.env, TANSHENG_ROOT: 根, ...环境 },
  });
}

function 最后一行(文本) {
  return String(文本 ?? "")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .at(-1);
}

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

function 占端口(端口) {
  return new Promise((解决, 拒绝) => {
    const 服务 = net.createServer();
    服务.once("error", 拒绝);
    服务.listen(端口, "127.0.0.1", () => 解决(服务));
  });
}

test("23. bin/setup 不带 --go 只打印计划，什么都不动", () => {
  const 根 = 复制项目到临时目录();
  try {
    const 结果 = 跑脚本(根, "bin/setup");
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /安装计划/);
    assert.match(结果.stdout, /npm ci/);
    assert.equal(fs.existsSync(path.join(根, "config", "本机.json")), false, "只看计划不该生成配置");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("24. bin/setup --go --不装自启：生成配置、首次备份、不写 LaunchAgents；bin/check 通过", async () => {
  const 根 = 复制项目到临时目录();
  const 家 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生换机器家-"));
  try {
    // 不跟这台机器上可能正在跑的叹生抢默认端口：把模板端口改成两个空闲端口。
    const 模板路径 = path.join(根, "config", "本机.模板.json");
    const 模板 = JSON.parse(fs.readFileSync(模板路径, "utf8"));
    模板.端口 = {
      发动机: await 找空闲端口(),
      界面: await 找空闲端口(),
    };
    fs.writeFileSync(模板路径, JSON.stringify(模板, null, 2), "utf8");

    const 备份 = path.join(根, "备份目的地");
    const 结果 = 跑脚本(
      根,
      "bin/setup",
      [
        "--go",
        "--不装自启",
        "--模型",
        "假/假",
        "--备份目的地",
        备份,
      ],
      { HOME: 家, TANSHENG_SETUP_SKIP_FINAL: "1" },
    );
    assert.equal(结果.status, 0, `${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /Node 版本/);
    assert.match(结果.stdout, /首次备份/);
    assert.match(结果.stdout, /按 --不装自启 跳过/);

    const 配置 = JSON.parse(fs.readFileSync(path.join(根, "config", "本机.json"), "utf8"));
    assert.deepEqual(配置.默认模型, { 提供方: "假", 型号: "假" });
    assert.equal(配置.备份目的地, 备份);
    const 库键 = "个人笔记" + "库";
    assert.ok(配置[库键], "新机器配置里要有库的开关");
    assert.deepEqual(配置[库键].路径, []);
    assert.equal(配置[库键].允许读, false);

    assert.equal(
      fs.existsSync(path.join(家, "Library", "LaunchAgents")),
      false,
      "带 --不装自启 不许写 LaunchAgents",
    );

    const 体检 = 跑脚本(根, "bin/check");
    assert.equal(体检.status, 0, `${体检.stdout}\n${体检.stderr}`);
    assert.equal(最后一行(体检.stdout), "体检通过");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
    fs.rmSync(家, { recursive: true, force: true });
  }
});

test("25. 端口被占：bin/setup 停下并说清楚被谁占了", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生端口测试-"));
  const 端口 = await new Promise((解决) => {
    const 服务 = net.createServer();
    服务.listen(0, "127.0.0.1", () => {
      const 值 = 服务.address().port;
      服务.close(() => 解决(值));
    });
  });
  const 占位 = await 占端口(端口);
  try {
    fs.writeFileSync(
      path.join(根, "package.json"),
      JSON.stringify({ name: "测试", type: "module", engines: { node: ">=22.19" } }, null, 2),
      "utf8",
    );
    fs.mkdirSync(path.join(根, "config"), { recursive: true });
    fs.writeFileSync(
      path.join(根, "config", "本机.json"),
      JSON.stringify({ 端口: { 发动机: 端口, 界面: 端口 + 1 } }, null, 2),
      "utf8",
    );
    const 结果 = 跑脚本(项目根, "bin/setup", ["--go", "--不装自启", "--根", 根]);
    assert.notEqual(结果.status, 0);
    assert.match(`${结果.stdout}\n${结果.stderr}`, /被占用/);
    assert.match(`${结果.stdout}\n${结果.stderr}`, new RegExp(String(端口)));
  } finally {
    占位.close();
    fs.rmSync(根, { recursive: true, force: true });
  }
});

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

test("26. bin/ready：条件不满足列出缺哪几条；补齐后说可以启用", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生ready测试-"));
  try {
    写文件(
      path.join(根, "bin", "test"),
      "#!/usr/bin/env node\nconsole.log('全部通过');\nprocess.exit(0);\n",
    );
    fs.chmodSync(path.join(根, "bin", "test"), 0o755);

    const 缺 = 跑脚本(项目根, "bin/ready", ["--根", 根]);
    assert.notEqual(缺.status, 0);
    assert.match(缺.stdout, /✗/);
    assert.match(缺.stdout, /还差 4 条/);

    写文件(
      path.join(根, "共享", "台账", "消息.jsonl"),
      [
        JSON.stringify({ 编号: "消息-1", 动作: "发出", 类型: "派单", 谁: "脑壳", 给谁: "锤子" }),
        JSON.stringify({ 编号: "消息-1", 动作: "销账", 谁: "锤子", 给谁: "脑壳" }),
        JSON.stringify({ 编号: "消息-2", 动作: "发出", 类型: "纠正", 谁: "复盘", 给谁: "锤子" }),
        JSON.stringify({ 编号: "消息-3", 动作: "发出", 类型: "报备", 谁: "锤子", 给谁: "脑壳" }),
      ].join("\n") + "\n",
    );
    写文件(
      path.join(根, "data", "插件", "交流", "消息.jsonl"),
      JSON.stringify({ 编号: "消息-2", 正文: "以后先看再删文件", 谁: "复盘", 给谁: "锤子" }) + "\n",
    );
    写文件(
      path.join(根, "板块", "锤子", "记忆", "私有记忆.md"),
      "# 私有记忆\n\n## §五 决策与坑\n\n- 以后先看再删文件\n",
    );
    写文件(
      path.join(根, "共享", "台账", "宪法改动.jsonl"),
      JSON.stringify({ 板块: "锤子", 改前: "sha256:a", 改后: "sha256:b" }) + "\n",
    );
    写文件(
      path.join(根, "共享", "能力更新记录.md"),
      "# 能力更新记录\n\n2026-11-03 · 加了界面接口\n",
    );

    const 齐 = 跑脚本(项目根, "bin/ready", ["--根", 根]);
    assert.equal(齐.status, 0, `${齐.stdout}\n${齐.stderr}`);
    assert.match(齐.stdout, /✓ 有一张派单从发出到销账/);
    assert.match(齐.stdout, /✓ 有一次纠正被采纳/);
    assert.match(齐.stdout, /✓ 有板块自己改了宪法并报备/);
    assert.match(齐.stdout, /✓ 共享\/能力更新记录/);
    assert.equal(最后一行(齐.stdout), "可以启用");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
