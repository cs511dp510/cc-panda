// 话题插件：板块之间私聊、开会，多人一起聊。注册能力和公共工具，接住说完了和额度用完。
import path from "node:path";
import { fileURLToPath } from "node:url";


const 本文件 = fileURLToPath(import.meta.url);
const 插件目录 = path.dirname(本文件);

/** 项目根：优先用启动时指过来的根，其次从本文件往上退两层（插件/话题 → 项目根）。 */
function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(插件目录, "..", "..");
}

export async function setup(ctx) {
  // 核心模块也带版本号导入：换插件时只给入口带版本，子模块会命中旧缓存。
  const { 建话题, 读默认设置 } = await import(
    `./核心.mjs?v=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const 根 = 算项目根();
  const 话题 = 建话题({
    根,
    基础设置: 读默认设置(插件目录),
    配置: ctx.配置 ?? {},
    取能力: (名) => ctx.取能力(名),
    发事件: (名, 数据) => ctx.发事件(名, 数据),
  });

  ctx.注册能力("话题.说", (参数) => 话题.说(参数));
  ctx.注册能力("话题.拉人", (参数) => 话题.拉人(参数));
  ctx.注册能力("话题.收口", (参数) => 话题.收口(参数));
  ctx.注册能力("话题.开会", (参数) => 话题.开会(参数));

  const 登记 = await ctx.取能力("发动机.登记工具");
  if (!登记) throw new Error("话题插件要发动机.登记工具，但发动机没装");

  await 登记({
    工具名: "说话",
    说明:
      "跟另一个板块聊天、商量、提醒时用：给板块名字就接着两人的私聊，没有就新开；也可以往话题编号里说一句。发完马上返回。要对方动手就用派单，别用这个。",
    参数格式: {
      type: "object",
      properties: {
        给谁: {
          type: "string",
          description: "选填：跟哪个板块聊（写板块名字）；跟「话题编号」二选一",
        },
        话题编号: {
          type: "string",
          description: "选填：在哪个话题里说；收到「【话题 X · 某某说】」的提示时填 X",
        },
        内容: { type: "string", description: "要说的话" },
      },
      required: ["内容"],
    },
    能力名: "话题.说",
    来源插件: "话题",
    类型: "公共",
  });

  await 登记({
    工具名: "拉人进话题",
    说明:
      "把一个板块拉进正在聊的话题，超过人数上限会被拒。只有话题里的人能拉；拉进来会自动把前面的内容补给他。开会时不能拉人。",
    参数格式: {
      type: "object",
      properties: {
        话题编号: { type: "string", description: "哪个话题，例如 话-1750000000000-0101" },
        谁: { type: "string", description: "拉哪个板块进来（板块名字）" },
      },
      required: ["话题编号", "谁"],
    },
    能力名: "话题.拉人",
    来源插件: "话题",
    类型: "公共",
  });

  await 登记({
    工具名: "收话题",
    说明:
      "把一个话题收掉：写结论、状态改成已收；托付转成派单；参与的板块各记一行决策；关掉所有分身。私聊只有开话题的人能收，开会只有主持能收。",
    参数格式: {
      type: "object",
      properties: {
        话题编号: { type: "string", description: "哪个话题" },
        结论: { type: "string", description: "谈成了什么" },
        托付: {
          type: "array",
          description: "选填：谁接着做、做什么、怎么算完",
          items: {
            type: "object",
            properties: {
              给谁: { type: "string" },
              做什么: { type: "string" },
              怎么算完: { type: "string" },
            },
            required: ["给谁", "做什么", "怎么算完"],
          },
        },
        共识: { type: "string", description: "选填：开会时大家同意的" },
        分歧: { type: "string", description: "选填：开会时还没说拢的" },
        建议: {
          type: "array",
          description: "选填：给主人的建议，最多取前三条",
          items: { type: "string" },
        },
        复盘: {
          type: "object",
          description: "选填：复盘会五样，按「复盘五样」的键填",
          additionalProperties: true,
        },
      },
      required: ["话题编号", "结论"],
    },
    能力名: "话题.收口",
    来源插件: "话题",
    类型: "公共",
  });

  await 登记({
    工具名: "开会",
    说明:
      "开一场会，马上返回话题编号，会议在后台按名单轮流发言。主持固定是设置里的主持；叫谁不写就用默认名单。用这个工具开的会都算你自己开的，一天有次数上限（设置里的『自己开的会一天最多』）；信号自动转来的不算。",
    参数格式: {
      type: "object",
      properties: {
        种类: {
          type: "string",
          enum: ["小会", "临时", "周会", "复盘会"],
          description: "开哪种会",
        },
        议题: { type: "string", description: "这次要议什么；周会不写就用周会议程" },
        叫谁: {
          type: "array",
          description: "选填：叫哪些板块，最多按设置里的人数上限；主持会自动加上",
          items: { type: "string" },
        },
      },
      required: ["种类"],
    },
    能力名: "话题.开会",
    来源插件: "话题",
    类型: "公共",
  });

  const 取消们 = [];

  取消们.push(
    ctx.订阅("对话.说完了", (数据) => {
      话题.收到说完(数据);
    }),
  );
  取消们.push(
    ctx.订阅("余额.用完", () => {
      话题.额度用完();
    }),
  );

  // 交流插件聊太久发来的小会信号。
  取消们.push(
    ctx.订阅("开会.小会", (数据 = {}) => {
      if (!话题.设置.接小会信号) return;
      const 叫谁 = [数据?.谁, 数据?.给谁].filter(
        (项) => typeof 项 === "string" && 项.trim(),
      );
      void 话题
        .开会({
          种类: "小会",
          议题: `同一件事「${数据?.同一件事 ?? "没写编号"}」商量来回太多，收口`,
          叫谁,
          谁叫的: "自动",
        })
        .catch(() => {});
    }),
  );

  // 谁都能发临时会 / 复盘会信号。
  取消们.push(
    ctx.订阅("开会.临时", (数据 = {}) => {
      if (!话题.设置.接临时会信号) return;
      const 种类 = 数据?.种类 === "复盘会" ? "复盘会" : "临时";
      const 叫谁 = Array.isArray(数据?.叫谁)
        ? 数据.叫谁
        : [数据?.谁].filter((项) => typeof 项 === "string" && 项.trim());
      void 话题
        .开会({
          种类,
          议题: 数据?.议题 ?? "",
          叫谁,
          谁叫的: "自动",
        })
        .catch(() => {});
    }),
  );

  // 自进化插件发来的公共插件改进提议。
  取消们.push(
    ctx.订阅("开会.提议", (数据 = {}) => {
      if (!话题.设置.接提议信号) return;
      const 谁 = typeof 数据?.谁 === "string" && 数据.谁.trim() ? 数据.谁 : null;
      const 叫谁 = [谁, "锤子"].filter(Boolean);
      void 话题
        .开会({
          种类: "临时",
          议题: `改进 ${数据?.插件 ?? "没写哪个插件"}：${数据?.改什么 ?? "没写"}（${数据?.为什么 ?? "没写"}）`,
          叫谁,
          谁叫的: "自动",
        })
        .catch(() => {});
    }),
  );

  // 总钟到点：主持的活里写了「周会」就开周会。
  取消们.push(
    ctx.订阅("总钟.到点", (数据 = {}) => {
      if (!话题.设置.接周会信号) return;
      if (数据?.板块 !== 话题.设置.主持) return;
      if (!/周会/.test(String(数据?.要做的事 ?? ""))) return;
      if (话题.有在开的("周会")) return;
      void 话题
        .开会({
          种类: "周会",
          议题: "",
          叫谁: 话题.设置.默认叫谁.周会,
          谁叫的: "自动",
        })
        .catch(() => {});
    }),
  );

  话题.启动定时();

  return () => {
    for (const 取消 of 取消们.splice(0)) {
      try {
        取消();
      } catch {
        // 订阅已经没了就算了。
      }
    }
    话题.清理();
  };
}
