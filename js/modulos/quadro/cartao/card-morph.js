/* Abertura e fechamento da janela do cartão ("Cópia sólida"): a própria janela nasce no retângulo do cartão
   e muda de geometria até o tamanho final (sem clone e sem clip-path). No fechamento, encolhe de volta. */
Object.assign(KanbanBoard, {
  CARD_MORPH_MS: 380,
  CARD_MORPH_FADE_MS: 114,
  CARD_MORPH_OPEN_EASE: "cubic-bezier(0.25, 0.7, 0.2, 1)",
  CARD_MORPH_CLOSE_EASE: "cubic-bezier(0.8, 0, 0.75, 0.3)",
  _cardFadeAnims: [],
  _cardMorphBusy: false,

  // O cartão na lista, se estiver à vista; escondido em um grupo recolhido ou rolado para fora, não há de onde crescer
  visibleCardEl(cardId) {
    const el = document.querySelector(`#kanban-board-scroll [data-kanban-card-id="${CSS.escape(cardId || "")}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect(), host = el.closest(".kanban-cards-list").getBoundingClientRect();
    const seen = r.width > 0 && r.height > 0 && r.bottom > Math.max(0, host.top) && r.top < Math.min(innerHeight, host.bottom) && r.right > 0 && r.left < innerWidth;
    return seen && !el.closest(".kanban-group.is-collapsed .kanban-group-children") ? el : null;
  },

  canMorphCard(win) {
    return !!win?.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  },

  limparFadeCartao() {
    if (Array.isArray(this._cardFadeAnims)) this._cardFadeAnims.forEach(a => a.cancel());
    this._cardFadeAnims = [];
  },

  // Só o conteúdo interno do cartão esmaece; o fundo do cartão permanece no quadro o tempo todo
  animarFadeCartao(cardEl, fechando) {
    this.limparFadeCartao();
    if (!cardEl) return;
    // O aviso de agrupar fica invisível pela folha de estilo: animar a opacidade dele o fazia piscar
    const filhos = [...cardEl.children].filter(filho => !filho.classList?.contains("kanban-group-drop-chip"));
    this._cardFadeAnims = filhos.map(filho => filho.animate(
      fechando ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
      { duration: this.CARD_MORPH_FADE_MS, delay: fechando ? this.CARD_MORPH_MS - this.CARD_MORPH_FADE_MS : 0, easing: "ease", fill: "both" }
    ));
  },

  animarFundoCartao(modal, fechando) {
    const de = "rgba(15, 23, 42, 0)", para = "rgba(15, 23, 42, 0.3)";
    return modal.animate(
      [{ backgroundColor: fechando ? para : de }, { backgroundColor: fechando ? de : para }],
      { duration: this.CARD_MORPH_MS, easing: "ease", fill: "both" }
    );
  },

  // Conteúdo da janela entra de 45% a 85% na abertura; sai de 15% a 55% no fechamento
  animarConteudoCartao(win, fechando) {
    const quadros = fechando
      ? [
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.15 },
          { opacity: 0, offset: 0.55 },
          { opacity: 0, offset: 1 }
        ]
      : [
          { opacity: 0, offset: 0 },
          { opacity: 0, offset: 0.45 },
          { opacity: 1, offset: 0.85 },
          { opacity: 1, offset: 1 }
        ];
    const anims = [...win.children].map(filho =>
      filho.animate(quadros, { duration: this.CARD_MORPH_MS, easing: "ease", fill: "both" })
    );
    return { cancel: () => anims.forEach(a => a.cancel()) };
  },

  // A superfície: a própria janela muda de left, top, width, height e borderRadius; borda, sombra e vidro surgem até 35%
  animarSuperficieCartao(win, cardRect, winRect, fechando) {
    const dark = document.documentElement.classList.contains("dark");
    const bordaFora = dark ? "rgba(203, 213, 225, 0)" : "rgba(100, 116, 139, 0)";
    const bordaDentro = dark ? "rgba(203, 213, 225, 0.16)" : "rgba(100, 116, 139, 0.45)";
    const sombraFora = dark
      ? "1px 1px 0 rgba(148, 163, 184, 0), 2px 2px 0 rgba(148, 163, 184, 0), 3px 3px 0 rgba(148, 163, 184, 0), 4px 4px 0 rgba(148, 163, 184, 0), 12px 22px 42px rgba(0, 0, 0, 0)"
      : "1px 1px 0 rgba(100, 116, 139, 0), 2px 2px 0 rgba(100, 116, 139, 0), 3px 3px 0 rgba(100, 116, 139, 0), 4px 4px 0 rgba(100, 116, 139, 0), 12px 20px 40px rgba(15, 23, 42, 0)";
    const sombraDentro = dark
      ? "1px 1px 0 rgba(148, 163, 184, 0.2), 2px 2px 0 rgba(148, 163, 184, 0.2), 3px 3px 0 rgba(148, 163, 184, 0.2), 4px 4px 0 rgba(148, 163, 184, 0.2), 12px 22px 42px rgba(0, 0, 0, 0.5)"
      : "1px 1px 0 rgba(100, 116, 139, 0.3), 2px 2px 0 rgba(100, 116, 139, 0.3), 3px 3px 0 rgba(100, 116, 139, 0.3), 4px 4px 0 rgba(100, 116, 139, 0.3), 12px 20px 40px rgba(15, 23, 42, 0.3)";
    const vidroFora = "blur(0px) saturate(1) brightness(1)";
    const vidroDentro = "blur(12px) saturate(1.8) brightness(1.1)";
    win.classList.add("copia-animando");
    return win.animate([
      {
        left: `${cardRect.left}px`,
        top: `${cardRect.top}px`,
        width: `${cardRect.width}px`,
        height: `${cardRect.height}px`,
        borderRadius: "15px",
        borderColor: bordaFora,
        boxShadow: sombraFora,
        backdropFilter: vidroFora,
        WebkitBackdropFilter: vidroFora,
        offset: 0
      },
      {
        borderColor: bordaDentro,
        boxShadow: sombraDentro,
        backdropFilter: vidroDentro,
        WebkitBackdropFilter: vidroDentro,
        offset: 0.35
      },
      {
        left: `${winRect.left}px`,
        top: `${winRect.top}px`,
        width: `${winRect.width}px`,
        height: `${winRect.height}px`,
        borderRadius: "26px",
        borderColor: bordaDentro,
        boxShadow: sombraDentro,
        backdropFilter: vidroDentro,
        WebkitBackdropFilter: vidroDentro,
        offset: 1
      }
    ], {
      duration: this.CARD_MORPH_MS,
      direction: fechando ? "reverse" : "normal",
      easing: fechando ? this.CARD_MORPH_CLOSE_EASE : this.CARD_MORPH_OPEN_EASE,
      fill: "both"
    });
  },

  // Chamada com a janela já aberta
  animateCardOpening(cardId) {
    this.limparFadeCartao();
    const modal = document.getElementById("kanban-card-modal"), win = modal?.querySelector(".kanban-card-win");
    const cardEl = this.canMorphCard(win) && this.visibleCardEl(cardId);
    if (!cardEl) return;
    const cardRect = cardEl.getBoundingClientRect();
    const winRect = win.getBoundingClientRect();
    this._cardMorphBusy = true;
    this.animarFadeCartao(cardEl, false);
    const bgAnim = this.animarFundoCartao(modal, false);
    const contentAnim = this.animarConteudoCartao(win, false);
    const surfAnim = this.animarSuperficieCartao(win, cardRect, winRect, false);
    const finish = () => {
      if (this._finishCardMorph !== finish) return;
      this._finishCardMorph = null;
      this._finishCardOpening = null;
      this._cardMorphBusy = false;
      bgAnim.cancel();
      contentAnim.cancel();
      surfAnim.cancel();
      win.classList.remove("copia-animando");
    };
    this._finishCardMorph = finish;
    this._finishCardOpening = finish;
    surfAnim.finished.then(finish, finish);
  },

  // Fecha a janela encolhendo-a de volta sobre o cartão original
  closeCardWindow() {
    // Salvar ou fechar durante a abertura: ela termina na hora e o fechamento segue
    this._finishCardOpening?.();
    if (this._cardMorphBusy) return;
    this.stopCardExitRadial?.();
    this.cancelChecklistDrag?.();
    const modal = document.getElementById("kanban-card-modal"), win = modal?.querySelector(".kanban-card-win");
    const cardId = this.editingCardId;
    if (!modal || modal.classList.contains("hidden")) {
      this.limparFadeCartao();
      return;
    }
    if (!this.canMorphCard(win)) {
      this.limparFadeCartao();
      closeModal("kanban-card-modal");
      return;
    }
    const winRect = win.getBoundingClientRect();
    this._cardMorphBusy = true;
    modal.style.pointerEvents = "none";

    // Depois que quem chamou redesenhar as listas: o cartão pode ter mudado de altura, ou nem existir mais
    queueMicrotask(() => {
      const cardEl = this.visibleCardEl(cardId);
      if (!cardEl) {
        modal.style.pointerEvents = "";
        this.limparFadeCartao();
        closeModal("kanban-card-modal");
        this._finishCardMorph = null;
        this._cardMorphBusy = false;
        return;
      }
      const cardRect = cardEl.getBoundingClientRect();
      this.animarFadeCartao(cardEl, true);
      const bgAnim = this.animarFundoCartao(modal, true);
      const contentAnim = this.animarConteudoCartao(win, true);
      const surfAnim = this.animarSuperficieCartao(win, cardRect, winRect, true);
      const finish = () => {
        if (this._finishCardMorph !== finish) return;
        this._finishCardMorph = null;
        this._cardMorphBusy = false;
        bgAnim.cancel();
        contentAnim.cancel();
        surfAnim.cancel();
        this.limparFadeCartao();
        win.classList.remove("copia-animando");
        modal.style.pointerEvents = "";
        closeModal("kanban-card-modal");
      };
      this._finishCardMorph = finish;
      surfAnim.finished.then(finish, finish);
    });
  }
});
