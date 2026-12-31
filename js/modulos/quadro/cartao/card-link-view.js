/* O desenho do vínculo com um arquivo .md na janela do cartão: a barra sob "Descrição", o menu dela, a faixa do
   conflito e a etiqueta da tela cheia. As ações estão em card-linked-file.js. */
const KB_LINK_PATH = "M10 14a4.5 4.5 0 0 0 6.4.1l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4-.1l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2";

// status: [tom, texto, elo quebrado, botão do estado, ação dele]
const KB_LINK_STATES = {
  "em-dia": ["ok", "Em dia"],
  atualizado: ["ok", "✓ Atualizado agora"],
  desligado: ["off", "Atualização desligada"],
  permissao: ["warn", "Precisa liberar o acesso", false, "Liberar", "allowCardLink"],
  sumiu: ["error", "Arquivo não encontrado · mantive o último texto", true, "Escolher…", "linkCardFile"],
  "sem-vinculo": ["off", "Vínculo de outro computador", true, "Escolher…", "linkCardFile"],
  erro: ["error", "Não consegui ler o arquivo", false, "Tentar de novo", "refreshCardLink"],
  conflito: ["warn", "Mudou aqui e no arquivo"],
  "sem-suporte": ["off", "Só atualiza no Chrome ou Edge do computador", true]
};

Object.assign(KanbanBoard, {
  cardLinkIcon(broken) {
    return `<svg class="kb-link-ico" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${KB_LINK_PATH}"/>${broken ? '<path d="M4 4l16 16"/>' : ""}</svg>`;
  },

  // Sem preventDefault, o clique tiraria o foco do texto e encerraria a edição
  cardLinkButton(cls, label, action, inner = label) {
    return `<button type="button" class="${cls}" title="${label}" aria-label="${label}" onmousedown="event.preventDefault()" onclick="KanbanBoard.${action}">${inner}</button>`;
  },

  cardLinkStatus() {
    return this.cardLinkSupported() ? this.cardLinkState?.status || "" : "sem-suporte";
  },

  // A barra e o botão de vincular são criados aqui, na primeira vez
  cardLinkBar() {
    const body = document.getElementById("kanban-card-desc-body");
    if (!body) return null;
    let bar = document.getElementById("kanban-card-desc-link");
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = "kanban-card-desc-link";
    body.before(bar);
    const importBtn = document.getElementById("kanban-card-desc-md-btn");
    importBtn?.insertAdjacentHTML("beforebegin", this.cardLinkButton("nav-icon-3d header-action-3d kanban-desc-import-btn", "Vincular a um arquivo .md", "linkCardFile()", this.cardLinkIcon()));
    if (importBtn) importBtn.previousElementSibling.id = "kanban-card-desc-link-btn";
    return bar;
  },

  renderCardLink() {
    const bar = this.cardLinkBar();
    if (!bar) return;
    const link = this.modalMdLink, supported = this.cardLinkSupported();
    document.getElementById("kanban-card-desc-link-btn")?.classList.toggle("hidden", !supported || !!link);
    if (supported) {
      const importBtn = document.getElementById("kanban-card-desc-md-btn");
      if (importBtn) importBtn.title = "Importar .md e vincular";
    }
    this.renderCardLinkFsTag();
    bar.classList.toggle("hidden", !link);
    if (!link) return (bar.innerHTML = "");

    const state = this.cardLinkState, status = this.cardLinkStatus();
    const [tone, text, broken, extra, action] = KB_LINK_STATES[status] || ["off", ""];
    const refresh = !extra && status !== "conflito" && status !== "sem-suporte";
    const spin = this._cardLinkSpin ? " is-spinning" : "";
    bar.innerHTML = `
      <div class="kanban-card-section kb-link-bar" data-tone="${tone}">
        ${this.cardLinkIcon(broken)}
        <div class="kb-link-info">
          <span class="kb-link-name" title="${escapeHtml(link.name)}">${escapeHtml(link.name)}</span>
          <span class="kb-link-status" aria-live="polite">${text}</span>
        </div>
        <div class="kb-link-actions">
          ${extra ? this.cardLinkButton("kb-link-main", extra, `${action}()`) : ""}
          ${this.cardLinkUndo && status !== "conflito" ? this.cardLinkButton("kb-link-text", "Desfazer", "undoCardLink()") : ""}
          ${refresh ? this.cardLinkButton(`nav-icon-3d header-action-3d kb-win-icon-btn is-xs${spin}`, "Atualizar agora", "refreshCardLink()",
            '<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14-4.6L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4.6l2-2.6m0 5v-5h-5"/></svg>') : ""}
        </div>
        <button type="button" class="nav-icon-3d header-action-3d kb-win-icon-btn is-xs kb-link-more" title="Opções do vínculo" aria-label="Opções do vínculo" aria-haspopup="menu"
          onmousedown="event.preventDefault()" onclick="KanbanBoard.toggleCardLinkMenu(this)">⋯</button>
      </div>
      ${status === "conflito" ? this.cardLinkConflictHtml(state) : ""}`;

    // Na hora em que a pergunta aparece, o foco vai para a resposta que não muda nada, sem tirar de quem está escrevendo
    if (status === "conflito" && !state.focused && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) {
      state.focused = true;
      bar.querySelector(".kb-link-keep")?.focus({ preventScroll: true });
    }
  },

  cardLinkConflictHtml(state) {
    const lines = (text) => {
      const n = text.trim() ? text.trim().split("\n").length : 0;
      return `${n} ${n === 1 ? "linha" : "linhas"}`;
    };
    const mine = document.getElementById("kanban-card-desc-input")?.value || "";
    return `
      <div class="kb-link-conflict">
        <p>${state.linking ? "O arquivo é diferente do texto do cartão." : "O texto foi editado aqui e o arquivo também mudou."} Qual manter?</p>
        <div class="kb-link-compare">
          <span>Minha: ${lines(mine)} · Arquivo: ${lines(state.text)}</span>
          ${this.cardLinkButton("kb-link-text", state.showFile ? "Ocultar a do arquivo" : "Ver a do arquivo", "toggleCardLinkFile()")}
        </div>
        ${state.showFile ? `<pre class="kb-link-file">${escapeHtml(state.text)}</pre>` : ""}
        <div class="kb-link-answers">
          ${this.cardLinkButton("kb-link-keep", "Manter a minha", "keepCardLinkMine()")}
          ${this.cardLinkButton("kb-link-use", "Usar a do arquivo", "useCardLinkFile()")}
        </div>
        <small>"Usar a do arquivo" troca o texto do cartão. Dá para desfazer.</small>
        ${state.linking ? this.cardLinkButton("kb-link-text", "Cancelar vínculo", "cancelCardLink()") : ""}
      </div>`;
  },

  toggleCardLinkFile() {
    if (!this.cardLinkState) return;
    this.cardLinkState.showFile = !this.cardLinkState.showFile;
    this.renderCardLink();
  },

  async refreshCardLink() {
    this._cardLinkSpin = true;
    this.renderCardLink();
    setTimeout(() => { this._cardLinkSpin = false; this.renderCardLink(); }, 600);
    await this.checkCardLink({ force: true });
  },

  flashCardLink() {
    const preview = document.getElementById("kanban-card-desc-preview");
    if (!preview?.classList) return;
    preview.classList.remove("kb-link-flash");
    void preview.offsetWidth;
    preview.classList.add("kb-link-flash");
  },

  /* -------------------- MENU ⋯ -------------------- */
  toggleCardLinkMenu(anchor) {
    if (this._cardLinkMenu) return this.closeCardLinkMenu();
    const link = this.modalMdLink, modal = document.getElementById("kanban-card-modal");
    if (!link || !modal) return;
    const auto = link.auto !== false, menu = document.createElement("div");
    const item = (label, action, hint = "") => `<button type="button" role="menuitem" data-link-action="${action}">${label}${hint ? `<small>${hint}</small>` : ""}</button>`;
    menu.className = "kb-link-menu";
    menu.setAttribute("role", "menu");
    menu.innerHTML = `
      <div class="kb-link-menu-head"><strong>${escapeHtml(link.name)}</strong><small>O PaperDash só lê o arquivo.</small></div>
      ${this.cardLinkSupported() ? `
        <button type="button" role="menuitemcheckbox" aria-checked="${auto}" data-link-action="auto">Atualizar sozinho<span class="kb-link-switch" aria-hidden="true"></span></button>
        ${item("Trocar arquivo…", "change")}` : ""}
      ${item("Desvincular", "unlink", "O texto continua no cartão.")}`;
    menu.addEventListener("click", (ev) => {
      const action = ev.target.closest("[data-link-action]")?.dataset.linkAction;
      if (!action) return;
      this.closeCardLinkMenu();
      if (action === "auto") this.setCardLinkAuto(!auto);
      else if (action === "change") this.linkCardFile();
      else this.unlinkCardFile();
    });
    modal.appendChild(menu);
    const rect = anchor.getBoundingClientRect(), height = menu.offsetHeight;
    menu.style.left = `${Math.max(12, Math.min(rect.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 12))}px`;
    menu.style.top = `${rect.bottom + 6 + height > window.innerHeight ? Math.max(12, rect.top - height - 6) : rect.bottom + 6}px`;

    // No window, antes dos outros: o Esc fecha só o menu, não a janela do cartão
    const onKey = (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.closeCardLinkMenu();
      anchor.focus?.({ preventScroll: true });
    };
    const onDown = (ev) => {
      if (!menu.contains(ev.target) && !anchor.contains(ev.target)) this.closeCardLinkMenu();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    this._cardLinkMenu = () => {
      menu.remove();
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
    menu.querySelector("button")?.focus({ preventScroll: true });
  },

  closeCardLinkMenu() {
    this._cardLinkMenu?.();
    this._cardLinkMenu = null;
  },

  /* -------------------- TELA CHEIA -------------------- */
  renderCardLinkFsTag() {
    const title = document.getElementById("kanban-desc-fs-title");
    if (!title) return;
    let tag = document.getElementById("kanban-desc-fs-link");
    if (!tag) {
      tag = document.createElement("button");
      tag.type = "button";
      tag.id = "kanban-desc-fs-link";
      tag.addEventListener("click", () => this.onCardLinkFsTagClick());
      title.after(tag);
    }
    const link = this.modalMdLink;
    tag.classList.toggle("hidden", !link);
    if (!link) return;
    const status = this.cardLinkStatus();
    const [tone, text, broken] = KB_LINK_STATES[status] || ["off", ""];
    const label = status === "conflito" ? "Conflito" : status === "permissao" ? "Liberar acesso" : link.name;
    tag.dataset.tone = tone;
    tag.title = `Vinculado a ${link.name}: ${text}`;
    tag.setAttribute("aria-label", tag.title);
    tag.innerHTML = `${this.cardLinkIcon(broken)}<span>${escapeHtml(label)}</span>`;
  },

  onCardLinkFsTagClick() {
    if (this.cardLinkStatus() === "permissao") return this.allowCardLink();
    this.closeDescFullscreen();
    document.getElementById("kanban-card-desc-link")?.scrollIntoView({ block: "center" });
  }
});
