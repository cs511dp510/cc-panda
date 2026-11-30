// 开机自启自检：用临时家目录，绝不碰真的 ~/Library/LaunchAgents。
// 正常：装出 plist，里面有 bin/start；卸的时候挪进已卸载文件夹。
// 坏样本：不给项目根也要能装，那说明检查是摆设，必须报。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 卸, 装, 状态, 算标识, 算角色标识, 造plist } from "./launchd.mjs";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 临时 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生开机自启自检-"));
const 家目录 = path.join(临时, "家");
const 根 = path.join(临时, "项目");
fs.mkdirSync(path.join(根, "bin"), { recursive: true });
fs.writeFileSync(path.join(根, "bin", "start"), "#!/usr/bin/env bash\nexit 0\n", "utf8");

let 退出码 = 0;

try {
  if (是坏样本) {
    let 报错 = false;
    try {
      装({ 根: "", 家目录 });
    } catch {
      报错 = true;
    }
    if (报错) {
      console.error("开机自启坏样本按预期报错：没有项目根装不了");
      退出码 = 1;
    } else {
      console.error("开机自启坏样本没报错：没有项目根居然也装上了");
      退出码 = 0;
    }
  } else {
    if (process.platform !== "darwin") {
      console.log("开机自启自检跳过：这台机器不是 macOS");
    } else {
      const 标识 = 算标识(根);
      const 结果 = 装({ 根, 家目录, 标识 });
      assert.equal(结果.装好了, true);
      assert.ok(fs.existsSync(结果.文件), "plist 应该写出来");
      const 文本 = fs.readFileSync(结果.文件, "utf8");
      assert.match(文本, new RegExp(`<string>${标识}</string>`));
      assert.ok(文本.includes(path.join(根, "bin", "start")), "plist 要指向本项目的 bin/start");
      assert.match(文本, /RunAtLoad/);
      // 防回退（2026-11-07）：没带 PATH 时 launchd 里 bin/start 报「node: not found」，叹生起不来。
      assert.match(文本, /<key>PATH<\/key>\s*<string>[^<]*\/bin[^<]*<\/string>/, "plist 要带上 PATH，不然开机时找不到 node");

      const 预览 = 造plist({ 根, 标识 });
      assert.ok(预览.includes("<plist version=\"1.0\">"));

      // 看门狗角色：装、查、卸都认角色，两个角色各自独立。
      fs.writeFileSync(path.join(根, "bin", "watchdog"), "#!/usr/bin/env bash\nexit 0\n", "utf8");
      const 看门狗装 = 装({ 根, 家目录, 角色: "看门狗" });
      assert.equal(看门狗装.装好了, true);
      assert.match(看门狗装.标识, /\.watchdog$/);
      assert.equal(看门狗装.角色, "看门狗");
      assert.equal(状态({ 家目录, 标识: 看门狗装.标识 }).角色, "看门狗");

      const 叹生装 = 装({ 根, 家目录, 角色: "叹生" });
      assert.equal(卸({ 家目录, 标识: 算角色标识(根, "看门狗") }).卸了, true);
      assert.equal(fs.existsSync(看门狗装.文件), false, "卸看门狗要真卸掉");
      assert.equal(fs.existsSync(叹生装.文件), true, "卸看门狗不许动叹生那份");

      // 不传角色保持旧行为：查的还是叹生那个（这里不卸，留给最后按标识卸）。
      assert.equal(状态({ 家目录, 标识: 算角色标识(根, "叹生") }).装了, true);

      // 能力层：卸、状态也收「角色」（配 根），不是只能手写标识。
      // 用一个干净的家目录，别跟前面函数层的文件混。
      const 能力家目录 = path.join(临时, "能力家");
      const 能力 = new Map();
      const 旧根 = process.env.TANSHENG_ROOT;
      process.env.TANSHENG_ROOT = 根;
      try {
        await setup({ 注册能力: (名, 函数) => 能力.set(名, 函数) });
      } finally {
        if (旧根 === undefined) delete process.env.TANSHENG_ROOT;
        else process.env.TANSHENG_ROOT = 旧根;
      }
      const 装能力 = 能力.get("开机自启.装");
      const 查能力 = 能力.get("开机自启.状态");
      const 卸能力 = 能力.get("开机自启.卸");
      assert.ok(装能力 && 查能力 && 卸能力, "装、卸、状态三条能力都要注册");
      const 能力装 = await 装能力({ 家目录: 能力家目录, 角色: "看门狗" });
      assert.equal(能力装.角色, "看门狗");
      const 能力查 = await 查能力({ 家目录: 能力家目录, 角色: "看门狗" });
      assert.equal(能力查.装了, true, "状态能力要认角色");
      assert.equal(能力查.角色, "看门狗");
      assert.equal((await 卸能力({ 家目录: 能力家目录, 角色: "看门狗" })).卸了, true, "卸能力要认角色");

      const 卸结果 = 卸({ 家目录, 标识 });
      assert.equal(卸结果.卸了, true);
      assert.equal(fs.existsSync(结果.文件), false, "原位置不该还有 plist");
      assert.ok(fs.existsSync(卸结果.移到), "卸下来的 plist 要挪进已卸载文件夹");

      console.log("开机自启自检通过：装出 plist、指向 bin/start、卸的时候不直接删；两个角色各自的 plist 独立，装/卸/状态都认角色");
    }
  }
} catch (错误) {
  console.error(`开机自启自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
} finally {
  try {
    fs.rmSync(临时, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

process.exit(退出码);
