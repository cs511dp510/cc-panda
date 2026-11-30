// 一块面板出错，只动这一格；连续出错只改标题小字，不自动删面板。

export function 造格子状态() {
  return { 连续错误: 0, 错误: null, 小字: "" };
}

export function 记成功(状态) {
  return { ...状态, 连续错误: 0, 错误: null, 小字: 状态?.小字 ?? "" };
}

export function 记出错(状态, 原因, 上限 = 3) {
  const 连续错误 = (状态?.连续错误 ?? 0) + 1;
  const 文字 = String(原因 ?? "不知道出了什么错").trim() || "不知道出了什么错";
  return {
    ...状态,
    连续错误,
    错误: 文字,
    小字: 连续错误 >= 上限 ? "⚠ 一直出错" : "⚠ 出错了",
  };
}

export function 错误文字(原因) {
  const 文字 = String(原因 ?? "不知道出了什么错").trim() || "不知道出了什么错";
  return `这一格出错了：${文字}`;
}
