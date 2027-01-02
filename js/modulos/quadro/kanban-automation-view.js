/* A tela das automações (as regras e o que elas fazem estão em kanban-automations.js): o botão na barra, o painel de regras,
   a janela de uma regra e o aviso com Desfazer. */
Object.assign(KanbanBoard, {
  AUTOMATION_ICON: '<path d="M13 3L5 13.5h6L10 21l9-10.5h-6z"/>',
  AUTOMATION_TOAST_MS: 6000,
  _autoDraft: null, // a regra que está na janela
  _autoToast: null,

  // Os botões afundados das janelas do app (o desenho é o das Configurações)
  AUTOMATION_BTN: "nav-icon-3d header-action-3d pd-set-btn",

  automationSvg(d, cls = "") {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  },

  // Uma ponta da regra: a lista de agora, a arquivada ou a que foi excluída (com o nome que a regra guardou)
  automationEnd(id, saved = "") {
    const live = this.kanban.lists.find(l => l.id === id);
    if (live) return { name: live.title, missing: "" };
    const archived = this.kanban.archived.find(a => a.list.id === id);
    if (archived) return { name: archived.list.title, missing: "arquivada" };
    return { name: saved || "Lista", missing: "excluída" };
  },

  automationState(rule) {
    const from = this.automationEnd(rule.from, rule.fromName), to = this.automationEnd(rule.to, rule.toName);
    // Sem nenhuma ação que valha (a etiqueta dela foi excluída, por exemplo), ela também está parada
    const empty = !this.automationTerms(rule.actions).length;
    return { from, to, empty, stopped: !!(from.missing || to.missing || empty) };
  },

  colorName(hex) {
    return ColorPicker.COLORS.find(c => c.hex === hex)?.label || hex;
  },

  // Uma frase curta por ação, para a linha da regra e para as fichas da janela
  automationTerms(actions) {
    const label = (id) => this.kanban.labels.find(l => l.id === id);
    const dot = (hex) => `<i class="kb-auto-dot" style="background-color:${escapeHtml(hex)}"></i>`;
    const terms = [];
    if (actions.color === "default") terms.push({ group: "color", value: actions.color, text: "Cor padrão", html: "sem cor" });
    else if (actions.color) terms.push({ group: "color", value: actions.color, text: `Cor: ${this.colorName(actions.color)}`, html: `cor ${dot(actions.color)}`, mark: dot(actions.color) });
    if (actions.priority === "none") terms.push({ group: "priority", value: "none", text: "Sem prioridade", html: "sem prioridade" });
    else if (actions.priority) {
      const name = this.PRIORITY_DEFS[actions.priority].label;
      terms.push({ group: "priority", value: actions.priority, text: `Prioridade: ${name}`, html: `prioridade ${name}`, mark: this.flagSvg(`kanban-filter-flag is-${actions.priority}`) });
    }
    if (actions.removeLabels === "all") terms.push({ group: "remove", value: "all", text: "Sem nenhuma etiqueta", html: "perde todas as etiquetas" });
    for (const [group, sign, ids] of [["remove", "−", actions.removeLabels === "all" ? [] : actions.removeLabels || []], ["add", "+", actions.addLabels || []]]) {
      for (const id of ids) {
        const found = label(id);
        if (found) terms.push({ group, value: id, text: `${sign} ${found.name}`, html: `${sign}${escapeHtml(found.name)}`, mark: dot(this.labelDotHex(found.color)) });
      }
    }
    return terms;
  },

  /* -------------------- BOTÃO -------------------- */
  buildAutomationButtonHTML() {
    const rules = this.kanban?.automations || [];
    const stopped = rules.filter(r => this.automationState(r).stopped).length;
    const on = rules.filter(r => r.on && !this.automationState(r).stopped).length;
    const name = stopped ? `Automações (${stopped} ${stopped === 1 ? "parada" : "paradas"})` : on ? `Automações (${on} ${on === 1 ? "ligada" : "ligadas"})` : "Automações";
    const badge = stopped ? '<span class="kanban-archive-badge is-warning" aria-hidden="true">!</span>'
      : on ? `<span class="kanban-archive-badge" aria-hidden="true">${on}</span>` : "";
    return `
      <button type="button" id="kanban-automation-btn" onclick="event.stopPropagation(); KanbanBoard.openAutomations(this)"
        aria-haspopup="dialog" title="${name}" aria-label="${name}" class="kanban-filter-btn${on ? " has-rules" : ""}">
        ${this.automationSvg(this.AUTOMATION_ICON)}${badge}
      </button>`;
  },

  syncAutomationButton() {
    const btn = document.getElementById("kanban-automation-btn");
    if (!btn) return;
    btn.outerHTML = this.buildAutomationButtonHTML();
    // O painel aberto continua preso ao botão, agora o novo
    if (this._listFilterAnchor !== btn) return;
    this._listFilterAnchor = document.getElementById("kanban-automation-btn");
    this._listFilterAnchor.setAttribute("aria-expanded", "true");
  },

  /* -------------------- PAINEL -------------------- */
  buildAutomationsHTML() {
    const rules = this.kanban.automations, few = this.kanban.lists.length < 2;
    const add = `<button type="button" class="${this.AUTOMATION_BTN} kb-auto-new kb-auto-primary" data-auto="new"${few ? " disabled" : ""}>+ Nova regra</button>`;
    // A cabeça das Configurações do Quadro, com o × no canto
    const head = `
      <div class="kanban-settings-head kb-auto-head">
        <div><b>Automações</b><span>Regras entre duas listas</span></div>
        <button type="button" class="radial-ed-close-btn" data-auto="close" title="Fechar" aria-label="Fechar">${this.automationSvg('<path d="M6 18L18 6M6 6l12 12"/>')}</button>
      </div>`;
    if (!rules.length) {
      return `${head}
        <div class="kb-auto-empty">
          ${this.automationSvg(this.AUTOMATION_ICON)}
          <b>Nenhuma automação ainda</b>
          <span>Mude cor, prioridade ou etiquetas sozinho quando um cartão passar de uma lista para outra.</span>
          ${add}
          ${few ? "<span>Crie pelo menos duas listas.</span>" : ""}
        </div>`;
    }
    const trash = this.LIST_MENU_ICONS.trash, pencil = '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>';
    const rows = rules.map(rule => {
      const { from, to, empty, stopped } = this.automationState(rule), id = escapeHtml(rule.id);
      const end = (e) => `<em class="kb-auto-name${e.missing ? " is-missing" : ""}" title="${escapeHtml(e.name)}">${escapeHtml(e.name)}</em>`;
      const terms = this.automationTerms(rule.actions);
      let detail = terms.slice(0, 3).map(t => t.html).join(" · ") + (terms.length > 3 ? ` · +${terms.length - 3}` : "");
      let restore = "";
      if (empty && !from.missing && !to.missing) detail = "Sem ações. Edite a regra para escolher outra.";
      else if (stopped) {
        const lost = from.missing ? from : to;
        detail = lost.missing === "arquivada"
          ? `A lista “${escapeHtml(lost.name)}” está arquivada.`
          : `A lista “${escapeHtml(lost.name)}” foi excluída. Edite a regra para escolher outra.`;
        if (lost.missing === "arquivada") restore = `<button type="button" class="${this.AUTOMATION_BTN} kb-auto-restore" data-auto="restore" data-id="${id}">Restaurar lista</button>`;
      } else if (!rule.on) detail += " · desligada";
      return `
        <div class="kb-auto-rule${stopped ? " is-stopped" : ""}" data-rule="${id}">
          <div class="kb-auto-text">
            <button type="button" role="switch" class="opt-toggle kb-auto-toggle" data-auto="toggle" data-id="${id}" aria-checked="${rule.on}"${stopped ? ' aria-disabled="true"' : ""}
              aria-label="Regra de ${escapeHtml(from.name)} para ${escapeHtml(to.name)}">
              <b class="kb-auto-path">${end(from)}<i class="kb-auto-arrow" role="img" aria-label="para">${this.automationSvg('<path d="M5 12h14M13 6l6 6-6 6"/>')}</i>${end(to)}</b>
              <span class="kb-auto-detail">${stopped ? `<i class="kb-auto-stopped">${this.automationSvg('<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>')}parada</i> ` : ""}${detail}</span>
            </button>
            ${restore}
          </div>
          <button type="button" class="${this.AUTOMATION_BTN} kb-auto-icon" data-auto="edit" data-id="${id}" title="Editar" aria-label="Editar regra">${this.automationSvg(pencil)}</button>
          <button type="button" class="${this.AUTOMATION_BTN} kb-auto-icon is-danger" data-auto="delete" data-id="${id}" title="Apagar" aria-label="Apagar regra">${this.automationSvg(trash)}</button>
        </div>`;
    }).join("");
    return `${head}
      <div class="kb-auto-list">${rows}</div>
      <div class="kb-auto-foot"><span>Vale só no sentido da seta, quando você move um cartão.</span>${add}</div>`;
  },

  openAutomations(anchor = document.getElementById("kanban-automation-btn"), focusId = "") {
    if (!anchor) return;
    const menu = this.openAnchoredMenu(anchor, "kanban-automation-menu", this.buildAutomationsHTML());
    if (!menu) return;
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", "Automações");
    const focus = (id) => (menu.querySelector(id ? `[data-rule="${CSS.escape(id)}"] button` : "button:not(:disabled)"))?.focus();
    const redraw = (id) => {
      menu.innerHTML = this.buildAutomationsHTML();
      this.syncAutomationButton();
      focus(id);
    };
    menu.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-auto]");
      if (!btn || btn.disabled) return;
      if (btn.dataset.auto === "close") {
        this.closeListFilterMenu();
        document.getElementById("kanban-automation-btn")?.focus();
        return;
      }
      const rule = this.kanban.automations.find(r => r.id === btn.dataset.id);
      if (btn.dataset.auto === "new") {
        this.closeListFilterMenu();
        this.openAutomationEditor();
      } else if (!rule) return;
      else if (btn.dataset.auto === "edit") {
        this.closeListFilterMenu();
        this.openAutomationEditor(rule.id);
      } else if (btn.dataset.auto === "delete") {
        this.closeListFilterMenu();
        this.promptDeleteAutomation(rule.id);
      } else if (btn.dataset.auto === "toggle") {
        if (this.automationState(rule).stopped) return;
        this.toggleAutomation(rule.id, !rule.on);
        redraw(rule.id);
      } else if (btn.dataset.auto === "restore") {
        this.restoreLists([rule.from, rule.to]);
        redraw(rule.id);
      }
    });
    focus(focusId);
  },

  promptDeleteAutomation(id) {
    const rule = this.kanban.automations.find(r => r.id === id);
    const text = document.getElementById("confirm-modal-text"), btn = document.getElementById("confirm-modal-btn");
    if (!rule || !text || !btn) return;
    const { from, to } = this.automationState(rule);
    text.textContent = `Apagar a regra de “${from.name}” para “${to.name}”? Os cartões não mudam.`;
    btn.onclick = () => {
      closeModal("confirm-modal");
      this.deleteAutomation(id);
      this.syncAutomationButton();
      this.openAutomations();
    };
    this.openDeleteConfirm();
  },

  /* -------------------- A JANELA DE UMA REGRA -------------------- */
  automationDraft(rule) {
    const actions = rule?.actions || {};
    const known = (ids) => (ids || []).filter(id => this.kanban.labels.some(l => l.id === id));
    const lives = (id) => (this.kanban.lists.some(l => l.id === id) ? id : "");
    return {
      id: rule?.id || "", from: lives(rule?.from), to: lives(rule?.to), on: rule ? rule.on : true,
      color: actions.color || "", priority: actions.priority || "",
      removeLabels: actions.removeLabels === "all" ? "all" : known(actions.removeLabels),
      addLabels: known(actions.addLabels)
    };
  },

  // Marcar nunca é bloqueado: a opção oposta se desmarca. Devolve o nome do grupo de onde uma etiqueta saiu, ou ""
  pickAutomationAction(draft, group, value) {
    if (group === "color" || group === "priority") {
      draft[group] = draft[group] === value ? "" : value;
      return "";
    }
    const all = this.kanban.labels.map(l => l.id);
    if (group === "remove" && value === "all") {
      draft.removeLabels = draft.removeLabels === "all" ? [] : "all";
      return "";
    }
    if (group === "remove") {
      const now = draft.removeLabels === "all" ? all.filter(id => !draft.addLabels.includes(id)) : draft.removeLabels;
      // Com "Todas" marcada, desmarcar uma mantém as outras
      if (draft.removeLabels === "all" || now.includes(value)) {
        draft.removeLabels = now.filter(id => id !== value);
        return "";
      }
      draft.removeLabels = [...now, value];
      if (!draft.addLabels.includes(value)) return "";
      draft.addLabels = draft.addLabels.filter(id => id !== value);
      return "Ganhar";
    }
    if (draft.addLabels.includes(value)) {
      draft.addLabels = draft.addLabels.filter(id => id !== value);
      return "";
    }
    draft.addLabels = [...draft.addLabels, value];
    if (draft.removeLabels === "all" || !draft.removeLabels.includes(value)) return "";
    draft.removeLabels = draft.removeLabels.filter(id => id !== value);
    return "Perder";
  },

  draftActions(draft) {
    const { color, priority, removeLabels, addLabels } = draft;
    return { ...(color ? { color } : {}), ...(priority ? { priority } : {}), ...(removeLabels.length ? { removeLabels } : {}), ...(addLabels.length ? { addLabels } : {}) };
  },

  // Por que ainda não dá para salvar, ou "" se dá
  automationMissing(draft) {
    if (!draft.from) return "Escolha a lista de origem";
    if (!draft.to) return "Escolha a lista de destino";
    if (!Object.keys(this.draftActions(draft)).length) return "Marque pelo menos uma ação";
    return "";
  },

  samePairRule(draft) {
    return this.kanban.automations.find(r => r.id !== draft.id && draft.from && r.from === draft.from && r.to === draft.to) || null;
  },

  buildAutomationChoicesHTML(draft) {
    const item = (group, value, on, inner, { radio = false, cls = "", name = "" } = {}) =>
      `<button type="button" role="menuitem${radio ? "radio" : "checkbox"}" class="kb-auto-choice${cls}" data-k="${group}:${escapeHtml(value)}" data-group="${group}" data-value="${escapeHtml(value)}"
        aria-checked="${on}"${name ? ` title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}"` : ""}>${inner}</button>`;
    const box = (radio) => `<span class="kb-auto-check${radio ? " is-radio" : ""}" aria-hidden="true">${this.checkSvg("")}</span>`;
    const row = (group, value, on, text, opts = {}) => item(group, value, on, `${box(opts.radio)}${opts.mark || ""}<span>${escapeHtml(text)}</span>`, opts);
    const section = (title, body) => `<div class="kb-auto-group" role="group" aria-label="${title}"><div class="kb-auto-group-title">${title}</div>${body}</div>`;
    const swatches = this.groupPalette().map(hex => item("color", hex, draft.color === hex, this.checkSvg(""), { radio: true, cls: " is-swatch", name: this.colorName(hex) })
      .replace('class="kb-auto-choice is-swatch"', `class="kb-auto-choice is-swatch" style="--c:${escapeHtml(hex)}"`)).join("");
    const labels = this.kanban.labels;
    const none = '<div class="kanban-filter-empty">Este quadro não tem etiquetas.</div>';
    const all = draft.removeLabels === "all";
    const dot = (l) => `<i class="kb-auto-dot" style="background-color:${this.labelDotHex(l.color)}"></i>`;
    return [
      section("Cor", `${row("color", "default", draft.color === "default", "Voltar à cor padrão", { radio: true })}<div class="kb-auto-swatches">${swatches}</div>`),
      section("Prioridade", ["none", "low", "medium", "high"].map(p => row("priority", p, draft.priority === p, p === "none" ? "Tirar a prioridade" : this.PRIORITY_DEFS[p].label,
        { radio: true, mark: p === "none" ? "" : this.flagSvg(`kanban-filter-flag is-${p}`) })).join("")),
      section("Perder etiquetas", !labels.length ? none : `${row("remove", "all", all, "Todas as etiquetas")}
        ${all ? '<div class="kb-auto-note">Todas saem; as de Ganhar entram depois</div>' : ""}
        ${labels.map(l => row("remove", l.id, all || draft.removeLabels.includes(l.id), l.name, { mark: dot(l), cls: all ? " is-implied" : "" })).join("")}`),
      section("Ganhar etiquetas", !labels.length ? none : labels.map(l => row("add", l.id, draft.addLabels.includes(l.id), l.name, { mark: dot(l) })).join(""))
    ].join("");
  },

  openAutomationEditor(ruleId = "") {
    const rule = this.kanban.automations.find(r => r.id === ruleId);
    const draft = this._autoDraft = this.automationDraft(rule);
    const boardId = this.kanban.kanban_id;
    document.getElementById("kanban-automation-modal")?.remove();
    const root = document.createElement("div");
    root.id = "kanban-automation-modal";
    root.innerHTML = `
      <div class="radial-ed-win kanban-auto-win" role="dialog" aria-modal="true" aria-labelledby="kb-auto-title">
        <button type="button" class="radial-ed-close-btn" data-act="cancel" title="Cancelar" aria-label="Cancelar">${this.automationSvg('<path d="M6 18L18 6M6 6l12 12"/>')}</button>
        <h3 id="kb-auto-title">${this.automationSvg(this.AUTOMATION_ICON)}${rule ? "Editar regra" : "Nova regra"}</h3>
        <div class="kb-auto-body">
          <div class="kb-auto-way">
            <label for="kb-auto-from">Quando um cartão sair de</label>
            <select id="kb-auto-from" class="w-full"></select>
            <span class="kb-auto-down" aria-hidden="true">${this.automationSvg('<path d="M12 5v14M6 13l6 6 6-6"/>')}</span>
            <label for="kb-auto-to">E entrar em</label>
            <select id="kb-auto-to" class="w-full"></select>
            <div class="kb-auto-hint" role="status"></div>
          </div>
          <div class="kb-auto-do">
            <span class="kb-auto-do-label">Faça isto</span>
            <button type="button" class="kb-auto-field ${this.AUTOMATION_BTN}" data-act="choices" aria-haspopup="menu" aria-expanded="false"><span></span>${this.automationSvg('<path d="M6 9l6 6 6-6"/>')}</button>
            <div class="kb-auto-chips"></div>
          </div>
        </div>
        <div class="kb-auto-actions">
          <span class="kb-auto-missing"></span>
          <button type="button" class="${this.AUTOMATION_BTN} kb-auto-cancel" data-act="cancel">Cancelar</button>
          <button type="button" class="${this.AUTOMATION_BTN} kb-auto-save kb-auto-primary" data-act="save">Salvar</button>
        </div>
      </div>
      <div class="kb-auto-pop hidden">
        <div class="kb-auto-pop-scroll" role="menu" aria-label="Ações"></div>
        <div class="kb-auto-pop-foot"><span role="status"></span><button type="button" class="${this.AUTOMATION_BTN} kb-auto-done kb-auto-primary" data-act="done">Pronto</button></div>
      </div>`;
    document.body.appendChild(root);
    const find = (q) => root.querySelector(q);
    const from = find("#kb-auto-from"), to = find("#kb-auto-to"), field = find(".kb-auto-field"), pop = find(".kb-auto-pop"), list = find(".kb-auto-pop-scroll");
    const note = find(".kb-auto-pop-foot span");
    let noteTimer = 0;

    const options = (value, other = "") => `<option value="">Escolha a lista</option>${this.kanban.lists.map(l =>
      `<option value="${escapeHtml(l.id)}"${l.id === value ? " selected" : ""}${l.id === other ? " disabled" : ""}>${escapeHtml(l.title)}${l.id === other ? " (é a fonte)" : ""}</option>`).join("")}`;
    const draw = () => {
      from.innerHTML = options(draft.from);
      to.innerHTML = options(draft.to, draft.from);
      refreshCustomSelect(from);
      refreshCustomSelect(to);
      const name = (id) => escapeHtml(this.kanban.lists.find(l => l.id === id)?.title || "");
      const twin = this.samePairRule(draft);
      find(".kb-auto-hint").innerHTML = twin
        ? `Já existe uma regra de “${name(draft.from)}” para “${name(draft.to)}”. <button type="button" class="kb-auto-link" data-act="twin">Editar a existente</button>`
        : draft.from && draft.to ? `Só neste sentido: voltar de “${name(draft.to)}” para “${name(draft.from)}” não muda nada.` : "";
      const terms = this.automationTerms(this.draftActions(draft));
      field.querySelector("span").textContent = terms.length ? `${terms.length} ${terms.length === 1 ? "ação" : "ações"}` : "Escolher ações";
      find(".kb-auto-chips").innerHTML = terms.map(t => `<span class="kb-auto-chip">${t.mark || ""}<span>${escapeHtml(t.text)}</span>
        <button type="button" data-act="drop" data-group="${t.group}" data-value="${escapeHtml(t.value)}" aria-label="Tirar: ${escapeHtml(t.text)}">×</button></span>`).join("");
      const missing = this.automationMissing(draft);
      find(".kb-auto-missing").textContent = missing;
      find(".kb-auto-save").disabled = !!missing || !!twin;
      const focused = document.activeElement?.dataset?.k, scroll = list.scrollTop;
      list.innerHTML = this.buildAutomationChoicesHTML(draft);
      list.scrollTop = scroll;
      if (focused) list.querySelector(`[data-k="${CSS.escape(focused)}"]`)?.focus();
    };

    const closePop = () => {
      pop.classList.add("hidden");
      field.setAttribute("aria-expanded", "false");
    };
    const openPop = () => {
      pop.classList.remove("hidden");
      field.setAttribute("aria-expanded", "true");
      const r = field.getBoundingClientRect(), height = pop.offsetHeight;
      const up = window.innerHeight - r.bottom - 8 < height && r.top > window.innerHeight - r.bottom;
      Object.assign(pop.style, { left: `${r.left}px`, width: `${r.width}px`, top: `${Math.max(8, up ? r.top - height - 6 : Math.min(r.bottom + 6, window.innerHeight - height - 8))}px` });
      list.querySelector("button")?.focus();
    };
    const close = (focusId = ruleId) => {
      PDSelect.close();
      clearTimeout(noteTimer);
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      this._autoDraft = null;
      if (this.kanban?.kanban_id === boardId && APP.activeTab === "quadro") this.openAutomations(undefined, focusId);
    };
    const pick = (group, value) => {
      const left = this.pickAutomationAction(draft, group, value);
      draw();
      if (!left) return;
      const name = this.kanban.labels.find(l => l.id === value)?.name || "";
      note.textContent = `“${name}” saiu de ${left}.`;
      list.querySelector(`[data-k="${CSS.escape(`${left === "Perder" ? "remove" : "add"}:${value}`)}"]`)?.classList.add("is-flash");
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => { note.textContent = ""; }, 3000);
    };

    const onKey = (e) => {
      if (PDSelect.activeSelect) return;
      const open = !pop.classList.contains("hidden");
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) return close();
        closePop();
        field.focus();
      } else if (open && e.key === "Tab") closePop();
      else if (open && /^Arrow/.test(e.key)) {
        const items = [...list.querySelectorAll("button")], at = items.indexOf(document.activeElement);
        if (at < 0) return;
        e.preventDefault();
        e.stopPropagation();
        items[(at + (/Down|Right/.test(e.key) ? 1 : items.length - 1)) % items.length].focus();
      }
    };

    from.addEventListener("change", () => {
      draft.from = from.value;
      if (draft.to === draft.from) draft.to = "";
      draw();
    });
    to.addEventListener("change", () => { draft.to = to.value; draw(); });
    root.addEventListener("pointerdown", (e) => {
      if (!pop.classList.contains("hidden") && !pop.contains(e.target) && !field.contains(e.target)) closePop();
    });
    root.addEventListener("click", (e) => {
      e.stopPropagation();
      const choice = e.target.closest(".kb-auto-choice");
      if (choice) return pick(choice.dataset.group, choice.dataset.value);
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === "cancel") close();
      else if (act === "choices") pop.classList.contains("hidden") ? openPop() : closePop();
      else if (act === "done") { closePop(); field.focus(); }
      else if (act === "drop") pick(btn.dataset.group, btn.dataset.value);
      else if (act === "twin") {
        const twin = this.samePairRule(draft);
        if (!twin) return;
        document.removeEventListener("keydown", onKey, true);
        root.remove();
        this.openAutomationEditor(twin.id);
      } else if (act === "save") {
        if (this.kanban?.kanban_id !== boardId) return close();
        const saved = this.saveAutomation({ id: draft.id, from: draft.from, to: draft.to, on: draft.on, actions: this.draftActions(draft) });
        if (!saved) return;
        this.syncAutomationButton();
        close(saved);
      }
    });
    document.addEventListener("keydown", onKey, true);
    draw();
    initCustomSelects(root);
    from._pdTrigger?.focus();
  },

  /* -------------------- O AVISO COM DESFAZER -------------------- */
  // Depois de quem moveu: o redesenho e os avisos dele já aconteceram, e este não é levado junto
  announceAutomation() {
    setTimeout(() => this.showAutomationToast(), 0);
  },

  closeAutomationToast() {
    const toast = this._autoToast;
    if (!toast) return;
    this._autoToast = null;
    clearTimeout(toast.timer);
    toast.host.remove();
  },

  showAutomationToast() {
    const last = this._lastAutomation;
    this.closeAutomationToast();
    this.syncAutomationButton();
    if (!last || last.board !== this.kanban?.kanban_id || APP.activeTab !== "quadro") return;
    for (const { id } of last.changes) {
      const el = document.querySelector(`#kanban-board-scroll [data-kanban-card-id="${CSS.escape(id)}"]`);
      if (!el) continue;
      el.classList.add("kb-automated");
      setTimeout(() => el.classList.remove("kb-automated"), 1000);
    }
    const count = last.changes.length;
    const host = document.createElement("div");
    host.id = "kanban-automation-toast";
    // Já há um aviso na tela: este fica acima dele
    if (document.querySelector("#toast-container .toast-card")) host.className = "is-raised";
    host.innerHTML = `
      <div class="toast-card is-info" role="status">
        <span class="toast-icon">${this.automationSvg(this.AUTOMATION_ICON)}</span>
        <span class="toast-text">Automação aplicada${count > 1 ? ` a ${count} cartões` : ""}</span>
        <button type="button" class="kb-auto-undo" title="Desfazer (Ctrl+Z)">Desfazer</button>
        <button type="button" class="kb-auto-x" aria-label="Fechar aviso">×</button>
        <i class="kb-auto-time" style="animation-duration:${this.AUTOMATION_TOAST_MS}ms"></i>
      </div>`;
    document.body.appendChild(host);
    const toast = this._autoToast = { host, last, timer: 0, left: this.AUTOMATION_TOAST_MS, since: 0 };
    const run = () => {
      toast.since = Date.now();
      host.classList.remove("is-paused");
      clearTimeout(toast.timer);
      toast.timer = setTimeout(() => this.closeAutomationToast(), toast.left);
    };
    const pause = () => {
      if (host.classList.contains("is-paused")) return;
      host.classList.add("is-paused");
      clearTimeout(toast.timer);
      toast.left = Math.max(1000, toast.left - (Date.now() - toast.since));
    };
    host.addEventListener("mouseenter", pause);
    host.addEventListener("focusin", pause);
    host.addEventListener("mouseleave", run);
    host.addEventListener("focusout", run);
    host.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest(".kb-auto-undo")) {
        if (this.undoAutomation(last)) return;
        this.closeAutomationToast();
        showToast("Não há mais o que desfazer.", "info");
      }
      else if (e.target.closest(".kb-auto-x")) this.closeAutomationToast();
    });
    run();
  },

  // O aviso vira "Automação desfeita" e some
  showAutomationUndone() {
    const toast = this._autoToast;
    if (!toast) return;
    clearTimeout(toast.timer);
    toast.host.innerHTML = `
      <div class="toast-card is-info" role="status">
        <span class="toast-icon">${this.checkSvg("")}</span><span class="toast-text">Automação desfeita</span>
      </div>`;
    toast.timer = setTimeout(() => this.closeAutomationToast(), 1800);
  }
});
