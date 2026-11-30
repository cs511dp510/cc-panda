// 假派活：测试用，不花钱。
// 在副本里照提示「改 <文件>：<内容>」改一个文件，然后 git add、git commit。
// 提示里没写「改」，就往 假派活.txt 追加一行。
// 它只碰当前目录（也就是副本），别的地方一律不动。
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const 当前目录 = process.cwd();
const 提示 = process.argv.slice(2).join(" ").trim();

// 记参数：自检用 TANSHENG_FAKE_ARGS_FILE 指一个文件，就把真收到的参数原样存进去，
// 好让自检看清「派活到底给工具递了什么」——不用真起 opencode。
const 参数文件 = process.env.TANSHENG_FAKE_ARGS_FILE;
if (参数文件) {
  try {
    fs.writeFileSync(参数文件, `${JSON.stringify(process.argv.slice(2), null, 2)}\n`, "utf8");
  } catch {
    // 写不下不影响下面干活；自检那边会报出来。
  }
}

function 跑(命令, 参数) {
  return spawnSync(命令, 参数, {
    cwd: 当前目录,
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env },
  });
}

function 退出(码, 说明) {
  if (说明) {
    if (码 === 0) console.log(说明);
    else console.error(说明);
  }
  process.exit(码);
}

function 换成项目里的路径(文件) {
  const 绝对 = path.resolve(当前目录, 文件);
  if (!(绝对 === 当前目录 || 绝对.startsWith(当前目录 + path.sep))) {
    throw new Error(`只许改副本里的文件：${文件}`);
  }
  return { 绝对, 相对: path.relative(当前目录, 绝对).split(path.sep).join("/") };
}

let 文件;
let 内容;

// 睡很久：只给自检用，提示里写「睡 <秒>」，就原地睡这么久，不碰任何文件。
// 自检用环境变量 TANSHENG_FAKE_PID_FILE 拿到 pid，好确认到点后进程真的没了。
const 睡觉 = /睡\s*(\d+(?:\.\d+)?)\s*秒/.exec(提示);
if (睡觉) {
  const 秒 = Number(睡觉[1]);
  const pid文件 = process.env.TANSHENG_FAKE_PID_FILE;
  if (pid文件) {
    try {
      fs.writeFileSync(pid文件, `${process.pid}\n`, "utf8");
    } catch {
      // 写不下 pid 不影响睡；自检那边会报出来。
    }
  }
  console.log(`假派活：睡 ${秒} 秒`);
  await new Promise((解决) => setTimeout(解决, 秒 * 1000));
  退出(0, `假派活：睡了 ${秒} 秒`);
}

// 造插件：给任务单测试用，一次把四件套和自检都写出来。
// 提示写法：造插件 报时：能报现在几点（说明里带「出错」时，能力会故意抛错，用来测退回）。
const 造插件 = /造插件\s+([^\s：:]+)\s*[：:]\s*([\s\S]*)/.exec(提示);
if (造插件) {
  const 名字 = 造插件[1].trim();
  const 说明 = (造插件[2].trim() || "测试用的插件").replace(/\r?\n/g, " ");
  if (!/^[\p{L}\p{N}._-]+$/u.test(名字) || 名字 === "." || 名字 === "..") {
    退出(1, `假派活：插件名字不对：${名字}`);
  }

  const 插节目录 = path.join(当前目录, "插件", 名字);
  if (!(插节目录 === 当前目录 || 插节目录.startsWith(当前目录 + path.sep))) {
    退出(1, `假派活：只许在副本里造插件：${名字}`);
  }
  const 能力名 = `${名字}.现在`;
  const 会出错 = /出错/.test(说明);
  const 安全说明 = 说明.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

  fs.mkdirSync(插节目录, { recursive: true });
  fs.writeFileSync(
    path.join(插节目录, "plugin.json"),
    `${JSON.stringify(
      {
        名字,
        类型: "专属",
        版本: "0.1.0",
        需要: [],
        提供: [能力名],
        入口: "index.js",
        默认开: true,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  fs.writeFileSync(
    path.join(插节目录, "index.js"),
    会出错
      ? `export function setup(ctx) {\n  ctx.注册能力("${能力名}", async () => {\n    throw new Error("${名字}故意出错（测试）");\n  });\n}\n`
      : `export function setup(ctx) {\n  ctx.注册能力("${能力名}", async () => ({\n    现在: new Date().toISOString(),\n    说明: "${安全说明}",\n  }));\n}\n`,
    "utf8",
  );
  fs.writeFileSync(
    path.join(插节目录, "README.md"),
    `# ${名字}\n\n${说明}\n\n## 能力\n\n- \`${能力名}\`\n`,
    "utf8",
  );
  fs.writeFileSync(
    path.join(插节目录, "selftest.js"),
    [
      "// 真会失败的自检：坏样本的时间是空的，格式检查必须报。",
      "const 坏 = process.argv.includes(\"--坏样本\");",
      "const 值 = 坏 ? \"\" : new Date().toISOString();",
      "if (!/^\\d{4}-\\d{2}-\\d{2}T/.test(值)) {",
      "  console.error(\"自检失败：报时结果格式不对\");",
      "  process.exit(1);",
      "}",
      "console.log(\"自检通过：报时结果格式对\");",
      "",
    ].join("\n"),
    "utf8",
  );

  const 加插件 = 跑("git", ["add", "--", `插件/${名字}`]);
  if (加插件.status !== 0) 退出(加插件.status ?? 1, `假派活 git add 失败：${加插件.stderr || 加插件.stdout}`);
  const 提交插件 = 跑("git", [
    "-c",
    "user.name=叹生假派活",
    "-c",
    "user.email=假派活@example.invalid",
    "commit",
    "-m",
    `假派活：造插件 ${名字}`,
  ]);
  if (提交插件.status !== 0) {
    退出(提交插件.status ?? 1, `假派活 git commit 失败：${提交插件.stderr || 提交插件.stdout}`);
  }
  退出(0, `假派活：造好了插件 ${名字}`);
}

// 学 opencode：它启动时会 process.chdir(process.env.PWD ?? process.cwd())。
// 提示里写「学opencode跟PWD」，就先做这个动作，再往「自己以为的目录」里写一个 跟PWD.txt。
// 派活把 PWD 设错的话，这个文件会掉在仓库主目录，而不是副本里——自检就靠这个看出来。
const 跟PWD = /学opencode跟PWD/.test(提示);
if (跟PWD) {
  const 声称 = process.env.PWD;
  let 跳到 = 当前目录;
  if (声称) {
    try {
      process.chdir(声称);
      跳到 = process.cwd();
    } catch {
      console.error(`假派活：PWD 指的 ${声称} 进不去，留在 ${当前目录}`);
    }
  }
  console.log(`假派活：cwd 本来是 ${当前目录}，PWD 说是 ${声称 ?? "（没有）"}，就在 ${跳到} 干活`);
  fs.writeFileSync(path.join(跳到, "跟PWD.txt"), `${跳到}\n`, "utf8");
  退出(0, `假派活：按 PWD 在 ${跳到} 写下了跟PWD.txt`);
}

// 越界写：自检用。提示里写「越界写 <文件名>」，就往仓库主目录写一个新文件
// （副本是 <仓库>/.副本/<名字>，向上两级就是仓库根），
// 看派活能不能看出「干活期间有人在主目录动了手」；写完之后照常干活、照常提交。
const 越界 = /越界写\s+([^\s：:]+)/.exec(提示);
if (越界) {
  const 仓库 = path.dirname(path.dirname(当前目录));
  const 目标 = path.join(仓库, 越界[1]);
  fs.writeFileSync(目标, `假派活越界写的：${越界[1]}\n`, "utf8");
  console.log(`假派活：故意往主目录写了 ${目标}`);
}

const 改文件 = /改\s+(.+?)\s*[：:]\s*([\s\S]*)/.exec(提示);
if (改文件) {
  const 目标 = 换成项目里的路径(改文件[1].trim());
  文件 = 目标.相对;
  内容 = 改文件[2];
  fs.mkdirSync(path.dirname(目标.绝对), { recursive: true });
  fs.writeFileSync(目标.绝对, 内容.endsWith("\n") ? 内容 : `${内容}\n`, "utf8");
} else {
  文件 = "假派活.txt";
  const 目标 = 换成项目里的路径(文件);
  fs.mkdirSync(path.dirname(目标.绝对), { recursive: true });
  const 一行 = `假派活：${提示.split(/\r?\n/)[0] || "干活"}\n`;
  fs.appendFileSync(目标.绝对, 一行, "utf8");
}

const 加 = 跑("git", ["add", "--", 文件]);
if (加.status !== 0) 退出(加.status ?? 1, `假派活 git add 失败：${加.stderr || 加.stdout}`);

const 提交 = 跑("git", [
  "-c",
  "user.name=叹生假派活",
  "-c",
  "user.email=假派活@example.invalid",
  "commit",
  "-m",
  `假派活：${path.basename(文件)}`,
]);
if (提交.status !== 0) {
  const 说明 = `${提交.stdout ?? ""}\n${提交.stderr ?? ""}`;
  if (/nothing to commit|无文件要提交|没有要提交/i.test(说明)) {
    退出(0, "假派活：没有新改动，也算干完");
  }
  退出(提交.status ?? 1, `假派活 git commit 失败：${说明.trim()}`);
}

退出(0, `假派活：改了 ${文件}，提交好了`);
