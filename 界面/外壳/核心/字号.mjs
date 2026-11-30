// 字号：设置面板的滑块和 cmd 加号/减号/0 快捷键共用这一份算法。

export const 字号默认 = 13;
export const 字号最小 = 11;
export const 字号最大 = 17;
export const 字号步长 = 0.5;

// 对齐步长再夹进 11~17，避免 0.1+0.2 那种小数尾巴。
export function 夹字号(值) {
  const 数 = Number(值);
  if (!Number.isFinite(数)) return 字号默认;
  const 进到步长 = Math.round(数 / 字号步长) * 字号步长;
  const 夹住 = Math.min(字号最大, Math.max(字号最小, 进到步长));
  return Number(夹住.toFixed(2));
}

// 从现在的字号算下一个。增量给 "+" / "-" 的步长；回默认就传 归零。
// 到头了返回 { 字号: 旧值, 到头: true }，调用方据此只提示、不再改。
export function 调一档(当前, 增量) {
  const 旧值 = 夹字号(当前);
  const 箭 = Number(增量);
  const 新值 = 夹字号(旧值 + (Number.isFinite(箭) ? 箭 : 0));
  return { 字号: 新值, 到头: 新值 === 旧值 && 箭 !== 0 };
}
