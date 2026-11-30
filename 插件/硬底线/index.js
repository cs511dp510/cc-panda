// 硬底线插件（底座）：默认全放行，只拦四条真正撤不回的事。
// 1. 彻底抹掉、不进回收站；2. 碰库路径（现在默认连读也不让）；3. 往外发密钥；4. 绕过「发消息」插件往外发。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

// 库名和配置键分开拼，免得「不写死用户名」的全局检查把库名当成用户名。
const 库名 = "个人笔记";
const 库配置键 = 库名 + "库";

/** 默认设置：跟 默认设置.json 保持一致；config/本机.json 的「硬底线」字段可以覆盖。 */
export const 默认设置 = {
  保护开场文件夹: true,
};

/** 读插件自己的默认设置；文件不在或坏了就用代码里的兜底。 */
export function 读默认设置() {
  let 文本;
  try {
    文本 = fs.readFileSync(path.join(插件目录, "默认设置.json"), "utf8");
  } catch {
    return structuredClone(默认设置);
  }
  try {
    const 内容 = JSON.parse(文本);
    if (内容 && typeof 内容 === "object" && !Array.isArray(内容)) {
      return { ...structuredClone(默认设置), ...内容 };
    }
  } catch {
    // 坏了按默认算，不能因为设置文件写坏就把底座弄停。
  }
  return structuredClone(默认设置);
}

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/硬底线 → 项目根）。 */
export function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

/**
 * 没在 config/本机.json 里写「消息平台地址」时用这一份。
 * 只写「发送动作的接口路径」，不写裸域名——查文档、读源码不该被连坐
 * （2026-11-09 复盘报的误伤：curl 那个域名的 /document/ 路径被当成发消息拦了）。
 */
export const 默认消息平台地址 = [
  "open.feishu.cn/open-apis/im/",
  "open.feishu.cn/open-apis/bot/",
  "open.larksuite.com/open-apis/im/",
  "open.larksuite.com/open-apis/bot/",
  "api.weixin.qq.com/cgi-bin/message/",
  "qyapi.weixin.qq.com/cgi-bin/webhook/",
  "smtp.",
  "api.telegram.org/bot",
  "hooks.slack.com/services/",
  "discord.com/api/webhooks",
];

function 小写(文本) {
  return String(文本 ?? "").toLowerCase();
}

function 去引号(文本) {
  return String(文本 ?? "").replace(/^['"]|['"]$/g, "");
}

/** 把 ~、$HOME、${HOME} 换成家目录；别的原样返回。 */
function 展开家目录(文本) {
  const 干净 = String(文本 ?? "").trim();
  if (!干净) return 干净;
  if (干净 === "~") return os.homedir();
  if (干净.startsWith("~/")) return path.join(os.homedir(), 干净.slice(2));
  if (干净 === "$HOME" || 干净 === "${HOME}") return os.homedir();
  if (干净.startsWith("$HOME/")) return path.join(os.homedir(), 干净.slice(6));
  if (干净.startsWith("${HOME}/")) return path.join(os.homedir(), 干净.slice(8));
  return 干净;
}

/** 粗略分词：认单引号、双引号、反斜杠，保留 >、>>、|、;、&&、|| 这些符号。 */
function 分词(文本) {
  const 结果 = [];
  let 当前 = "";
  let 引号 = null;

  function 推送() {
    if (当前) {
      结果.push(当前);
      当前 = "";
    }
  }

  for (let 序 = 0; 序 < 文本.length; 序++) {
    const 字 = 文本[序];
    if (引号) {
      if (字 === 引号) {
        引号 = null;
      } else if (字 === "\\" && 引号 === '"' && 序 + 1 < 文本.length) {
        当前 += 文本[++序];
      } else {
        当前 += 字;
      }
      continue;
    }
    if (字 === "'" || 字 === '"') {
      引号 = 字;
      continue;
    }
    if (字 === "\\" && 序 + 1 < 文本.length) {
      当前 += 文本[++序];
      continue;
    }
    if (/\s/.test(字)) {
      推送();
      continue;
    }
    if (字 === ">" || 字 === "|" || 字 === ";" || 字 === "&") {
      推送();
      let 符 = 字;
      if ((字 === ">" || 字 === "|" || 字 === "&") && 文本[序 + 1] === 字) {
        符 += 字;
        序++;
      }
      结果.push(符);
      continue;
    }
    当前 += 字;
  }
  推送();
  return 结果;
}

function 分段(词们) {
  const 段们 = [];
  let 当前 = [];
  for (const 词 of 词们) {
    if (词 === "|" || 词 === ";" || 词 === "&&" || 词 === "||") {
      if (当前.length > 0) 段们.push(当前);
      当前 = [];
    } else {
      当前.push(词);
    }
  }
  if (当前.length > 0) 段们.push(当前);
  return 段们;
}

/**
 * 跳过 sudo、env、xargs、nice、nohup、time、command、exec 这些「再去执行别的命令」的词，
 * 找到真正在跑的命令。
 */
function 找命令(词们) {
  let 序 = 0;
  while (序 < 词们.length) {
    const 项 = 词们[序];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(项)) {
      序++;
      continue;
    }
    if (项 === "sudo") {
      序++;
      while (序 < 词们.length) {
        const 选 = 词们[序];
        if (选 === "-u" || 选 === "-g" || 选 === "-p" || 选 === "--user" || 选 === "--group") {
          序 += 2;
          continue;
        }
        if (选.startsWith("-")) {
          序++;
          continue;
        }
        break;
      }
      continue;
    }
    if (项 === "env") {
      序++;
      while (序 < 词们.length) {
        const 选 = 词们[序];
        if (选 === "-u" || 选 === "--unset") {
          序 += 2;
          continue;
        }
        if (选.startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(选)) {
          序++;
          continue;
        }
        break;
      }
      continue;
    }
    if (项 === "nice") {
      序++;
      while (序 < 词们.length) {
        const 选 = 词们[序];
        if (选 === "-n" || 选 === "--adjustment") {
          序 += 2;
          continue;
        }
        if (选.startsWith("-")) {
          序++;
          continue;
        }
        break;
      }
      continue;
    }
    if (项 === "xargs") {
      序++;
      while (序 < 词们.length) {
        const 选 = 词们[序];
        if (选 === "--") {
          序++;
          break;
        }
        if (["-I", "-n", "-P", "-L", "-s", "-d", "-E", "-a"].includes(选)) {
          序 += 2;
          continue;
        }
        if (选.startsWith("-")) {
          序++;
          continue;
        }
        break;
      }
      continue;
    }
    if (项 === "nohup" || 项 === "time" || 项 === "command" || 项 === "builtin" || 项 === "exec") {
      const 前缀 = 项;
      序++;
      while (序 < 词们.length && 词们[序].startsWith("-")) {
        if (前缀 === "exec" && 词们[序] === "-a") {
          序 += 2;
          continue;
        }
        序++;
      }
      continue;
    }
    break;
  }
  return { 命令: 词们[序] ?? "", 参数: 词们.slice(序 + 1) };
}

function 解析路径(文本, 工作目录) {
  let 干净 = 去引号(文本);
  if (!干净) return null;
  干净 = 展开家目录(干净);
  return path.isAbsolute(干净) ? path.normalize(干净) : path.resolve(工作目录, 干净);
}

function 规整基(路径) {
  const 规整 = path.normalize(路径);
  return 规整.length > 1 ? 规整.replace(/[\\/]+$/, "") : 规整;
}

function 在库里(文本, 工作目录, 库路径们) {
  const 绝对 = 解析路径(文本, 工作目录);
  if (!绝对) return false;
  return 库路径们.some((基) => 绝对 === 基 || 绝对.startsWith(基 + path.sep));
}

/** 库路径在命令文本里可能出现的几种写法。 */
function 写法们(基, 工作目录) {
  const 家 = os.homedir();
  const 写法 = new Set([基, 基.replace(/[\\/]+$/, "")]);
  const 相对 = path.relative(工作目录, 基);
  if (相对) {
    写法.add(相对);
    写法.add("./" + 相对);
  }
  if (家 && (基 === 家 || 基.startsWith(家 + path.sep))) {
    写法.add("~" + 基.slice(家.length));
    写法.add("$HOME" + 基.slice(家.length));
    写法.add("${HOME}" + 基.slice(家.length));
  }
  return [...写法].filter(Boolean).sort((甲, 乙) => 乙.length - 甲.length);
}

/** 去掉反斜杠转义的空格和引号，方便做文字匹配。 */
function 规整命令文本(命令) {
  return String(命令 ?? "").replace(/\\ /g, " ").replace(/["']/g, "");
}

function 是路径边界(字) {
  if (字 === undefined) return true;
  return new Set([" ", "\t", "\n", "\r", "/", "\\", "'", '"', "`", ";", "|", "&", "<", ">", ")", "(", ",", "*", "?", ":", "}", "]", "["]).has(字);
}

function 含写法(文本, 写法) {
  let 位置 = 文本.indexOf(写法);
  while (位置 >= 0) {
    const 后 = 文本[位置 + 写法.length];
    if (是路径边界(后)) return true;
    位置 = 文本.indexOf(写法, 位置 + 1);
  }
  return false;
}

/**
 * 命令文字里有没有库路径。
 * 认完整路径、~ 写法、$HOME 写法、相对写法，也认带引号或带反斜杠转义空格。
 */
function 含库路径(命令, 库路径们, 工作目录) {
  const 文本 = 规整命令文本(命令);
  for (const 基 of 库路径们) {
    for (const 写法 of 写法们(基, 工作目录)) {
      if (含写法(文本, 写法)) return true;
    }
  }
  return false;
}

/** 单个词里有没有库路径；也拆一下 --参数=路径 和 变量=路径。 */
function 词里有库路径(词, 工作目录, 库路径们) {
  const 干净 = 去引号(词).replace(/^[({[]+/, "").replace(/[)}\],;]+$/, "");
  const 候选 = new Set([干净]);
  const 等号 = 干净.indexOf("=");
  if (等号 > 0) 候选.add(干净.slice(等号 + 1));
  for (const 项 of 候选) {
    if (项 && 在库里(项, 工作目录, 库路径们)) return true;
  }
  return false;
}

/** 一段命令有没有碰到库路径（按当时的工作目录算）。 */
function 段碰库(段, 工作目录, 库路径们) {
  if (含库路径(段.join(" "), 库路径们, 工作目录)) return true;
  return 段.some((词) => 词里有库路径(词, 工作目录, 库路径们));
}

/**
 * 整条命令有没有碰到库路径。
 * 会跟着 cd 换当前目录，cd 进库以后再用相对路径也算碰到。
 */
function 命令碰到库(命令, 库路径们, 工作目录) {
  if (库路径们.length === 0) return false;
  if (在库里(工作目录, 工作目录, 库路径们)) return true;

  let 当前目录 = 工作目录;
  for (const 段 of 分段(分词(命令))) {
    const { 命令: 名, 参数 } = 找命令(段);

    for (const 词 of 段) {
      if (词 === ">" || 词 === ">>" || 词 === "&" || 词 === "&&" || 词 === "|" || 词 === ";") continue;
      if (词里有库路径(词, 当前目录, 库路径们)) return true;
    }

    if (名 === "cd") {
      const 目标 = 参数.find((项) => !项.startsWith("-"));
      const 新目录 = 目标 ? 解析路径(目标, 当前目录) : null;
      if (新目录) 当前目录 = 新目录;
      if (在库里(当前目录, 工作目录, 库路径们)) return true;
    } else if (在库里(当前目录, 工作目录, 库路径们)) {
      return true;
    }
  }
  return false;
}

// 脚本里写死的递归删除，按文字能认出来的先拦；认不出的靠快照和备份兜底。
const 脚本删除规则 = [
  /\brmtree\s*\(/i,
  /\b(?:fs\.)?rmSync\s*\([^;]{0,300}?\brecursive\b/is,
  /\b(?:fs\.)?rm\s*\([^;]{0,300}?\brecursive\b/is,
  /(?:^|[|;&]\s*)\s*(?:npx\s+|pnpm\s+exec\s+|yarn\s+)?rimraf(?:\s|$)/i,
];

/** 是不是会彻底抹掉、不进回收站的命令。 */
function 是彻底删除(命令) {
  const 原文 = String(命令 ?? "");
  if (脚本删除规则.some((规则) => 规则.test(原文))) return true;

  for (const 段 of 分段(分词(原文))) {
    const { 命令: 名, 参数 } = 找命令(段);

    if (名 === "shred" || 名 === "srm" || 名 === "rimraf") return true;

    if (名 === "rm") {
      // rm 带递归（-r / -R / -rf / -fr / -f -r / --recursive）。rm 单个文件放行。
      if (
        参数.some(
          (项) => 项 === "--recursive" || /^-[A-Za-z]*[rR][A-Za-z]*$/.test(项),
        )
      ) {
        return true;
      }
    }

    if (名 === "find") {
      if (参数.includes("-delete")) return true;
      if (
        参数.includes("-exec") &&
        参数.some((项) => 项 === "rm" || 项 === "shred" || 项 === "srm" || 项 === "rmdir")
      ) {
        return true;
      }
    }

    if (名 === "git") {
      let 序 = 0;
      while (序 < 参数.length) {
        const 项 = 参数[序];
        if (项 === "-C" || 项 === "-c" || 项 === "--git-dir" || 项 === "--work-tree") {
          序 += 2;
          continue;
        }
        if (项.startsWith("--git-dir=") || 项.startsWith("--work-tree=") || 项.startsWith("-")) {
          序++;
          continue;
        }
        break;
      }
      if (参数[序] === "clean") {
        const 后面的 = 参数.slice(序 + 1);
        if (后面的.some((项) => 项 === "--force" || /^-[A-Za-z]*f[A-Za-z]*$/.test(项))) {
          return true;
        }
      }
    }

    // bash -c "rm -rf …" / eval "rm -rf …" 这种套一层的，也要看里面。
    if (名 === "bash" || 名 === "sh" || 名 === "zsh" || 名 === "eval") {
      const 位置 = 参数.indexOf("-c");
      const 里面 = 位置 >= 0 ? 参数[位置 + 1] : 名 === "eval" ? 参数[0] : "";
      if (里面 && 是彻底删除(里面)) return true;
    }
  }
  return false;
}

const 删改命令 = new Set(["rm", "rmdir", "truncate", "touch", "mkdir", "chmod", "chown", "ln", "tee"]);

function 有改动动作(命令, 库路径们, 工作目录) {
  const 段们 = 分段(分词(命令));
  let 当前目录 = 工作目录;
  let 库目录 = 在库里(当前目录, 工作目录, 库路径们);

  for (const 段 of 段们) {
    // 输出重定向：> 或 >> 的目标在库路径里。
    for (let 序 = 0; 序 < 段.length; 序++) {
      if (段[序] === ">" || 段[序] === ">>") {
        const 目标 = 段[序 + 1];
        if (目标 && 在库里(目标, 当前目录, 库路径们)) return true;
      }
    }

    const { 命令: 名, 参数 } = 找命令(段);
    if (!名) continue;

    const 普通参数 = 参数.filter(
      (项) => !项.startsWith("-") && 项 !== ">" && 项 !== ">>" && 项 !== "&" && 项 !== "&&",
    );

    if (名 === "cd") {
      const 目标 = 普通参数[0];
      if (目标) {
        const 新目录 = 解析路径(目标, 当前目录);
        if (新目录) 当前目录 = 新目录;
      }
      库目录 = 在库里(当前目录, 工作目录, 库路径们);
      continue;
    }

    const 有库操作数 = 普通参数.some((项) => 在库里(项, 当前目录, 库路径们));

    if (名 === "git") {
      let 序 = 0;
      let 仓库 = 当前目录;
      while (序 < 参数.length) {
        const 项 = 参数[序];
        if (项 === "-C" && 参数[序 + 1]) {
          仓库 = 解析路径(参数[序 + 1], 当前目录) ?? 当前目录;
          序 += 2;
          continue;
        }
        if (项 === "-c" || 项 === "--git-dir" || 项 === "--work-tree") {
          序 += 2;
          continue;
        }
        if (项.startsWith("--git-dir=") || 项.startsWith("--work-tree=")) {
          序++;
          continue;
        }
        if (项.startsWith("-")) {
          序++;
          continue;
        }
        break;
      }
      const 子命令 = 参数[序] ?? "";
      const 子参数 = 参数.slice(序 + 1);
      const 写操作 = new Set([
        "commit", "checkout", "reset", "add", "mv", "rm", "clean",
        "stash", "apply", "merge", "rebase", "pull", "fetch", "switch", "restore",
      ]);
      if (!写操作.has(子命令)) continue;
      if (在库里(仓库, 工作目录, 库路径们) || 库目录) return true;
      if (子参数.some((项) => !项.startsWith("-") && 在库里(项, 仓库, 库路径们))) return true;
      continue;
    }

    if (名 === "cp" || 名 === "install") {
      if (普通参数.length === 0) continue;
      const 目标 = 普通参数[普通参数.length - 1];
      if (在库里(目标, 当前目录, 库路径们)) return true;
      continue;
    }

    if (名 === "mv") {
      // mv 从库路径挪出来也算改动。
      if (有库操作数 || 库目录) return true;
      continue;
    }

    if (名 === "rsync" || 名 === "scp") {
      if (普通参数.length === 0) continue;
      const 目标 = 普通参数[普通参数.length - 1];
      if (在库里(目标, 当前目录, 库路径们)) return true;
      continue;
    }

    if (名 === "sed" || 名 === "perl") {
      const 原地 = 参数.some((项) => 项 === "-i" || 项 === "--in-place" || /^-[A-Za-z]*i/.test(项));
      if (原地 && (有库操作数 || (库目录 && 普通参数.length > 0))) return true;
      continue;
    }

    if (名 === "find") {
      const 会动手 = 参数.includes("-delete") || 参数.includes("-exec");
      if (会动手 && (有库操作数 || 库目录)) return true;
      continue;
    }

    if (名 === "dd") {
      for (const 项 of 参数) {
        if (项.startsWith("of=") && 在库里(项.slice(3), 当前目录, 库路径们)) return true;
      }
      continue;
    }

    if (删改命令.has(名)) {
      if (有库操作数) return true;
      continue;
    }

    // 不认识的命令：只要没直接动库路径里的东西，就放行。
  }

  return false;
}

/**
 * 命令文字里明明有库路径，而且这一段本身就是在删改。
 * 用来兜住空格没转义、分词以后路径碎成几段的情况。
 */
function 有改动意图(命令, 库路径们, 工作目录) {
  let 当前目录 = 工作目录;
  for (const 段 of 分段(分词(命令))) {
    const { 命令: 名, 参数 } = 找命令(段);
    if (名 === "cd") {
      const 目标 = 参数.find((项) => !项.startsWith("-"));
      const 新目录 = 目标 ? 解析路径(目标, 当前目录) : null;
      if (新目录) 当前目录 = 新目录;
      continue;
    }

    const 碰库 = 在库里(当前目录, 工作目录, 库路径们) || 段碰库(段, 当前目录, 库路径们);
    if (!碰库) continue;

    if (段.includes(">") || 段.includes(">>")) return true;
    if (删改命令.has(名) || 名 === "mv") return true;
    if (名 === "sed" || 名 === "perl") {
      if (参数.some((项) => 项 === "-i" || 项 === "--in-place" || /^-[A-Za-z]*i/.test(项))) return true;
    }
    if (名 === "find" && (参数.includes("-delete") || 参数.includes("-exec"))) return true;
    if (名 === "dd" && 参数.some((项) => 项.startsWith("of="))) return true;
  }
  return false;
}

const 开场理由 =
  "开场文件夹只有主人能改。想改就用『申请改开场』提建议，主人同意后才写进去。";

/** 文件的绝对路径是不是 开场/ 或 板块/<任意名字>/开场/ 里的东西。 */
export function 是开场路径(文本, 工作目录, 根) {
  const 绝对 = 解析路径(文本, 工作目录);
  if (!绝对) return false;
  const 相对 = path.relative(path.resolve(根), 绝对);
  if (!相对 || 相对.startsWith("..") || path.isAbsolute(相对)) return false;
  const 段们 = 相对.split(path.sep);
  if (段们[0] === "开场") return true;
  return 段们[0] === "板块" && 段们.length >= 3 && 段们[2] === "开场";
}

/** 项目里现在有的 开场/ 和 板块/<名字>/开场/，给老的分词逻辑当「库路径」用。 */
function 开场基们(根) {
  const 结果 = [path.join(根, "开场")];
  let 板块们 = [];
  try {
    板块们 = fs.readdirSync(path.join(根, "板块"), { withFileTypes: true });
  } catch {
    板块们 = [];
  }
  for (const 项 of 板块们) {
    if (项.isDirectory()) 结果.push(path.join(根, "板块", 项.name, "开场"));
  }
  return 结果;
}

function 词是开场路径(词, 工作目录, 根) {
  const 干净 = 去引号(词).replace(/^[({[]+/, "").replace(/[)}\],;]+$/, "");
  const 候选 = new Set([干净]);
  const 等号 = 干净.indexOf("=");
  if (等号 > 0) 候选.add(干净.slice(等号 + 1));
  for (const 项 of 候选) {
    if (项 && 是开场路径(项, 工作目录, 根)) return true;
  }
  return false;
}

/** 一段命令里有没有提到开场文件夹（新建的、还不存在的也算）。 */
function 命令提到开场(命令, 工作目录, 根) {
  let 当前目录 = 工作目录;
  for (const 段 of 分段(分词(命令))) {
    const { 命令: 名, 参数 } = 找命令(段);
    for (const 词 of 段) {
      if (["|", ";", "&&", "||", "&", ">", ">>"].includes(词)) continue;
      if (词是开场路径(词, 当前目录, 根)) return true;
    }
    if (名 === "cd") {
      const 目标 = 参数.find((项) => !项.startsWith("-"));
      const 新目录 = 目标 ? 解析路径(目标, 当前目录) : null;
      if (新目录) 当前目录 = 新目录;
      if (是开场路径(当前目录, 工作目录, 根)) return true;
    } else if (是开场路径(当前目录, 工作目录, 根)) {
      return true;
    }
  }
  return false;
}

/** 新建的路径还不存在，老逻辑的「库路径」匹配不到，这里按命令种类兜一层。 */
function 有新建改动(命令, 工作目录, 根) {
  let 当前目录 = 工作目录;
  for (const 段 of 分段(分词(命令))) {
    const { 命令: 名, 参数 } = 找命令(段);
    if (名 === "cd") {
      const 目标 = 参数.find((项) => !项.startsWith("-"));
      const 新目录 = 目标 ? 解析路径(目标, 当前目录) : null;
      if (新目录) 当前目录 = 新目录;
      continue;
    }
    for (let 序 = 0; 序 < 段.length; 序++) {
      if (段[序] === ">" || 段[序] === ">>") {
        if (段[序 + 1] && 是开场路径(段[序 + 1], 当前目录, 根)) return true;
      }
    }
    const 普通参数 = 参数.filter(
      (项) => !项.startsWith("-") && 项 !== ">" && 项 !== ">>" && 项 !== "&" && 项 !== "&&",
    );
    const 有开场操作数 = 普通参数.some((项) => 是开场路径(项, 当前目录, 根));
    if (是开场路径(当前目录, 工作目录, 根) && 删改命令.has(名)) return true;
    if (!有开场操作数) continue;
    if (删改命令.has(名)) return true;
    if (名 === "cp" || 名 === "install" || 名 === "rsync" || 名 === "scp") {
      const 目标 = 普通参数[普通参数.length - 1];
      if (目标 && 是开场路径(目标, 当前目录, 根)) return true;
      continue;
    }
    if (名 === "mv") return true;
    if (名 === "sed" || 名 === "perl") {
      if (参数.some((项) => 项 === "-i" || 项 === "--in-place" || /^-[A-Za-z]*i/.test(项))) {
        return true;
      }
      continue;
    }
    if (名 === "find") {
      if (参数.includes("-delete") || 参数.includes("-exec")) return true;
      continue;
    }
    if (名 === "dd" && 参数.some((项) => 项.startsWith("of="))) return true;
    if (名 === "git") {
      if (参数.some((项) => ["add", "rm", "mv", "checkout", "restore", "clean", "commit", "reset", "apply", "stash"].includes(项))) {
        return true;
      }
    }
  }
  return false;
}

function 命令改开场(命令, 工作目录, 根) {
  if (!命令提到开场(命令, 工作目录, 根)) return false;
  const 基们 = 开场基们(根);
  return (
    有改动动作(命令, 基们, 工作目录) ||
    有改动意图(命令, 基们, 工作目录) ||
    有新建改动(命令, 工作目录, 根)
  );
}

function 找密钥(文本) {
  const 规则 = [
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "私钥"],
    [/sk-ant-[A-Za-z0-9_-]{10,}/, "sk-ant- 密钥"],
    [/sk-[A-Za-z0-9_-]{16,}/, "sk- 密钥"],
    [/ghp_[A-Za-z0-9]{20,}/, "GitHub 密钥"],
    [/github_pat_[A-Za-z0-9_]{20,}/, "GitHub 密钥"],
    [/AKIA[0-9A-Z]{16}/, "AWS 密钥"],
    [/xox[bp]-[A-Za-z0-9-]{10,}/, "Slack 密钥"],
    [/Bearer\s+[A-Za-z0-9._~+\/=-]{20,}/i, "Bearer token"],
  ];
  for (const [规则式, 说明] of 规则) {
    if (规则式.test(文本)) return 说明;
  }
  return null;
}

function 是往外发(命令) {
  for (const 段 of 分段(分词(命令))) {
    const { 命令: 名, 参数 } = 找命令(段);
    if (["curl", "wget", "nc", "ncat", "netcat", "ssh"].includes(名)) return true;
    if (名 === "scp") {
      if (参数.some((项) => !项.startsWith("-") && 项.includes(":"))) return true;
    }
    if (名 === "rsync") {
      if (参数.some((项) => !项.startsWith("-") && (项.includes("://") || /^[^/]+:/.test(项)))) return true;
      if (参数.includes("ssh")) return true;
    }
  }
  return false;
}

function 命中消息地址(命令, 地址们) {
  const 文本 = 小写(命令);
  return 地址们.some((地址) => {
    const 干净 = 小写(地址).trim();
    return 干净.length > 0 && 文本.includes(干净);
  });
}

function 读库配置(配置) {
  const 库 = 配置 && typeof 配置 === "object" ? 配置[库配置键] : null;
  if (!库 || typeof 库 !== "object" || Array.isArray(库)) {
    return { 路径们: [], 允许读: false };
  }
  return {
    路径们: Array.isArray(库.路径) ? 库.路径 : [],
    允许读: 库.允许读 === true,
  };
}

function 取保护开场(配置, 设置) {
  if (设置 && typeof 设置.保护开场文件夹 === "boolean") return 设置.保护开场文件夹;
  if (配置?.硬底线 && typeof 配置.硬底线.保护开场文件夹 === "boolean") {
    return 配置.硬底线.保护开场文件夹;
  }
  if (typeof 配置?.保护开场文件夹 === "boolean") return 配置.保护开场文件夹;
  return 默认设置.保护开场文件夹;
}

/** 造一个检查函数。配置里的库路径和消息平台地址都按项目根解析。 */
export function 造检查({ 配置 = {}, 根 = 算项目根(), 设置 } = {}) {
  const 保护开场 = 取保护开场(配置, 设置);
  const 库 = 读库配置(配置);
  const 允许读 = 库.允许读;
  const 库路径们 = 库.路径们
    .filter((项) => typeof 项 === "string" && 项.trim())
    .map((项) => {
      const 展开 = 展开家目录(项.trim());
      return 规整基(path.isAbsolute(展开) ? path.normalize(展开) : path.resolve(根, 展开));
    });

  const 消息地址 = (Array.isArray(配置.消息平台地址) ? 配置.消息平台地址 : 默认消息平台地址)
    .filter((项) => typeof 项 === "string" && 项.trim());

  const 不让读理由 = `${库名}库现在不让读，等主人整理好再放开。`;

  return function 检查(参数 = {}) {
    const 工具名 = String(参数.工具名 ?? 参数.工具 ?? "");
    const 原始参数 = 参数.参数 ?? 参数.工具参数;
    const 工具参数 = 原始参数 && typeof 原始参数 === "object" ? 原始参数 : {};
    const 工作目录 =
      typeof 参数.工作目录 === "string" && 参数.工作目录.trim()
        ? path.resolve(根, 参数.工作目录)
        : 根;

    const 路径 = 工具参数.path;
    const 路径在库 = typeof 路径 === "string" && 库路径们.length > 0 && 在库里(路径, 工作目录, 库路径们);

    if (工具名 !== "bash" && 路径在库) {
      if (!允许读) {
        return { 放行: false, 理由: 不让读理由 };
      }
      if (工具名 === "write" || 工具名 === "edit") {
        return { 放行: false, 理由: `这里不能改：${路径} 在 ${库名}库里，现在只让读。` };
      }
    }

    // 开场文件夹：读放行，write / edit 写进去拦下。
    if (
      保护开场 &&
      typeof 路径 === "string" &&
      (工具名 === "write" || 工具名 === "edit") &&
      是开场路径(路径, 工作目录, 根)
    ) {
      return { 放行: false, 理由: 开场理由 };
    }

    if (工具名 !== "bash") return { 放行: true };

    const 命令 = typeof 工具参数.command === "string" ? 工具参数.command : "";
    if (!命令.trim()) return { 放行: true };

    if (是彻底删除(命令)) {
      return { 放行: false, 理由: "删东西交给版本之子，进回收站；这条命令会彻底抹掉东西，先不执行。" };
    }

    if (保护开场 && 命令改开场(命令, 工作目录, 根)) {
      return { 放行: false, 理由: 开场理由 };
    }

    if (库路径们.length > 0) {
      const 碰到 = 含库路径(命令, 库路径们, 工作目录) || 命令碰到库(命令, 库路径们, 工作目录);
      if (!允许读 && 碰到) {
        return { 放行: false, 理由: 不让读理由 };
      }
      if (
        允许读 &&
        碰到 &&
        (有改动动作(命令, 库路径们, 工作目录) || 有改动意图(命令, 库路径们, 工作目录))
      ) {
        return { 放行: false, 理由: `${库名}库现在只让读，这条命令要改、删或挪里面的东西，先不执行。` };
      }
    }

    if (找密钥(命令) && 是往外发(命令)) {
      return { 放行: false, 理由: "这条命令要把密钥/登录信息发出去，先不执行。" };
    }

    if (命中消息地址(命令, 消息地址)) {
      return { 放行: false, 理由: "别直接往消息平台发，走「发消息」插件（现在是先进待发）。" };
    }

    return { 放行: true };
  };
}

export async function setup(ctx) {
  const 根 = 算项目根();
  const 配置 = ctx.配置 ?? {};
  const 设置 = {
    保护开场文件夹:
      typeof 配置?.硬底线?.保护开场文件夹 === "boolean"
        ? 配置.硬底线.保护开场文件夹
        : typeof 配置?.保护开场文件夹 === "boolean"
          ? 配置.保护开场文件夹
          : 读默认设置().保护开场文件夹 !== false,
  };
  const 检查 = 造检查({ 配置, 根, 设置 });
  ctx.注册能力("硬底线.检查", async (参数 = {}) => 检查(参数));
}
