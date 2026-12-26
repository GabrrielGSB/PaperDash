/* A pasta escolhida em "Backup em pasta" dentro do gerenciador de arquivos de cada módulo.
   São os arquivos de verdade do computador: criar, mover, renomear e excluir aqui vale no disco.
   Cada módulo só vê o que é dele; uma pasta que só tem coisas de outros módulos fica oculta.
   Quem cuida da pasta e da permissão é o FolderSync (js/folder-sync.js). */
(function (root) {
  "use strict";

  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const fileArt = (color, label) => `<svg class="md-studio-ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">
    <path d="M10 3h24l14 14v40a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/><path d="M34 3v10a4 4 0 0 0 4 4h10" fill="#cbd5e1"/>
    <rect x="5" y="33" width="43" height="17" fill="${color}"/><text x="26.500" y="45.500" text-anchor="middle" font-size="11.500" font-weight="800" font-family="system-ui, sans-serif" fill="#fff">${label}</text></svg>`;

  const esc = (s) => escapeHtml(String(s));
  const parts = (p) => p.split("/").filter(Boolean);
  const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
  const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const joined = (dir, name) => (dir ? `${dir}/${name}` : name);
  const extOf = (name) => (/\.[^.]+$/.exec(name)?.[0] || "").toLowerCase();
  const safeName = (name) => String(name || "").replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120) || "Sem nome";
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });

  // Caminho de pastas, pelos nomes, de um arquivo guardado no PaperDash
  const chain = (folders, id) => {
    const names = [], seen = new Set();
    for (let f = folders.find(i => i.id === id); f && !seen.has(f.id); f = folders.find(i => i.id === f.parentId)) {
      seen.add(f.id);
      names.unshift(safeName(f.name));
    }
    return names;
  };

  /* ---------- o que é de cada módulo ----------
     exts: extensões só dele; json: é dele um JSON deste tipo (ver jsonKind)
     current(): o que está aberto; all(): tudo o que está guardado → [{ path, name, data }]; open(file): traz para o módulo */
  const MODULES = {
    board: {
      one: "lousa", many: "lousas", json: true, art: fileArt("#2a5a45", "LOUSA"),
      item: async (f, path) => ({ path, name: `${safeName(f.name)}.json`, data: JSON.stringify(await BoardEditor.boardFilePayload(f.id), null, 2) }),
      current() { return this.item(BoardIndex.read().files.find(f => f.id === BoardEditor.getBoardId()), []); },
      all() { const index = BoardIndex.read(); return Promise.all(index.files.map(f => this.item(f, chain(index.folders, f.folderId)))); },
      async open(file) {
        const id = await BoardEditor.importBoardFile(file);
        if (id) await BoardEditor.openBoardFile(id);
      }
    },
    markdown: {
      one: "documento", many: "documentos", exts: [".md", ".markdown"], art: fileArt("#475569", "MD"),
      item: (d, path) => ({ path, name: `${safeName(MarkdownStudio.stripMdExt(d.title))}.md`, data: d.content || "" }),
      current() { MarkdownStudio.saveNow(); return this.item(MarkdownStudio.getActiveDoc(), []); },
      all() {
        MarkdownStudio.saveNow();
        return MarkdownStudio.state.docs.map(d => this.item(d, MarkdownStudio.getBreadcrumbs(d.folderId ?? d.parentId ?? null).slice(1).map(c => safeName(c.name))));
      },
      open: (file) => MarkdownStudio.handleImportFiles([file])
    },
    latex: {
      one: "arquivo", many: "arquivos do projeto", exts: [".tex", ".bib", ".sty", ".cls", ".png", ".jpg", ".jpeg"], art: fileArt("#7c3aed", "TEX"),
      async item(f, path) {
        const data = f.kind === "image" ? await (await fetch(f.content)).blob() : f.content || "";
        return { path, name: safeName(baseOf(f.path)), data };
      },
      current() {
        const file = LatexStudio.getActiveFile();
        if (!file) throw new Error("Nenhum arquivo aberto no LaTeX Studio.");
        return this.item(file, []);
      },
      all() {
        const project = LatexStudio.getActiveProject();
        return Promise.all(project.files.map(f => this.item(f, [safeName(project.name), ...parts(dirOf(f.path)).map(safeName)])));
      },
      open(file) {
        // No projeto dois arquivos não podem ter o mesmo caminho
        const used = new Set(LatexStudio.getActiveProject().files.map(f => f.path)), cwd = LatexStudio.explorer.cwd, ext = extOf(file.name);
        let name = file.name;
        for (let n = 2; used.has(joined(cwd, name)); n++) name = `${file.name.slice(0, file.name.length - ext.length)}-${n}${ext}`;
        return LatexStudio.handleImportFiles([name === file.name ? file : new File([file], name, { type: file.type })]);
      }
    },
    spice: {
      one: "circuito", many: "simulações", json: true, art: fileArt("#d97706", "SPICE"),
      item: (c, path) => ({ path, name: `${safeName(c.title)}.json`, data: JSON.stringify({ ...SpiceJsonIO.exportCircuitJson(c), stepSweep: c.stepSweep || null }, null, 2) }),
      current() { return this.item(SpiceStudio.currentCircuitForFile(), []); },
      all() {
        const fs = SpiceExamplesExplorer.loadFS();
        return fs.files.map(f => this.item({ circuit_id: f.id, title: f.name, netlist: f.netlist, schematic: f.schematic, stepSweep: f.stepSweep }, chain(fs.folders, f.parentId)));
      },
      async open(file) {
        const errors = await SpiceStudio.importCircuitText(await file.text());
        if (errors) throw new Error(errors);
      }
    },
    model3d: {
      one: "modelo", many: "modelos", json: true, art: fileArt("#4f46e5", "3D"),
      item: async (m, path) => ({ path, name: `${safeName(m.name)}.json`, data: JSON.stringify(await Model3DStudio.modelFilePayload(m)) }),
      current() { return this.item(Model3DStudio.model, []); },
      async all() {
        const out = []; // um por vez: malhas podem ser grandes
        for (const m of Model3DStudio.models) out.push(await this.item(m, chain(Model3DFiles.folders, m.folder_id)));
        return out;
      },
      open: (file) => Model3DStudio.importModelJSON(file, Model3DFiles.folderId)
    },
    // Só os áudios: links e playlists do YouTube não são arquivos
    music: {
      one: "áudio", many: "áudios", exts: [".mp3", ".m4a", ".wav", ".ogg", ".flac", ".aac"], art: fileArt("#4f46e5", "SOM"),
      async item(t, path) {
        const record = await DB.getAudioTrack(t.track_id);
        if (!record?.blob) throw new Error(`O áudio "${t.name}" não está guardado neste navegador.`);
        return { path, name: safeName(MusicFiles.fileName(t)), data: record.blob };
      },
      async current() {
        const track = MusicPlayer.getCurrentTrack();
        if (!track || MusicPlayer.isYouTubeTrack(track)) throw new Error("Nenhum arquivo de áudio aberto no player.");
        return this.item(track, []);
      },
      all() {
        const index = MusicFiles.index();
        return Promise.all(MusicPlayer.tracks.filter(t => !MusicPlayer.isYouTubeTrack(t)).map(t => this.item(t, chain(index.folders, index.where[t.track_id]))));
      },
      open: (file) => MusicPlayer.addFiles([file], MusicFiles.target())
    },
    graficos: {
      title: "Gráficos", one: "gráfico", many: "gráficos", json: true, art: fileArt("#0891b2", "GRÁF"),
      item: (g) => ({ path: [], name: `${safeName(g.name)}.json`, data: JSON.stringify(g, null, 2) }),
      async current() { return this.item(await GraficosStudio.currentGraphFile()); },
      async all() { return (await GraficosStudio.allGraphFiles()).map(this.item); },
      open: async (file) => GraficosStudio.importGraphFile(JSON.parse(await file.text()))
    }
  };

  /* ---------- reconhecer os arquivos ---------- */
  const kinds = new Map(); // caminho|tamanho|data → tipo do JSON, para não ler de novo

  async function jsonKind(file, path) {
    const key = `${path}|${file.size}|${file.lastModified}`;
    if (kinds.has(key)) return kinds.get(key);
    const head = await file.slice(0, 4000).text(), top = head.slice(0, 300);
    let kind = null;
    if (/"schema_version"\s*:\s*"paperdash_board_v1"/.test(top)) kind = "board";
    else if (/"type"\s*:\s*"paperdash-model3d"/.test(top)) kind = "model3d";
    else if (/"schema_version"\s*:\s*"paperdash_graph_v1"/.test(top)) kind = "graficos";
    else if (/"type"\s*:\s*"(backup|init)"/.test(top)) kind = "documento";
    else if (/"circuit_id"\s*:/.test(top)) kind = "spice";
    else if (file.size < 4e6) {
      // Sem marca no começo: vale o formato do conteúdo
      try {
        const data = JSON.parse(await file.text()), list = (k, from = data) => Array.isArray(from?.[k]);
        if (list("nodes", data.board || data) && (list("arrows", data.board || data) || list("strokes", data.board || data))) kind = "board";
        else if (list("components") && (list("wires") || typeof data.netlist === "string")) kind = "spice";
        else if (list("exprs2d") || list("exprs3d")) kind = "graficos";
      } catch (_) { /* não é um JSON legível: não é de ninguém */ }
    }
    kinds.set(key, kind);
    return kind;
  }

  async function isMine(id, handle, path) {
    const M = MODULES[id], ext = extOf(handle.name);
    if (M.exts?.includes(ext)) return true;
    return !!M.json && ext === ".json" && (await jsonKind(await handle.getFile(), path)) === id;
  }

  // Conta os arquivos do módulo e os dos outros, com as subpastas. Sem `full`, para no primeiro que achar
  async function count(id, dir, path, full, budget = { left: 3000 }) {
    const total = { mine: 0, others: 0 };
    for await (const [name, handle] of dir.entries()) {
      if (name.startsWith(".")) continue;
      if (budget.left-- <= 0) return { ...total, mine: total.mine || 1 }; // grande demais para conferir: melhor mostrar
      if (handle.kind === "directory") {
        const inner = await count(id, handle, joined(path, name), full, budget);
        total.mine += inner.mine;
        total.others += inner.others;
      } else if (await isMine(id, handle, joined(path, name)).catch(() => false)) total.mine++;
      else total.others++;
      if (total.mine && !full) return total;
    }
    return total;
  }

  // Quem criou cada pasta: enquanto vazia, ela só aparece no módulo que a criou
  const MAKERS = "paperdash-folder-makers";
  const makers = {
    read() { try { return JSON.parse(localStorage.getItem(MAKERS)) || {}; } catch (_) { return {}; } },
    write(map) { try { localStorage.setItem(MAKERS, JSON.stringify(map)); } catch (_) { /* só muda onde a pasta vazia aparece */ } },
    key: (path) => `${FolderSync.handle.name}/${path}`,
    set(path, id) { this.write({ ...this.read(), [this.key(path)]: id }); },
    // to nulo: a pasta foi excluída
    move(from, to) {
      const old = this.key(from), next = {};
      for (const [k, id] of Object.entries(this.read())) {
        if (k !== old && !k.startsWith(`${old}/`)) next[k] = id;
        else if (to !== null) next[this.key(to) + k.slice(old.length)] = id;
      }
      this.write(next);
    }
  };

  /* ---------- operações no disco ---------- */
  async function dirAt(path, create = false) {
    let dir = FolderSync.handle;
    for (const name of parts(path)) dir = await dir.getDirectoryHandle(name, { create });
    return dir;
  }

  async function list(id, path) {
    const dir = await dirAt(path), owner = makers.read(), items = [];
    let hidden = 0;
    for await (const [name, handle] of dir.entries()) {
      if (name.startsWith(".")) continue;
      const full = joined(path, name);
      if (handle.kind === "directory") {
        const { mine, others } = await count(id, handle, full, false);
        const maker = owner[makers.key(full)];
        if (mine || (!others && (!maker || maker === id))) items.push({ kind: "folder", id: full, name });
        else hidden++;
      } else if (await isMine(id, handle, full).catch(() => false)) items.push({ kind: "file", id: full, name });
      else hidden++;
    }
    return { items: items.sort((a, b) => (a.kind === b.kind ? byName(a, b) : a.kind === "folder" ? -1 : 1)), hidden };
  }

  async function freeName(dir, name) {
    const ext = extOf(name), stem = name.slice(0, name.length - ext.length);
    let out = name;
    for (let n = 2; await FolderSync.exists(dir, out); n++) out = `${stem} (${n})${ext}`;
    return out;
  }

  // O navegador não move no disco: copia tudo e só então apaga o original. Nunca passa por cima de outro
  async function relocate(id, targetDir, newName) {
    if (targetDir === id || targetDir.startsWith(`${id}/`)) return false; // para dentro dela mesma
    if (targetDir === dirOf(id) && newName === baseOf(id)) return false;
    const from = await dirAt(dirOf(id)), to = await dirAt(targetDir);
    if (await FolderSync.exists(to, newName)) {
      showToast(`Já existe "${newName}" nesse lugar.`, "warning");
      return false;
    }
    await FolderSync.copyEntry(from, baseOf(id), to, newName);
    await from.removeEntry(baseOf(id), { recursive: true });
    makers.move(id, joined(targetDir, newName));
    return true;
  }

  function confirmDialog(message, onYes) {
    const btn = document.getElementById("confirm-modal-btn");
    document.getElementById("confirm-modal-text").textContent = message;
    btn.onclick = () => {
      closeModal("confirm-modal");
      onYes();
    };
    openModal("confirm-modal");
    btn.focus();
  }

  /* ---------- a parte da tela ---------- */
  const views = {};
  const viewOf = (id) => (views[id] ||= { id, tab: "app", cwd: "", selected: null, renaming: null, items: [], hidden: 0, state: "", seq: 0, dragged: null });
  const live = (v) => v.panel?.isConnected;
  const menu = document.createElement("div");
  menu.className = "md-studio-ex-ctx disk-ctx";
  menu.setAttribute("role", "menu");
  const closeMenu = () => menu.classList.remove("open");

  const DiskFolders = {
    busy: false,

    // `shell` é o gerenciador do próprio módulo; as abas alternam entre ele e a pasta do computador
    async attach(id, host, shell) {
      if (!host || !root.FolderSync?.supported()) return;
      const v = viewOf(id);
      v.host = host;
      v.shell = shell;
      host.querySelectorAll(":scope > .disk-tabs, :scope > .disk-panel").forEach(el => el.remove());
      v.tabs = null;
      if (shell) {
        v.tabs = document.createElement("div");
        v.tabs.className = "disk-tabs";
        v.tabs.setAttribute("role", "tablist");
        shell.before(v.tabs);
        v.tabs.addEventListener("click", (e) => {
          const tab = e.target.closest("[data-tab]")?.dataset.tab;
          if (tab) this.show(id, tab);
        });
      }
      v.panel = document.createElement("div");
      v.panel.className = "md-studio-ex-shell disk-panel";
      v.panel.tabIndex = 0;
      if (shell) shell.after(v.panel);
      else host.append(v.panel);
      this.bind(v);
      this.paint(v);
      await FolderSync.loadHandle();
      if (!live(v)) return;
      this.paint(v);
      if (v.tab === "disk") this.refresh(v);
    },

    // Janela só com a pasta, para módulo sem gerenciador próprio (Gráficos)
    openWindow(id, host) {
      host.querySelector(":scope > .disk-win")?.remove();
      const win = document.createElement("section");
      win.className = "md-studio-files-win disk-win open";
      win.setAttribute("role", "dialog");
      win.setAttribute("aria-label", `Gerenciador de arquivos: ${MODULES[id].title}`);
      win.innerHTML = `<div class="md-studio-files-head"><span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">${esc(MODULES[id].title)}</span></span>
        <button type="button" class="md-studio-files-close" title="Fechar janela" aria-label="Fechar janela">✕</button></div>`;
      host.append(win);
      const head = win.firstElementChild;
      win.querySelector(".md-studio-files-close").addEventListener("click", () => win.remove());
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
        win.style.left = `${Math.max(0, Math.min(innerWidth - 80, e.clientX - grab.dx))}px`;
        win.style.top = `${Math.max(0, Math.min(innerHeight - 40, e.clientY - grab.dy))}px`;
      });
      head.addEventListener("lostpointercapture", () => { grab = null; });
      viewOf(id).tab = "disk";
      this.attach(id, win, null);
    },

    async show(id, tab) {
      const v = viewOf(id);
      v.tab = tab;
      this.paint(v);
      if (tab !== "disk") return;
      // O clique permite pedir a permissão, que o navegador esquece entre visitas
      try { await FolderSync.handle?.requestPermission?.({ mode: "readwrite" }); } catch (_) { /* segue sem acesso; o botão continua lá */ }
      this.refresh(v);
    },

    // Outra pasta foi escolhida, ou a permissão mudou
    changed(newFolder = false) {
      for (const v of Object.values(views)) {
        if (newFolder) Object.assign(v, { cwd: "", selected: null, renaming: null, items: [], hidden: 0 });
        if (!live(v)) continue;
        this.paint(v);
        if (v.tab === "disk") this.refresh(v);
      }
    },

    async refresh(v) {
      if (!live(v) || !FolderSync.handle) return;
      const seq = ++v.seq;
      v.state = "reading";
      this.paint(v);
      let next;
      try {
        if (!(await FolderSync.allowed())) next = { state: "locked", items: [], hidden: 0 };
        else next = { state: "", ...(await list(v.id, v.cwd).catch((err) => {
          if (!v.cwd) throw err;
          v.cwd = ""; // a pasta aberta sumiu do disco: volta ao começo
          return list(v.id, "");
        })) };
      } catch (err) {
        console.warn("Pasta do computador:", err);
        next = { state: "error", items: [], hidden: 0 };
      }
      if (seq !== v.seq) return;
      Object.assign(v, next);
      this.paint(v);
    },

    paint(v) {
      if (!live(v)) return;
      const M = MODULES[v.id], handle = FolderSync.handle, disk = v.tab === "disk" && !!handle;
      if (v.tabs) {
        v.tabs.hidden = !handle;
        if (handle) v.tabs.innerHTML = `
          <button type="button" role="tab" data-tab="app" aria-selected="${!disk}">PaperDash</button>
          <button type="button" role="tab" data-tab="disk" aria-selected="${disk}" title="Pasta do computador: ${esc(handle.name)}"><span>${esc(handle.name)}</span></button>`;
      }
      if (v.shell) v.shell.classList.toggle("disk-away", disk);
      v.panel.hidden = !disk;
      if (!disk) return;

      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-act="${act}" title="${label}" aria-label="${label}" ${this.busy ? "disabled" : ""}>${icon(d)}</button>`;
      const segs = parts(v.cwd), crumbs = [{ id: "", name: handle.name }, ...segs.map((name, i) => ({ id: segs.slice(0, i + 1).join("/"), name }))];
      const locked = v.state === "locked" || v.state === "error";
      const key = (it) => `${it.kind}:${it.id}`;
      const grid = locked
        ? `<div class="md-studio-ex-empty">${v.state === "locked" ? "O navegador precisa da sua permissão para abrir esta pasta." : "Não foi possível ler a pasta. Ela pode ter sido movida ou excluída."}
            <button type="button" class="disk-allow" data-act="${v.state === "locked" ? "allow" : "refresh"}">${v.state === "locked" ? "Permitir acesso" : "Tentar de novo"}</button></div>`
        : v.items.map((it) => `<div class="md-studio-ex-tile${v.selected === key(it) ? " is-selected" : ""}" data-key="${esc(key(it))}" draggable="${v.renaming !== key(it)}" title="${esc(it.name)}">
            <div class="md-studio-ex-icon">${it.kind === "folder" ? folderArt : M.art}</div>
            ${v.renaming === key(it)
              ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.kind === "file" ? it.name.slice(0, it.name.length - extOf(it.name).length) : it.name)}" aria-label="Novo nome">`
              : `<div class="md-studio-ex-label">${esc(it.name)}</div>`}
          </div>`).join("") || `<div class="md-studio-ex-empty">${v.state === "reading" ? "Lendo a pasta…" : `Nada de ${M.many} aqui. Use os botões acima para salvar ou criar uma pasta.`}</div>`;
      v.panel.innerHTML = `
        <div class="md-studio-ex-nav">
          <button type="button" class="md-studio-ex-back-btn" data-act="back" title="Voltar" aria-label="Voltar" ${v.cwd ? "" : "disabled"}>←</button>
          <div class="md-studio-ex-crumbs">${crumbs.map((c, i) => `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === crumbs.length - 1 ? " is-current" : ""}" data-dir="${esc(c.id)}">${esc(c.name)}</button>`).join("")}</div>
          ${locked ? "" : `<div class="md-studio-ex-actions">
            ${action("save", `Salvar aqui: ${M.one} em uso`, "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
            ${action("saveall", `Salvar aqui: ${M.many}, com as pastas`, "M12 3v9M8.500 8.500L12 12l3.500-3.500M4 13v3h16v-3M4 17.500v3h16v-3")}
            ${action("newfolder", "Nova pasta no computador", `${FOLDER}M12 11v6M9 14h6`)}
            ${action("refresh", "Atualizar", "M20 12a8 8 0 1 1-2.34-5.66L20 8.500M20 3.500v5h-5")}
          </div>`}
        </div>
        <div class="md-studio-ex-grid">${grid}</div>
        <div class="md-studio-ex-foot"><span>${this.busy ? "Trabalhando…" : `${v.items.length} ${v.items.length === 1 ? "item" : "itens"}${v.hidden ? ` · ${v.hidden} de outros tipos ${v.hidden === 1 ? "oculto" : "ocultos"}` : ""}`}</span>
          <span class="md-studio-ex-hint">Arquivos do computador · duplo clique traz uma cópia</span></div>`;

      const input = v.panel.querySelector(".md-studio-ex-rename-inp");
      if (!input) return;
      input.focus();
      input.select();
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") this.finishRename(v, input.value);
        else if (e.key === "Escape") this.finishRename(v, null);
      });
      input.addEventListener("blur", () => this.finishRename(v, input.value));
    },

    async run(v, task, errorText) {
      if (this.busy) return;
      this.busy = true;
      this.paint(v);
      try {
        await task();
      } catch (err) {
        console.warn("Pasta do computador:", err);
        showToast(errorText, "error");
      }
      this.busy = false;
      await this.refresh(v);
    },

    enter(v, path) {
      Object.assign(v, { cwd: path, selected: null, renaming: null, items: [], hidden: 0 });
      return this.refresh(v);
    },

    openItem(v, key) {
      const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
      if (kind === "folder") return this.enter(v, id);
      return this.run(v, async () => {
        const file = await (await (await dirAt(dirOf(id))).getFileHandle(baseOf(id))).getFile();
        await MODULES[v.id].open(file);
      }, `Não foi possível abrir "${baseOf(id)}".`);
    },

    async save(v, all) {
      const M = MODULES[v.id], where = v.cwd;
      let items = [], existing = 0;
      await this.run(v, async () => {
        items = all ? await M.all() : [await M.current()];
        // Dois com o mesmo nome no PaperDash não podem virar um só no computador
        const used = new Set();
        for (const it of items) {
          const ext = extOf(it.name), stem = it.name.slice(0, it.name.length - ext.length);
          for (let n = 2; used.has([...it.path, it.name].join("/").toLowerCase()); n++) it.name = `${stem} (${n})${ext}`;
          used.add([...it.path, it.name].join("/").toLowerCase());
          it.dir = [where, ...it.path].filter(Boolean).join("/");
          const dir = await dirAt(it.dir).catch(() => null);
          if (dir && await FolderSync.exists(dir, it.name)) existing++;
        }
      }, `Não foi possível preparar ${all ? M.many : M.one}.`);
      if (!items.length) return;
      const write = () => this.run(v, async () => {
        for (const it of items) await FolderSync.write(await dirAt(it.dir, true), it.name, it.data);
        showToast(items.length === 1 ? `"${items[0].name}" salvo no computador.` : `${items.length} arquivos salvos no computador.`, "success");
      }, "Não foi possível salvar na pasta.");
      if (!existing) return write();
      confirmDialog(items.length === 1
        ? `Já existe "${items[0].name}" nesta pasta do computador. Substituir pelo conteúdo atual?`
        : `${existing} de ${items.length} arquivos já existem nesta pasta do computador. Substituir pelo conteúdo atual?`, write);
    },

    async createFolder(v) {
      let path = "";
      await this.run(v, async () => {
        const dir = await dirAt(v.cwd), name = await freeName(dir, "Nova pasta");
        await dir.getDirectoryHandle(name, { create: true });
        path = joined(v.cwd, name);
        makers.set(path, v.id);
      }, "Não foi possível criar a pasta.");
      if (!path) return;
      v.selected = v.renaming = `folder:${path}`;
      this.paint(v);
    },

    finishRename(v, value) {
      const key = v.renaming;
      if (!key) return;
      v.renaming = null;
      const id = key.slice(key.indexOf(":") + 1), typed = value?.trim();
      const name = typed && safeName(typed) + (key.startsWith("file:") ? extOf(id) : "");
      if (!name || name === baseOf(id)) return this.paint(v);
      return this.run(v, async () => {
        if (await relocate(id, dirOf(id), name)) v.selected = `${key.slice(0, key.indexOf(":"))}:${joined(dirOf(id), name)}`;
      }, "Não foi possível renomear.");
    },

    move(v, key, target) {
      const id = key.slice(key.indexOf(":") + 1);
      if (dirOf(id) === target) return;
      return this.run(v, async () => { if (await relocate(id, target, baseOf(id))) v.selected = null; }, "Não foi possível mover.");
    },

    duplicate(v, id) {
      return this.run(v, async () => {
        const dir = await dirAt(dirOf(id)), ext = extOf(id), name = baseOf(id);
        await FolderSync.copyEntry(dir, name, dir, await freeName(dir, `${name.slice(0, name.length - ext.length)} (cópia)${ext}`));
      }, "Não foi possível criar a cópia.");
    },

    // Apaga do computador; avisa se a pasta também guarda arquivos que não aparecem neste módulo
    async remove(v, key) {
      const folder = key.startsWith("folder:"), id = key.slice(key.indexOf(":") + 1), name = baseOf(id);
      let text = `Excluir do computador o arquivo "${name}"? Isso não pode ser desfeito.`;
      if (folder) {
        const { mine, others } = await count(v.id, await dirAt(id), id, true).catch(() => ({ mine: 1, others: 0 }));
        text = `Excluir do computador a pasta "${name}"${mine || others ? " e tudo o que há dentro dela" : ""}? Isso não pode ser desfeito.`;
        if (others) text += ` Atenção: ela também tem ${others} ${others === 1 ? "arquivo" : "arquivos"} de outros tipos, que não ${others === 1 ? "aparece" : "aparecem"} aqui.`;
      }
      confirmDialog(text, () => this.run(v, async () => {
        await (await dirAt(dirOf(id))).removeEntry(name, { recursive: folder });
        if (folder) makers.move(id, null);
        v.selected = null;
      }, "Não foi possível excluir."));
    },

    openMenu(v, x, y, key) {
      const M = MODULES[v.id], id = key?.slice(key.indexOf(":") + 1), file = key?.startsWith("file:");
      const entries = key
        ? [[file ? "Abrir uma cópia" : "Abrir", () => this.openItem(v, key)], ["Renomear", () => { v.renaming = key; this.paint(v); }],
          ...(file ? [["Criar cópia", () => this.duplicate(v, id)]] : []), ["Excluir do computador", () => this.remove(v, key), true]]
        : [[`Salvar aqui: ${M.one} em uso`, () => this.save(v, false)], [`Salvar aqui: ${M.many}`, () => this.save(v, true)],
          ["Nova pasta", () => this.createFolder(v)], ["Atualizar", () => this.refresh(v)]];
      if (!menu.isConnected) document.body.append(menu);
      menu.innerHTML = entries.map(([label, , danger], i) => `<button type="button" class="md-studio-ex-ctx-btn${danger ? " is-danger" : ""}" data-i="${i}" role="menuitem">${esc(label)}</button>`).join("");
      menu.querySelectorAll("button").forEach(b => b.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        entries[+b.dataset.i][1]();
      }));
      menu.classList.add("open");
      menu.style.left = `${Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`;
    },

    // Nada daqui chega ao gerenciador do módulo, que escuta a mesma janela
    bind(v) {
      const el = v.panel, tileKey = (e) => e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
      const select = (key) => {
        v.selected = key;
        el.querySelectorAll(".md-studio-ex-tile").forEach(t => t.classList.toggle("is-selected", t.dataset.key === key));
      };
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        if (e.target.closest("input")) return;
        const act = e.target.closest("[data-act]")?.dataset.act, dir = e.target.closest("[data-dir]");
        if (act === "back") this.enter(v, dirOf(v.cwd));
        else if (act === "save") this.save(v, false);
        else if (act === "saveall") this.save(v, true);
        else if (act === "newfolder") this.createFolder(v);
        else if (act === "refresh") this.refresh(v);
        else if (act === "allow") this.show(v.id, "disk");
        else if (dir) this.enter(v, dir.dataset.dir);
        else select(tileKey(e));
      });
      el.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        if (tileKey(e) && !e.target.closest("input")) this.openItem(v, tileKey(e));
      });
      el.addEventListener("contextmenu", (e) => {
        e.stopPropagation();
        if (e.target.closest("input")) return;
        e.preventDefault();
        if (this.busy || v.state) return;
        select(tileKey(e));
        this.openMenu(v, e.clientX, e.clientY, tileKey(e));
      });
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") e.stopPropagation(); // Esc continua fechando a janela do módulo
        if (e.target.closest("input")) return e.stopPropagation();
        if (this.busy || !v.selected || e.target.closest("button")) return;
        if (e.key === "Delete") this.remove(v, v.selected);
        else if (e.key === "F2") { v.renaming = v.selected; this.paint(v); }
        else if (e.key === "Enter") this.openItem(v, v.selected);
      });

      const target = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile && tile.dataset.key !== v.dragged) return { el: tile, dir: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-dir]");
        return crumb ? { el: crumb, dir: crumb.dataset.dir } : null;
      };
      const clear = () => el.querySelectorAll(".is-drop-target").forEach(t => t.classList.remove("is-drop-target"));
      el.addEventListener("dragstart", (e) => {
        e.stopPropagation();
        v.dragged = tileKey(e);
        if (v.dragged) e.dataTransfer.setData("text/plain", v.dragged);
      });
      el.addEventListener("dragover", (e) => {
        e.stopPropagation();
        clear();
        const to = v.dragged && !this.busy && target(e);
        if (!to) return;
        e.preventDefault();
        to.el.classList.add("is-drop-target");
      });
      el.addEventListener("drop", (e) => {
        e.stopPropagation();
        e.preventDefault();
        clear();
        const to = v.dragged && target(e), key = v.dragged;
        v.dragged = null;
        if (to) this.move(v, key, to.dir);
      });
      el.addEventListener("dragend", (e) => { e.stopPropagation(); v.dragged = null; clear(); });
    }
  };

  document.addEventListener("pointerdown", (e) => { if (!menu.contains(e.target)) closeMenu(); }, true);

  root.DiskFolders = DiskFolders;
})(window);
