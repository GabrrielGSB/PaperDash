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

    // =========================================================================
    // QUATRO OPÇÕES POR ESPAÇO: a principal e uma para Shift, Ctrl e Alt
    // Só nos menus cujo adapter traz `slotKeys` ({ shift: "Shift", ... }).
    // sections[id].variants = { id da principal: { shift: id, ctrl: id, alt: id } }
    // =========================================================================

    // Tecla cujo espaço está à mostra naquele ícone (ou nada, se é a opção principal)
    _layerOf(baseId) { return this._state?.layers[this._state.activeSection]?.[baseId] || null; },

    _setLayer(baseId, key) {
      const layers = (this._state.layers[this._state.activeSection] ||= {});
      if (key) layers[baseId] = key;
      else delete layers[baseId];
    },

    // O id à mostra na posição: a principal, a opção da tecla ou nada (espaço vazio)
    _shownId(sec, idx) {
      const base = sec.items[idx], key = this._layerOf(base);
      return key ? this._variantId(sec, base, key) : base;
    },

    // Uma opção que não existe mais conta como espaço vazio
    _variantId(sec, base, key) {
      const id = sec.variants?.[base]?.[key];
      return id && this._getCatalogMap().has(id) ? id : null;
    },

    _deleteVariant(sec, itemId) {
      for (const [base, slot] of Object.entries(sec.variants || {})) {
        for (const key of Object.keys(slot)) if (slot[key] === itemId) delete slot[key];
        if (!Object.keys(slot).length) delete sec.variants[base];
      }
    },

    // Tira um ícone da seção. Se era a opção principal de um espaço com outras, a primeira delas assume o lugar
    _takeOut(sec, itemId) {
      this._deleteVariant(sec, itemId);
      const idx = sec.items.indexOf(itemId);
      if (idx < 0) return;
      const slot = sec.variants?.[itemId];
      const key = slot && Object.keys(this._adapter.slotKeys || {}).find((k) => this._variantId(sec, itemId, k));
      if (!key) {
        sec.items.splice(idx, 1);
      } else {
        const heir = slot[key];
        delete slot[key];
        sec.items[idx] = heir;
        if (Object.keys(slot).length) sec.variants[heir] = slot;
      }
      if (slot) delete sec.variants[itemId];
      this._setLayer(itemId, null);
    },

    _putVariant({ base, key }, itemId) {
      const sec = this._draft.sections[this._state.activeSection];
      if (itemId === base) {
        if (typeof showToast === "function") showToast("Esse ícone já é a opção principal deste espaço.", "info");
        return;
      }
      this._takeOut(sec, itemId);
      ((sec.variants ||= {})[base] ||= {})[key] = itemId;
    },

    // Espaço de tecla aberto sob o ponteiro: soltar ali preenche em vez de abrir mais um setor
    _variantAt(clientX, clientY, itemId) {
      const ringEl = document.getElementById("board-radial-editor-ring");
      const sec = this._draft?.sections?.[this._state?.activeSection];
      if (!ringEl || !sec || !this._adapter?.slotKeys) return null;
      const r = ringEl.getBoundingClientRect();
      const dx = clientX - (r.left + r.width / 2), dy = clientY - (r.top + r.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist < 40 || dist > r.width / 2 + 34) return null;
      const bases = sec.items.slice(0, sec.maxItems).filter((id) => id !== itemId); // o arrastado sai do anel
      if (!bases.length) return null;
      const step = (Math.PI * 2) / bases.length;
      const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      const base = bases[Math.floor((fromTop + step / 2) / step) % bases.length], key = this._layerOf(base);
      return key ? { base, key } : null;
    },

    // Durante o arrasto: ou o espaço da tecla acende, ou o anel abre o lugar do ícone
    _showDrop(live, ev, itemId, inserting) {
      const variant = this._variantAt(ev.clientX, ev.clientY, itemId);
      live.show(variant ? null : this._computeDropInfo(ev.clientX, ev.clientY, inserting));
      document.querySelectorAll("#board-radial-editor-ring [data-ed-base]").forEach((b) =>
        b.classList.toggle("is-variant-target", !!variant && b.dataset.edBase === variant.base));
    },

    toggleLayer(idx, key) {
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      const base = this._draft?.sections?.[this._state?.activeSection]?.items[idx];
      if (!base || !this._adapter.slotKeys?.[key]) return;
      this._setLayer(base, this._layerOf(base) === key ? null : key);
      this._state.flip = base;
      this.render();
      this._state.flip = null;
      const button = document.querySelector(`#board-radial-editor-ring [data-ed-ring-idx="${idx}"]`);
      if (button) button.dataset.hovered = "true"; // o mouse continua ali, mas o ícone é outro
    },

    _bindSlotKeys() {
      const KEYS = { Shift: "shift", Control: "ctrl", Alt: "alt" };
      const move = (e) => { this._pointer = { clientX: e.clientX, clientY: e.clientY }; };
      const down = (e) => {
        const key = KEYS[e.key];
        if (!key || this._capture || this._dragging || !this._pointer || e.target.closest?.("input, select")) return;
        const idx = this._ringIndexAt({ ...this._pointer, target: document.elementFromPoint(this._pointer.clientX, this._pointer.clientY) || document.body });
        if (idx < 0) return;
        e.preventDefault(); // o Alt sozinho levaria o foco para o menu do navegador
        e.stopImmediatePropagation();
        if (!e.repeat) this.toggleLayer(idx, key);
      };
      const up = (e) => { if (e.key === "Alt") e.preventDefault(); };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("keydown", down, true);
      window.addEventListener("keyup", up, true);
      this._unbindSlotKeys = () => {
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("keydown", down, true);
        window.removeEventListener("keyup", up, true);
        this._unbindSlotKeys = this._pointer = null;
      };
    },

    _slotHint() {
      const keys = this._adapter?.slotKeys, sec = this._draft?.sections?.[this._state?.activeSection];
      if (!keys || !sec) return "";
      const catalog = this._getCatalogMap();
      const open = Object.entries(this._state.layers[this._state.activeSection] || {}).filter(([base]) => sec.items.includes(base)).pop();
      if (!open) return "Com o mouse num ícone, aperte Shift, Ctrl ou Alt para abrir outro espaço no mesmo lugar.";
      const [base, key] = open, name = (catalog.get(base)?.label || base).split(/ [•(]|: /)[0];
      return `${keys[key]} em "${name}": arraste um ícone para este espaço. ${keys[key]} de novo volta ao original.`;
    },

    open(adapter) {
      if (!adapter || typeof adapter.loadConfig !== "function" || typeof adapter.saveConfig !== "function") return;
      this.close(true);
      this._adapter = adapter;

      const saved = adapter.loadConfig() || { sections: {} };
      const draft = { sections: {}, shortcuts: { ...saved.shortcuts } };
      for (const sec of this._getEditablePages()) {
        const defItems = this._getDefaultPageItems(sec.id);
        const savedSec = saved.sections?.[sec.id];
        const items = Array.isArray(savedSec?.items)
          ? [...savedSec.items]
          : defItems.map(it => it.id);
        const variants = JSON.parse(JSON.stringify((Array.isArray(savedSec?.items) ? savedSec.variants : adapter.getDefaultVariants?.(sec.id)) || {}));
        const defMax = Math.max(12, defItems.length);
        const maxItems = Number.isFinite(Number(savedSec?.maxItems)) && Number(savedSec.maxItems) >= 3
          ? Math.min(16, Math.max(3, Math.round(Number(savedSec.maxItems))))
          : Math.min(16, defMax);
        const inside = new Set(Object.values(variants).flatMap((slot) => Object.values(slot)));
        const entry = { items: Array.isArray(savedSec?.items) ? items : items.filter((id) => !inside.has(id)), maxItems };
        if (adapter.slotKeys) entry.variants = variants;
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
            isCustomSubmenu: true,
            ...(adapter.slotKeys ? { variants: JSON.parse(JSON.stringify(savedSec.variants || {})) } : {})
          };
        }
      }
      // O anel e o arrasto contam as posições de `items`: um item salvo que já não existe (e por isso
      // não é desenhado) deslocaria todos os seguintes. Ele fica guardado à parte e volta ao salvar
      const catalog = this._getCatalogMap();
      for (const [secId, sec] of Object.entries(draft.sections)) {
        const own = new Set(this._getDefaultPageItems(secId).map(it => it.id));
        const exists = (id) => own.has(id) || catalog.has(id);
        sec.unknown = sec.items.filter(id => !exists(id));
        sec.items = [...new Set(sec.items.filter(exists))];
      }
      this._draft = draft;

      const L = this.LIMITS;
      const dims = this._clampDimensions(L.windowDefaultW, L.windowDefaultH, L.sidebarDefaultW);
      this._state = {
        activeSection: this._getEditablePages()[0]?.id || "main",
        sectionStack: [],
        layers: {}, // por seção: ícone → tecla cujo espaço está à mostra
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

      if (adapter.slotKeys) this._bindSlotKeys();
      this.render();
      if (adapter.origin) this._animateWindow(backdrop, adapter.origin, false);
    },

    // A janela cresce a partir do botão que a abriu (`origin`) e, ao fechar, volta para ele
    _animateWindow(backdrop, origin, closing) {
      const win = backdrop.querySelector(".radial-ed-win");
      if (!win || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
      const box = win.getBoundingClientRect();
      const dx = origin.x + origin.width / 2 - (box.x + box.width / 2);
      const dy = origin.y + origin.height / 2 - (box.y + box.height / 2);
      const small = { transform: `translate(${dx}px, ${dy}px) scale(${origin.width / box.width}, ${origin.height / box.height})`, opacity: 0 };
      const full = { transform: "none", opacity: 1 };
      const clear = { backgroundColor: "transparent", backdropFilter: "blur(0px)" };
      const timing = { duration: closing ? 380 : 500, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: closing ? "forwards" : "none" };
      backdrop.animate(closing ? [{}, clear] : [clear, {}], timing);
      return win.animate(closing ? [full, small] : [small, full], timing);
    },

    // silent: fecha na hora, sem voltar para o menu que a abriu
    close(silent) {
      PDSelect.close();
      this._stopCapture();
      this._unbindSlotKeys?.();
      this._dragging = false;
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      document.getElementById("board-radial-editor-ghost")?.remove();
      const backdrop = document.getElementById("board-radial-editor-backdrop");
      const { origin, onClosed } = this._adapter || {};
      if (backdrop && origin && silent !== true) {
        // Sai do caminho (sem ids nem cliques) enquanto a animação termina
        backdrop.removeAttribute("id");
        backdrop.querySelector(".radial-ed-win")?.removeAttribute("id");
        backdrop.style.pointerEvents = "none";
        const done = () => { backdrop.remove(); onClosed?.(); };
        const animation = this._animateWindow(backdrop, origin, true);
        if (animation) animation.onfinish = done;
        else done();
      } else backdrop?.remove();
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
              this._deleteVariant(otherSec, pageToken);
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

      for (const sec of Object.values(sections)) {
        if (sec.unknown?.length) sec.items = [...sec.items, ...sec.unknown];
        delete sec.unknown;
        for (const base of Object.keys(sec.variants || {})) if (!sec.items.includes(base)) delete sec.variants[base];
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
      const find = (id) => defaultMap.get(id) || catalog.get(id);
      const keyNames = this._adapter?.slotKeys;
      // Num espaço de tecla à mostra, o ícone é o da opção dele, ou um + se ainda está vazio
      const items = visibleIds.filter(find).map((base) => {
        const key = this._layerOf(base), id = key ? this._variantId(secDraft, base, key) : base;
        return { ...(id ? find(id) : { id: "", label: `Espaço vazio do ${keyNames[key]}`, icon: '<path stroke-linecap="round" d="M12 6v12M6 12h12"/>' }), base, key };
      });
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
            data-ed-base="${esc(it.base)}"
            data-swatch="${it.swatch ? "true" : "false"}"
            data-active="${it.active ? "true" : "false"}"
            title="${esc(it.label)} (${!it.id ? "arraste um ícone para cá" : `${it.id.startsWith("page:") ? "clique: abrir submenu • " : ""}arraste para mover • botão direito: ocultar ou criar atalho`}${keyNames ? ` • ${it.key ? `${keyNames[it.key]}: voltar ao original` : "Shift, Ctrl ou Alt: outros espaços"}` : ""})${this._draft.shortcuts[it.id] ? ` • atalho: ${esc(this._draft.shortcuts[it.id])}` : ""}"
            aria-label="${esc(it.label)}"
            style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px;"
            class="pdf-radial-item radial-ed-ring-item${it.id ? "" : " is-empty-slot"}${st.flip === it.base ? " is-flipping" : ""}">
            ${this._renderItemInner(it)}
            ${it.key ? `<span class="radial-slot-key">${keyNames[it.key]}</span>` : keyNames && Object.keys(keyNames).some((k) => this._variantId(secDraft, it.base, k))
              ? `<span class="radial-slot-dots" aria-hidden="true">${Object.keys(keyNames).filter((k) => this._variantId(secDraft, it.base, k)).map(() => "<i></i>").join("")}</span>` : ""}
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
        <div id="board-radial-editor-ring" class="radial-ed-ring-box" data-open="true"
          onpointerdown="RadialMenuEditor.onRingPress(event)" onpointermove="RadialMenuEditor.onRingHover(event)"
          oncontextmenu="RadialMenuEditor.onRingContext(event)">
          <div class="pdf-radial-ring"></div>
          <svg class="radial-ed-drop" viewBox="-112 -112 224 224" aria-hidden="true"></svg>
          ${itemsHtml}
          <div class="pdf-radial-hub" style="${hasExtraHub ? "gap:6px;" : ""}">
            <button type="button"
              class="pdf-radial-hub-btn"
              style="${hasExtraHub ? "width:34px; height:34px;" : ""}${!isSub ? " cursor:default;" : ""}"
              ${isSub ? `data-ed-hub="back" onclick="RadialMenuEditor.goBackSection()" title="Voltar" aria-label="Voltar"` : `tabindex="-1" aria-hidden="true"`}>
              ${hubIcon}
            </button>
            ${hasNextPage ? `
              <button type="button"
                class="pdf-radial-hub-btn"
                style="width:34px; height:34px;"
                data-ed-hub="next"
                onclick="RadialMenuEditor.enterSection('${esc(nextSecId)}')"
                title="${esc(nextMeta?.label || "Próximo submenu")}" aria-label="${esc(nextMeta?.label || "Próximo submenu")}">
                <svg class="w-4 h-4 pointer-events-none" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>
              </button>
            ` : (isDeepestSub ? `
              <button type="button"
                class="pdf-radial-hub-btn"
                style="width:34px; height:34px;"
                data-ed-hub="add"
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

      PDSelect.close(); // a lista aberta ficaria presa a um botão que vai ser refeito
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
            </div>

            <div class="radial-ed-cfg-anchor">
                <button type="button"
                  onclick="RadialMenuEditor.toggleConfigPopover(event)"
                  title="Configurações do menu circular"
                  aria-label="Configurações do menu circular"
                  data-active="${st.cfgOpen ? "true" : "false"}"
                  class="radial-ed-cfg-btn">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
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

            <button type="button"
              onclick="RadialMenuEditor.close()"
              title="Sair sem salvar"
              aria-label="Sair"
              class="radial-ed-close-btn">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>

            <div class="radial-ed-stage">
              <div class="radial-ed-stage-frame">
                ${this._buildRingHTML()}
              </div>
            </div>
            ${this._adapter?.slotKeys ? `<p class="radial-ed-hint" role="status">${esc(this._slotHint())}</p>` : ""}

            <button type="button"
              onclick="RadialMenuEditor.save()"
              class="radial-ed-save-btn" title="Salvar" aria-label="Salvar">
              <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>
            </button>
          </section>
        </div>
      `;
      initCustomSelects(win); // o mesmo drop-down dos outros módulos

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
      const id = this._createSubmenu();
      if (id) this.enterSection(id);
    },

    // Botão do miolo sob o ponteiro (voltar, próximo submenu ou criar um): soltar ali manda o ícone para lá
    _hubAt(clientX, clientY) {
      return document.elementFromPoint(clientX, clientY)?.closest("#board-radial-editor-ring [data-ed-hub]") || null;
    },

    _markHub(clientX, clientY) {
      const hub = this._hubAt(clientX, clientY);
      // A fatia fica translúcida para o botão aparecer por baixo
      document.getElementById("board-radial-editor-ghost")?.classList.toggle("is-over-hub", !!hub);
      document.querySelectorAll("#board-radial-editor-ring [data-ed-hub]").forEach((b) => b.classList.toggle("is-target", b === hub));
    },

    _moveToHub(kind, itemId, ghost) {
      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec) return;
      // A fatia se apaga sobre o botão
      ghost?.removeAttribute("id");
      ghost?.classList.add("is-landed");
      setTimeout(() => ghost?.remove(), 200);

      const stack = st.sectionStack || [];
      let targetId = kind === "back" ? stack[stack.length - 1] || "main" : kind === "next" ? this._getNextSectionId(st.activeSection, this._draft) : null;
      let target = this._draft.sections[targetId];
      // Um submenu não pode guardar o atalho para ele mesmo
      if (targetId && itemId === `page:${targetId}`) return this.render();
      if (target && !target.items.includes(itemId) && target.items.length >= target.maxItems) {
        if (target.maxItems >= 16) {
          this.render();
          return typeof showToast === "function" && showToast("Esse menu já está cheio.", "info");
        }
        target.maxItems += 1;
      }
      if (kind === "add") {
        targetId = this._createSubmenu();
        target = this._draft.sections[targetId];
      }
      if (!target) return this.render();
      const slot = sec.items.includes(itemId) ? sec.variants?.[itemId] : null;
      if (slot) {
        // O espaço vai inteiro, com as opções das teclas que o outro menu ainda não tem
        const there = new Set([...target.items, ...Object.values(target.variants || {}).flatMap((s) => Object.values(s)), `page:${targetId}`]);
        const moved = Object.fromEntries(Object.entries(slot).filter(([, id]) => !there.has(id)));
        if (!target.items.includes(itemId) && Object.keys(moved).length) (target.variants ||= {})[itemId] = moved;
        delete sec.variants[itemId];
      }
      this._deleteVariant(target, itemId);
      if (!target.items.includes(itemId)) target.items.push(itemId);
      this._takeOut(sec, itemId);
      this.render();
      const label = this._getEditablePages().find((p) => p.id === targetId)?.label || target.label || targetId;
      if (typeof showToast === "function") showToast(`Ícone movido para ${label}.`, "success");
    },

    // Cria o submenu seguinte ao atual e devolve o id dele
    _createSubmenu() {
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
      return newId;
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
        if (side) this._setSidebarWidth(side, st.sidebarW);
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

    // Muda a largura da barra; se as colunas mudarem, os ícones deslizam até o novo lugar
    _setSidebarWidth(side, width) {
      const grid = side.querySelector(".radial-ed-side-grid");
      const pills = [...side.querySelectorAll(".radial-ed-pill")];
      const columns = () => (grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0);
      const before = columns();
      const from = pills.map((p) => p.getBoundingClientRect());
      side.style.width = `${width}px`;
      if (columns() === before || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      pills.forEach((pill, i) => {
        pill.getAnimations().forEach((a) => a.id === "redistribute" && a.cancel());
        const to = pill.getBoundingClientRect();
        const dx = from[i].x - to.x, dy = from[i].y - to.y;
        if (!dx && !dy) return;
        pill.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
          { id: "redistribute", duration: 600, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      });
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
        this._setSidebarWidth(side, st.sidebarW);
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

    _spawnGhost(itemObj, clientX, clientY, scale) {
      document.getElementById("board-radial-editor-ghost")?.remove();
      const ghost = document.createElement("div");
      ghost.id = "board-radial-editor-ghost";
      ghost.className = "radial-ed-ghost";
      ghost.innerHTML = `<svg viewBox="-112 -112 224 224" aria-hidden="true"><path/></svg><span>${this._renderItemInner(itemObj)}</span>`;
      // A fatia tem a largura que o ícone terá no anel (um de fora abre mais um setor)
      const sec = this._draft?.sections?.[this._state?.activeSection];
      const count = sec ? Math.min(sec.maxItems, sec.items.length + (sec.items.includes(itemObj.id) ? 0 : 1)) : 8;
      ghost.dataset.half = Math.PI / Math.max(3, count);
      // Já nasce no tamanho certo: aplicado depois de entrar na tela, ele apareceria grande e encolheria
      if (scale) ghost.style.transform = `scale(${scale})`;
      document.body.appendChild(ghost);
      this._moveGhost(ghost, clientX, clientY);
      return ghost;
    },

    // O ponteiro segura a fatia pelo ícone; ela gira para continuar virada para fora do anel
    _moveGhost(ghost, clientX, clientY) {
      const ring = document.getElementById("board-radial-editor-ring")?.getBoundingClientRect();
      const dx = ring ? clientX - (ring.left + ring.width / 2) : 0, dy = ring ? clientY - (ring.top + ring.height / 2) : 0;
      this._drawGhost(ghost, clientX, clientY, dx || dy ? Math.atan2(dy, dx) : -Math.PI / 2, Number(ghost.dataset.half));
    },

    // Bem longe do anel, soltar oculta o ícone (o mesmo que o botão direito → Ocultar)
    _farFromRing(clientX, clientY) {
      const r = document.getElementById("board-radial-editor-ring")?.getBoundingClientRect();
      return !!r && Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2)) > r.width / 2 + 56;
    },

    _drawGhost(ghost, clientX, clientY, angle, half) {
      Object.assign(ghost, { at: { x: clientX, y: clientY, angle, half } });
      const point = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
      const a = angle - half + 0.012, b = angle + half - 0.012;
      ghost.querySelector("path").setAttribute("d", `M${point(47, a)}L${point(111, a)}A111 111 0 0 1 ${point(111, b)}L${point(47, b)}A47 47 0 0 0 ${point(47, a)}Z`);
      const svg = ghost.querySelector("svg");
      svg.style.left = `${(-112 - Math.cos(angle) * 78).toFixed(2)}px`;
      svg.style.top = `${(-112 - Math.sin(angle) * 78).toFixed(2)}px`;
      ghost.style.left = `${clientX.toFixed(2)}px`;
      ghost.style.top = `${clientY.toFixed(2)}px`;
    },

    // Entrada: já com o anel refeito, a fatia desliza de onde foi solta até o lugar dela e se desfaz sobre ele
    _landGhost(ghost, itemId) {
      if (!ghost) return;
      const ring = document.getElementById("board-radial-editor-ring");
      const buttons = [...(ring?.querySelectorAll("[data-ed-ring-idx]") || [])];
      const button = buttons.find((b) => b.dataset.edRingId === itemId);
      if (!button || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return ghost.remove();
      const r = ring.getBoundingClientRect();
      const angle = Math.atan2(parseFloat(button.style.getPropertyValue("--ry")), parseFloat(button.style.getPropertyValue("--rx")));
      const to = { x: r.left + r.width / 2 + Math.cos(angle) * 78, y: r.top + r.height / 2 + Math.sin(angle) * 78, angle, half: Math.min(Math.PI / buttons.length, Math.PI * 0.45) };
      const from = ghost.at;
      const turn = Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));
      ghost.removeAttribute("id"); // um arrasto novo não mexe nesta, que está pousando
      button.style.visibility = "hidden";
      let start = 0, done = false;
      const finish = () => {
        if (done) return;
        done = true;
        button.style.visibility = "";
        ghost.classList.add("is-landed");
        setTimeout(() => ghost.remove(), 200);
      };
      const step = (now) => {
        if (done) return;
        start ||= now;
        const t = Math.min(1, (now - start) / 260);
        const k = 1 - Math.pow(1 - t, 3);
        const mix = (a, b) => a + (b - a) * k;
        this._drawGhost(ghost, mix(from.x, to.x), mix(from.y, to.y), from.angle + turn * k, mix(from.half, to.half));
        if (t < 1) requestAnimationFrame(step);
        else finish();
      };
      requestAnimationFrame(step);
      setTimeout(finish, 600); // janela em segundo plano não roda a animação
    },

    // O alvo é o setor sob o ponteiro (do miolo até a borda), como o menu é desenhado.
    // `inserting`: um ícone de fora abre mais um setor, então a divisão já conta com ele
    _computeDropInfo(clientX, clientY, inserting = false) {
      const ringEl = document.getElementById("board-radial-editor-ring");
      if (!ringEl) return null;
      const r = ringEl.getBoundingClientRect();
      const dx = clientX - (r.left + r.width / 2), dy = clientY - (r.top + r.height / 2);
      const dist = Math.hypot(dx, dy);
      // No miolo não há setor: soltar ali desiste
      if (dist < 40 || dist > r.width / 2 + 34) return null;

      const sec = this._draft?.sections?.[this._state?.activeSection];
      if (!sec) return null;
      const count = Math.min(sec.items.length, sec.maxItems);
      const slots = Math.max(1, inserting && count < sec.maxItems ? count + 1 : count);
      const step = (Math.PI * 2) / slots;
      // O primeiro setor é centrado no topo; os outros seguem no sentido horário
      const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      const slot = Math.floor((fromTop + step / 2) / step) % slots;
      return { targetSlot: slot, hoverIdx: slot < count ? slot : -1, angle: -Math.PI / 2 + slot * step, half: Math.min(step / 2, Math.PI * 0.45) };
    },

    // Prévia ao vivo do arrasto: o anel se refaz sem o ícone que está no mouse e, perto de um setor,
    // abre ali o lugar onde ele vai cair. Devolve { show(info), stop() }
    _startLive(itemObj) {
      const ring = document.getElementById("board-radial-editor-ring");
      const sec = this._draft?.sections?.[this._state?.activeSection];
      const svg = ring?.querySelector(".radial-ed-drop");
      if (!sec || !svg) return { show() {}, stop() {} };
      const buttons = [...ring.querySelectorAll("[data-ed-ring-idx]")];
      const source = buttons.find((b) => b.dataset.edRingId === itemObj.id);
      const full = !source && buttons.length >= sec.maxItems;
      // A mecânica é compartilhada com o menu de cores dos tutoriais (radial-sectors.js)
      return window.RadialReorder({ ring, source, buttons, ghostHtml: this._renderItemInner(itemObj), full });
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
      let live = null;
      const inserting = () => !this._draft?.sections?.[this._state?.activeSection]?.items.includes(itemId);

      const onMove = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
          dragging = this._dragging = true;
          ghost = this._spawnGhost(itemObj, ev.clientX, ev.clientY, 0.25);
          live = this._startLive(itemObj);
        }
        if (!dragging) return;
        if (ghost) {
          this._moveGhost(ghost, ev.clientX, ev.clientY);
          // Como puxar de uma caixa: a fatia sai pequena e cresce conforme se afasta de onde foi pega
          const pulled = Math.min(1, Math.hypot(ev.clientX - startX, ev.clientY - startY) / 130);
          ghost.style.transform = `scale(${(0.25 + 0.75 * pulled).toFixed(3)})`;
        }
        this._showDrop(live, ev, itemId, inserting());
        this._markHub(ev.clientX, ev.clientY);
      };

      const onUp = (ev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        this._dragging = false;
        live?.stop();
        if (ghost) ghost.style.transform = "";

        if (!dragging) {
          if (hasChildren) {
            this.toggleParent(itemId);
          }
          return;
        }

        const hub = ev.type === "pointerup" && this._hubAt(ev.clientX, ev.clientY);
        if (hub) return this._moveToHub(hub.dataset.edHub, itemId, ghost);
        const variant = ev.type === "pointerup" && this._variantAt(ev.clientX, ev.clientY, itemId);
        if (variant) {
          this._putVariant(variant, itemId);
          this.render();
          return this._landGhost(ghost, itemId);
        }
        const drop = ev.type === "pointerup" && this._computeDropInfo(ev.clientX, ev.clientY, inserting());
        // Soltou fora: o anel volta como era
        if (drop) this._dropSidebarItemIntoRing(itemId, drop);
        else this.render();
        this._landGhost(ghost, itemId);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },

    _dropSidebarItemIntoRing(itemId, drop) {
      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec) return;

      this._deleteVariant(sec, itemId); // vira um espaço próprio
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
        const old = sec.items[drop.hoverIdx];
        sec.items[drop.hoverIdx] = itemId;
        // As opções das teclas são do espaço: ficam com quem entrou nele
        if (sec.variants?.[old]) {
          sec.variants[itemId] = sec.variants[old];
          delete sec.variants[old];
        }
        this.render();
        return;
      }

      this.render();
      if (typeof showToast === "function") {
        showToast(`Limite máximo de ${sec.maxItems} ícones atingido nesta seção.`, "info");
      }
    },

    // O setor inteiro pega o ícone dele, igual ao menu de verdade: os botões em si não recebem o ponteiro
    // (eles se sobrepõem e se erguem no destaque, e o clique caía no vizinho ou em nada)
    _ringIndexAt(e) {
      if (e.target.closest?.(".pdf-radial-hub")) return -1;
      const ringEl = document.getElementById("board-radial-editor-ring");
      const count = ringEl?.querySelectorAll("[data-ed-ring-idx]").length;
      if (!count) return -1;
      const r = ringEl.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist < 47 || dist > 122) return -1;
      const step = (Math.PI * 2) / count;
      const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      return Math.floor((fromTop + step / 2) / step) % count;
    },

    onRingPress(e) {
      const idx = this._ringIndexAt(e);
      if (idx >= 0) this.onRingPointerDown(e, idx);
    },

    onRingContext(e) {
      const idx = this._ringIndexAt(e);
      if (idx >= 0) this.openItemContextMenu(e, idx);
      else e.preventDefault();
    },

    // A dica e o cursor são os do setor sob o ponteiro
    onRingHover(e) {
      const ringEl = e.currentTarget;
      const idx = this._ringIndexAt(e);
      const title = idx >= 0 ? ringEl.querySelector(`[data-ed-ring-idx="${idx}"]`).title : "";
      if (ringEl.title !== title) ringEl.title = title;
      ringEl.style.cursor = idx >= 0 ? "grab" : "";
    },

    onRingPointerDown(e, fromIdx) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      document.getElementById("board-radial-editor-item-ctx")?.remove();

      const st = this._state;
      const sec = this._draft?.sections?.[st?.activeSection];
      if (!st || !sec || fromIdx < 0 || fromIdx >= sec.items.length) return;

      const base = sec.items[fromIdx], layer = this._layerOf(base);
      const itemId = this._shownId(sec, fromIdx);
      if (!itemId) return; // espaço vazio de uma tecla
      const catalog = this._getCatalogMap();
      const defaults = new Map(this._getDefaultPageItems(st.activeSection).map(it => [it.id, it]));
      const itemObj = defaults.get(itemId) || catalog.get(itemId);
      if (!itemObj) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;
      let live = null;

      const onMove = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
          dragging = this._dragging = true;
          if (layer) {
            // A opção de uma tecla sai do espaço, que volta a mostrar a principal
            this._setLayer(base, null);
            this.render();
          }
          ghost = this._spawnGhost(itemObj, ev.clientX, ev.clientY);
          live = this._startLive(itemObj);
        }
        if (!dragging) return;
        if (ghost) this._moveGhost(ghost, ev.clientX, ev.clientY);
        ghost?.classList.toggle("is-removing", this._farFromRing(ev.clientX, ev.clientY));
        this._showDrop(live, ev, itemId, !!layer);
        this._markHub(ev.clientX, ev.clientY);
      };

      const onUp = (ev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        this._dragging = false;
        live?.stop();

        if (!dragging) {
          if (itemId.startsWith("page:")) {
            const targetSection = itemId.slice(5);
            if (this._draft?.sections?.[targetSection]) {
              this.enterSection(targetSection);
            }
          }
          return;
        }
        const hub = ev.type === "pointerup" && this._hubAt(ev.clientX, ev.clientY);
        if (hub) return this._moveToHub(hub.dataset.edHub, itemId, ghost);
        if (ev.type === "pointerup" && this._farFromRing(ev.clientX, ev.clientY)) {
          // A fatia vermelha se apaga onde foi solta
          ghost?.removeAttribute("id");
          ghost?.classList.add("is-landed");
          setTimeout(() => ghost?.remove(), 200);
          return this._hide(itemId);
        }
        const variant = ev.type === "pointerup" && this._variantAt(ev.clientX, ev.clientY, itemId);
        if (variant) {
          this._putVariant(variant, itemId);
          this.render();
          return this._landGhost(ghost, itemId);
        }
        const drop = ev.type === "pointerup" && this._computeDropInfo(ev.clientX, ev.clientY, !!layer);
        if (layer) {
          if (drop) this._dropSidebarItemIntoRing(itemId, drop);
          else this.render();
          return this._landGhost(ghost, itemId);
        }
        const toIdx = drop ? Math.min(sec.items.length - 1, drop.targetSlot) : -1;
        if (toIdx >= 0 && toIdx !== fromIdx) {
          const [moved] = sec.items.splice(fromIdx, 1);
          sec.items.splice(toIdx, 0, moved);
        }
        this.render();
        this._landGhost(ghost, itemId);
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
      const top = Math.max(8, Math.min(window.innerHeight - (this._adapter.slotKeys ? 240 : 130), Math.round(e.clientY)));
      const itemId = this._shownId(sec, idx), layer = this._layerOf(sec.items[idx]);
      const shortcut = this._draft.shortcuts[itemId];
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.className = "radial-ed-ctx-menu";
      const slotButtons = Object.entries(this._adapter.slotKeys || {}).map(([key, name]) => {
        const inside = this._variantId(sec, sec.items[idx], key);
        const text = key === layer ? "Voltar ao original" : `${name}: ${inside ? this._getCatalogMap().get(inside).label.split(/ [•(]|: /)[0] : "espaço vazio"}`;
        return `<button type="button" onclick="RadialMenuEditor.toggleLayer(${idx}, '${key}')" class="radial-ed-ctx-btn"><kbd class="radial-slot-kbd">${name}</kbd><span>${esc(text.replace(`${name}: `, ""))}</span></button>`;
      }).join("");
      menu.innerHTML = !itemId ? slotButtons : `
        <button type="button" onclick="RadialMenuEditor.hideItem(${idx})" class="radial-ed-ctx-btn">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M3 3l18 18"/>
          </svg>
          <span>Ocultar</span>
        </button>
        <button type="button" onclick="RadialMenuEditor.captureShortcut(${idx})" class="radial-ed-ctx-btn">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/></svg>
          <span>${shortcut ? `Trocar atalho (${esc(shortcut)})` : "Inserir atalho"}</span>
        </button>
        ${shortcut ? `<button type="button" onclick="RadialMenuEditor.removeShortcut(${idx})" class="radial-ed-ctx-btn">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
          <span>Remover atalho</span>
        </button>` : ""}
        ${slotButtons}
      `;
      document.body.appendChild(menu);

      const onOut = (ev) => {
        if (!ev.target.closest("#board-radial-editor-item-ctx")) {
          this._stopCapture();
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
      const itemId = this._shownId(sec, idx);
      if (itemId) this._hide(itemId);
    },

    _hide(itemId) {
      this._takeOut(this._draft.sections[this._state.activeSection], itemId);
      // Item que saiu de todos os menus não fica com atalho escondido
      const inside = (s) => s.items.includes(itemId) || Object.values(s.variants || {}).some((slot) => Object.values(slot).includes(itemId));
      if (!Object.values(this._draft.sections).some(inside)) delete this._draft.shortcuts[itemId];
      this.render();
    },

    // O menu do item passa a esperar a combinação; Esc ou um clique fora desiste
    captureShortcut(idx) {
      const menu = document.getElementById("board-radial-editor-item-ctx");
      const sec = this._draft?.sections?.[this._state?.activeSection], itemId = sec && this._shownId(sec, idx);
      if (!menu || !itemId) return;
      this._stopCapture();
      menu.innerHTML = `<div class="radial-ed-capture" role="status"><b>Pressione o atalho</b><span>Ex.: H, Shift+H, Ctrl+H · Esc cancela</span></div>`;
      menu.style.left = `${Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, parseFloat(menu.style.left)))}px`;
      const onKey = (e) => {
        if (!menu.isConnected) return this._stopCapture();
        e.preventDefault();
        e.stopImmediatePropagation();
        const keys = window.RadialShortcuts?.combo(e);
        if (!keys) return;
        this._stopCapture();
        menu.remove();
        if (e.key === "Escape") return;
        // Um atalho vale para um item só
        const taken = Object.keys(this._draft.shortcuts).find((id) => id !== itemId && this._draft.shortcuts[id] === keys);
        if (taken) delete this._draft.shortcuts[taken];
        this._draft.shortcuts[itemId] = keys;
        this.render();
        if (typeof showToast === "function") {
          const name = taken && (this._getCatalogMap().get(taken)?.label || taken);
          showToast(taken ? `${keys} saiu de "${name}" e veio para este item. Salve o menu.` : `Atalho ${keys} definido. Salve o menu.`, "info");
        }
      };
      window.addEventListener("keydown", onKey, true);
      this._capture = onKey;
    },

    _stopCapture() {
      if (this._capture) window.removeEventListener("keydown", this._capture, true);
      this._capture = null;
    },

    removeShortcut(idx) {
      document.getElementById("board-radial-editor-item-ctx")?.remove();
      const sec = this._draft?.sections?.[this._state?.activeSection], itemId = sec && this._shownId(sec, idx);
      if (!itemId) return;
      delete this._draft.shortcuts[itemId];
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
    if (parentId === "page:frames") return collect(["frames"]);
    if (parentId === "page:cad") return collect(["cad", "cad-edit"]);
    if (parentId === "page:code-blocks") {
      return collect(["code-blocks", "code-extra", "code-tertiary", "code-io", "code-cond", "code-loops"]);
    }
    return [];
  },

  openRadialMenuEditor(from = {}) {
    this.closeRadialMenu();
    window.RadialMenuEditor.open({
      ...from, // { origin, onClosed }: de onde a janela surge e o que fazer quando ela volta
      editablePages: this.RADIAL_EDITABLE_PAGES,
      slotKeys: this.SLOT_KEYS,
      getDefaultVariants: (sectionId) => this.DEFAULT_SLOT_VARIANTS[sectionId],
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
    window.RadialMenuEditor.close(true);
  }
});
