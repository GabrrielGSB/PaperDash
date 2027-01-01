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

    // pointerdown vem antes do foco, e o clique põe o cursor no lugar certo; focusin cobre o teclado
    const chkList = document.getElementById("kanban-card-chk-list");
    ["pointerdown", "focusin"].forEach(type => chkList?.addEventListener(type, (ev) => this.armChecklistItemTyping(ev.target)));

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
    if (this._cardMorphBusy) return;
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;

    ColorPicker.close();
    this.cancelChecklistDrag();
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
    // A rolagem não passa de um cartão para o outro
    const body = document.getElementById("kanban-card-modal")?.querySelector(".kanban-card-win-body");
    if (body) body.scrollTop = 0;
    // A descrição está escondida: o efeito de digitação dela só é preparado ao editar (setCardDescEditMode)
    const descInput = document.getElementById("kanban-card-desc-input");
    if (descInput?.dataset) delete descInput.dataset.typingRise;
    this.resetCardLink(card);
    this.checkCardLink();
    // Antes da animação: preparar os campos depois de ela começar a faria engasgar nos primeiros quadros
    const modal = document.getElementById("kanban-card-modal");
    initTypingRiseMirrors(modal);
    if (typeof syncAllTypingRiseMirrors === "function") syncAllTypingRiseMirrors(modal);
    this.animateCardOpening(card.id);
    this.startCardExitRadial?.();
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
    this.stopCardExitRadial?.();
    this.limparFadeCartao?.();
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
      <div class="kb-chk-row${item.done ? " is-done" : ""}${just === item ? " is-just-done" : ""}${added === item ? " is-just-added" : ""}" data-chk-idx="${idx}" data-chk-id="${escapeHtml(item.id)}">
        <button type="button" class="kb-chk-handle" ${total < 2 ? "disabled" : ""}
          title="Arraste para reordenar (ou use ↑ / ↓)"
          aria-label="Reordenar: ${escapeHtml(item.text)}"
          onpointerdown="KanbanBoard.startChecklistDrag(event, ${idx})"
          onkeydown="KanbanBoard.onChecklistHandleKeyDown(event, ${idx})">
          <svg fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/>
            <circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/>
            <circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/>
          </svg>
        </button>
        <label class="kb-chk-box">
          <input type="checkbox" ${item.done ? "checked" : ""} aria-label="Concluir: ${escapeHtml(item.text)}"
            onchange="KanbanBoard.toggleChecklistItem(${idx})" />
          <svg fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>
        </label>
        <input type="text" value="${escapeHtml(item.text)}" aria-label="Texto do item"
          oninput="KanbanBoard.modalChecklist[${idx}].text = this.value"
          onkeydown="KanbanBoard.onChecklistItemKeyDown(event, ${idx})" class="kb-chk-text" />
        <button type="button" onclick="KanbanBoard.removeChecklistItem(${idx})" title="Remover item" aria-label="Remover item" class="kb-chk-del">
          <svg fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
    `).join("");
  },

  // O efeito de digitação é montado só no item usado: em todos ao abrir, uma checklist longa levava segundos.
  // Montar move o campo de lugar, o que tira o foco: ele volta, com a mesma seleção
  armChecklistItemTyping(input) {
    if (!input?.classList?.contains("kb-chk-text") || input._typingRiseState || typeof attachTypingRiseMirror !== "function") return;
    const focused = document.activeElement === input;
    const { selectionStart, selectionEnd, selectionDirection } = input;
    input.dataset.typingRise = "1";
    attachTypingRiseMirror(input);
    if (!focused) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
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
    this.cancelChecklistDrag();
    this.modalChecklist.splice(idx, 1);
    this.renderModalChecklist();
  },

  // Move um item da checklist de posição e devolve o foco se pedido
  moveChecklistItem(fromIdx, toIdx, focusSelector = null) {
    const list = this.modalChecklist;
    if (!Array.isArray(list) || list.length < 2) return false;
    const from = Math.max(0, Math.min(list.length - 1, fromIdx));
    const to = Math.max(0, Math.min(list.length - 1, toIdx));
    if (from === to) return false;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    this.renderModalChecklist();
    if (focusSelector) {
      const target = document.querySelectorAll(`#kanban-card-chk-list ${focusSelector}`)[to];
      target?.focus?.({ preventScroll: true });
      target?.closest?.(".kb-chk-row")?.scrollIntoView?.({ block: "nearest" });
    }
    return true;
  },

  onChecklistHandleKeyDown(e, idx) {
    if (this.modalChecklist.length < 2) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      this.moveChecklistItem(idx, idx - 1, ".kb-chk-handle");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      this.moveChecklistItem(idx, idx + 1, ".kb-chk-handle");
    } else if (e.key === "Home") {
      e.preventDefault();
      this.moveChecklistItem(idx, 0, ".kb-chk-handle");
    } else if (e.key === "End") {
      e.preventDefault();
      this.moveChecklistItem(idx, this.modalChecklist.length - 1, ".kb-chk-handle");
    }
  },

  onChecklistItemKeyDown(e, idx) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      this.moveChecklistItem(idx, idx - 1, ".kb-chk-text");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      this.moveChecklistItem(idx, idx + 1, ".kb-chk-text");
    }
  },

  startChecklistDrag(e, idx) {
    if (this.modalChecklist.length < 2) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    this.cancelChecklistDrag();
    const row = e.currentTarget?.closest?.(".kb-chk-row");
    const host = document.getElementById("kanban-card-chk-list");
    if (!row || !host) return;
    e.preventDefault();
    const rect = row.getBoundingClientRect();
    const st = {
      pointerId: e.pointerId,
      fromIdx: idx,
      targetIdx: idx,
      startX: e.clientX,
      startY: e.clientY,
      offsetY: e.clientY - rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      host,
      row,
      handle: e.currentTarget,
      bodyEl: host.closest?.(".kanban-card-win-body") || null,
      active: false,
      ghostEl: null
    };
    st.onMove = (ev) => this.onChecklistDragMove(ev);
    st.onUp = (ev) => this.finishChecklistDrag(ev, false);
    st.onCancel = (ev) => this.finishChecklistDrag(ev, true);
    st.onKey = (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.cancelChecklistDrag();
    };
    this._chkDrag = st;
    window.addEventListener("pointermove", st.onMove);
    window.addEventListener("pointerup", st.onUp);
    window.addEventListener("pointercancel", st.onCancel);
    document.addEventListener("keydown", st.onKey, true);
  },

  activateChecklistDrag(st, clientY) {
    st.active = true;
    const ghost = st.row.cloneNode(true);
    ghost.classList.add("kb-chk-drag-ghost");
    const srcInp = st.row.querySelector?.(".kb-chk-text");
    const dstInp = ghost.querySelector?.(".kb-chk-text");
    if (srcInp && dstInp) dstInp.value = srcInp.value;
    ghost.style.width = `${st.width}px`;
    ghost.style.left = `${st.left}px`;
    ghost.style.top = `${clientY - st.offsetY}px`;
    document.body.appendChild(ghost);
    st.ghostEl = ghost;
    st.row.classList.add("is-dragging-source");
    st.host.classList.add("is-reordering");
    if (document.body) {
      document.body.style.cursor = "grabbing";
      document.body.classList.add("kb-chk-dragging");
    }
  },

  onChecklistDragMove(e) {
    const st = this._chkDrag;
    if (!st || e.pointerId !== st.pointerId) return;
    if (!st.active) {
      if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) < 4) return;
      this.activateChecklistDrag(st, e.clientY);
    }
    e.preventDefault();
    if (st.ghostEl) st.ghostEl.style.top = `${e.clientY - st.offsetY}px`;

    // Rola a janela suavemente quando o ponteiro chega perto da borda
    if (st.bodyEl) {
      const br = st.bodyEl.getBoundingClientRect();
      const edge = 44;
      if (e.clientY < br.top + edge) {
        st.bodyEl.scrollTop -= Math.ceil(((br.top + edge - e.clientY) / edge) * 10);
      } else if (e.clientY > br.bottom - edge) {
        st.bodyEl.scrollTop += Math.ceil(((e.clientY - (br.bottom - edge)) / edge) * 10);
      }
    }

    const siblings = Array.from(st.host.querySelectorAll(".kb-chk-row")).filter(el => el !== st.row);
    const midY = (e.clientY - st.offsetY) + st.height / 2;
    const restMidY = (el) => {
      const r = el.getBoundingClientRect();
      let ty = 0;
      if (typeof DOMMatrix === "function" && typeof getComputedStyle === "function") {
        const tf = getComputedStyle(el).transform;
        if (tf && tf !== "none") ty = new DOMMatrix(tf).m42;
      }
      return (r.top - ty) + r.height / 2;
    };

    let newIdx = 0;
    for (const el of siblings) {
      if (midY > restMidY(el)) newIdx++;
      else break;
    }
    if (newIdx === st.targetIdx) return;

    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const prevTops = reduce ? null : new Map(siblings.map(el => [el, el.getBoundingClientRect().top]));

    if (newIdx < siblings.length) st.host.insertBefore(st.row, siblings[newIdx]);
    else st.host.appendChild(st.row);
    st.targetIdx = newIdx;

    if (prevTops) {
      siblings.forEach(el => {
        if (typeof el.animate !== "function") return;
        const dy = prevTops.get(el) - el.getBoundingClientRect().top;
        if (Math.abs(dy) >= 1) {
          el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
            duration: 180,
            easing: "cubic-bezier(0.2, 0.8, 0.2, 1)"
          });
        }
      });
    }
  },

  finishChecklistDrag(e, cancelled = false) {
    const st = this._chkDrag;
    if (!st) return;
    if (e && e.pointerId !== undefined && e.pointerId !== st.pointerId) return;
    this._chkDrag = null;
    window.removeEventListener("pointermove", st.onMove);
    window.removeEventListener("pointerup", st.onUp);
    window.removeEventListener("pointercancel", st.onCancel);
    document.removeEventListener("keydown", st.onKey, true);
    st.ghostEl?.remove();
    st.row?.classList?.remove("is-dragging-source");
    st.host?.classList?.remove("is-reordering");
    if (document.body) {
      document.body.style.cursor = "";
      document.body.classList.remove("kb-chk-dragging");
    }
    if (!st.active) {
      if (!cancelled) st.handle?.focus?.({ preventScroll: true });
      return;
    }
    if (!cancelled && st.fromIdx !== st.targetIdx) {
      this.moveChecklistItem(st.fromIdx, st.targetIdx);
    } else {
      this.renderModalChecklist();
    }
  },

  cancelChecklistDrag() {
    if (this._chkDrag) this.finishChecklistDrag(null, true);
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
    this.cancelChecklistDrag();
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
    // Com a janela aberta, salva antes: o que foi digitado vai para o original e para a cópia
    if (cardId === this.editingCardId && document.getElementById("kanban-card-modal")?.classList.contains("hidden") === false) {
      this.saveCardModal();
      if (this.editingCardId) return; // não deu para salvar: a janela continua aberta, com o aviso
    }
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
    this.commitCardChange();
    showToast("Cartão duplicado.", "success");
  }
});
