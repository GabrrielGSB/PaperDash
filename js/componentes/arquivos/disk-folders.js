/* A pasta escolhida em "Backup em pasta" dentro do gerenciador de arquivos de cada módulo.
   São os arquivos de verdade do computador: criar, mover, renomear e excluir aqui vale no disco.
   Cada módulo só vê o que é dele; uma pasta que só tem coisas de outros módulos fica oculta.
   Quem cuida da pasta e da permissão é o FolderSync (js/componentes/arquivos/folder-sync.js). */
(function (root) {
  "use strict";

  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;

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
     Os nomes e como reconhecer os arquivos vêm de "arquivos", no modulo.json. O resto, do objeto `arquivos` do módulo:
     current(): o que está aberto; all(): tudo o que está guardado → [{ path, name, data }]; open(file): traz para o módulo */
  const manifest = root.PAPERDASH_MODULE_MANIFEST;
  const withFiles = [...manifest.core.modules, ...manifest.modules, ...manifest.extras].filter((m) => m.files);
  const filesOf = (id) => {
    const module = withFiles.find((m) => m.id === id);
    return { ...module.files, ...root[module.global]?.arquivos };
  };

  /* ---------- reconhecer os arquivos ---------- */
  const kinds = new Map(); // caminho|tamanho|data → tipo do JSON, para não ler de novo

  async function jsonKind(file, path) {
    const key = `${path}|${file.size}|${file.lastModified}`;
    if (kinds.has(key)) return kinds.get(key);
    const head = await file.slice(0, 4000).text(), top = head.slice(0, 300);
    let kind = null;
    if (/"type"\s*:\s*"(backup|init)"/.test(top)) kind = "documento";
    else kind = withFiles.find((m) => m.files.mark && new RegExp(m.files.mark).test(top))?.id || null;
    if (!kind && file.size < 4e6) {
      // Sem marca no começo: vale o formato do conteúdo, um dos grupos de campos da ficha
      try {
        const data = JSON.parse(await file.text());
        const fits = ({ root: inside, fields }) => fields?.some((group) => group.every((name) => {
          const value = ((inside && data[inside]) || data)?.[name];
          return Array.isArray(value) || typeof value === "string";
        }));
        kind = withFiles.find((m) => fits(m.files))?.id || null;
      } catch (_) { /* não é um JSON legível: não é de ninguém */ }
    }
    kinds.set(key, kind);
    return kind;
  }

  async function isMine(id, handle, path) {
    const M = filesOf(id), ext = extOf(handle.name);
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
  // A janela que hospeda a pasta, pelo botão de fechar dela (os mesmos de fechar-com-esc.js)
  const closeHost = (host) => {
    for (let el = host; el && el !== document.body; el = el.parentElement) {
      const button = el.querySelector(".md-studio-files-close, .latex-studio-files-close, .files-win-close, #spice-examples-win-close");
      if (button) return button.click();
    }
  };

  const views = {};
  const viewOf = (id) => (views[id] ||= { id, tab: "app", cwd: "", selected: null, renaming: null, items: [], hidden: 0, state: "", seq: 0, dragged: null });
  const live = (v) => v.panel?.isConnected;
  const closeMenu = () => root.MenuContexto?.fechar();

  const DiskFolders = {
    kindOf: jsonKind,
    // Para o objeto `arquivos` dos módulos
    safeName, chain, extOf,
    foldersOf: (path) => parts(dirOf(path)),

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
      win.setAttribute("aria-label", `Gerenciador de arquivos: ${filesOf(id).title}`);
      win.innerHTML = `<div class="md-studio-files-head"><span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">${esc(filesOf(id).title)}</span></span>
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
      const M = filesOf(v.id), handle = FolderSync.handle, disk = v.tab === "disk" && !!handle;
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
            <div class="md-studio-ex-icon">${it.kind === "folder" ? folderArt : FileIcons.svg(FileIcons.typeOf(it.name, v.id))}</div>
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

    openItem(v, key, closeAfter) {
      const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
      if (kind === "folder") return this.enter(v, id);
      return this.run(v, async () => {
        const file = await (await (await dirAt(dirOf(id))).getFileHandle(baseOf(id))).getFile();
        await filesOf(v.id).open(file);
        if (closeAfter) closeHost(v.host);
      }, `Não foi possível abrir "${baseOf(id)}".`);
    },

    async save(v, all) {
      const M = filesOf(v.id), where = v.cwd;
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

    openMenu(v, x, y, key, teclado) {
      const M = filesOf(v.id), id = key?.slice(key.indexOf(":") + 1), file = key?.startsWith("file:");
      const tile = key && [...v.panel.querySelectorAll(".md-studio-ex-tile")].find((t) => t.dataset.key === key);
      const items = key
        ? [{ rotulo: file ? "Abrir uma cópia" : "Abrir", curto: "Abrir", icone: "abrir", aoEscolher: () => this.openItem(v, key) },
          { rotulo: "Renomear", icone: "renomear", aoEscolher: () => { v.renaming = key; this.paint(v); } },
          ...(file ? [{ rotulo: "Criar cópia", curto: "Cópia", icone: "duplicar", aoEscolher: () => this.duplicate(v, id) }] : []),
          { rotulo: "Excluir do computador", curto: "Excluir", icone: "excluir", aoEscolher: () => this.remove(v, key) }]
        : [{ rotulo: `Salvar aqui: ${M.one} em uso`, curto: "Salvar aqui", icone: "salvar", aoEscolher: () => this.save(v, false) },
          { rotulo: `Salvar aqui: ${M.many}`, curto: "Salvar tudo", icone: "salvarTodos", aoEscolher: () => this.save(v, true) },
          { rotulo: "Nova pasta", icone: "novaPasta", aoEscolher: () => this.createFolder(v) },
          { rotulo: "Atualizar", icone: "atualizar", aoEscolher: () => this.refresh(v) }];
      root.MenuContexto.abrir({ ...root.MenuContexto.em(tile, { x, y }, v.panel.querySelector(".md-studio-ex-crumbs"), folderArt), itens: items, grade: v.panel, teclado });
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
        if (tileKey(e) && !e.target.closest("input")) this.openItem(v, tileKey(e), !(e.ctrlKey || e.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });
      el.addEventListener("contextmenu", (e) => {
        e.stopPropagation();
        if (e.target.closest("input")) return;
        e.preventDefault();
        if (this.busy || v.state) return;
        select(tileKey(e));
        this.openMenu(v, e.clientX, e.clientY, tileKey(e));
      });
      root.MenuContexto?.segurar(el, {
        // Só na grade: os botões do alto não têm menu
        alvoDe: (e) => !this.busy && !v.state && e.target.closest(".md-studio-ex-grid") ? e.target.closest(".md-studio-ex-tile") : false,
        aoCompletar: (x, y, tile) => { const key = tile?.dataset.key || null; select(key); this.openMenu(v, x, y, key); }
      });
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") e.stopPropagation(); // Esc continua fechando a janela do módulo
        if (e.target.closest("input")) return e.stopPropagation();
        const grid = el.querySelector(".md-studio-ex-grid");
        const ponto = grid && !this.busy && !v.state && root.MenuContexto?.peloTeclado(e, grid, grid.querySelector(".is-selected"));
        if (ponto) return this.openMenu(v, ponto.x, ponto.y, grid.querySelector(".is-selected") ? v.selected : null, true);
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

  root.DiskFolders = DiskFolders;
})(window);
