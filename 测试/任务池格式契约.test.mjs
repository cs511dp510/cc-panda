// 格式契约：任务池写出来的单子，看门狗和 bin/ready 得读得懂。
// 这条只报警，不管业务；单子格式一变就该红。全部用临时目录。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { 建任务池 } from "../插件/任务池/核心.mjs";
import { 读任务池 } from "../插件/看门狗/读任务池.mjs";
import { 造临时根 } from "./工具.mjs";

const 格式变了 = "任务池的单子格式变了，请同步改 插件/看门狗/读任务池.mjs 和 bin/ready";

/** 单子「## 备注」里最后一行的开头那段时间。 */
function 取备注最后时间(文本) {
  const 备注段 = /##\s*备注\s*\n([\s\S]*)$/u.exec(文本)?.[1] ?? "";
  const 行们 = 备注段
    .split(/\r?\n/)
    .map((行) => 行.trim())
    .filter(Boolean);
  return (行们.at(-1) ?? "").split("·")[0].trim();
}

test("任务池写出来的单子，看门狗读得懂", async () => {
  const 临时 = await 造临时根();
  const 根 = 临时.根;
  const 池 = 建任务池({
    根,
    配置: {
      任务池: {
        哪些板块: ["锤子"],
        判紧急: false,
        空位提醒: false,
        进池就叫醒: false,
        自动回执: false,
      },
    },
    取能力: async () => {
      throw new Error("这条测试不装插件");
    },
  });

  try {
    const 放进 = await 池.放({
      同一件事: "格式契约",
      谁派的: "脑壳",
      给谁: "锤子",
      现象: "单子格式变了",
      照哪做: "照任务单做",
      怎么验: "node 测试/任务池格式契约.test.mjs",
      回一句: "做完回一句",
    });
    assert.equal(
      放进.收了,
      true,
      `任务池没收这张单：${放进.原因 ?? "（没写原因）"}。${格式变了}`,
    );

    const 单文件 = path.join(根, "共享", "任务池", `${放进.编号}.md`);
    await 池.改({ 编号: 放进.编号, 状态: "在做", 谁: "锤子", 备注: "开工" });
    const 在做文本 = fs.readFileSync(单文件, "utf8");
    const 应该的动静时间 = 取备注最后时间(在做文本);

    const 读出来 = 读任务池(根, "共享/任务池");
    assert.equal(
      读出来.length,
      1,
      `看门狗应该读到 1 张单，实际 ${读出来.length} 张。${格式变了}`,
    );
    const 单 = 读出来[0];

    assert.equal(单.编号, 放进.编号, `看门狗读到的编号不对。${格式变了}`);
    assert.equal(单.消息编号, "", `看门狗读到「消息编号」不是空的。${格式变了}`);
    assert.equal(单.谁派的, "脑壳", `看门狗读到的「谁派的」不对。${格式变了}`);
    assert.equal(单.给谁, "锤子", `看门狗读到的「给谁」不对。${格式变了}`);
    assert.ok(
      Number.isFinite(Date.parse(单.时间)),
      `看门狗读到的「时间」不是合法时间：${单.时间}。${格式变了}`,
    );
    assert.equal(单.状态, "在做", `看门狗读到的「状态」不是在做的。${格式变了}`);
    assert.equal(单.谁在做, "锤子", `看门狗读到的「谁在做」不对。${格式变了}`);
    assert.equal(
      单.最后动静时间,
      应该的动静时间,
      `看门狗读到的「最后动静时间」不是备注最后一行的时间。${格式变了}`,
    );

    // 提醒记录：任务池记一笔提醒，看门狗要读得出「第几次、上限、间隔、上次什么时候」。
    const 记 = 池.记提醒(放进.编号, "任务池", "契约检查");
    assert.equal(记.次数, 1, "任务池记提醒应该返回第 1 次");
    const 带提醒 = 读任务池(根, "共享/任务池")[0];
    assert.equal(带提醒.提醒次数, 1, `看门狗没读到提醒次数。${格式变了}`);
    assert.equal(带提醒.提醒上限, 记.共, `看门狗读到的提醒上限和任务池设置对不上。${格式变了}`);
    assert.ok(带提醒.提醒间隔分钟 > 0, `看门狗没读到提醒间隔分钟。${格式变了}`);
    assert.ok(
      Number.isFinite(Date.parse(带提醒.上次提醒时间)),
      `看门狗读到的「上次提醒时间」不是合法时间：${带提醒.上次提醒时间}。${格式变了}`,
    );

    // bin/ready 认「状态是完成」用的是同一个正则，单子改完成后得对得上。
    await 池.改({ 编号: 放进.编号, 状态: "完成", 谁: "锤子", 备注: "做完了" });
    const 完成文本 = fs.readFileSync(单文件, "utf8");
    const 匹配 = /^-[ \t]*状态[ \t]*[:：][ \t]*(.*)$/mu.exec(完成文本);
    assert.ok(匹配, `bin/ready 认不出单子的「状态」字段。${格式变了}`);
    assert.equal(
      匹配[1].trim(),
      "完成",
      `bin/ready 读到的状态不是「完成」，实际是「${匹配[1].trim()}」。${格式变了}`,
    );
  } finally {
    池.关();
    临时.清理();
  }
});
