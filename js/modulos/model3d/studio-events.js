// Cliques e teclas da página que o estúdio 3D escuta: fechar menus e os atalhos.
// Vem depois dos outros studio-*.js, que têm as funções chamadas aqui.

// Botão direito: no 3D só abre o menu do app. No Windows o "contextmenu" vem depois de soltar o botão, quando um menu ou uma
// janela nossa já pode estar sob o cursor; por isso vale onde ele foi apertado. Em campo de texto fica o menu do navegador
(() => {
  const FIELD = "textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=color], [type=file])";
  const APP_CHROME = "#app-header, #desktop-sidebar, #mobile-nav, #app-settings-modal";
  const isField = (el) => !!(el.isContentEditable || el.closest?.(FIELD));
  const ours = (el) => APP.activeTab === "model3d" && !el.closest?.(APP_CHROME);
  let pressed = null; // "field" ou "studio": onde o botão direito foi apertado
  window.addEventListener("pointerdown", (e) => {
    pressed = e.button === 2 && ours(e.target) ? (isField(e.target) ? "field" : "studio") : null;
  }, true);
  window.addEventListener("contextmenu", (e) => {
    const from = pressed;
    pressed = null;
    if (from !== "field" && (from === "studio" || (ours(e.target) && !isField(e.target)))) e.preventDefault();
  }, true);
})();

// Clique fora ou Esc fecha a lista de exportação
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".m3d-export")) window.Model3DStudio.toggleExportMenu(false);
  if (!e.target.closest(".m3d-settings, .pd-font-pop")) window.Model3DStudio.toggleSettingsMenu(false);
  if (!e.target.closest(".m3d-help")) window.Model3DStudio.toggleHelpMenu(false);
  if (!e.target.closest("#m3d-context-menu")) window.Model3DStudio.closeRadial();
}, true);
// Como na Lousa: afastar o mouse do menu também fecha
window.addEventListener("pointermove", (e) => {
  const menu = e.pointerType === "mouse" && document.getElementById("m3d-context-menu");
  if (!menu || menu.dataset.open !== "true") return;
  const r = menu.getBoundingClientRect();
  const far = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) > 145;
  // Menu aberto longe do mouse (ao lado da peça): só vale depois que o mouse chegar até ele
  if (!far) delete menu.dataset.far;
  else if (!menu.dataset.far) window.Model3DStudio.closeRadial();
});
// Fonte trocada ou recém-carregada: refaz o que é desenhado em canvas (decalques e notas)
window.addEventListener("paperdash:fontes", () => {
  const studio = window.Model3DStudio;
  if (!studio.view || !studio.model) return;
  studio.syncScene();
  studio.drawNotes?.();
});
document.addEventListener("wheel", () => window.Model3DStudio.closeRadial(), { capture: true, passive: true });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  window.Model3DStudio.toggleExportMenu(false);
  window.Model3DStudio.toggleSettingsMenu(false);
  window.Model3DStudio.toggleHelpMenu(false);
});

document.addEventListener("keydown", (e) => {
  const studio = window.Model3DStudio;
  if (APP.activeTab !== "model3d" || !studio.model || studio.sketch || studio.root?.querySelector(".m3d-draft") || document.getElementById("board-radial-editor-backdrop")) return;
  if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
  const key = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (key === "y" || (e.shiftKey && key === "z"))) studio.redo();
  else if (mod && key === "z") studio.undo();
  else if (mod && key === "d") studio.duplicateSelected();
  else if (key === "delete" || key === "backspace") studio.removeSelected();
  else if (key === "escape" && studio.planePick) studio.cancelPlanePick();
  else if (key === "escape") { if (!studio.closeRadial()) { if (studio.tool) studio.setTool(null); else studio.select(null); } }
  else return;
  e.preventDefault();
});
