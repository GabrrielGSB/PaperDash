/* A descrição vinculada a um arquivo .md do computador: relê o arquivo ao abrir o cartão e ao voltar para a janela.
   O cartão guarda só { id, name, auto, base }. O acesso ao arquivo é do componente LinkedFile,
   por aparelho. base é a marca do último texto sincronizado: é por ela que se sabe quem mudou. */
Object.assign(KanbanBoard, {
  cardLinkSupported() {
    return typeof LinkedFile !== "undefined" && LinkedFile.supported();
  },

  // O texto do arquivo, do jeito que ele fica na descrição
  cardLinkText(text) {
    return this.unwrapMarkdownSoftBreaks(String(text ?? "")).trim();
  },

  // "igual": só falta anotar a base. "atualizar": só o arquivo mudou. "manter": só o app mudou. "conflito": os dois
  decideCardLink(current, fileText, base) {
    const mine = current.trim();
    if (mine === fileText) return "igual";
    if (base && LinkedFile.hash(fileText) === base) return "manter";
    if (!mine || (base && LinkedFile.hash(mine) === base)) return "atualizar";
    return "conflito";
  },

  // Chamado ao abrir o cartão: o vínculo que a janela mostra é uma cópia, como os outros campos
  resetCardLink(card) {
    const link = card?.mdLink;
    this.modalMdLink = link?.id ? { ...link } : null;
    this.cardLinkState = null;
    this.cardLinkUndo = this.cardLinkPrevious = null;
    this.closeCardLinkMenu?.();
    this.renderCardLink();
  },

  // status: em-dia, atualizado, conflito, desligado, permissao, sumiu, sem-vinculo ou erro
  setCardLinkState(status, extra = {}) {
    this.cardLinkState = status ? { status, ...extra } : null;
    clearTimeout(this._cardLinkTimer);
    // "Atualizado agora" é um aviso: depois volta ao estado parado
    if (status === "atualizado" && !this.cardLinkUndo) this._cardLinkTimer = setTimeout(() => this.setCardLinkState("em-dia"), 4000);
    this.renderCardLink();
  },

  // O desenho do vínculo na janela fica em card-link-view.js
  renderCardLink() {},

  // force: o botão "Atualizar agora", que vale mesmo com a atualização sozinha desligada
  async checkCardLink({ force = false } = {}) {
    const link = this.modalMdLink, cardId = this.editingCardId;
    if (!link || !cardId || !this.cardLinkSupported()) return;
    if (!force && link.auto === false) return this.setCardLinkState("desligado");
    const file = await LinkedFile.read(link.id);
    // Fechou, trocou de cartão ou de vínculo enquanto lia
    if (this.editingCardId !== cardId || this.modalMdLink !== link) return;
    if (file.status !== "ok") return this.setCardLinkState(file.status);

    const text = this.cardLinkText(file.text);
    const current = document.getElementById("kanban-card-desc-input")?.value || "";
    const action = this.decideCardLink(current, text, link.base);
    // Sem base, o arquivo acabou de ser escolhido
    if (action === "conflito") return this.setCardLinkState("conflito", { text, linking: !link.base });
    if (!link.base && action === "igual") showToast(`Vinculado a ${link.name}.`, "success");
    if (action === "atualizar") return this.applyCardLinkText(text);
    if (action === "igual") this.saveCardLinkSync(text);
    this.setCardLinkState("em-dia");
  },

  // Põe o texto do arquivo na janela e no cartão, sem esperar o "Salvar cartão"
  applyCardLinkText(text) {
    this.setCardDescText(text);
    this.saveCardLinkSync(text, true);
    this.setCardLinkState("atualizado");
    this.flashCardLink?.();
  },

  // Anota o que foi sincronizado. Um vínculo novo só entra já no cartão se nada escrito na janela está por salvar
  saveCardLinkSync(text, withText = false) {
    const link = this.modalMdLink;
    const base = LinkedFile.hash(text);
    const changed = link.base !== base;
    link.base = base;
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!card) return;
    if (withText) {
      card.description = text;
      card.updatedAt = new Date().toISOString();
      this.renderBoardColumns();
    } else {
      const own = card.mdLink?.id === link.id;
      const typed = document.getElementById("kanban-card-desc-input")?.value ?? "";
      if (own ? !changed : typed.trim() !== (card.description || "").trim()) return;
    }
    this.persistCardLink(card);
    this.scheduleSave();
  },

  // Passa para o cartão o vínculo que a janela mostra, e esquece o acesso antigo se nenhum outro cartão o usa
  persistCardLink(card) {
    const old = card.mdLink?.id;
    if (this.modalMdLink) card.mdLink = { ...this.modalMdLink };
    else delete card.mdLink;
    if (!old || old === card.mdLink?.id || typeof LinkedFile === "undefined") return;
    const cards = [...this.kanban.cards, ...(this.kanban.archived || []).flatMap(a => a.cards)];
    if (!cards.some(c => c.mdLink?.id === old)) LinkedFile.unlink(old);
  },

  // As respostas do conflito. Manter a minha só volta a perguntar se o arquivo mudar de novo
  keepCardLinkMine() {
    if (this.cardLinkState?.status !== "conflito") return;
    this.saveCardLinkSync(this.cardLinkState.text);
    this.setCardLinkState("em-dia");
  },

  useCardLinkFile() {
    if (this.cardLinkState?.status !== "conflito") return;
    this.cardLinkUndo = { text: document.getElementById("kanban-card-desc-input")?.value ?? "" };
    this.applyCardLinkText(this.cardLinkState.text);
  },

  // Devolve o texto de antes. O arquivo continua contando como já visto
  undoCardLink() {
    const undo = this.cardLinkUndo, card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!undo || !card) return;
    this.cardLinkUndo = null;
    this.setCardDescText(undo.text);
    card.description = undo.text.trim();
    card.updatedAt = new Date().toISOString();
    this.renderBoardColumns();
    this.scheduleSave();
    this.setCardLinkState("em-dia");
  },

  // Desiste do arquivo que acabou de ser escolhido
  cancelCardLink() {
    if (!this.cardLinkState?.linking) return;
    LinkedFile.unlink(this.modalMdLink.id);
    this.modalMdLink = this.cardLinkPrevious || null;
    this.setCardLinkState(null);
    return this.checkCardLink();
  },

  // Só a partir de um clique: o navegador não deixa pedir o acesso de outro jeito
  async allowCardLink() {
    const link = this.modalMdLink;
    if (link && await LinkedFile.allow(link.id)) await this.checkCardLink({ force: true });
  },

  setCardLinkAuto(auto) {
    const link = this.modalMdLink;
    if (!link) return;
    link.auto = !!auto;
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (card?.mdLink?.id === link.id) {
      card.mdLink = { ...card.mdLink, auto: link.auto };
      this.scheduleSave();
    }
    if (link.auto) return this.checkCardLink();
    this.setCardLinkState("desligado");
  },

  // O texto fica no cartão
  unlinkCardFile() {
    this.modalMdLink = this.cardLinkUndo = null;
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (card?.mdLink) {
      this.persistCardLink(card);
      this.scheduleSave();
    }
    this.setCardLinkState(null);
    showToast("Vínculo removido.", "success");
  },

  // Chamado pelo "Salvar cartão"
  saveModalCardLink(card) {
    this.closeCardLinkMenu?.();
    this.persistCardLink(card);
  },

  // Cartão que já tinha o texto: vincula sem passar por cima. Se o arquivo for diferente, pergunta
  async linkCardFile() {
    const cardId = this.editingCardId;
    const picked = await this.pickCardLinkFile();
    if (!picked || this.editingCardId !== cardId || !(await this.acceptCardLinkFile(picked))) return;
    this.cardLinkPrevious = this.modalMdLink;
    this.cardLinkUndo = null;
    this.modalMdLink = { id: picked.id, name: picked.name, auto: this.cardLinkPrevious?.auto !== false, base: "" };
    this.setCardLinkState(null);
    await this.checkCardLink({ force: true });
  },

  // Importar .md escolhendo o arquivo (o texto é trocado, como sempre) e já deixar vinculado
  async importLinkedDescMd() {
    const cardId = this.editingCardId;
    const picked = await this.pickCardLinkFile();
    if (!picked || this.editingCardId !== cardId || !(await this.acceptCardLinkFile(picked))) return;
    const file = await LinkedFile.read(picked.id);
    if (this.editingCardId !== cardId) return;
    if (file.status !== "ok") return showToast("Não foi possível ler o arquivo .md.", "error");
    const text = this.cardLinkText(file.text);
    this.setCardDescText(text);
    this.attachCardLink(picked, text);
    showToast("Arquivo .md importado e vinculado à descrição.", "success");
  },

  attachCardLink(picked, text) {
    this.modalMdLink = { id: picked.id, name: picked.name, auto: true, base: LinkedFile.hash(text) };
    this.setCardLinkState("em-dia");
  },

  async pickCardLinkFile() {
    try {
      return await LinkedFile.pick({ accept: [".md", ".markdown"] });
    } catch (_) {
      showToast("O navegador não conseguiu abrir o arquivo.", "error");
      return null;
    }
  },

  async acceptCardLinkFile(picked) {
    if (/\.(md|markdown)$/i.test(picked.name || "")) return true;
    await LinkedFile.unlink(picked.id);
    showToast("Selecione um arquivo .md válido.", "error");
    return false;
  },

  // Voltou para a janela com um cartão vinculado aberto
  onCardLinkWindowReturn() {
    if (document.visibilityState === "hidden" || !this.modalMdLink) return;
    if (document.getElementById("kanban-card-modal")?.classList.contains("hidden") !== false) return;
    // Uma pergunta aberta não é refeita por baixo da pessoa
    if (this.cardLinkState?.status !== "conflito") this.checkCardLink();
  }
});
