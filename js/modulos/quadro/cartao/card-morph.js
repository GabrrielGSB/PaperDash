/* O cartão que vira a janela, e a janela que volta a ser cartão. O fechamento é a abertura ao contrário, com a mesma duração. */
Object.assign(KanbanBoard, {
  CARD_MORPH_MS: 560,

  // O cartão na lista, se estiver à vista; escondido em um grupo recolhido ou rolado para fora, não há de onde crescer
  visibleCardEl(cardId) {
    const el = document.querySelector(`#kanban-board-scroll [data-kanban-card-id="${CSS.escape(cardId || "")}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect(), host = el.closest(".kanban-cards-list").getBoundingClientRect();
    const seen = r.width > 0 && r.height > 0 && r.bottom > Math.max(0, host.top) && r.top < Math.min(innerHeight, host.bottom) && r.right > 0 && r.left < innerWidth;
    return seen && !el.closest(".kanban-group.is-collapsed .kanban-group-children") ? el : null;
  },

  // cardClone e win fazem o mesmo caminho, um dando lugar ao outro. Devolve a promessa do fim
  playCardMorph({ cardEl, cardClone, win, backdrop, winRect, closing }) {
    const cardRect = cardEl.getBoundingClientRect();
    const direction = closing ? "reverse" : "normal";
    const base = { duration: this.CARD_MORPH_MS, direction, fill: "both" };
    const move = { ...base, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };
    const place = (a, b) => `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})`;
    this.makeCloneInert(cardClone);
    cardClone.classList.add("kanban-card-morph");
    Object.assign(cardClone.style, { left: `${cardRect.left}px`, top: `${cardRect.top}px`, width: `${cardRect.width}px`, height: `${cardRect.height}px` });
    win.style.transformOrigin = "0 0";
    const animations = [
      cardClone.animate([{ transform: "none" }, { transform: place(cardRect, winRect) }], move),
      cardClone.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], base),
      win.animate([{ transform: place(winRect, cardRect) }, { transform: "none" }], move),
      win.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], base),
      backdrop.animate([{ backgroundColor: "rgba(15, 23, 42, 0)" }, { backgroundColor: "rgba(15, 23, 42, 0.3)" }], base),
      // O cartão de verdade fica escondido: quem se vê é a cópia
      cardEl.animate([{ opacity: 0 }, { opacity: 0 }], base)
    ];
    const finish = () => {
      if (this._finishCardMorph !== finish) return;
      this._finishCardMorph = null;
      animations.forEach(a => a.cancel());
      cardClone.remove();
      win.style.transformOrigin = "";
      return true;
    };
    this._finishCardMorph = finish;
    return animations[0].finished.then(finish, () => false);
  },

  canMorphCard(win) {
    return !!win?.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  },

  // Chamada com a janela já aberta
  animateCardOpening(cardId) {
    this._finishCardMorph?.();
    document.querySelector(".kanban-card-closing")?.remove();
    const modal = document.getElementById("kanban-card-modal"), win = modal?.querySelector(".kanban-card-win");
    const cardEl = this.canMorphCard(win) && this.visibleCardEl(cardId);
    if (!cardEl) return;
    const cardClone = cardEl.cloneNode(true);
    modal.appendChild(cardClone);
    this.playCardMorph({ cardEl, cardClone, win, backdrop: modal, winRect: win.getBoundingClientRect(), closing: false }).then(() => {
      // Os espelhos dos campos foram medidos com a janela ainda pequena
      if (typeof syncAllTypingRiseMirrors === "function") syncAllTypingRiseMirrors(modal);
    });
  },

  // A janela fecha na hora; quem encolhe é uma cópia dela, que não atrapalha os cliques
  closeCardWindow() {
    this._finishCardMorph?.();
    const modal = document.getElementById("kanban-card-modal"), win = modal?.querySelector(".kanban-card-win");
    const cardId = this.editingCardId;
    if (!this.canMorphCard(win) || modal.classList.contains("hidden")) return closeModal("kanban-card-modal");
    const winRect = win.getBoundingClientRect(), winClone = win.cloneNode(true);
    // A cópia não traz o que foi digitado nem a rolagem
    const fields = win.querySelectorAll("input:not([type=file]), textarea, select");
    winClone.querySelectorAll("input:not([type=file]), textarea, select").forEach((el, i) => { el.value = fields[i].value; });
    const scrolled = win.querySelector(".kanban-card-win-body")?.scrollTop || 0;
    closeModal("kanban-card-modal");

    // Depois que quem chamou redesenhar as listas: o cartão pode ter mudado de altura, ou nem existir mais
    queueMicrotask(() => {
      const cardEl = this.visibleCardEl(cardId);
      if (!cardEl) return;
      const layer = document.createElement("div"), cardClone = cardEl.cloneNode(true);
      layer.className = "kanban-card-closing";
      layer.setAttribute("aria-hidden", "true");
      layer.inert = true;
      Object.assign(winClone.style, { position: "fixed", left: `${winRect.left}px`, top: `${winRect.top}px`, width: `${winRect.width}px`, height: `${winRect.height}px`, maxWidth: "none", maxHeight: "none", margin: "0" });
      layer.append(winClone, cardClone);
      document.body.appendChild(layer);
      const body = winClone.querySelector(".kanban-card-win-body");
      if (body) body.scrollTop = scrolled;
      this.playCardMorph({ cardEl, cardClone, win: winClone, backdrop: layer, winRect, closing: true }).finally(() => layer.remove());
    });
  }
});
