// 插件注册表：扫插件文件夹、检查、按依赖顺序装、注册能力、卸载。
// 坏插件只跳过并写清原因，绝不让启动失败。
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const 必须文件 = ["plugin.json", "index.js", "README.md", "selftest.js"];
const 允许类型 = ["公共", "专属", "底座"];

function 读json(路径) {
  return JSON.parse(fs.readFileSync(路径, "utf8"));
}

/** 读能力名表，给内核和测试用。 */
export function 读能力名表(路径) {
  const 表 = 读json(路径);
  if (!表 || typeof 表 !== "object" || Array.isArray(表)) {
    throw new Error("能力名表得是一个 JSON 对象");
  }
  return 表;
}

function 深冻(东西) {
  if (东西 && typeof 东西 === "object") {
    for (const 值 of Object.values(东西)) 深冻(值);
    Object.freeze(东西);
  }
  return 东西;
}

function 检查字段(信息) {
  const 缺 = [];
  if (typeof 信息.名字 !== "string" || !信息.名字.trim()) 缺.push("名字");
  if (!允许类型.includes(信息.类型)) 缺.push("类型（只能是公共/专属/底座）");
  if (typeof 信息.版本 !== "string" || !信息.版本.trim()) 缺.push("版本");
  if (!Array.isArray(信息.需要) || 信息.需要.some((x) => typeof x !== "string")) 缺.push("需要");
  if (!Array.isArray(信息.提供) || 信息.提供.some((x) => typeof x !== "string")) 缺.push("提供");
  if (typeof 信息.入口 !== "string" || !信息.入口.trim()) 缺.push("入口");
  if (typeof 信息.默认开 !== "boolean") 缺.push("默认开");
  return 缺;
}

export function 建注册表({ 根, 日志, 配置 = {}, 能力名表 = {}, 插件目录 } = {}) {
  if (!根) throw new Error("注册表需要项目根");
  const 插件根 = 插件目录 ?? path.join(根, "插件");
  const 事件 = {
    订阅: null,
    发: null,
  };

  // 由事件总线注入；不注入也能工作（只是不广播）。
  let 总线 = null;
  function 接总线(新总线) {
    总线 = 新总线;
    事件.订阅 = 新总线.订阅;
    事件.发 = 新总线.发;
  }

  const 能力表 = new Map();
  const 插件表 = new Map();
  const 已装 = [];
  const 跳过 = [];
  const 默认关 = [];

  // 内核自己提供一个看状态的能力（命令行接口要用），它不属于任何插件。
  能力表.set("内核.看状态", {
    插件: "内核",
    函数: async () => ({
      插件: 已装.map((项) => ({ 名字: 项.信息.名字, 类型: 项.信息.类型, 版本: 项.信息.版本 })),
      能力: [...能力表.keys()].sort(),
    }),
  });

  function 记跳过(目录, 原因) {
    跳过.push({ 目录, 原因 });
    日志?.写("跳过", `插件「${目录}」被跳过：${原因}`, { 目录, 原因 });
  }

  function 扫一遍() {
    if (!fs.existsSync(插件根)) return [];
    return fs
      .readdirSync(插件根, { withFileTypes: true })
      .filter((项) => 项.isDirectory())
      .map((项) => 项.name)
      .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
  }

  /** 只做静态检查，不装。返回留下来的候选。 */
  function 检查候选() {
    const 候选 = [];
    const 见过的名字 = new Set();

    for (const 文件夹 of 扫一遍()) {
      const 目录 = path.join(插件根, 文件夹);
      const 缺文件 = 必须文件.filter((名) => !fs.existsSync(path.join(目录, 名)));
      if (缺文件.length > 0) {
        记跳过(文件夹, `缺 ${缺文件.join("、")}`);
        continue;
      }

      let 信息;
      try {
        信息 = 读json(path.join(目录, "plugin.json"));
      } catch (错误) {
        记跳过(文件夹, `plugin.json 不是合法 JSON：${错误.message}`);
        continue;
      }

      if (!信息 || typeof 信息 !== "object" || Array.isArray(信息)) {
        记跳过(文件夹, "plugin.json 得是一个 JSON 对象");
        continue;
      }

      const 缺字段 = 检查字段(信息);
      if (缺字段.length > 0) {
        记跳过(文件夹, `plugin.json 缺字段或字段不对：${缺字段.join("、")}`);
        continue;
      }

      if (见过的名字.has(信息.名字)) {
        记跳过(文件夹, `插件名字「${信息.名字}」跟前面的重了`);
        continue;
      }
      见过的名字.add(信息.名字);

      if (!fs.existsSync(path.join(目录, 信息.入口))) {
        记跳过(文件夹, `入口文件不存在：${信息.入口}`);
        continue;
      }

      const 不认识的能力 = 信息.提供.filter((名) => !Object.hasOwn(能力名表, 名));
      if (不认识的能力.length > 0) {
        记跳过(文件夹, `提供的能力不在能力名表里：${不认识的能力.join("、")}`);
        continue;
      }

      if (信息.默认开 === false) {
        默认关.push({ 目录: 文件夹, 信息 });
        continue;
      }

      候选.push({ 目录: 文件夹, 位置: 目录, 信息 });
    }

    return 候选;
  }

  /** 同一个能力只能有一个提供者，后来的跳过。 */
  function 去掉重复提供(候选) {
    const 提供者 = new Map();
    const 留下 = [];
    for (const 项 of 候选) {
      let 冲突 = null;
      for (const 名 of 项.信息.提供) {
        if (提供者.has(名)) {
          冲突 = `能力「${名}」已经由「${提供者.get(名)}」提供，后来的跳过`;
          break;
        }
      }
      if (冲突) {
        记跳过(项.目录, 冲突);
        continue;
      }
      for (const 名 of 项.信息.提供) 提供者.set(名, 项.信息.名字);
      留下.push(项);
    }
    return 留下;
  }

  function 依赖谁(项, 按能力找) {
    const 结果 = new Set();
    for (const 名 of 项.信息.需要) {
      const 提供者 = 按能力找.get(名);
      if (提供者) 结果.add(提供者.信息.名字);
    }
    return 结果;
  }

  /** 依赖没人提供就跳过；一直跳，直到不再变。 */
  function 去掉缺依赖(候选) {
    let 变了 = true;
    while (变了) {
      变了 = false;
      for (let 序 = 候选.length - 1; 序 >= 0; 序--) {
        const 项 = 候选[序];
        // 内核自带的能力（例如「内核.看状态」）不算没人提供。
        const 缺 = 项.信息.需要.filter((名) => !能力表.has(名) && !能力提供者(候选, 名));
        if (缺.length > 0) {
          记跳过(项.目录, `需要的「${缺.join("、")}」没人提供`);
          候选.splice(序, 1);
          变了 = true;
        }
      }
    }
    return 候选;
  }

  function 能力提供者(候选, 能力名) {
    return 候选.find((项) => 项.信息.提供.includes(能力名));
  }

  /** 找循环依赖。返回每一组循环里插件的名字。 */
  function 找循环(候选) {
    const 按名字 = new Map(候选.map((项) => [项.信息.名字, 项]));
    const 按能力 = new Map();
    for (const 项 of 候选) for (const 名 of 项.信息.提供) 按能力.set(名, 项);

    const 白 = 0;
    const 灰 = 1;
    const 黑 = 2;
    const 颜色 = new Map(候选.map((项) => [项.信息.名字, 白]));
    const 栈 = [];
    const 环 = [];

    function 走(名字) {
      颜色.set(名字, 灰);
      栈.push(名字);
      const 项 = 按名字.get(名字);
      for (const 需要 of 项.信息.需要) {
        const 对方 = 按能力.get(需要);
        if (!对方) continue;
        const 对方名 = 对方.信息.名字;
        if (颜色.get(对方名) === 灰) {
          const 起点 = 栈.indexOf(对方名);
          环.push([...栈.slice(起点), 对方名]);
        } else if (颜色.get(对方名) === 白) {
          走(对方名);
        }
      }
      栈.pop();
      颜色.set(名字, 黑);
    }

    for (const 项 of 候选) if (颜色.get(项.信息.名字) === 白) 走(项.信息.名字);
    return 环;
  }

  function 去掉循环(候选) {
    const 环 = 找循环(候选);
    if (环.length === 0) return 候选;
    const 要跳过 = new Set(环.flat());
    const 留下 = [];
    for (const 项 of 候选) {
      if (要跳过.has(项.信息.名字)) {
        const 自己那一环 = 环.find((组) => 组.includes(项.信息.名字));
        记跳过(项.目录, `循环依赖：${自己那一环.join(" → ")}`);
      } else {
        留下.push(项);
      }
    }
    return 留下;
  }

  /** 按依赖排顺序：被需要的先装。 */
  function 排顺序(候选) {
    const 按名字 = new Map(候选.map((项) => [项.信息.名字, 项]));
    const 按能力 = new Map();
    for (const 项 of 候选) for (const 名 of 项.信息.提供) 按能力.set(名, 项);

    const 依赖 = new Map();
    for (const 项 of 候选) {
      依赖.set(项.信息.名字, 依赖谁(项, 按能力));
    }

    const 结果 = [];
    const 剩下 = new Set(按名字.keys());
    while (剩下.size > 0) {
      const 能装的 = [...剩下]
        .filter((名) => [...依赖.get(名)].every((靠山) => !剩下.has(靠山)))
        .sort((甲, 乙) => 甲.localeCompare(乙, "zh"));
      if (能装的.length === 0) {
        // 理论上到不了这里（循环已经去掉），保底别死循环。
        for (const 名 of 剩下) 记跳过(按名字.get(名).目录, "依赖排不出顺序");
        break;
      }
      for (const 名 of 能装的) {
        结果.push(按名字.get(名));
        剩下.delete(名);
      }
    }
    return 结果;
  }

  let 装序号 = 0;

  /** import 时带一个每次都不同的版本号，绕过 Node 的模块缓存，热加载才拿得到新代码。 */
  function 新import地址(文件) {
    装序号 += 1;
    const 随机 = Math.random().toString(36).slice(2, 8);
    return `${pathToFileURL(文件).href}?v=${Date.now()}-${装序号}-${随机}`;
  }

  /**
   * 包一层能力：调用出错时广播「内核.能力出错」，再把原错误抛回去。
   * 自进化插件靠这个事件数连续出错次数；没人订阅也不影响调用。
   */
  function 包能力(名, 插件名, 函数) {
    return async (...参数) => {
      try {
        return await 函数(...参数);
      } catch (错误) {
        const 消息 = 错误?.message ?? String(错误);
        try {
          总线?.发("内核.能力出错", { 插件: 插件名, 能力: 名, 错误: 消息 }, "内核");
        } catch {
          // 记事件失败不能盖住原来的错。
        }
        throw 错误;
      }
    };
  }

  function 造ctx(项) {
    const 自己 = 项.信息.名字;
    const 自己的订阅 = [];
    const 自己的能力 = new Set();

    const 允许写 = path.join(根, "data", "插件", 自己);

    function 相对路径(相对) {
      if (typeof 相对 !== "string" || !相对.trim()) throw new Error("路径得是一个非空字符串");
      if (path.isAbsolute(相对)) throw new Error(`只能写项目里的相对路径，不能写绝对路径：${相对}`);
      return 相对;
    }

    function 在根里(目标) {
      return 目标 === 根 || 目标.startsWith(根 + path.sep);
    }

    const ctx = {
      插件名: 自己,
      读文件(相对) {
        相对路径(相对);
        const 目标 = path.resolve(根, 相对);
        if (!在根里(目标)) throw new Error(`不许读到项目外面去：${相对}`);
        return fs.readFileSync(目标, "utf8");
      },
      写文件(相对, 内容) {
        相对路径(相对);
        const 目标 = path.resolve(根, 相对);
        if (!(目标 === 允许写 || 目标.startsWith(允许写 + path.sep))) {
          throw new Error(`插件「${自己}」只能写 data/插件/${自己}/ 下面，不能写：${相对}`);
        }
        fs.mkdirSync(path.dirname(目标), { recursive: true });
        fs.writeFileSync(目标, 内容, "utf8");
      },
      发事件(名, 数据) {
        if (!总线) throw new Error("事件总线还没接上");
        总线.发(名, 数据, 自己);
      },
      订阅(名, 处理函数) {
        if (!总线) throw new Error("事件总线还没接上");
        const 取消 = 总线.订阅(名, 处理函数);
        自己的订阅.push(取消);
        return () => {
          const 位置 = 自己的订阅.indexOf(取消);
          if (位置 >= 0) 自己的订阅.splice(位置, 1);
          取消();
        };
      },
      注册能力(名, 函数) {
        if (!项.信息.提供.includes(名)) {
          throw new Error(`能力「${名}」不在插件「${自己}」的「提供」里，不许注册`);
        }
        if (!Object.hasOwn(能力名表, 名)) {
          throw new Error(`能力「${名}」不在能力名表里，不许注册`);
        }
        if (能力表.has(名)) {
          throw new Error(`能力「${名}」已经有人提供了`);
        }
        if (typeof 函数 !== "function") throw new Error(`能力「${名}」得是一个函数`);
        能力表.set(名, { 插件: 自己, 函数: 包能力(名, 自己, 函数) });
        自己的能力.add(名);
      },
      async 取能力(名) {
        if (!能力表.has(名)) {
          throw new Error(`找不到能力：${名}`);
        }
        return async (...参数) => {
          const 当前 = 能力表.get(名);
          if (!当前) throw new Error(`找不到能力：${名}`);
          return 当前.函数(...参数);
        };
      },
      配置: 深冻(structuredClone(配置)),
    };

    return {
      ctx,
      清理登记() {
        for (const 名 of 自己的能力) 能力表.delete(名);
        自己的能力.clear();
        for (const 取消 of 自己的订阅.splice(0)) 取消();
      },
    };
  }

  /** 把「插件文件夹」参数变成真实目录：绝对路径照用，相对路径先找 插件/，再找项目根。 */
  function 取插件位置(文件夹) {
    if (typeof 文件夹 !== "string" || !文件夹.trim()) {
      return { 错误: "要写明插件文件夹" };
    }
    const 输入 = 文件夹.trim();
    let 位置;
    if (path.isAbsolute(输入)) {
      位置 = path.normalize(输入);
    } else {
      const 在插件根 = path.join(插件根, 输入);
      位置 = fs.existsSync(在插件根) ? 在插件根 : path.resolve(根, 输入);
    }

    let 状态;
    try {
      状态 = fs.statSync(位置);
    } catch {
      return { 错误: `找不到插件文件夹：${输入}` };
    }
    if (!状态.isDirectory()) return { 错误: `插件不是一个文件夹：${输入}` };
    return { 位置 };
  }

  /** 只读一个插件文件夹并做静态检查；不装、不碰全局表。 */
  function 读一个插件信息(位置) {
    const 缺文件 = 必须文件.filter((名) => !fs.existsSync(path.join(位置, 名)));
    if (缺文件.length > 0) return { 错误: `缺 ${缺文件.join("、")}` };

    let 信息;
    try {
      信息 = 读json(path.join(位置, "plugin.json"));
    } catch (错误) {
      return { 错误: `plugin.json 不是合法 JSON：${错误.message}` };
    }
    if (!信息 || typeof 信息 !== "object" || Array.isArray(信息)) {
      return { 错误: "plugin.json 得是一个 JSON 对象" };
    }

    const 缺字段 = 检查字段(信息);
    if (缺字段.length > 0) {
      return { 错误: `plugin.json 缺字段或字段不对：${缺字段.join("、")}` };
    }
    if (!fs.existsSync(path.join(位置, 信息.入口))) {
      return { 错误: `入口文件不存在：${信息.入口}` };
    }

    const 不认识 = 信息.提供.filter((名) => !Object.hasOwn(能力名表, 名));
    if (不认识.length > 0) {
      return { 错误: `提供的能力不在能力名表里：${不认识.join("、")}` };
    }
    return { 信息 };
  }

  /**
   * 热装 / 热换前的检查。换谁 为 null 表示新装；否则表示要换掉这个名字的旧版。
   * 返回 {通过: true, 信息} 或 {通过: false, 原因}。
   */
  function 检查可装(位置, { 换谁 = null } = {}) {
    const 读结果 = 读一个插件信息(位置);
    if (读结果.错误) return { 通过: false, 原因: 读结果.错误 };
    const 信息 = 读结果.信息;
    const 名字 = 信息.名字;

    if (换谁 === null) {
      if (插件表.has(名字)) {
        return { 通过: false, 原因: `插件「${名字}」已经装了，要换请用 内核.换插件` };
      }
    } else if (名字 !== 换谁) {
      return { 通过: false, 原因: `新插件的名字是「${名字}」，跟要换的「${换谁}」不一样` };
    }

    for (const 名 of 信息.提供) {
      const 现在 = 能力表.get(名);
      if (现在 && (换谁 === null || 现在.插件 !== 换谁)) {
        return { 通过: false, 原因: `能力「${名}」已经由「${现在.插件}」提供` };
      }
    }

    for (const 名 of 信息.需要) {
      const 现在 = 能力表.get(名);
      const 自己能给 = 信息.提供.includes(名);
      if (!现在 && !自己能给) {
        return { 通过: false, 原因: `需要的「${名}」没人提供` };
      }
      if (现在 && 换谁 !== null && 现在.插件 === 换谁 && !自己能给) {
        return {
          通过: false,
          原因: `需要的「${名}」现在由旧版「${换谁}」提供，换掉以后就没人提供了`,
        };
      }
    }

    return { 通过: true, 信息 };
  }

  /**
   * 换插件时给新版用的临时 ctx：能力和订阅先记着，等新版 setup 全部成功、
   * 旧版卸掉以后才真正换上；任何一步失败都不动旧版。
   */
  function 造临时ctx(项) {
    const 自己 = 项.信息.名字;
    const 待注册 = new Map();
    const 待订阅 = [];
    const 订阅取消们 = [];

    const 允许写 = path.join(根, "data", "插件", 自己);

    function 相对路径(相对) {
      if (typeof 相对 !== "string" || !相对.trim()) throw new Error("路径得是一个非空字符串");
      if (path.isAbsolute(相对)) throw new Error(`只能写项目里的相对路径，不能写绝对路径：${相对}`);
      return 相对;
    }

    const ctx = {
      插件名: 自己,
      读文件(相对) {
        相对路径(相对);
        const 目标 = path.resolve(根, 相对);
        if (!(目标 === 根 || 目标.startsWith(根 + path.sep))) {
          throw new Error(`不许读到项目外面去：${相对}`);
        }
        return fs.readFileSync(目标, "utf8");
      },
      写文件(相对, 内容) {
        相对路径(相对);
        const 目标 = path.resolve(根, 相对);
        if (!(目标 === 允许写 || 目标.startsWith(允许写 + path.sep))) {
          throw new Error(`插件「${自己}」只能写 data/插件/${自己}/ 下面，不能写：${相对}`);
        }
        fs.mkdirSync(path.dirname(目标), { recursive: true });
        fs.writeFileSync(目标, 内容, "utf8");
      },
      发事件(名, 数据) {
        if (!总线) throw new Error("事件总线还没接上");
        总线.发(名, 数据, 自己);
      },
      订阅(名, 处理函数) {
        if (typeof 处理函数 !== "function") throw new Error(`订阅「${名}」要传一个函数`);
        const 记录 = { 名, 处理函数, 取消: null };
        待订阅.push(记录);
        return () => {
          const 位置 = 待订阅.indexOf(记录);
          if (位置 >= 0) 待订阅.splice(位置, 1);
          try {
            记录.取消?.();
          } catch {
            // 取消订阅失败不影响换插件。
          }
        };
      },
      注册能力(名, 函数) {
        if (!项.信息.提供.includes(名)) {
          throw new Error(`能力「${名}」不在插件「${自己}」的「提供」里，不许注册`);
        }
        if (!Object.hasOwn(能力名表, 名)) {
          throw new Error(`能力「${名}」不在能力名表里，不许注册`);
        }
        const 现在 = 能力表.get(名);
        if (现在 && 现在.插件 !== 自己) {
          throw new Error(`能力「${名}」已经由「${现在.插件}」提供`);
        }
        if (待注册.has(名)) throw new Error(`能力「${名}」在同一个插件里注册了两次`);
        if (typeof 函数 !== "function") throw new Error(`能力「${名}」得是一个函数`);
        待注册.set(名, 函数);
      },
      async 取能力(名) {
        return async (...参数) => {
          if (待注册.has(名)) return 待注册.get(名)(...参数);
          const 当前 = 能力表.get(名);
          if (!当前) throw new Error(`找不到能力：${名}`);
          return 当前.函数(...参数);
        };
      },
      配置: 深冻(structuredClone(配置)),
    };

    function 提交() {
      for (const [名, 函数] of 待注册) {
        能力表.set(名, { 插件: 自己, 函数: 包能力(名, 自己, 函数) });
      }
      for (const 记录 of 待订阅) {
        记录.取消 = 总线.订阅(记录.名, 记录.处理函数);
        订阅取消们.push(记录.取消);
      }
      待订阅.length = 0;
    }

    function 清理() {
      待订阅.length = 0;
      待注册.clear();
    }

    function 清理登记() {
      for (const 名 of 待注册.keys()) {
        const 当前 = 能力表.get(名);
        if (当前?.插件 === 自己) 能力表.delete(名);
      }
      待注册.clear();
      for (const 取消 of 订阅取消们.splice(0)) {
        try {
          取消();
        } catch {
          // 取消订阅失败不影响卸载。
        }
      }
    }

    return { ctx, 待注册, 待订阅, 提交, 清理, 清理登记 };
  }

  async function 装一个项(项) {
    // 依赖的插件可能刚刚装失败，再查一遍。
    const 缺 = 项.信息.需要.filter((名) => !能力表.has(名) && !项.信息.提供.includes(名));
    if (缺.length > 0) {
      const 原因 = `需要的「${缺.join("、")}」没人提供（提供它的插件被跳过）`;
      记跳过(项.目录, 原因);
      return { 成功: false, 原因 };
    }

    const { ctx, 清理登记 } = 造ctx(项);
    let 模块;
    try {
      模块 = await import(新import地址(path.join(项.位置, 项.信息.入口)));
    } catch (错误) {
      const 原因 = `入口文件加载失败：${错误.message}`;
      记跳过(项.目录, 原因);
      return { 成功: false, 原因 };
    }

    const setup = 模块.default ?? 模块.setup;
    if (typeof setup !== "function") {
      const 原因 = "入口文件没有导出 setup";
      记跳过(项.目录, 原因);
      return { 成功: false, 原因 };
    }

    let 清理函数;
    try {
      清理函数 = await setup(ctx);
    } catch (错误) {
      清理登记();
      const 原因 = `setup 抛错：${错误?.message ?? String(错误)}`;
      记跳过(项.目录, 原因);
      return { 成功: false, 原因 };
    }

    const 记录 = {
      信息: 项.信息,
      目录: 项.位置,
      清理函数: typeof 清理函数 === "function" ? 清理函数 : null,
      清理登记,
    };
    插件表.set(项.信息.名字, 记录);
    已装.push(记录);
    日志?.写("装好", `插件「${项.信息.名字}」装好了`, { 目录: 项.目录, 提供: 项.信息.提供 });
    return { 成功: true };
  }

  /** 热装一个新插件。检查跟启动时一样，但 import 带版本号，旧模块缓存不影响。 */
  async function 装一个(文件夹) {
    const 位置结果 = 取插件位置(文件夹);
    if (位置结果.错误) {
      日志?.写("装插件", `装「${文件夹}」没装成：${位置结果.错误}`, { 文件夹 });
      return { 装好了: false, 原因: 位置结果.错误 };
    }

    const 检查 = 检查可装(位置结果.位置);
    if (!检查.通过) {
      日志?.写("装插件", `装「${文件夹}」没装成：${检查.原因}`, { 文件夹 });
      return { 装好了: false, 原因: 检查.原因 };
    }

    const 项 = {
      目录: path.basename(位置结果.位置),
      位置: 位置结果.位置,
      信息: 检查.信息,
    };
    const 结果 = await 装一个项(项);
    if (!结果.成功) return { 装好了: false, 名字: 项.信息.名字, 原因: 结果.原因 };
    return {
      装好了: true,
      名字: 项.信息.名字,
      版本: 项.信息.版本,
      提供: [...项.信息.提供],
    };
  }

  /**
   * 内核能力：换掉一个已装插件的版本。
   * 新版先在一边用临时 ctx 装好；任何一步失败，旧版照常在，返回失败原因。
   */
  async function 换一个(名字, 新文件夹) {
    const 旧记录 = 插件表.get(名字);
    if (!旧记录) {
      return { 换好了: false, 原因: `没有装「${名字}」，新插件请用 内核.装插件` };
    }

    const 位置结果 = 取插件位置(新文件夹);
    if (位置结果.错误) {
      日志?.写("换插件", `换「${名字}」没换成：${位置结果.错误}`, { 新文件夹 });
      return { 换好了: false, 原因: 位置结果.错误 };
    }

    const 检查 = 检查可装(位置结果.位置, { 换谁: 名字 });
    if (!检查.通过) {
      日志?.写("换插件", `换「${名字}」没换成：${检查.原因}`, { 新文件夹 });
      return { 换好了: false, 原因: 检查.原因 };
    }

    const 项 = {
      目录: path.basename(位置结果.位置),
      位置: 位置结果.位置,
      信息: 检查.信息,
    };
    const 临时 = 造临时ctx(项);

    let 模块;
    try {
      模块 = await import(新import地址(path.join(项.位置, 项.信息.入口)));
    } catch (错误) {
      临时.清理();
      const 原因 = `入口文件加载失败：${错误.message}`;
      日志?.写("换插件", `换「${名字}」没换成：${原因}`, { 新文件夹 });
      return { 换好了: false, 原因 };
    }

    const setup = 模块.default ?? 模块.setup;
    if (typeof setup !== "function") {
      临时.清理();
      const 原因 = "入口文件没有导出 setup";
      日志?.写("换插件", `换「${名字}」没换成：${原因}`, { 新文件夹 });
      return { 换好了: false, 原因 };
    }

    let 清理函数;
    try {
      清理函数 = await setup(临时.ctx);
    } catch (错误) {
      临时.清理();
      const 原因 = `新版 setup 抛错：${错误?.message ?? String(错误)}`;
      日志?.写("换插件", `换「${名字}」没换成：${原因}`, { 新文件夹 });
      return { 换好了: false, 原因 };
    }

    // 订阅处理函数得是函数；这个检查过了，换上去时就不会半路失败。
    if (临时.待订阅.some((记录) => typeof 记录.处理函数 !== "function")) {
      临时.清理();
      const 原因 = "新版订阅的处理函数不是函数";
      日志?.写("换插件", `换「${名字}」没换成：${原因}`, { 新文件夹 });
      return { 换好了: false, 原因 };
    }

    try {
      旧记录.清理函数?.();
    } catch (错误) {
      日志?.写("错误", `插件「${名字}」旧版的清理函数出错：${错误?.message ?? String(错误)}`);
    }
    旧记录.清理登记();

    try {
      临时.提交();
    } catch (错误) {
      // 到这一步还失败，说明事件总线有问题；旧版已经被卸了，只能报清楚。
      const 原因 = `换上时出错：${错误?.message ?? String(错误)}`;
      日志?.写("错误", `换「${名字}」时出错：${原因}`, { 新文件夹 });
      return { 换好了: false, 原因 };
    }

    const 新记录 = {
      信息: 项.信息,
      目录: 项.位置,
      清理函数: typeof 清理函数 === "function" ? 清理函数 : null,
      清理登记: 临时.清理登记,
    };
    插件表.set(名字, 新记录);
    const 位置 = 已装.indexOf(旧记录);
    if (位置 >= 0) 已装[位置] = 新记录;
    else 已装.push(新记录);

    日志?.写("换好", `插件「${名字}」换成 ${项.信息.版本} 了`, {
      目录: 项.目录,
      旧版本: 旧记录.信息.版本,
      新版本: 项.信息.版本,
      提供: 项.信息.提供,
    });
    return {
      换好了: true,
      名字,
      旧版本: 旧记录.信息.版本,
      新版本: 项.信息.版本,
      提供: [...项.信息.提供],
    };
  }

  async function 装载全部() {
    let 候选 = 检查候选();
    候选 = 去掉重复提供(候选);
    候选 = 去掉缺依赖(候选);
    候选 = 去掉循环(候选);
    // 去掉循环后可能又出现缺依赖，再清一遍。
    候选 = 去掉缺依赖(候选);
    候选 = 排顺序(候选);

    for (const 项 of 候选) await 装一个项(项);
    return { 已装, 跳过, 默认关 };
  }

  async function 取能力(名) {
    if (!能力表.has(名)) throw new Error(`找不到能力：${名}`);
    return async (...参数) => {
      const 当前 = 能力表.get(名);
      if (!当前) throw new Error(`找不到能力：${名}`);
      return 当前.函数(...参数);
    };
  }

  async function 卸载(名字) {
    const 记录 = 插件表.get(名字);
    if (!记录) {
      日志?.写("卸载", `卸载「${名字}」时没找到这个插件`);
      return false;
    }
    try {
      记录.清理函数?.();
    } catch (错误) {
      日志?.写("错误", `插件「${名字}」的清理函数出错：${错误?.message ?? String(错误)}`);
    }
    记录.清理登记();
    插件表.delete(名字);
    const 位置 = 已装.indexOf(记录);
    if (位置 >= 0) 已装.splice(位置, 1);
    日志?.写("卸载", `插件「${名字}」卸载了`);
    return true;
  }

  async function 关全部() {
    for (const 记录 of [...已装].reverse()) {
      await 卸载(记录.信息.名字);
    }
  }

  // 内核自己的三个热加载能力，不属于任何插件；插件按能力名直接取。
  能力表.set("内核.装插件", {
    插件: "内核",
    函数: async (参数 = {}) => 装一个(参数.文件夹 ?? 参数.目录),
  });
  能力表.set("内核.换插件", {
    插件: "内核",
    函数: async (参数 = {}) => 换一个(参数.名字, 参数.文件夹 ?? 参数.目录),
  });
  能力表.set("内核.卸插件", {
    插件: "内核",
    函数: async (参数 = {}) => {
      const 名字 = typeof 参数.名字 === "string" ? 参数.名字.trim() : "";
      if (!名字) return { 卸了: false, 原因: "要写明插件名字" };
      const 成功 = await 卸载(名字);
      return 成功 ? { 卸了: true, 名字 } : { 卸了: false, 名字, 原因: `没有装「${名字}」` };
    },
  });

  return {
    根,
    接总线,
    装载全部,
    取能力,
    卸载,
    装一个,
    热装一个: 装一个,
    换一个,
    关全部,
    能力表,
    能力名: () => [...能力表.keys()].sort(),
    已装: () => 已装.map((项) => ({ ...项.信息 })),
    跳过: () => [...跳过],
    默认关: () => 默认关.map((项) => ({ ...项.信息 })),
  };
}
