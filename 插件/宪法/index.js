// 宪法插件：总宪法的校验工具在 校验.mjs 里给 bin/check 用；
// 另外提供「宪法.存」，给主人在界面里改宪法（主人 2026-11-03）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { 该有的节, 总宪法路径, 解析总宪法, 算指纹, 读登记, 写登记 } from "./校验.mjs";

/** 把正文里的「版本: N」换成新版本号；没写就加在标题下面。 */
function 写上版本(文本, 版本) {
  if (/^版本\s*[:：]\s*\d+\s*$/m.test(文本)) {
    return 文本.replace(/^版本\s*[:：]\s*\d+\s*$/m, `版本: ${版本}`);
  }
  const 行们 = 文本.split(/\r?\n/);
  const 标题处 = 行们.findIndex((行) => /^#\s+/.test(行));
  行们.splice(标题处 >= 0 ? 标题处 + 1 : 0, 0, "", `版本: ${版本}`);
  return 行们.join("\n");
}

function 算项目根() {
  if (process.env.TANSHENG_ROOT) return path.resolve(process.env.TANSHENG_ROOT);
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
}

export async function setup(ctx) {
  const 根 = 算项目根();

  ctx.注册能力("宪法.存", async (参数 = {}) => {
    const 哪份 = String(参数.哪份 ?? "").trim();
    const 内容 = typeof 参数.内容 === "string" ? 参数.内容.replace(/\r\n/g, "\n") : null;
    if (!哪份) throw new Error("要写「哪份」：总宪法，或者板块的文件夹名");
    if (内容 === null) throw new Error("要写「内容」");

    if (哪份 === "总宪法") {
      const 文件 = 总宪法路径(根);
      const 旧 = fs.existsSync(文件) ? fs.readFileSync(文件, "utf8") : "";
      const 旧版本 = 解析总宪法(旧).版本 ?? 0;
      const 新版本 = 旧版本 + 1;
      const 新 = 写上版本(内容, 新版本).replace(/\s*$/, "\n");
      const 少的 = 该有的节.filter((节) => !解析总宪法(新).节.includes(节));
      if (少的.length > 0) throw new Error(`总宪法少了这几节：${少的.join("、")}`);
      if (旧) {
        const 归档目录 = path.join(根, "宪法", "归档");
        fs.mkdirSync(归档目录, { recursive: true });
        let 归档 = path.join(归档目录, `总宪法-v${旧版本}.md`);
        for (let 序 = 2; fs.existsSync(归档); 序 += 1) 归档 = path.join(归档目录, `总宪法-v${旧版本}-${序}.md`);
        fs.writeFileSync(归档, 旧, "utf8");
      }
      fs.writeFileSync(文件, 新, "utf8");
      const { 表 } = 读登记(根);
      表[String(新版本)] = 算指纹(新);
      写登记(根, 表);
      ctx.发事件("宪法.总宪法改了", { 版本: 新版本, 谁: 参数.谁 ?? "主人" });
      return { 哪份, 版本: 新版本 };
    }

    // 板块宪法：哪份 = 板块文件夹名。
    if (哪份.includes("/") || 哪份.includes("\\") || 哪份.startsWith(".")) throw new Error(`板块名不对：${哪份}`);
    const 文件夹 = path.join(根, "板块", 哪份);
    if (!fs.existsSync(文件夹)) throw new Error(`没有这个板块：${哪份}`);
    const 文件 = path.join(文件夹, "宪法.md");
    try {
      const 快照 = await ctx.取能力("快照.存");
      await 快照({ 名字: 参数.谁 ?? "主人", 路径: 文件 });
    } catch {
      // 没装快照就照常存（快照插件自己会在启动小结里提示没保护）。
    }
    fs.writeFileSync(文件, 内容.replace(/\s*$/, "\n"), "utf8");
    return { 哪份, 已存: true };
  });
}
