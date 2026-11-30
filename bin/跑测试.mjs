// 跑测试的「主体」：所有逻辑都在 主体(根, 选项) 这个函数里，bin/test 只是一层薄入口。
// 为什么拆出来：bin/test 自己没有任何测试（它跑的是别人）。以前「把 selftest 的 --坏样本 那趟删掉」
// 这种改动没有任何东西会红——它会安静地少跑一趟，bin/test 照样报全绿。主体化之后才控得住。
//
// 硬规矩：主体 不读命令行、不读环境变量。参数一律从「选项」进，否则留个隐式入口，测试就控不住。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { 执行计划, 清单 } from "./共用/找测试.mjs";

/** 末尾失败清单的默认值（可调）。单独一份，不塞进 默认选项：那边是四个键，老测试按四个键整体断言。 */
export const 失败清单默认 = Object.freeze({
  最多条: 20, // 末尾那一份清单最多打几条；超了写「…还有 M 条」并指向完整的 ✖ failing tests 段
});

/** 四个选项的旧默认值。测试会硬编码一份来断言，改这里就得改那边的期望（故意的）。 */
export const 默认选项 = Object.freeze({
  只跑: null, // null = 全部；否则是文件清单（相对项目根或绝对路径都行）
  快照: true, // 用临时 HOME 跑，并核对真的 ~/.pi 没被测试碰过
  超时: 600000, // 全部测试那一趟的超时（毫秒）；自检那几趟用 找测试.mjs 里的自检超时
  报错即停: false, // 开：第一趟不过就停下，后面的趟不跑
});

function 是开(值) {
  if (typeof 值 === "boolean") return 值;
  const 文 = String(值).trim().toLowerCase();
  return 文 === "开" || 文 === "on" || 文 === "true" || 文 === "1" || 文 === "是";
}

function 取毫秒(值) {
  const 数 = Number(值);
  if (!Number.isFinite(数) || 数 <= 0) throw new Error(`超时要是正数毫秒，给的是：${值}`);
  return 数;
}

/** 把外面递进来的选项补成四个齐全的值。不认识的写法一律按默认走，除了超时会直接报错。 */
export function 解析选项(选项 = {}) {
  const 给 = 选项 ?? {};
  const 结果 = {
    只跑: 默认选项.只跑,
    快照: 默认选项.快照,
    超时: 默认选项.超时,
    报错即停: 默认选项.报错即停,
  };
  if (给.只跑 !== undefined && 给.只跑 !== null) {
    const 列表 = Array.isArray(给.只跑) ? 给.只跑 : [给.只跑];
    const 干净 = 列表.map((一) => String(一).trim()).filter(Boolean);
    if (干净.length > 0) 结果.只跑 = 干净;
  }
  if (给.快照 !== undefined) 结果.快照 = 是开(给.快照);
  if (给.超时 !== undefined) 结果.超时 = 取毫秒(给.超时);
  if (给.报错即停 !== undefined) 结果.报错即停 = 是开(给.报错即停);
  return 结果;
}

// 这台机器上有别的 pi 进程在后台跑（例如飞书桥），它们会自己写这些文件。
// 我们的测试不该碰 ~/.pi；这些文件的变化跟测试无关，忽略，但打印出来让人看见。
const 后台会自己写 = ["agent/locks.json", "agent/sessions/", "state/logs/", "subagents/schedules/"];

function 快照(目录) {
  if (!fs.existsSync(目录)) return null;
  const 结果 = [];
  const 栈 = [目录];
  while (栈.length > 0) {
    const 当前 = 栈.pop();
    let 项们;
    try {
      项们 = fs.readdirSync(当前, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const 项 of 项们) {
      const 位置 = path.join(当前, 项.name);
      const 相对 = path.relative(目录, 位置);
      if (项.isDirectory()) {
        结果.push({ 键: `D ${相对}`, 值: "D" });
        栈.push(位置);
      } else if (项.isFile()) {
        try {
          const 状态 = fs.statSync(位置);
          结果.push({ 键: `F ${相对}`, 值: `F ${状态.size} ${状态.mtimeMs}` });
        } catch {
          结果.push({ 键: `F ${相对}`, 值: "F ?" });
        }
      }
    }
  }
  return 结果.sort((甲, 乙) => 甲.键.localeCompare(乙.键, "zh"));
}

function 比快照(前, 后) {
  const 前表 = new Map((前 ?? []).map((项) => [项.键, 项.值]));
  const 后表 = new Map((后 ?? []).map((项) => [项.键, 项.值]));
  const 变化 = [];
  for (const [键, 值] of 后表) {
    if (!前表.has(键)) 变化.push(`新增 ${键}`);
    else if (前表.get(键) !== 值) 变化.push(`改了 ${键}`);
  }
  for (const 键 of 前表.keys()) {
    if (!后表.has(键)) 变化.push(`没了 ${键}`);
  }
  return 变化;
}

function 是后台文件(键) {
  const 相对 = 键.replace(/^[DF] /, "");
  return 后台会自己写.some((前缀) => 相对 === 前缀 || 相对.startsWith(前缀));
}

/** 开快照：临时 HOME 气得干净（不然万一有东西去碰真的 ~/.pi），并记住跑之前的 ~/.pi。 */
function 建快照现场() {
  const 真家 = os.homedir();
  const 真pi = path.join(真家, ".pi");
  const 临时家 = fs.mkdtempSync(path.join(os.tmpdir(), "叹生测试HOME-"));
  const 临时pi = path.join(临时家, ".pi");
  // 临时 HOME 里没有 ~/.gitconfig：验收和派活的自检要 git merge/revert 生成提交，
  // 缺身份会报「Committer identity unknown」被当成合并冲突。给临时家补一份，等价于真机有身份。
  fs.writeFileSync(
    path.join(临时家, ".gitconfig"),
    "[user]\n\tname = 叹生测试\n\temail = 测试@example.invalid\n",
    "utf8",
  );
  return {
    真pi,
    临时家,
    临时pi,
    跑前: 快照(真pi),
    子环境: { ...process.env, HOME: 临时家, USERPROFILE: 临时家 },
  };
}

/** 收尾：核对真的 ~/.pi 没被测试碰过。返回没过条目的名字（空数组就是都过）。 */
function 核对快照(现场) {
  const 没过 = [];
  const 跑后 = 快照(现场.真pi);
  const 变化 = 比快照(现场.跑前, 跑后);
  const 自己的 = 变化.filter((一) => !是后台文件(一.replace(/^(新增|改了|没了) /, "")));
  const 后台 = 变化.filter((一) => 是后台文件(一.replace(/^(新增|改了|没了) /, "")));

  if (后台.length > 0) {
    console.log(`不碰 ~/.pi：后台 pi 进程自己改了 ${后台.length} 个文件，跟本测试无关（已忽略）`);
  }
  if (自己的.length > 0) {
    console.error("不碰 ~/.pi 检查没过：全部测试跑前跑后，真的 ~/.pi 变了");
    for (const 一 of 自己的.slice(0, 20)) console.error(`  - ${一}`);
    没过.push(`快照核对：真的 ~/.pi 变了（${自己的.length} 处）`);
  } else {
    console.log("不碰 ~/.pi：真的 ~/.pi 没有测试引起的变化");
  }

  if (fs.existsSync(现场.临时pi)) {
    console.error("不碰 ~/.pi 检查没过：测试里出现了临时 HOME 的 .pi，说明有代码在碰 ~/.pi");
    没过.push("快照核对：临时 HOME 里出现了 .pi");
  } else {
    console.log("不碰 ~/.pi：测试用的临时 HOME 里也没有 .pi");
  }
  return 没过;
}

/**
 * 从 node 的输出里捞失败名字（spec reporter：`✖ 名字 (0.4ms)`）。
 * 同一份输出里名字会出现两次（正文一次、`✖ failing tests:` 汇总段一次），所以按名字去重。
 * 只认行首的 ✖，`✖ failing tests:` 那行是段标题，不算。
 * 这是「重复打」唯一读的那份数据：每趟打一遍和末尾汇总读的都是它吐出来的东西。
 */
export function 取失败清单(输出) {
  const 名字们 = [];
  const 见过 = new Set();
  for (const 原行 of String(输出 ?? "").split(/\r?\n/)) {
    const 行 = 原行.trimEnd();
    if (!行.startsWith("✖ ")) continue;
    // 去掉行尾的耗时：`✖ 甲：失败 (0.454708ms)` → `甲：失败`
    const 名字 = 行.slice(2).replace(/\s+\([\d.]+(?:ms|s)\)\s*$/, "").trim();
    if (!名字 || 名字 === "failing tests:") continue;
    if (见过.has(名字)) continue;
    见过.add(名字);
    名字们.push(名字);
  }
  return 名字们;
}

/**
 * 造一条失败条目 `{ 名字, 趟 }`。
 * 无名来源（自检趟、坏样本趟、快照核对……）也必须带名字：名字就写清是哪一趟出的岔子，
 * 否则末行的 N 永远对不上清单（2026-11-17 那次 `一个有自检的插件都没找到` 凭空 +1）。
 */
export function 造无名条目(名字, 趟 = "") {
  const 干净名字 = String(名字 ?? "").trim() || String(趟 ?? "").trim() || "没说明的失败";
  return { 名字: 干净名字, 趟: String(趟 ?? "").trim() };
}

function 取上限(值, 兜底 = 失败清单默认.最多条) {
  const 数 = Number(值);
  if (!Number.isFinite(数) || 数 < 1) return 兜底;
  return Math.floor(数);
}

function 清环境(环境) {
  const 出 = { ...环境 };
  // node --test 看这个变量判「自己是不是被别的测试套件养的」，被套着就整批跳过文件——
  // 结果就是假通过。本单的端到端测试就这么被坑到过一次，实测才看见。「跑测试」不该受发起者影响。
  delete 出.NODE_TEST_CONTEXT;
  return 出;
}

/**
 * 跑一个根底下的全部测试和每个插件的自检。
 * @param {string} 根 项目根（真实项目，或者测试用的临时根）
 * @param {{只跑?: string|string[]|null, 快照?: boolean|string, 超时?: number|string,
 *          报错即停?: boolean|string, 失败清单最多条?: number|string}} [选项]
 * @returns {{没过: number, 趟数: number, 清单条数: number, 失败们: {名字: string, 趟: string}[]}}
 *   没过 就是 失败们.length（清单里没名字的一条都当不过），0 才算过
 */
export function 主体(根, 选项 = {}) {
  const 实 = 解析选项(选项);
  const 最多条 = 取上限(选项?.失败清单最多条);
  /**
   * 全部失败条目，只此一份缓存。每趟结束打的是它，末尾汇总打的也是它，
   * 末行那个 N 直接取 失败们.length——不许再从输出里数一遍（同一笔账一处权威）。
   * @type {{名字: string, 趟: string}[]}
   */
  const 失败们 = [];

  const 全部项 = 清单(根);
  let 项们 = 全部项;
  if (实.只跑) {
    const 要的 = new Set(实.只跑.map((一) => path.resolve(根, 一)));
    项们 = 全部项.filter((一) => 要的.has(path.resolve(一.路径)));
    const 认得 = new Set(项们.map((一) => path.resolve(一.路径)));
    const 不认得 = [...要的].filter((一) => !认得.has(一));
    if (不认得.length > 0) {
      const 名字们 = 不认得.map((一) => path.relative(根, 一));
      console.error(`只跑里有清单上没有的测试文件：${名字们.join("、")}`);
      for (const 一 of 名字们) 失败们.push(造无名条目(`只跑里有清单上没有的测试文件：${一}`, "只跑"));
    }
    if (项们.length === 0) {
      console.error("只跑过滤完一条测试都不剩，不能当通过");
      失败们.push(造无名条目("只跑过滤完一条测试都不剩", "只跑"));
    }
  }

  if (!实.只跑 && !项们.some((一) => 一.类型 === "selftest.js")) {
    console.error("一个带自检的插件都没找到");
    // 以前这处凭空 +1、却没有任何名字，末行 N 永远对不上清单。现在就是一条有名条目。
    失败们.push(造无名条目("没有找到任何插件自检", "自检"));
  }

  // 只跑 只过滤清单，不绕开执行计划：哪怕只给一个插件的 selftest.js，照样正常 + 坏样本两趟。
  const 趟们 = 执行计划(项们);
  const 现场 = 实.快照 ? 建快照现场() : null;
  const 子环境 = 清环境(现场 ? 现场.子环境 : process.env);

  let 跑了几趟 = 0;
  for (const 趟 of 趟们) {
    if (趟.工作目录 === null) console.log(`== ${趟.说明} ==`);
    跑了几趟 += 1;
    const 结果 = spawnSync(process.execPath, 趟.参数, {
      cwd: 趟.工作目录 ?? 根,
      env: 子环境,
      encoding: "utf8",
      timeout: 趟.超时毫秒 ?? 实.超时,
    });
    if (结果.stdout) process.stdout.write(结果.stdout);
    if (结果.stderr) process.stderr.write(结果.stderr);

    let 本趟 = [];
    if (趟.未过算几条 === -1) {
      const 输出 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`;
      本趟 = 取失败清单(输出).map((名) => 造无名条目(名, 趟.说明));
      if (本趟.length === 0) {
        if (结果.error) {
          // 带上哪一趟：只说「没跑起来」，看到的人还得自己猜是哪个文件、还是自检（2026-11-17 踩过）。
          const 说明 = `测试进程没跑起来：${结果.error.message}（这一趟：${趟.说明}）`;
          console.error(说明);
          本趟 = [造无名条目(说明, 趟.说明)];
        } else if (结果.status !== 0) {
          // 有失败、但输出里没抓到名字（比如换了个 reporter）：也要成一条有名条目，不能凭空跳过。
          本趟 = [造无名条目(`退出码 ${结果.status}，但输出里没有失败名字（这一趟：${趟.说明}）`, 趟.说明)];
        }
      }
    } else {
      const 真成功 = 结果.status === 0;
      // 坏样本趟的判据不能只看退出码：**退出非 0 且输出里没有意料之外的断言错误**才算合期望。
      // 2026-11-17～18 的账：验收自检里那段「坏样本」自己一直抛 AssertionError，
      // 就因为退出码非 0 被当成「按预期抓住」，白守了好几天（研究翻台账才发现）。
      // 两条边界：
      //   ①「意料之外」一律算意外，不做白名单——只要出现 AssertionError / 自检出错 就当没抓住；
      //   ②这条只看输出文本，**拦不住「空输出 + 退出 1」**；那种目前仍按退出码判过，要补得另加「输出不能为空」。
      const 输出全 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`;
      const 有断言错 = /AssertionError|自检出错/.test(输出全);
      // 坏样本趟还要认出「真抓住了」的标记：只有退出非 0、可能只是进程崩了或空输出，
      // 看不出是「按预期抓住问题」还是「自己先挂了」（0113）。
      const 有抓住标记 = /按预期/.test(输出全);
      const 缺标记 = 趟.坏样本 === true && !有抓住标记;
      const 坏样本合期望 =
        结果.status !== null && 结果.status !== 0 && !有断言错 && !缺标记;
      const 合期望 = 趟.期望成功 ? 真成功 : 坏样本合期望;
      if (!合期望) {
        if (趟.期望成功) console.error(`${趟.说明}：没过（退出码 ${结果.status}）`);
        else if (有断言错) console.error(`${趟.说明}：坏样本趟抛了断言错误，不算按预期（退出码 ${结果.status}）`);
        else if (缺标记) console.error(`${趟.说明}：坏样本趟没打出「按预期」标记，不能确认抓住了（退出码 ${结果.status}）`);
        else console.error(`${趟.说明}：没有按预期报错（退出码 ${结果.status}）`);
        本趟 = [造无名条目(趟.说明, 趟.说明)];
      } else if (!趟.期望成功) {
        console.log(`${趟.说明}：按预期报错（退出码 ${结果.status}）`);
      } else if (趟.工作目录 !== null) {
        console.log(`${趟.说明}：通过`);
      }
    }

    if (本趟.length > 0) {
      失败们.push(...本趟);
      // 每趟结束先打一遍：缓存到最后才打的话，进程被超时杀掉就什么都看不见了。
      console.error(`这一趟没过 ${本趟.length} 条（${趟.说明}）：`);
      for (const 条 of 本趟) console.error(`  ✖ ${条.名字}`);
      if (实.报错即停) {
        console.error("报错即停：这一趟没过，后面的趟没跑");
        break;
      }
    }
  }

  if (现场) {
    for (const 名 of 核对快照(现场)) 失败们.push(造无名条目(名, "快照核对"));
    try {
      fs.rmSync(现场.临时家, { recursive: true, force: true });
    } catch {
      // 临时目录删不掉不算测试失败。
    }
  }

  // 末尾再统一打一份完整清单——读的还是上面那个 失败们，不重新解析输出。
  if (失败们.length > 0) {
    console.log(`== 没过清单（共 ${失败们.length} 条）==`);
    for (const [序, 条] of 失败们.slice(0, 最多条).entries()) console.log(`${序 + 1}. ${条.名字}`);
    if (失败们.length > 最多条) {
      console.log(`…还有 ${失败们.length - 最多条} 条，完整清单见上方 ✖ failing tests:`);
    }
  }

  // 最后一行只会是「全部通过」或「有 N 条没过」，跟以前一样；N 就是清单长度。
  const 没过 = 失败们.length;
  if (没过 === 0) console.log("全部通过");
  else console.log(`有 ${没过} 条没过`);

  return { 没过, 趟数: 跑了几趟, 清单条数: 项们.length, 失败们 };
}
