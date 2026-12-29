/* A janela de camadas da Lousa e o número no botão dela. O que cada ação faz está em edicao/board-layers.js. */
(() => {
  const B = BoardEditor;
  const icon = d => `<svg fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    layers: '<path d="M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>',
    eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    eyeOff: '<path d="M4 4l16 16M9.500 5.900A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6.300 7.700A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-.9"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 8 0V11"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 7.700-1.500"/>',
    up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    into: '<path d="M12 3v11M7.500 9.500L12 14l4.500-4.500M4 19h16"/>',
    node: '<rect x="4" y="6" width="16" height="12" rx="2.500"/>', arrow: '<path d="M5 19L19 5M11 5h8v8"/>',
    stroke: '<path d="M3 16c3-9 6-9 8-4s5 4 10-5"/>', cad: '<path d="M4 20V5l15 15z"/>'
  };
  const esc = s => escapeHtml(String(s));
  const button = (act, name, d, extra = "") => `<button type="button" data-act="${act}" title="${name}" aria-label="${name}" ${extra}>${icon(ICONS[d])}</button>`;
  const flags = (item, what) => button("hidden", item.hidden ? `Mostrar ${what}` : `Ocultar ${what}`, item.hidden ? "eyeOff" : "eye", `class="${item.hidden ? "is-on" : ""}" aria-pressed="${!!item.hidden}"`)
    + button("locked", item.locked ? `Destravar ${what}` : `Travar ${what}`, item.locked ? "lock" : "unlock", `class="${item.locked ? "is-on" : ""}" aria-pressed="${!!item.locked}"`);
  const readGeometry = () => { try { return JSON.parse(localStorage.getItem("paperdash-lousa-camadas-win") || "{}") || {}; } catch (_) { return {}; } };

  const Layers = {
    open: false,
    el: null,
    closed: new Set(), // camadas recolhidas
    renaming: null,
    geometry: readGeometry(),
    signature: "",
    ROW: 28, // altura de uma linha, em px (css/modulos/lousa/lousa.css)
    ALL_ROWS: 200, // camada com mais elementos do que isto mostra só as linhas à vista
    shown: null, // id da camada → elementos dela, de cima para baixo

    // Cria a janela dentro da Lousa (chamada a cada renderWorkspace)
    mount(root) {
      root.insertAdjacentHTML("beforeend", `
        <section id="board-layers-win" class="md-studio-files-win${this.open ? " open" : ""}" role="dialog" aria-label="Camadas da Lousa">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(ICONS.layers)}<span>Camadas</span><span class="files-win-module board-layers-total"></span></span>
            <span class="board-layers-actions">
              <button type="button" class="nav-icon-3d header-action-3d kb-win-icon-btn is-xs" data-act="add" title="Nova camada" aria-label="Nova camada">${icon(ICONS.plus)}</button>
              <button type="button" class="md-studio-files-close" data-act="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
            </span>
          </div>
          <div class="board-layers-list" tabindex="0"></div>
        </section>`);
      this.el = root.lastElementChild;
      for (const [k, v] of Object.entries(this.geometry)) this.el.style[k] = `${v}px`;
      this.signature = "";
      this.bind();
      this.render();
    },

    toggle(force) {
      this.open = force ?? !this.open;
      this.renaming = null;
      this.signature = "";
      this.morph();
      this.render();
    },

    // A janela cresce a partir do botão de camadas e se recolhe para dentro dele
    morph() {
      const win = this.el, fab = document.getElementById("board-layers-fab");
      if (!win) return;
      const shown = win.classList.contains("open");
      const from = this.motion?.playState === "running" ? getComputedStyle(win) : null;
      const now = from && { transform: from.transform, opacity: from.opacity }; // trocou no meio do caminho: segue de onde está
      this.motion?.cancel();
      this.motion = null;
      if (!now && shown === this.open) return;
      win.classList.add("open");
      if (!fab || matchMedia("(prefers-reduced-motion: reduce)").matches) return win.classList.toggle("open", this.open);
      const w = win.getBoundingClientRect(), b = fab.getBoundingClientRect();
      const inside = {
        transform: `translate(${b.left + b.width / 2 - w.left - w.width / 2}px, ${b.top + b.height / 2 - w.top - w.height / 2}px) scale(${b.width / w.width}, ${b.height / w.height})`,
        opacity: 0
      };
      const full = { transform: "none", opacity: 1 };
      const motion = this.motion = win.animate(this.open ? [now || inside, { opacity: 1, offset: 0.5 }, full] : [now || full, { opacity: 1, offset: 0.5 }, inside],
        { duration: this.open ? 320 : 240, easing: this.open ? "cubic-bezier(0.22, 1, 0.36, 1)" : "cubic-bezier(0.5, 0, 0.75, 0.4)", fill: "forwards" });
      motion.onfinish = () => {
        win.classList.toggle("open", this.open);
        motion.cancel();
        if (this.motion === motion) this.motion = null;
      };
    },

    // Chamado a cada desenho da Lousa: junta os pedidos do mesmo quadro
    refresh() {
      if (this.pending) return;
      this.pending = requestAnimationFrame(() => {
        this.pending = 0;
        this.render();
      });
    },

    label(kind, item) {
      const def = B.SHAPE_DEFS[item.type]?.label, text = String(item.text || "").replace(/\s+/g, " ").trim();
      if (kind === "node" && !text && def) return def;
      return B._animTargetLabel?.(kind, item) || text.slice(0, 24) || "Elemento";
    },

    render() {
      const fab = document.getElementById("board-layers-fab"), layers = B.layers();
      if (fab) {
        document.getElementById("board-layers-count").textContent = layers.length;
        fab.setAttribute("aria-expanded", String(this.open));
        fab.setAttribute("aria-label", `Camadas: ${layers.length}`);
      }
      if (!this.open || !this.el?.isConnected || !B.board || this.dragged || B.interaction || this.el.querySelector(".board-layers-name input")) return;
      const active = B.activeLayer()?.id, items = this.itemsTopDown(), many = items.length > this.ALL_ROWS;
      // Com muitos elementos, comparar todos custa mais do que refazer as poucas linhas à vista
      const signature = many ? "" : JSON.stringify([layers, active, this.renaming, [...this.closed], B.selectedItems, items.map(i => [i.kind, i.item.id, i.item.layer, i.item.hidden, i.item.locked, this.label(i.kind, i.item)])]);
      if (signature && signature === this.signature) return;
      this.signature = signature;
      this.shown = new Map(layers.map(layer => [layer.id, []]));
      for (const it of items) (this.shown.get(it.item.layer) || this.shown.get(layers[0].id)).push(it);

      this.el.querySelector(".board-layers-total").textContent = `${layers.length} ${layers.length === 1 ? "camada" : "camadas"} · ${items.length.toLocaleString("pt-BR")} ${items.length === 1 ? "elemento" : "elementos"}`;
      const box = this.el.querySelector(".board-layers-list"), at = box.scrollTop;
      box.innerHTML = [...layers].reverse().map((layer, i) => {
        const mine = this.shown.get(layer.id), folded = this.closed.has(layer.id);
        return `<section class="board-layer${layer.hidden ? " is-hidden" : ""}${layer.id === active ? " is-active" : ""}" data-layer="${esc(layer.id)}">
          <header>
            ${button("fold", folded ? "Mostrar os elementos" : "Recolher os elementos", "down", `class="board-layers-fold${folded ? " is-folded" : ""}" aria-expanded="${!folded}"`)}
            <button type="button" class="board-layers-pick" data-act="pick" title="Colocar os elementos novos nesta camada" aria-label="Colocar os elementos novos nesta camada" aria-pressed="${layer.id === active}"></button>
            <span class="board-layers-name" title="Duplo clique para mudar o nome">${this.renaming === layer.id ? `<input type="text" maxlength="60" value="${esc(layer.name)}" aria-label="Nome da camada">` : esc(layer.name)}</span>
            <small>${mine.length.toLocaleString("pt-BR")}</small>
            ${B.selectedItems.length ? button("into", "Trazer a seleção para esta camada", "into") : ""}
            ${button("up", "Subir a camada", "up", i ? "" : "disabled")}${button("down", "Descer a camada", "down", i < layers.length - 1 ? "" : "disabled")}
            ${flags(layer, "a camada")}
            ${button("remove", "Remover a camada (os elementos passam para a vizinha)", "trash", layers.length > 1 ? "" : "disabled")}
          </header>
          ${folded ? "" : mine.length > this.ALL_ROWS ? `<ul data-many style="height:${mine.length * this.ROW + 6}px"></ul>` : `<ul>${this.rowsHTML(mine) || '<li class="is-empty">Camada vazia</li>'}</ul>`}
        </section>`;
      }).join("");
      box.scrollTop = at;
      this.fillRows();

      const input = this.el.querySelector(".board-layers-name input");
      if (!input) return;
      input.focus();
      input.select();
      const finish = (keep) => {
        const id = this.renaming;
        if (!id) return;
        this.renaming = null;
        const value = input.value;
        input.remove(); // enquanto o campo existe, a janela não se redesenha
        this.signature = "";
        if (keep) B.renameLayer(id, value);
        this.render();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") finish(e.key === "Enter"); });
      input.addEventListener("blur", () => finish(true));
    },

    // Todos os elementos, do de cima para o de baixo
    itemsTopDown() {
      B.ensureDepth();
      if (B.countItems() > 2000) return B.farOrder().filter(e => e.x0 === e.x0 && !(e.kind === "stroke" && B.isSmudge(e.item))).reverse(); // já em ordem, para a visão de longe
      const depth = B.depthReader();
      return B.elementLists().flatMap(([kind, list]) => list.filter(i => kind !== "stroke" || !B.isSmudge(i)).map(item => ({ kind, item, z: depth(kind, item) }))).sort((a, b) => b.z - a.z);
    },

    rowsHTML(items) {
      return items.map(({ kind, item }) => `
            <li draggable="true" data-kind="${kind}" data-id="${esc(item.id)}" class="${item.hidden ? "is-hidden" : ""}${B.isItemSelected(kind, item.id) ? " is-selected" : ""}">
              <button type="button" data-act="select" title="Selecionar">${icon(ICONS[kind])}<span>${esc(this.label(kind, item))}</span></button>
              ${flags(item, "o elemento")}
            </li>`).join("");
    },

    // Nas camadas com muitos elementos, as linhas que aparecem agora e algumas em volta
    fillRows() {
      const list = this.el?.querySelector(".board-layers-list");
      if (!list || this.dragged) return;
      const view = list.getBoundingClientRect(), scale = view.height / (list.offsetHeight || 1) || 1; // a janela pode estar crescendo
      for (const ul of list.querySelectorAll("ul[data-many]")) {
        const items = this.shown.get(ul.closest("[data-layer]").dataset.layer) || [], top = (view.top - ul.getBoundingClientRect().top) / scale;
        const from = Math.max(0, Math.min(items.length, Math.floor(top / this.ROW) - 12)), to = Math.min(items.length, Math.max(from, Math.ceil((top + list.clientHeight) / this.ROW) + 12)), key = `${from}-${to}`;
        if (ul.dataset.rows === key) continue;
        ul.dataset.rows = key;
        ul.style.paddingTop = `${from * this.ROW}px`;
        ul.innerHTML = this.rowsHTML(items.slice(from, to));
      }
    },

    act(name, layerId, ref) {
      if (name === "close") return this.toggle(false);
      if (name === "add") return B.addLayer();
      if (ref) {
        if (name !== "select") return B.toggleElementFlag([ref], name);
        const item = B.findItem(ref.kind, ref.id);
        if (B.isHidden(item)) return showToast("Este elemento está oculto. Mostre-o para selecionar.", "info");
        if (B.editingNodeId) B.commitNodeEdit(B.editingNodeId);
        B.setTool("select");
        B.selectedItems = B.expandGroupSelection([ref]);
        return B.renderNodesAndSvg();
      }
      if (name === "fold") {
        if (!this.closed.delete(layerId)) this.closed.add(layerId);
        return this.render();
      }
      if (name === "pick") {
        const layer = B.layers().find(l => l.id === layerId);
        if (layer.hidden || layer.locked) return showToast("Uma camada oculta ou travada não recebe elementos novos.", "info");
        B._activeLayerId = layerId;
        return this.render();
      }
      if (name === "into") return this.drop(B.selectedItems, layerId);
      if (name === "up" || name === "down") return B.moveLayer(layerId, name === "up" ? 1 : -1);
      if (name === "remove") return B.removeLayer(layerId);
      return B.toggleLayer(layerId, name);
    },

    // above: o elemento sobre o qual cair; sem ele, o topo da camada
    drop(refs, layerId, above = null) {
      if (!refs.length) return;
      B.pushHistory();
      B.placeInLayer(refs, layerId, above);
      B.commitLayers();
    },

    bind() {
      const win = this.el, head = win.querySelector(".md-studio-files-head");
      const refOf = row => row && !row.classList.contains("is-empty") ? { kind: row.dataset.kind, id: row.dataset.id } : null;
      for (const type of ["pointerdown", "wheel", "contextmenu"]) win.addEventListener(type, e => e.stopPropagation());
      win.querySelector(".board-layers-list").addEventListener("scroll", () => this.fillRows(), { passive: true });
      win.addEventListener("click", (e) => {
        e.stopPropagation();
        const btn = e.target.closest("[data-act]");
        if (btn) this.act(btn.dataset.act, btn.closest("[data-layer]")?.dataset.layer, refOf(btn.closest("li")));
      });
      win.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        if (!e.target.closest(".board-layers-name") || e.target.closest("input")) return;
        this.renaming = e.target.closest("[data-layer]").dataset.layer;
        this.render();
      });
      win.addEventListener("keydown", (e) => {
        e.stopPropagation(); // as teclas daqui não mexem na Lousa
        if (e.key === "Escape" && !e.target.closest("input")) this.toggle(false);
      });

      // Arrastar um elemento para outra camada, ou para cima e para baixo na mesma
      const mark = () => win.querySelectorAll(".is-drop").forEach(el => el.classList.remove("is-drop"));
      win.addEventListener("dragstart", (e) => {
        this.dragged = refOf(e.target.closest?.("li"));
        if (this.dragged) e.dataTransfer.setData("text/plain", this.dragged.id);
      });
      win.addEventListener("dragover", (e) => {
        e.stopPropagation();
        mark();
        const target = this.dragged && (e.target.closest("li") || e.target.closest("[data-layer]"));
        if (!target) return;
        e.preventDefault();
        target.classList.add("is-drop");
      });
      win.addEventListener("drop", (e) => {
        e.stopPropagation();
        const ref = this.dragged, layer = e.target.closest("[data-layer]")?.dataset.layer, over = refOf(e.target.closest("li"));
        this.dragged = null;
        mark();
        if (!ref || !layer) return;
        e.preventDefault();
        if (over?.id !== ref.id) this.drop([ref], layer, over && B.findItem(over.kind, over.id));
      });
      win.addEventListener("dragend", () => { this.dragged = null; mark(); this.render(); });

      // Mover pela barra de título; o tamanho muda pelo canto
      const save = () => localStorage.setItem("paperdash-lousa-camadas-win", JSON.stringify(this.geometry));
      let grab = null;
      head.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        head.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      head.addEventListener("pointermove", (e) => {
        if (!grab) return;
        this.geometry.left = Math.round(Math.max(0, Math.min(innerWidth - 80, e.clientX - grab.dx)));
        this.geometry.top = Math.round(Math.max(0, Math.min(innerHeight - 40, e.clientY - grab.dy)));
        win.style.left = `${this.geometry.left}px`;
        win.style.top = `${this.geometry.top}px`;
      });
      head.addEventListener("lostpointercapture", () => { grab = null; save(); });
      new ResizeObserver(() => {
        if (!win.offsetWidth) return;
        Object.assign(this.geometry, { width: win.offsetWidth, height: win.offsetHeight });
        save();
      }).observe(win);
    }
  };

  // Durante um arraste a lista espera; ao soltar, ela se atualiza
  window.addEventListener("pointerup", () => { if (Layers.open && APP.activeTab === "lousa") Layers.refresh(); });

  window.BoardLayers = Layers;
})();
