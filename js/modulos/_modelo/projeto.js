/* O módulo de exemplo no backup (ver ProjectContent, em js/base/backup.js). É carregado na abertura, mesmo com o módulo fechado
   ou não baixado: leia os dados do banco ou do localStorage, sem contar com o objeto do módulo. */
ProjectContent.register("exemplo", {
  keys: ["exemplo"],
  reloads: true,

  async collect({ paperId }, payload) {
    await window.ExemploStudio?.leaveProject(); // grava o que falta
    const text = localStorage.getItem(paperId ? projectKey("paperdash-exemplo-nota", paperId) : "paperdash-exemplo-nota");
    if (!text) return null;
    payload.exemplo = { text };
    return "anotação";
  },

  restore({ exemplo }, { targetId }) {
    if (!exemplo?.text) return null;
    localStorage.setItem(targetId ? projectKey("paperdash-exemplo-nota", targetId) : "paperdash-exemplo-nota", String(exemplo.text));
    return "Anotação restaurada";
  }
  // Mudar de dono e excluir já são feitos pelas chaves "porProjeto" da ficha. Com dados no banco, acrescente move e clear
});
