/* O menu de configurações que abre pelo botão da própria Lousa. A seção nas Configurações do app está em board-settings.js. */
Object.assign(BoardEditor, {
  toggleHelpButton() {
    this.helpButtonEnabled = !this.helpButtonEnabled;
    this.savePrefs();
    const fab = document.getElementById("board-help-fab");
    if (fab) fab.hidden = !this.helpButtonEnabled;
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  toggleSettingsPopover() {
    if (this.settingsOpen) this.closeSettingsPopover();
    else this.openSettingsPopover();
  },

  openSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return;
    this.closeRadialMenu();
    this.settingsOpen = true;
    pop.classList.remove("hidden");
    this.renderSettingsPopover();
    this.animateSettingsPopover(pop, false);
  },

  // O menu cresce a partir do botão de configurações, logo abaixo dele, e ao fechar volta para lá
  animateSettingsPopover(pop, closing) {
    this._settingsAnim?.cancel();
    this._settingsAnim = null;
    pop.style.pointerEvents = closing ? "none" : "";
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (closing) pop.classList.add("hidden");
      return;
    }
    const small = { opacity: 0, transform: "perspective(900px) translateY(26px) rotateX(-14deg) scale(0.3)" };
    const full = { opacity: 1, transform: "perspective(900px)" };
    const anim = this._settingsAnim = pop.animate(closing ? [full, small] : [small, full], {
      duration: closing ? 240 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: closing ? "forwards" : "none"
    });
    anim.onfinish = () => {
      if (closing) pop.classList.add("hidden");
      anim.cancel();
      if (this._settingsAnim === anim) this._settingsAnim = null;
    };
  },

  // O menu de configurações se recolhe enquanto o editor cresce a partir da opção; ao fechar, o caminho volta
  openRadialEditorFromSettings(button) {
    this.openFromSettings(button, (from) => this.openRadialMenuEditor(from));
  },

  // `open` recebe { origin, onClosed }: de onde a janela surge e o que fazer quando ela fecha
  openFromSettings(button, open) {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return open({});
    const origin = button.getBoundingClientRect();
    this.closeSettingsPopover();
    open({
      origin,
      onClosed: () => {
        if (!document.getElementById("board-settings-fab")?.offsetParent) return;
        this.openSettingsPopover();
      }
    });
  },

  closeSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (pop && this.settingsOpen) this.animateSettingsPopover(pop, true);
    this.settingsOpen = false;
  },

  toggleBoardAnimations() {
    this.boardAnimationsEnabled = !this.boardAnimationsEnabled;
    this.savePrefs();
    if (!this.boardAnimationsEnabled) this.stopAnimation?.();
    this.renderAnimStepBadges?.();
    if (this.settingsOpen) this.renderSettingsPopover();
    showToast(this.boardAnimationsEnabled ? "Animações da Lousa ativadas." : "Animações da Lousa desativadas.", "info");
  },

  renderSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return;
    const scrolled = pop.querySelector(".board-settings-list")?.scrollTop || 0;
    // O menu é refeito a cada mudança: guarda o estado anterior para o botão animar
    const before = new Map([...pop.querySelectorAll(".opt-toggle")].map((b) => [b.getAttribute("onclick"), b.getAttribute("aria-checked")]));

    pop.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-900 dark:text-white">Configurações da Lousa</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Alinhamento e controle de visualização</div>
        </div>
        <button type="button" onclick="BoardEditor.closeSettingsPopover()" class="files-win-close" title="Fechar" aria-label="Fechar"></button>
      </div>

      <div class="board-settings-list p-3.5 space-y-3">
        <button type="button" onclick="BoardEditor.openRadialEditorFromSettings(this)" class="opt-action">
          <b>Editar o menu circular</b>
          <span>Escolher e ordenar os ícones</span>
        </button>

        <button type="button" onclick="BoardEditor.openFromSettings(this, (from) => BoardEditor.openBackgroundRing(from))" class="opt-action">
          <b>Fundo da lousa</b>
          <span>Agora: ${this.backgroundType().label} · ${this.backgroundOption().label}</span>
        </button>

        <button type="button" onclick="BoardEditor.openFromSettings(this, (from) => BoardEditor.openElementSettings(from))" class="opt-action">
          <b>Elementos</b>
          <span>Como os novos elementos aparecem</span>
        </button>

        ${this.perfChoiceHTML()}

        ${this.touchSeen || this.fingerDraws ? `<button type="button" role="switch" aria-checked="${this.fingerDraws}" onclick="BoardEditor.toggleFingerDraws()" class="opt-toggle">
          <b>Desenhar com o dedo</b>
          <span>Desligado, o dedo move a lousa e só a caneta desenha e apaga.</span>
        </button>` : ""}

        <button type="button" role="switch" aria-checked="${this.zoomLocked}" onclick="BoardEditor.toggleZoomLock()" class="opt-toggle">
          <b>Trava de zoom</b>
          <span>Impede alterar o zoom da lousa (roda, pinça e botões).</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.snapEnabled}" onclick="BoardEditor.toggleSnapMode()" class="opt-toggle">
          <b>Modo snap na lousa</b>
          <span>Move e redimensiona formas e setas em passos de ${this.SNAP_STEP}px.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.alignGuidesEnabled}" onclick="BoardEditor.toggleAlignGuides()" class="opt-toggle">
          <b>Linhas de alinhamento</b>
          <span>Exibe guias ao mover e ao redimensionar, e encaixa no mesmo tamanho.</span>
        </button>

        ${this.measureOptionsHTML()}

        ${this.linkBadgeOptionHTML()}

        <button type="button" role="switch" aria-checked="${this.rotateAlignEnabled}" onclick="BoardEditor.toggleRotateAlign()" class="opt-toggle">
          <b>Alinhar a rotação</b>
          <span>Ao girar, deixa um lado paralelo ao de um elemento bem próximo, na mesma linha. Shift gira livre.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.boardAnimationsEnabled}" onclick="BoardEditor.toggleBoardAnimations()" class="opt-toggle">
          <b>Animações da Lousa</b>
          <span>Liga ou desliga a reprodução e prévia de animações nos elementos da Lousa.</span>
        </button>

        <button type="button" onclick="BoardEditor.closeSettingsPopover(); BoardEditor.openAnimTimeline();" class="opt-action">
          <b>Linha do tempo de animações</b>
          <span>Quadros-chave, gravação de poses e marcadores</span>
        </button>

        <button type="button" onclick="BoardEditor.closeSettingsPopover(); BoardEditor.openAnimExportModal();" class="opt-action">
          <b>Exportar animação (vídeo / GIF / PNGs)</b>
          <span>WebM/MP4, GIF animado ou sequência de PNGs</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.writingSounds}" onclick="BoardEditor.toggleWritingSounds()" class="opt-toggle">
          <b>Sons de escrita</b>
          <span>Liga ou desliga os sons da Lousa. Por enquanto, nenhum som está disponível.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.rightHelp}" onclick="BoardEditor.toggleRightHelp()" class="opt-toggle">
          <b>Tutorial pelo botão direito</b>
          <span>Botão direito num botão ou num ícone do menu circular explica para que ele serve.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.helpButtonEnabled}" onclick="BoardEditor.toggleHelpButton()" class="opt-toggle">
          <b>Botão de dúvida</b>
          <span>Mostra o “?” com os atalhos da Lousa.</span>
        </button>

        <div class="board-font-slot"></div>

        <button type="button" onclick="BoardEditor.exportAsPng()"
          class="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>Exportar lousa como PNG</span>
        </button>
      </div>
    `;

    const fontSlot = pop.querySelector(".board-font-slot");
    if (fontSlot) window.PDFonts?.row?.("lousa", fontSlot);
    pop.querySelector(".board-settings-list").scrollTop = scrolled;
    for (const b of pop.querySelectorAll(".opt-toggle")) {
      const now = b.getAttribute("aria-checked"), old = before.get(b.getAttribute("onclick"));
      if (!old || old === now) continue;
      b.setAttribute("aria-checked", old);
      void b.offsetWidth;
      b.setAttribute("aria-checked", now);
    }
  }
});
