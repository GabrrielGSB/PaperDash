/* Janela dos modelos do menu circular, aberta de dentro do editor (js/componentes/radial-editor.js): o mesmo gerenciador de arquivos
   dos módulos (classes .md-studio-files-* e .md-studio-ex-*), com a prévia do menu e as perguntas antes de substituir.
   O que fica guardado está em modelos-de-menu-dados.js. */
(function (root) {
  "use strict";

  const Data = root.PDMenuModels;
  const DEFAULT_ID = "padrao";
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const modelArt = (locked) => `<svg class="md-studio-ex-icon-svg mm-model-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 5h.01M17 7h.01M19 12h.01M17 17h.01M12 19h.01M7 17h.01M5 12h.01M7 7h.01" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>${locked
    ? '<svg class="mm-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' : ""}`;

  const esc = (s) => escapeHtml(String(s));
  const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
  const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });
  const editor = () => root.RadialMenuEditor;
  // A ordem das chaves muda de um módulo para outro; a comparação não pode depender dela
  const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const fail = (err) => showToast(err?.name === "QuotaExceededError" ? "Não há espaço no navegador para guardar. Exclua modelos ou exporte e apague." : err.message, "error");

  /* ---------- o menu do editor ---------- */
  // O menu como o editor o salvaria, para comparar e guardar
  const current = () => editor().configSnapshot();
  const normalized = (config) => editor().configSnapshot(config);

  function savedSomewhere(config) {
    const text = canon(config);
    return [{}, ...Data.modelsOf(Data.readStore(), Win.module).map((m) => m.config)].some((c) => canon(normalized(c)) === text);
  }

  function knownIds(config) {
    const known = new Set(editor()._getCatalogMap().keys());
    const pages = new Set([...editor()._getEditablePages().map((p) => p.id), ...Object.keys(config.sections)]);
    for (const page of pages) editor()._getDefaultPageItems(page).forEach((it) => known.add(it.id));
    return known;
  }

  /* ---------- prévia e perguntas ---------- */
  let overlay = null; // { el, resolve }

  function closeOverlay(result = null) {
    if (!overlay) return;
    const { el, resolve } = overlay;
    overlay = null;
    PDSelect.close();
    el.remove();
    resolve(result);
  }

  function openOverlay(className, html, focus) {
    closeOverlay();
    const el = document.createElement("div");
    el.className = `mm-overlay ${className}`;
    el.innerHTML = html;
    ["pointerdown", "wheel", "keydown", "contextmenu"].forEach((n) => el.addEventListener(n, (e) => e.stopPropagation()));
    document.body.appendChild(el);
    return new Promise((resolve) => {
      overlay = { el, resolve };
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const answer = e.target.closest("[data-answer]");
        if (answer) closeOverlay(answer.dataset.answer || null);
        else if (e.target === el) closeOverlay();
      });
      el.querySelector(focus)?.focus();
    });
  }

  const ask = (title, text, buttons) => openOverlay("mm-ask", `
    <div class="mm-ask-box bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4" role="alertdialog" aria-modal="true" aria-label="${esc(title)}">
      <h2 class="text-sm font-bold text-slate-900 dark:text-white">${esc(title)}</h2>
      <p class="text-xs text-slate-500 dark:text-slate-400">${esc(text)}</p>
      <div class="mm-buttons">
        <button type="button" data-answer="" class="mm-btn">Cancelar</button>
        ${buttons.map(([value, label], i) => `<button type="button" data-answer="${value}" class="mm-btn${i === buttons.length - 1 ? " is-main" : ""}">${esc(label)}</button>`).join("")}
      </div>
    </div>`, ".mm-btn.is-main");

  function ringHtml(config, page) {
    const draft = editor()._buildDraft(config), section = draft.sections[page] || draft.sections.main || { items: [], maxItems: 12 };
    const find = new Map([...editor()._getCatalogMap(), ...editor()._getDefaultPageItems(page).map((it) => [it.id, it])]);
    const items = [...section.items, ...(section.unknown || [])].slice(0, section.maxItems);
    return `<div class="radial-ed-ring-box" data-open="true"><div class="pdf-radial-ring"></div>${items.map((id, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, items.length), it = find.get(id);
      const x = +(Math.cos(angle) * 78).toFixed(2), y = +(Math.sin(angle) * 78).toFixed(2);
      return `<span class="pdf-radial-item radial-ed-ring-item${it ? "" : " is-empty-slot mm-missing"}" title="${esc(it?.label || id)}" style="--rx:${x}px; --ry:${y}px; --rx-hover:${x}px; --ry-hover:${y}px;">${it ? editor()._renderItemInner(it) : ""}</span>`;
    }).join("")}</div>`;
  }

  // models: [{ name, config }]. Devolve "ok" se a pessoa confirmar; action vazio só mostra
  function preview(models, action) {
    const known = knownIds(models[0].config);
    const gone = [...new Set(models.flatMap((m) => Data.missing(m.config, known)))];
    const usable = models.some((m) => Object.values(m.config.sections).some((s) => !s.items.length || s.items.some((id) => known.has(id) || id.startsWith("page:")))
      || !Object.keys(m.config.sections).length);
    const pagesOf = (m) => {
      const pages = [...editor()._getEditablePages(), ...Object.entries(m.config.sections).filter(([, s]) => s.isCustomSubmenu).map(([id, s]) => ({ id, label: s.label || id }))];
      return pages.map((p) => `<option value="${esc(p.id)}">${esc(p.label)}</option>`).join("");
    };
    const done = openOverlay("mm-view radial-ed-backdrop", `
      <div class="radial-ed-win mm-preview" role="dialog" aria-modal="true" aria-label="Prévia do menu">
        <button type="button" class="radial-ed-close-btn" data-answer="" title="Fechar" aria-label="Fechar">${icon("M6 18L18 6M6 6l12 12")}</button>
        <h2 class="mm-title">${esc(models.length === 1 ? models[0].name : `${models.length} modelos`)}</h2>
        ${models.length > 1 ? `<select class="radial-ed-section" data-pick="model" aria-label="Modelo mostrado">${models.map((m, i) => `<option value="${i}">${esc(m.name)}</option>`).join("")}</select>` : ""}
        <select class="radial-ed-section" data-pick="page" aria-label="Menu mostrado">${pagesOf(models[0])}</select>
        <div class="mm-ring">${ringHtml(models[0].config, "main")}</div>
        ${gone.length ? `<p class="mm-warning" role="status">${gone.length === 1 ? "1 comando não existe mais e fica de fora" : `${gone.length} comandos não existem mais e ficam de fora`}: ${esc(gone.join(", "))}.</p>` : ""}
        <div class="mm-buttons">
          <button type="button" data-answer="" class="mm-btn">${action ? "Cancelar" : "Fechar"}</button>
          ${action ? `<button type="button" data-answer="ok" class="mm-btn is-main"${usable ? "" : " disabled"}>${esc(action)}</button>` : ""}
        </div>
      </div>`, ".mm-btn");
    const el = overlay.el;
    let model = models[0];
    el.addEventListener("change", (e) => {
      const pick = e.target.dataset?.pick;
      if (!pick) return;
      const page = el.querySelector('[data-pick="page"]');
      if (pick === "model") {
        model = models[+e.target.value];
        page.innerHTML = pagesOf(model);
      }
      el.querySelector(".mm-ring").innerHTML = ringHtml(model.config, page.value);
    });
    initCustomSelects(el);
    return done;
  }

  /* ---------- a janela ---------- */
  const Win = {
    el: null,
    module: null,
    folder: "",
    selected: null, // "model:<id>" ou "folder:<caminho>"
    renaming: null,

    isOpen() { return !!this.el?.classList.contains("open"); },

    toggle(module) { return this.isOpen() ? this.close() : this.open(module); },

    open(module) {
      if (!Data.MODULES[module]) return;
      if (this.module !== module) this.folder = "";
      this.module = module;
      this.selected = this.renaming = null;
      this.mount();
      this.el.querySelector(".files-win-module").textContent = Data.MODULES[module];
      this.el.classList.add("open");
      this.render();
      this.el.querySelector(".md-studio-ex-shell").focus({ preventScroll: true });
      this.syncButton();
    },

    close() {
      closeOverlay();
      this.closeMenu();
      this.el?.classList.remove("open");
      this.renaming = null;
      this.syncButton();
    },

    syncButton() { document.querySelector(".radial-ed-models-anchor button")?.setAttribute("data-active", String(this.isOpen())); },

    mount() {
      if (this.el) return;
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-fx="${act}" title="${label}" aria-label="${label}">${icon(d)}</button>`;
      const box = document.createElement("div");
      box.innerHTML = `
        <section id="radial-models-win" class="md-studio-files-win" role="dialog" aria-label="Modelos de menu">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(FOLDER)}<span>Modelos de menu</span><span class="files-win-module"></span></span>
            <button type="button" class="md-studio-files-close" data-fx="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
          </div>
          <div class="md-studio-ex-shell" tabindex="0">
            <div class="md-studio-ex-nav">
              <button type="button" class="md-studio-ex-back-btn" data-fx="back" title="Voltar" aria-label="Voltar">←</button>
              <div class="md-studio-ex-crumbs"></div>
              <div class="md-studio-ex-actions">
                ${action("save", "Salvar menu atual", "M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8")}
                ${action("newfolder", "Nova pasta", `${FOLDER}M12 11v6M9 14h6`)}
                ${action("import", "Importar modelos", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
                <input type="file" class="mm-import" accept=".json,application/json" hidden>
                ${action("export", "Exportar tudo", "M12 15V3.5M7.5 8L12 3.5 16.5 8M4 17v3h16v-3")}
              </div>
            </div>
            <div class="md-studio-ex-grid"></div>
            <div class="md-studio-ex-foot">
              <span class="mm-count"></span>
              <span class="md-studio-ex-hint">Duplo clique mostra a prévia · botão direito: opções · arraste para mover</span>
            </div>
          </div>
          <div class="md-studio-ex-ctx" role="menu"></div>
        </section>`;
      this.el = box.firstElementChild;
      document.body.appendChild(this.el);
      this.bind();
    },

    render() {
      if (!this.el) return;
      const store = Data.readStore(), folders = Data.foldersOf(store, this.module);
      if (this.folder && !folders.includes(this.folder)) this.folder = "";
      const segs = this.folder ? this.folder.split("/") : [];
      const crumbs = [{ name: "Modelos", path: "" }, ...segs.map((s, i) => ({ name: s, path: segs.slice(0, i + 1).join("/") }))];
      this.el.querySelector(".md-studio-ex-crumbs").innerHTML = crumbs.map((c, i) =>
        `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === crumbs.length - 1 ? " is-current" : ""}" data-folder="${esc(c.path)}">${esc(c.name)}</button>`).join("");
      this.el.querySelector('[data-fx="back"]').disabled = !this.folder;
      const exportBtn = this.el.querySelector('[data-fx="export"]');
      exportBtn.title = this.folder ? "Exportar esta pasta" : "Exportar tudo";
      exportBtn.setAttribute("aria-label", exportBtn.title);

      const items = [
        ...(this.folder ? [] : [{ key: `model:${DEFAULT_ID}`, name: Data.DEFAULT_NAME, art: modelArt(true), fixed: true }]),
        ...folders.filter((f) => dirOf(f) === this.folder).map((f) => ({ key: `folder:${f}`, name: baseOf(f), art: folderArt })).sort(byName),
        ...Data.modelsOf(store, this.module).filter((m) => m.folder === this.folder).map((m) => ({ key: `model:${m.id}`, name: m.name, art: modelArt() })).sort(byName)
      ];
      const grid = this.el.querySelector(".md-studio-ex-grid");
      grid.innerHTML = items.map((it) => `<div class="md-studio-ex-tile${this.selected === it.key ? " is-selected" : ""}" data-key="${esc(it.key)}" draggable="${!it.fixed && this.renaming !== it.key}" title="${esc(it.name)}">
          <div class="md-studio-ex-icon">${it.art}</div>
          ${this.renaming === it.key
            ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.name)}" aria-label="Novo nome">`
            : `<div class="md-studio-ex-label">${esc(it.name)}</div>`}
        </div>`).join("") || `<div class="md-studio-ex-empty">Pasta vazia. Use os botões acima para guardar o menu atual ou criar uma pasta.</div>`;
      root.PDFileFx.enter("menu-modelos", `${this.module}/${this.folder}`, grid);
      this.el.querySelector(".mm-count").textContent = `${items.length} ${items.length === 1 ? "item" : "itens"}`;
      const input = this.el.querySelector(".md-studio-ex-rename-inp");
      if (!input) return;
      input.focus();
      input.select();
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") this.finishRename(input.value);
        else if (e.key === "Escape") this.finishRename(null);
      });
      input.addEventListener("blur", () => this.finishRename(input.value));
    },

    split(key) { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)]; },

    select(key) {
      this.selected = key;
      this.el.querySelectorAll(".md-studio-ex-tile").forEach((t) => t.classList.toggle("is-selected", t.dataset.key === key));
    },

    enter(folder) {
      this.folder = folder;
      this.selected = this.renaming = null;
      this.render();
    },

    modelFor(id) {
      return id === DEFAULT_ID ? { id, name: Data.DEFAULT_NAME, folder: "", config: { sections: {}, shortcuts: {} } } : Data.get(id);
    },

    async finishRename(value) {
      const key = this.renaming;
      if (!key) return;
      this.renaming = null;
      const [kind, id] = this.split(key), name = value?.replace(/[\\/]/g, "").trim();
      try {
        if (name && kind === "folder" && name !== baseOf(id)) {
          const to = dirOf(id) ? `${dirOf(id)}/${name}` : name;
          if (!Data.moveFolder(this.module, id, to)) showToast(`Já existe a pasta "${name}".`, "warning");
          else this.selected = `folder:${to}`;
        } else if (name && kind === "model") {
          const model = Data.get(id);
          if (model && name !== model.name) {
            const taken = name.toLocaleLowerCase("pt-BR") === Data.DEFAULT_NAME.toLocaleLowerCase("pt-BR") || Data.modelsOf(Data.readStore(), this.module)
              .some((m) => m.id !== id && m.folder === model.folder && m.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"));
            this.render();
            if (taken && !(await ask("Já existe um modelo com este nome", `Os dois podem ficar; o novo recebe o nome "${name} (2)".`, [["ok", "Manter os dois"]]))) return;
            Data.change(id, { name });
          }
        }
      } catch (err) { fail(err); }
      this.render();
    },

    saveCurrent() {
      try {
        const model = Data.add(this.module, "Modelo", current(), this.folder);
        this.selected = this.renaming = `model:${model.id}`;
      } catch (err) { fail(err); }
      this.render();
    },

    createFolder() {
      try { this.selected = this.renaming = `folder:${Data.createFolder(this.module, this.folder)}`; } catch (err) { fail(err); }
      this.render();
    },

    async show(id) {
      const model = this.modelFor(id);
      if (model && (await preview([model], "Aplicar"))) await this.apply(model, true);
    },

    // Aplica o modelo no editor e salva no módulo. Se o menu atual não está guardado em nenhum modelo, pergunta antes
    async apply(model) {
      try {
        if (!savedSomewhere(current())) {
          const answer = await ask("Guardar o menu atual como modelo?", "Aplicar outro modelo substitui o menu atual.", [["skip", "Aplicar sem guardar"], ["keep", "Guardar e aplicar"]]);
          if (!answer) return;
          if (answer === "keep") Data.add(this.module, "Menu anterior", current(), this.folder);
        }
        editor().applyConfig(model.config);
        showToast(`Menu "${model.name}" aplicado.`, "success");
      } catch (err) { fail(err); }
      this.render();
    },

    download(data, name) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `menu-${this.module}-${name.replace(/[<>:"/\\|?*]+/g, "-")}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },

    exportKey(key) {
      if (!key) return this.download(Data.exportData(this.module, { folder: this.folder }), this.folder ? baseOf(this.folder) : "modelos");
      const [kind, id] = this.split(key);
      if (kind === "folder") return this.download(Data.exportData(this.module, { folder: id }), baseOf(id));
      const model = this.modelFor(id);
      if (!model) return;
      const data = id === DEFAULT_ID
        ? { ...Data.exportData(this.module, { id }), models: [{ name: "Cópia do Padrão", folder: "", config: normalized({}) }] }
        : Data.exportData(this.module, { id });
      this.download(data, model.name);
    },

    async importFile(file) {
      try {
        const found = Data.parseImport(await file.text(), this.module);
        if (found.models.length && !(await preview(found.models, "Importar"))) return;
        const names = new Set(Data.modelsOf(Data.readStore(), this.module).map((m) => `${m.folder}/${m.name}`.toLocaleLowerCase("pt-BR")));
        const prefix = this.folder ? `${this.folder}/` : "";
        const repeated = found.models.filter((m) => names.has(`${(prefix + m.folder).replace(/\/$/, "")}/${m.name}`.toLocaleLowerCase("pt-BR")));
        if (repeated.length && !(await ask("Já existe um modelo com este nome", repeated.length === 1
          ? `Os dois podem ficar; o novo recebe o nome "${repeated[0].name} (2)".`
          : `${repeated.length} nomes repetidos. Os dois de cada um ficam; o novo recebe um número.`, [["ok", "Manter os dois"]]))) return;
        const added = Data.importData(this.module, found, this.folder);
        this.selected = added[0] ? `model:${added[0].id}` : null;
        showToast(`${added.length === 1 ? "1 modelo importado" : `${added.length} modelos importados`} de "${file.name}".`, "success");
      } catch (err) { fail(new Error(`"${file.name}": ${err.message}`)); }
      this.render();
    },

    vanish(key, done) { root.PDFileFx.leave(this.el.querySelector(".md-studio-ex-grid"), key, done); },

    remove(key) {
      const [kind, id] = this.split(key);
      if (id === DEFAULT_ID) return showToast("O modelo Padrão não pode ser apagado.", "info");
      const erase = () => this.vanish(key, () => {
        try {
          if (kind === "folder") Data.removeFolder(this.module, id);
          else Data.remove(id);
        } catch (err) { fail(err); }
        this.selected = null;
        this.render();
      });
      // Excluir pasta não apaga modelos: eles sobem para a pasta de cima
      if (kind === "folder") return erase();
      const text = document.getElementById("confirm-modal-text"), btn = document.getElementById("confirm-modal-btn"), model = Data.get(id);
      if (!text || !btn || !model) return;
      text.textContent = `Excluir o modelo "${model.name}"? Isso não pode ser desfeito.`;
      btn.onclick = () => { closeModal("confirm-modal"); erase(); };
      openModal("confirm-modal");
      btn.focus();
    },

    move(key, folder) {
      const [kind, id] = this.split(key);
      if (id === DEFAULT_ID) return;
      try {
        if (kind === "model") Data.change(id, { folder });
        else {
          const to = folder ? `${folder}/${baseOf(id)}` : baseOf(id);
          if (to !== id && !Data.moveFolder(this.module, id, to)) showToast(`Não dá para mover: já existe a pasta "${baseOf(id)}" no destino.`, "warning");
        }
      } catch (err) { fail(err); }
      this.selected = null;
      this.render();
    },

    openItem(key) {
      const [kind, id] = this.split(key);
      if (kind === "folder") return this.enter(id);
      return this.show(id);
    },

    duplicate(id) {
      const model = this.modelFor(id);
      if (!model) return;
      try {
        const copy = Data.add(this.module, id === DEFAULT_ID ? "Cópia do Padrão" : model.name, id === DEFAULT_ID ? normalized({}) : model.config, this.folder);
        this.selected = `model:${copy.id}`;
      } catch (err) { fail(err); }
      this.render();
    },

    closeMenu() { this.el?.querySelector(".md-studio-ex-ctx")?.classList.remove("open"); },

    openMenu(x, y, key) {
      const menu = this.el.querySelector(".md-studio-ex-ctx");
      const [kind, id] = key ? this.split(key) : [];
      const rename = () => { this.renaming = key; this.render(); };
      const model = [["Ver", async () => { const m = this.modelFor(id); if (m) await preview([m], ""); }], ["Aplicar", async () => { const m = this.modelFor(id); if (m) await this.apply(m); }]];
      const items = !key ? [["Salvar menu atual", () => this.saveCurrent()], ["Nova pasta", () => this.createFolder()], ["Importar", () => this.el.querySelector(".mm-import").click()]]
        : kind === "folder" ? [["Abrir", () => this.enter(id)], ["Renomear", rename], ["Exportar pasta", () => this.exportKey(key)], ["Excluir", () => this.remove(key), true]]
        : id === DEFAULT_ID ? [...model, ["Duplicar", () => this.duplicate(id)], ["Exportar", () => this.exportKey(key)]]
        : [...model, ["Renomear", rename], ["Duplicar", () => this.duplicate(id)], ["Exportar", () => this.exportKey(key)], ["Excluir", () => this.remove(key), true]];
      menu.innerHTML = items.map(([label, , danger], i) =>
        `${danger ? '<div class="md-studio-ex-ctx-sep"></div>' : ""}<button type="button" class="md-studio-ex-ctx-btn${danger ? " is-danger" : ""}" data-i="${i}" role="menuitem">${label}</button>`).join("");
      menu.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
        this.closeMenu();
        items[+b.dataset.i][1]();
      }));
      menu.classList.add("open");
      // A janela pode criar um bloco de referência próprio para "fixed": corrige pela posição real
      menu.style.left = menu.style.top = "0px";
      const origin = menu.getBoundingClientRect();
      menu.style.left = `${Math.min(x, window.innerWidth - origin.width - 8) - origin.left}px`;
      menu.style.top = `${Math.min(y, window.innerHeight - origin.height - 8) - origin.top}px`;
    },

    bind() {
      const win = this.el, head = win.querySelector(".md-studio-files-head"), grid = win.querySelector(".md-studio-ex-grid");
      // Nada daqui chega à área de trabalho do módulo
      ["pointerdown", "wheel", "contextmenu"].forEach((n) => win.addEventListener(n, (e) => e.stopPropagation()));

      win.addEventListener("click", (e) => {
        e.stopPropagation();
        const fx = e.target.closest("[data-fx]")?.dataset.fx;
        const crumb = e.target.closest("[data-folder]"), tile = e.target.closest(".md-studio-ex-tile");
        if (!e.target.closest(".md-studio-ex-ctx")) this.closeMenu();
        if (fx === "close") this.close();
        else if (fx === "save") this.saveCurrent();
        else if (fx === "import") win.querySelector(".mm-import").click();
        else if (fx === "export") this.exportKey(null);
        else if (fx === "newfolder") this.createFolder();
        else if (fx === "back") this.enter(dirOf(this.folder));
        else if (crumb) this.enter(crumb.dataset.folder);
        else if (tile && !e.target.closest("input")) this.select(tile.dataset.key);
      });
      win.addEventListener("change", async (e) => {
        if (!e.target.classList.contains("mm-import")) return;
        const file = e.target.files[0];
        e.target.value = "";
        if (file) await this.importFile(file);
      });
      win.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input")) this.openItem(tile.dataset.key);
      });
      grid.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        this.select(key);
        this.openMenu(e.clientX, e.clientY, key);
      });
      win.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.target.closest("input")) return;
        if (e.key === "Escape") this.close();
        else if (!this.selected) return;
        else if (e.key === "Delete") this.remove(this.selected);
        else if (e.key === "F2" && this.split(this.selected)[1] !== DEFAULT_ID) { this.renaming = this.selected; this.render(); }
        else if (e.key === "Enter" && !e.target.closest("button")) this.openItem(this.selected);
      });

      let dragged = null;
      const dropFolder = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile && tile.dataset.key !== dragged) return { el: tile, id: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-folder]");
        return crumb ? { el: crumb, id: crumb.dataset.folder } : null;
      };
      const clearDrop = () => win.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
      win.addEventListener("dragstart", (e) => {
        dragged = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        if (dragged) e.dataTransfer.setData("text/plain", dragged);
      });
      win.addEventListener("dragover", (e) => {
        e.stopPropagation();
        if (!dragged && e.dataTransfer.types.includes("Files")) return e.preventDefault();
        const target = dragged && dropFolder(e);
        clearDrop();
        if (!target) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      win.addEventListener("drop", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!dragged && e.dataTransfer.files.length) return this.importFile(e.dataTransfer.files[0]);
        const target = dragged && dropFolder(e);
        clearDrop();
        if (target) this.move(dragged, target.id);
        dragged = null;
      });
      win.addEventListener("dragend", () => { dragged = null; clearDrop(); });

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
        win.style.left = `${Math.round(Math.max(0, Math.min(window.innerWidth - 80, e.clientX - grab.dx)))}px`;
        win.style.top = `${Math.round(Math.max(0, Math.min(window.innerHeight - 40, e.clientY - grab.dy)))}px`;
      });
      head.addEventListener("lostpointercapture", () => { grab = null; });

      document.addEventListener("pointerdown", (e) => {
        if (!e.target.closest?.("#radial-models-win .md-studio-ex-ctx")) this.closeMenu();
      }, true);
    }
  };

  // Este arquivo vem antes de fechar-com-esc.js: com a prévia ou uma pergunta aberta, o Esc é delas
  root.addEventListener?.("keydown", (e) => {
    if (e.key !== "Escape" || !overlay) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeOverlay();
  }, true);

  root.PDMenuModelsWin = Win;
})(window);
