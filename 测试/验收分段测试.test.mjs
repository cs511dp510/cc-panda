// 验收分段：判档后的测试拆成两段（副本只跑相关测试、全量归验收在合完后跑）。
// 三条都要能真的红：映射挑错、白名单放行全量、合后全量红却不 revert。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";
import { 类型们 } from "../bin/共用/找测试.mjs";
import {
  判副本测试命令,
  相关测试文件,
  组相关测试命令,
  没找到测试说法,
  测试文件后缀们,
} from "../bin/共用/映射.mjs";
import { 建验收 } from "../插件/验收/核心.mjs";

test("1. 映射：改插件挑该插件的测试，改文档挑不出来", () => {
  // 后缀这张表跟 bin/共用/找测试.mjs 的「类型们」是同一笔账：两边不一致就红。
  assert.deepEqual(
    测试文件后缀们,
    [`.${类型们.测试}`, 类型们.自检],
    "映射里的测试文件后缀要跟 找测试.mjs 的「类型们」对得上",
  );

  const 有 = 相关测试文件(项目根, ["插件/派活/核心.mjs"]);
  assert.ok(有.includes("插件/派活/selftest.js"), `改派活要挑到它的自检，实际：${JSON.stringify(有)}`);
  assert.ok(
    有.includes("测试/派活验收.test.mjs"),
    `改派活要挑到顶层的派活验收测试，实际：${JSON.stringify(有)}`,
  );

  assert.deepEqual(相关测试文件(项目根, ["README.md"]), [], "改 README 挑不出测试，应该是空数组");
  assert.deepEqual(
    相关测试文件(项目根, ["板块/锤子/名片.md", "共享/项目清单.json", "config/本机.json"]),
    [],
    "文档、板块、共享、config 都挑不出来",
  );

  const 界面 = 相关测试文件(项目根, ["界面/外壳/窗口.mjs"]);
  assert.deepEqual(界面, ["测试/界面外壳.test.mjs"], "改界面挑界面外壳那条测试");

  const 内核 = 相关测试文件(项目根, ["内核/发动机.mjs"]);
  assert.ok(内核.length > 10, `改内核要挑 测试/ 下所有 .test.mjs，实际只挑了 ${内核.length} 个`);
  assert.ok(
    内核.every((一) => 一.startsWith("测试/") && 一.endsWith(".test.mjs")),
    "改 bin/内核 只挑 测试/ 下的 .test.mjs",
  );
});

test("2. 白名单：副本里只放行带具体测试文件路径的命令", () => {
  const 全量 = 判副本测试命令(["bin/test"]);
  assert.equal(全量.放行, false, "bin/test 是跑全量，副本里不许跑");
  assert.ok(全量.理由.includes("副本里不许跑全量"), `理由要逐字写清，实际：${全量.理由}`);
  assert.ok(全量.理由.includes("全量由验收合完在主目录跑"), `理由要写清全量归哪，实际：${全量.理由}`);

  assert.equal(
    判副本测试命令(["bin/test", "--只跑", "测试/派活验收.test.mjs"]).放行,
    true,
    "带具体测试文件的命令要放行",
  );
  assert.equal(
    判副本测试命令(["bin/test", "--只跑", "测试/a.test.mjs,测试/b.test.mjs"]).放行,
    true,
    "逗号拼起来的多个测试文件也要放行",
  );
  assert.equal(
    判副本测试命令([process.execPath, "selftest.js"]).放行,
    true,
    "自检命令带 selftest.js，要放行",
  );

  // 换个名字的全量命令也必须拦：判据不是「像不像 bin/test」。
  assert.equal(判副本测试命令(["node", "bin/跑测试.mjs"]).放行, false, "换名字的全量命令也要拦");
  assert.equal(判副本测试命令(["./bin/跑测试.mjs", "--全部"]).放行, false, "换名字的全量命令也要拦");
  assert.equal(判副本测试命令(["npm", "test"]).放行, false, "npm test 也是全量，要拦");
});

test("3. 合后全量：红了撤掉这一次合并，绿了台账两栏都在", async () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生验收分段-"));
  const 仓库 = path.join(根, "仓库");
  try {
    造仓库(仓库);
    造副本(仓库, "红活", "红活改的\n");

    const 基线 = 跑git(仓库, ["rev-parse", "HEAD"]);
    const 红验收 = 造验收(根, { 合后全量命令: [process.execPath, "-e", "process.exit(1)"] });
    const 红 = await 红验收.验并合({ 仓库, 分支: "派活/红活", 名字: "红活", 派的人: "锤子" });

    assert.equal(红.结果, "合后全量红，已撤回", `合后全量红要撤回，实际：${JSON.stringify(红)}`);
    assert.equal(红.合后全量, "红，已撤回");

    const 红行 = 读台账(根).find((行) => 行.分支 === "派活/红活");
    assert.ok(红行, "红的那次也要记台账");
    assert.equal(红行.合后全量, "红，已撤回", "台账的合后全量要写「红，已撤回」");
    assert.ok(红行.相关测试, "台账要有「相关测试」这一栏");
    assert.equal(typeof 红行.相关测试.条数, "number", "相关测试要带条数");
    assert.match(红行.理由 ?? "", /相关测试绿、合后全量红/, "理由要写清相关测试绿、全量红");

    // 撤掉的是「这一次合并」，不是往前撤一串：基线提交还在，主目录回到合之前。
    assert.equal(fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"), "初始内容\n", "撤回了就要回到合之前");
    assert.equal(
      git输出(仓库, ["merge-base", "--is-ancestor", 基线, "HEAD"]).status,
      0,
      "基线提交不能被一起撤掉",
    );
    // 撤的就是这一次合并：基线到现在的 diff 里不能再有那次改动了。
    assert.equal(
      跑git(仓库, ["diff", "--name-only", 基线, "HEAD"]),
      "",
      "revert 只该撤这一次合并，基线到 HEAD 不该再有任何改动",
    );
    assert.equal(
      跑git(仓库, ["rev-parse", "HEAD^", "HEAD~1"]).split("\n")[0],
      红.合并提交,
      "revert 出来的提交应该直接坐在合并提交上面",
    );
    assert.notEqual(git输出(仓库, ["rev-parse", "HEAD"]), 红.合并提交, "HEAD 不该还停在合并提交上");
    assert.match(跑git(仓库, ["log", "-1", "--format=%s"]), /^Revert/, "最上面应该是 revert 出来的提交");
    assert.ok(fs.existsSync(path.join(仓库, "第二份.txt")), "合之前就有的文件要还在");

    // 绿的那次：台账两栏都有，合后全量写「通过」。
    造副本(仓库, "绿活", "绿活改的\n");
    const 绿验收 = 造验收(根, { 合后全量命令: [process.execPath, "-e", "process.exit(0)"] });
    const 绿 = await 绿验收.验并合({ 仓库, 分支: "派活/绿活", 名字: "绿活", 派的人: "锤子" });
    assert.equal(绿.结果, "已合", `合后全量绿要照常合，实际：${JSON.stringify(绿)}`);
    assert.equal(绿.合后全量, "通过");

    const 绿行 = 读台账(根).find((行) => 行.分支 === "派活/绿活" && 行.结果 === "已合");
    assert.ok(绿行, "绿的那次台账要有已合");
    assert.ok(绿行.相关测试, "台账要有「相关测试」这一栏");
    assert.equal(绿行.合后全量, "通过", "台账的合后全量要写「通过」");
    // 改的是说明.txt（挑不出测试）：相关测试那一栏要写清「没找到对应测试，按没测处理」。
    assert.equal(绿行.相关测试.结果, 没找到测试说法);
    assert.equal(fs.readFileSync(path.join(仓库, "说明.txt"), "utf8"), "绿活改的\n", "绿的那次要真合进去");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("4. 组命令：命令模板里的 {文件} 换成挑出来的测试", () => {
  const 设置 = { 相关测试命令: ["bin/test", "--只跑", "{文件}"] };
  assert.deepEqual(组相关测试命令(设置, ["测试/a.test.mjs"]), [
    "bin/test",
    "--只跑",
    "测试/a.test.mjs",
  ]);
  assert.deepEqual(
    组相关测试命令(设置, ["测试/a.test.mjs", "测试/b.test.mjs"]),
    ["bin/test", "--只跑", "测试/a.test.mjs,测试/b.test.mjs"],
    "多个文件用逗号拼成一串（bin/test 一次 --只跑 只认一个值）",
  );
  assert.deepEqual(组相关测试命令({ 相关测试命令: ["node", "--test"] }, ["a.test.mjs"]), [
    "node",
    "--test",
    "a.test.mjs",
  ], "没写占位就在末尾追加");
  assert.deepEqual(组相关测试命令(设置, []), ["bin/test", "--只跑"], "没有文件就把占位那段去掉");
  // 组出来的命令一定过白名单（白名单跟组命令得对得上）
  assert.equal(判副本测试命令(组相关测试命令(设置, ["测试/a.test.mjs", "测试/b.test.mjs"])).放行, true);
});

test("5. 命令行入口：验收靠子进程调它，不 import（插件不许引自己文件夹外面）", () => {
  const 脚本 = path.join(项目根, "bin", "共用", "映射.mjs");
  assert.ok(fs.existsSync(脚本), `命令行入口要在：${脚本}`);
  assert.equal(
    fs.existsSync(path.join(项目根, "插件", "验收", "映射.mjs")),
    false,
    "映射不许再留在插件文件夹里（插件之间不互相 import，插件也不引文件夹外面）",
  );

  const 跑 = (参数们) =>
    spawnSync(process.execPath, [脚本, ...参数们], { encoding: "utf8", timeout: 60000 });

  const 挑 = 跑(["--json", 项目根, "--改动", "插件/派活/核心.mjs"]);
  assert.equal(挑.status, 0, `--json 要正常退出：${挑.stderr}`);
  const 文件们 = JSON.parse(挑.stdout);
  assert.ok(Array.isArray(文件们), "--json 要打印一个 JSON 数组");
  assert.ok(文件们.includes("插件/派活/selftest.js"));
  assert.ok(文件们.includes("测试/派活验收.test.mjs"));

  const 判好 = 跑(["--判命令", JSON.stringify(["bin/test", "--只跑", "测试/a.test.mjs"])]);
  assert.equal(判好.status, 0);
  assert.equal(JSON.parse(判好.stdout).放行, true);

  const 判坏 = 跑(["--判命令", JSON.stringify(["bin/test"])]);
  assert.equal(判坏.status, 0);
  const 坏 = JSON.parse(判坏.stdout);
  assert.equal(坏.放行, false);
  assert.ok(坏.理由.includes("副本里不许跑全量"));

  const 组 = 跑(["--组命令", JSON.stringify(["bin/test", "--只跑", "{文件}"]), JSON.stringify(["测试/a.test.mjs"])]);
  assert.equal(组.status, 0);
  assert.deepEqual(JSON.parse(组.stdout).命令, ["bin/test", "--只跑", "测试/a.test.mjs"]);

  const 坏参 = 跑(["--不认识的"]);
  assert.notEqual(坏参.status, 0, "不认识的参数要非 0 退出");
  assert.match(坏参.stderr, /不认识/, "坏参数要在 stderr 说清");
});

function git输出(目录, 参数) {
  return spawnSync("git", ["-c", "core.quotepath=false", "-C", 目录, ...参数], {
    encoding: "utf8",
    timeout: 60000,
  });
}

function 跑git(目录, 参数) {
  const 结果 = git输出(目录, 参数);
  if (结果.status !== 0) throw new Error(`git ${参数.join(" ")} 失败：${结果.stderr || 结果.stdout}`);
  return String(结果.stdout ?? "").trim();
}

function 写(仓库, 相对, 内容) {
  const 位置 = path.join(仓库, 相对);
  fs.mkdirSync(path.dirname(位置), { recursive: true });
  fs.writeFileSync(位置, 内容, "utf8");
}

function 提交(仓库, 说明) {
  跑git(仓库, ["add", "--", "."]);
  跑git(仓库, [
    "-c",
    "user.name=叹生测试",
    "-c",
    "user.email=测试@example.invalid",
    "commit",
    "-m",
    说明,
  ]);
}

function 造仓库(仓库) {
  fs.mkdirSync(仓库, { recursive: true });
  跑git(仓库, ["init", "-b", "main", "."]);
  写(仓库, ".gitignore", ".副本/\n");
  写(仓库, "说明.txt", "初始内容\n");
  提交(仓库, "初始");
  // 再来一个提交：验证 revert 只撤这一次合并，不往前撤一串。
  写(仓库, "第二份.txt", "合之前就有的\n");
  提交(仓库, "第二份");
}

function 造副本(仓库, 名字, 内容) {
  const 副本 = path.join(仓库, ".副本", 名字);
  跑git(仓库, ["worktree", "add", "-b", `派活/${名字}`, 副本, "main"]);
  写(副本, "说明.txt", 内容);
  const 提交了 = 跑git(副本, ["add", "--", "说明.txt"]);
  void 提交了;
  跑git(副本, [
    "-c",
    "user.name=叹生测试",
    "-c",
    "user.email=测试@example.invalid",
    "commit",
    "-m",
    `副本 ${名字}`,
  ]);
}

function 造验收(根, 覆盖 = {}) {
  return 建验收({
    根,
    插件目录: path.join(项目根, "插件", "验收"),
    配置: {
      验收: {
        相关测试命令: [process.execPath, "-e", "process.exit(0)"],
        合后全量命令: [process.execPath, "-e", "process.exit(0)"],
        审核开关: false,
        测试超时毫秒: 30000,
        ...覆盖,
      },
    },
    取能力: async () => {
      throw new Error("这个测试不装别的插件");
    },
    订阅: () => () => {},
    发事件: () => {},
  });
}

function 读台账(根) {
  const 文件 = path.join(根, "共享", "台账", "验收.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((行) => JSON.parse(行));
}
