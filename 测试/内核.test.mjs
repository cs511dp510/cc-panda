// 内核的验收测试：空启动、坏插件跳过、事件、能力、写文件边界、卸载、端口占用。
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { 建事件总线 } from "../内核/事件.mjs";
import { 建日志 } from "../内核/日志.mjs";
import {
  写插件,
  等,
  读日志,
  装插件,
  跑启动,
  造临时根,
} from "./工具.mjs";

test("1. 空启动：--空 --退出 正常退出，小结写「装了 0 个插件」", async () => {
  const 临时 = await 造临时根();
  try {
    const 结果 = 跑启动(["--空", "--退出", "--根", 临时.根, "--配置", 临时.配置路径]);
    assert.equal(结果.status, 0, `退出码不对：${结果.status}\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /装了 0 个插件/);
  } finally {
    临时.清理();
  }
});

test("2. 四个文件缺一不可：缺哪个就跳过并写清缺哪个，好插件照常装", async () => {
  for (const 缺 of ["plugin.json", "index.js", "README.md", "selftest.js"]) {
    const 临时 = await 造临时根();
    try {
      写插件(临时.根, "好插件");
      写插件(临时.根, "坏插件", { 缺: [缺] });
      const { 注册表, 日志: _日志, 还原根 } = await 装插件({
        根: 临时.根,
        配置: 临时.配置,
      });
      try {
        assert.deepEqual(
          注册表.已装().map((项) => 项.名字),
          ["好插件"],
          `缺 ${缺} 时好插件应该照常装`,
        );
        const 跳过 = 注册表.跳过();
        assert.equal(跳过.length, 1, `缺 ${缺} 时应该只跳过坏插件`);
        assert.match(跳过[0].原因, new RegExp(缺.replace(".", "\\.")));
        const 日志行 = 读日志(临时.根);
        assert.ok(
          日志行.some((行) => 行.消息.includes(缺) && 行.消息.includes("跳过")),
          `日志里要写清缺 ${缺}`,
        );
      } finally {
        await 注册表.关全部();
        还原根();
      }
    } finally {
      临时.清理();
    }
  }
});

test("2b. 启动小结：打印装了哪些、跳过哪些及原因，坏插件不影响启动", async () => {
  const 临时 = await 造临时根();
  try {
    写插件(临时.根, "好插件");
    写插件(临时.根, "坏插件", { 缺: ["README.md"] });
    const 结果 = 跑启动(["--退出", "--根", 临时.根, "--配置", 临时.配置路径]);
    assert.equal(结果.status, 0, `启动应该照常成功：\n${结果.stdout}\n${结果.stderr}`);
    assert.match(结果.stdout, /装好的插件（1）/);
    assert.match(结果.stdout, /好插件/);
    assert.match(结果.stdout, /跳过的插件（1）/);
    assert.match(结果.stdout, /坏插件/);
    assert.match(结果.stdout, /缺 README\.md/);
    assert.match(结果.stdout, /装了 1 个插件/);
  } finally {
    临时.清理();
  }
});

const 坏插件情况 = [
  {
    名字: "plugin.json 不是合法 JSON",
    造(根) {
      写插件(根, "坏插件", { pluginJson文本: "{这不是 JSON" });
    },
    原因: /不是合法 JSON/,
  },
  {
    名字: "plugin.json 缺字段",
    造(根) {
      写插件(根, "坏插件", { pluginJson文本: JSON.stringify({ 名字: "缺字段" }) });
    },
    原因: /缺字段或字段不对/,
  },
  {
    名字: "index.js 没导出 setup",
    造(根) {
      写插件(根, "坏插件", { 入口内容: "export const 东西 = 1;\n" });
    },
    原因: /没有导出 setup/,
  },
  {
    名字: "setup 抛错",
    造(根) {
      写插件(根, "坏插件", {
        入口内容: "export function setup() { throw new Error('故意抛错'); }\n",
      });
    },
    原因: /setup 抛错/,
  },
  {
    名字: "提供的能力不在能力名表里",
    造(根) {
      写插件(根, "坏插件", { 提供: ["不存在.能力"] });
    },
    原因: /不在能力名表里/,
  },
  {
    名字: "入口文件不存在",
    造(根) {
      写插件(根, "坏插件");
      const 配置路径 = path.join(根, "插件", "坏插件", "plugin.json");
      const 信息 = JSON.parse(fs.readFileSync(配置路径, "utf8"));
      信息.入口 = "没有这个文件.js";
      fs.writeFileSync(配置路径, JSON.stringify(信息, null, 2), "utf8");
    },
    原因: /入口文件不存在/,
  },
  {
    名字: "两个插件提供同一个能力，后来的跳过",
    造(根) {
      写插件(根, "A先来", { 提供: ["发动机.开对话"] });
      写插件(根, "B后来", { 提供: ["发动机.开对话"] });
    },
    原因: /已经由/,
  },
  {
    名字: "需要的能力没人提供",
    造(根) {
      写插件(根, "坏插件", { 需要: ["发动机.关对话"] });
    },
    原因: /没人提供/,
  },
  {
    名字: "依赖的插件被跳过了",
    造(根) {
      写插件(根, "A要能力", { 需要: ["发动机.开对话"] });
      写插件(根, "B给能力", {
        提供: ["发动机.开对话"],
        入口内容: "export function setup() { throw new Error('我不行了'); }\n",
      });
    },
    原因: /没人提供（提供它的插件被跳过）/,
  },
  {
    名字: "循环依赖",
    造(根) {
      写插件(根, "A", { 需要: ["发动机.关对话"], 提供: ["发动机.开对话"] });
      写插件(根, "B", { 需要: ["发动机.开对话"], 提供: ["发动机.关对话"] });
    },
    原因: /循环依赖/,
  },
  {
    名字: "默认开 false 的不装，也不算坏",
    造(根) {
      写插件(根, "默认关", { 默认开: false });
    },
    原因: null,
  },
];

for (const 情况 of 坏插件情况) {
  test(`3. 坏插件：${情况.名字}`, async () => {
    const 临时 = await 造临时根();
    try {
      写插件(临时.根, "好插件");
      情况.造(临时.根);
      const { 注册表, 还原根 } = await 装插件({ 根: 临时.根, 配置: 临时.配置 });
      try {
        assert.ok(
          注册表.已装().some((项) => 项.名字 === "好插件"),
          "别的插件应该照常装",
        );
        if (情况.原因 === null) {
          assert.equal(注册表.跳过().length, 0, "默认关不算坏插件");
          assert.deepEqual(
            注册表.默认关().map((项) => 项.名字),
            ["默认关"],
          );
          assert.ok(!注册表.已装().some((项) => 项.名字 === "默认关"));
        } else {
          const 跳过 = 注册表.跳过();
          assert.ok(跳过.length >= 1, "坏插件应该被跳过");
          assert.ok(
            跳过.some((项) => 情况.原因.test(项.原因)),
            `跳过原因不对：${JSON.stringify(跳过)}`,
          );
        }
      } finally {
        await 注册表.关全部();
        还原根();
      }
    } finally {
      临时.清理();
    }
  });
}

test("5. 事件：没人订阅不报错；订阅方抛错不影响别人，日志有记录，数据截到 500 字", async () => {
  const 临时 = await 造临时根();
  try {
    const 日志 = 建日志({ 根: 临时.根 });
    const 总线 = 建事件总线({ 日志 });

    assert.doesNotThrow(() => 总线.发("没人订阅的事", { 甲: 1 }));

    let 收到 = 0;
    总线.订阅("测试事件", () => {
      throw new Error("同步抛错");
    });
    总线.订阅("测试事件", () => {
      收到 += 1;
    });
    总线.订阅("测试事件", async () => {
      throw new Error("异步抛错");
    });

    assert.doesNotThrow(() => 总线.发("测试事件", { 内容: "好" }));
    assert.equal(收到, 1, "别的订阅方应该照常收到");

    // 等一下让异步抛错被接住。
    await 等(() => 读日志(临时.根).filter((行) => 行.消息.includes("处理函数出错")).length >= 2, 2000, "两条订阅错误进日志");

    const 日志行 = 读日志(临时.根);
    const 错误行 = 日志行.filter((行) => 行.消息.includes("处理函数出错"));
    assert.ok(错误行.some((行) => 行.数据?.事件 === "测试事件"));
    assert.ok(错误行.some((行) => String(行.消息).includes("同步抛错")));
    assert.ok(错误行.some((行) => String(行.消息).includes("异步抛错")));

    总线.发("长数据", "字".repeat(1000));
    const 长行 = 读日志(临时.根).find((行) => 行.数据?.事件 === "长数据");
    assert.ok(长行, "长数据事件应该记日志");
    assert.ok(长行.数据.数据.endsWith("（截断）"));
    assert.ok(长行.数据.数据.length <= 520);
  } finally {
    临时.清理();
  }
});

test("6. 取不存在的能力，报错文字里带这个名字", async () => {
  const 临时 = await 造临时根();
  try {
    写插件(临时.根, "取能力", {
      提供: ["发动机.看对话"],
      入口内容: `
        export function setup(ctx) {
          ctx.注册能力("发动机.看对话", async () => {
            try {
              await ctx.取能力("没有这个能力");
              return { 错误: "居然没报错" };
            } catch (错误) {
              return { 错误: 错误.message };
            }
          });
        }
      `,
    });
    const { 注册表, 还原根 } = await 装插件({ 根: 临时.根, 配置: 临时.配置 });
    try {
      const 函数 = await 注册表.取能力("发动机.看对话");
      const 结果 = await 函数({});
      assert.match(结果.错误, /没有这个能力/);

      await assert.rejects(注册表.取能力("另一个没有的能力"), /另一个没有的能力/);
    } finally {
      await 注册表.关全部();
      还原根();
    }
  } finally {
    临时.清理();
  }
});

test("7. 写文件边界：只能写自己 data/插件/<名字>/，写别处抛错", async () => {
  const 临时 = await 造临时根();
  try {
    写插件(临时.根, "写文件", {
      入口内容: `
        export function setup(ctx) {
          ctx.写文件("data/插件/写文件/自己的.txt", "好");
          let 错误 = "";
          try {
            ctx.写文件("data/插件/别人.txt", "坏");
          } catch (问题) {
            错误 = 问题.message;
          }
          ctx.写文件("data/插件/写文件/结果.txt", 错误);
        }
      `,
    });
    const { 注册表, 还原根 } = await 装插件({ 根: 临时.根, 配置: 临时.配置 });
    try {
      const 自己的 = path.join(临时.根, "data", "插件", "写文件", "自己的.txt");
      assert.equal(fs.readFileSync(自己的, "utf8"), "好");
      const 结果 = fs.readFileSync(path.join(临时.根, "data", "插件", "写文件", "结果.txt"), "utf8");
      assert.match(结果, /只能写 data\/插件\/写文件\//);
      assert.ok(!fs.existsSync(path.join(临时.根, "data", "插件", "别人.txt")));
      assert.ok(!fs.existsSync(path.join(临时.根, "data", "别人.txt")));
    } finally {
      await 注册表.关全部();
      还原根();
    }
  } finally {
    临时.清理();
  }
});

test("8. 卸载：它的能力取不到、订阅收不到", async () => {
  const 临时 = await 造临时根();
  try {
    写插件(临时.根, "甲", {
      提供: ["发动机.开对话"],
      入口内容: `
        export function setup(ctx) {
          let 次数 = 0;
          ctx.订阅("测试.事件", () => {
            次数 += 1;
            ctx.写文件("data/插件/甲/次数.txt", String(次数));
          });
          ctx.注册能力("发动机.开对话", async () => ({ 次数 }));
        }
      `,
    });
    const { 注册表, 总线, 还原根 } = await 装插件({ 根: 临时.根, 配置: 临时.配置 });
    try {
      const 取次数 = () =>
        fs.readFileSync(path.join(临时.根, "data", "插件", "甲", "次数.txt"), "utf8");

      const 函数 = await 注册表.取能力("发动机.开对话");
      assert.deepEqual(await 函数({}), { 次数: 0 });
      总线.发("测试.事件", {});
      assert.equal(取次数(), "1");

      assert.equal(await 注册表.卸载("甲"), true);
      await assert.rejects(注册表.取能力("发动机.开对话"), /发动机.开对话/);

      总线.发("测试.事件", {});
      assert.equal(取次数(), "1", "卸载后不该再收到事件");
      assert.equal(总线.监听数("测试.事件"), 0);
    } finally {
      await 注册表.关全部();
      还原根();
    }
  } finally {
    临时.清理();
  }
});

test("16. 发动机端口被占用：报出来并非 0 退出，不自己换端口", async () => {
  const 占位 = net.createServer();
  await new Promise((解决, 拒绝) => {
    占位.once("error", 拒绝);
    占位.listen(0, "127.0.0.1", 解决);
  });
  const 端口 = 占位.address().port;
  const 临时 = await 造临时根({ 端口 });
  try {
    const 结果 = 跑启动(["--空", "--退出", "--根", 临时.根, "--配置", 临时.配置路径]);
    assert.notEqual(结果.status, 0, "端口被占时应该非 0 退出");
    assert.match(`${结果.stdout}\n${结果.stderr}`, new RegExp(String(端口)));
    assert.match(`${结果.stdout}\n${结果.stderr}`, /占用/);
  } finally {
    await new Promise((解决) => 占位.close(() => 解决()));
    临时.清理();
  }
});
