// 远程执行自检：造一个假 ssh 脚本，真跑子进程（超时真杀、输出真截断），不碰真机器。
// 正常：清单外被拒、在线机跑命令、超长被截断并标出、超时按超时处理、看机器连不上标「连不上」、
//       每次调用日志多一行（不记输出、命令只留前 200 字）、开关关了不登记、数字可调。
// 坏样本：把「只允许清单里的机器」那一行拿掉，清单外的机器就真跑起来了 → 必须报（退出非 0）。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { 建远程, 合设置 } from "./核心.mjs";
import { setup } from "./index.js";

const 是坏样本 = process.argv.includes("--坏样本");
const 插件目录 = path.dirname(fileURLToPath(import.meta.url));
const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生远程执行自检-"));

/** 假 ssh：按第 5 个参数（主机别名）决定在不在，按最后那个参数（命令）决定输出什么。 */
const 假ssh = `#!/bin/sh
host="$5"
cmd=""
for a in "$@"; do cmd="$a"; done
case "$host" in
  offline*) echo "ssh: connect to host $host: No route to host" >&2; exit 255 ;;
  slow*) sleep 5; echo 迟到 ;;
esac
case "$cmd" in
  *超长*) i=0; while [ $i -lt 5000 ]; do printf 'x'; i=$((i+1)); done; echo ;;
  *报错*) echo "出错了" >&2; exit 3 ;;
  *uname*) echo "远端主机"; echo " 10:00:00 up 1 day, 2 users, load average: 0.10, 0.20, 0.30"; echo "/dev/sda1 100G 40G 60G 40% /" ;;
  *) echo "hi" ;;
esac
`;

const 脚本 = path.join(临时根, "假ssh.sh");
fs.writeFileSync(脚本, 假ssh, "utf8");
fs.chmodSync(脚本, 0o755);

const 配置 = {
  远程执行: {
    开: true,
    ssh程序: 脚本,
    超时秒: 5,
    输出最多字: 4000,
    机器: [
      { 名字: "在线机", 别名: "online" },
      { 名字: "离线机", 别名: "offline1" },
      { 名字: "慢机", 别名: "slow1" },
    ],
  },
};

function 读日志() {
  const 文件 = path.join(临时根, "data", "插件", "远程执行", "日志.jsonl");
  if (!fs.existsSync(文件)) return [];
  return fs
    .readFileSync(文件, "utf8")
    .split(/\r?\n/)
    .filter((行) => 行.trim())
    .map((行) => JSON.parse(行));
}

/** 造一个假 ctx，只测 setup 登记不登记。 */
function 造ctx(配置项) {
  const 能力们 = [];
  const 工具们 = [];
  let 要过登记 = 0;
  const ctx = {
    插件名: "远程执行",
    配置: 配置项,
    发事件() {},
    订阅() {
      return () => {};
    },
    注册能力(名) {
      能力们.push(名);
    },
    async 取能力(名) {
      if (名 === "发动机.登记工具") {
        return async (项) => {
          要过登记 += 1;
          工具们.push(项);
          return { 登记了: true };
        };
      }
      throw new Error(`自检没准备这个能力：${名}`);
    },
  };
  return { ctx, 能力们, 工具们, 取登记次数: () => 要过登记 };
}

let 退出码 = 0;

try {
  if (是坏样本) {
    const 源 = fs.readFileSync(path.join(插件目录, "核心.mjs"), "utf8");
    const 找机器那行 = "    const 条目 = 找机器(机器名);";
    const 拒那行 = '    if (!条目) throw new Error(`「${机器名}」不在远程清单里，只有清单里的机器能连`);';

    if (!源.includes(找机器那行) || !源.includes(拒那行)) {
      console.error("远程执行坏样本没做成：核心.mjs 里找不到「只允许清单里的机器」那两行");
    } else {
      const 坏源 = 源
        .replace(找机器那行, "    const 条目 = 找机器(机器名) ?? { 名字: 机器名, 别名: 机器名 }; // 坏样本：清单外也当能连")
        .replace(拒那行, "    // 坏样本：故意不检查机器清单");
      const 坏文件 = path.join(临时根, "核心-坏样本.mjs");
      fs.writeFileSync(坏文件, 坏源, "utf8");
      const 坏的 = await import(pathToFileURL(坏文件).href);
      const 坏远程 = 坏的.建远程({ 根: 临时根, 配置, 默认设置: {} });

      let 还拒了 = false;
      try {
        const 结果 = await 坏远程.跑({ 机器: "别人家", 命令: "echo hi" });
        // 假 ssh 对任何别名都回 hi；真跑起来就说明清单检查真被拿掉了。
        还拒了 = !(结果 && 结果.退出码 === 0);
      } catch {
        还拒了 = true;
      }

      if (!还拒了) {
        console.error("远程执行坏样本按预期被抓住：拿掉清单检查，清单外的机器也跑起来了");
        退出码 = 1;
      } else {
        console.error("远程执行坏样本没被抓住：拿掉清单检查，清单外的机器还是被拒");
      }
    }
  } else {
    // 1. 开关关了：能力和工具都不登记。
    {
      const 关 = 造ctx({ 远程执行: { 开: false } });
      await setup(关.ctx);
      assert.deepEqual(关.能力们, [], "开=false 时不该注册任何能力");
      assert.equal(关.取登记次数(), 0, "开=false 时不该登记工具");
    }

    // 2. 开着：两个能力 + 两个专属工具。
    {
      const 开 = 造ctx(配置);
      await setup(开.ctx);
      assert.deepEqual(开.能力们, ["远程.跑", "远程.看机器"], `能力不对：${JSON.stringify(开.能力们)}`);
      assert.deepEqual(
        开.工具们.map((项) => 项.工具名),
        ["远程.跑", "远程.看机器"],
        "工具名不对",
      );
      assert.ok(
        开.工具们.every((项) => 项.类型 === "专属" && 项.来源插件 === "远程执行"),
        "两个工具都该是专属、来源插件写远程执行",
      );
    }

    // 3. 数字可调：配置盖默认。
    {
      const 设置 = 合设置(
        { 开: true, 超时秒: 15, 输出最多字: 4000 },
        { 远程执行: { 超时秒: 3, 输出最多字: 10 } },
      );
      assert.equal(设置.超时秒, 3, "超时秒该取配置里的 3");
      assert.equal(设置.输出最多字, 10, "输出最多字该取配置里的 10");
    }

    const 远程 = 建远程({ 根: 临时根, 配置, 默认设置: {} });

    // 4. 清单外的机器一律拒。
    await assert.rejects(
      () => 远程.跑({ 机器: "别人家", 命令: "echo hi" }),
      /不在远程清单里/,
      "清单外的机器必须被拒",
    );

    // 5. 在线机真跑一条：退出码 0、有输出、不截断。
    {
      const 结果 = await 远程.跑({ 机器: "在线机", 命令: "echo hi" });
      assert.equal(结果.退出码, 0, `退出码该 0：${JSON.stringify(结果)}`);
      assert.match(结果.输出, /hi/, `输出该有 hi：${JSON.stringify(结果)}`);
      assert.equal(结果.是否截断, false, "这么短的输出不该截断");
      assert.equal(typeof 结果.用时, "number", "用时该是数字（秒）");
      assert.ok(!结果.超时, "不该标超时");
    }

    // 6. 输出超长：截断并标出来。
    {
      const 结果 = await 远程.跑({ 机器: "在线机", 命令: "打一段#超长", 超时秒: 5 });
      assert.equal(结果.是否截断, true, "输出超过 4000 字该标截断");
      assert.match(结果.输出, /已截断/, "截断要写出来");
    }

    // 7. 超时：按超时处理并报超时，不抛异常。
    {
      const 结果 = await 远程.跑({ 机器: "慢机", 命令: "echo hi", 超时秒: 1 });
      assert.equal(结果.超时, true, "等超了该标超时");
      assert.equal(结果.退出码, 124, "超时的退出码该 124");
      assert.ok(结果.用时 < 3, `超时 1 秒该很快回来，实际 ${结果.用时} 秒`);
    }

    // 8. 看机器：在线的带磁盘，连不上的标「连不上」，超时的标超时，都不抛异常。
    {
      const 汇总 = await 远程.看机器({ 超时秒: 1 });
      assert.equal(汇总.一共, 3, "清单里三台机器都要看");
      assert.equal(汇总.在线, 1, "只该有一台在线");
      const 在线机 = 汇总.机器们.find((条) => 条.机器 === "在线机");
      assert.equal(在线机.在线, true, "在线机该在线");
      assert.match(在线机.摘要, /远端主机/, "摘要该带对方主机名");
      assert.match(在线机.摘要, /\/dev\/sda1/, "摘要该带磁盘那一行");
      const 离线机 = 汇总.机器们.find((条) => 条.机器 === "离线机");
      assert.equal(离线机.在线, false, "连不上的机器不该算在线");
      assert.equal(离线机.摘要, "连不上", "连不上要明说");
      const 慢机 = 汇总.机器们.find((条) => 条.机器 === "慢机");
      assert.equal(慢机.在线, false, "超时的机器不该算在线");
      assert.match(慢机.摘要, /超时/, "超时要明说");
    }

    // 9. 每次调用日志多一行；不记输出；谁调的认板块名；命令只留前 200 字。
    {
      const 前 = 读日志().length;
      await 远程.跑({ 机器: "在线机", 命令: "a".repeat(300), 调用者: { 对话编号: "自检", 名字: "板块-脑壳" } });
      const 行们 = 读日志();
      assert.equal(行们.length, 前 + 1, "跑一次该多一行日志");
      const 末 = 行们[行们.length - 1];
      assert.equal(末.谁调的, "脑壳", `谁调的该归整成板块名，实际 ${末.谁调的}`);
      assert.equal(末.机器, "在线机", "日志要记机器");
      assert.equal(末.命令.length, 200, `命令只留前 200 字，实际 ${末.命令.length}`);
      assert.ok(!("输出" in 末), "日志不许记输出");
      assert.equal(typeof 末.退出码, "number", "日志要记退出码");
      assert.equal(typeof 末.用时, "number", "日志要记用时");
      assert.ok(typeof 末.时间 === "string" && 末.时间.includes("T"), "日志要记时间");
    }

    console.log(
      "远程执行自检通过：清单外被拒、在线跑、超长截断、超时、看机器连不上不抛、日志一行不记输出、开关关了不登记、数字可调",
    );
  }
} catch (错误) {
  console.error(`远程执行自检出错：${错误?.stack ?? 错误}`);
  退出码 = 1;
}

try {
  fs.rmSync(临时根, { recursive: true, force: true });
} catch {
  // 临时目录删不掉不算自检失败。
}

process.exit(退出码);
