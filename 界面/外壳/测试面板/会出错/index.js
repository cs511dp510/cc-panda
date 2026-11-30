// 故意抛错：外壳应该只在这一格显示「这一格出错了」，别的格不受影响。
export default function 渲染() {
  throw new Error("测试面板故意出错");
}
