// 用 Electron 自己的 capturePage 截四张图：脑壳/锤子，浅/深。
// 跑法：在 界面/窗口 下 npm run 截图（或 bin/ui --截图）。
process.env.TANSHENG_UI_DEMO = "1";
process.env.TANSHENG_UI_SCREENSHOT = process.env.TANSHENG_UI_SCREENSHOT || "docs/界面/截图";
await import("./main.mjs");
