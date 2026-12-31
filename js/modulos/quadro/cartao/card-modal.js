/* A janela do cartão: abrir, prazo, prioridade, trecho do documento, lista de verificação, salvar e duplicar. */
Object.assign(KanbanBoard, {
  /* -------------------- MODAL DO CARTÃO -------------------- */
  bindModalExtraEvents() {
    if (this._modalPasteBound) return;
    const modal = document.getElementById("kanban-card-modal");
    if (!modal) return;
    this._modalPasteBound = true;

    // No documento, porque ao abrir o cartão nenhum campo dele tem o foco
    document.addEventListener("keydown", (ev) => this.onCardModalSaveKey(ev), true);
    window.addEventListener("focus", () => this.onCardLinkWindowReturn());
    // Uma cor pega ou apagada em qualquer lugar muda a lista da capa
    window.addEventListener("paperdash:cores", () => {
      if (this.editingCardId) this.renderModalCoverPicker();
    });
    document.addEventListener("visibilitychange", () => this.onCardLinkWindowReturn());

    modal.addEventListener("click", (ev) => {
      if (this.openModalMetaMenu && !ev.target.closest(".kb-card-meta")) {
        this.openModalMetaMenu = null;
        this.renderModalMetaRow();
      }
      if (this.coverDeleteArmedId && !ev.target.closest(".kanban-cover-swatch-wrap")) {
        this.disarmCoverDelete();
      }
    });

    modal.addEventListener("paste", (ev) => {
      if (!this.editingCardId) return;
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (const it of items) {
        if (it.type && it.type.startsWith("image/")) {
          const file = it.getAsFile();
          if (file) {
            ev.preventDefault();
            this.handleCoverImageFile(file);
            return;
          }
        }
      }
    });

    const coverField = document.getElementById("kanban-card-cover-field");
    if (coverField) {
      coverField.addEventListener("dragover", (ev) => {
        if (ev.dataTransfer?.types && Array.from(ev.dataTransfer.types).includes("Files")) {
          ev.preventDefault();
        }
      });
      coverField.addEventListener("drop", (ev) => {
        const file = ev.dataTransfer?.files?.[0];
        if (file && file.type && file.type.startsWith("image/")) {
          ev.preventDefault();
          this.handleCoverImageFile(file);
        }
      });
    }

    const descBody = document.getElementById("kanban-card-desc-body");
    if (descBody) {
      descBody.addEventListener("dragover", (ev) => {
        if (ev.dataTransfer?.types && Array.from(ev.dataTransfer.types).includes("Files")) {
          ev.preventDefault();
        }
      });
      descBody.addEventListener("drop", (ev) => {
        const file = ev.dataTransfer?.files?.[0];
        if (!file) return;
        const isMd = /\.(md|markdown)$/i.test(file.name || "") || file.type === "text/markdown";
        if (isMd) {
          ev.preventDefault();
          this.dropDescMdFile(file, ev.dataTransfer.items?.[0]);
        }
      });
    }
  },

  // O arquivo solto também fica vinculado. O acesso a ele tem de ser pedido já, antes de qualquer espera
  async dropDescMdFile(file, item) {
    const cardId = this.editingCardId;
    const linking = item && this.cardLinkSupported() ? LinkedFile.fromDrop(item) : null;
    await this.importDescMdFile(file);
    const picked = await linking?.catch(() => null);
    if (!picked || this.editingCardId !== cardId) return;
    this.attachCardLink(picked, document.getElementById("kanban-card-desc-input")?.value.trim() || "");
  },

  // Ctrl+Enter ou Shift+Enter: o mesmo que clicar em Salvar cartão, de qualquer campo da janela
  onCardModalSaveKey(ev) {
    if (ev.key !== "Enter" || !(ev.ctrlKey || ev.metaKey || ev.shiftKey) || ev.altKey || ev.isComposing) return;
    if (document.getElementById("kanban-card-modal")?.classList.contains("hidden") !== false) return;
    // Algo aberto por cima da janela cuida das próprias teclas
    const confirming = document.getElementById("confirm-modal");
    if (this.descFullscreenOpen || ColorPicker.isOpen || (confirming && !confirming.classList.contains("hidden"))) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (!ev.repeat) this.saveCardModal();
  },

  openCardModal(cardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;

    ColorPicker.close();
    this.editingCardId = card.id;
    this.modalCoverColor = card.coverImage ? "" : (card.coverColor || "");
    this.modalCoverImage = card.coverImage || "";
    this.modalPriority = card.priority || "none";
    this.modalDueDate = card.dueDate || "";
    this.openModalMetaMenu = null;
    this.coverDeleteArmedId = null;
    this.newLabelOpen = false;
    this.resetModalLabels(card);
    this.modalChecklist = Array.isArray(card.checklist)
      ? card.checklist.map(i => ({ id: i.id || this.genId("chk"), text: i.text || "", done: !!i.done }))
      : [];

    document.getElementById("kanban-card-title-input").value = card.title || "";
    document.getElementById("kanban-card-desc-input").value = card.description || "";

    const created = this.formatCreatedAt(card.createdAt);
    const createdEl = document.getElementById("kanban-card-created");
    if (createdEl) {
      createdEl.textContent = created ? `Criado em ${created}` : "";
      createdEl.classList.toggle("hidden", !created);
    }

    const refField = document.getElementById("kanban-card-ref-field");
    if (refField) refField.classList.toggle("hidden", !this.showPaperRef);

    this.bindModalExtraEvents();
    this.renderModalMetaRow();
    this.populatePaperRefSelect(card.paperRef);
    this.renderModalCoverPicker();
    this.renderModalLabelsPicker();
    this.syncNewLabelComposerUI();
    this.syncNewLabelColorBtn();
    this.renderModalChecklist();
    this.setCardDescEditMode(false);
    this.setCardDescCollapsed(false);
    this.descFullscreenOpen = false;
    document.getElementById("kanban-desc-fullscreen-overlay")?.classList.add("hidden");

    openModal("kanban-card-modal");
    this.resetCardLink(card);
    this.checkCardLink();
    // Antes da animação: preparar os campos depois de ela começar a faria engasgar nos primeiros quadros
    const modal = document.getElementById("kanban-card-modal");
    initTypingRiseMirrors(modal);
    if (typeof syncAllTypingRiseMirrors === "function") syncAllTypingRiseMirrors(modal);
    this.animateCardOpening(card.id);
  },

  formatShortDate(ymd) {
    if (!ymd) return "";
    const [, m, d] = ymd.split("-");
    return (m && d) ? `${d}/${m}` : ymd;
  },

  addDaysYmd(offsetDays) {
    const dt = new Date();
    dt.setDate(dt.getDate() + offsetDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  },

  renderModalMetaRow() {
    const host = document.getElementById("kanban-card-meta-row");
    if (!host) return;
    const prio = this.modalPriority && this.modalPriority !== "none" ? this.modalPriority : null;
    const prioClsMap = { high: "kanban-prio-high", medium: "kanban-prio-medium", low: "kanban-prio-low" };
    const dueInfo = this.getDueBadgeInfo(this.modalDueDate);
    const dueClsMap = { overdue: "kanban-due-overdue", soon: "kanban-due-soon", normal: "kanban-due-normal" };

    const prioOptions = [
      { id: "high", label: "Alta", flagCls: "is-high" },
      { id: "medium", label: "Média", flagCls: "is-medium" },
      { id: "low", label: "Baixa", flagCls: "is-low" },
      { id: "none", label: "Sem prioridade", flagCls: "is-all" }
    ];

    const todayYmd = this.addDaysYmd(0);
    const tomorrowYmd = this.addDaysYmd(1);
    const weekYmd = this.addDaysYmd(7);
    const quickDates = [
      { label: "Hoje", ymd: todayYmd },
      { label: "Amanhã", ymd: tomorrowYmd },
      { label: "Em 7 dias", ymd: weekYmd }
    ];

    host.innerHTML = `
      <div class="kb-card-meta${this.openModalMetaMenu === "priority" ? " is-open" : ""}" onclick="event.stopPropagation()">
        <button type="button" onclick="KanbanBoard.toggleModalMetaMenu('priority')"
          aria-haspopup="menu" aria-expanded="${this.openModalMetaMenu === "priority" ? "true" : "false"}"
          title="Prioridade" aria-label="Prioridade"
          class="kanban-filter-btn${prio ? ` is-active ${prioClsMap[prio] || ""}` : ""}">
          ${this.flagSvg()}
          <span class="kanban-filter-value"><span>${prio ? escapeHtml(this.PRIORITY_DEFS[prio]?.label || prio) : ""}</span></span>
        </button>
        <div class="kanban-filter-menu" role="menu">
          <div class="kanban-filter-menu-head">Prioridade</div>
          ${prioOptions.map(opt => {
            const sel = (this.modalPriority || "none") === opt.id;
            return `<button type="button" role="menuitemradio" aria-checked="${sel ? "true" : "false"}"
              onclick="KanbanBoard.setModalPriority('${opt.id}')"
              class="kanban-filter-option${sel ? " is-selected" : ""}">
              ${this.flagSvg(`kanban-filter-flag ${opt.flagCls}`)}
              <span class="kanban-filter-option-label">${opt.label}</span>
              ${this.checkSvg()}
            </button>`;
          }).join("")}
        </div>
      </div>

      <div class="kb-card-meta is-due${this.openModalMetaMenu === "due" ? " is-open" : ""}" onclick="event.stopPropagation()">
        <button type="button" onclick="KanbanBoard.toggleModalMetaMenu('due')"
          aria-haspopup="menu" aria-expanded="${this.openModalMetaMenu === "due" ? "true" : "false"}"
          title="Prazo" aria-label="Prazo"
          class="kanban-filter-btn${dueInfo ? ` is-active ${dueClsMap[dueInfo.status] || "kanban-due-normal"}` : ""}">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span class="kanban-filter-value"><span>${dueInfo ? escapeHtml(dueInfo.text) : ""}</span></span>
        </button>
        <div class="kanban-filter-menu" role="menu">
          <div class="kanban-filter-menu-head">Prazo</div>
          ${quickDates.map(q => {
            const sel = this.modalDueDate === q.ymd;
            return `<button type="button" role="menuitemradio" aria-checked="${sel ? "true" : "false"}"
              onclick="KanbanBoard.setModalDueDate('${q.ymd}')"
              class="kanban-filter-option${sel ? " is-selected" : ""}">
              <span class="kanban-filter-option-label">${q.label}</span>
              <span class="kb-card-meta-hint">${this.formatShortDate(q.ymd)}</span>
              ${this.checkSvg()}
            </button>`;
          }).join("")}
          <div class="kb-card-meta-divider"></div>
          <div class="kb-card-meta-date">
            <label for="kanban-modal-custom-date">Data específica</label>
            <input id="kanban-modal-custom-date" type="date" value="${escapeHtml(this.modalDueDate)}"
              onchange="KanbanBoard.setModalDueDate(this.value)"
              class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
          </div>
          <button type="button" role="menuitem"
            onclick="KanbanBoard.setModalDueDate('')"
            class="kanban-filter-option${!this.modalDueDate ? " is-selected" : ""}">
            <span class="kanban-filter-option-label">Sem prazo</span>
            ${this.checkSvg()}
          </button>
        </div>
      </div>
    `;
  },

  toggleModalMetaMenu(kind) {
    this.openModalMetaMenu = this.openModalMetaMenu === kind ? null : kind;
    this.renderModalMetaRow();
  },

  setModalPriority(val) {
    this.modalPriority = val || "none";
    this.openModalMetaMenu = null;
    this.renderModalMetaRow();
  },

  setModalDueDate(ymd) {
    this.modalDueDate = ymd || "";
    this.openModalMetaMenu = null;
    this.renderModalMetaRow();
  },

  populatePaperRefSelect(currentRef) {
    const sel = document.getElementById("kanban-card-ref-select");
    const goBtn = document.getElementById("kanban-card-ref-go-btn");
    if (!sel) return;

    const paper = APP.currentPaper;
    if (!paper) {
      sel.innerHTML = `<option value="">Nenhum artigo aberto</option>`;
      sel.disabled = true;
      if (goBtn) goBtn.classList.add("hidden");
      return;
    }

    sel.disabled = false;
    const sections = [...(paper.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
    const vault = paper.technical_vault || [];
    const glossary = paper.glossary || [];

    const curVal = currentRef?.kind && currentRef?.id ? `${currentRef.kind}:${currentRef.id}` : "";

    sel.innerHTML = [
      `<option value="">Nenhum vínculo</option>`,
      sections.length ? `<optgroup label="Seções">${sections.map(s => `<option value="section:${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`).join("")}</optgroup>` : "",
      vault.length ? `<optgroup label="Cofre Técnico">${vault.map(v => `<option value="vault:${escapeHtml(v.id)}">${escapeHtml(v.label || v.id)}</option>`).join("")}</optgroup>` : "",
      glossary.length ? `<optgroup label="Glossário">${glossary.map(g => `<option value="glossary:${escapeHtml(g.id)}">${escapeHtml(g.display || g.term || g.id)}</option>`).join("")}</optgroup>` : ""
    ].join("");
    sel.value = curVal;
    this.syncPaperRefGoBtn();
  },

  syncPaperRefGoBtn() {
    const sel = document.getElementById("kanban-card-ref-select");
    const goBtn = document.getElementById("kanban-card-ref-go-btn");
    if (!sel || !goBtn) return;
    goBtn.classList.toggle("hidden", !sel.value);
  },

  jumpFromModalRef() {
    const val = document.getElementById("kanban-card-ref-select")?.value || "";
    if (!val.includes(":")) return;
    const [kind, ...rest] = val.split(":");
    const id = rest.join(":");
    closeModal("kanban-card-modal");
    this.jumpToPaperRef(kind, id);
  },

  renderModalChecklist() {
    const barEl = document.getElementById("kanban-card-chk-progress");
    const txtEl = document.getElementById("kanban-card-chk-text");
    const host = document.getElementById("kanban-card-chk-list");
    if (!host) return;

    const hidden = !!this.kanban?.cards.find(c => c.id === this.editingCardId)?.checklistHidden;
    host.parentElement?.classList.toggle("hidden", hidden); // a seção inteira, com o título

    const total = this.modalChecklist.length;
    const done = this.modalChecklist.filter(i => i.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    if (barEl) barEl.style.width = `${pct}%`;
    barEl?.classList?.toggle("is-full", pct === 100);
    // A lista é refeita a cada clique: só o item que acabou de ser marcado ou criado se anima
    const just = this._justChecked;
    const added = this._justAdded;
    this._justChecked = null;
    this._justAdded = null;
    if (txtEl) txtEl.textContent = `${done}/${total} (${pct}%)`;

    if (!total) {
      host.innerHTML = `<div class="text-xs text-slate-500 dark:text-slate-400 italic py-1">Nenhum item na checklist.</div>`;
      return;
    }

    host.innerHTML = this.modalChecklist.map((item, idx) => `
      <div class="kb-chk-row${item.done ? " is-done" : ""}${just === item ? " is-just-done" : ""}${added === item ? " is-just-added" : ""}">
        <label class="kb-chk-box">
          <input type="checkbox" ${item.done ? "checked" : ""} aria-label="Concluir: ${escapeHtml(item.text)}"
            onchange="KanbanBoard.toggleChecklistItem(${idx})" />
          <svg fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>
        </label>
        <input type="text" data-typing-rise="1" value="${escapeHtml(item.text)}" aria-label="Texto do item"
          oninput="KanbanBoard.modalChecklist[${idx}].text = this.value" class="kb-chk-text" />
        <button type="button" onclick="KanbanBoard.removeChecklistItem(${idx})" title="Remover item" aria-label="Remover item" class="kb-chk-del">
          <svg fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
    `).join("");
    if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(host);
  },

  toggleChecklistItem(idx) {
    const item = this.modalChecklist[idx];
    if (!item) return;
    item.done = !item.done;
    this._justChecked = item.done ? item : null;
    this.renderModalChecklist();
    // O foco volta à caixa, que acabou de ser refeita
    document.querySelectorAll("#kanban-card-chk-list input[type=checkbox]")[idx]?.focus({ preventScroll: true });
  },

  removeChecklistItem(idx) {
    this.modalChecklist.splice(idx, 1);
    this.renderModalChecklist();
  },

  onChecklistInputKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.addChecklistItem();
    }
  },

  addChecklistItem() {
    const inp = document.getElementById("kanban-card-chk-input");
    const text = (inp?.value || "").trim();
    if (!text) return;
    const item = { id: this.genId("chk"), text, done: false };
    this.modalChecklist.push(item);
    this._justAdded = item;
    const inputRow = inp?.closest(".flex");
    const bodyEl = inp?.closest(".kanban-card-win-body");
    const prevTop = inputRow ? inputRow.getBoundingClientRect().top : null;
    this._chkInputAnim?.cancel();
    if (inp) {
      inp.value = "";
      if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(inp, true);
      inp.focus({ preventScroll: true });
    }
    this.renderModalChecklist();
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rowRect = inputRow ? inputRow.getBoundingClientRect() : null;
    if (bodyEl && rowRect) {
      const bodyRect = bodyEl.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(bodyEl).paddingBottom) || 20;
      let deltaScroll = 0;
      if (rowRect.bottom + pad > bodyRect.bottom + 1) {
        deltaScroll = rowRect.bottom + pad - bodyRect.bottom;
      } else if (rowRect.top < bodyRect.top) {
        deltaScroll = rowRect.top - bodyRect.top - pad;
      }
      if (deltaScroll) {
        const targetTop = Math.max(0, bodyEl.scrollTop + deltaScroll);
        if (typeof bodyEl.scrollTo === "function") {
          bodyEl.scrollTo({ top: targetTop, behavior: reduce ? "auto" : "smooth" });
        } else {
          bodyEl.scrollTop = targetTop;
        }
      }
    }
    if (!reduce && inputRow && prevTop !== null && rowRect && typeof inputRow.animate === "function") {
      const dy = prevTop - rowRect.top;
      if (Math.abs(dy) >= 1) {
        const anim = inputRow.animate(
          [{ transform: `translateY(${dy}px)` }, { transform: "none" }],
          { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        );
        this._chkInputAnim = anim;
        const done = () => { if (this._chkInputAnim === anim) this._chkInputAnim = null; };
        anim.finished.then(done, done);
      }
    }
  },

  saveCardModal() {
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!card) return;

    const title = (document.getElementById("kanban-card-title-input")?.value || "").trim();
    if (!title) {
      showToast("O título do cartão não pode ficar vazio.", "error");
      document.getElementById("kanban-card-title-input")?.focus();
      return;
    }

    const description = (document.getElementById("kanban-card-desc-input")?.value || "").trim();

    card.title = title;
    card.description = description;
    this.saveModalCardLink(card);
    card.priority = this.modalPriority || "none";
    card.dueDate = this.modalDueDate || "";
    if (this.modalCoverImage) {
      card.coverImage = this.modalCoverImage;
      card.coverColor = "";
    } else {
      card.coverImage = "";
      card.coverColor = this.modalCoverColor || "";
    }
    this.saveModalLabels(card);
    card.checklist = this.modalChecklist
      .map(i => ({ id: i.id || this.genId("chk"), text: (i.text || "").trim(), done: !!i.done }))
      .filter(i => i.text);

    // Só altera paperRef se a opção "Vínculo com o artigo" estiver ligada
    if (this.showPaperRef) {
      const refRaw = document.getElementById("kanban-card-ref-select")?.value || "";
      if (refRaw && refRaw.includes(":")) {
        const [kind, ...rest] = refRaw.split(":");
        card.paperRef = { kind, id: rest.join(":") };
      } else {
        card.paperRef = null;
      }
    }

    card.updatedAt = new Date().toISOString();

    ColorPicker.close();
    this.scheduleSave();
    this.closeCardWindow();
    this.editingCardId = null;
    this.renderBoardColumns();
    showToast("Cartão atualizado.", "success");
  },

  // A cópia fica logo abaixo do original; se ele está dentro de um grupo de cartões, ela também fica
  duplicateEditingCard(cardId = this.editingCardId) {
    const src = this.kanban?.cards.find(c => c.id === cardId);
    if (!src) return;
    const siblings = src.parentId ? this.getGroupChildren(src.parentId) : this.getListCards(src.listId, false);
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = this.genId("card");
    copy.groupCollapsed = false;
    copy.title = `${src.title} (cópia)`;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = copy.createdAt;
    if (Array.isArray(copy.checklist)) {
      copy.checklist = copy.checklist.map(i => ({ ...i, id: this.genId("chk") }));
    }
    siblings.splice(siblings.indexOf(src) + 1, 0, copy);
    siblings.forEach((c, idx) => { c.order = idx; });
    this.kanban.cards.push(copy);
    this.closeCardWindow();
    this.editingCardId = null;
    this.commitCardChange();
    showToast("Cartão duplicado.", "success");
  }
});
