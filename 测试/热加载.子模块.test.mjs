// 防回退检查：插件入口（插件/*/index.js）不许静态 import 自己的子模块。
// 原因：热加载换插件时只给入口带版本号（./核心.mjs?v=...），入口里写死的静态 import
// 会命中 Node 的模块缓存，拿到旧代码；子模块改了等于没改。
// 本文件只读源码做检查，不装插件、不碰 data/。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 项目根 } from "./工具.mjs";

const 插件根 = path.join(项目根, "插件");

// A 部分：已经改好的名单——入口里没有静态 import 自己的 .mjs/.js，都是 await import 带版本号。
const 已改名单 = [
  "动静",
  "命令行",
  "帮手",
  "心声",
  "拆活",
  "看门狗",
  "硬底线",
  "组合",
  "给主人",
  "自进化",
  "话题",
  "附件",
  "验收",
  "巡检",
];

// B 部分：还没改的名单，就是当前允许的上限数。每改好一个，从这儿搬到上面，再把上限改小。
const 待改名单 = [
  "交流",
  "任务池",
  "共享层",
  "发动机",
  "发消息",
  "回收站",
  "备份",
  "宪法",
  "开机自启",
  "快照",
  "总钟",
  "板块",
  "派活",
  "申请",
  "界面接口",
  "记忆",
  "身份",
];
const 最多允许 = 待改名单.length;

// 认「静态 import 自己的子模块」：行首 import ... from "./xxx.mjs" 或 import "./xxx.mjs"。
// 动态 import() 不算；node: 标准库和 npm 包（不以 . 开头）不算。
const 静态导入正则 = [
  /^import\s+[^;]*?\bfrom\s*["'](\.\.?\/[^"']+\.m?js)["']/gm,
  /^import\s*["'](\.\.?\/[^"']+\.m?js)["']/gm,
];

/** 扫一段源码，返回它静态导入的自有 .mjs/.js 子模块（相对路径）。 */
export function 找静态子模块(源码) {
  const 找到 = [];
  for (const 正则 of 静态导入正则) {
    正则.lastIndex = 0;
    let 命中;
    while ((命中 = 正则.exec(源码)) !== null) {
      找到.push(命中[1]);
    }
  }
  return 找到;
}

function 插件入口们() {
  if (!fs.existsSync(插件根)) return [];
  return fs
    .readdirSync(插件根, { withFileTypes: true })
    .filter((项) => 项.isDirectory())
    .map((项) => 项.name)
    .filter((名字) => fs.existsSync(path.join(插件根, 名字, "index.js")))
    .sort();
}

function 扫全部() {
  const 结果 = new Map();
  for (const 名字 of 插件入口们()) {
    const 源码 = fs.readFileSync(path.join(插件根, 名字, "index.js"), "utf8");
    const 静态 = 找静态子模块(源码);
    if (静态.length > 0) 结果.set(名字, 静态);
  }
  return 结果;
}

test("自检：扫描器认得出静态 import，也放过动态 import（这条要真会红）", () => {
  // 坏样本 1：静态导入子模块 → 必须被抓到
  assert.deepEqual(找静态子模块('import { a } from "./核心.mjs";'), ["./核心.mjs"]);
  // 坏样本 2：多行静态导入也要抓到
  assert.deepEqual(找静态子模块('import {\n  a,\n  b,\n} from "./核心.mjs";\n'), ["./核心.mjs"]);
  // 坏样本 3：只导入不管事（side-effect）也算
  assert.deepEqual(找静态子模块('import "./补丁.mjs";'), ["./补丁.mjs"]);
  // 坏样本 4：.js 子模块一样有缓存问题
  assert.deepEqual(找静态子模块('import { 写 } from "./体检.js";'), ["./体检.js"]);

  // 好样本：改好的写法不算
  assert.deepEqual(
    找静态子模块(
      'const { 建帮手 } = await import(`./核心.mjs?v=${Date.now()}`);\n' +
        'import fs from "node:fs";\n' +
        'import test from "node:test";\n',
    ),
    [],
  );
});

test("A. 已改名单里的插件入口不再静态 import 自己的子模块", () => {
  const 实录 = 扫全部();
  const 退回去的 = [];
  for (const 名字 of 已改名单) {
    if (!fs.existsSync(path.join(插件根, 名字, "index.js"))) continue; // 插件没了不算错
    if (实录.has(名字)) 退回去的.push(`${名字}（${实录.get(名字).join("、")}）`);
  }
  assert.deepEqual(退回去的, [], `这些已经热加载修好的插件又退回静态 import 了：${退回去的.join("；")}`);
});

test("B. 还在静态 import 的插件不超过当前上限，且不许出现新面孔", () => {
  const 实录 = 扫全部();
  const 还没改 = [...实录.keys()].sort();

  const 超了 = 还没改.length > 最多允许;
  assert.equal(
    超了,
    false,
    `现在有 ${还没改.length} 个插件还在静态 import 自己的子模块，超过上限 ${最多允许}：\n` +
      还没改.map((名字) => `  ${名字}：${实录.get(名字).join("、")}`).join("\n") +
      `\n新加插件请照 插件/帮手/index.js 那样写 await import(\`./核心.mjs?v=...\`)。`,
  );

  // 新增的插件（以前不在待改名单里）一律不许静态 import 自己的子模块。
  const 新面孔 = 还没改.filter((名字) => !待改名单.includes(名字));
  assert.deepEqual(
    新面孔,
    [],
    `这些插件是新出现的静态 import，补上会代代相传：${新面孔.join("、")}`,
  );
});

test("C. 改好了要记账：待改名单里的插件如果已经不静态导入了，请搬进已改名单", () => {
  const 实录 = 扫全部();
  const 已经好了没记账 = 待改名单.filter((名字) => !实录.has(名字) && fs.existsSync(path.join(插件根, 名字, "index.js")));
  assert.deepEqual(
    已经好了没记账,
    [],
    `这几位已经改成动态 import 了，请从「待改名单」搬到「已改名单」，并把 最多允许 改小：${已经好了没记账.join("、")}`,
  );
});
