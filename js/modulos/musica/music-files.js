// Arquivos do player de música: a mesma janela com pastas dos módulos (classes .md-studio-files-* e .md-studio-ex-*).
// Áudios e links ficam em MusicPlayer.tracks; aqui só se guardam as pastas e em qual delas cada item está.
// Uma playlist do YouTube é uma pasta com os vídeos dentro: abre e toca, mas o conteúdo dela é o do YouTube.
(() => {
  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderShape = (back, front, extra = "") => `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="${back}"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="${front}"/>${extra}</svg>`;
  const ART = {
    folder: folderShape("#65a30d", "#84cc16"),
    list: folderShape("#b91c1c", "#ef4444", '<path d="M27 21l13 8-13 8z" fill="#fff"/>')
  };
  const readJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; } };
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });
  const short = (name, max = 40) => { const chars = [...name]; return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : name; };
  const KEY = "paperdash-musica-files", WIN = "paperdash-musica-files-win", LIST = "list:";

  const Files = {
    open: false,
    folderId: null, // pasta aberta; "list:<faixa>" é uma playlist
    selected: null, // "folder:", "list:", "audio:" ou "video:" + id da faixa; "item:" + id do vídeo, dentro da playlist
    renaming: null,
    failed: new Set(), // playlists que o YouTube não listou
    geometry: readJSON(WIN, {}),
    el: null,

    /* ---------- pastas ---------- */
    index() {
      const data = readJSON(KEY, {});
      return { folders: Array.isArray(data.folders) ? data.folders : [], where: data.where && typeof data.where === "object" ? data.where : {} };
    },
    write(index) { try { localStorage.setItem(KEY, JSON.stringify(index)); } catch (_) { showToast("Não foi possível guardar as pastas de música.", "error"); } },
    // Põe uma faixa numa pasta (nulo: fora de todas)
    place(trackId, folderId) {
      const index = this.index();
      if (folderId) index.where[trackId] = folderId;
      else delete index.where[trackId];
      this.write(index);
    },
    // Uma faixa cuja pasta não existe mais aparece na raiz
    folderOf(track, index) { const id = index.where[track.track_id]; return index.folders.some((f) => f.id === id) ? id : null; },
    kindOf: (t) => (t.kind === "yt-playlist" ? "list" : t.kind === "yt-video" ? "video" : "audio"),
    track: (id) => MusicPlayer.tracks.find((t) => t.track_id === id),
    thumbUrl(it) {
      if (it.kind !== "video" && it.kind !== "item") return "";
      const raw = it.kind === "item" ? it.id : this.track(it.id)?.videoId;
      const id = String(raw || "").replace(/[^a-zA-Z0-9_-]/g, "");
      return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : "";
    },
    openList() { return this.folderId?.startsWith(LIST) ? this.track(this.folderId.slice(LIST.length)) : null; },
    // Onde entram as coisas novas: numa playlist, na pasta em que ela está
    target() { const list = this.openList(); return list ? this.folderOf(list, this.index()) : this.folderId; },

    /* ---------- a janela ---------- */
    saveGeometry() { localStorage.setItem(WIN, JSON.stringify(this.geometry)); },
    split(key) { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)]; },

    mount() {
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-fx="${act}" title="${label}" aria-label="${label}">${icon(d)}</button>`;
      document.body.insertAdjacentHTML("beforeend", `
        <section id="music-files-win" class="md-studio-files-win" role="dialog" aria-label="Gerenciador de arquivos do player de música">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">Música</span></span>
            <button type="button" class="md-studio-files-close" data-fx="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
          </div>
          <div class="md-studio-ex-shell" tabindex="0">
            <div class="md-studio-ex-nav">
              <button type="button" class="md-studio-ex-back-btn" data-fx="back" title="Voltar" aria-label="Voltar">←</button>
              <div class="md-studio-ex-crumbs"></div>
              <div class="md-studio-ex-actions">
                ${action("import", "Importar áudios (MP3, WAV, OGG, M4A, FLAC, AAC)", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
                <input type="file" class="music-fx-import" accept="audio/*,.mpeg,.mpg,.mp3,.m4a,.wav,.ogg,.flac,.aac,.webm" multiple hidden>
                ${action("link", "Adicionar link do YouTube", "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1")}
                ${action("newfolder", "Nova pasta", `${FOLDER}M12 11v6M9 14h6`)}
              </div>
            </div>
            <form class="music-fx-link" hidden>
              <input type="url" class="music-field" placeholder="Link de vídeo ou playlist do YouTube" aria-label="Link do YouTube">
              <button type="submit" class="nav-icon-3d header-action-3d music-btn is-small is-wide">Adicionar</button>
            </form>
            <div class="md-studio-ex-grid"></div>
            <div class="md-studio-ex-foot">
              <span class="music-fx-count"></span>
              <span class="md-studio-ex-hint">Duplo clique toca ou abre · solte áudios ou links aqui · botão direito: opções</span>
            </div>
          </div>
        </section>`);
      this.el = document.getElementById("music-files-win");
      for (const [k, v] of Object.entries(this.geometry)) this.el.style[k] = `${v}px`;
      // Uma posição guardada numa tela maior não pode deixar a janela fora desta
      if (this.geometry.left > window.innerWidth - 80) this.el.style.left = "8px";
      if (this.geometry.top > window.innerHeight - 40) this.el.style.top = "72px";
      this.bind();
      window.DiskFolders?.attach("musica", this.el, this.el.querySelector(".md-studio-ex-shell"));
    },

    toggle(force) {
      if (!this.el) this.mount();
      this.open = force ?? !this.open;
      this.el.classList.toggle("open", this.open);
      this.closeMenu();
      const btn = document.getElementById("music-files-btn");
      btn?.setAttribute("aria-expanded", String(this.open));
      if (btn) btn.dataset.active = String(this.open);
      if (this.open) this.render();
    },

    path(index) {
      const path = [], list = this.openList();
      const start = list ? this.folderOf(list, index) : this.folderId;
      for (let f = index.folders.find((i) => i.id === start); f; f = index.folders.find((i) => i.id === f.parentId)) path.unshift(f);
      if (list) path.push({ id: this.folderId, name: list.name });
      return [{ id: null, name: "Músicas" }, ...path];
    },

    // O que a janela mostra; serve também para só redesenhar quando algo mudou
    items(index) {
      const list = this.openList();
      if (list) return (MusicPlayer._ytLists[list.track_id] || []).map((id, i) => ({ kind: "item", id, name: MusicPlayer._ytTitles[id] || `Vídeo ${i + 1}` }));
      const tracks = MusicPlayer.tracks.filter((t) => this.folderOf(t, index) === this.folderId).map((t) => ({ kind: this.kindOf(t), id: t.track_id, name: t.name })).sort(byName);
      return [
        ...index.folders.filter((f) => (f.parentId || null) === this.folderId).sort(byName).map((f) => ({ kind: "folder", id: f.id, name: f.name })),
        ...tracks.filter((t) => t.kind === "list"), ...tracks.filter((t) => t.kind !== "list")
      ];
    },
    signature() { return JSON.stringify([this.folderId, MusicPlayer.currentTrackId, MusicPlayer._ytLive?.videoId, this.openList()?.name, this.items(this.index()).map((i) => [i.id, i.kind === "item" ? "" : i.name])]); },

    // Chamada pelo player quando as faixas ou o que toca mudam
    sync() {
      if (!this.open || this.renaming || this.dragged || this.signature() === this.drawn) return;
      this.render();
    },

    render() {
      if (!this.el) return;
      const esc = (s) => escapeHtml(String(s)), index = this.index();
      if (this.folderId && !this.openList() && !index.folders.some((f) => f.id === this.folderId)) this.folderId = null;
      const path = this.path(index), items = this.items(index), list = this.openList();
      this.el.querySelector(".md-studio-ex-crumbs").innerHTML = path.map((c, i) =>
        `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-folder="${esc(c.id || "")}" title="${esc(c.name)}">${esc(short(c.name, 28))}</button>`).join("");
      this.el.querySelector('[data-fx="back"]').disabled = !this.folderId;
      const playing = (it) => (it.kind === "item" ? MusicPlayer.currentTrackId === list.track_id && MusicPlayer._ytLive?.videoId === it.id : it.id === MusicPlayer.currentTrackId);
      const empty = list
        ? (this.failed.has(list.track_id)
          ? `Não foi possível listar os vídeos desta playlist. <button type="button" class="music-fx-play" data-fx="playlist">Tocar a playlist</button>`
          : "Carregando os vídeos da playlist…")
        : "Pasta vazia. Solte aqui arquivos de áudio ou links do YouTube, ou use os botões acima.";
      const grid = this.el.querySelector(".md-studio-ex-grid"), scroll = grid.scrollTop;
      grid.innerHTML = items.length ? items.map((it) => {
        const key = `${it.kind}:${it.id}`;
        const thumb = this.thumbUrl(it);
        const iconHtml = ART[it.kind] || FileIcons.svg(it.kind === "item" ? "video" : it.kind);
        return `<div class="md-studio-ex-tile${this.selected === key ? " is-selected" : ""}${playing(it) ? " is-open" : ""}" data-key="${esc(key)}" draggable="${it.kind !== "item" && this.renaming !== key}" title="${esc(it.name)}">
          <div class="md-studio-ex-icon${thumb ? " has-thumb" : ""}">${iconHtml}${thumb ? `<img class="music-fx-thumb" src="${thumb}" alt="" draggable="false" loading="lazy" onerror="this.remove()">` : ""}</div>
          ${this.renaming === key
            ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.name)}" maxlength="200" aria-label="Novo nome">`
            : `<div class="md-studio-ex-label">${esc(short(it.name))}</div>`}
        </div>`;
      }).join("") : `<div class="md-studio-ex-empty">${empty}</div>`;
      if (this.drawnFolder === this.folderId) grid.scrollTop = scroll;
      this.drawnFolder = this.folderId;
      window.PDFileFx.enter("music", this.folderId || "", grid);
      this.el.querySelector(".music-fx-count").textContent = `${items.length} ${items.length === 1 ? "item" : "itens"}`;
      this.drawn = this.signature();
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

    // O título de um vídeo da playlist chegou: troca só o texto, para não atrapalhar um duplo clique
    setItemTitle(videoId, title) {
      const tile = this.open && this.el.querySelector(`.md-studio-ex-tile[data-key="item:${CSS.escape(videoId)}"]`);
      if (!tile) return;
      tile.title = title;
      tile.querySelector(".md-studio-ex-label").textContent = short(title);
    },

    // Marca a seleção sem redesenhar, para o duplo clique cair no mesmo elemento
    select(key) {
      this.selected = key;
      this.el.querySelectorAll(".md-studio-ex-tile").forEach((t) => t.classList.toggle("is-selected", t.dataset.key === key));
    },

    goTo(folderId) {
      this.folderId = folderId;
      this.selected = null;
      this.render();
    },

    async finishRename(value) {
      const key = this.renaming;
      if (!key) return;
      this.renaming = null;
      const [kind, id] = this.split(key), name = value?.trim();
      if (name && kind === "folder") {
        const index = this.index(), folder = index.folders.find((f) => f.id === id);
        if (folder) folder.name = name;
        this.write(index);
      } else if (name) await MusicPlayer.renameTrack(id, name);
      this.render();
    },

    async openItem(key, closeAfter) {
      const [kind, id] = this.split(key);
      if (kind === "folder") return this.goTo(id);
      // Uma playlist abre como pasta; uma faixa é o "arquivo"
      if (kind !== "list") {
        if (kind === "item") MusicPlayer.playFromStrip(this.openList().track_id, id);
        else MusicPlayer.playTrack(id);
        if (closeAfter) this.toggle(false);
        return;
      }
      this.failed.delete(id);
      this.goTo(LIST + id);
      const found = await MusicPlayer.fetchYtList(id);
      if (!found) this.failed.add(id);
      if (this.folderId === LIST + id) this.render();
      if (found) MusicPlayer.loadStripTitles(id);
    },

    vanish(key, done) { window.PDFileFx.leave(this.el.querySelector(".md-studio-ex-grid"), key, done); },

    // Janela de confirmação do app; Enter confirma, Tab leva ao Cancelar
    confirm(message, onYes) {
      const text = document.getElementById("confirm-modal-text"), btn = document.getElementById("confirm-modal-btn");
      if (!text || !btn) return;
      text.textContent = message;
      btn.onclick = () => {
        closeModal("confirm-modal");
        onYes();
      };
      openModal("confirm-modal");
      btn.focus();
    },

    // A que está tocando sai por último: senão, a cada exclusão o player pularia para outra que também vai sair
    async removeTracks(ids) {
      const last = MusicPlayer.currentTrackId;
      for (const id of [...ids].sort((a, b) => (a === last) - (b === last))) {
        await MusicPlayer.removeTrack(id);
        this.place(id, null);
      }
    },

    remove(key) {
      const [kind, id] = this.split(key), index = this.index();
      if (kind === "item") return;
      if (kind !== "folder") {
        const track = this.track(id), what = { list: "a playlist", video: "o vídeo", audio: "o áudio" }[kind];
        if (track) this.confirm(`Excluir ${what} "${short(track.name, 80)}" do player? Isso não pode ser desfeito.`, () => this.vanish(key, async () => {
          await this.removeTracks([id]);
          this.selected = null;
          this.render();
        }));
        return;
      }
      const folder = index.folders.find((f) => f.id === id);
      if (!folder) return;
      const ids = new Set([id]);
      for (let grew = true; grew;) {
        grew = false;
        index.folders.forEach((f) => { if (!ids.has(f.id) && ids.has(f.parentId)) { ids.add(f.id); grew = true; } });
      }
      const inside = MusicPlayer.tracks.filter((t) => ids.has(index.where[t.track_id])).map((t) => t.track_id);
      const erase = () => this.vanish(key, async () => {
        await this.removeTracks(inside);
        const fresh = this.index();
        fresh.folders = fresh.folders.filter((f) => !ids.has(f.id));
        this.write(fresh);
        this.selected = null;
        this.render();
      });
      if (!inside.length) return erase(); // vazia: não há o que perder
      this.confirm(`Excluir a pasta "${folder.name}" e tudo que está dentro dela (${inside.length} ${inside.length === 1 ? "item" : "itens"})? Isso não pode ser desfeito.`, erase);
    },

    move(key, folderId) {
      const [kind, id] = this.split(key);
      if (kind !== "folder") {
        this.place(id, folderId);
        return this.render();
      }
      const index = this.index();
      // Uma pasta não pode ir para dentro dela mesma
      for (let f = index.folders.find((i) => i.id === folderId); f; f = index.folders.find((i) => i.id === f.parentId)) {
        if (f.id === id) return;
      }
      const folder = index.folders.find((f) => f.id === id);
      if (folder) folder.parentId = folderId;
      this.write(index);
      this.render();
    },

    newFolder() {
      this.folderId = this.target();
      const index = this.index(), id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      index.folders.push({ id, name: "Nova pasta", parentId: this.folderId });
      this.write(index);
      this.selected = this.renaming = `folder:${id}`;
      this.render();
    },

    async importFiles(files) {
      this.folderId = this.target();
      await MusicPlayer.addFiles(files, this.folderId);
      this.render();
    },

    addLink(url) {
      const folderId = this.target();
      if (!MusicPlayer.addYouTubeLink(url, folderId)) return false;
      this.goTo(folderId);
      return true;
    },

    showLinkRow(show) {
      const form = this.el.querySelector(".music-fx-link");
      form.hidden = !show;
      if (show) form.querySelector("input").focus();
    },

    async download(id) {
      const track = this.track(id), url = await MusicPlayer.getTrackUrl(id);
      if (!track || !url) return showToast("Áudio não encontrado no armazenamento local.", "error");
      const a = document.createElement("a");
      a.href = url;
      a.download = this.fileName(track);
      document.body.appendChild(a);
      a.click();
      a.remove();
    },

    // O player guarda o nome sem a extensão: ela volta pelo tipo do áudio
    fileName(track) {
      const ext = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/flac": "flac", "audio/x-flac": "flac", "audio/aac": "aac", "audio/webm": "webm" }[(track.mime || "").split(";")[0]] || "mp3";
      return `${track.name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ").trim().slice(0, 120) || "audio"}.${ext}`;
    },

    closeMenu() { window.MenuContexto?.fechar(); },

    openMenu(x, y, key, teclado) {
      const grid = this.el.querySelector(".md-studio-ex-grid"), tile = key && [...grid.querySelectorAll(".md-studio-ex-tile")].find((t) => t.dataset.key === key);
      const [kind, id] = this.split(key || ":");
      const open = { rotulo: "Abrir", icone: "abrir", aoEscolher: () => this.openItem(key) };
      const play = { rotulo: "Tocar", icone: "tocar", atalho: "Enter", aoEscolher: () => this.openItem(key) };
      const rename = { rotulo: "Renomear", icone: "renomear", aoEscolher: () => { this.renaming = key; this.render(); } };
      const erase = { rotulo: "Excluir", icone: "excluir", aoEscolher: () => this.remove(key) };
      const items = {
        folder: [open, rename, erase],
        list: [open, { rotulo: "Tocar", icone: "tocar", aoEscolher: () => MusicPlayer.playTrack(id) }, rename, erase],
        video: [play, rename, erase],
        audio: [play, rename, { rotulo: "Baixar", icone: "baixar", aoEscolher: () => this.download(id) }, erase],
        item: [play]
      }[kind] || [{ rotulo: "Importar áudios", curto: "Importar", icone: "importar", aoEscolher: () => this.el.querySelector(".music-fx-import").click() },
        { rotulo: "Adicionar link do YouTube", curto: "YouTube", icone: "link", aoEscolher: () => this.showLinkRow(true) },
        { rotulo: "Nova pasta", icone: "novaPasta", aoEscolher: () => this.newFolder() }];
      MenuContexto.abrir({ ...MenuContexto.em(tile, { x, y }, this.el.querySelector(".md-studio-ex-crumbs")), itens: items, grade: grid, teclado });
    },

    bind() {
      const win = this.el, head = win.querySelector(".md-studio-files-head"), shell = win.querySelector(".md-studio-ex-shell"), grid = win.querySelector(".md-studio-ex-grid"), form = win.querySelector(".music-fx-link");

      win.addEventListener("click", (e) => {
        const fx = e.target.closest("[data-fx]")?.dataset.fx;
        if (fx === "close") return this.toggle(false);
        if (!shell.contains(e.target)) return; // a aba da pasta do computador cuida dos próprios cliques
        const crumb = e.target.closest("[data-folder]"), tile = e.target.closest(".md-studio-ex-tile");
        this.closeMenu();
        if (fx === "import") win.querySelector(".music-fx-import").click();
        else if (fx === "link") this.showLinkRow(form.hidden);
        else if (fx === "newfolder") this.newFolder();
        else if (fx === "playlist") MusicPlayer.playTrack(this.openList()?.track_id);
        else if (fx === "back") this.goTo(this.path(this.index()).at(-2)?.id ?? null);
        else if (crumb) this.goTo(crumb.dataset.folder || null);
        else if (tile && !e.target.closest("input")) this.select(tile.dataset.key);
      });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = form.querySelector("input");
        if (!this.addLink(input.value)) return input.focus();
        input.value = "";
        this.showLinkRow(false);
      });
      win.querySelector(".music-fx-import").addEventListener("change", (e) => {
        const files = [...e.target.files];
        e.target.value = "";
        if (files.length) this.importFiles(files);
      });
      grid.addEventListener("dblclick", (e) => {
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input")) this.openItem(tile.dataset.key, !(e.ctrlKey || e.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });
      grid.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        this.select(key);
        this.openMenu(e.clientX, e.clientY, key);
      });
      window.MenuContexto?.segurar(grid, {
        alvoDe: (e) => e.target.closest(".md-studio-ex-tile"),
        aoCompletar: (x, y, tile) => { const key = tile?.dataset.key || null; this.select(key); this.openMenu(x, y, key); }
      });
      // Teclas dentro da janela não acionam os atalhos do módulo que está por trás
      win.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.target.closest(".md-studio-ex-rename-inp")) return form.contains(e.target) ? this.showLinkRow(false) : this.toggle(false);
        const ponto = shell.contains(e.target) && window.MenuContexto?.peloTeclado(e, grid, grid.querySelector(".is-selected"));
        if (ponto) return this.openMenu(ponto.x, ponto.y, grid.querySelector(".is-selected") ? this.selected : null, true);
        if (e.target.closest("input") || !shell.contains(e.target) || !this.selected) return;
        if (e.key === "Delete") this.remove(this.selected);
        else if (e.key === "F2" && !this.selected.startsWith("item:")) { this.renaming = this.selected; this.render(); }
        else if (e.key === "Enter" && !e.target.closest("button")) this.openItem(this.selected);
      });
      // Ctrl+V com um link ou com arquivos de áudio
      win.addEventListener("paste", (e) => {
        e.stopPropagation();
        if (e.target.closest("input") || !shell.contains(e.target)) return;
        const files = [...e.clipboardData.files], text = e.clipboardData.getData("text/plain").trim();
        if (!files.length && !text) return;
        e.preventDefault();
        if (files.length) this.importFiles(files);
        else this.addLink(text);
      });

      // Arrastar itens para pastas (ou para o caminho, no topo) e soltar áudios e links vindos de fora
      const dropFolder = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile && tile.dataset.key !== this.dragged) return { el: tile, id: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-folder]");
        return crumb && !crumb.dataset.folder.startsWith(LIST) ? { el: crumb, id: crumb.dataset.folder || null } : null;
      };
      const clearDrop = () => shell.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
      const outside = (e) => !this.dragged && ["Files", "text/uri-list", "text/plain"].some((t) => e.dataTransfer.types.includes(t));
      shell.addEventListener("dragstart", (e) => {
        this.dragged = e.target.closest?.(".md-studio-ex-tile")?.dataset.key || null;
        if (this.dragged) e.dataTransfer.setData("text/plain", this.dragged);
      });
      shell.addEventListener("dragover", (e) => {
        e.stopPropagation();
        clearDrop();
        if (outside(e)) {
          e.preventDefault();
          return grid.classList.add("is-drop-target");
        }
        const target = this.dragged && dropFolder(e);
        if (!target) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      shell.addEventListener("dragleave", (e) => { if (!shell.contains(e.relatedTarget)) clearDrop(); });
      shell.addEventListener("drop", (e) => {
        e.stopPropagation();
        clearDrop();
        if (outside(e)) {
          e.preventDefault();
          if (e.dataTransfer.files.length) return this.importFiles([...e.dataTransfer.files]);
          const text = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
          const url = text.split(/\s+/).find((s) => s && !s.startsWith("#"));
          return void (url && this.addLink(url));
        }
        const target = this.dragged && dropFolder(e);
        if (!target) return;
        e.preventDefault();
        const key = this.dragged;
        this.dragged = null;
        this.move(key, target.id);
      });
      shell.addEventListener("dragend", () => { this.dragged = null; clearDrop(); });

      // Mover pela barra de título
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
        this.geometry.left = Math.round(Math.max(0, Math.min(window.innerWidth - 80, e.clientX - grab.dx)));
        this.geometry.top = Math.round(Math.max(0, Math.min(window.innerHeight - 40, e.clientY - grab.dy)));
        win.style.left = `${this.geometry.left}px`;
        win.style.top = `${this.geometry.top}px`;
      });
      head.addEventListener("lostpointercapture", () => { grab = null; this.saveGeometry(); });

      // Guarda o tamanho escolhido pelo canto da janela
      new ResizeObserver(() => {
        if (!win.offsetWidth) return;
        this.geometry.width = win.offsetWidth;
        this.geometry.height = win.offsetHeight;
        this.saveGeometry();
      }).observe(win);
    }
  };

  // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
  // Só os áudios: links e playlists do YouTube não são arquivos
  Files.arquivos = {
    async item(t, path) {
      const record = await DB.getAudioTrack(t.track_id);
      if (!record?.blob) throw new Error(`O áudio "${t.name}" não está guardado neste navegador.`);
      return { path, name: DiskFolders.safeName(Files.fileName(t)), data: record.blob };
    },
    async current() {
      const track = MusicPlayer.getCurrentTrack();
      if (!track || MusicPlayer.isYouTubeTrack(track)) throw new Error("Nenhum arquivo de áudio aberto no player.");
      return this.item(track, []);
    },
    all() {
      const index = Files.index();
      return Promise.all(MusicPlayer.tracks.filter(t => !MusicPlayer.isYouTubeTrack(t)).map(t => this.item(t, DiskFolders.chain(index.folders, index.where[t.track_id]))));
    },
    open: (file) => MusicPlayer.addFiles([file], Files.target())
  };
  window.MusicFiles = Files;
})();
