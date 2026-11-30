// 内核热加载：装一个、换一个、卸一个；能力出错事件；旧版失败时旧版照常能用。
// 全部用临时目录里的假插件，不碰项目里的 data/。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 写插件, 等, 装插件, 造临时根 } from "./工具.mjs";

function 读文件(根, 相对) {
  return fs.readFileSync(path.join(根, 相对), "utf8");
}

test("1. 内核.装插件：检查四件套、能力名表、重名；装上后能取能卸；能力出错会广播", async () => {
  const 临时 = await 造临时根();
  try {
    const 能力名表 = {
      "测试.值": {},
      "测试.报错": {},
      "内核.看状态": {},
    };
    const 装好 = await 装插件({
      根: 临时.根,
      配置: 临时.配置,
      能力名表,
    });
    try {
      const 新插件根 = path.join(临时.根, "待装");
      const 目录 = 写插件(新插件根, "来源", {
        名字: "来源",
        类型: "公共",
        提供: ["测试.值", "测试.报错"],
        入口内容: `
          export function setup(ctx) {
            ctx.注册能力("测试.值", async () => "一版");
            ctx.注册能力("测试.报错", async () => { throw new Error("故意报错"); });
          }
        `,
      });

      const 出错们 = [];
      const 取消 = 装好.总线.订阅("内核.能力出错", (数据) => 出错们.push(数据));
      try {
        const 装 = await 装好.注册表.取能力("内核.装插件");
        const 结果 = await 装({ 文件夹: 目录 });
        assert.equal(结果.装好了, true, `应该装上：${JSON.stringify(结果)}`);
        assert.equal(结果.名字, "来源");
        assert.deepEqual(结果.提供.sort(), ["测试.报错", "测试.值"].sort());

        const 取值 = await 装好.注册表.取能力("测试.值");
        assert.equal(await 取值(), "一版");
        assert.ok(装好.注册表.已装().some((项) => 项.名字 === "来源"));

        const 报错 = await 装好.注册表.取能力("测试.报错");
        await assert.rejects(报错(), /故意报错/);
        await 等(() => 出错们.length >= 1, 2000, "等能力出错事件");
        assert.deepEqual(出错们[0], {
          插件: "来源",
          能力: "测试.报错",
          错误: "故意报错",
        });

        // 已经装了，再装一次要拒绝，不能悄悄换掉。
        const 重复 = await 装({ 文件夹: 目录 });
        assert.equal(重复.装好了, false);
        assert.match(重复.原因, /已经装了/);

        // 缺四件套、能力名表里没有的能力，都要拒绝。
        const 缺自检 = 写插件(path.join(临时.根, "缺自检"), "残缺", {
          名字: "残缺",
          类型: "专属",
          缺: ["selftest.js"],
        });
        const 缺结果 = await 装({ 文件夹: 缺自检 });
        assert.equal(缺结果.装好了, false);
        assert.match(缺结果.原因, /selftest\.js/);

        const 不认识 = 写插件(path.join(临时.根, "不认识"), "乱写", {
          名字: "乱写",
          类型: "专属",
          提供: ["没有.这个能力"],
        });
        const 不认识结果 = await 装({ 文件夹: 不认识 });
        assert.equal(不认识结果.装好了, false);
        assert.match(不认识结果.原因, /能力名表/);

        const 卸 = await 装好.注册表.取能力("内核.卸插件");
        assert.deepEqual(await 卸({ 名字: "来源" }), { 卸了: true, 名字: "来源" });
        await assert.rejects(装好.注册表.取能力("测试.值"), /测试\.值/);
        assert.ok(!装好.注册表.已装().some((项) => 项.名字 === "来源"));
        assert.equal((await 卸({ 名字: "来源" })).卸了, false);
      } finally {
        取消();
      }
    } finally {
      await 装好.注册表.关全部();
      装好.还原根();
    }
  } finally {
    临时.清理();
  }
});

test("2. 内核.换插件：新版成功才换；老插件缓存的能力函数每次现取；新版失败旧版照常", async () => {
  const 临时 = await 造临时根();
  try {
    const 能力名表 = {
      "测试.值": {},
      "测试.读": {},
      "内核.看状态": {},
    };
    写插件(临时.根, "来源", {
      名字: "来源",
      类型: "公共",
      提供: ["测试.值"],
      入口内容: `
        export function setup(ctx) {
          let 次数 = 0;
          ctx.订阅("测试.事件", () => {
            次数 += 1;
            ctx.写文件("data/插件/来源/旧订阅.txt", String(次数));
          });
          ctx.注册能力("测试.值", async () => ({ 版本: "一", 次数 }));
        }
      `,
    });
    写插件(临时.根, "用的人", {
      名字: "用的人",
      类型: "公共",
      需要: ["测试.值"],
      提供: ["测试.读"],
      入口内容: `
        export async function setup(ctx) {
          const 取 = await ctx.取能力("测试.值");
          ctx.注册能力("测试.读", async () => 取());
        }
      `,
    });

    const 装好 = await 装插件({
      根: 临时.根,
      配置: 临时.配置,
      能力名表,
    });
    try {
      const 读 = await 装好.注册表.取能力("测试.读");
      assert.equal((await 读()).版本, "一");

      装好.总线.发("测试.事件", {});
      assert.equal(读文件(临时.根, "data/插件/来源/旧订阅.txt"), "1");
      assert.equal((await 读()).次数, 1);

      // 新版：返回值变了，订阅也换成新的。
      const 新版目录 = 写插件(path.join(临时.根, "新版"), "来源", {
        名字: "来源",
        类型: "公共",
        版本: "0.2.0",
        提供: ["测试.值"],
        入口内容: `
          export function setup(ctx) {
            let 次数 = 0;
            ctx.订阅("测试.事件", () => {
              次数 += 1;
              ctx.写文件("data/插件/来源/新订阅.txt", String(次数));
            });
            ctx.注册能力("测试.值", async () => ({ 版本: "二", 次数 }));
          }
        `,
      });

      const 换 = await 装好.注册表.取能力("内核.换插件");
      const 换结果 = await 换({ 名字: "来源", 文件夹: 新版目录 });
      assert.equal(换结果.换好了, true, `应该换成：${JSON.stringify(换结果)}`);
      assert.equal(换结果.旧版本, "0.1.0");
      assert.equal(换结果.新版本, "0.2.0");

      // 用的人手里是启动时拿到的包装函数，应该自动用上新版。
      assert.equal((await 读()).版本, "二");

      装好.总线.发("测试.事件", {});
      assert.equal(读文件(临时.根, "data/插件/来源/旧订阅.txt"), "1", "旧订阅不该再收到");
      assert.equal(读文件(临时.根, "data/插件/来源/新订阅.txt"), "1", "新订阅要收到");
      assert.equal((await 读()).次数, 1);

      // 新版 setup 抛错：不许动旧版。
      const 坏新版 = 写插件(path.join(临时.根, "坏新版"), "来源", {
        名字: "来源",
        类型: "公共",
        版本: "0.3.0",
        提供: ["测试.值"],
        入口内容: `
          export function setup(ctx) {
            ctx.注册能力("测试.值", async () => ({ 版本: "坏" }));
            throw new Error("新版装不起来");
          }
        `,
      });
      const 坏结果 = await 换({ 名字: "来源", 文件夹: 坏新版 });
      assert.equal(坏结果.换好了, false);
      assert.match(坏结果.原因, /新版 setup 抛错/);
      assert.equal((await 读()).版本, "二", "旧版能力必须照常能用");

      装好.总线.发("测试.事件", {});
      assert.equal(读文件(临时.根, "data/插件/来源/新订阅.txt"), "2", "旧版订阅必须还在");

      // 名字对不上，也要拒绝。
      const 别家 = 写插件(path.join(临时.根, "别家"), "不是来源", {
        名字: "不是来源",
        类型: "公共",
        提供: ["测试.值"],
      });
      const 名字不对 = await 换({ 名字: "来源", 文件夹: 别家 });
      assert.equal(名字不对.换好了, false);
      assert.match(名字不对.原因, /名字/);
    } finally {
      await 装好.注册表.关全部();
      装好.还原根();
    }
  } finally {
    临时.清理();
  }
});
