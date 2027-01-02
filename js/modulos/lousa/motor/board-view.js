/**
 * O que está na página. Só existem em HTML os elementos à vista e os de uma folga em volta; os outros são criados quando a
 * tela chega perto e somem quando ela se afasta. Ao redesenhar, quem não mudou fica como está.
 *
 * - `renderNodesAndSvg()` e `renderSvgLayer()`: a Lousa pode ter mudado em qualquer lugar. Conferem tudo o que está à vista.
 * - `paintItems([[tipo, elemento]])`: mudaram só estes. É o caminho dos gestos.
 * - `cameraMoved()`: a tela andou. Cria e tira elementos aos poucos, sem conferir os que ficam.
 *
 * Cada elemento na página tem uma ficha: { kind, item, el, key, z }. `key` é o HTML com que ele foi feito, sem a posição.
 * Setas, traços e desenhos técnicos têm uma folha SVG cada um, na mesma ordem de alturas dos blocos.
 */
Object.assign(BoardEditor, {
  VIEW_PAD: 240, // folga em volta da tela, em px
  VIEW_KEEP: 700, // quem está mais longe do que isto sai da página
  VIEW_BATCH: 30, // quantos elementos novos por quadro, com a tela em movimento
  _live: null,

  // As fichas de quem está na página. Se a tela da Lousa foi refeita, recomeça
  liveView() {
    const host = document.getElementById("board-nodes"), svg = document.getElementById("board-svg");
    if (!host || !svg) return null;
    if (this._live?.host === host) return this._live;
    this._live?.watch?.disconnect();
    this._live?.sizer?.disconnect();
    let slices = svg.parentElement?.querySelector(":scope > .board-slices");
    if (!slices) {
      slices = document.createElement("div");
      slices.className = "board-slices";
      svg.before(slices);
    }
    slices.innerHTML = host.innerHTML = "";
    const live = this._live = { host, svg, slices, node: new Map(), arrow: new Map(), stroke: new Map(), cad: new Map(), overlay: "", defs: "", width: 0, height: 0, watch: null, sizer: null };
    // Quem mexe direto por dentro de um bloco (portas, prévias, digitação) o deixa diferente do HTML da ficha: ele será refeito
    if (typeof MutationObserver === "function") {
      live.watch = new MutationObserver(records => this.noteInnerChanges(records));
      live.watch.observe(host, { childList: true, characterData: true, subtree: true });
    }
    const vp = document.getElementById("board-viewport");
    if (vp && typeof ResizeObserver === "function") {
      live.sizer = new ResizeObserver(() => {
        live.width = vp.clientWidth;
        live.height = vp.clientHeight;
        this.cameraMoved();
      });
      live.sizer.observe(vp);
    }
    // A rolagem dentro de um bloco volta quando ele é refeito
    host.addEventListener("scroll", (e) => {
      const content = e.target, id = content.classList?.contains("board-node-content") && content.closest("[data-node-id]")?.dataset.nodeId;
      if (id) this._nodeScrollMap.set(id, { top: content.scrollTop, left: content.scrollLeft });
    }, true);
    return live;
  },

  // As alças da seleção e o espelho que anima a digitação são postos por cima: não contam
  noteInnerChanges(records) {
    const live = this._live, isHandle = n => n.classList?.contains("board-resize-handle");
    for (const { target, addedNodes, removedNodes } of records) {
      if (target === live.host) continue;
      const near = target.nodeType === 1 ? target : target.parentElement, el = near?.closest("#board-nodes > [data-node-id]"), had = el && live.node.get(el.dataset.nodeId);
      if (had?.el !== el || !el || near.closest(".typing-rise-shell")) continue;
      if (target === el && [...addedNodes, ...removedNodes].every(isHandle)) continue;
      had.key = null;
    }
  },

  // O elemento na página, ou null se ele está fora da vista
  liveEl(kind, id) { return this._live?.[kind].get(id)?.el || null; },

  // O que está na página não corresponde mais à ficha: no próximo desenho, é refeito
  staleLive(kind, id) {
    const had = this._live?.[kind].get(id);
    if (had) had.key = null;
  },

  // A região da Lousa à vista, com `pad` px de tela a mais de cada lado
  viewBox(pad = 0) {
    const live = this._live, { panX, panY, zoom } = this.board.viewport;
    if (!live?.width) {
      const vp = document.getElementById("board-viewport");
      if (live) { live.width = vp?.clientWidth || 0; live.height = vp?.clientHeight || 0; }
    }
    const w = live?.width || 1280, h = live?.height || 800;
    return [(-panX - pad) / zoom, (-panY - pad) / zoom, (w - panX + pad) / zoom, (h - panY + pad) / zoom];
  },

  /* ---------- quem deve estar na página ---------- */

  // Fica na página mesmo longe: o que está sendo escrito e o que tem o foco do teclado
  pinnedNodes() {
    const ids = new Set();
    if (this.editingNodeId) ids.add(this.editingNodeId);
    const focused = document.activeElement?.closest?.("#board-nodes > [data-node-id]");
    if (focused) ids.add(focused.dataset.nodeId);
    for (const id of this._hold?.ids || []) ids.add(id);
    return ids;
  },

  // Enquanto se exporta, tudo o que está em uma região fica na página, mesmo longe da vista. box: { minX, minY, maxX, maxY }
  holdView(box, ids = []) {
    this._hold = { box, ids };
    this.restartPose?.();
    this.renderNodesAndSvg();
  },
  releaseView() {
    if (!this._hold) return;
    this._hold = null;
    this.restartPose?.();
    this.renderNodesAndSvg();
  },

  wantedEntries(pad = this.VIEW_PAD) {
    if (this.isFar() && !this._hold) return this.wantedFar();
    // Fora da vista pode haver uma pilha enorme: aí a folga encolhe, e fica só o que se vê (que chooseView() já limitou)
    const hold = this._hold?.box, near = hold && this.isFar() ? [] : this.entriesIn(...this.viewBox(pad), { limit: this.HTML_MAX * 1.6 }) || this.entriesIn(...this.viewBox(0));
    const have = new Set(near);
    if (hold) for (const e of this.entriesIn(hold.minX, hold.minY, hold.maxX, hold.maxY)) have.add(e);
    for (const b of this._keepBoxes || []) for (const e of this.entriesIn(...b, { limit: this.HTML_MAX * 3 }) || []) have.add(e);
    for (const e of this.guestEntries()) have.add(e);
    const out = [...have].filter(e => !this.isHidden(e.item));
    for (const id of this.pinnedNodes()) {
      const entry = this.entryOf("node", id);
      if (entry && !have.has(entry) && !this.isHidden(entry.item)) out.push(entry);
    }
    return out;
  },

  // Os que a animação mantém na página
  guestEntries() {
    const out = [];
    for (const [kind, id] of this._animGuests?.values() || []) {
      const entry = this.entryOf(kind, id);
      if (entry) out.push(entry);
    }
    return out;
  },

  // Na visão de longe: só os fixos, os da animação e o bloco selecionado, para ter as alças. Enquanto a pintura não fica pronta, os que já estavam
  wantedFar() {
    const ids = this.pinnedNodes(), single = this.getSingleSelected(), out = [];
    if (single?.kind === "node") ids.add(single.id);
    for (const id of ids) {
      const entry = this.entryOf("node", id);
      if (entry && !this.isHidden(entry.item)) out.push(entry);
    }
    const guests = this._animGuests || new Map();
    for (const e of this.guestEntries()) if (!this.isHidden(e.item) && !(e.kind === "node" && ids.has(e.id))) out.push(e);
    if (this._far.on) return out;
    for (const kind of ["node", "arrow", "stroke", "cad"]) for (const one of this._live[kind].values()) {
      const entry = this.entryOf(kind, one.id);
      if (entry && !this.isHidden(entry.item) && !(kind === "node" && ids.has(one.id)) && !guests.has(`${kind}:${one.id}`)) out.push(entry);
    }
    return out;
  },

  // Um bloco que está na pintura: em HTML, só a moldura da seleção
  ghostHTML(n) { return `<div data-node-id="${n.id}" style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px;" class="board-node board-ghost"></div>`; },
  isGhost(id) { return !!this._far?.on && this.isFar() && !this._hold && !this._animGuests?.has(`node:${id}`) && !this.pinnedNodes().has(id); },

  /* ---------- desenhar ---------- */

  // O HTML de um elemento, como ele vai para a página
  itemHTML(kind, item) {
    if (kind === "node") return this.isGhost(item.id) ? this.ghostHTML(item) : this.nodeHTML(item);
    if (kind === "stroke" && this.inkAsPicture(item)) return this.inkHTML(item);
    const inner = kind === "arrow" ? this.arrowHTML(item) : kind === "stroke" ? this.strokeHTML(item) : this.buildCadShapeSvgMarkup?.(item, { forBoard: true, isSelected: this.isItemSelected("cad", item.id) }) || "";
    return `<svg overflow="visible" width="1" height="1" shape-rendering="geometricPrecision">${inner}</svg>`;
  },

  // Vários de uma vez: o navegador lê o texto uma vez só
  makeElements(htmls) {
    const box = document.createElement("template");
    box.innerHTML = htmls.join("");
    const els = Array.from(box.content.children);
    if (els.length === htmls.length) return els;
    return htmls.map(html => { box.innerHTML = html; return box.content.firstElementChild; }); // um deles tem HTML quebrado
  },

  // Põe na página, ou atualiza, os elementos destas fichas. check: false só cria os que faltam
  paintEntries(live, entries, { check = true } = {}) {
    const fresh = [], htmls = [], placed = [], depth = this._depth ||= this.depthReader();
    // Uma ficha repetida na lista (a seta arrastada vem também entre as presas) faria dois elementos, e só um sairia da página depois
    for (const entry of new Set(entries)) {
      const { kind, item, id } = entry, had = live[kind].get(id);
      if (had && !check && had.item === item && !had.ghost) continue;
      const html = this.itemHTML(kind, item), key = kind === "node" ? html.replace(/left:[^;]*;\s*top:[^;]*;/, "") : html;
      if (had && had.key === key) {
        had.item = item;
        this.placeLive(had, depth);
        if (kind === "node") this.settleFields(had.el);
        if (this._animPoseActive) placed.push(had);
        continue;
      }
      fresh.push({ kind, item, id, key, ghost: kind === "node" && this.isGhost(id), el: null, z: null, old: had, handles: null, selected: kind !== "node" && this.isItemSelected(kind, id) });
      htmls.push(html);
    }
    if (placed.length) this.poseFresh(placed);
    if (!fresh.length) return [];
    const els = this.makeElements(htmls), nodes = document.createDocumentFragment(), sheets = document.createDocumentFragment();
    fresh.forEach((one, i) => {
      const { old, kind, id } = one;
      one.el = els[i];
      one.old = null;
      live[kind].set(id, one);
      this.placeLive(one, depth);
      if (old?.ink) this.freeInk(old.ink);
      if (old) old.el.replaceWith(one.el);
      else (kind === "node" ? nodes : sheets).appendChild(one.el);
    });
    live.host.appendChild(nodes);
    live.slices.appendChild(sheets);
    this.dressNodes(live, fresh.filter(one => one.kind === "node"));
    this.inkFresh(fresh);
    if (this._animPoseActive) this.poseFresh(fresh.filter(one => !one.ghost));
    return fresh;
  },

  // Posição, altura, giro, trava e seleção. O giro some enquanto se escreve, para dar para ler
  placeLive(one, depth) {
    const { kind, item, el } = one, editing = kind === "node" && this.editingNodeId === item.id, z = editing ? "1999999999" : String(depth(kind, item));
    if (one.z !== z) el.style.zIndex = one.z = z;
    if (kind !== "node") return;
    const px = { left: item.x, top: item.y, width: item.w, height: item.h };
    for (const side in px) {
      const size = `${px[side]}px`;
      if (el.style[side] !== size) el.style[side] = size;
    }
    const turn = item.angle && !editing ? `${item.angle}deg` : "";
    if (el.style.rotate !== turn) el.style.rotate = turn;
    el.classList.toggle("is-locked", this.isLocked(item));
    this.markSelected(one);
  },

  // Contorno e alças de quem está selecionado
  markSelected(one) {
    const { item, el } = one, on = this.isItemSelected("node", item.id), single = on && this.selectedItems.length === 1 && this.editingNodeId !== item.id;
    el.classList.toggle("is-selected", on);
    const handles = single && !this.isLocked(item) && !(item.type === "frame" && item.sizeLocked !== false);
    if (handles === !!one.handles) return;
    if (one.handles) for (const h of one.handles) h.remove();
    one.handles = null;
    if (!handles) return;
    one.handles = this.RESIZE_HANDLES.map(h => {
      const hd = document.createElement("div");
      hd.setAttribute("data-resize-handle", h.dir);
      hd.setAttribute("data-node-id", item.id);
      hd.setAttribute("style", h.style);
      hd.className = "board-resize-handle";
      return hd;
    });
    el.append(...one.handles);
  },

  // Um campo com um texto que a Lousa não aceitou volta a mostrar o que está guardado
  settleFields(el) {
    if (!el.dataset?.fields) return;
    for (const field of el.querySelectorAll("input, textarea")) {
      if (field.type !== "checkbox" && field.type !== "radio" && field.value !== field.defaultValue && document.activeElement !== field) field.value = field.defaultValue;
    }
  },

  // Acabamento dos blocos recém-criados
  dressNodes(live, fresh) {
    if (!fresh.length) return;
    let editing = false;
    for (const { el, item, id, ghost } of fresh) {
      if (ghost) continue;
      const content = this._nodeScrollMap.get(id);
      if (content) {
        const box = el.querySelector(".board-node-content");
        if (box) { box.scrollTop = content.top; box.scrollLeft = content.left; }
      }
      if (item.type === "model3d") this.mountModel3dViewers?.(el);
      if (item.type.startsWith("cpp")) {
        el.dataset.fields = "1";
        el.querySelectorAll("[data-cpp-node-editor]").forEach(field => window.initTypingRiseMirrors?.(field.parentElement));
        this.applyCppAutoScrollDOM?.(id);
      }
      if (this.editingNodeId === id) editing = true;
      this.setZoomOn(el, item);
    }
    if (editing && !this.editingFullscreen) this.focusInlineEditor();
    if (fresh.some(one => one.item.type.startsWith("cpp") || one.item.type === "custom-shape")) this.syncCppPortConnectionDots();
    window.Collab?.session && window.Collab.paintLocks();
    live.watch?.takeRecords(); // isto tudo fomos nós
  },

  dropLive(live, one) {
    one.el.remove();
    if (one.ink) this.freeInk(one.ink);
    live[one.kind].delete(one.id);
  },

  // Tira da página quem não está em `keep` (Set de fichas do índice)
  dropOthers(live, keep) {
    for (const kind of ["node", "arrow", "stroke", "cad"]) {
      for (const one of live[kind].values()) {
        const entry = this.entryOf(kind, one.id);
        if (!entry || !keep.has(entry)) this.dropLive(live, one);
      }
    }
  },

  /* ---------- as três entradas ---------- */

  // Confere tudo o que está à vista
  paintView() {
    const live = this.liveView();
    if (!live || !this.board) return;
    if (live.watch) this.noteInnerChanges(live.watch.takeRecords());
    this._selectionBox = null;
    const wasFar = this._far?.on, far = this.chooseView();
    if (far) this.farChanged();
    this._depth = this.depthReader();
    const wanted = this.wantedEntries();
    this.dropOthers(live, new Set(wanted));
    this.paintEntries(live, wanted);
    this._depth = null;
    if (wasFar && !far) this.leaveFar();
    this.paintOverlay(live);
  },

  // Mudaram só estes elementos: [[tipo, elemento], ...]
  paintItems(list, { overlay = true } = {}) {
    const live = this.liveView();
    if (!live || !this.board) return;
    window.BoardAnimCore?.forget();
    if (live.watch) this.noteInnerChanges(live.watch.takeRecords());
    this._selectionBox = null;
    const far = this.isFar(), boxes = [];
    if (far) {
      // Onde cada um estava e onde ficou: só essas regiões da pintura mudam
      for (const [kind, item] of list) {
        this.giveDepth(item);
        const entry = this.touchItem(kind, item);
        if (!entry) continue;
        if (entry.old) boxes.push(entry.old);
        entry.old = null;
        boxes.push([entry.x0, entry.y0, entry.x1, entry.y1]);
      }
      this.farTouched(boxes);
      const mine = new Set(this.wantedFar());
      this._depth = this.depthReader();
      this.paintEntries(live, [...mine]);
      this._depth = null;
      if (overlay) this.paintOverlay(live);
      return;
    }
    const [x0, y0, x1, y1] = this.viewBox(this.VIEW_PAD), wanted = [];
    this._depth = this.depthReader();
    for (const [kind, item] of list) {
      this.giveDepth(item);
      const entry = this.touchItem(kind, item), had = live[kind].get(item.id);
      const near = entry && entry.x0 <= x1 && entry.x1 >= x0 && entry.y0 <= y1 && entry.y1 >= y0 && !this.isHidden(item);
      if (near || (had && entry && ((kind === "node" && this.pinnedNodes().has(item.id)) || this._animGuests?.has(`${kind}:${item.id}`)))) wanted.push(entry);
      else if (had) this.dropLive(live, had);
    }
    this.paintEntries(live, wanted);
    this._depth = null;
    if (overlay) this.paintOverlay(live);
  },

  // A tela andou ou mudou de tamanho
  cameraMoved() {
    if (this._cameraRaf || !this._live) return;
    this._cameraRaf = requestAnimationFrame(() => {
      this._cameraRaf = 0;
      if (this.board && this._live?.host.isConnected) this.paintCamera();
    });
  },

  // Cria os que faltam, dos mais perto do meio da tela para os mais longe, e tira os que ficaram para trás
  paintCamera() {
    const live = this.liveView();
    if (!live || this._hold) return;
    const wasFar = this._far?.on;
    if (this.chooseView()) return this.farWork();
    const [x0, y0, x1, y1] = this.viewBox(this.VIEW_KEEP), pinned = this.pinnedNodes(), keep = this._keepBoxes || [], guests = this._animGuests?.size ? this._animGuests : null;
    let gone = 0, more = false;
    for (const kind of ["node", "arrow", "stroke", "cad"]) for (const one of live[kind].values()) {
      const e = this.entryOf(kind, one.id);
      if (e && ((e.x0 <= x1 && e.x1 >= x0 && e.y0 <= y1 && e.y1 >= y0) || (kind === "node" && pinned.has(one.id)) || guests?.has(`${kind}:${one.id}`)
        || keep.some(b => e.x0 <= b[2] && e.x1 >= b[0] && e.y0 <= b[3] && e.y1 >= b[1]))) continue;
      if (++gone > this.VIEW_BATCH * 4) { more = true; break; }
      this.dropLive(live, one);
    }
    const missing = this.wantedEntries().filter(e => !live[e.kind].has(e.id));
    if (missing.length > this.VIEW_BATCH) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, far = e => Math.abs((e.x0 + e.x1) / 2 - cx) + Math.abs((e.y0 + e.y1) / 2 - cy);
      missing.sort((a, b) => far(a) - far(b));
      missing.length = this.VIEW_BATCH;
      more = true;
    }
    this._depth = this.depthReader();
    if (missing.length) this.withCppPass(() => this.paintEntries(live, missing, { check: false }));
    if (wasFar) {
      const ghosts = [...live.node.values()].filter(one => one.ghost).map(one => this.entryOf("node", one.id)).filter(Boolean);
      if (ghosts.length) this.withCppPass(() => this.paintEntries(live, ghosts));
      if (!more) { this.leaveFar(); this.paintOverlay(live); } // a pintura fica por baixo até o último elemento aparecer
    }
    this._depth = null;
    if (more) this.cameraMoved();
  },

  /* ---------- por cima de tudo ---------- */

  // Pontas de seta, contorno dos grupos, alças e guias. Só mexe na página se algo mudou
  paintOverlay(live = this.liveView()) {
    if (!live || !this.board) return;
    const defs = this.svgDefs();
    if (live.defs !== defs || !live.defsEl) {
      if (!live.defsEl) {
        live.svg.innerHTML = `<defs></defs><g id="board-overlay"></g>`;
        live.defsEl = live.svg.firstElementChild;
        live.overlayEl = live.svg.lastElementChild;
      }
      if (live.defsEl) live.defsEl.innerHTML = defs;
      live.defs = defs;
    }
    const html = this.groupOutlinesHTML() + this.arrowHandlesHTML() + (this.cadHandlesMarkup?.() || "")
      + `<g id="board-anchor-overlay" pointer-events="none">${this.anchorPreviewHtml || ""}</g><g id="board-guides-overlay" pointer-events="none">${this._measure ? "" : this.alignGuidesHtml || ""}</g>${this.measureHTML?.() || ""}`;
    if (live.overlayEl) {
      if (live.overlay !== html) live.overlayEl.innerHTML = html;
      // A linha de uma seta que estava nascendo e foi interrompida
      for (const el of [...live.svg.children]) if (el !== live.defsEl && el !== live.overlayEl && el !== this.interaction?.liveLine) el.remove();
    }
    live.overlay = html;
    this.refreshLinkBadges?.();
  }
});
