(function () {
  "use strict";

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js", { scope: "./" }).catch((error) => {
        console.warn("离线缓存注册失败", error);
      });
    });
  }

  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
  if (standalone || sessionStorage.getItem("cet-install-tip-dismissed") === "1") return;

  window.setTimeout(() => {
    if (document.querySelector(".install-tip")) return;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const tip = document.createElement("div");
    tip.className = "install-tip";
    tip.innerHTML = `
      <div>
        <strong>安装到主屏幕，用起来更像 App</strong>
        <span>${isIOS ? "点 Safari 底部分享按钮，再选“添加到主屏幕”。" : "在浏览器菜单中选择“安装应用”或“添加到主屏幕”。"}</span>
      </div>
      <button type="button" aria-label="关闭安装提示">×</button>
    `;
    tip.querySelector("button").addEventListener("click", () => {
      sessionStorage.setItem("cet-install-tip-dismissed", "1");
      tip.remove();
    });
    document.body.appendChild(tip);
  }, 1400);
})();
