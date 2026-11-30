// 最小渲染进程脚本：问主进程要端口，把它写到页面上。
async function 跑() {
  const 端口 = await window.靶子.拿端口();
  document.getElementById("端口").textContent = `本地服务在 ${端口}`;
  const 回应 = await fetch(`http://127.0.0.1:${端口}/ping`);
  const 数据 = await 回应.json();
  console.log("靶子回答：", 数据);
}

跑();
