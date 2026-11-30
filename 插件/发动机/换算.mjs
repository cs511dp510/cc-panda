// 把 pi 报的上下文占用换算成叹生给外面看的样子。
// pi 有时候自己也算不出来（tokens / percent 是 null），这时老实说「测不出」，不自己估。

export function 算占用(占用) {
  if (!占用 || typeof 占用 !== "object") return "测不出";
  if (
    !Number.isFinite(占用.tokens) ||
    !Number.isFinite(占用.percent) ||
    !Number.isFinite(占用.contextWindow)
  ) {
    return "测不出";
  }
  return {
    已用: 占用.tokens,
    上限: 占用.contextWindow,
    百分比: 占用.percent,
  };
}
