// PaperDash - board-radial-editor.js
// Motor reutilizável window.RadialMenuEditor (parametrizado por adapter)
// + wrappers finos em BoardEditor para manter 100% de compatibilidade.
(function (root) {
  "use strict";

  const esc = (s) => {
    if (typeof escapeHtml === "function") return escapeHtml(s);
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  const RadialMenuEditor = {
    // =========================================================================
    // LIMITES DE DIMENSÃO DA JANELA E MENU LATERAL DO EDITOR CIRCULAR (px)
    // =========================================================================
    LIMITS: {
      // Dimensões mínimas e máximas da janela flutuante
      windowMinW: 540,
      windowMaxW: 1120,
      windowMinH: 420,
      windowMaxH: 820,
      windowDefaultW: 780,
      windowDefaultH: 540,

      // Largura mínima e máxima (movimento horizontal) do menu lateral de ícones
      sidebarMinW: 150,
      sidebarMaxW: 360,
      sidebarDefaultW: 150 // abre na largura mínima
    },

    _adapter: null,
    _draft: null,
    _state: null,

    _getEditablePages() {
      const pages = this._adapter?.editablePages;
      return Array.isArray(pages) && pages.length ? pages : [{ id: "main", label: "Menu Principal" }];
    },

    _getDefaultPageItems(sectionId) {
      return this._adapter?.getDefaultPageItems?.(sectionId) || [];
    },

    _getCatalogMap() {
      return this._adapter?.getCatalogMap?.() || new Map();
    },

    _getSidebarTopItems() {
      if (typeof this._adapter?.getSidebarTopItems === "function") {
        return this._adapter.getSidebarTopItems() || [];
      }
      return this._getDefaultPageItems("main");
    },

    _getSidebarChildren(parentId) {
      if (typeof this._adapter?.getSidebarChildren === "function") {
        return this._adapter.getSidebarChildren(parentId) || [];
      }
      return [];
    },

    _getNextSectionId(pageId, draftOverride = null) {
      if (typeof this._adapter?.getNextSectionId === "function") {
        return this._adapter.getNextSectionId(pageId, draftOverride || this._draft) || null;
      }
      const sec = (draftOverride || this._draft)?.sections?.[pageId];
      if (sec && Object.prototype.hasOwnProperty.call(sec, "nextSectionId")) {
        return sec.nextSectionId || null;
      }
      return null;
    },

    _allowAddSubmenu() {
      return this._adapter?.allowAddSubmenu !== false;
    },

    _clampDimensions(winW, winH, sidebarW) {
      const L = this.LIMITS;
      const maxW = Math.max(L.windowMinW, Math.min(L.windowMaxW, window.innerWidth - 24));
      const maxH = Math.max(L.windowMinH, Math.min(L.windowMaxH, window.innerHeight - 24));
      const clampedW = Math.round(Math.max(L.windowMinW, Math.min(maxW, winW)));
      const clampedH = Math.round(Math.max(L.windowMinH, Math.min(maxH, winH)));
      const maxSide = Math.max(L.sidebarMinW, Math.min(L.sidebarMaxW, clampedW - 300));
      const clampedSide = Math.round(Math.max(L.sidebarMinW, Math.min(maxSide, sidebarW)));
      return { winW: clampedW, winH: clampedH, sidebarW: clampedSide };
    },

    open(adapter) {
      if (!adapter || typeof adapter.loadConfig !== "function" || typeof adapter.saveConfig !== "function") return;
      this.close();
      this._adapter = adapter;

      const saved = adapter.loadConfig() || { sections: {} };
      const draft = { sections: {} };
      for (const sec of this._getEditablePages()) {
        const defItems = this._getDefaultPageItems(sec.id);
        const savedSec = saved.sections?.[sec.id];
        const items = Array.isArray(savedSec?.items)
          ? [...savedSec.items]
          : defItems.map(it => it.id);
        const defMax = Math.max(12, defItems.length);
        const maxItems = Number.isFinite(Number(savedSec?.maxItems)) && Number(savedSec.maxItems) >= 3
          ? Math.min(16, Math.max(3, Math.round(Number(savedSec.maxItems))))
          : Math.min(16, defMax);
        const entry = { items, maxItems };
        if (savedSec && Object.prototype.hasOwnProperty.call(savedSec, "nextSectionId")) {
          entry.nextSectionId = savedSec.nextSectionId || null;
        }
        if (savedSec?.prevSectionId) entry.prevSectionId = savedSec.prevSectionId;
        if (savedSec?.label) entry.label = savedSec.label;
        draft.sections[sec.id] = entry;
      }
      if (saved.sections) {
        for (const [secId, savedSec] of Object.entries(saved.sections)) {
          if (draft.sections[secId] || !savedSec || !Array.isArray(savedSec.items)) continue;
          draft.sections[secId] = {
            items: [...savedSec.items],
            maxItems: Number.isFinite(Number(savedSec.maxItems)) ? Math.min(16, Math.max(3, Math.round(Number(savedSec.maxItems)))) : 12,
            prevSectionId: savedSec.prevSectionId || "main",
            nextSectionId: savedSec.nextSectionId || null,
            label: savedSec.label || secId,
            isCustomSubmenu: true
          };
        }
      }
      this._draft = draft;

      const L = this.LIMITS;
      const dims = this._clampDimensions(L.windowDefaultW, L.windowDefaultH, L.sidebarDefaultW);
      this._state = {
        activeSection: this._getEditablePages()[0]?.id || "main",
        sectionStack: [],
        openParentId: null,
        animateSubmenu: false,
        cfgOpen: false,
        ...dims
      };

      const ariaLabel = adapter.ariaLabel || "Editor do Menu Circular";
      const backdrop = document.createElement("div");
      backdrop.id = "board-radial-editor-backdrop";
      backdrop.className = "radial-ed-backdrop";
      backdrop.setAttribute("onpointerdown", "event.stopPropagation()");
      backdrop.setAttribute("onwheel", "event.stopPropagation()");
      backdrop.innerHTML = `<div id="board-radial-editor-win" class="radial-ed-win" role="dialog" aria-modal="true" aria-label="${esc(ariaLabel)}"></div>`;
      document.body.appendChild(backdrop);

      this.render();
    },

    close() {
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      document.getElementById("board-radial-editor-ghost")?.remove();
      document.getElementById("board-radial-editor-backdrop")?.remove();
      this._adapter = null;
      this._draft = null;
      this._state = null;
    },

    save() {
      if (!this._draft || !this._adapter) return;
      const sections = this._draft.sections;
      let removedCount = 0;

      // Remove automaticamente qualquer submenu vazio ao salvar (em cascata se necessário)
      let changed = true;
      while (changed) {
        changed = false;
        for (const [secId, sec] of Object.entries(sections)) {
          if (secId === "main" || !sec || sec.items.length > 0 || sec._prunedEmpty) continue;
          sec._prunedEmpty = true;
          removedCount++;
          changed = true;

          const nextId = this._getNextSectionId(secId, this._draft);
          for (const [otherId, otherSec] of Object.entries(sections)) {
            if (!otherSec || otherId === secId) continue;
            const otherNext = this._getNextSectionId(otherId, this._draft);
            if (otherNext === secId) {
              otherSec.nextSectionId = nextId && nextId !== otherId ? nextId : null;
              if (otherSec.nextSectionId && sections[otherSec.nextSectionId]) {
                sections[otherSec.nextSectionId].prevSectionId = otherId;
              }
            }
            if (Array.isArray(otherSec.items)) {
              const pageToken = `page:${secId}`;
              const filtered = otherSec.items.filter(id => id !== pageToken);
              if (filtered.length !== otherSec.items.length) {
                otherSec.items = filtered;
              }
            }
          }
          sec.nextSectionId = null;
        }
      }

      for (const [secId, sec] of Object.entries(sections)) {
        if (sec?._prunedEmpty) {
          delete sec._prunedEmpty;
          if (sec.isCustomSubmenu) {
            delete sections[secId];
          }
        }
      }

      const adapter = this._adapter;
      adapter.saveConfig(this._draft);
      this.close();
      if (typeof adapter.onAfterSave === "function") {
        adapter.onAfterSave();
      }
      if (typeof showToast === "function") {
        showToast(
          removedCount > 0
            ? `Menu circular salvo! (${removedCount} submenu(s) vazio(s) removido(s))`
            : "Menu circular salvo!",
          "success"
        );
      }
    },

    _renderItemInner(it) {
      if (!it) return "";
      if (typeof this._adapter?.renderItemInner === "function") {
        return this._adapter.renderItemInner(it);
      }
      if (it.rawInnerHtml) {
        return it.rawInnerHtml;
      }
      if (it.swatch) {
        return `<span class="w-5 h-5 rounded-full border border-slate-900/20 shadow-sm pointer-events-none" style="background:${it.swatch}"></span>`;
      }
      if (it.customIconHtml) {
        return `<span class="w-5 h-5 flex items-center justify-center pointer-events-none">${it.customIconHtml}</span>`;
      }
      if (it.badge) {
        return `<span class="text-[9.5px] font-bold tracking-tight leading-none pointer-events-none">${esc(it.badge)}</span>`;
      }
      return `
        <svg class="w-5 h-5 pointer-events-none" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">${it.icon || ""}</svg>
        ${it.sizeBadge ? `<span class="absolute -bottom-1 -right-1.5 px-1 py-[1px] rounded-full text-[8.5px] font-bold leading-none bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border border-white/80 dark:border-slate-900 shadow-sm pointer-events-none">${esc(it.sizeBadge)}</span>` : ""}
      `;
    },

    _buildSidebarHTML() {
      const st = this._state;
      const topItems = this._getSidebarTopItems();
      const cells = [];

      for (let i = 0; i < topItems.length; i += 2) {
        const pair = topItems.slice(i, i + 2);
        for (const it of pair) {
          const children = this._getSidebarChildren(it.id);
          const hasChildren = children.length > 0;
          const isOpen = hasChildren && st.openParentId === it.id;
          cells.push(`
            <button type="button"
              data-ed-side-id="${esc(it.id)}"
              data-has-children="${hasChildren ? "true" : "false"}"
              data-parent-open="${isOpen ? "true" : "false"}"
              onpointerdown="RadialMenuEditor.onSidebarPointerDown(event, '${esc(it.id)}', ${hasChildren})"
              title="${esc(it.label)}${hasChildren ? " (clique: submenu • arraste: adicionar)" : " (arraste para o menu)"}"
              aria-label="${esc(it.label)}"
              class="radial-ed-pill relative ${isOpen ? "is-selected-parent" : ""}">
              ${this._renderItemInner(it)}
            </button>
          `);
        }

        const openInRow = pair.find(it => it.id === st.openParentId && this._getSidebarChildren(it.id).length > 0);
        if (openInRow) {
          const children = this._getSidebarChildren(openInRow.id);
          cells.push(`
            <div id="board-radial-editor-submenu" class="radial-ed-submenu" data-open="${st.animateSubmenu ? "false" : "true"}">
              <div class="radial-ed-submenu-inner">
                <div class="radial-ed-submenu-grid">
                  ${children.map(ch => `
                    <button type="button"
                      data-ed-side-id="${esc(ch.id)}"
                      onpointerdown="RadialMenuEditor.onSidebarPointerDown(event, '${esc(ch.id)}', false)"
                      title="${esc(ch.label)}"
                      aria-label="${esc(ch.label)}"
                      class="radial-ed-pill radial-ed-pill-child relative">
                      ${this._renderItemInner(ch)}
                    </button>
                  `).join("")}
                </div>
              </div>
            </div>
          `);
        }
      }

      return `<div class="radial-ed-side-grid">${cells.join("")}</div>`;
    },

    _buildRingHTML() {
      const st = this._state;
      const secDraft = this._draft.sections[st.activeSection] || { items: [], maxItems: 12 };
      const catalog = this._getCatalogMap();
      const defaults = this._getDefaultPageItems(st.activeSection);
      const defaultMap = new Map(defaults.map(it => [it.id, it]));

      const visibleIds = secDraft.items.slice(0, secDraft.maxItems);
      const items = visibleIds.map(id => defaultMap.get(id) || catalog.get(id)).filter(Boolean);
      const radius = 78;
      const hoverShift = 8;
      const step = (Math.PI * 2) / Math.max(1, items.length);

      const itemsHtml = items.map((it, idx) => {
        const angle = -Math.PI / 2 + idx * step;
        const rx = +(Math.cos(angle) * radius).toFixed(2);
        const ry = +(Math.sin(angle) * radius).toFixed(2);
        const rxh = +(Math.cos(angle) * (radius + hoverShift)).toFixed(2);
        const ryh = +(Math.sin(angle) * (radius + hoverShift)).toFixed(2);

        return `
          <button type="button"
            data-ed-ring-idx="${idx}"
            data-ed-ring-id="${esc(it.id)}"
            data-swatch="${it.swatch ? "true" : "false"}"
            data-active="${it.active ? "true" : "false"}"
            onpointerdown="RadialMenuEditor.onRingPointerDown(event, ${idx})"
            oncontextmenu="RadialMenuEditor.openItemContextMenu(event, ${idx})"
            title="${esc(it.label)} (${it.id.startsWith("page:") ? "clique: abrir submenu • " : ""}arraste para mover • botão direito: ocultar)"
            aria-label="${esc(it.label)}"
            style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px; touch-action:none; cursor:grab;"
            class="pdf-radial-item radial-ed-ring-item">
            ${this._renderItemInner(it)}
          </button>
        `;
      }).join("");

      const isSub = st.activeSection !== "main";
      const hubIcon = isSub
        ? `<svg class="w-4 h-4 pointer-events-none" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
        : `<svg class="w-4 h-4 pointer-events-none" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;

      const nextSecId = this._getNextSectionId(st.activeSection, this._draft);
      const hasNextPage = !!(nextSecId && this._draft?.sections?.[nextSecId]);
      const isDeepestSub = isSub && !hasNextPage && this._allowAddSubmenu();
      const hasExtraHub = hasNextPage || isDeepestSub;
      const nextMeta = hasNextPage
        ? (this._getEditablePages().find(p => p.id === nextSecId) || this._draft.sections[nextSecId])
        : null;

      return `
        <div id="board-radial-editor-ring" class="radial-ed-ring-box" data-open="true">
          <div class="pdf-radial-ring"></div>
          <div id="board-radial-editor-drop-dot" class="radial-ed-drop-dot hidden"></div>
          ${itemsHtml}
          <div class="pdf-radial-hub" style="${hasExtraHub ? "gap:6px;" : ""}">
            <button type="button"
              class="pdf-radial-hub-btn"
              style="${hasExtraHub ? "width:34px; height:34px;" : ""}${!isSub ? " cursor:default;" : ""}"
              ${isSub ? `onclick="RadialMenuEditor.goBackSection()" title="Voltar" aria-label="Voltar"` : `tabindex="-1" aria-hidden="true"`}>
              ${hubIcon}
            </button>
            ${hasNextPage ? `
              <button type="button"
                class="pdf-radial-hub-btn"
                style="width:34px; height:34px;"
                onclick="RadialMenuEditor.enterSection('${esc(nextSecId)}')"
                title="${esc(nextMeta?.label || "Próximo submenu")}" aria-label="${esc(nextMeta?.label || "Próximo submenu")}">
                <svg class="w-4 h-4 pointer-events-none" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>
              </button>
            ` : (isDeepestSub ? `
              <button type="button"
                class="pdf-radial-hub-btn"
                style="width:34px; height:34px;"
                onclick="RadialMenuEditor.addSubmenu()"
                title="Adicionar novo submenu" aria-label="Adicionar novo submenu">
                <svg class="w-4 h-4 pointer-events-none" fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M5 12h14"/></svg>
              </button>
            ` : "")}
          </div>
        </div>
      `;
    },

    render() {
      const win = document.getElementById("board-radial-editor-win");
      const st = this._state;
      const draft = this._draft;
      if (!win || !st || !draft) return;

      const secDraft = draft.sections[st.activeSection] || { items: [], maxItems: 12 };
      win.style.width = `${st.winW}px`;
      win.style.height = `${st.winH}px`;

      const handles = ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map(dir =>
        `<div class="radial-ed-resize radial-ed-resize-${dir}" onpointerdown="RadialMenuEditor.startWindowResize(event, '${dir}')"></div>`
      ).join("");

      const activeMeta = this._getEditablePages().find(p => p.id === st.activeSection);
      const sectionTitle = activeMeta?.label || secDraft?.label || st.activeSection;

      win.innerHTML = `
        ${handles}
        <div class="radial-ed-shell">
          <aside id="board-radial-editor-sidebar" style="width:${st.sidebarW}px;" class="radial-ed-sidebar">
            <div class="radial-ed-side-scroll">
              ${this._buildSidebarHTML()}
            </div>
          </aside>

          <div id="board-radial-editor-splitter"
            onpointerdown="RadialMenuEditor.startSidebarResize(event)"
            title="Arraste para redimensionar o menu lateral"
            class="radial-ed-splitter"></div>

          <section class="radial-ed-main">
            <div class="radial-ed-topbar">
              <div class="flex items-center gap-2 min-w-0">
                ${this._adapter?.sectionPicker ? `<select class="radial-ed-section" aria-label="Menu que está sendo editado" onchange="RadialMenuEditor.enterSection(this.value)">${[
                    ...this._getEditablePages(), ...Object.entries(draft.sections).filter(([, s]) => s.isCustomSubmenu).map(([id, s]) => ({ id, label: s.label })),
                  ].map(p => `<option value="${esc(p.id)}"${p.id === st.activeSection ? " selected" : ""}>${esc(p.label)}</option>`).join("")}</select>`
                  : `<span class="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">${esc(sectionTitle)}</span>`}
                <span class="radial-ed-count-badge">${Math.min(secDraft.items.length, secDraft.maxItems)} / ${secDraft.maxItems}</span>
              </div>

              <div class="relative flex items-center gap-1.5 shrink-0">
                <button type="button"
                  onclick="RadialMenuEditor.toggleConfigPopover(event)"
                  title="Configurações do menu circular"
                  aria-label="Configurações do menu circular"
                  data-active="${st.cfgOpen ? "true" : "false"}"
                  class="radial-ed-icon-btn">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                  </svg>
                </button>

                <button type="button"
                  onclick="RadialMenuEditor.close()"
                  title="Sair sem salvar"
                  aria-label="Sair"
                  class="radial-ed-close-btn">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>

                ${st.cfgOpen ? `
                  <div id="board-radial-editor-cfg-menu" class="radial-ed-cfg-popover" onpointerdown="event.stopPropagation()">
                    <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Configuração da seção</div>
                    <div class="flex items-center justify-between gap-2.5">
                      <span class="text-xs font-medium text-slate-700 dark:text-slate-200">Máximo de ícones</span>
                      <div class="flex items-center gap-1">
                        <button type="button" onclick="RadialMenuEditor.stepMaxItems(-1)" class="radial-ed-step-btn">−</button>
                        <input type="number" min="3" max="16" value="${secDraft.maxItems}"
                          aria-label="Número máximo de ícones"
                          onchange="RadialMenuEditor.setMaxItems(this.value)"
                          class="radial-ed-num-input" />
                        <button type="button" onclick="RadialMenuEditor.stepMaxItems(1)" class="radial-ed-step-btn">+</button>
                      </div>
                    </div>
                  </div>
                ` : ""}
              </div>
            </div>

            <div class="radial-ed-stage">
              <div class="radial-ed-stage-frame">
                ${this._buildRingHTML()}
              </div>
            </div>

            <button type="button"
              onclick="RadialMenuEditor.save()"
              class="radial-ed-save-btn">
              SALVAR
            </button>
          </section>
        </div>
      `;

      if (st.animateSubmenu) {
        st.animateSubmenu = false;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const sub = document.getElementById("board-radial-editor-submenu");
            if (sub) sub.setAttribute("data-open", "true");
          });
        });
      }
    },

    addSubmenu() {
      if (!this._allowAddSubmenu()) return;
      const st = this._state;
      const draft = this._draft;
      if (!st || !draft?.sections) return;
      const curSec = draft.sections[st.activeSection];
      if (!curSec || st.activeSection === "main") return;

      const pages = this._getEditablePages();
      const curMeta = pages.find(p => p.id === st.activeSection);
      const curLabel = curMeta?.label || curSec.label || st.activeSection;
      const isCodeChain = st.activeSection.startsWith("code-") || curLabel.startsWith("C/C++");
      let nextLabel;
      if (isCodeChain) {
        let maxNum = 3;
        for (const [id, s] of Object.entries(draft.sections)) {
          const lbl = pages.find(p => p.id === id)?.label || s?.label || "";
          const m = lbl.match(/^C\/C\+\+\s*\((\d+)\)$/);
          if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
        }
        nextLabel = `C/C++ (${maxNum + 1})`;
      } else {
        const base = curLabel.replace(/\s*\(\d+\)$/, "");
        let count = 2;
        while (Object.values(draft.sections).some(s => s?.label === `${base} (${count})`)) {
          count++;
        }
        nextLabel = `${base} (${count})`;
      }

      const newId = `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      draft.sections[newId] = {
        items: [],
        maxItems: curSec.maxItems || 12,
        prevSectionId: st.activeSection,
        nextSectionId: null,
        label: nextLabel,
        isCustomSubmenu: true
      };
      curSec.nextSectionId = newId;
      this.enterSection(newId);
    },

    enterSection(sectionId) {
      const st = this._state;
      if (!st || !this._draft?.sections?.[sectionId]) return;
      if (st.activeSection === sectionId) return;
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      st.sectionStack = Array.isArray(st.sectionStack) ? st.sectionStack : [];
      st.sectionStack.push(st.activeSection);
      st.activeSection = sectionId;
      this.render();
    },

    goBackSection() {
      const st = this._state;
      if (!st) return;
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      const prev = Array.isArray(st.sectionStack) && st.sectionStack.length ? st.sectionStack.pop() : "main";
      st.activeSection = this._draft?.sections?.[prev] ? prev : "main";
      this.render();
    },

    toggleConfigPopover(e) {
      if (e) e.stopPropagation();
      if (!this._state) return;
      this._state.cfgOpen = !this._state.cfgOpen;
      this.render();
    },

    setMaxItems(rawVal) {
      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec) return;
      const parsed = Math.round(Number(rawVal));
      const next = Number.isFinite(parsed) ? Math.min(16, Math.max(3, parsed)) : sec.maxItems;
      sec.maxItems = next;
      if (sec.items.length > next) {
        sec.items = sec.items.slice(0, next);
      }
      this.render();
    },

    stepMaxItems(delta) {
      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec) return;
      this.setMaxItems(sec.maxItems + delta);
    },

    toggleParent(parentId) {
      const st = this._state;
      if (!st) return;
      if (st.openParentId === parentId) {
        const sub = document.getElementById("board-radial-editor-submenu");
        if (sub) {
          sub.setAttribute("data-open", "false");
          const closingId = parentId;
          setTimeout(() => {
            if (this._state && this._state.openParentId === closingId) {
              this._state.openParentId = null;
              this.render();
            }
          }, 190);
          return;
        }
        st.openParentId = null;
      } else {
        st.openParentId = parentId;
        st.animateSubmenu = true;
      }
      this.render();
    },

    // -------------------- RESIZE DA JANELA E MENU LATERAL --------------------

    startWindowResize(e, dir) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const st = this._state;
      const win = document.getElementById("board-radial-editor-win");
      const side = document.getElementById("board-radial-editor-sidebar");
      if (!st || !win) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const origW = st.winW;
      const origH = st.winH;
      const origSide = st.sidebarW;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        let targetW = origW;
        let targetH = origH;
        if (dir.includes("e")) targetW = origW + dx * 2;
        if (dir.includes("w")) targetW = origW - dx * 2;
        if (dir.includes("s")) targetH = origH + dy * 2;
        if (dir.includes("n")) targetH = origH - dy * 2;

        const clamped = this._clampDimensions(targetW, targetH, origSide);
        st.winW = clamped.winW;
        st.winH = clamped.winH;
        st.sidebarW = clamped.sidebarW;
        win.style.width = `${st.winW}px`;
        win.style.height = `${st.winH}px`;
        if (side) side.style.width = `${st.sidebarW}px`;
      };

      const onEnd = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
    },

    startSidebarResize(e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const st = this._state;
      const side = document.getElementById("board-radial-editor-sidebar");
      if (!st || !side) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const origSide = st.sidebarW;

      const onMove = (ev) => {
        const clamped = this._clampDimensions(st.winW, st.winH, origSide + (ev.clientX - startX));
        st.sidebarW = clamped.sidebarW;
        side.style.width = `${st.sidebarW}px`;
      };

      const onEnd = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
    },

    // -------------------- DRAG & DROP + CLIQUE + MENU CONTEXTO --------------------

    _spawnGhost(itemObj, clientX, clientY) {
      document.getElementById("board-radial-editor-ghost")?.remove();
      const ghost = document.createElement("div");
      ghost.id = "board-radial-editor-ghost";
      ghost.className = "radial-ed-ghost";
      ghost.style.left = `${Math.round(clientX)}px`;
      ghost.style.top = `${Math.round(clientY)}px`;
      ghost.innerHTML = this._renderItemInner(itemObj);
      document.body.appendChild(ghost);
      return ghost;
    },

    _computeDropInfo(clientX, clientY) {
      const ringEl = document.getElementById("board-radial-editor-ring");
      if (!ringEl) return null;
      const r = ringEl.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dist = Math.hypot(clientX - cx, clientY - cy);
      if (dist > r.width / 2 + 34) return null;

      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!sec) return null;

      const count = Math.min(sec.items.length, sec.maxItems);
      let hoverIdx = -1;
      let bestBtnDist = 28;
      ringEl.querySelectorAll("[data-ed-ring-idx]").forEach(btn => {
        const br = btn.getBoundingClientRect();
        const bx = br.left + br.width / 2;
        const by = br.top + br.height / 2;
        const bd = Math.hypot(clientX - bx, clientY - by);
        if (bd < bestBtnDist) {
          bestBtnDist = bd;
          hoverIdx = Number(btn.getAttribute("data-ed-ring-idx"));
        }
      });

      const rawAng = Math.atan2(clientY - cy, clientX - cx);
      let normAng = rawAng + Math.PI / 2;
      while (normAng < 0) normAng += Math.PI * 2;
      while (normAng >= Math.PI * 2) normAng -= Math.PI * 2;

      const slotCount = Math.max(1, count);
      const targetSlot = hoverIdx >= 0
        ? hoverIdx
        : Math.min(count, Math.round((normAng / (Math.PI * 2)) * slotCount) % Math.max(1, count + 1));

      const previewAngle = hoverIdx >= 0
        ? -Math.PI / 2 + hoverIdx * ((Math.PI * 2) / Math.max(1, count))
        : rawAng;

      return {
        cx,
        cy,
        hoverIdx,
        targetSlot,
        previewX: Math.round(r.width / 2 + Math.cos(previewAngle) * 78),
        previewY: Math.round(r.height / 2 + Math.sin(previewAngle) * 78)
      };
    },

    _updateDropDot(info) {
      const dot = document.getElementById("board-radial-editor-drop-dot");
      if (!dot) return;
      if (!info) {
        dot.classList.add("hidden");
        return;
      }
      dot.style.left = `${info.previewX}px`;
      dot.style.top = `${info.previewY}px`;
      dot.classList.remove("hidden");
    },

    onSidebarPointerDown(e, itemId, hasChildren) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      document.getElementById("board-radial-editor-item-ctx")?.remove();

      const catalog = this._getCatalogMap();
      const itemObj = catalog.get(itemId);
      if (!itemObj) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;

      const onMove = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
          dragging = true;
          ghost = this._spawnGhost(itemObj, ev.clientX, ev.clientY);
        }
        if (!dragging) return;
        if (ghost) {
          ghost.style.left = `${Math.round(ev.clientX)}px`;
          ghost.style.top = `${Math.round(ev.clientY)}px`;
        }
        this._updateDropDot(this._computeDropInfo(ev.clientX, ev.clientY));
      };

      const onUp = (ev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        ghost?.remove();
        this._updateDropDot(null);

        if (!dragging) {
          if (hasChildren) {
            this.toggleParent(itemId);
          }
          return;
        }

        const drop = this._computeDropInfo(ev.clientX, ev.clientY);
        if (!drop) return;
        this._dropSidebarItemIntoRing(itemId, drop);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },

    _dropSidebarItemIntoRing(itemId, drop) {
      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec) return;

      const existingIdx = sec.items.indexOf(itemId);
      if (existingIdx >= 0) {
        sec.items.splice(existingIdx, 1);
        const insertAt = Math.max(0, Math.min(sec.items.length, drop.targetSlot));
        sec.items.splice(insertAt, 0, itemId);
        this.render();
        return;
      }

      if (sec.items.length < sec.maxItems) {
        const insertAt = Math.max(0, Math.min(sec.items.length, drop.targetSlot));
        sec.items.splice(insertAt, 0, itemId);
        this.render();
        return;
      }

      if (drop.hoverIdx >= 0 && drop.hoverIdx < sec.items.length) {
        sec.items[drop.hoverIdx] = itemId;
        this.render();
        return;
      }

      if (typeof showToast === "function") {
        showToast(`Limite máximo de ${sec.maxItems} ícones atingido nesta seção.`, "info");
      }
    },

    onRingPointerDown(e, fromIdx) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      document.getElementById("board-radial-editor-item-ctx")?.remove();

      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec || fromIdx < 0 || fromIdx >= sec.items.length) return;

      const itemId = sec.items[fromIdx];
      const catalog = this._getCatalogMap();
      const defaults = new Map(this._getDefaultPageItems(st.activeSection).map(it => [it.id, it]));
      const itemObj = defaults.get(itemId) || catalog.get(itemId);
      if (!itemObj) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;

      const onMove = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
          dragging = true;
          ghost = this._spawnGhost(itemObj, ev.clientX, ev.clientY);
          const srcBtn = document.querySelector(`#board-radial-editor-ring [data-ed-ring-idx="${fromIdx}"]`);
          if (srcBtn) srcBtn.style.opacity = "0.28";
        }
        if (!dragging) return;
        if (ghost) {
          ghost.style.left = `${Math.round(ev.clientX)}px`;
          ghost.style.top = `${Math.round(ev.clientY)}px`;
        }
        this._updateDropDot(this._computeDropInfo(ev.clientX, ev.clientY));
      };

      const onUp = (ev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        ghost?.remove();
        this._updateDropDot(null);
        const srcBtn = document.querySelector(`#board-radial-editor-ring [data-ed-ring-idx="${fromIdx}"]`);
        if (srcBtn) srcBtn.style.opacity = "";

        if (!dragging) {
          if (itemId.startsWith("page:")) {
            const targetSection = itemId.slice(5);
            if (this._draft?.sections?.[targetSection]) {
              this.enterSection(targetSection);
            }
          }
          return;
        }
        const drop = this._computeDropInfo(ev.clientX, ev.clientY);
        if (!drop) return;

        const toIdx = drop.hoverIdx >= 0 ? drop.hoverIdx : Math.min(sec.items.length - 1, drop.targetSlot);
        if (toIdx !== fromIdx && toIdx >= 0 && toIdx < sec.items.length) {
          const [moved] = sec.items.splice(fromIdx, 1);
          sec.items.splice(toIdx, 0, moved);
          this.render();
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },

    openItemContextMenu(e, idx) {
      e.preventDefault();
      e.stopPropagation();
      document.getElementById("board-radial-editor-item-ctx")?.remove();

      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec || idx < 0 || idx >= sec.items.length) return;

      const menu = document.createElement("div");
      menu.id = "board-radial-editor-item-ctx";
      menu.setAttribute("onpointerdown", "event.stopPropagation()");
      const left = Math.max(8, Math.min(window.innerWidth - 160, Math.round(e.clientX)));
      const top = Math.max(8, Math.min(window.innerHeight - 60, Math.round(e.clientY)));
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.className = "radial-ed-ctx-menu";
      menu.innerHTML = `
        <button type="button" onclick="RadialMenuEditor.hideItem(${idx})" class="radial-ed-ctx-btn">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M3 3l18 18"/>
          </svg>
          <span>Ocultar</span>
        </button>
      `;
      document.body.appendChild(menu);

      const onOut = (ev) => {
        if (!ev.target.closest("#board-radial-editor-item-ctx")) {
          document.getElementById("board-radial-editor-item-ctx")?.remove();
          window.removeEventListener("pointerdown", onOut, true);
        }
      };
      setTimeout(() => window.addEventListener("pointerdown", onOut, true), 0);
    },

    hideItem(idx) {
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec || idx < 0 || idx >= sec.items.length) return;
      sec.items.splice(idx, 1);
      this.render();
    }
  };

  root.RadialMenuEditor = RadialMenuEditor;
})(typeof window !== "undefined" ? window : globalThis);

// Wrappers de compatibilidade do BoardEditor (Lousa)
Object.assign(BoardEditor, {
  RADIAL_EDITOR_LIMITS: window.RadialMenuEditor.LIMITS,

  getRadialEditorChildren(parentId) {
    const collect = (pageIds) => {
      const seen = new Set();
      const out = [];
      for (const pid of pageIds) {
        for (const it of this.getDefaultRadialPageItems(pid)) {
          if (!it?.id || it.disabled || seen.has(it.id)) continue;
          seen.add(it.id);
          out.push(it);
        }
      }
      return out;
    };
    if (parentId === "page:shapes") return collect(["shapes", "flowchart"]);
    if (parentId === "page:arrow") return collect(["arrow"]);
    if (parentId === "page:draw") return collect(["draw"]);
    if (parentId === "page:cad") return collect(["cad", "cad-snap"]);
    if (parentId === "page:code-blocks") {
      return collect(["code-blocks", "code-extra", "code-tertiary", "code-io", "code-cond", "code-loops"]);
    }
    return [];
  },

  openRadialMenuEditor() {
    this.closeRadialMenu();
    window.RadialMenuEditor.open({
      editablePages: this.RADIAL_EDITABLE_PAGES,
      loadConfig: () => this.loadRadialMenuConfig(),
      saveConfig: (cfg) => this.saveRadialMenuConfig(cfg),
      getDefaultPageItems: (sectionId) => this.getDefaultRadialPageItems(sectionId),
      getCatalogMap: () => this.getRadialItemCatalogMap(),
      getSidebarTopItems: () => this.getDefaultRadialPageItems("main"),
      getSidebarChildren: (parentId) => this.getRadialEditorChildren(parentId),
      getNextSectionId: (pageId, draft) => this.getRadialNextSectionId(pageId, draft),
      ariaLabel: "Editor do Menu Circular",
      allowAddSubmenu: true,
      onAfterSave: () => {
        if (this.radialOpened) {
          this.renderRadialMenu();
        }
      }
    });
  },

  closeRadialMenuEditor() {
    window.RadialMenuEditor.close();
  }
});
