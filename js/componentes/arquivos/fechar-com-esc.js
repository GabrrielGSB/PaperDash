/* Esc fecha o gerenciador de arquivos que estiver aberto, em qualquer módulo e no Backup em pasta, antes de qualquer outra função
   que a tecla tenha ali. Por isso escuta na window, na captura: chega primeiro que os ouvintes dos módulos. */
(function (root) {
  "use strict";

  // Janelas com o mesmo visual que não são gerenciadores ficam de fora: camadas da Lousa e parâmetros do 3D
  const MANAGERS = ".md-studio-files-win.open:not(#board-layers-win, .m3d-params-win), .latex-studio-files-win.open, .spice-examples-win:not(.hidden), #gdrive-modal:not(.hidden)";
  const CLOSE = ".md-studio-files-close, .latex-studio-files-close, .files-win-close, #spice-examples-win-close";

  const isShown = (el) => !!el && !el.classList.contains("hidden") && el.getClientRects().length > 0;

  // Com mais de um aberto, fecha o que está em uso; senão, o que está por cima
  function topManager() {
    const open = [...document.querySelectorAll(MANAGERS)].filter(isShown), level = (el) => Number(getComputedStyle(el).zIndex) || 0;
    return open.find((el) => el.contains(document.activeElement)) || open.reduce((top, el) => (!top || level(el) >= level(top) ? el : top), null);
  }

  root.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.isComposing) return;
    const manager = topManager();
    if (!manager) return;
    // Dando nome a um item, Esc desiste do nome, e a janela continua aberta
    if (manager.contains(e.target) && e.target.matches?.('input[class*="rename"]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // A confirmação de exclusão fica por cima do gerenciador: é ela que fecha
    if (isShown(document.getElementById("confirm-modal"))) return closeModal("confirm-modal");
    document.querySelectorAll('[class*="-ex-ctx"].open').forEach((menu) => menu.classList.remove("open"));
    manager.querySelector(CLOSE)?.click();
  }, true);
})(window);
