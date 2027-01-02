/**
 * Links entre lousas: qualquer elemento pode levar a outra lousa do mesmo documento. O link fica no próprio elemento
 * (`link: { name, folderId, view }`), e por isso vai junto ao salvar, copiar, exportar e no backup, sem formato novo.
 * A lousa é achada pelo nome: mudar de pasta não quebra; renomear ou apagar, sim. `folderId` só desempata nomes iguais.
 * `view` ({ x, y, zoom }) é o ponto de partida: o que fica no meio da tela e o zoom.
 */
Object.assign(BoardEditor, {
  _linkTrail: [], // de onde se veio: [{ id, viewport }], para o Voltar
  _linkBase: null, // documento a que o caminho pertence

  /* ---------- guardar ---------- */

  // Os itens que o link da seleção atinge (um grupo inteiro é um link só)
  linkTargets() {
    return this.expandGroupSelection(this.selectedItems).map(r => this.findItem(r.kind, r.id)).filter(i => i && !this.isLocked(i) && !this.isHidden(i));
  },

  // O link que vale para um elemento: o dele ou, num grupo, o de um companheiro (que ligado antes de agrupar vale para todos).
  // Vindo de um arquivo, só serve se tiver o nome; o resto é conferido aqui, a cada uso
  // Quem pergunta por vários passa `owners` (groupLinkOwners), para a Lousa ser percorrida uma vez só
  linkOf(item, owners) {
    if (!item) return null;
    const owner = this.hasLinkName(item) ? item : item.groupId ? (owners || this.groupLinkOwners()).get(item.groupId) : null;
    return owner ? this.cleanLink(owner.link) : null;
  },

  hasLinkName(item) { return typeof item?.link?.name === "string" && !!item.link.name; },

  // De cada grupo, o membro que tem o link: Map groupId → elemento
  groupLinkOwners() {
    const out = new Map();
    for (const [, list] of this.board ? this.elementLists() : []) {
      for (const item of list) if (item.link && item.groupId && !out.has(item.groupId) && this.hasLinkName(item)) out.set(item.groupId, item);
    }
    return out;
  },

  // O primeiro selecionado que leva a algum lugar, ou null
  selectionLinked() {
    const owners = this.groupLinkOwners();
    for (const r of this.selectedItems) {
      const item = this.findItem(r.kind, r.id);
      if (item && (this.hasLinkName(item) || owners.has(item.groupId))) return { item, link: this.linkOf(item, owners) };
    }
    return null;
  },

  selectionLink() {
    return this.selectionLinked()?.link || null;
  },

  // link: { name, folderId, view }, ou null para tirar
  setSelectionLink(link) {
    const items = this.linkTargets();
    if (!items.length || (!link && !items.some(i => i.link))) return false; // travados e ocultos ficam como estão
    this.pushHistory();
    for (const item of items) {
      if (link) item.link = this.cleanLink(link);
      else delete item.link;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    return true;
  },

  cleanLink(link) {
    const { view } = link || {};
    const out = { name: String(link?.name || ""), folderId: typeof link?.folderId === "string" && link.folderId ? link.folderId : null };
    // Qual das de mesmo nome e mesma pasta: o fim do id, que vale também depois do backup em outro documento
    if (typeof link?.key === "string") out.key = link.key;
    if (link?.hideBadge === true) out.hideBadge = true;
    // Um ponto estragado (arquivo, backup) é ignorado: abre a lousa enquadrada
    if (view && [view.x, view.y, view.zoom].every(Number.isFinite) && view.zoom >= 0.01 && view.zoom <= 10) out.view = { x: Math.round(view.x), y: Math.round(view.y), zoom: Number(view.zoom.toFixed(3)) };
    return out;
  },

  toggleSelectionLinkBadge() {
    const current = this.selectionLink(), items = this.linkTargets();
    if (!current || !items.length) return false;
    const hide = !current.hideBadge;
    this.pushHistory();
    for (const item of items) {
      const base = this.hasLinkName(item) ? this.cleanLink(item.link) : this.cleanLink(current);
      if (hide) base.hideBadge = true;
      else delete base.hideBadge;
      item.link = base;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    return true;
  },

  toggleLinkBadgeDefault() {
    this.linkBadgeDefault = !this.linkBadgeDefault;
    this.savePrefs();
    if (this.settingsOpen) this.renderSettingsPopover();
    if (typeof renderAppSettingsOptions === "function" && document.getElementById("app-board-link-badge")) renderAppSettingsOptions();
  },

  linkBadgeOptionHTML(id = "board-link-badge-toggle") {
    return `<button type="button" id="${id}" role="switch" aria-checked="${this.linkBadgeDefault}" onclick="BoardEditor.toggleLinkBadgeDefault()" class="opt-toggle">
      <b>Ícone de link nos elementos</b>
      <span>Mostra o selo de link no canto dos novos elementos ligados a outra lousa.</span>
    </button>`;
  },

  boardKey(fileId) { return String(fileId).slice(BoardIndex.base().length); },

  /* ---------- achar ---------- */

  // "Pasta / Subpasta" de uma lousa, ou "" na raiz
  boardFolderPath(folderId) {
    const folders = BoardIndex.read().folders, path = [], seen = new Set();
    for (let f = folders.find(x => x.id === folderId); f && !seen.has(f.id); f = folders.find(x => x.id === f.parentId)) {
      seen.add(f.id);
      path.unshift(f.name);
    }
    return path.join(" / ");
  },

  // As lousas que um link pode ser: nenhuma (quebrado), uma, ou várias com o mesmo nome (aí se pergunta qual)
  resolveLink(link) {
    const same = BoardIndex.read().files.filter(f => f.name === link?.name);
    const there = same.filter(f => (f.folderId || null) === (link.folderId || null));
    if (there.length === 1) return there;
    const chosen = typeof link?.key === "string" && there.find(f => this.boardKey(f.id) === link.key);
    return chosen ? [chosen] : same;
  },

  // As lousas que podem ser destino, menos a aberta
  linkableBoards(search = "") {
    const clean = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), wanted = clean(search).trim(), here = this.getBoardId();
    return BoardIndex.read().files.filter(f => f.id !== here && clean(f.name).includes(wanted))
      .map(f => ({ id: f.id, name: f.name, folderId: f.folderId || null, path: this.boardFolderPath(f.folderId) }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }) || a.path.localeCompare(b.path, "pt-BR"));
  },

  /* ---------- ir e voltar ---------- */

  // O que está no meio da tela, e o zoom
  currentView() {
    const [w, h] = this.viewSize(), { panX, panY, zoom } = this.board.viewport;
    return { x: (w / 2 - panX) / zoom, y: (h / 2 - panY) / zoom, zoom };
  },

  showView(view) {
    if (!view) return;
    const [w, h] = this.viewSize();
    this.board.viewport = { panX: w / 2 - view.x * view.zoom, panY: h / 2 - view.y * view.zoom, zoom: view.zoom };
    this.applyViewportTransform();
    this.scheduleViewSave();
  },

  linkTrail() {
    if (this._linkBase !== BoardIndex.base()) {
      this._linkBase = BoardIndex.base();
      this._linkTrail = [];
    }
    return this._linkTrail;
  },
});

/* ---------- a interface dos links (visual e animação do chat DESIGN) ---------- */
(() => {
  const B = BoardEditor;
  const svg = (d, size = 16) => `<svg width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICON = {
    link: '<path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.4 1.4M14 11a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.4-1.4"/>',
    broken: '<path d="M9 7l1.7-1.7a4 4 0 0 1 5.7 0M17 11.6l2.3-2.3M15 17l-1.7 1.7a4 4 0 0 1-5.7-5.7L9 11.6M4 4l16 16"/>',
    go: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    change: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    board: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 9h8M8 14h5"/>',
    text: '<path d="M4 7V5h16v2M12 5v14m-3 0h6"/>',
    check: '<path d="M5 12l5 5L20 7"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M17.9 17.9A10.1 10.1 0 0 1 12 18c-6.5 0-10-6-10-6a18.5 18.5 0 0 1 5.1-5.1M9.9 4.2A9.1 9.1 0 0 1 12 4c6.5 0 10 6 10 6a18.5 18.5 0 0 1-2.2 3.2M14.1 14.1a3 3 0 0 1-4.2-4.2M3 3l18 18"/>'
  };
  const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const esc = s => escapeHtml(String(s));
  const named = name => `“${name}”`;

  Object.assign(B, {
    _linkPick: null,
    _jumping: false,
    _followingLink: false,
    LINK_ACTIONS: [["go", "Ir para a lousa", ICON.go], ["change", "Trocar a lousa", ICON.change], ["point", "Escolher o ponto", ICON.target], ["remove", "Remover o link", ICON.broken]],

    /* ---------- a roda e as janelas dos blocos ---------- */

    // Um elemento, ou um grupo inteiro: com vários soltos, não há um link só
    linkUnits() {
      return new Set(this.selectedItems.map(s => this.findItem(s.kind, s.id)?.groupId || `${s.kind}:${s.id}`)).size;
    },

    linkMenuItem() {
      if (!this.board || !this.selectedItems.length || !this.linkTargets().length) return false;
      const icon = `<g stroke-linecap="round" stroke-linejoin="round">${ICON.link}</g>`;
      if (this.linkUnits() > 1) return { id: "link:none", label: "Link: agrupe primeiro", disabled: true, icon };
      return this.selectionLink() ? { id: "page:link", label: "Link", active: true, icon } : { id: "link:new", label: "Link", icon };
    },

    linkActions(link = this.selectionLink()) {
      const hidden = !!link?.hideBadge;
      return [
        ...this.LINK_ACTIONS.slice(0, 3),
        ["badge", hidden ? "Mostrar ícone" : "Esconder ícone", hidden ? ICON.eye : ICON.eyeOff, hidden],
        this.LINK_ACTIONS[3]
      ];
    },

    linkPageItems() {
      const single = this.selectedItems.length === 1 && this.findItem(this.selectedItems[0].kind, this.selectedItems[0].id);
      const writes = single && this.selectedItems[0].kind === "node" && this.isTextEditableNode(single);
      return [...this.linkActions(), ...(writes ? [["text", "Editar o texto (F2)", ICON.text]] : [])]
        .map(([how, label, d, active]) => ({ id: `link:${how}`, label, ...(active ? { active: true } : {}), icon: `<g stroke-linecap="round" stroke-linejoin="round">${d}</g>` }));
    },

    runLinkAction(how) {
      if (!this.selectedItems.length) return;
      if (how === "new" || how === "change") return this.openLinkPop();
      if (how === "point") return this.startLinkPick();
      if (how === "go") return this.followLink(this.selectedItems.map(r => this.findItem(r.kind, r.id)).find(i => i?.link));
      if (how === "badge") return this.toggleSelectionLinkBadge();
      if (how === "remove" && this.setSelectionLink(null)) showToast("Link removido", "info");
      if (how === "text") this.beginNodeEdit(this.selectedItems[0].id, true);
    },

    // A faixa "Link" nas janelas que o botão direito abre nos blocos de C/C++, subfluxos e formas próprias
    addLinkStrip(menu) {
      if (!menu || menu.querySelector(".board-link-strip") || !this.linkTargets().length || this.linkUnits() > 1) return;
      const link = this.selectionLink();
      const strip = document.createElement("div");
      strip.className = "board-order-strip board-link-strip";
      strip.setAttribute("role", "group");
      strip.setAttribute("aria-label", "Link");
      strip.innerHTML = `<span>Link</span>${link
        ? this.linkActions(link).map(([how, label, d, active]) => `<button type="button" data-link="${how}" title="${label}" aria-label="${label}"${active ? ' aria-pressed="true"' : ""}>${svg(d, 15)}</button>`).join("")
        : `<button type="button" data-link="new" class="board-link-create">${svg(ICON.link, 15)}Criar link</button>`}`;
      strip.addEventListener("click", (e) => {
        e.stopPropagation();
        const how = e.target.closest("button")?.dataset.link;
        if (!how) return;
        menu.remove();
        this.runLinkAction(how);
      });
      menu.appendChild(strip);
    },

    /* ---------- a janelinha ---------- */

    openLinkPop() {
      const viewport = document.getElementById("board-viewport");
      if (!viewport || !this.linkTargets().length) return;
      this.closeLinkPop();
      this.closeRadialMenu();
      const link = this.selectionLink(), found = link && this.resolveLink(link)[0];
      const state = this._linkPop = {
        ids: this.selectedItems.map(s => ({ ...s })), had: !!link, hideBadge: link ? !!link.hideBadge : !this.linkBadgeDefault, chosen: found?.id || null, view: found ? link.view || null : null, cursor: -1, stop: new AbortController()
      };
      const el = state.el = document.createElement("div");
      el.id = "board-link-pop";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "Link para outra lousa");
      el.innerHTML = `<header>${svg(ICON.link, 16)}<b>Link para outra lousa</b><button type="button" data-link-pop="close" title="Fechar" aria-label="Fechar">✕</button></header>
        <input type="search" placeholder="Nome da lousa" aria-label="Nome da lousa" autocomplete="off" />
        <ul role="listbox" aria-label="Lousas"></ul>
        <small class="board-link-start"></small>
        <button type="button" data-link-pop="point" class="is-wide">${svg(ICON.target, 15)}Escolher ponto de início</button>
        <footer>${state.had ? '<button type="button" data-link-pop="remove" class="is-danger">Remover</button>' : ""}<button type="button" data-link-pop="ok" class="is-main">Concluir</button></footer>`;
      for (const type of ["pointerdown", "wheel", "dblclick", "contextmenu", "click"]) el.addEventListener(type, e => e.stopPropagation());
      viewport.appendChild(el);
      const input = el.querySelector("input");
      input.addEventListener("input", () => { state.cursor = -1; this.renderLinkPop(); });
      el.addEventListener("keydown", (e) => {
        e.stopPropagation(); // as teclas daqui não mexem na Lousa
        const list = this.linkableBoards(input.value);
        if (e.key === "Escape") this.closeLinkPop();
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          state.cursor = Math.max(0, Math.min(list.length - 1, state.cursor + (e.key === "ArrowDown" ? 1 : -1)));
          if (list[state.cursor]) this.chooseLinkBoard(list[state.cursor].id);
        } else if (e.key === "Enter" && e.target === input) {
          e.preventDefault();
          // Sem andar nas setas: confirma a escolhida, se ela está à vista, ou escolhe a primeira
          const next = list[state.cursor] || (list.some(f => f.id === state.chosen) ? null : list[0]);
          if (next && state.chosen !== next.id) this.chooseLinkBoard(next.id);
          else this.finishLinkPop();
        }
      });
      el.addEventListener("click", (e) => {
        const row = e.target.closest("li[data-board]"), act = e.target.closest("button")?.dataset.linkPop;
        if (row) return this.chooseLinkBoard(row.dataset.board);
        if (act === "close") this.closeLinkPop();
        else if (act === "ok") this.finishLinkPop();
        else if (act === "point") this.startLinkPick();
        else if (act === "remove") { this.closeLinkPop(); this.runLinkAction("remove"); }
      });
      document.addEventListener("pointerdown", (e) => { if (!el.contains(e.target)) this.closeLinkPop(); }, { capture: true, signal: state.stop.signal });
      this.renderLinkPop();
      this.placeLinkPop();
      if (!this.touchSeen) input.focus(); // no toque, o teclado não se abre sozinho
    },

    chooseLinkBoard(id) {
      const state = this._linkPop;
      if (!state) return;
      if (state.chosen !== id) state.view = null; // trocar de lousa apaga o ponto antigo
      state.chosen = id;
      this.renderLinkPop();
    },

    renderLinkPop() {
      const state = this._linkPop;
      if (!state) return;
      const search = state.el.querySelector("input").value, list = this.linkableBoards(search);
      state.el.querySelector("ul").innerHTML = list.map(f => `<li role="option" data-board="${esc(f.id)}" aria-selected="${f.id === state.chosen}">
          ${svg(ICON.board, 14)}<span>${esc(f.name)}</span><small title="${esc(f.path)}"><bdi>${esc(f.path || "Sem pasta")}</bdi></small>${f.id === state.chosen ? svg(ICON.check, 14) : ""}</li>`).join("")
        || `<li class="is-empty">${this.linkableBoards().length ? "Nenhuma lousa com esse nome." : "Crie outra lousa em Arquivos para poder ligar."}</li>`;
      state.el.querySelector(".board-link-start").textContent = !state.chosen ? "" : state.view ? `Início: ponto escolhido (${Math.round(state.view.zoom * 100)}%)` : "Início: a lousa inteira enquadrada";
      state.el.querySelector('[data-link-pop="ok"]').disabled = !state.chosen;
      state.el.querySelector('[data-link-pop="point"]').disabled = !state.chosen;
    },

    // Junto do elemento: à direita; sem espaço, à esquerda ou embaixo; sempre dentro da Lousa
    placeLinkPop() {
      const state = this._linkPop, box = state && this.selectionBox();
      if (!box || !Number.isFinite(box.minX)) return;
      const [vw, vh] = this.viewSize(), a = this.worldToScreen(box.minX, box.minY), b = this.worldToScreen(box.maxX, box.maxY), w = state.el.offsetWidth || 300, h = state.el.offsetHeight || 340;
      if (vw < 480) return state.el.classList.add("is-sheet");
      let left = b.x + 12, top = a.y;
      if (left + w > vw - 8) left = a.x - w - 12;
      if (left < 8) { left = a.x; top = b.y + 12; }
      state.el.style.left = `${Math.round(Math.max(8, Math.min(vw - w - 8, left)))}px`;
      state.el.style.top = `${Math.round(Math.max(8, Math.min(vh - h - 8, top)))}px`;
    },

    closeLinkPop() {
      const state = this._linkPop;
      if (!state) return;
      this._linkPop = null;
      state.stop.abort();
      state.el.remove();
    },

    finishLinkPop() {
      const state = this._linkPop, file = state && BoardIndex.read().files.find(f => f.id === state.chosen);
      if (!file) return;
      this.closeLinkPop();
      this.selectedItems = state.ids;
      this.setSelectionLink({ name: file.name, folderId: file.folderId, key: this.boardKey(file.id), view: state.view, hideBadge: state.hideBadge });
    },

    /* ---------- escolher o ponto de início ---------- */

    // Vai à outra lousa só para olhar: anda e aproxima, sem selecionar nem mudar nada
    async startLinkPick() {
      const state = this._linkPop, link = this.selectionLink();
      const file = state ? BoardIndex.read().files.find(f => f.id === state.chosen) : link && this.resolveLink(link)[0];
      if (!file) return this.openLinkPop();
      const view = state ? state.view : link.view;
      const hideBadge = state && typeof state.hideBadge === "boolean" ? state.hideBadge : (link ? !!link.hideBadge : !this.linkBadgeDefault);
      const ids = (state?.ids || this.selectedItems).map(s => ({ ...s }));
      this.closeLinkPop();
      this.closeRadialMenu();
      // O Desfazer desta lousa volta junto: só se vai olhar a outra
      this.settleJournal();
      const pick = { origin: this.getBoardId(), base: BoardIndex.base(), viewport: { ...this.board.viewport }, levels: this.levelPath(), history: this.history, redo: this.redoStack, ids, file, hideBadge, stop: new AbortController() };
      this.clearSelection();
      this._linkPick = pick;
      await this.jumpBoard(file.id, { view });
      if (this._linkPick !== pick) return;
      if (this.getBoardId() !== file.id) { this._linkPick = null; return; }
      pick.targetViewport = this._arrivedViewport; // olhar não muda o lugar em que a outra lousa estava
      this.mountLinkPick(pick);
    },

    mountLinkPick(pick) {
      const viewport = document.getElementById("board-viewport");
      if (!viewport) return;
      document.getElementById("board-shell")?.classList.add("is-link-picking");
      const el = pick.el = document.createElement("div");
      el.id = "board-link-pick";
      el.innerHTML = `<div class="board-link-catch"></div>
        <svg class="board-link-aim" viewBox="0 0 44 44" aria-hidden="true">${["under", "over"].map(c => `<g class="${c}"><circle cx="22" cy="22" r="14"/><circle cx="22" cy="22" r="2.5"/><path d="M22 2v8M22 34v8M2 22h8M34 22h8"/></g>`).join("")}</svg>
        <div class="board-link-notice" role="status">Ande e aproxime até o ponto de início · <b>${esc(pick.file.name)}</b></div>
        <div class="board-link-bar"><button type="button" data-pick="cancel">Cancelar</button><span class="board-link-zoom"></span><button type="button" data-pick="ok" class="is-main">${svg(ICON.check, 15)}Concluir</button></div>`;
      for (const type of ["pointerdown", "dblclick", "contextmenu", "click"]) el.addEventListener(type, e => { e.stopPropagation(); if (type === "contextmenu") e.preventDefault(); });
      viewport.appendChild(el);
      el.addEventListener("click", (e) => {
        const act = e.target.closest("button")?.dataset.pick;
        if (act) this.finishLinkPick(act === "ok");
      });
      // Arrastar anda; dois dedos aproximam (a roda do mouse já chega à Lousa)
      const catcher = el.querySelector(".board-link-catch"), fingers = new Map();
      catcher.addEventListener("pointerdown", (e) => {
        catcher.setPointerCapture?.(e.pointerId);
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        el.classList.add("is-dragging");
      });
      catcher.addEventListener("pointermove", (e) => {
        const was = fingers.get(e.pointerId);
        if (!was) return;
        const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1], now = [e.clientX, e.clientY];
        fingers.set(e.pointerId, now);
        if (other) {
          const before = Math.hypot(was[0] - other[0], was[1] - other[1]), after = Math.hypot(now[0] - other[0], now[1] - other[1]);
          if (before > 8) this.zoomAtPoint(this.board.viewport.zoom * after / before, (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
        }
        this.panLinkPick((now[0] - was[0]) / (other ? 2 : 1), (now[1] - was[1]) / (other ? 2 : 1));
      });
      for (const type of ["pointerup", "pointercancel"]) catcher.addEventListener(type, (e) => {
        fingers.delete(e.pointerId);
        if (!fingers.size) el.classList.remove("is-dragging");
      });
      window.addEventListener("keydown", (e) => this.onLinkPickKey(e), { capture: true, signal: pick.stop.signal });
      window.addEventListener("paste", (e) => e.stopImmediatePropagation(), { capture: true, signal: pick.stop.signal });
      this.showLinkPickZoom();
    },

    panLinkPick(dx, dy) {
      this.board.viewport.panX += dx;
      this.board.viewport.panY += dy;
      this.applyViewportTransform();
    },

    showLinkPickZoom() {
      const label = this._linkPick?.el?.querySelector(".board-link-zoom");
      if (label) label.textContent = `${Math.round(this.board.viewport.zoom * 100)}%`;
    },

    onLinkPickKey(e) {
      if (!this._linkPick || APP.activeTab !== "lousa") return;
      e.stopImmediatePropagation(); // nada do teclado mexe na lousa que só está sendo olhada
      const step = e.shiftKey ? 200 : 40, arrows = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (e.key === "Tab" || ((e.key === "Enter" || e.key === " ") && e.target?.closest?.(".board-link-bar"))) return;
      e.preventDefault();
      if (arrows[e.key]) this.panLinkPick(...arrows[e.key]);
      else if (e.key === "+" || e.key === "=" || e.key === "-") {
        const [w, h] = this.viewSize(), rect = document.getElementById("board-viewport").getBoundingClientRect();
        this.zoomAtPoint(this.board.viewport.zoom * (e.key === "-" ? 0.8 : 1.25), rect.left + w / 2, rect.top + h / 2);
      } else if (e.key === "Enter") this.finishLinkPick(true);
      else if (e.key === "Escape") this.finishLinkPick(false);
    },

    async finishLinkPick(keep) {
      const pick = this._linkPick;
      if (!pick || pick.finishing) return;
      pick.finishing = true;
      const view = this.currentView();
      pick.stop.abort();
      if (keep && !reduced()) pick.el?.querySelector(".board-link-aim")?.animate?.([{ scale: 1 }, { scale: 1.25 }, { scale: 1 }], { duration: 260 });
      this.leaveLinkPick(pick);
      if (pick.targetViewport && this.getBoardId() === pick.file.id) {
        this.board.viewport = { ...pick.targetViewport };
        this.applyViewportTransform();
        this.scheduleViewSave();
      }
      await this.jumpBoard(pick.origin, { back: true, viewport: pick.viewport });
      this._linkPick = null;
      if (this.getBoardId() !== pick.origin) return;
      this.restoreLevel(pick.levels, pick.viewport);
      if (!pick.levels.length) { // dentro de um subfluxo, o Desfazer é o dele e começa de novo
        this.history = pick.history;
        this.redoStack = pick.redo;
      }
      this.selectedItems = pick.ids.filter(r => this.findItem(r.kind, r.id));
      this.syncSelectionDOMClasses();
      this.updateToolbarUI();
      if (!keep) return;
      if (!this.setSelectionLink({ name: pick.file.name, folderId: pick.file.folderId, key: this.boardKey(pick.file.id), view, hideBadge: pick.hideBadge })) showToast("Não foi possível criar o link: o elemento não está mais aqui.", "error");
    },

    // Tira a moldura e devolve o teclado
    leaveLinkPick(pick) {
      pick.stop.abort();
      pick.el?.remove();
      document.getElementById("board-shell")?.classList.remove("is-link-picking");
    },

    /* ---------- subfluxos ---------- */

    // Por quais subfluxos se chegou ao nível aberto, para voltar a ele depois de trocar de lousa
    levelPath() {
      return (this._groupStack || []).map(f => ({ id: f.groupNodeId, loop: !!f.isLoopBody, viewport: { ...f.parentViewport } }));
    },

    restoreLevel(levels = [], viewport) {
      if (!levels.length) return;
      for (const level of levels) {
        const depth = this._groupStack?.length || 0;
        this.board.viewport = { ...level.viewport };
        if (level.loop) this.enterCppLoopBody(level.id);
        else this.enterCppGroup(level.id);
        if ((this._groupStack?.length || 0) === depth) return; // o subfluxo não existe mais
      }
      this.board.viewport = { ...viewport };
      this.applyViewportTransform();
      this.renderNodesAndSvg();
    },

    /* ---------- o salto ---------- */

    // A lousa inteira no meio da tela, sem passar de 100%
    frameWholeBoard() {
      const boxes = this.elementLists().flatMap(([kind, list]) => list.filter(i => !this.isHidden(i)).map(i => this.getElementBox(kind, i))).filter(b => b && Number.isFinite(b.minX));
      if (!boxes.length) return;
      const all = this.unionBox(boxes), [w, h] = this.viewSize();
      const zoom = Math.max(0.05, Math.min(1, (w - 80) / Math.max(1, all.maxX - all.minX), (h - 80) / Math.max(1, all.maxY - all.minY)));
      this.showView({ x: (all.minX + all.maxX) / 2, y: (all.minY + all.maxY) / 2, zoom });
    },

    // Escala o desenho em volta do ponto (x, y) da tela, sem mexer nos botões. Devolve quando termina
    animateBoard(from, to, [x, y], duration, easing) {
      if (reduced()) return Promise.resolve();
      const viewport = document.getElementById("board-viewport");
      const parts = Array.from(viewport?.children || []).filter(el => el.id === "board-world" || el.tagName === "CANVAS" || el.id === "board-link-badges");
      const frame = ({ scale, opacity }) => ({ transformOrigin: "0 0", translate: `${x * (1 - scale)}px ${y * (1 - scale)}px`, scale: String(scale), opacity });
      return Promise.all(parts.map(el => el.animate?.([frame(from), frame(to)], { duration, easing, fill: "none" }).finished.catch(() => {})));
    },

    // Troca de lousa com a animação de ida (ou a de volta). origin: de onde, na tela, a ida parte ou a volta assenta
    async jumpBoard(fileId, { view = null, viewport = null, back = false, origin = null } = {}) {
      const [w, h] = this.viewSize(), middle = origin || [w / 2, h / 2], plain = { scale: 1, opacity: 1 };
      this._jumping = true;
      try {
        await this.animateBoard(plain, { scale: back ? 0.92 : 1.6, opacity: 0 }, middle, back ? 180 : 220, "cubic-bezier(0.5, 0, 0.75, 0)");
        this._followingLink = true;
        await this.openBoardFile(fileId);
        this._followingLink = false;
        if (this.getBoardId() !== fileId) return;
        this._arrivedViewport = { ...this.board.viewport };
        if (viewport) {
          this.board.viewport = { ...viewport };
          this.applyViewportTransform();
          this.scheduleViewSave();
        } else if (view) this.showView(view);
        else this.frameWholeBoard();
        await this.animateBoard({ scale: back ? 1.6 : 0.92, opacity: 0 }, plain, middle, 280, "cubic-bezier(0.22, 1, 0.36, 1)");
      } finally {
        this._jumping = this._followingLink = false;
        this.refreshLinkBadges();
      }
    },

    linkOrigin(item) {
      const box = item && this.getElementBox(this.linkKind(item), item);
      if (!box) return null;
      const p = this.worldToScreen((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
      return [p.x, p.y];
    },

    linkKind(item) { return this.elementLists().find(([, list]) => list.includes(item))?.[0] || "node"; },

    async followLink(item) {
      const link = this.linkOf(item);
      if (!link || this._jumping || this._linkPick) return;
      this._suppressNextNodeDblClickUntil = Date.now() + 700;
      const matches = this.resolveLink(link);
      let file = matches[0];
      if (!matches.length) return this.askBrokenLink(item);
      if (matches.length > 1) file = await this.askWhichBoard(link.name, matches);
      if (!file) return;
      this.rememberTarget(item, file, matches.length > 1);
      const here = this.getBoardId(), from = { id: here, viewport: { ...this.board.viewport }, levels: this.levelPath(), item: item.id };
      if (file.id === here) return link.view ? this.showView(link.view) : this.frameWholeBoard();
      const trail = this.linkTrail();
      this.closeRadialMenu();
      await this.jumpBoard(file.id, { view: link.view, origin: this.linkOrigin(item) });
      if (this.getBoardId() === file.id) trail.push(from);
      this.updateLinkBack();
    },

    // A lousa mudou de pasta, ou a pessoa disse qual era: o link (o do grupo inteiro) passa a saber
    rememberTarget(item, file, asked) {
      const group = item.groupId ? this.getGroupMembers(item.groupId).map(r => this.findItem(r.kind, r.id)) : [item];
      const folderId = file.folderId || null;
      let changed = false;
      for (const one of group) {
        if (!one?.link || typeof one.link.name !== "string" || one.link.name !== file.name) continue;
        const key = asked ? this.boardKey(file.id) : one.link.key;
        if ((one.link.folderId || null) === folderId && one.link.key === key) continue;
        one.link = { ...one.link, folderId, ...(typeof key === "string" && { key }) };
        this.touchItem(this.linkKind(one), one);
        changed = true;
      }
      if (changed) this.scheduleSave();
    },

    async goBackFromLink() {
      if (this._jumping) return;
      const trail = this.linkTrail(), files = BoardIndex.read().files;
      let back = trail.pop();
      while (back && !files.some(f => f.id === back.id)) back = trail.pop(); // apagada no meio do caminho
      if (back) {
        const [w, h] = this.viewSize();
        const record = APP.boardMemory[back.id];
        const left = record && [...(record.nodes || []), ...(record.arrows || [])].find(i => i.id === back.item);
        const origin = left && Number.isFinite(left.w) ? [(left.x + left.w / 2) * back.viewport.zoom + back.viewport.panX, (left.y + left.h / 2) * back.viewport.zoom + back.viewport.panY] : [w / 2, h / 2];
        await this.jumpBoard(back.id, { viewport: back.viewport, back: true, origin });
        if (this.getBoardId() === back.id) this.restoreLevel(back.levels, back.viewport);
        this.ringElement(back.item);
      }
      this.updateLinkBack();
    },

    // Na volta, um anel mostra de onde se saiu
    ringElement(id) {
      const el = id && this.liveEl("node", id);
      if (!el) return;
      el.classList.add("board-link-ring");
      setTimeout(() => el.classList.remove("board-link-ring"), 1000);
    },

    updateLinkBack() {
      const button = document.getElementById("board-back-fab");
      if (!button) return;
      const back = this.linkTrail().at(-1), file = back && BoardIndex.read().files.find(f => f.id === back.id);
      button.classList.toggle("is-shown", !!back && !this._linkPick);
      const label = file ? `Voltar para ${named(file.name)}` : "Voltar";
      if (button.getAttribute("aria-label") !== label) {
        button.setAttribute("aria-label", label);
        button.setAttribute("title", label);
      }
    },

    /* ---------- quebrado e repetido ---------- */

    // Janela própria: três botões, ou uma lista. Devolve o valor do botão tocado, ou null
    askLink(title, text, html) {
      this._asking?.(null);
      return new Promise((resolve) => {
        const el = document.createElement("div"), stop = new AbortController(), before = document.activeElement;
        el.id = "board-ask-modal";
        el.className = "fixed inset-0 flex items-center justify-center p-4 bg-slate-900/60";
        el.innerHTML = `<div role="alertdialog" aria-modal="true" aria-label="${esc(title)}" class="board-link-ask"><h3>${esc(title)}</h3><p>${esc(text)}</p>${html}</div>`;
        const close = (answer) => { this._asking = null; stop.abort(); el.remove(); before?.focus?.(); resolve(answer); };
        this._asking = close;
        el.addEventListener("pointerdown", e => e.stopPropagation());
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const answer = e.target.closest("[data-answer]")?.dataset.answer;
          if (answer !== undefined) close(answer || null);
          else if (e.target === el) close(null);
        });
        window.addEventListener("keydown", (e) => {
          e.stopImmediatePropagation();
          if (e.key === "Escape") { e.preventDefault(); close(null); }
        }, { capture: true, signal: stop.signal });
        document.body.appendChild(el);
        el.querySelector(".is-main, [data-answer]")?.focus();
      });
    },

    async askBrokenLink(item) {
      const answer = await this.askLink("Lousa não encontrada", `${named(this.linkOf(item).name)} pode ter sido renomeada ou apagada.`,
        '<footer><button type="button" class="is-danger" data-answer="remove">Remover link</button><button type="button" data-answer="">Cancelar</button><button type="button" class="is-main" data-answer="change">Escolher outra</button></footer>');
      if (!answer) return;
      this.selectedItems = this.expandGroupSelection([{ kind: this.linkKind(item), id: item.id }]);
      this.syncSelectionDOMClasses();
      this.runLinkAction(answer);
    },

    async askWhichBoard(name, matches) {
      const id = await this.askLink("Qual delas?", `Há mais de uma lousa chamada ${named(name)}.`,
        `<ul class="board-link-which">${matches.map(f => `<li><button type="button" data-answer="${esc(f.id)}">${svg(ICON.board, 14)}<span>${esc(f.name)}</span><small>${esc(this.boardFolderPath(f.folderId) || "Sem pasta")}</small></button></li>`).join("")}</ul>
         <footer><button type="button" data-answer="">Cancelar</button></footer>`);
      return matches.find(f => f.id === id) || null;
    },

    /* ---------- o selo ---------- */

    // Os elementos com link, um selo por grupo. Refeito quando a Lousa muda
    linkedBoxes() {
      const out = new Map();
      if (!this.board) return [];
      const owners = this.groupLinkOwners();
      for (const [kind, list] of this.elementLists()) {
        for (const item of list) {
          if (!(item.groupId && owners.has(item.groupId)) && !this.hasLinkName(item)) continue;
          if (this.isHidden(item)) continue;
          const box = this.getElementBox(kind, item);
          if (!box || !Number.isFinite(box.minX)) continue;
          const key = item.groupId || `${kind}:${item.id}`, had = out.get(key);
          if (had) had.box = this.unionBox([had.box, box]);
          else out.set(key, { key, item, kind, link: this.linkOf(item, owners), box });
        }
      }
      return [...out.values()];
    },

    refreshLinkBadges() {
      const viewport = document.getElementById("board-viewport");
      if (!viewport) return;
      // A tela da Lousa foi refeita no meio da escolha do ponto (troca de aba): a moldura volta, e o teclado não fica preso
      const pick = this._linkPick;
      if (pick?.el && !pick.finishing) {
        if (pick.base !== BoardIndex.base()) { // trocaram de documento: a escolha acaba
          this.leaveLinkPick(pick);
          this._linkPick = null;
        } else if (!pick.el.isConnected) {
          pick.stop.abort();
          pick.stop = new AbortController();
          this.mountLinkPick(pick);
        }
      }
      this.updateLinkBack();
      this._linked = this.linkedBoxes();
      let layer = document.getElementById("board-link-badges");
      if (!layer) {
        if (!this._linked.length) return;
        layer = document.createElement("div");
        layer.id = "board-link-badges";
        for (const type of ["pointerdown", "dblclick"]) layer.addEventListener(type, e => e.stopPropagation());
        layer.addEventListener("click", (e) => {
          e.stopPropagation();
          const key = e.target.closest("[data-badge]")?.dataset.badge;
          this.followLink(this._linked.find(l => l.key === key)?.item);
        });
        viewport.appendChild(layer);
      }
      const busy = this.interaction?.mode === "move-selection" || this.interaction?.mode === "resize-node";
      const html = this._linked.map((l) => {
        const matches = this.resolveLink(l.link);
        if (l.link.hideBadge && matches.length) return ""; // link quebrado continua visível em vermelho
        const path = matches.length === 1 ? this.boardFolderPath(matches[0].folderId) : "";
        const label = matches.length ? `Abrir ${named(l.link.name)}${path ? ` · ${path}` : ""}` : `Lousa ${named(l.link.name)} não encontrada`;
        const away = this.editingNodeId === l.item.id || (busy && this.isItemSelected(l.kind, l.item.id));
        return `<button type="button" data-badge="${esc(l.key)}" class="board-link-badge${matches.length ? "" : " is-broken"}${away ? " is-away" : ""}" title="${esc(label)}" aria-label="${esc(label)}"><i>${svg(matches.length ? ICON.link : ICON.broken, 11)}</i></button>`;
      }).join("");
      if (layer._html !== html) layer.innerHTML = layer._html = html;
      this.placeLinkBadges();
    },

    // 18 px em qualquer zoom; elemento pequeno na tela vira um ponto; minúsculo, nada
    placeLinkBadges() {
      this.showLinkPickZoom?.();
      const layer = this._linked?.length && document.getElementById("board-link-badges");
      if (!layer) return;
      const zoom = this.board.viewport.zoom, byKey = new Map(Array.from(layer.children, el => [el.dataset.badge, el]));
      for (const { key, box } of this._linked) {
        const el = byKey.get(key);
        if (!el) continue;
        const p = this.worldToScreen(box.maxX, box.minY), size = Math.max(box.maxX - box.minX, box.maxY - box.minY) * zoom;
        el.style.left = `${p.x}px`;
        el.style.top = `${p.y}px`;
        el.classList.toggle("is-dot", size < 24);
        el.classList.toggle("is-tiny", size < 6);
      }
    },

    // Ctrl+Enter segue o link; Enter e F2 escrevem no bloco com link, já que os dois cliques agora levam à outra lousa
    linkKey(e) {
      if (!this.selectedItems.length || this.linkUnits() !== 1) return false;
      const item = this.selectionLinked()?.item;
      if (!item) return false;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey, single = this.selectedItems.length === 1 && this.selectedItems[0].kind === "node";
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") this.followLink(item);
      else if (plain && (e.key === "Enter" || e.key === "F2") && single && this.isTextEditableNode(item)) this.beginNodeEdit(item.id, true);
      else return false;
      e.preventDefault();
      return true;
    },

    // O elemento com link no ponto da tela, para os dois cliques
    linkAt(clientX, clientY) {
      const wp = this.screenToWorld(clientX, clientY), tol = 9 / (this.board.viewport.zoom || 1);
      const node = this.findTopNodeAt(wp);
      let owners = null;
      const linked = i => this.hasLinkName(i) || (!!i.groupId && (owners ||= this.groupLinkOwners()).has(i.groupId));
      if (node) return linked(node) ? node : null;
      return this.visibleFromTop("arrow", wp, tol).find(a => this.isPointNearArrow(wp, a, tol) && linked(a))
        || this.visibleFromTop("stroke", wp, tol).find(s => this.isPointNearStroke(wp, s, tol) && linked(s))
        || this.visibleFromTop("cad", wp, tol).find(c => this.isPointNearCadShape(wp, c, tol) && linked(c)) || null;
    },

    followLinkAt(clientX, clientY) {
      if (this.activeTool !== "select" && this.activeTool !== "pan") return false;
      const item = this.linkAt(clientX, clientY);
      if (!item) return false;
      this.followLink(item);
      return true;
    }
  });
})();
