// Telas das montagens: a janela com os cartões, a criação (gerenciador de arquivos em rascunho), a janela "Subpeças",
// o aviso de tirar e o botão para o modelo principal. Os dados e as ligações ficam em montagens.js. Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const svg = (d, size = 16) => `<svg width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const PATH = {
    cubes: "M8 11l4 2v5l-4 2-4-2v-5zM4 13l4 2 4-2M8 15v5M16 11l4 2v5l-4 2-4-2v-5zM12 13l4 2 4-2M16 15v5M12 3l4 2v4l-4 2-4-2V5zM8 5l4 2 4-2M12 7v4",
    folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    newfolder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 11v6M9 14h6",
    newfile: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M12 12v6M9 15h6",
    pencil: "M4 20h4L19 9a2.800 2.800 0 0 0-4-4L4 16zM13.500 6.500l4 4",
    link: "M10 14a4 4 0 0 0 6 .500l2-2a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-6-.500l-3 3a4 4 0 0 0 5.700 5.700l1-1M18 16v6M15 19h6",
    unlink: "M10 14a4 4 0 0 0 6 .500l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500M14 10a4 4 0 0 0-6-.500l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500M4 4l16 16",
    up: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 6 6v5",
  };
  const art = (body) => `<svg class="md-studio-ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">${body}</svg>`;
  // Ícones de arquivo: o principal (três cubos) e a subpeça (cubo com um pino)
  const ASSEMBLY_ICON = art('<path d="M14 28l14 7-14 7-14-7z" fill="#c7d2fe"/><path d="M0 35l14 7v14L0 49z" fill="#6366f1"/><path d="M28 35l-14 7v14l14-7z" fill="#4338ca"/><path d="M42 28l14 7-14 7-14-7z" fill="#c7d2fe"/><path d="M28 35l14 7v14l-14-7z" fill="#6366f1"/><path d="M56 35l-14 7v14l14-7z" fill="#4338ca"/><path d="M28 7l14 7-14 7-14-7z" fill="#fde68a"/><path d="M14 14l14 7v14l-14-7z" fill="#f59e0b"/><path d="M42 14l-14 7v14l14-7z" fill="#b45309"/>');
  const PART_ICON = art('<path d="M28 10l24 13-24 13L4 23z" fill="#99f6e4"/><path d="M4 23l24 13v24L4 47z" fill="#14b8a6"/><path d="M52 23L28 36v24l24-13z" fill="#0f766e"/><path d="M19 15v7c0 6 18 6 18 0v-7z" fill="#0d9488"/><ellipse cx="28" cy="15" rx="9" ry="4.5" fill="#ccfbf1"/>');
  const FOLDER_ART = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true"><path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/><path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const cube = (dashed) => `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"${dashed ? ' stroke-dasharray="3 2" opacity=".55"' : ""} aria-hidden="true"><path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/></svg>`;

  // Janela de escolha por cima do estúdio (tirar subpeça, descartar rascunho). Esc e clique fora cancelam
  function ask(root, title, text, options) {
    root.querySelector(".m3d-asm-ask")?.remove();
    const box = document.createElement("div"), before = document.activeElement;
    box.className = "m3d-asm-ask";
    box.innerHTML = `<div role="alertdialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ""}
      ${options.map((o, i) => `<button type="button" class="m3d-btn${o.main ? " on" : ""}${o.danger ? " danger" : ""}" data-i="${i}">${esc(o.label)}${o.note ? `<small>${esc(o.note)}</small>` : ""}</button>`).join("")}
      <button type="button" class="m3d-btn">Cancelar</button></div>`;
    const close = () => { box.remove(); before?.focus?.(); };
    box.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.target.closest("button");
      if (!button && e.target !== box) return;
      close();
      options[button?.dataset.i]?.run();
    });
    box.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") close(); });
    root.appendChild(box);
    box.querySelector("button").focus();
  }

  // Arrastar a janela pela barra de título
  function dragByHead(el) {
    const head = el.querySelector(".md-studio-files-head");
    let grab = null;
    head.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const r = el.getBoundingClientRect();
      grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      head.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    head.addEventListener("pointermove", (e) => {
      if (!grab) return;
      el.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, e.clientX - grab.dx))}px`;
      el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, e.clientY - grab.dy))}px`;
    });
    head.addEventListener("lostpointercapture", () => { grab = null; });
  }

  Object.assign(studio, {
    ASSEMBLY_ICON, PART_ICON,

    /* ---------------- miniaturas ---------------- */
    asmThumbs: new Map(), // "id|alterado em" → imagem
    thumbKey: (model) => `${model.model_id}|${model.updated_at}`,
    // Uma por vez, e só enquanto o lugar dela está na tela
    async fillModelThumbs(box) {
      for (const slot of box.querySelectorAll("[data-thumb]")) {
        const model = this.models.find((m) => m.model_id === slot.dataset.thumb);
        if (!model || !this.isModeled(model) || !slot.isConnected) continue;
        const key = this.thumbKey(model);
        if (!this.asmThumbs.has(key)) {
          try {
            const feature = this.componentOf(model);
            const data = await this.call("mesh", { feature, meshes: model.meshes || {} });
            this.asmThumbs.set(key, this.drawSolid(data, [0, 0, 0], feature.hole, 152));
          } catch (_) { continue; }
        }
        if (slot.isConnected) slot.innerHTML = `<img alt="" draggable="false" src="${this.asmThumbs.get(key)}">`;
      }
    },
    thumbSlot(model) {
      const image = model && this.asmThumbs.get(this.thumbKey(model));
      return image ? `<img alt="" draggable="false" src="${image}">` : cube(!model || !this.isModeled(model));
    },

    /* ---------------- janela de montagens ---------------- */
    openAssemblies() {
      if (this.asmWin?.el.isConnected) return this.closeAssemblies();
      const el = document.createElement("section");
      el.className = "md-studio-files-win open m3d-asm-win";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "Montagens");
      el.innerHTML = `<div class="md-studio-files-head">
          <span class="md-studio-files-title">${svg(PATH.cubes)}<span>Montagens</span><span class="files-win-module">Modelagem 3D</span></span>
          <button type="button" class="md-studio-files-close" data-asm="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
        </div><div class="m3d-asm-body"></div>`;
      this.root.appendChild(el);
      this.asmWin = { el, view: "list", draft: null };
      this.bindAssemblies(el);
      this.renderAssemblies();
    },
    closeAssemblies() {
      window.MenuContexto?.fechar();
      this.asmWin?.el.remove();
      this.asmWin = null;
    },
    // Fechar ou cancelar no meio do rascunho pede confirmação
    leaveDraft(then) {
      const win = this.asmWin;
      if (!win.draft?.title) return then();
      ask(this.root, "Descartar esta montagem?", "Nada foi criado ainda.", [{ label: "Descartar", danger: true, run: then }]);
    },

    renderAssemblies() {
      const win = this.asmWin;
      if (!win?.el.isConnected) return;
      const body = win.el.querySelector(".m3d-asm-body");
      const changed = body.dataset.view !== win.view;
      body.dataset.view = win.view;
      body.className = `m3d-asm-body is-${win.view}${changed ? " enter" : ""}`;
      body.innerHTML = win.view === "list" ? this.assemblyCards() : `<div class="m3d-asm-steps"><span class="${win.view === "name" ? "on" : ""}">1 Nome</span> · <span class="${win.view === "draft" ? "on" : ""}">2 Organizar</span></div>${win.view === "name" ? this.nameStep() : this.draftStep()}`;
      if (win.view === "list") {
        window.PDFileFx?.enter("model3d-montagens", "lista", body.querySelector(".m3d-asm-cards"));
        this.fillModelThumbs(body);
      } else if (win.view === "name" && changed) body.querySelector('[data-k="title"]').focus();
      const input = body.querySelector(".md-studio-ex-rename-inp");
      if (input) {
        input.focus();
        input.select();
        input.addEventListener("keydown", (e) => {
          // Com Ctrl, quem conclui é a janela, que guarda este nome antes (finishAssembly)
          if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) this.finishDraftName(input.value);
          else if (e.key === "Escape") this.finishDraftName(null);
        });
        input.addEventListener("blur", () => this.finishDraftName(input.value));
      }
    },

    assemblyCards() {
      const list = this.assemblies().sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
      return `<div class="m3d-asm-cards">
        <button type="button" class="m3d-asm-card new" data-asm="new"><span class="m3d-asm-plus">+</span><b>Iniciar nova montagem</b></button>
        ${list.map((m) => {
          const { total, modeled, changed } = this.assemblyProgress(m);
          const pictured = this.isModeled(m) ? m : this.partsOf(m.model_id).find((p) => this.isModeled(p));
          return `<button type="button" class="m3d-asm-card" data-asm="open" data-id="${m.model_id}">
            <span class="m3d-asm-thumb" data-thumb="${pictured?.model_id || ""}">${this.thumbSlot(pictured)}</span>
            <span class="m3d-asm-info"><b title="${esc(m.name)}">${esc(m.name)}</b><small>${modeled} de ${total} ${total === 1 ? "subpeça modelada" : "subpeças modeladas"}</small>
              <i class="m3d-asm-bar${total && modeled === total ? " full" : ""}"><em style="width:${total ? (100 * modeled) / total : 0}%"></em></i></span>
            ${changed ? `<span class="m3d-asm-badge">● ${many(changed, "mudou", "mudaram")}</span>` : ""}</button>`;
        }).join("")}</div>${list.length ? "" : '<p class="m3d-asm-none">Nenhuma montagem ainda. Crie uma para organizar um modelo em subpeças.</p>'}`;
    },

    // Abre o principal e a janela das subpeças
    showAssembly(id) {
      this.closeAssemblies();
      this.openModel(id);
      this.openParts();
    },

    /* ---------------- passo 1: nome e quantidade ---------------- */
    nameStep() {
      const { title, count } = this.asmWin.form;
      return `<div class="m3d-asm-form">
        <label>Título da montagem<input class="m3d-field" data-k="title" value="${esc(title)}" placeholder="Braço robótico" maxlength="80"></label>
        <label>Quantas subpeças?<span class="m3d-asm-count"><button type="button" class="m3d-btn" data-asm="less" aria-label="Menos">−</button><input class="m3d-field" type="number" min="1" max="50" data-k="count" value="${count}"><button type="button" class="m3d-btn" data-asm="more" aria-label="Mais">+</button></span><small>Dá para criar mais depois.</small></label></div>
        <div class="m3d-asm-foot"><span></span><button type="button" class="m3d-btn" data-asm="cancel">Cancelar</button><button type="button" class="m3d-btn on" data-asm="next"${title.trim() ? "" : " disabled"}>Continuar</button></div>`;
    },
    startDraft() {
      const win = this.asmWin, title = win.form.title.trim();
      if (!title) return;
      const count = Math.min(50, Math.max(1, Math.round(win.form.count) || 1));
      const first = !win.draft?.files;
      win.draft = { folders: [], files: [], ...win.draft, title };
      // Voltar ao passo 1 e continuar não perde o que já foi organizado: só mudar a quantidade cria ou tira
      if (first || count !== win.shown) {
        const { files } = win.draft;
        while (files.length < count) files.push({ id: this.uid("r"), name: this.freePartName(), folderId: null });
        // Para menos, saem só as últimas que ninguém mexeu
        for (let i = files.length - 1; i >= 0 && files.length > count; i--) if (!files[i].folderId && /^Subpeça \d+$/.test(files[i].name)) files.splice(i, 1);
      }
      Object.assign(win, { view: "draft", folder: null, picked: new Set(), renaming: null });
      this.renderAssemblies();
    },

    backToName() {
      const win = this.asmWin;
      win.view = "name";
      win.shown = win.form.count = Math.min(50, Math.max(1, win.draft.files.length));
      this.renderAssemblies();
    },
    // O primeiro "Subpeça N" que ainda não existe
    freePartName() {
      const { draft } = this.asmWin, taken = new Set([draft.title, ...draft.files.map((f) => f.name)]);
      let n = 1;
      while (taken.has(`Subpeça ${n}`)) n++;
      return `Subpeça ${n}`;
    },

    /* ---------------- passo 2: o rascunho ---------------- */
    draftItems() {
      const { draft, folder } = this.asmWin, here = (p) => (p || null) === folder;
      return [
        ...(folder ? [] : [{ key: "main", name: draft.title }]),
        ...draft.folders.filter((f) => here(f.parentId)).map((f) => ({ key: `folder:${f.id}`, name: f.name, folder: true })),
        ...draft.files.filter((f) => here(f.folderId)).map((f) => ({ key: `file:${f.id}`, name: f.name })),
      ];
    },
    draftEntry(key) {
      const { draft } = this.asmWin, [kind, id] = key.split(":");
      return (kind === "folder" ? draft.folders : draft.files).find((f) => f.id === id);
    },
    draftPath() {
      const { draft, folder } = this.asmWin, path = [];
      for (let f = draft.folders.find((i) => i.id === folder); f; f = draft.folders.find((i) => i.id === f.parentId)) path.unshift(f);
      return [{ id: null, name: draft.title }, ...path];
    },
    // O primeiro nome vazio ou repetido na mesma pasta, e onde ele está
    draftProblem() {
      const { draft } = this.asmWin, seen = new Set();
      const all = [{ key: "main", name: draft.title, at: "null" },
        ...draft.files.map((f) => ({ key: `file:${f.id}`, name: f.name, at: String(f.folderId) })),
        ...draft.folders.map((f) => ({ key: `folder:${f.id}`, name: f.name, at: `pasta ${f.parentId}` }))];
      for (const item of all) {
        const slot = `${item.at}|${item.name.trim().toLocaleLowerCase("pt-BR")}`;
        if (!item.name.trim()) return { key: item.key, text: "Há um item sem nome." };
        if (seen.has(slot)) return { key: item.key, text: `Já existe “${item.name.trim()}” nesta pasta.` };
        seen.add(slot);
      }
      return null;
    },
    draftStep() {
      const win = this.asmWin, { draft, folder, picked, renaming } = win, problem = this.draftProblem();
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-asm="${act}" title="${label}" aria-label="${label}">${svg(d)}</button>`;
      const path = this.draftPath();
      return `<div class="m3d-asm-note">${svg(PATH.pencil, 13)} Rascunho: nada é criado até concluir.</div>
        <div class="md-studio-ex-shell" tabindex="0">
          <div class="md-studio-ex-nav">
            <button type="button" class="md-studio-ex-back-btn" data-asm="up" title="Voltar" aria-label="Voltar">←</button>
            <div class="md-studio-ex-crumbs">${path.map((c, i) => `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-crumb="${c.id || ""}">${esc(c.name)}</button>`).join("")}</div>
            <div class="md-studio-ex-actions">${action("newfile", "Nova subpeça", PATH.newfile)}${action("newfolder", "Nova pasta", PATH.newfolder)}</div>
          </div>
          <div class="md-studio-ex-grid">${this.draftItems().map((it) => `<div class="md-studio-ex-tile${picked.has(it.key) ? " is-selected" : ""}${problem?.key === it.key ? " m3d-asm-bad" : ""}" data-key="${it.key}" tabindex="0" draggable="${it.key !== "main" && renaming !== it.key}" title="${esc(it.key === "main" ? `Montagem: ${it.name}` : it.folder ? it.name : `Subpeça: ${it.name}`)}">
              <div class="md-studio-ex-icon">${it.key === "main" ? ASSEMBLY_ICON : it.folder ? FOLDER_ART : PART_ICON}</div>
              ${renaming === it.key ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.name)}" aria-label="Novo nome" maxlength="80">` : `<div class="md-studio-ex-label">${esc(it.name)}</div>`}
            </div>`).join("")}</div>
        </div>
        ${problem ? `<p class="m3d-asm-error" role="alert">${esc(problem.text)}</p>` : ""}
        <div class="m3d-asm-foot"><span>${many(draft.files.length, "subpeça", "subpeças")} · ${many(draft.folders.length, "pasta", "pastas")}</span><button type="button" class="m3d-btn" data-asm="cancel">Cancelar</button><button type="button" class="m3d-btn on" data-asm="done"${problem || win.busy ? " disabled" : ""}>${win.busy ? '<i class="m3d-asm-ring"></i>Criando...' : "Concluir"}</button></div>`;
    },
    // O nome que está sendo digitado passa a valer antes de qualquer botão agir
    commitDraftName() {
      const win = this.asmWin;
      if (win?.renaming) this.finishDraftName(win.el.querySelector(".md-studio-ex-rename-inp")?.value ?? null);
    },
    finishDraftName(value) {
      const win = this.asmWin, key = win?.renaming;
      if (!key) return;
      win.renaming = null;
      if (value !== null) {
        if (key === "main") win.draft.title = win.form.title = value.trim() || win.draft.title;
        else this.draftEntry(key).name = value.trim();
      }
      this.renderAssemblies();
    },
    draftAdd(isFolder) {
      const win = this.asmWin, { draft, folder } = win, id = this.uid("r");
      const folders = new Set(draft.folders.filter((f) => (f.parentId || null) === folder).map((f) => f.name));
      let name = "Nova pasta";
      for (let n = 2; folders.has(name); n++) name = `Nova pasta ${n}`;
      if (isFolder) draft.folders.push({ id, name, parentId: folder });
      else draft.files.push({ id, name: this.freePartName(), folderId: folder });
      win.renaming = `${isFolder ? "folder" : "file"}:${id}`;
      win.picked = new Set([win.renaming]);
      this.renderAssemblies();
    },
    draftRemove(keys) {
      const { draft } = this.asmWin, folders = new Set(keys.filter((k) => k.startsWith("folder:")).map((k) => k.slice(7)));
      for (let grew = true; grew;) {
        grew = false;
        for (const f of draft.folders) if (!folders.has(f.id) && folders.has(f.parentId)) { folders.add(f.id); grew = true; }
      }
      draft.folders = draft.folders.filter((f) => !folders.has(f.id));
      draft.files = draft.files.filter((f) => !folders.has(f.folderId) && !keys.includes(`file:${f.id}`));
      this.asmWin.picked.clear();
      this.renderAssemblies();
    },
    // Pasta não entra nela mesma nem no que está dentro dela
    canMoveInto(key, target) {
      if (key === "main") return false;
      if (!key.startsWith("folder:")) return true;
      const { draft } = this.asmWin;
      for (let f = draft.folders.find((i) => i.id === target); f; f = draft.folders.find((i) => i.id === f.parentId)) if (f.id === key.slice(7)) return false;
      return true;
    },
    draftMove(keys, target) {
      for (const key of keys.filter((k) => this.canMoveInto(k, target))) {
        const entry = this.draftEntry(key);
        if (entry) entry[key.startsWith("folder:") ? "parentId" : "folderId"] = target;
      }
      this.asmWin.picked.clear();
      this.renderAssemblies();
    },
    // Menu circular da janela; "Mover para…" abre outro com os destinos. stays: a opção abre um menu, e não muda a seleção
    winMenu(win, x, y, key, items, teclado) {
      const grid = win.el.querySelector(".md-studio-ex-grid");
      const tile = key && [...win.el.querySelectorAll(".md-studio-ex-tile")].find((t) => t.dataset.key === key);
      window.MenuContexto.abrir({ ...window.MenuContexto.em(tile, { x, y }, win.el.querySelector(".md-studio-ex-crumbs"), FOLDER_ART), itens: items, grade: grid, teclado });
    },
    // Destinos de "Mover para…": o círculo leva até 8; com mais, o último item passa para os seguintes
    destinations(list, move, from = 0) {
      const many = list.length > 8, page = many ? list.slice(from, from + 7) : list;
      const items = page.map((f) => ({ rotulo: f.name, icone: "mover", aoEscolher: () => move(f.id) }));
      return { items, next: many ? (from + 7 < list.length ? from + 7 : 0) : null };
    },
    draftMenu(x, y, key, moving, teclado, from = 0) {
      const win = this.asmWin;
      if (key && !win.picked.has(key)) win.picked = new Set([key]);
      const keys = [...win.picked].filter((k) => k !== "main");
      const act = (rotulo, icone, run, extra) => ({ rotulo, icone, ...extra, aoEscolher: () => { this.commitDraftName(); run(); } });
      let items;
      if (moving) {
        const list = [{ id: null, name: win.draft.title }, ...win.draft.folders].filter((f) => keys.every((k) => this.canMoveInto(k, f.id)));
        const dest = this.destinations(list, (id) => { this.commitDraftName(); this.draftMove(keys, id); }, from);
        items = dest.items;
        if (dest.next !== null) items.push(act("Mais pastas", "mais", () => this.draftMenu(x, y, key, true, teclado, dest.next), { curto: "Mais" }));
      } else if (key) {
        items = [act("Renomear", "renomear", () => { win.renaming = key; this.renderAssemblies(); }),
          ...(keys.length ? [act("Mover para…", "mover", () => this.draftMenu(x, y, key, true, teclado), { curto: "Mover" }),
            act("Tirar", "tirar", () => this.draftRemove(keys), { perigo: true, atalho: "Del" })] : [])];
      } else {
        items = [act("Nova subpeça", "novo", () => this.draftAdd(false), { curto: "Subpeça" }), act("Nova pasta", "novaPasta", () => this.draftAdd(true))];
      }
      this.winMenu(win, x, y, key, items, teclado);
    },
    finishAssembly() {
      const win = this.asmWin;
      // Quem conclui no meio de um nome fica com o que digitou
      this.commitDraftName();
      if (win.busy || this.draftProblem()) return;
      win.busy = true;
      this.renderAssemblies();
      // Deixa o "Criando..." aparecer
      setTimeout(() => {
        if (this.asmWin !== win) return;
        const id = this.createAssembly(win.draft);
        window.Model3DFiles?.render();
        this.showAssembly(id);
      }, 60);
    },

    bindAssemblies(el) {
      const win = () => this.asmWin;
      let dragged = null;
      const act = {
        close: () => this.leaveDraft(() => this.closeAssemblies()),
        cancel: () => this.leaveDraft(() => { Object.assign(win(), { view: "list", draft: null, busy: false }); this.renderAssemblies(); }),
        new: () => { Object.assign(win(), { view: "name", draft: null, form: { title: "", count: 5 } }); this.renderAssemblies(); },
        open: (b) => this.showAssembly(b.dataset.id),
        less: () => { win().form.count = Math.max(1, win().form.count - 1); this.renderAssemblies(); },
        more: () => { win().form.count = Math.min(50, win().form.count + 1); this.renderAssemblies(); },
        next: () => this.startDraft(),
        up: () => { const w = win(); w.picked.clear(); if (!w.folder) return this.backToName(); w.folder = this.draftPath().at(-2).id; this.renderAssemblies(); },
        newfile: () => this.draftAdd(false),
        newfolder: () => this.draftAdd(true),
        done: () => this.finishAssembly(),
      };
      // Marca sem redesenhar, para o duplo clique cair no mesmo elemento
      const mark = () => el.querySelectorAll(".md-studio-ex-tile").forEach((t) => t.classList.toggle("is-selected", win().picked.has(t.dataset.key)));
      const openTile = (key) => {
        if (key.startsWith("folder:")) { win().folder = key.slice(7); win().picked.clear(); } else win().renaming = key;
        this.renderAssemblies();
      };
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        window.MenuContexto?.fechar();
        const button = e.target.closest("[data-asm]"), crumb = e.target.closest("[data-crumb]"), tile = e.target.closest(".md-studio-ex-tile");
        if (e.target.closest("button")) this.commitDraftName();
        if (button) return act[button.dataset.asm]?.(button);
        if (crumb) { win().folder = crumb.dataset.crumb || null; win().picked.clear(); return this.renderAssemblies(); }
        if (!tile || e.target.closest("input")) return;
        const key = tile.dataset.key, picked = win().picked;
        if (e.ctrlKey || e.metaKey) picked[picked.has(key) ? "delete" : "add"](key);
        else if (e.shiftKey && picked.size) {
          const keys = this.draftItems().map((i) => i.key), [a, b] = [keys.indexOf([...picked][0]), keys.indexOf(key)].sort((x, y) => x - y);
          win().picked = new Set(keys.slice(Math.max(0, a), b + 1));
        } else win().picked = new Set([key]);
        mark();
      });
      // Apertar um botão com um nome aberto não tira o foco: o redesenho da saída do campo engoliria o clique
      el.addEventListener("mousedown", (e) => { if (win()?.renaming && e.target.closest("button")) e.preventDefault(); });
      el.addEventListener("dblclick", (e) => {
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input")) openTile(tile.dataset.key);
      });
      el.addEventListener("input", (e) => {
        const k = e.target.dataset.k;
        if (!k) return;
        win().form[k] = k === "count" ? Number(e.target.value) : e.target.value;
        if (k === "title") el.querySelector('[data-asm="next"]').disabled = !e.target.value.trim();
      });
      el.addEventListener("contextmenu", (e) => {
        if (win().view !== "draft" || e.target.closest("input")) return;
        e.preventDefault();
        e.stopPropagation();
        this.draftMenu(e.clientX, e.clientY, e.target.closest(".md-studio-ex-tile")?.dataset.key || null);
        mark();
      });
      // Toque longo (dedo ou caneta): o círculo enche e abre o menu do item ou da área vazia
      window.MenuContexto?.segurar(el, {
        alvoDe: (e) => win().view === "draft" && e.target.closest(".md-studio-ex-grid") && !e.target.closest("button") ? e.target.closest(".md-studio-ex-tile") : false,
        aoCompletar: (x, y, tile) => { this.draftMenu(x, y, tile?.dataset.key || null); mark(); }
      });
      el.addEventListener("keydown", (e) => {
        e.stopPropagation();
        const w = win(), typing = e.target.closest("input");
        const grid = w.view === "draft" && !typing && el.querySelector(".md-studio-ex-grid");
        const point = grid && window.MenuContexto?.peloTeclado(e, grid, e.target.closest(".md-studio-ex-tile") || el.querySelector(".md-studio-ex-tile.is-selected"));
        if (point) return this.draftMenu(point.x, point.y, e.target.closest(".md-studio-ex-tile")?.dataset.key || [...w.picked][0] || null, false, true);
        if (e.key === "Escape") {
          if (w.view === "list") this.closeAssemblies();
          else if (!e.target.classList.contains("md-studio-ex-rename-inp")) act.cancel();
        } else if (w.view === "name" && e.key === "Enter" && typing) this.startDraft();
        else if (w.view === "draft" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) this.finishAssembly();
        else if (w.view === "draft" && !typing) {
          const key = e.target.closest(".md-studio-ex-tile")?.dataset.key || [...w.picked][0];
          if (!key) return;
          if (e.key === "Delete") this.draftRemove([...(w.picked.has(key) ? w.picked : [key])].filter((k) => k !== "main"));
          else if (e.key === "F2") { w.renaming = key; this.renderAssemblies(); }
          else if (e.key === "Enter") openTile(key);
        } else if (w.view === "list" && e.key.startsWith("Arrow")) {
          const cards = [...el.querySelectorAll(".m3d-asm-card")], at = cards.indexOf(e.target);
          const columns = cards.filter((c) => c.offsetTop === cards[0].offsetTop).length || 1;
          const next = cards[at + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key]];
          if (next) { e.preventDefault(); next.focus(); }
        }
      });
      const dropTarget = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile) return { el: tile, id: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-crumb]");
        return crumb ? { el: crumb, id: crumb.dataset.crumb || null } : null;
      };
      const clear = () => el.querySelectorAll(".is-drop-target").forEach((t) => t.classList.remove("is-drop-target"));
      el.addEventListener("dragstart", (e) => {
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key;
        if (!key || key === "main") return e.preventDefault();
        dragged = win().picked.has(key) ? [...win().picked] : [key];
        e.dataTransfer.setData("text/plain", key);
      });
      el.addEventListener("dragover", (e) => {
        const target = dragged && dropTarget(e);
        clear();
        if (!target || !dragged.some((k) => k !== `folder:${target.id}` && this.canMoveInto(k, target.id))) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      el.addEventListener("drop", (e) => {
        const target = dragged && dropTarget(e);
        clear();
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();
        this.draftMove(dragged, target.id);
        dragged = null;
      });
      el.addEventListener("dragend", () => { clear(); dragged = null; });
      dragByHead(el);
    },

    /* ---------------- a janela "Subpeças": gerenciador da montagem que já existe ---------------- */
    // As pastas da montagem, cada uma com a de cima (`null` é a pasta da própria montagem)
    assemblyFolders(main) {
      const all = window.Model3DFiles?.folders || [], out = [], walk = (parent, above) => {
        for (const f of all.filter((i) => i.parentId === parent).sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }))) {
          if (f.id === main.folder_id || out.some((o) => o.id === f.id)) continue;
          out.push({ id: f.id, name: f.name, parentId: above });
          walk(f.id, f.id);
        }
      };
      if (main.folder_id) walk(main.folder_id, null);
      return out;
    },
    // A pasta da montagem em que a subpeça está (`null` é a raiz)
    partFolder(part, folders) { return folders.some((f) => f.id === part.folder_id) ? part.folder_id : null; },

    openParts() {
      if (!this.model.assembly) return;
      if (this.partsWin?.el.isConnected && this.partsWin.mainId === this.model.model_id) return this.renderParts();
      this.partsWin?.el.remove();
      const el = document.createElement("section");
      el.className = "md-studio-files-win open m3d-asm-win m3d-parts-win";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "Subpeças");
      el.innerHTML = `<div class="md-studio-files-head">
          <span class="md-studio-files-title">${svg(PATH.cubes)}<span>Subpeças</span><span class="files-win-module">Modelagem 3D</span></span>
          <button type="button" class="md-studio-files-close" data-p="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
        </div><div class="m3d-asm-body"></div>`;
      this.root.appendChild(el);
      this.partsWin = { el, mainId: this.model.model_id, folder: null, picked: new Set(), renaming: null, adding: false, search: "", drawing: false };
      this.bindParts(el);
      this.renderParts();
    },
    closeParts() {
      if (this.partsWin) window.MenuContexto?.fechar();
      this.partsWin?.el.remove();
      this.partsWin = null;
    },

    partsItems() {
      const win = this.partsWin, main = this.model, byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });
      if (win.adding) {
        const words = win.search.trim().toLocaleLowerCase("pt-BR");
        return this.models.filter((m) => m !== main && !m.assembly && m.partOf !== main.model_id && m.name.toLocaleLowerCase("pt-BR").includes(words)).sort(byName)
          .map((m) => ({ key: `other:${m.model_id}`, id: m.model_id, name: m.name, model: m }));
      }
      const folders = this.assemblyFolders(main);
      return [
        ...(win.folder ? [] : [{ key: "main", name: main.name }]),
        ...folders.filter((f) => f.parentId === win.folder).map((f) => ({ key: `folder:${f.id}`, id: f.id, name: f.name, folder: true })),
        ...this.partsOf(main.model_id).filter((p) => this.partFolder(p, folders) === win.folder).sort(byName).map((p) => ({ key: `part:${p.model_id}`, id: p.model_id, name: p.name, model: p })),
      ];
    },
    partTile(item) {
      const win = this.partsWin, main = this.model, { key, model } = item;
      let icon = item.folder ? FOLDER_ART : ASSEMBLY_ICON, state = "", badges = "", title = item.folder ? item.name : `Montagem: ${item.name}`, kind = "";
      if (model) {
        const modeled = this.isModeled(model), uses = win.adding ? [] : this.usesOf(main, item.id);
        const changed = uses.some((f) => this.sourceState(f, main, this.stamps) === "changed"), other = win.adding && this.parentOf(model);
        const image = modeled && this.asmThumbs.get(this.thumbKey(model));
        icon = modeled ? `<span class="m3d-asm-pic" data-thumb="${item.id}">${image ? `<img alt="" draggable="false" src="${image}">` : PART_ICON}</span><span class="m3d-asm-corner">${PART_ICON}</span>` : PART_ICON;
        kind = modeled ? "" : " is-empty";
        title = `Subpeça: ${item.name}`;
        if (win.adding) state = other ? `de “${esc(other.name)}”` : modeled ? "modelada" : "vazia";
        else state = `${uses.length ? '<span class="in">✓ na montagem</span>' : modeled ? "modelada" : "vazia"}${changed ? ' <span class="changed">mudou</span>' : ""}`;
        badges = `${uses.length > 1 ? `<span class="m3d-asm-times">×${uses.length}</span>` : ""}${changed ? '<span class="m3d-asm-dot" title="Mudou"></span>' : ""}<button type="button" class="m3d-asm-check" data-p="check" aria-label="Selecionar ${esc(item.name)}" aria-pressed="${win.picked.has(key)}">✓</button>`;
      }
      const label = win.renaming === key ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(item.name)}" aria-label="Novo nome" maxlength="80">` : `<div class="md-studio-ex-label">${esc(item.name)}</div>`;
      return `<div class="md-studio-ex-tile${win.picked.has(key) ? " is-selected" : ""}${key === "main" ? " is-open" : ""}${kind}" data-key="${key}" tabindex="0" draggable="${!win.adding && key !== "main" && win.renaming !== key}" title="${esc(title)}">
        <div class="md-studio-ex-icon">${icon}</div>${badges}${label}${state ? `<small class="m3d-asm-state">${state}</small>` : ""}</div>`;
    },
    // O que há escolhido, já com o que se pode fazer: serve ao menu do botão direito (e ao rodapé ao adicionar existente)
    partsActions() {
      const win = this.partsWin, main = this.model, keys = [...win.picked], ids = (kind) => keys.filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1));
      const parts = ids("part"), folders = ids("folder"), others = ids("other");
      if (win.adding) {
        const away = others.filter((id) => this.parentOf(this.models.find((m) => m.model_id === id))).length;
        return { list: [["back", "‹ Voltar"], ...(others.length ? [["adopt", away === others.length ? "Duplicar para cá" : others.length > 1 ? `Adicionar ${others.length}` : "Adicionar", { main: true }]] : [])], count: others.length };
      }
      if (parts.length === 1 && !folders.length) {
        const model = this.models.find((m) => m.model_id === parts[0]), modeled = this.isModeled(model);
        return { count: 1, list: [["bring", this.usesOf(main, parts[0]).length ? "Trazer outra" : "Trazer", { main: true, off: !modeled }], ["open", "Abrir"], ["rename", "Renomear"], ["move", "Mover para…"], ["take", "Tirar", { danger: true }]] };
      }
      if (folders.length === 1 && !parts.length) return { count: 1, list: [["open", "Abrir"], ["rename", "Renomear"], ["move", "Mover para…"], ["drop", "Excluir", { danger: true }]] };
      if (parts.length || folders.length) {
        const ready = parts.filter((id) => this.isModeled(this.models.find((m) => m.model_id === id))).length;
        return { count: parts.length + folders.length, list: [...(parts.length ? [["bring", `Trazer ${ready || parts.length}`, { main: true, off: !ready }]] : []), ["move", "Mover para…"], ["clear", "Limpar"]] };
      }
      return { count: 0, list: [] };
    },
    partsFoot() {
      const win = this.partsWin, { list, count } = this.partsActions();
      if (win.adding) {
        return list.map(([act, label, how = {}]) => `<button type="button" class="m3d-btn${how.main ? " on" : ""}${how.danger ? " danger" : ""}" data-p="${act}"${how.off ? ' disabled title="Modele a subpeça antes de trazer"' : ""}>${label === "Mover para…" ? "Mover" : label}</button>`).join("");
      }
      const main = this.model;
      const summary = count > 1
        ? `${count} selecionadas`
        : `${many(this.partsOf(main.model_id).length, "subpeça", "subpeças")} · ${many(this.assemblyFolders(main).length, "pasta", "pastas")}`;
      return `<span>${summary}</span><span class="md-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>`;
    },

    renderParts() {
      const win = this.partsWin;
      if (!win) return;
      // Outro modelo aberto (ou a tela refeita): a janela é da montagem
      if (!win.el.isConnected || win.mainId !== this.model.model_id || !this.model.assembly) return this.closeParts();
      if (win.drawing) return;
      const main = this.model, body = win.el.querySelector(".m3d-asm-body"), folders = this.assemblyFolders(main);
      if (win.folder && !folders.some((f) => f.id === win.folder)) win.folder = null;
      const items = this.partsItems(), keys = new Set(items.map((i) => i.key));
      for (const key of win.picked) if (!keys.has(key)) win.picked.delete(key);
      // Quem está digitando não perde o texto nem o lugar
      const typing = body.querySelector(".md-studio-ex-rename-inp, [data-k=search]"), typed = typing && document.activeElement === typing ? { value: typing.value, search: typing.dataset.k === "search" } : null;
      const focused = win.el.contains(document.activeElement) ? document.activeElement.closest?.("[data-key]")?.dataset.key : null;
      const scroll = body.querySelector(".md-studio-ex-grid")?.scrollTop || 0;
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-p="${act}" title="${label}" aria-label="${label}">${svg(d)}</button>`;
      const path = [{ id: null, name: main.name }];
      for (let f = folders.find((i) => i.id === win.folder), at = 1; f; f = folders.find((i) => i.id === f.parentId)) path.splice(at, 0, f);
      const changed = win.adding ? [] : this.changedUses(main, this.stamps), stale = new Set(changed.map((f) => f.source.model)).size;
      const nav = win.adding
        ? `<input class="m3d-field" data-k="search" value="${esc(win.search)}" placeholder="Buscar modelo" aria-label="Buscar modelo">`
        : `<button type="button" class="md-studio-ex-back-btn" data-p="up" title="Voltar" aria-label="Voltar"${win.folder ? "" : " disabled"}>←</button>
          <div class="md-studio-ex-crumbs">${path.map((c, i) => `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-crumb="${c.id || ""}">${esc(c.name)}</button>`).join("")}</div>
          <div class="md-studio-ex-actions">${action("newpart", "Nova subpeça", PATH.newfile)}${action("newsub", "Nova pasta", PATH.newfolder)}${action("existing", "Adicionar existente", PATH.link)}${action("all", "Todas as montagens", PATH.cubes)}</div>`;
      const empty = win.adding ? (items.length ? "" : "Nenhum modelo para adicionar.") : this.partsOf(main.model_id).length ? "" : "Nenhuma subpeça. Use os botões acima para criar ou adicionar uma.";
      win.drawing = true; // o campo que sai da tela não grava o nome pela metade
      body.innerHTML = `${stale ? `<div class="m3d-asm-stale" role="status"><span>● ${many(stale, "subpeça mudou", "subpeças mudaram")}.</span><button type="button" class="m3d-btn" data-p="update">Atualizar agora</button></div>` : ""}
        <div class="md-studio-ex-shell"><div class="md-studio-ex-nav">${nav}</div>
          <div class="md-studio-ex-grid">${items.map((i) => this.partTile(i)).join("")}${empty ? `<div class="md-studio-ex-empty">${empty}</div>` : ""}</div>
          <div class="md-studio-ex-foot">${this.partsFoot()}</div></div>`;
      win.drawing = false;
      body.querySelector(".md-studio-ex-grid").scrollTop = scroll;
      const input = body.querySelector(".md-studio-ex-rename-inp");
      if (input) {
        if (typed && !typed.search) input.value = typed.value;
        input.focus();
        if (!typed) input.select();
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") this.finishPartName(input.value);
          else if (e.key === "Escape") this.finishPartName(null);
        });
        input.addEventListener("blur", () => this.finishPartName(input.value));
      } else if (typed?.search && body.querySelector("[data-k=search]")) {
        const again = body.querySelector("[data-k=search]");
        again.focus();
        again.setSelectionRange(again.value.length, again.value.length);
      } else if (focused) body.querySelector(`[data-key="${focused}"]`)?.focus();
      this.fillModelThumbs(body);
    },
    // Marca sem redesenhar, para o duplo clique cair no mesmo elemento
    markParts() {
      const win = this.partsWin;
      for (const tile of win.el.querySelectorAll(".md-studio-ex-tile")) {
        const on = win.picked.has(tile.dataset.key);
        tile.classList.toggle("is-selected", on);
        tile.querySelector(".m3d-asm-check")?.setAttribute("aria-pressed", String(on));
      }
      win.el.querySelector(".md-studio-ex-foot").innerHTML = this.partsFoot();
    },
    commitPartName() {
      const win = this.partsWin;
      if (win?.renaming) this.finishPartName(win.el.querySelector(".md-studio-ex-rename-inp")?.value ?? null);
    },
    finishPartName(value) {
      const win = this.partsWin, key = win?.renaming;
      if (!key || win.drawing) return;
      win.renaming = null;
      const [kind, id] = key.split(":"), name = value?.trim();
      if (name && kind === "part") { if (this.models.find((m) => m.model_id === id)?.name !== name) this.renameModel(id, name); }
      else if (name) {
        const folder = window.Model3DFiles.folders.find((f) => f.id === id);
        if (folder) { folder.name = name; window.Model3DFiles.saveFolders(); }
      }
      window.Model3DFiles?.render();
      this.renderParts();
    },
    // Só dentro da montagem, e uma pasta não entra nela mesma
    moveInAssembly(keys, target) {
      const main = this.model, folders = this.assemblyFolders(main);
      for (const key of keys) {
        const [kind, id] = key.split(":");
        if (kind === "part") this.moveModel(id, target || main.folder_id);
        if (kind !== "folder") continue;
        let at = folders.find((f) => f.id === target);
        while (at && at.id !== id) at = folders.find((f) => f.id === at.parentId);
        const folder = window.Model3DFiles.folders.find((f) => f.id === id);
        if (!at && folder) folder.parentId = target || main.folder_id;
      }
      window.Model3DFiles?.saveFolders();
      window.Model3DFiles?.render();
      this.partsWin.picked.clear();
      this.renderParts();
    },
    // Excluir uma pasta da montagem. Com algo dentro, pergunta: nenhum arquivo é apagado sem aviso
    askDropFolder(id) {
      const main = this.model, manager = window.Model3DFiles, folder = manager.folders.find((f) => f.id === id);
      if (!folder) return;
      const ids = new Set([id]);
      for (let grew = true; grew;) {
        grew = false;
        for (const f of manager.folders) if (!ids.has(f.id) && ids.has(f.parentId)) { ids.add(f.id); grew = true; }
      }
      const models = this.models.filter((m) => m !== main && ids.has(m.folder_id)), images = (this.images || []).filter((i) => ids.has(i.folder_id));
      const done = () => { manager.saveFolders(); manager.render(); this.partsWin?.picked.clear(); this.renderParts(); };
      const drop = () => { manager.removeFolder(id, ids); done(); };
      if (!models.length && !images.length) return drop();
      // Só a pasta: o que está nela sobe um nível
      const keep = () => {
        const up = folder.parentId;
        for (const m of models) if (m.folder_id === id) this.moveModel(m.model_id, up);
        for (const image of images) if (image.folder_id === id) this.moveImage(image.id, up);
        for (const f of manager.folders) if (f.parentId === id) f.parentId = up;
        manager.folders.splice(manager.folders.indexOf(folder), 1);
        done();
      };
      const parts = models.filter((m) => m.partOf === main.model_id), used = parts.filter((m) => this.usesOf(main, m.model_id).length).length, rest = models.length - parts.length;
      const inside = [parts.length && many(parts.length, "subpeça", "subpeças"), rest && many(rest, "outro modelo", "outros modelos"), images.length && many(images.length, "imagem", "imagens")].filter(Boolean).join(", ");
      ask(this.root, `Excluir a pasta “${folder.name}”?`, `Dentro dela: ${inside}.${used ? ` ${many(used, "subpeça está", "subpeças estão")} na montagem.` : ""}`, [
        { label: "Excluir só a pasta", note: "O que está dentro sobe um nível; nada é apagado.", main: true, run: keep },
        { label: "Apagar a pasta e o que há nela", note: `Os arquivos são apagados${used ? "; as cópias continuam na montagem, sem vínculo" : ""}. Não dá para desfazer.`, danger: true, run: drop },
      ]);
    },
    addToAssembly(ids) {
      const main = this.model, folder = this.partsWin.folder;
      for (const id of ids) {
        const model = this.models.find((m) => m.model_id === id);
        let chosen = id;
        // De outra montagem: vai uma cópia, e a original fica onde está
        if (this.parentOf(model)) {
          chosen = this.duplicateModel(id);
          delete this.models.find((m) => m.model_id === chosen).partOf;
        }
        this.addExistingPart(chosen, main.model_id, folder);
      }
    },
    partsAct(action) {
      const win = this.partsWin, main = this.model, keys = [...win.picked], [kind, id] = (keys[0] || ":").split(":");
      const partIds = keys.filter((k) => k.startsWith("part:")).map((k) => k.slice(5));
      if (action === "close") return this.closeParts();
      if (action === "all") return this.openAssemblies();
      if (action === "open") {
        if (kind !== "folder") return this.openModel(id);
        win.folder = id;
        win.picked.clear();
      }
      if (action === "up") { win.folder = this.assemblyFolders(main).find((f) => f.id === win.folder)?.parentId ?? null; win.picked.clear(); }
      if (action === "bring") return this.bringParts(partIds);
      if (action === "take") return partIds.length === 1 ? this.askDetach(partIds[0]) : undefined;
      if (action === "drop") return keys.length === 1 && kind === "folder" ? this.askDropFolder(id) : undefined;
      if (action === "update") return this.updateLinked(this.changedUses(main).map((f) => f.id));
      if (action === "rename") win.renaming = keys[0];
      if (action === "clear") win.picked.clear();
      if (action === "newpart") {
        win.renaming = `part:${this.createPart(main.model_id, win.folder)}`;
        win.picked = new Set([win.renaming]);
      }
      if (action === "newsub") {
        if (!main.folder_id) return showToast("O modelo principal está fora de uma pasta: mova-o para uma antes.", "info");
        const folder = { id: this.uid("p"), name: "Nova pasta", parentId: win.folder || main.folder_id };
        window.Model3DFiles.folders.push(folder);
        window.Model3DFiles.saveFolders();
        win.renaming = `folder:${folder.id}`;
        win.picked = new Set([win.renaming]);
      }
      if (action === "existing") Object.assign(win, { adding: true, search: "", picked: new Set() });
      if (action === "back") Object.assign(win, { adding: false, picked: new Set() });
      if (action === "adopt") {
        this.addToAssembly(keys.map((k) => k.slice(6)));
        Object.assign(win, { adding: false, picked: new Set() });
      }
      window.Model3DFiles?.render();
      this.renderParts();
    },
    partsMenu(x, y, moving, teclado, key, from = 0) {
      const win = this.partsWin, keys = [...win.picked];
      const act = (rotulo, icone, run, extra) => ({ rotulo, icone, ...extra, aoEscolher: () => { this.commitPartName(); run(); } });
      // Como cada ação da seleção aparece no círculo
      const look = {
        bring: { icone: "inserir", curto: "Trazer" }, open: { icone: "abrir" }, rename: { icone: "renomear" }, move: { icone: "mover", curto: "Mover" },
        take: { icone: "tirar", atalho: "Del" }, drop: { icone: "excluir" }, clear: { icone: "limpar" }, back: { icone: "voltar" }, adopt: { icone: "adicionar" }
      };
      let items;
      if (moving) {
        // Pasta não entra nela mesma nem no que há dentro dela
        const folders = this.assemblyFolders(this.model), inside = (f) => !!f && (keys.includes(`folder:${f.id}`) || inside(folders.find((i) => i.id === f.parentId)));
        const list = [{ id: null, name: this.model.name }, ...folders].filter((f) => !inside(f));
        const dest = this.destinations(list, (id) => { this.commitPartName(); this.moveInAssembly(keys, id); }, from);
        items = dest.items;
        if (dest.next !== null) items.push(act("Mais pastas", "mais", () => this.partsMenu(x, y, true, teclado, key, dest.next), { curto: "Mais" }));
      } else if (keys.length) {
        items = this.partsActions().list.map(([name, label, how = {}]) => act(label.replace("‹ ", ""), look[name].icone,
          name === "move" ? () => this.partsMenu(x, y, true, teclado, key) : () => this.partsAct(name),
          { curto: look[name].curto, atalho: look[name].atalho, perigo: how.danger, desativado: how.off }));
      } else if (win.adding) {
        items = [act("Voltar", "voltar", () => this.partsAct("back"))];
      } else {
        items = [act("Nova subpeça", "novo", () => this.partsAct("newpart"), { curto: "Subpeça" }), act("Nova pasta", "novaPasta", () => this.partsAct("newsub")),
          act("Adicionar existente", "adicionar", () => this.partsAct("existing"), { curto: "Existente" })];
      }
      this.winMenu(win, x, y, key, items, teclado);
    },

    bindParts(el) {
      const win = () => this.partsWin;
      let dragged = null;
      // Um arquivo só se escolhe junto de outros arquivos e pastas; o principal não entra em grupo
      const pick = (key, e) => {
        const picked = win().picked;
        if (key === "main") picked.clear();
        else if (e.ctrlKey || e.metaKey) picked[picked.has(key) ? "delete" : "add"](key);
        else if (e.shiftKey && picked.size) {
          const keys = this.partsItems().map((i) => i.key).filter((k) => k !== "main"), [a, b] = [keys.indexOf([...picked][0]), keys.indexOf(key)].sort((x, y) => x - y);
          win().picked = new Set(keys.slice(Math.max(0, a), b + 1));
        } else win().picked = new Set([key]);
        this.markParts();
      };
      const openTile = (key) => {
        if (key === "main" || key.startsWith("other:")) return;
        win().picked = new Set([key]);
        this.partsAct("open");
      };
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        window.MenuContexto?.fechar();
        const button = e.target.closest("[data-p]"), crumb = e.target.closest("[data-crumb]"), tile = e.target.closest(".md-studio-ex-tile");
        // Como no rascunho: o nome que estava sendo digitado vale antes do que o botão faz
        if (e.target.closest("button")) this.commitPartName();
        if (button?.dataset.p === "check") return pick(tile.dataset.key, { ctrlKey: true });
        if (button) {
          // O segundo clique de um duplo clique não traz outra cópia
          if (e.detail > 1 && button.dataset.p === "bring") return;
          return this.partsAct(button.dataset.p);
        }
        if (crumb) { win().folder = crumb.dataset.crumb || null; win().picked.clear(); return this.renderParts(); }
        if (e.target.closest("input")) return;
        if (tile) return pick(tile.dataset.key, e);
        if (e.target.closest(".md-studio-ex-grid")) { win().picked.clear(); this.markParts(); }
      });
      el.addEventListener("mousedown", (e) => { if (win()?.renaming && e.target.closest("button")) e.preventDefault(); });
      el.addEventListener("dblclick", (e) => {
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input, button")) openTile(tile.dataset.key);
      });
      el.addEventListener("input", (e) => {
        if (e.target.dataset.k !== "search") return;
        win().search = e.target.value;
        this.renderParts();
      });
      const context = (x, y, key, teclado) => {
        if (!key || key === "main") win().picked.clear();
        else if (!win().picked.has(key)) win().picked = new Set([key]);
        this.markParts();
        this.partsMenu(x, y, false, teclado, key);
      };
      el.addEventListener("contextmenu", (e) => {
        if (e.target.closest("input")) return;
        e.preventDefault();
        e.stopPropagation();
        context(e.clientX, e.clientY, e.target.closest(".md-studio-ex-tile")?.dataset.key);
      });
      // Toque longo (dedo ou caneta): o círculo enche e abre o menu do item ou da área vazia
      window.MenuContexto?.segurar(el, {
        alvoDe: (e) => e.target.closest(".md-studio-ex-grid") && !e.target.closest("button, input") ? e.target.closest(".md-studio-ex-tile") : false,
        aoCompletar: (x, y, tile) => context(x, y, tile?.dataset.key)
      });
      el.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.target.closest("input")) {
          if (e.key === "Escape" && e.target.dataset.k === "search") this.partsAct("back");
          return;
        }
        const w = win(), tile = e.target.closest(".md-studio-ex-tile"), key = tile?.dataset.key;
        const grid = el.querySelector(".md-studio-ex-grid");
        const point = grid && window.MenuContexto?.peloTeclado(e, grid, tile || el.querySelector(".md-studio-ex-tile.is-selected"));
        if (point) return context(point.x, point.y, key || [...w.picked][0], true);
        if (e.key === "Escape") {
          if (w.picked.size) { w.picked.clear(); this.markParts(); }
          else if (w.adding) this.partsAct("back");
          else this.closeParts();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { if (key && !w.picked.has(key)) pick(key, {}); this.partsAct(w.adding ? "adopt" : "bring"); }
        else if (e.key === "Enter" && key) openTile(key);
        else if (e.key === " " && key) { e.preventDefault(); pick(key, { ctrlKey: true }); }
        else if (e.key === "F2" && key && key !== "main" && !w.adding) { w.picked = new Set([key]); this.partsAct("rename"); }
        else if (e.key === "Delete" && !w.adding) this.partsAct([...w.picked][0]?.startsWith("folder:") ? "drop" : "take");
        else if (e.key === "Backspace" && w.folder) this.partsAct("up");
        else if (e.key.startsWith("Arrow") && key) {
          const tiles = [...el.querySelectorAll(".md-studio-ex-tile")], at = tiles.indexOf(tile);
          const columns = tiles.filter((t) => t.offsetTop === tiles[0].offsetTop).length || 1;
          const next = tiles[at + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key]];
          if (next) { e.preventDefault(); next.focus(); pick(next.dataset.key, {}); }
        }
      });
      const dropTarget = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile) return { el: tile, id: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-crumb]");
        return crumb ? { el: crumb, id: crumb.dataset.crumb || null } : null;
      };
      const clear = () => el.querySelectorAll(".is-drop-target").forEach((t) => t.classList.remove("is-drop-target"));
      el.addEventListener("dragstart", (e) => {
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key;
        if (!key || key === "main") return e.preventDefault();
        dragged = win().picked.has(key) ? [...win().picked] : [key];
        e.dataTransfer.setData("text/plain", key);
      });
      el.addEventListener("dragover", (e) => {
        const target = dragged && dropTarget(e);
        clear();
        if (!target || dragged.includes(`folder:${target.id}`)) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      el.addEventListener("drop", (e) => {
        const target = dragged && dropTarget(e);
        clear();
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();
        this.moveInAssembly(dragged, target.id);
        dragged = null;
      });
      el.addEventListener("dragend", () => { clear(); dragged = null; });
      dragByHead(el);
    },

    // Enquanto um pedido corre, um segundo clique não faz nada
    async bringParts(ids) {
      if (this.bringing) return;
      this.bringing = true;
      try { await this.placeParts(ids); } finally { this.bringing = false; }
    },
    reach: new Map(), // cópia trazida → até onde ela vai, para quando a cena ainda não a desenhou

    // Traz as subpeças para o principal, uma ao lado da outra, num passo só
    async placeParts(ids) {
      const main = this.model, groups = [];
      let right = Math.max(-Infinity, ...main.features.map((f) => this.view?.bounds(f.id)?.max[0] ?? (this.reach.has(f.id) ? f.position[0] + this.reach.get(f.id) : -Infinity)));
      const names = new Set(main.features.map((f) => f.name));
      for (const id of ids) {
        const source = this.models.find((m) => m.model_id === id);
        if (!source || !this.isModeled(source)) continue;
        if (!this.canInsert(source, main)) { showToast(`“${source.name}” contém esta montagem: não dá para trazer.`, "info"); continue; }
        const group = this.componentOf(source, "component");
        group.source = this.sourceMark(source, group);
        let name = source.name;
        for (let n = 2; names.has(name); n++) name = `${source.name} ${n}`;
        names.add(group.name = name);
        // A largura dela, para não nascer em cima do que já existe
        let low = -10, high = 10;
        try {
          const { vertices } = await this.call("mesh", { feature: group, meshes: source.meshes || {} });
          low = Infinity; high = -Infinity;
          for (let i = 0; i < vertices.length; i += 3) { low = Math.min(low, vertices[i]); high = Math.max(high, vertices[i]); }
        } catch (_) { /* sem a malha, vale uma largura qualquer */ }
        if (Number.isFinite(right)) group.position[0] = round(right + 30 - low);
        right = group.position[0] + high;
        this.reach.set(group.id, high);
        groups.push({ group, source });
      }
      if (this.model !== main || !groups.length) return;
      // Arquivos STL importados acompanham as peças
      for (const { source } of groups) if (source.meshes) main.meshes = { ...source.meshes, ...main.meshes };
      this.selection = groups.map((g) => g.group.id);
      this.noted(groups.length === 1 ? "Trazer subpeça" : "Trazer subpeças", "component", (list) => list.push(...groups.map((g) => g.group)));
      for (const { source } of groups) this.partsWin?.el.querySelector(`[data-key="part:${source.model_id}"]`)?.classList.add("flash");
    },

    askDetach(id) {
      const part = this.models.find((m) => m.model_id === id);
      if (!part) return;
      const uses = this.usesOf(this.model, id).length;
      const take = (erase) => () => { this.detachPart(id, erase); window.Model3DFiles?.render(); this.renderParts(); };
      ask(this.root, `Tirar “${part.name}” da montagem?`, uses ? `Ela aparece ${many(uses, "vez", "vezes")} na montagem.` : "", [
        { label: "Só desligar", note: uses ? "O arquivo e as cópias ficam, sem vínculo." : "O arquivo fica, fora da montagem.", main: true, run: take(false) },
        { label: "Apagar o arquivo", note: `O arquivo “${part.name}” é apagado${uses ? "; as cópias continuam na montagem, sem vínculo" : ""}.`, danger: true, run: take(true) },
      ]);
    },

    /* ---------------- na subpeça: o botão para o principal ---------------- */
    drawParentPill() {
      const stage = this.root?.querySelector(".m3d-stage");
      if (!stage) return;
      let pill = stage.querySelector(".m3d-parent");
      const parent = this.parentOf();
      if (!parent) return pill?.remove();
      if (!pill) {
        pill = document.createElement("button");
        pill.type = "button";
        pill.className = "m3d-btn m3d-parent";
        pill.addEventListener("pointerdown", (e) => e.stopPropagation());
        pill.addEventListener("click", (e) => { e.stopPropagation(); const main = this.parentOf(); if (main) this.showAssembly(main.model_id); });
        stage.appendChild(pill);
      }
      if (pill.dataset.name === parent.name) return;
      pill.dataset.name = parent.name;
      pill.title = `Abrir a montagem “${parent.name}”`;
      pill.innerHTML = `${svg(PATH.up, 15)}<span>${esc(parent.name)}</span>`;
    },
  });
})();
