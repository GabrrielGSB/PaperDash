/* Automações: o que acontece com o cartão que vai da lista de origem para a de destino, só nesse sentido.
   Ficam em kanban.automations: { id, from, to, on, actions: { color, priority, removeLabels, addLabels } }.
   color é "default" (volta à padrão) ou "#rrggbb"; priority, "none", "low", "medium" ou "high"; removeLabels, "all" ou ids. */
Object.assign(KanbanBoard, {
  _lastAutomation: null, // o que a última mudança de lista fez, para o Desfazer

  // Do banco ou de um arquivo: fica só o que dá para cumprir, sem ações que se contradizem
  cleanAutomations(rules) {
    const ids = (value) => [...new Set((Array.isArray(value) ? value : []).filter(id => typeof id === "string" && id))];
    return (Array.isArray(rules) ? rules : [])
      .filter(r => r && typeof r.id === "string" && r.id && typeof r.from === "string" && r.from && typeof r.to === "string" && r.to && r.from !== r.to)
      .map(r => {
        const raw = r.actions || {}, actions = {};
        if (raw.color === "default" || this.isHexColor(raw.color)) actions.color = raw.color;
        if (Object.hasOwn(this.PRIORITY_DEFS, raw.priority)) actions.priority = raw.priority;
        const add = ids(raw.addLabels);
        const remove = raw.removeLabels === "all" ? "all" : ids(raw.removeLabels).filter(id => !add.includes(id));
        if (remove.length) actions.removeLabels = remove;
        if (add.length) actions.addLabels = add;
        const names = {};
        for (const key of ["fromName", "toName"]) if (typeof r[key] === "string" && r[key]) names[key] = r[key];
        return { id: r.id, from: r.from, to: r.to, on: r.on !== false, ...names, actions };
      });
  },

  /* -------------------- AS REGRAS -------------------- */
  // Sem id, cria. Devolve o id, ou null se a regra não vale
  saveAutomation(rule) {
    // O nome fica na regra, para mostrá-lo se a lista for excluída
    const name = (id) => this.kanban.lists.find(l => l.id === id)?.title;
    const [clean] = this.cleanAutomations([{ ...rule, id: rule.id || this.genId("aut"), fromName: name(rule.from), toName: name(rule.to) }]);
    if (!clean) return null;
    const rules = this.kanban.automations, at = rules.findIndex(r => r.id === clean.id);
    if (at < 0) rules.push(clean);
    else rules[at] = clean;
    this.scheduleSave();
    return clean.id;
  },

  toggleAutomation(id, on) {
    const rule = this.kanban.automations.find(r => r.id === id);
    if (!rule) return;
    rule.on = !!on;
    this.scheduleSave();
  },

  deleteAutomation(id) {
    this.kanban.automations = this.kanban.automations.filter(r => r.id !== id);
    this.scheduleSave();
  },

  // O nome guardado acompanha a lista enquanto ela existe, para valer se um dia for excluída
  refreshAutomationNames() {
    for (const rule of this.kanban.automations || []) {
      for (const [end, key] of [["from", "fromName"], ["to", "toName"]]) {
        const title = this.kanban.lists.find(l => l.id === rule[end])?.title;
        if (title) rule[key] = title;
      }
    }
  },

  // A etiqueta excluída sai das regras; a que ficar sem ação aparece como parada
  dropAutomationLabel(labelId) {
    for (const { actions } of this.kanban.automations || []) {
      for (const key of ["removeLabels", "addLabels"]) {
        if (!Array.isArray(actions[key])) continue;
        actions[key] = actions[key].filter(id => id !== labelId);
        if (!actions[key].length) delete actions[key];
      }
    }
  },

  /* -------------------- CUMPRIR E DESFAZER -------------------- */
  // Onde cada cartão está, para comparar depois da mudança
  cardPlaces() {
    return new Map(this.kanban.cards.map(c => [c.id, c.listId]));
  },

  automationLook(card) {
    return { color: card.color || "", priority: card.priority || "none", labelIds: [...(card.labelIds || [])] };
  },

  applyAutomationLook(card, look) {
    if (look.color !== undefined) {
      if (look.color) card.color = look.color;
      else delete card.color;
    }
    if (look.priority !== undefined) card.priority = look.priority;
    if (look.labelIds !== undefined) card.labelIds = look.labelIds;
  },

  // Quem trocou de lista desde `places` passa pelas regras ligadas daquele caminho, na ordem delas
  runAutomations(places) {
    const rules = (this.kanban.automations || []).filter(r => r.on);
    if (!rules.length) return;
    const known = new Set(this.kanban.labels.map(l => l.id)), changes = [];
    for (const card of this.kanban.cards) {
      const from = places.get(card.id);
      if (!from || from === card.listId) continue;
      const before = this.automationLook(card);
      for (const { actions } of rules.filter(r => r.from === from && r.to === card.listId)) {
        const look = {};
        if (actions.color) look.color = actions.color === "default" ? "" : actions.color;
        if (actions.priority) look.priority = actions.priority;
        if (actions.removeLabels || actions.addLabels) {
          const remove = actions.removeLabels, add = (actions.addLabels || []).filter(id => known.has(id));
          const kept = remove === "all" ? [] : (card.labelIds || []).filter(id => !remove?.includes(id));
          look.labelIds = [...new Set([...kept, ...add])];
        }
        this.applyAutomationLook(card, look);
      }
      const after = this.automationLook(card);
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      card.updatedAt = new Date().toISOString();
      changes.push({ id: card.id, before, after });
    }
    if (!changes.length) return;
    this._lastAutomation = { board: this.kanban.kanban_id, changes };
    // Entra na mesma pilha do Ctrl+Z das exclusões
    this.pushUndo({ automation: this._lastAutomation });
    this.announceAutomation?.();
  },

  // O botão Desfazer do aviso
  undoAutomation(last = this._lastAutomation) {
    if (!last || !this.restoreAutomation(last)) return false;
    this._deletions = this._deletions.filter(entry => entry.automation !== last);
    this.scheduleSave();
    // Em outra aba, redesenhar traria o Quadro para cima dela
    if (APP.activeTab === "quadro") this.renderBoardColumns();
    return true;
  },

  // Onde o cartão pode estar: no quadro, em uma lista arquivada ou guardado para o Ctrl+Z de uma exclusão
  automationCopies(id) {
    const stored = [
      ...this.kanban.cards,
      ...this.kanban.archived.flatMap(a => a.cards),
      ...this._deletions.filter(e => !e.automation).flatMap(e => [...e.listCards, ...e.cards.map(c => c.card), ...e.archived.flatMap(a => a.item.cards)])
    ];
    return stored.filter(c => c.id === id);
  },

  // Devolve cor, prioridade e etiquetas. O cartão fica onde está, e o que a pessoa mudou depois não volta atrás
  restoreAutomation(last) {
    if (last.done || last.board !== this.kanban?.kanban_id) return false;
    last.done = true;
    // A etiqueta excluída depois não volta
    const known = new Set(this.kanban.labels.map(l => l.id)), exists = (ids) => ids.filter(id => known.has(id));
    let found = 0;
    for (const { id, before, after } of last.changes) {
      for (const card of this.automationCopies(id)) {
        const now = this.automationLook(card), back = {};
        for (const key of Object.keys(before)) {
          const [is, was] = key === "labelIds" ? [exists(now[key]), exists(after[key])] : [now[key], after[key]];
          if (JSON.stringify(is) === JSON.stringify(was)) back[key] = key === "labelIds" ? exists(before[key]) : before[key];
        }
        this.applyAutomationLook(card, back);
        card.updatedAt = new Date().toISOString();
        found++;
      }
    }
    if (!found) return false;
    this.showAutomationUndone?.();
    return true;
  }
});
