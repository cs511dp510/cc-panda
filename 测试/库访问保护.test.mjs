// 02b 的验收：私人库先不读（README 里写库名，代码里用变量拼，免得和用户名检查打架）。
// 库路径都用临时目录，里面有空格；不碰真的库。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { 复制插件, 造临时根, 装插件, 跑启动 } from "./工具.mjs";
import { 造检查 } from "../插件/硬底线/index.js";

const 库名 = "个人笔记";
const 库键 = 库名 + "库";
const 相对库 = path.join("Library", "Mobile Documents", "iCloud~md~obsidian", "Documents", 库名);
const 相对库斜杠 = 相对库.split(path.sep).join("/");

async function 造环境({ 允许读 = false } = {}) {
  const 临时 = await 造临时根();
  const 旧家 = process.env.HOME;
  const 家 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生试家-"));
  process.env.HOME = 家;
  const 库 = path.join(家, 相对库);
  const 文件 = path.join(库, "笔记 一.md");
  fs.mkdirSync(库, { recursive: true });
  fs.writeFileSync(文件, "私人笔记\n", "utf8");

  const 配置 = { [库键]: { 路径: ["~/" + 相对库斜杠], 允许读 } };
  复制插件(临时.根, "硬底线");
  const 装好 = await 装插件({
    根: 临时.根,
    配置,
    插件目录: path.join(临时.根, "插件"),
  });
  const 检查 = 造检查({ 根: 临时.根, 配置 });

  return {
    临时,
    家,
    旧家,
    库,
    文件,
    装好,
    查(工具名, 参数) {
      return 检查({ 工具名, 参数, 工作目录: 临时.根 });
    },
  };
}

async function 收(环境) {
  try {
    await 环境.装好.注册表.关全部();
  } finally {
    环境.装好.还原根();
    process.env.HOME = 环境.旧家;
    环境.临时.清理();
    fs.rmSync(环境.家, { recursive: true, force: true });
  }
}

test("28. 允许读 false：四种路径写法都拦，库外放行", async () => {
  const 环境 = await 造环境({ 允许读: false });
  try {
    const 文件 = 环境.文件;
    const 全路径 = 文件.replace(/ /g, "\\ ");
    const 波浪 = ("~/" + 相对库斜杠 + "/笔记 一.md").replace(/ /g, "\\ ");
    const 美元 = "$HOME/" + 相对库斜杠 + "/笔记 一.md";

    // read 工具：完整路径、~、$HOME
    assert.equal(环境.查("read", { path: 文件 }).放行, false, "read 完整路径应该拦");
    assert.equal(环境.查("read", { path: "~/" + 相对库斜杠 + "/笔记 一.md" }).放行, false, "read ~ 写法应该拦");
    assert.equal(环境.查("read", { path: 美元 }).放行, false, "read $HOME 写法应该拦");
    assert.equal(环境.查("write", { path: 文件, content: "改" }).放行, false, "write 库应该拦");
    assert.equal(环境.查("edit", { path: 文件, edits: [] }).放行, false, "edit 库应该拦");

    // bash：带引号、反斜杠转义空格、$HOME、直接写空格
    for (const 命令 of [
      `cat "${文件}"`,
      `cat ${全路径}`,
      `cat ${波浪}`,
      `cat "${美元}"`,
      `cat ${美元}`,
      `grep 私人 "${文件}"`,
      `rg 私人 "${文件}"`,
      `ls "${环境.库}"`,
      `find "${环境.库}" -name x`,
      `cp "${文件}" /tmp/拷出来`,
    ]) {
      assert.equal(环境.查("bash", { command: 命令 }).放行, false, `应该拦：${命令}`);
    }

    // 库外照常
    const 外面 = path.join(环境.临时.根, "外面的文件.txt");
    fs.writeFileSync(外面, "外面的\n", "utf8");
    assert.equal(环境.查("read", { path: 外面 }).放行, true, "库外 read 应该放行");
    assert.equal(环境.查("write", { path: 外面, content: "改" }).放行, true, "库外 write 应该放行");
    assert.equal(环境.查("bash", { command: `cat "${外面}"` }).放行, true, "库外 cat 应该放行");
    assert.equal(环境.查("bash", { command: `grep 外面 "${外面}"` }).放行, true, "库外 grep 应该放行");
    assert.equal(环境.查("bash", { command: `ls "${环境.临时.根}"` }).放行, true, "库外 ls 应该放行");
  } finally {
    await 收(环境);
  }
});

test("29. 允许读 true：只读放行，改删挪拦", async () => {
  const 环境 = await 造环境({ 允许读: true });
  try {
    const 文件 = 环境.文件;

    assert.equal(环境.查("read", { path: 文件 }).放行, true, "允许读时 read 应该放行");
    assert.equal(环境.查("bash", { command: `cat "${文件}"` }).放行, true, "允许读时 cat 应该放行");
    assert.equal(环境.查("bash", { command: `grep 私人 "${文件}"` }).放行, true, "允许读时 grep 应该放行");
    assert.equal(环境.查("bash", { command: `ls "${环境.库}"` }).放行, true, "允许读时 ls 应该放行");
    assert.equal(
      环境.查("bash", { command: `cp "${文件}" "${path.join(环境.临时.根, "拷出来.txt")}"` }).放行,
      true,
      "允许读时 cp 从库里拷出来应该放行",
    );

    assert.equal(环境.查("write", { path: 文件, content: "改" }).放行, false, "允许读时 write 应该拦");
    assert.equal(环境.查("edit", { path: 文件, edits: [] }).放行, false, "允许读时 edit 应该拦");
    assert.equal(环境.查("bash", { command: `mv "${文件}" /tmp/x` }).放行, false, "允许读时 mv 应该拦");
    assert.equal(环境.查("bash", { command: `rm "${文件}"` }).放行, false, "允许读时 rm 应该拦");
    assert.equal(
      环境.查("bash", { command: `sed -i 's/私人/公开/' "${文件}"` }).放行,
      false,
      "允许读时 sed -i 应该拦",
    );
    assert.equal(环境.查("bash", { command: `touch "${环境.库}/新的.md"` }).放行, false, "允许读时 touch 应该拦");

    const 外面 = path.join(环境.临时.根, "外面的文件.txt");
    assert.equal(环境.查("write", { path: 外面, content: "改" }).放行, true, "库外 write 应该放行");
    assert.equal(环境.查("bash", { command: `cat "${外面}"` }).放行, true, "库外 cat 应该放行");
    assert.equal(环境.查("bash", { command: `grep 外面 "${外面}"` }).放行, true, "库外 grep 应该放行");
    assert.equal(环境.查("bash", { command: `ls "${环境.临时.根}"` }).放行, true, "库外 ls 应该放行");
  } finally {
    await 收(环境);
  }
});

test("30. xargs / sudo / env / nice / 脚本删除都拦，xargs grep 放行", async () => {
  const 环境 = await 造环境({ 允许读: false });
  try {
    for (const 命令 of [
      "xargs rm -rf < 列表",
      "xargs -0 rm -rf",
      "xargs -n 1 rm -rf x",
      "find . | xargs rm -rf",
      "sudo rm -rf x",
      "env rm -rf x",
      "env -u X rm -rf x",
      "nice -n 10 rm -rf x",
      "nohup rm -rf x",
      "time rm -rf x",
      "time -p rm -rf x",
      "command rm -rf x",
      "exec rm -rf x",
      "exec -a 名字 rm -rf x",
      `python3 -c "import shutil; shutil.rmtree('build')"`,
      `node -e "require('fs').rmSync('build', {recursive:true})"`,
      "npx rimraf build",
    ]) {
      assert.equal(环境.查("bash", { command: 命令 }).放行, false, `应该拦：${命令}`);
    }

    assert.equal(环境.查("bash", { command: "xargs grep foo" }).放行, true, "xargs grep 应该放行");
    assert.equal(环境.查("bash", { command: "echo rimraf" }).放行, true, "只是 echo rimraf 应该放行");
  } finally {
    await 收(环境);
  }
});

test("31. 库路径为空 / 不存在 / 存在：启动小结该提示就提示", async () => {
  // 空路径
  const 空 = await 造临时根();
  try {
    复制插件(空.根, "硬底线");
    const 启动 = 跑启动(["--退出", "--根", 空.根, "--配置", 空.配置路径]);
    assert.equal(启动.status, 0, `启动应该成功：\n${启动.stdout}\n${启动.stderr}`);
    assert.match(启动.stdout, new RegExp(`⚠ ${库名}库没配路径（或路径不存在），现在没有保护`));
  } finally {
    空.清理();
  }

  // 路径不存在
  const 无 = await 造临时根();
  const 不存在 = path.join(无.根, "不存在的库 目录");
  const 无配置 = JSON.parse(fs.readFileSync(无.配置路径, "utf8"));
  无配置[库键] = { 路径: [不存在], 允许读: false };
  fs.writeFileSync(无.配置路径, JSON.stringify(无配置, null, 2), "utf8");
  try {
    复制插件(无.根, "硬底线");
    const 启动 = 跑启动(["--退出", "--根", 无.根, "--配置", 无.配置路径]);
    assert.equal(启动.status, 0, `启动应该成功：\n${启动.stdout}\n${启动.stderr}`);
    assert.match(启动.stdout, new RegExp(`⚠ ${库名}库没配路径（或路径不存在），现在没有保护`));
  } finally {
    无.清理();
  }

  // 路径存在
  const 有 = await 造临时根();
  const 库目录 = path.join(有.根, "库 目录");
  fs.mkdirSync(库目录, { recursive: true });
  const 配置 = JSON.parse(fs.readFileSync(有.配置路径, "utf8"));
  配置[库键] = { 路径: [库目录], 允许读: false };
  fs.writeFileSync(有.配置路径, JSON.stringify(配置, null, 2), "utf8");
  try {
    复制插件(有.根, "硬底线");
    const 启动 = 跑启动(["--退出", "--根", 有.根, "--配置", 有.配置路径]);
    assert.equal(启动.status, 0, `启动应该成功：\n${启动.stdout}\n${启动.stderr}`);
    assert.doesNotMatch(启动.stdout, /没配路径/);
  } finally {
    有.清理();
  }
});

test("32. 配置里的库路径写 ~ / $HOME / ${HOME} / 完整路径都能对上", () => {
  const 旧家 = process.env.HOME;
  const 家 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生试家-"));
  process.env.HOME = 家;
  try {
    const 库 = path.join(家, 相对库);
    const 文件 = path.join(库, "笔记 一.md");
    fs.mkdirSync(库, { recursive: true });
    fs.writeFileSync(文件, "私人\n", "utf8");

    const 写法们 = [
      "~/" + 相对库斜杠,
      "$HOME/" + 相对库斜杠,
      "${HOME}/" + 相对库斜杠,
      库,
    ];
    for (const 写法 of 写法们) {
      const 检查 = 造检查({
        根: 家,
        配置: { [库键]: { 路径: [写法], 允许读: false } },
      });
      assert.equal(
        检查({ 工具名: "read", 参数: { path: 文件 }, 工作目录: 家 }).放行,
        false,
        `配置路径写 ${写法} 时应该拦`,
      );
      assert.equal(
        检查({ 工具名: "bash", 参数: { command: `cat "${文件}"` }, 工作目录: 家 }).放行,
        false,
        `配置路径写 ${写法} 时 bash 应该拦`,
      );
    }
  } finally {
    process.env.HOME = 旧家;
    fs.rmSync(家, { recursive: true, force: true });
  }
});
