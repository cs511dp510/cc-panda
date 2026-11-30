// 从一条 bash 命令里认出它碰到的路径。
// 做法照 插件/硬底线/index.js 的认路径写法抄了一份，但不 import 它：
// 插件之间不许互相引用代码。那边管「只读资料库」，这边管「谁能读写哪里」。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function 去引号(文本) {
  return String(文本 ?? "").replace(/^['"]|['"]$/g, "");
}

/** 粗略分词：认单引号、双引号、反斜杠，保留 >、>>、|、;、&&、|| 这些符号。 */
export function 分词(文本) {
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

export function 分段(词们) {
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

/** 跳过 sudo、env、命令前缀和 FOO=bar，找到真正在跑的命令。 */
export function 找命令(词们) {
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
      while (序 < 词们.length && (词们[序].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(词们[序]))) 序++;
      continue;
    }
    if (项 === "command" || 项 === "builtin" || 项 === "nohup" || 项 === "time") {
      序++;
      continue;
    }
    break;
  }
  return { 命令: 词们[序] ?? "", 参数: 词们.slice(序 + 1) };
}

/** 把命令里的路径写法变成绝对路径。认 ~、$HOME、相对路径。 */
export function 解析路径(文本, 工作目录) {
  let 干净 = 去引号(文本);
  if (!干净) return null;
  if (干净 === "~" || 干净 === "$HOME" || 干净 === "${HOME}") 干净 = os.homedir();
  else if (干净.startsWith("~/")) 干净 = path.join(os.homedir(), 干净.slice(2));
  else if (干净.startsWith("$HOME/")) 干净 = path.join(os.homedir(), 干净.slice(6));
  else if (干净.startsWith("${HOME}/")) 干净 = path.join(os.homedir(), 干净.slice(8));
  return path.isAbsolute(干净) ? path.normalize(干净) : path.resolve(工作目录, 干净);
}

/** 看起来像不像一个路径：带斜杠、~、点开头，或者真的存在。 */
export function 像路径(文本, 工作目录) {
  const 干净 = 去引号(文本);
  if (!干净) return false;
  if (干净 === "." || 干净 === "..") return true;
  if (干净.includes("://")) return false;
  if (/[{}$`]/.test(干净) && !/^\$(HOME|\{HOME\})\//.test(干净)) return false;
  if (/^[<>|;&]+$/.test(干净)) return false;
  if (干净.startsWith("-")) return false;
  if (/[\\/]/.test(干净) || 干净.startsWith("~") || 干净.startsWith(".")) return true;
  try {
    return fs.existsSync(path.resolve(工作目录, 干净));
  } catch {
    return false;
  }
}

function 普通参数(参数) {
  return 参数.filter(
    (项) => !项.startsWith("-") && !["<", ">", ">>", "<<", "&", "&&", "|"].includes(项),
  );
}

/**
 * 认出一条命令碰到的路径。
 * 返回 {读: [绝对路径], 写: [绝对路径]}：每个路径都要查「读」，改动动作的目标再查「写」。
 */
export function 认命令里的路径(命令, 工作目录) {
  const 读 = new Set();
  const 写 = new Set();

  function 加(集合, 文本, 当前目录) {
    const 绝对 = 解析路径(文本, 当前目录);
    if (绝对) 集合.add(绝对);
  }

  function 处理(命令文本, 起始目录) {
    let 当前目录 = 起始目录;
    for (const 段 of 分段(分词(命令文本))) {
      // 输出重定向：> 或 >> 后面的目标是写。
      for (let 序 = 0; 序 < 段.length; 序++) {
        if (段[序] === ">" || 段[序] === ">>") {
          const 目标 = 段[序 + 1];
          if (目标 && 像路径(目标, 当前目录)) {
            加(读, 目标, 当前目录);
            加(写, 目标, 当前目录);
          }
        }
      }

      const { 命令: 名, 参数 } = 找命令(段);
      if (!名) continue;

      // 套一层的 shell：bash -c "cat 个人层/x"、eval "..."。
      if (名 === "bash" || 名 === "sh" || 名 === "zsh") {
        const 位置 = 参数.indexOf("-c");
        const 里面 = 位置 >= 0 ? 参数[位置 + 1] : "";
        if (里面) 处理(里面, 当前目录);
        continue;
      }
      if (名 === "eval") {
        if (参数[0]) 处理(参数[0], 当前目录);
        continue;
      }

      const 普通 = 普通参数(参数);

      if (名 === "cd") {
        const 目标 = 普通[0];
        if (目标 && 目标 !== "-") {
          const 新目录 = 解析路径(目标, 当前目录);
          if (新目录) {
            加(读, 目标, 当前目录);
            当前目录 = 新目录;
          }
        }
        continue;
      }

      // 每个路径操作数都查读。
      for (const 项 of 普通) {
        if (像路径(项, 当前目录)) 加(读, 项, 当前目录);
      }

      if (名 === "cp" || 名 === "install" || 名 === "rsync" || 名 === "scp") {
        const 目标 = 普通[普通.length - 1];
        if (目标 && 像路径(目标, 当前目录)) {
          加(写, 目标, 当前目录);
        }
        continue;
      }

      if (名 === "mv") {
        // 挪走等于把原位置改掉，所以来源和目标都算写。
        for (const 项 of 普通) {
          if (像路径(项, 当前目录)) 加(写, 项, 当前目录);
        }
        continue;
      }

      if (名 === "sed" || 名 === "perl") {
        const 原地 = 参数.some((项) => 项 === "-i" || 项 === "--in-place" || /^-[A-Za-z]*i/.test(项));
        if (原地) {
          const 文件们 = 普通.slice(1);
          for (const 项 of 文件们) {
            if (像路径(项, 当前目录)) 加(写, 项, 当前目录);
          }
        }
        continue;
      }

      if (名 === "dd") {
        for (const 项 of 参数) {
          if (项.startsWith("of=")) 加(写, 项.slice(3), 当前目录);
        }
        continue;
      }

      if (名 === "find") {
        const 会动手 = 参数.includes("-delete") || 参数.includes("-exec");
        if (会动手) {
          for (const 项 of 普通) {
            if (像路径(项, 当前目录) && fs.existsSync(解析路径(项, 当前目录) ?? "")) {
              加(写, 项, 当前目录);
            }
          }
        }
        continue;
      }

      if (
        ["rm", "rmdir", "truncate", "touch", "mkdir", "chmod", "chown", "ln", "tee"].includes(名)
      ) {
        for (const 项 of 普通) {
          if (像路径(项, 当前目录)) 加(写, 项, 当前目录);
        }
      }
    }
  }

  处理(命令, 工作目录);
  return { 读: [...读], 写: [...写] };
}
