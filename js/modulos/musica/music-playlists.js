/* As playlists do YouTube abertas em fileira: descobrir e guardar os vídeos, os títulos, desenhar e rolar. */
Object.assign(MusicPlayer, {
  // Vídeos e títulos das playlists ficam guardados: a pasta delas abre sem precisar tocar de novo
  YT_LISTS_KEY: "paperdash-musica-yt-lists",

  loadYtLists() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.YT_LISTS_KEY) || "{}");
      this._ytLists = { ...saved.lists };
      this._ytTitles = { ...saved.titles };
    } catch (e) { }
  },

  saveYtLists() {
    const lists = {}, titles = {};
    for (const t of this.tracks) if (this._ytLists[t.track_id]) lists[t.track_id] = this._ytLists[t.track_id];
    for (const id of new Set(Object.values(lists).flat())) if (this._ytTitles[id]) titles[id] = this._ytTitles[id];
    try { localStorage.setItem(this.YT_LISTS_KEY, JSON.stringify({ lists, titles })); } catch (e) { }
  },

  // Descobre os vídeos de uma playlist sem tocar: um player à parte, escondido, só para perguntar. Devolve se conseguiu
  async fetchYtList(trackId) {
    if (this._ytLists[trackId]) return true;
    const track = this.tracks.find(t => t.track_id === trackId);
    if (!track?.playlistId || location.protocol === "file:") return false;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    try {
      await Promise.race([this.ensureYouTubeApi(), wait(9000).then(() => { throw new Error("tempo esgotado"); })]);
    } catch (_) {
      return false;
    }
    const box = document.createElement("div");
    box.style.cssText = "position:fixed; right:12px; bottom:12px; width:200px; height:112px; pointer-events:none; opacity:0.01; z-index:1; overflow:hidden;";
    box.appendChild(document.createElement("div"));
    document.body.appendChild(box);
    const playerVars = { autoplay: 0, controls: 0, listType: "playlist", list: track.playlistId };
    if (location.origin && location.origin !== "null") playerVars.origin = location.origin;
    let player = null;
    try {
      player = new window.YT.Player(box.firstChild, { width: "200", height: "112", playerVars });
      for (let i = 0; i < 40 && !this._ytLists[trackId]; i++) {
        await wait(250);
        const ids = (player.getPlaylist?.() || []).filter(id => /^[a-zA-Z0-9_-]+$/.test(id));
        if (ids.length) this._ytLists[trackId] = ids;
      }
    } catch (_) { }
    try { player?.destroy(); } catch (_) { }
    box.remove();
    if (!this._ytLists[trackId]) return false;
    this.saveYtLists();
    return true;
  },

  // guarda os vídeos da playlist que está tocando (a API só os informa depois de carregada)
  captureYtList() {
    const cur = this.getCurrentTrack();
    if (cur?.kind !== "yt-playlist" || this.ytPlayer?.getPlayerState?.() !== 1) return;
    const ids = (this.ytPlayer.getPlaylist?.() || []).filter(id => /^[a-zA-Z0-9_-]+$/.test(id));
    if (!ids.length) return;
    const old = this._ytLists[cur.track_id];
    // o modo aleatório só muda a ordem: mantém a ordem já mostrada
    if (old && old.length === ids.length && ids.every(id => old.includes(id))) return;
    this._ytLists[cur.track_id] = ids;
    this.saveYtLists();
    window.MusicFiles?.sync();
    if (this.isOpen && this.expandedTrackId === cur.track_id) {
      this.renderPopover();
      this.loadStripTitles(cur.track_id);
    }
  },

  tileClick(trackId) {
    const track = this.tracks.find(t => t.track_id === trackId);
    if (track?.kind !== "yt-playlist") return this.playTrack(trackId);
    // playlist: espera um instante para distinguir o duplo clique
    if (this._tileTimer && this._tileTimerId === trackId) {
      clearTimeout(this._tileTimer);
      this._tileTimer = null;
      return this.toggleStrip(trackId);
    }
    clearTimeout(this._tileTimer);
    this._tileTimerId = trackId;
    this._tileTimer = setTimeout(() => {
      this._tileTimer = null;
      // já está tocando: um clique não recomeça a playlist
      if (this.currentTrackId === trackId && this.isPlaying) return;
      this.playTrack(trackId);
    }, 300);
  },

  async toggleStrip(trackId) {
    this.expandedTrackId = this.expandedTrackId === trackId ? null : trackId;
    this._stripScroll = 0;
    this.renderPopover();
    if (!this.expandedTrackId) return;
    document.getElementById("music-strip-wrap")?.scrollIntoView({ block: "nearest" });
    if (this._ytLists[trackId]) this.loadStripTitles(trackId);
    else if (this.currentTrackId === trackId && this.isPlaying) this.captureYtList();
    else await this.playTrack(trackId); // só dá para listar os vídeos com a playlist carregada
  },

  async loadStripTitles(trackId) {
    const pending = (this._ytLists[trackId] || []).filter(id => this._ytTitles[id] === undefined);
    pending.forEach(id => { this._ytTitles[id] = ""; });
    for (let i = 0; i < pending.length; i += 5) {
      await Promise.all(pending.slice(i, i + 5).map(async id => {
        const title = await this.fetchYouTubeOEmbedTitle(`https://www.youtube.com/watch?v=${id}`);
        if (!title) return;
        this._ytTitles[id] = title;
        window.MusicFiles?.setItemTitle(id, title);
        const item = document.querySelector(`#music-strip [data-video-id="${id}"]`);
        if (item) {
          item.title = title;
          item.querySelector("span.music-tile-name").textContent = title;
        }
      }));
    }
    if (pending.length) this.saveYtLists();
  },

  async playFromStrip(trackId, videoId) {
    const loaded = () => this.currentTrackId === trackId && this.ytReady ? (this.ytPlayer?.getPlaylist?.() || []).indexOf(videoId) : -1;
    let index = loaded();
    if (index < 0) {
      await this.playTrack(trackId);
      for (let i = 0; i < 40 && index < 0 && this.currentTrackId === trackId; i++) {
        await new Promise(resolve => setTimeout(resolve, 200));
        index = loaded();
      }
    }
    if (index < 0) return showToast("Não foi possível abrir este vídeo da playlist.", "error");
    this._ytShuffledState = null;
    this.ytPlayer.playVideoAt(index);
  },

  renderStrip() {
    const track = this.tracks.find(t => t.track_id === this.expandedTrackId);
    if (track?.kind !== "yt-playlist") return "";
    const ids = this._ytLists[track.track_id];
    const playing = this.currentTrackId === track.track_id ? this._ytLive?.videoId : null;
    const id = escapeHtml(track.track_id);
    return `
      <div id="music-strip-wrap" class="music-strip-wrap">
        <div class="music-strip-head">
          <span>${escapeHtml(track.name)}${ids ? ` (${ids.length} vídeos)` : ""}</span>
          <button type="button" onclick="MusicPlayer.toggleStrip('${id}')" aria-label="Fechar lista de vídeos">✕</button>
        </div>
        ${ids ? `<div id="music-strip" class="music-strip">${ids.map((v, i) => `
          <button type="button" class="music-strip-item${v === playing ? " is-active" : ""}" data-video-id="${v}" title="${escapeHtml(this._ytTitles[v] || "")}" onclick="MusicPlayer.playFromStrip('${id}', '${v}')">
            <span class="music-tile-art"><img src="https://i.ytimg.com/vi/${v}/mqdefault.jpg" alt="" draggable="false" loading="lazy" onerror="this.remove()" /><i>${i + 1}</i></span>
            <span class="music-tile-name">${escapeHtml(this._ytTitles[v] || `Vídeo ${i + 1}`)}</span>
          </button>`).join("")}</div>`
          : `<div class="music-strip-loading">Carregando vídeos…</div>`}
      </div>`;
  },

  // a fileira rola com o dedo (nativo), com a roda do mouse ou arrastando
  bindStripScroll() {
    let drag = null;
    let swallow = false;
    document.addEventListener("wheel", (e) => {
      const strip = e.target.closest?.("#music-strip");
      if (!strip || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      strip.scrollLeft += e.deltaY;
    }, { passive: false });
    document.addEventListener("scroll", (e) => {
      if (e.target.id === "music-strip") this._stripScroll = e.target.scrollLeft;
    }, true);
    document.addEventListener("pointerdown", (e) => {
      const strip = e.pointerType === "mouse" && e.button === 0 && e.target.closest?.("#music-strip");
      drag = strip ? { strip, x: e.clientX, left: strip.scrollLeft, moved: false } : null;
    });
    document.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (Math.abs(e.clientX - drag.x) > 6) drag.moved = true;
      if (drag.moved) drag.strip.scrollLeft = drag.left - (e.clientX - drag.x);
    });
    document.addEventListener("pointerup", () => {
      if (drag?.moved) {
        swallow = true;
        setTimeout(() => { swallow = false; }, 50);
      }
      drag = null;
    });
    document.addEventListener("click", (e) => {
      if (swallow && e.target.closest?.("#music-strip")) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }
});
