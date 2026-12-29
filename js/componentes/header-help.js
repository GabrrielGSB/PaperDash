// Botões do menu superior: sem o nome flutuante do navegador; o botão direito abre uma janelinha que
// explica o botão (o mesmo comportamento dos botões da mesa da Modelagem 3D). Liga e desliga nas Configurações.
(function () {
  "use strict";

  const KEY = "paperdash-header-help";
  const MOVE = "Arraste o botão para mudá-lo de lugar, até para fora do menu. Perto da borda esquerda, direita ou de baixo ele treme: solte para prendê-lo ali";
  const HELP = {
    pdf: ["Leitor de PDF", "Abre o PDF do documento ao lado do estudo, em tela dividida.", ["Clique para abrir e fechar", "Grife, anote e desenhe sobre as páginas"]],
    library: ["Biblioteca Local", "Os documentos guardados neste aparelho, em pastas.", ["Duplo clique abre um documento", "Botão direito na janela: criar, importar, renomear e excluir"]],
    import: ["Importar ou mesclar", "Carrega um arquivo JSON do PaperDash.", ["<b>init</b> cria um documento", "<b>patch</b> acrescenta conteúdo sem apagar suas anotações", "<b>backup</b> restaura uma cópia completa"]],
    backup: ["Exportar backup", "Baixa um arquivo com o documento atual e o que você fez nele.", ["Guarde o arquivo para levar o estudo a outro aparelho"]],
    stopwatch: ["Cronômetro", "Conta o tempo de estudo do documento.", ["Clique para iniciar e pausar", "Dois cliques com o botão direito zeram"]],
    music: ["Player de música", "Toca suas músicas enquanto você estuda.", ["Clique para abrir o player", "Com ele aberto, Ctrl+V adiciona o link do YouTube copiado", "As músicas ficam guardadas neste aparelho"]],
    gdrive: ["Backup em pasta", "Guarda cópias em uma pasta do computador, por exemplo a do Google Drive.", ["Escolha a pasta uma vez", "Duplo clique em um arquivo o restaura"]],
    theme: ["Tema da página", "Alterna entre o tema claro e o escuro.", ["Vale para todos os módulos"]],
    tutorial: ["Tutoriais", "Assista a tutoriais ou grave os seus.", ["Clique para ver os tutoriais da pasta", "Criando um, <kbd>T</kbd> recolhe e abre a janela"]],
    perf: ["Desempenho", "Mostra se a interface está fluida: FPS, travadas, animações, memória e processador.", ["Clique para abrir e fechar", "<b>Gravar um teste</b> mede qualquer coisa que você fizer até clicar em Parar", "Com a janela fechada, nada é medido"]],
    voz: ["Ditado por voz", "Escreve o que você fala no campo de texto em que você clicou por último.", ["Clique para começar e para parar; <kbd>Esc</kbd> também para", "Botão direito ou toque longo troca o modo", "Clique duplo abre os comandos de voz: uma frase que repete o que você gravou"]],
    radial: ["Menu circular", "Abre o menu circular do módulo que está na tela, sem precisar do botão direito nem de dois dedos.", ["Funciona na Lousa, no PDF, no SPICE e na Modelagem 3D", "Com o PDF ao lado, vale o lado em que você mexeu por último", "No tablet, prenda-o numa borda, perto da mão"]],
    settings: ["Configurações", "Ajusta a aparência e as preferências do PaperDash.", ["Escolha quais botões aparecem no menu superior", "Ligue ou desligue estas janelinhas de ajuda"]],
  };

  const enabled = () => localStorage.getItem(KEY) !== "0";
  const actionOf = (e) => e.target.closest?.("[data-header-action-id]");
  let help = null;

  function close() {
    help?.remove();
    help = null;
    window.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("keydown", outside, true);
  }

  // Fecha no ×, no Esc ou num clique fora
  function outside(e) {
    if (e.type === "keydown" ? e.key !== "Escape" : help?.contains(e.target)) return;
    if (e.type === "keydown") {
      e.preventDefault();
      e.stopPropagation();
    }
    close();
  }

  // entry: [título, texto, dicas]
  function show([title, text, tips], x, y) {
    close();
    help = document.createElement("div");
    help.className = "pd-btn-help";
    help.dataset.tourUi = "";
    help.setAttribute("role", "dialog");
    help.setAttribute("aria-label", `Como usar: ${title}`);
    help.innerHTML = `<header><b>${escapeHtml(title)}</b><button type="button" aria-label="Fechar">×</button></header>
      <p>${text}</p><ul>${tips.map((tip) => `<li>${tip}</li>`).join("")}</ul>`;
    document.body.appendChild(help);
    // Acima do ponteiro, como na Modelagem 3D; no topo da tela não cabe, então abaixo
    const above = y - help.offsetHeight - 14;
    help.style.left = `${Math.max(8, Math.min(innerWidth - help.offsetWidth - 8, x + 14))}px`;
    help.style.top = `${Math.max(8, Math.min(innerHeight - help.offsetHeight - 8, above >= 8 ? above : y + 18))}px`;
    help.querySelector("button").addEventListener("click", close);
    for (const type of ["pointerdown", "pointerup", "contextmenu", "wheel"]) help.addEventListener(type, (e) => e.stopPropagation());
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", outside, true);
  }

  // O título vira dado guardado: sem ele o navegador não mostra o nome flutuante (vale também para os
  // títulos que o app troca depois, como o do PDF e o do backup em pasta)
  document.addEventListener("pointerover", (e) => {
    const action = actionOf(e);
    if (!action) return;
    [action, ...action.querySelectorAll("[title]")].forEach((el) => {
      if (!el.title || el.closest("#music-player-popover")) return;
      if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", el.title);
      el.removeAttribute("title");
    });
  }, true);

  document.addEventListener("contextmenu", (e) => {
    const action = actionOf(e);
    if (!action || !HELP[action.dataset.headerActionId] || e.target.closest("#music-player-popover") || !enabled()) return;
    if (action.matches("[data-voice-btn]")) return; // abre o menu dele, que traz esta ajuda como item
    e.preventDefault();
    open(action.dataset.headerActionId, e.clientX, e.clientY);
  }, true);

  function open(id, x, y) {
    const [title, text, tips] = HELP[id];
    show([title, text, [...tips, MOVE]], x, y);
  }

  window.HeaderHelp = {
    enabled,
    open, // a ajuda de um botão do topo, pela chave dele
    show, // também usada pela Lousa (js/modulos/lousa/board-help.js)
    toggle() {
      localStorage.setItem(KEY, enabled() ? "0" : "1");
      close();
    },
    close,
  };
})();
