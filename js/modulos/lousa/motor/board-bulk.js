/**
 * Operações com milhares de elementos: colar, duplicar, apagar, limpar, desfazer, refazer e abrir. Feitas de uma vez, parariam a
 * página por segundos; aqui elas andam em fatias, com uma barra de avanço e, enquanto a Lousa ainda não mudou, um Cancelar.
 *
 * Cada operação é um gerador (`*algoSteps`): entrega a parte já feita, de 0 a 1, ou "fixed" quando começa a mudar a Lousa e não dá
 * mais para cancelar. `runSteps()` o executa inteiro na hora, se for pequena, ou em fatias, e aí devolve uma promessa. Enquanto
 * `_bulk` existe, a Lousa não recebe toques nem teclas, e nada é gravado: o banco fica com a versão de antes ou a de depois.
 */
Object.assign(BoardEditor, {
  BULK_MIN: 3000, // com menos elementos do que isto, de uma vez
  BULK_SLICE: 28, // ms de trabalho entre um respiro e outro
  _bulk: null, // { cancelled, fixed, done }

  runSteps(count, label, steps) {
    if (count >= this.BULK_MIN && !this._bulk && document.getElementById("board-shell")) return this.runBulk(label, steps);
    for (;;) { const r = steps.next(); if (r.done) return r.value; }
  },

  // Devolve o resultado do gerador, ou null se foi cancelada
  runBulk(label, steps) {
    const bulk = this._bulk = { cancelled: false, fixed: false, done: null };
    return (bulk.done = (async () => {
      const bar = this.bulkBar(label, () => { bulk.cancelled = true; }), breathe = () => new Promise(next => setTimeout(next));
      let part = 0;
      try {
        await breathe();
        for (;;) {
          const end = performance.now() + this.BULK_SLICE;
          do {
            const r = steps.next();
            if (r.done) return r.value;
            if (r.value === "fixed") { bulk.fixed = true; bar.fix(); } else part = r.value;
          } while (performance.now() < end);
          if (bulk.cancelled && !bulk.fixed) { steps.return(); return null; }
          bar.set(part);
          await breathe();
        }
      } finally {
        bar.close();
        if (this._bulk === bulk) this._bulk = null;
      }
    })());
  },

  // A barra por cima da Lousa. Aparece só se a operação demorar; os toques e as teclas param desde já
  bulkBar(label, onCancel = null) {
    const shell = document.getElementById("board-shell"), el = document.createElement("div"), stop = new AbortController();
    el.id = "board-bulk";
    el.innerHTML = `<div role="status"><b>${escapeHtml(label)}</b><progress max="1" value="0" aria-label="${escapeHtml(label)}"></progress><button type="button"${onCancel ? "" : " hidden"}>Cancelar</button></div>`;
    const [bar, button] = [el.querySelector("progress"), el.querySelector("button")];
    const cancel = () => { if (!button.hidden) { button.disabled = true; onCancel?.(); } };
    button.addEventListener("click", cancel);
    for (const type of ["pointerdown", "wheel", "contextmenu", "dblclick"]) el.addEventListener(type, e => { e.stopPropagation(); if (type === "wheel" || type === "contextmenu") e.preventDefault(); }, { passive: false });
    window.addEventListener("keydown", (e) => {
      if (!el.isConnected || APP.activeTab !== "lousa" || (e.target === button && e.key !== "Escape")) return;
      e.stopImmediatePropagation();
      if (e.key === "Escape") cancel();
      if (!/^F\d|^Tab$/.test(e.key)) e.preventDefault();
    }, { capture: true, signal: stop.signal });
    shell?.appendChild(el);
    return {
      set: part => { bar.value = Math.max(bar.value, part); },
      fix: () => { button.hidden = true; },
      close: () => { stop.abort(); el.remove(); }
    };
  },

  countText(n, one = "elemento", many = "elementos") { return n === 1 ? `1 ${one}` : `${n.toLocaleString("pt-BR")} ${many}`; },

  /* ---------- limite de memória ---------- */

  ITEM_BYTES: 2100, // o que um elemento comum ocupa, com a ficha, a cópia do Desfazer e a seleção; medido com 1 milhão deles

  // Quantos elementos a Lousa aguenta neste aparelho, com folga
  itemLimit() {
    const heap = performance.memory?.jsHeapSizeLimit, ram = (navigator.deviceMemory || (matchMedia("(pointer: coarse)").matches ? 4 : 8)) * 1e9;
    return Math.floor(Math.min(heap ? heap * 0.55 : Infinity, ram * 0.16) / this.ITEM_BYTES);
  },

  countItems(board = this.board) { return board.nodes.length + board.arrows.length + board.strokes.length + (board.cadShapes?.length || 0); },

  // Pergunta antes de passar do limite. Devolve true se cabe; senão, a promessa do que a pessoa escolher
  fitsInMemory(adding) {
    const total = this.countItems() + adding, limit = this.itemLimit();
    if (adding < this.BULK_MIN || total <= limit) return true;
    return this.askBoard({
      title: "Lousa muito grande",
      text: `A Lousa ficaria com ${this.countText(total)}. Neste aparelho, acima de ${this.countText(limit)} pode faltar memória, e a página pode fechar.`,
      ok: "Continuar mesmo assim"
    }).then(Boolean);
  },

  // Faz `run` na hora, se couber; senão, só depois de a pessoa aceitar, e se a Lousa ainda for a mesma
  ifFits(adding, run) {
    const fits = this.fitsInMemory(adding);
    if (fits === true) return run();
    const board = this.board;
    return fits.then(yes => { if (yes && this.board === board) return run(); });
  },

  /* ---------- perguntas ---------- */

  _asking: null, // fecha a pergunta aberta

  // Janela do app no lugar de prompt() e confirm(). Com `value`, pede um texto. Devolve o texto (ou true), ou null se a pessoa desistir
  askBoard({ title, text = "", value = null, ok = "Salvar" }) {
    this._asking?.(null);
    return new Promise((resolve) => {
      const el = document.createElement("div"), stop = new AbortController(), before = document.activeElement;
      el.id = "board-ask-modal";
      el.className = "fixed inset-0 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm";
      el.innerHTML = `
        <div role="${value === null ? "alertdialog" : "dialog"}" aria-modal="true" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4">
          <h3 class="text-base font-bold text-slate-900 dark:text-white"></h3>
          ${value === null ? `<p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"></p>` : `<input type="text" class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500" />`}
          <div class="flex justify-end gap-2">
            <button type="button" data-no class="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">Cancelar</button>
            <button type="button" data-ok class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition"></button>
          </div>
        </div>`;
      const heading = el.querySelector("h3"), input = el.querySelector("input"), no = el.querySelector("[data-no]"), yes = el.querySelector("[data-ok]");
      heading.textContent = title;
      el.querySelector("[role]").setAttribute("aria-label", title);
      if (input) {
        input.value = value;
        input.setAttribute("aria-label", title);
      } else el.querySelector("p").textContent = text;
      yes.textContent = ok;

      const close = (answer) => {
        this._asking = null;
        stop.abort();
        el.remove();
        before?.focus?.();
        resolve(answer);
      };
      const accept = () => close(input ? input.value : true);
      this._asking = close;
      no.onclick = () => close(null);
      yes.onclick = accept;
      el.onpointerdown = (e) => { e.stopPropagation(); if (e.target === el) close(null); };
      // Enquanto a janela está aberta, as teclas são dela: os atalhos da Lousa não agem
      window.addEventListener("keydown", (e) => {
        e.stopImmediatePropagation();
        if (e.isComposing) return;
        if (e.key === "Escape") { e.preventDefault(); close(null); }
        else if (e.key === "Enter" && e.target === input) { e.preventDefault(); accept(); }
        else if (e.key === "Tab") {
          const stops = [input, no, yes].filter(Boolean), at = stops.indexOf(document.activeElement);
          e.preventDefault();
          stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
        }
      }, { capture: true, signal: stop.signal });
      document.body.appendChild(el);
      if (input) { input.focus(); input.select(); } else no.focus();
    });
  },

  /* ---------- copiar ---------- */

  // Cópia de um valor simples. Os textos são os mesmos do original, sem gastar memória de novo. skip: chaves que ficam de fora
  cloneValue(value, skip = null) {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      const out = new Array(value.length);
      for (let i = 0; i < out.length; i++) out[i] = this.cloneValue(value[i]);
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) if (value[key] !== undefined && !skip?.has(key)) out[key] = this.cloneValue(value[key]);
    return out;
  },

  // Na ordem de `keys`. As alturas são inteiros quase sem buraco: pôr cada um na sua casa é bem mais rápido que ordenar
  inKeyOrder(items, keys) {
    let sorted = true, low = Infinity, top = -Infinity;
    for (let i = 0; i < keys.length; i++) {
      if (i && keys[i] < keys[i - 1]) sorted = false;
      if (keys[i] < low) low = keys[i];
      if (keys[i] > top) top = keys[i];
    }
    if (sorted) return items;
    const order = keys.map((_, i) => i);
    if (!(top - low < items.length * 6 + 1000)) return order.sort((a, b) => keys[a] - keys[b] || a - b).map(i => items[i]);
    const slots = [];
    for (const i of order) { const at = Math.floor(keys[i] - low); (slots[at] ||= []).push(i); }
    return slots.flatMap(list => list.sort((a, b) => keys[a] - keys[b] || a - b).map(i => items[i]));
  },

  // Põe na Lousa as cópias de `source` ({ nodes, arrows, strokes, cadShapes }), deslocadas, por cima de tudo e selecionadas. O
  // resultado é quantas são
  *copySteps(source, offset) {
    const LEFT = new Set(["z", "layer", "hidden", "locked"]), KINDS = [["node", source.nodes, "node"], ["arrow", source.arrows, "arr"], ["stroke", source.strokes, "stk"], ["cad", source.cadShapes || [], "cad"]];
    const total = KINDS.reduce((sum, [, list]) => sum + list.length, 0), depth = this.depthReader(), made = {}, copies = [], keys = [], selection = [];
    const ids = { node: new Map(), arrow: new Map() }, groups = new Map(), move = v => Math.round((v || 0) + offset), moveAll = list => list.map(p => ({ x: Math.round(p.x + offset), y: Math.round(p.y + offset) }));
    let done = 0, grouped = false;
    for (const src of source.arrows) ids.arrow.set(src.id, this.genId("arr")); // uma seta pode estar presa em outra que vem depois
    for (const [kind, list, prefix] of KINDS) {
      made[kind] = [];
      for (const src of list) {
        const id = kind === "arrow" ? ids.arrow.get(src.id) : this.genId(prefix);
        const copy = kind === "cad" && this.cloneCadShape ? this.cloneCadShape(src, offset, offset, id) : this.cloneValue(src, LEFT);
        copy.id = id;
        if (kind === "node") {
          ids.node.set(src.id, id);
          copy.x = move(copy.x);
          copy.y = move(copy.y);
        } else if (kind === "arrow") {
          for (const key of ["x1", "y1", "x2", "y2"]) copy[key] = move(copy[key]);
          for (const key of ["waypoints", "curvePoints"]) if (Array.isArray(copy[key])) copy[key] = moveAll(copy[key]);
          // Presa em um bloco ou em outra seta: só continua se ele foi copiado junto
          for (const key of ["startBind", "endBind"]) {
            const bind = copy[key], [map, field] = bind?.arrowId ? [ids.arrow, "arrowId"] : [ids.node, "nodeId"];
            if (!bind?.[field]) continue;
            if (map.has(bind[field])) bind[field] = map.get(bind[field]);
            else delete copy[key];
          }
        } else if (kind === "stroke" && Array.isArray(copy.points)) {
          for (const p of copy.points) { p[0] = Number((p[0] + offset).toFixed(1)); p[1] = Number((p[1] + offset).toFixed(1)); }
        }
        if (kind === "cad") for (const key of LEFT) delete copy[key];
        if (copy.groupId) {
          grouped = true;
          if (!groups.has(copy.groupId)) groups.set(copy.groupId, this.genId("grp"));
          copy.groupId = groups.get(copy.groupId);
        }
        made[kind].push(copy);
        copies.push(copy);
        keys.push(depth("node", src));
        selection.push({ kind, id });
        if (!(++done & 127)) yield done / total * 0.6;
      }
    }
    // Por cima de tudo, na mesma ordem entre elas, à vista e soltas
    let top = 0;
    for (const [, list] of this.elementLists()) for (const item of list) if (item.z > top) top = item.z;
    for (const copy of this.inKeyOrder(copies, keys)) copy.z = ++top;

    yield "fixed";
    this.pushHistory([]);
    let put = 0;
    for (const [kind] of KINDS) {
      if (!made[kind].length) continue;
      if (kind === "cad") this.ensureBoardCadShapes?.();
      const list = this.listOf(kind);
      for (let i = 0; i < made[kind].length; i += 256) {
        const some = made[kind].slice(i, i + 256);
        for (const copy of some) list.push(copy);
        this.listIndex(kind);
        for (const copy of some) this.noteChange(kind, copy.id);
        if (kind === "arrow") this.syncBoundArrows(null, some);
        put += some.length;
        yield 0.6 + put / total * 0.3;
      }
    }
    this.selectedItems = grouped ? this.expandGroupSelection(selection) : selection;
    yield* this.settleSteps(0.9, 1);
    this.scheduleSave(true);
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    return total;
  },

  /* ---------- apagar ---------- */

  // refs: [{ kind, id }]. O resultado é quantos saíram
  *removeSteps(refs) {
    const kinds = { node: new Set(), arrow: new Set(), stroke: new Set(), cad: new Set() }, touched = [];
    let done = 0;
    for (const { kind, id } of refs) {
      const item = this.findItem(kind, id);
      if (!item) continue;
      kinds[kind].add(id);
      touched.push([kind, item]);
      if (kind === "node" || kind === "arrow") for (const arr of this.arrowsOf(kind === "node" ? id : `>${id}`)) touched.push(["arrow", arr]); // vão se soltar
      if (!(++done & 255)) yield done / refs.length * 0.3;
    }
    yield "fixed";
    this.pushHistory(touched);
    this.fadeOutElements(refs);
    let out = 0;
    for (const kind in kinds) {
      const ids = [...kinds[kind]], size = Math.max(4000, Math.ceil(ids.length / 12));
      for (let i = 0; i < ids.length; i += size) {
        this.removeItems(kind, new Set(ids.slice(i, i + size)));
        out += Math.min(size, ids.length - i);
        yield 0.3 + out / refs.length * 0.5;
      }
    }
    this.clearSelection();
    this.editingNodeId = null;
    yield* this.settleSteps(0.8, 1);
    this.scheduleSave(true);
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    this.updateToolbarUI();
    this.checkCustomShapeBounds?.();
    return out;
  },

  /* ---------- abrir ---------- */

  // As fichas da Lousa que acabou de chegar do banco
  *indexSteps() {
    const total = this.countItems() || 1, ix = this._ix = this.freshIndex();
    let done = 0;
    for (const kind of ["node", "arrow", "stroke", "cad"]) {
      const list = this.listOf(kind), index = ix.lists[kind] = { list, entries: [], map: new Map() };
      for (let i = index.entries.length; i < list.length; i++) {
        this.addEntry(index, kind, list[i]);
        if (!(++done & 511)) yield done / total;
      }
    }
  }
});
