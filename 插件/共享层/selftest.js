// 共享层自检：用临时目录和假板块，不碰真项目、不碰真个人层。
// 正常：模板补齐、权限该放的放该拦的拦、体检抓得住归属不对和死条目。
// 坏样本：同样的坏样本必须真被抓住；抓住了就退出 1，证明检查不是摆设。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  确保共享层,
  体检共享层,
  建权限检查,
  合权限表,
  默认权限,
  读权限表,
  检查权限表缺键,
  规整板块名,
} from "./核心.mjs";

const 是坏样本 = process.argv.includes("--坏样本");
const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生共享层自检-"));

function 写(相对, 内容) {
  const 位置 = path.join(根, 相对);
  fs.mkdirSync(path.dirname(位置), { recursive: true });
  fs.writeFileSync(位置, 内容, "utf8");
}

function 造板块(名字) {
  写(
    `板块/${名字}/名片.md`,
    `# ${名字}\n\n## 擅长什么\n\n- 会${名字}的活\n`,
  );
  写(`板块/${名字}/配置.json`, `${JSON.stringify({ 名字, 模型: null }, null, 2)}\n`);
}

let 退出码 = 0;

try {
  造板块("脑壳");
  造板块("锤子");
  造板块("复盘");
  写("个人层/说明.md", "私人资料\n");

  // 1. 补模板：缺什么补什么，再跑一次不重复补。
  const 第一次 = 确保共享层(根);
  assert.ok(第一次.新建.length > 0, "第一次应该补出一批模板");
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(根, "共享", "项目清单.json"), "utf8")),
    { 项目: {} },
    "项目清单应该从 {\"项目\": {}} 开始",
  );
  for (const 名字 of ["脑壳", "锤子", "复盘"]) {
    assert.ok(
      fs.existsSync(path.join(根, "共享", "区域", `${名字}.md`)),
      `应该给「${名字}」建区域文件`,
    );
  }
  assert.ok(fs.existsSync(path.join(根, "个人层")), "个人层文件夹应该建出来");
  assert.ok(fs.existsSync(path.join(根, "共享", "台账", ".gitkeep")), "台账应该建出来");
  for (const 文件 of ["通知板.md", "待办板.md", "总索引.md", "能力更新记录.md"]) {
    const 文本 = fs.readFileSync(path.join(根, "共享", 文件), "utf8");
    assert.match(文本.split("\n")[0], /^这份文件回答：/, `${文件} 第一行要说明它回答什么`);
  }
  const 第二次 = 确保共享层(根);
  assert.deepEqual(第二次.新建, [], "第二次不该再补，已有的一个字都不动");

  // 2. 权限：该拦的拦，该放的放。
  const 检查 = 建权限检查({ 根, 权限表: 默认权限 });
  const 查 = (名字, 工具名, 参数) =>
    检查.检查({ 名字, 工具名, 参数, 工作目录: 根 });

  assert.equal(规整板块名("板块-锤子"), "锤子");
  assert.equal(规整板块名("锤子-帮手-1"), "锤子");
  assert.equal(规整板块名("板块-版本之子-帮手-2"), "版本之子");

  assert.equal(查("锤子", "read", { path: "个人层/说明.md" }).放行, false);
  assert.match(查("锤子", "read", { path: "个人层/说明.md" }).理由, /个人层只有复盘能碰/);
  assert.equal(查("脑壳", "grep", { path: "个人层", pattern: "x" }).放行, false);
  assert.equal(查("版本之子", "ls", { path: "个人层" }).放行, false);
  assert.equal(查("复盘", "read", { path: "个人层/说明.md" }).放行, true);
  assert.equal(查("板块-复盘", "write", { path: "个人层/新.md" }).放行, true);

  assert.equal(查("锤子", "write", { path: "共享/主人画像.md" }).放行, false);
  assert.match(查("锤子", "write", { path: "共享/主人画像.md" }).理由, /参考/);
  assert.equal(查("锤子", "write", { path: "共享/主人画像-参考.md" }).放行, true);
  assert.equal(查("脑壳", "write", { path: "共享/主人画像.md" }).放行, true);
  assert.equal(查("复盘", "write", { path: "共享/主人画像.md" }).放行, true);

  assert.equal(查("锤子", "write", { path: "共享/区域/锤子.md" }).放行, true);
  assert.equal(查("锤子", "write", { path: "共享/区域/脑壳.md" }).放行, false);
  assert.match(查("锤子", "write", { path: "共享/区域/脑壳.md" }).理由, /地盘|请求/);

  assert.equal(查("锤子", "write", { path: "板块/锤子/笔记.md" }).放行, true);
  assert.equal(查("锤子", "write", { path: "板块/脑壳/笔记.md" }).放行, false);
  assert.match(查("锤子", "write", { path: "板块/脑壳/笔记.md" }).理由, /地盘|请求/);
  // 身份卡和板块画像不再单独拦；手改由 bin/check 报「被手改过」。
  assert.equal(查("锤子", "write", { path: "板块/锤子/身份卡.md" }).放行, true);
  assert.equal(查("锤子", "write", { path: "板块/锤子/板块画像.md" }).放行, true);
  // 台账也不再单独拦，按 共享/ 的默认规则放行。
  assert.equal(查("锤子", "write", { path: "共享/台账/派单.jsonl" }).放行, true);
  assert.equal(查("锤子", "write", { path: "宪法/总宪法.md" }).放行, false);
  assert.equal(查("锤子", "read", { path: "宪法/总宪法.md" }).放行, true);
  assert.equal(查("锤子", "write", { path: "随便/新文件.txt" }).放行, true);

  // 2b. 本机配置按路径覆盖：只改「读」时「写」还按默认；新加的路径也生效。
  const 本机表 = 合权限表(默认权限, {
    "个人层/": { 读: "所有" },
    "共享/区域/脑壳.md": { 读: "所有", 写: ["脑壳"] },
  });
  const 检查本机 = 建权限检查({ 根, 权限表: 本机表 });
  const 查覆盖 = (名字, 工具名, 参数) =>
    检查本机.检查({ 名字, 工具名, 参数, 工作目录: 根 });

  assert.equal(查覆盖("锤子", "read", { path: "个人层/说明.md" }).放行, true);
  assert.equal(查覆盖("锤子", "write", { path: "个人层/新.md" }).放行, false);
  assert.equal(查覆盖("锤子", "write", { path: "共享/区域/脑壳.md" }).放行, false);
  assert.equal(查覆盖("脑壳", "write", { path: "共享/区域/脑壳.md" }).放行, true);

  // 2c. 权限.json 只是兜底的覆盖：逐键比对少键（不按键数比），读表时缺键回落兜底。
  const 权限文件 = path.join(根, "插件权限.json");
  const 写权限 = (表) => {
    fs.writeFileSync(权限文件, `${JSON.stringify(表, null, 2)}\n`, "utf8");
  };
  const 全表 = () => structuredClone(默认权限);

  写权限(全表());
  assert.deepEqual(检查权限表缺键(权限文件), [], "全表不该报缺键");

  const 缺一条 = 全表();
  delete 缺一条["共享/区域/"];
  写权限(缺一条);
  const 缺一问题 = 检查权限表缺键(权限文件);
  assert.equal(缺一问题.length, 1, "缺一个键要报一条");
  assert.match(缺一问题[0].说明, /共享\/区域\//, "要点名缺的那个键");
  assert.equal(缺一问题[0].级别, "错误", "缺键级别要是错误");

  写权限(全表());
  assert.deepEqual(检查权限表缺键(权限文件), [], "补回来就不报");

  // 删一条 + 加一条，键数不变：按键数比会漏，逐键比必须抓住。
  const 换一条 = 全表();
  delete 换一条["共享/区域/"];
  换一条["共享/新地盘/"] = { 读: "所有", 写: "同名" };
  assert.equal(
    Object.keys(换一条).length,
    Object.keys(默认权限).length,
    "夹具自己要先保证键数一样",
  );
  写权限(换一条);
  const 换一问题 = 检查权限表缺键(权限文件);
  assert.equal(换一问题.length, 1, "键数不变也要报");
  assert.match(换一问题[0].说明, /共享\/区域\//, "点名缺的那个键");

  // 读权限表：文件里只写一条就是覆盖，整行删掉要回落兜底（不是「没规则 = 放行」）。
  const 读到缺行 = 读权限表(权限文件);
  assert.deepEqual(读到缺行["共享/区域/"], 默认权限["共享/区域/"], "整行删掉要回落兜底规则");
  assert.equal(读到缺行["共享/新地盘/"].写, "同名", "新加的键也要认");

  写权限({ "共享/区域/": { 读: "所有" } });
  const 读到半条 = 读权限表(权限文件);
  assert.deepEqual(读到半条["共享/区域/"], { 读: "所有", 写: "同名" }, "只写读要保留写的兜底");
  assert.deepEqual(读到半条["宪法/"], 默认权限["宪法/"], "没写的键还按兜底");

  // 3. bash 也要认路径：读、写、cd、套一层的 shell、帮手。
  assert.equal(查("锤子", "bash", { command: "cat 个人层/说明.md" }).放行, false);
  assert.match(查("锤子", "bash", { command: "cat 个人层/说明.md" }).理由, /个人层只有复盘能碰/);
  assert.equal(查("复盘", "bash", { command: "cat 个人层/说明.md" }).放行, true);
  assert.equal(查("锤子", "bash", { command: "echo 坏 > 共享/主人画像.md" }).放行, false);
  assert.equal(查("锤子", "bash", { command: "cp 个人层/说明.md 临时/拷贝.md" }).放行, false);
  assert.equal(查("锤子", "bash", { command: "cd 个人层 && cat 说明.md" }).放行, false);
  assert.equal(查("锤子", "bash", { command: 'bash -c "cat 个人层/说明.md"' }).放行, false);
  assert.equal(查("锤子", "bash", { command: "ls 板块/脑壳" }).放行, true);
  assert.equal(查("锤子-帮手-1", "read", { path: "个人层/说明.md" }).放行, false);
  assert.equal(查("锤子-帮手-1", "write", { path: "板块/锤子/帮手笔记.md" }).放行, true);

  // 3b. 闸门：参数不全就拒（没工具名、write/edit 没 path、bash 空命令），不能借「没参数」绕过整张表。
  //     工具名不认识那条兜底（核心.mjs 末尾 return 放行:true）是插件工具的通道，本轮不动，
  //     所以这里不追它，反而反向钉死：插件工具名必须放行。
  // ① 空参数：没传工具名，拒。
  assert.equal(检查.检查({}).放行, false, "空参数不能放行");
  assert.match(检查.检查({}).理由, /没传工具名/, "空参数的拒绝理由要说没传工具名");
  // ② write/edit 没给 path、或 path 不是非空字符串。
  assert.equal(查("锤子", "write", {}).放行, false, "write 没 path 不能放行");
  assert.equal(查("锤子", "write", { path: "  " }).放行, false, "write 空白 path 不能放行");
  assert.equal(查("锤子", "edit", { path: 123 }).放行, false, "edit path 不是字符串不能放行");
  // ③ bash 空命令、空白命令。
  assert.equal(查("锤子", "bash", {}).放行, false, "bash 没命令不能放行");
  assert.equal(查("锤子", "bash", { command: "   " }).放行, false, "bash 空白命令不能放行");
  // ④ 工具名为空（单独一条，跟「工具名不认识」分开）——那是调用方没传，一定判。
  assert.equal(查("锤子", "", { path: "共享/总索引.md" }).放行, false, "空工具名不能放行");
  assert.equal(查("锤子", "   ", {}).放行, false, "空白工具名不能放行");
  // ⑤ 插件工具名（「搜对话」「写记忆」「发消息」「派单」这类）必须放行，否则叹生当场瘫。
  for (const 插件工具 of ["搜对话", "写记忆", "发消息", "派单"]) {
    assert.equal(
      查("锤子", 插件工具, {}).放行,
      true,
      `${插件工具} 这种插件工具名必须放行`,
    );
    assert.equal(
      查("锤子", 插件工具, { 任意: "参数" }).放行,
      true,
      `${插件工具} 带参数也要放行`,
    );
  }
  // ⑥ 对照组：参数齐全的正常路照旧放行，别为了堵洞把正常路堵死。
  assert.equal(查("锤子", "write", { path: "板块/锤子/笔记.md" }).放行, true, "自己地盘的 write 要放行");
  assert.equal(查("锤子", "read", { path: "共享/总索引.md" }).放行, true, "正常 read 要放行");
  assert.equal(查("锤子", "bash", { command: "ls 板块/锤子" }).放行, true, "只读 bash 要放行");
  // ls / grep / find 原来就不带 path（看当前目录），「缺 path 就拒」不能把它们误伤（研究 2026-11-10 提的）。
  assert.equal(查("锤子", "ls", {}).放行, true, "ls 不带 path 要照旧放行");
  assert.equal(查("锤子", "grep", { pattern: "x" }).放行, true, "grep 不带 path 要照旧放行");
  assert.equal(查("锤子", "find", {}).放行, true, "find 不带 path 要照旧放行");

  // 4. 体检：归属对不上、死条目都要报。
  写(
    "共享/项目清单.json",
    `${JSON.stringify(
      { 项目: { 测试项目: { 归谁: "脑壳", 记忆: "板块/脑壳/记忆/项目记忆/测试项目.md" } } },
      null,
      2,
    )}\n`,
  );
  写("板块/脑壳/记忆/项目记忆/测试项目.md", "项目记忆\n");
  写("板块/脑壳/名片.md", "# 脑壳\n\n## 负责的项目\n\n- 测试项目\n");
  写("板块/锤子/名片.md", "# 锤子\n\n## 负责的项目\n\n- 测试项目：归 锤子\n");
  写(
    "共享/总索引.md",
    [
      "这份文件回答：东西都在哪。",
      "",
      "# 总索引",
      "",
      "## 项目",
      "- 测试项目：归 脑壳",
      "",
      "## 指针",
      "- `共享/项目清单.json`",
      "- `共享/没有这个文件.md`",
      "",
    ].join("\n"),
  );

  const 问题 = 体检共享层({ 根 });
  const 抓到归属 = 问题.some((项) => /名片里说.*测试项目.*归.*锤子/.test(项.说明));
  const 抓到死条目 = 问题.some((项) => /死条目/.test(项.说明));

  if (!抓到归属 || !抓到死条目) {
    console.error(`共享层自检没抓住坏样本：${JSON.stringify(问题)}`);
    退出码 = 是坏样本 ? 0 : 1;
  } else if (是坏样本) {
    console.error("共享层坏样本按预期报错：归属对不上、死条目都抓住了");
    退出码 = 1;
  } else {
    console.log("共享层自检通过：模板补齐、权限该拦的拦、体检抓得住坏样本");
    退出码 = 0;
  }
} catch (错误) {
  console.error(`共享层自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
