// 03a 验收：身份卡和板块画像生成、手改报错、总宪法缺节和指纹、bin/check 可扩展。
// 全部用临时目录里的假板块，不碰项目里的板块和 data。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 项目根 = path.resolve(path.dirname(本文件), "..");
const 身份卡文件名 = "身份卡.md";
const 板块画像文件名 = "板块画像.md";
const 总宪法文件名 = path.join("宪法", "总宪法.md");

function 跑体检(根, 额外 = []) {
  return spawnSync(process.execPath, [path.join(项目根, "bin", "check"), "--根", 根, ...额外], {
    cwd: 项目根,
    encoding: "utf8",
    timeout: 60000,
  });
}

function 最后一行(文本) {
  return String(文本).trimEnd().split(/\r?\n/).at(-1);
}

function 造根() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生宪法身份-"));
  fs.mkdirSync(path.join(根, "宪法"), { recursive: true });
  fs.copyFileSync(path.join(项目根, 总宪法文件名), path.join(根, 总宪法文件名));
  return 根;
}

function 读当前版本(根) {
  const 文本 = fs.readFileSync(path.join(根, 总宪法文件名), "utf8");
  const 匹配 = /^版本\s*[:：]\s*(\d+)\s*$/m.exec(文本);
  assert.ok(匹配, "总宪法头部要有版本号");
  return Number(匹配[1]);
}

function 造板块(根, 名字 = "测试板块") {
  const 目录 = path.join(根, "板块", 名字);
  fs.mkdirSync(path.join(目录, "技能"), { recursive: true });
  fs.writeFileSync(
    path.join(目录, "名片.md"),
    `# ${名字}\n\n## 擅长什么\n\n- 会测试\n- 会写文档\n`,
    "utf8",
  );
  fs.writeFileSync(path.join(目录, "宪法.md"), `# ${名字}宪法\n`, "utf8");
  fs.writeFileSync(
    path.join(目录, "配置.json"),
    JSON.stringify(
      {
        名字,
        模型: { 提供方: "假", 型号: "假" },
        专属插件: ["测试专属"],
      },
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(path.join(目录, "技能", "会测试.md"), "# 会测试\n", "utf8");
  return 目录;
}

function 清理(根) {
  fs.rmSync(根, { recursive: true, force: true });
}

test("1. 最小板块：--写 生成身份卡和画像，再 bin/check 通过", () => {
  const 根 = 造根();
  try {
    const 当前版本 = 读当前版本(根);
    const 板块目录 = 造板块(根);
    const 结果 = 跑体检(根, ["--写"]);
    assert.equal(结果.status, 0, `--写 应该成功：\n${结果.stdout}\n${结果.stderr}`);
    assert.equal(最后一行(结果.stdout), "体检通过");

    const 身份卡路径 = path.join(板块目录, 身份卡文件名);
    const 画像路径 = path.join(板块目录, 板块画像文件名);
    assert.ok(fs.existsSync(身份卡路径), "--写 后应该有身份卡.md");
    assert.ok(fs.existsSync(画像路径), "--写 后应该有板块画像.md");

    const 身份卡 = fs.readFileSync(身份卡路径, "utf8");
    const 画像 = fs.readFileSync(画像路径, "utf8");
    assert.equal(身份卡.split(/\r?\n/)[0], "程序生成，手改无效");
    assert.equal(画像.split(/\r?\n/)[0], "程序生成，手改无效");
    assert.match(身份卡, /名字：测试板块/);
    assert.match(身份卡, /模型：假 \/ 假/);
    assert.match(身份卡, new RegExp(`总宪法版本：第 ${当前版本} 版`));
    assert.match(身份卡, /常驻对话：还没有常驻对话/);
    assert.match(身份卡, /公共插件：/);
    assert.match(身份卡, /专属插件：测试专属/);
    assert.match(画像, /技能\/会测试\.md/);
    assert.match(画像, /会测试/);
    assert.match(画像, /会写文档/);

    const 查 = 跑体检(根);
    assert.equal(查.status, 0, `刚生成完应该通过：\n${查.stdout}\n${查.stderr}`);
    assert.equal(最后一行(查.stdout), "体检通过");
  } finally {
    清理(根);
  }
});

test("2. 同样的输入生成两次，内容一字不差；删掉后 --写 能补回来", () => {
  const 根 = 造根();
  try {
    const 板块目录 = 造板块(根);
    const 第一次 = 跑体检(根, ["--写"]);
    assert.equal(第一次.status, 0, 第一次.stderr);
    const 身份卡1 = fs.readFileSync(path.join(板块目录, 身份卡文件名), "utf8");
    const 画像1 = fs.readFileSync(path.join(板块目录, 板块画像文件名), "utf8");

    const 第二次 = 跑体检(根, ["--写"]);
    assert.equal(第二次.status, 0, 第二次.stderr);
    assert.equal(fs.readFileSync(path.join(板块目录, 身份卡文件名), "utf8"), 身份卡1);
    assert.equal(fs.readFileSync(path.join(板块目录, 板块画像文件名), "utf8"), 画像1);

    fs.rmSync(path.join(板块目录, 身份卡文件名));
    const 缺 = 跑体检(根);
    assert.notEqual(缺.status, 0, "身份卡不见后应该报错");

    const 补 = 跑体检(根, ["--写"]);
    assert.equal(补.status, 0, 补.stderr);
    assert.equal(fs.readFileSync(path.join(板块目录, 身份卡文件名), "utf8"), 身份卡1);
  } finally {
    清理(根);
  }
});

test("3. 手改身份卡一个字：bin/check 报错并给出差异", () => {
  const 根 = 造根();
  try {
    const 板块目录 = 造板块(根);
    assert.equal(跑体检(根, ["--写"]).status, 0);

    const 身份卡路径 = path.join(板块目录, 身份卡文件名);
    const 原文 = fs.readFileSync(身份卡路径, "utf8");
    fs.writeFileSync(身份卡路径, 原文.replace("模型：假 / 假", "模型：假 / 改"), "utf8");

    const 结果 = 跑体检(根);
    assert.notEqual(结果.status, 0, "手改身份卡后应该报错");
    assert.equal(最后一行(结果.stdout), "有 1 项不对");
    assert.match(结果.stdout, /「测试板块」的身份卡被手改过/);
    assert.match(结果.stdout, /第 \d+ 行不一样/);
    assert.match(结果.stdout, /现在：.*假 \/ 改/);
    assert.match(结果.stdout, /应该：.*假 \/ 假/);

    assert.equal(跑体检(根, ["--写"]).status, 0);
    assert.equal(跑体检(根).status, 0, "重新生成后应该恢复通过");
  } finally {
    清理(根);
  }
});

test("4. 总宪法：缺节报错、改内容不升版本报错、升版本通过并登记新指纹；没有板块不算错", () => {
  const 根 = 造根();
  try {
    const 当前版本 = 读当前版本(根);
    const 下一个版本 = 当前版本 + 1;

    // 没有 板块/，身份卡这项应该跳过，不算错。
    const 第一次 = 跑体检(根);
    assert.equal(第一次.status, 0, `没有板块不该报错：\n${第一次.stdout}\n${第一次.stderr}`);
    assert.equal(最后一行(第一次.stdout), "体检通过");
    assert.doesNotMatch(第一次.stdout, /身份卡被手改过/);

    const 宪法路径 = path.join(根, 总宪法文件名);
    const 登记路径 = path.join(根, "data", "插件", "宪法", "指纹.json");
    assert.ok(fs.existsSync(登记路径), `第一次体检应该自动登记版本 ${当前版本} 的指纹`);
    const 登记1 = JSON.parse(fs.readFileSync(登记路径, "utf8"));
    assert.ok(Object.hasOwn(登记1, String(当前版本)), `登记表里应该有第 ${当前版本} 版`);

    const 原文 = fs.readFileSync(宪法路径, "utf8");

    // 删掉一节。
    const 缺节文本 = 原文
      .split(/\r?\n/)
      .filter((行) => 行.trim() !== "## 自动注入")
      .join("\n");
    fs.writeFileSync(宪法路径, 缺节文本, "utf8");
    const 缺节 = 跑体检(根);
    assert.notEqual(缺节.status, 0, "总宪法删掉一节后应该报错");
    assert.match(缺节.stdout, /少了「自动注入」这一节/);

    // 恢复原文，确认没问题。
    fs.writeFileSync(宪法路径, 原文, "utf8");
    assert.equal(跑体检(根).status, 0, "恢复原文后应该通过");

    // 改了内容但不升版本。
    const 改内容 = 原文.replace("## 自动注入", "## 自动注入\n\n这是一句故意加的改动。");
    fs.writeFileSync(宪法路径, 改内容, "utf8");
    const 没升版本 = 跑体检(根);
    assert.notEqual(没升版本.status, 0, "改了内容没升版本应该报错");
    assert.match(没升版本.stdout, /总宪法改过但没升版本/);

    // 升到下一版：通过并自动登记。
    fs.writeFileSync(
      宪法路径,
      改内容.replace(new RegExp(`^版本: ${当前版本}$`, "m"), `版本: ${下一个版本}`),
      "utf8",
    );
    const 升版本 = 跑体检(根);
    assert.equal(升版本.status, 0, `升版本后应该通过：\n${升版本.stdout}\n${升版本.stderr}`);
    assert.equal(最后一行(升版本.stdout), "体检通过");

    const 登记2 = JSON.parse(fs.readFileSync(登记路径, "utf8"));
    assert.ok(Object.hasOwn(登记2, String(当前版本)), `第 ${当前版本} 版的旧指纹应该还在`);
    assert.ok(Object.hasOwn(登记2, String(下一个版本)), `登记表里应该有第 ${下一个版本} 版`);
    assert.notEqual(
      登记2[String(下一个版本)],
      登记2[String(当前版本)],
      "新版本的指纹应该跟旧版本不一样",
    );
  } finally {
    清理(根);
  }
});

test("5. 两个插件的自检：正常通过，--坏样本 真会报（非 0）", () => {
  for (const 名字 of ["身份", "宪法"]) {
    const 目录 = path.join(项目根, "插件", 名字);
    const 正常 = spawnSync(process.execPath, ["selftest.js"], {
      cwd: 目录,
      encoding: "utf8",
      timeout: 60000,
    });
    assert.equal(正常.status, 0, `插件「${名字}」自检没过：\n${正常.stdout}\n${正常.stderr}`);

    const 坏 = spawnSync(process.execPath, ["selftest.js", "--坏样本"], {
      cwd: 目录,
      encoding: "utf8",
      timeout: 60000,
    });
    assert.notEqual(坏.status, 0, `插件「${名字}」的 --坏样本 必须非 0：\n${坏.stdout}\n${坏.stderr}`);
  }
});
