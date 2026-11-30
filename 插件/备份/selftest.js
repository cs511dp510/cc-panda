// 备份自检：用临时源目录和临时目的地，不碰真备份。
// 正常：第一次复制、第二次只跳过、改一个只复制一个、删掉源文件目标副本还在、体检按天数报。
// 坏样本：备份目的地没配必须报出来，不能自己乱选地方。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 建备份, 今天 } from "./核心.mjs";
import { 体检 } from "./体检.js";

const 是坏样本 = process.argv.includes("--坏样本");

function 写文件(路径, 内容) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, 内容, "utf8");
}

function 收(根) {
  try {
    fs.rmSync(根, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不算自检失败。
  }
}

let 退出码 = 0;

try {
  if (是坏样本) {
    const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份坏样本-"));
    try {
      写文件(path.join(根, "共享", "甲.md"), "甲\n");
      const 备份 = 建备份({ 根, 配置: { 备份目的地: "" } });
      const 结果 = await 备份.跑();
      const 待办 = fs.readFileSync(path.join(根, "共享", "待办板.md"), "utf8");
      const 行数 = 待办.split(/\r?\n/).filter((行) => 行.includes("要主人定：备份放哪")).length;

      if (结果.错误 === "备份目的地没配" && 行数 === 1) {
        console.error("备份坏样本按预期报错：目的地没配，待办板只占一行");
        退出码 = 1;
      } else {
        console.error(`备份坏样本没被拦住：结果=${JSON.stringify(结果)}，待办行数=${行数}`);
        退出码 = 0;
      }
    } finally {
      收(根);
    }
  } else {
    const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份自检-"));
    try {
      const 目的地 = path.join(根, "备份目的地");
      写文件(
        path.join(根, "config", "本机.json"),
        JSON.stringify({ 备份目的地: 目的地 }, null, 2),
      );
      写文件(path.join(根, "板块", "甲", "记忆", "私有记忆.md"), "甲的记忆\n");
      写文件(path.join(根, "共享", "通知板.md"), "通知\n");
      写文件(path.join(根, "个人层", "资料.md"), "私人资料\n");
      写文件(path.join(根, "宪法", "总宪法.md"), "宪法\n");
      写文件(path.join(根, "data", "插件", "快照", "台账.jsonl"), "{}\n");

      const 配置 = { 备份目的地: 目的地 };
      const 备份 = 建备份({ 根, 配置 });

      const 第一次 = await 备份.跑();
      assert.equal(第一次.备份了, true, JSON.stringify(第一次));
      assert.ok(第一次.复制 >= 5, `第一次应该复制至少 5 个文件，实际 ${第一次.复制}`);
      assert.ok(fs.existsSync(path.join(目的地, "叹生备份", "板块", "甲", "记忆", "私有记忆.md")));
      assert.ok(fs.existsSync(path.join(目的地, "叹生备份", "个人层", "资料.md")));
      assert.ok(fs.existsSync(path.join(目的地, "叹生备份", "data", "插件", "快照", "台账.jsonl")));
      assert.ok(fs.existsSync(第一次.清单), "应该写清单");
      const 清单 = JSON.parse(fs.readFileSync(第一次.清单, "utf8"));
      assert.equal(清单.复制了几样, 第一次.复制);
      assert.ok(fs.existsSync(path.join(根, "data", "插件", "备份", "上次.json")));

      const 第二次 = await 备份.跑();
      assert.equal(第二次.复制, 0, "第二次没变就不该再复制");
      assert.ok(第二次.跳过 >= 5, "第二次应该跳过已有文件");

      // 改一个文件：只复制这一个。
      const 共享文件 = path.join(根, "共享", "通知板.md");
      fs.writeFileSync(共享文件, "通知改了\n", "utf8");
      fs.utimesSync(共享文件, new Date(), new Date(Date.now() + 2000));
      const 第三次 = await 备份.跑();
      assert.equal(第三次.复制, 1, "只改了一个文件，应该只复制一个");
      assert.equal(
        fs.readFileSync(path.join(目的地, "叹生备份", "共享", "通知板.md"), "utf8"),
        "通知改了\n",
      );

      // 删掉源文件：目标副本留着。
      fs.rmSync(共享文件);
      const 第四次 = await 备份.跑();
      assert.ok(第四次.复制 >= 0);
      assert.ok(
        fs.existsSync(path.join(目的地, "叹生备份", "共享", "通知板.md")),
        "源删了，备份里应该还留着",
      );

      // ① 排除名单：.DS_Store 不备，单独计「排除」。
      写文件(path.join(根, "个人层", ".DS_Store"), "垃圾\n");
      写文件(path.join(根, "共享", ".DS_Store"), "垃圾\n");
      const 带垃圾 = await 备份.跑();
      assert.ok(带垃圾.排除 >= 1, `应该计出排除：${JSON.stringify(带垃圾)}`);
      assert.ok(
        !fs.existsSync(path.join(目的地, "叹生备份", "个人层", ".DS_Store")),
        ".DS_Store 不该被备进去",
      );

      // ② 每日快照：连跑两次，当天目录在，四个源目录都在下面。
      const 第二次每日 = await 备份.跑();
      assert.ok(第二次每日.每日快照?.路径, `要返回每日快照路径：${JSON.stringify(第二次每日)}`);
      const 每日目录 = path.join(目的地, "叹生备份", "每日", 今天());
      assert.ok(fs.existsSync(每日目录), `每日目录应该在：${每日目录}`);
      for (const 名字 of ["板块", "共享", "个人层", "宪法"]) {
        assert.ok(fs.existsSync(path.join(每日目录, 名字)), `每日快照里要有「${名字}」`);
      }
      assert.ok(
        fs.existsSync(path.join(每日目录, "板块", "甲", "记忆", "私有记忆.md")),
        "每日快照里要有真文件",
      );

      // ③ 保留天数 1：伪造一个 10 天前的目录，再跑，旧目录清掉、镜像本体还在。
      const 旧日期 = 今天(new Date(Date.now() - 10 * 24 * 60 * 60 * 1000));
      const 旧目录 = path.join(目的地, "叹生备份", "每日", 旧日期);
      写文件(path.join(旧目录, "共享", "旧.md"), "旧的\n");
      const 带有保留 = 建备份({ 根, 配置: { 备份目的地: 目的地, 备份保留天数: 1 } });
      const 清过 = await 带有保留.跑();
      assert.ok(
        !fs.existsSync(旧目录),
        `过期的每日目录该清掉：${JSON.stringify(清过.每日快照)}`,
      );
      assert.equal(清过.每日快照.保留天数, 1);
      assert.ok(
        清过.每日快照.清掉了.some((项) => 项.目录 === 旧日期),
        `返回里要写清掉了哪个目录：${JSON.stringify(清过.每日快照)}`,
      );
      assert.ok(
        fs.existsSync(path.join(目的地, "叹生备份", "共享", "通知板.md")),
        "镜像本体不能动",
      );
      assert.ok(fs.existsSync(path.join(目的地, "叹生备份", "每日", 今天())), "当天目录也要在");
      const 备份日志 = fs.readFileSync(path.join(根, "data", "插件", "备份", "日志.jsonl"), "utf8");
      assert.match(备份日志, /清掉每日/, "清之前要记一行日志");

      // 体检：刚备份过，不该报。
      assert.deepEqual(await 体检({ 根 }), []);

      // 上次记录改成 3 天前：要报「天没更新」。
      const 上次路径 = path.join(根, "data", "插件", "备份", "上次.json");
      const 上次 = JSON.parse(fs.readFileSync(上次路径, "utf8"));
      上次.时间 = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      fs.writeFileSync(上次路径, `${JSON.stringify(上次, null, 2)}\n`, "utf8");
      const 旧体检 = await 体检({ 根 });
      assert.ok(旧体检.some((项) => /天没更新/.test(项)), `应该报备份过期：${JSON.stringify(旧体检)}`);

      // 目的地没配：能力和体检都要报。
      const 没配根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份没配-"));
      try {
        写文件(path.join(没配根, "config", "本机.json"), JSON.stringify({ 备份目的地: "" }, null, 2));
        写文件(path.join(没配根, "共享", "甲.md"), "甲\n");
        const 没配 = 建备份({ 根: 没配根, 配置: { 备份目的地: "" } });
        assert.equal((await 没配.跑()).错误, "备份目的地没配");
        assert.ok((await 体检({ 根: 没配根 })).some((项) => /备份目的地没配/.test(项)));

        // 连「备份目的地」这个键都没有的临时根，不报（避免误报别的测试）。
        const 空根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生备份空配置-"));
        try {
          写文件(path.join(空根, "config", "本机.json"), "{}\n");
          assert.deepEqual(await 体检({ 根: 空根 }), []);
        } finally {
          收(空根);
        }
      } finally {
        收(没配根);
      }

      console.log(
        "备份自检通过：增量复制、跳过、保留删掉的副本、清单、体检、没配报错、.DS_Store 排除、每日快照、过期清理都按预期",
      );
    } finally {
      收(根);
    }
  }
} catch (错误) {
  console.error(`备份自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
}

process.exit(退出码);
