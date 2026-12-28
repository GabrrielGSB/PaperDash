// Módulo de exemplo: uma anotação por projeto. Copie a pasta _modelo para começar um módulo novo (ver LEIA-ME.md).
(() => {
  "use strict";
  const key = () => projectKey("paperdash-exemplo-nota"); // chave do projeto aberto
  let timer = null, pending = null;

  function save() {
    clearTimeout(timer);
    if (pending !== null) localStorage.setItem(key(), pending);
    pending = null;
  }

  window.ExemploStudio = {
    // Desenha a aba. Chamado toda vez que ela é aberta
    renderWorkspace() {
      const main = document.getElementById("main-content");
      main.innerHTML = `
        <section class="max-w-3xl mx-auto space-y-3">
          <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">Exemplo</h2>
          <textarea id="exemplo-nota" rows="10" aria-label="Anotação" placeholder="Escreva aqui…" class="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100"></textarea>
        </section>`;
      const field = main.querySelector("#exemplo-nota");
      field.value = pending ?? localStorage.getItem(key()) ?? "";
      field.addEventListener("input", () => {
        pending = field.value;
        clearTimeout(timer);
        timer = setTimeout(save, 400);
      });
    },

    // Outro projeto vai abrir: grava o que falta, ainda no atual
    leaveProject: save,
    // Outro projeto abriu: esquece o que estava na memória
    enterProject() { pending = null; },

    // Como salvar e abrir na pasta do computador
    arquivos: {
      current: () => ({ path: [], name: "Anotação.json", data: JSON.stringify({ type: "paperdash-exemplo", text: localStorage.getItem(key()) || "" }, null, 2) }),
      all() { return [this.current()]; },
      async open(file) {
        localStorage.setItem(key(), String(JSON.parse(await file.text()).text || ""));
        if (APP.activeTab === "exemplo") window.ExemploStudio.renderWorkspace();
      }
    }
  };
})();
