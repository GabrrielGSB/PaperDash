/* As faixas da lista: adicionar arquivos, renomear, remover, a capa e a ordem. */
Object.assign(MusicPlayer, {
  async renameTrack(trackId, name) {
    const track = this.tracks.find(t => t.track_id === trackId);
    if (!track) return;
    track.name = name;
    track.renamed = true; // o título que ainda vier do YouTube não troca o escolhido
    try {
      const record = typeof DB !== "undefined" && DB.available ? await DB.getAudioTrack(trackId) : null;
      if (record) await DB.saveAudioTrack({ ...record, name });
    } catch (e) {
      showToast("Não foi possível guardar o novo nome.", "error");
    }
    this.syncHeaderButton();
    if (this.isOpen) this.renderPopover();
  },

  renderTrackTile(t) {
    const active = t.track_id === this.currentTrackId;
    const url = this.coverUrl(t);
    const id = escapeHtml(t.track_id);
    const badge = this.isYouTubeTrack(t) ? (t.kind === "yt-playlist" ? "YT Lista" : "YT") : "";
    return `
      <div class="music-tile${active ? " is-active" : ""}" data-track-id="${id}">
        <button type="button" class="music-tile-play" onclick="MusicPlayer.tileClick('${id}')" title="${escapeHtml(t.name)}${t.kind === "yt-playlist" ? " (duplo clique: ver os vídeos)" : ""}">
          <span class="music-tile-art">
            <svg fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
            ${url ? `<img src="${url}" alt="" draggable="false" loading="lazy" onerror="this.remove()" />` : ""}
            ${badge ? `<i>${badge}</i>` : ""}
          </span>
          <span class="music-tile-name">${active && this.isPlaying ? "▶ " : ""}${escapeHtml(t.name)}</span>
        </button>
        <button type="button" class="music-tile-remove" onclick="MusicPlayer.removeTrack('${id}')" title="Remover faixa" aria-label="Remover faixa">✕</button>
      </div>`;
  },

  ORDER_KEY: "paperdash-musica-order",

  applySavedOrder() {
    let order = [];
    try { order = JSON.parse(localStorage.getItem(this.ORDER_KEY) || "[]"); } catch (e) { }
    if (!Array.isArray(order) || !order.length) return;
    // faixas novas (fora da ordem salva) continuam no fim, na ordem em que foram adicionadas
    const pos = t => { const i = order.indexOf(t.track_id); return i === -1 ? order.length : i; };
    this.tracks.sort((a, b) => pos(a) - pos(b));
  },

  reorderTracks(ids) {
    if (ids.length !== this.tracks.length) return;
    this.tracks.sort((a, b) => ids.indexOf(a.track_id) - ids.indexOf(b.track_id));
    try { localStorage.setItem(this.ORDER_KEY, JSON.stringify(ids)); } catch (e) { }
  },

  // Arrastar para reordenar: com o mouse basta mover; no toque, segure um instante antes.
  bindTileDrag() {
    let st = null;
    let swallowClick = false;
    const begin = () => {
      st.active = true;
      st.tile.classList.add("is-dragging");
    };
    const finish = (save) => {
      if (!st) return;
      clearTimeout(st.timer);
      const { tile, active } = st;
      st = null;
      if (!active) return;
      tile.classList.remove("is-dragging");
      swallowClick = true;
      setTimeout(() => { swallowClick = false; }, 50);
      if (save && tile.isConnected) {
        this.reorderTracks(Array.from(tile.parentElement.children, el => el.dataset.trackId));
      }
      if (this.isOpen) this.renderPopover();
    };
    document.addEventListener("pointerdown", (e) => {
      finish(false);
      const tile = e.button === 0 && e.target.closest?.(".music-tile");
      if (!tile || e.target.closest(".music-tile-remove")) return;
      st = { tile, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", active: false, timer: 0 };
      if (st.touch) st.timer = setTimeout(begin, 350);
    });
    document.addEventListener("pointermove", (e) => {
      if (!st) return;
      if (!st.active) {
        if (Math.hypot(e.clientX - st.x, e.clientY - st.y) <= 6) return;
        if (st.touch) return finish(false); // é rolagem da lista
        begin();
      }
      const grid = st.tile.parentElement;
      if (!grid) return finish(false);
      const box = grid.getBoundingClientRect();
      if (e.clientY < box.top + 24) grid.scrollTop -= 10;
      else if (e.clientY > box.bottom - 24) grid.scrollTop += 10;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(".music-tile");
      if (!over || over === st.tile || over.parentElement !== grid) return;
      const after = st.tile.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING;
      grid.insertBefore(st.tile, after ? over.nextSibling : over);
    });
    document.addEventListener("pointerup", () => finish(true));
    document.addEventListener("pointercancel", () => finish(false));
    document.addEventListener("touchmove", (e) => { if (st?.active) e.preventDefault(); }, { passive: false });
    document.addEventListener("contextmenu", (e) => { if (st?.touch && e.target.closest?.(".music-tile")) e.preventDefault(); });
    document.addEventListener("click", (e) => {
      if (swallowClick && e.target.closest?.(".music-tile")) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  },

  coverUrl(track) {
    if (!track || !this.isYouTubeTrack(track)) return "";
    const live = this._ytLive?.trackId === track.track_id ? this._ytLive.videoId : null;
    const id = String(live || track.videoId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : "";
  },

  updateCover() {
    const playing = this.expandedTrackId === this.currentTrackId ? this._ytLive?.videoId : null;
    document.querySelectorAll("#music-strip .music-strip-item").forEach(el => el.classList.toggle("is-active", el.dataset.videoId === playing));
    const img = document.getElementById("music-cover");
    const url = this.coverUrl(this.getCurrentTrack());
    if (!img || !url || img.getAttribute("src") === url) return;
    img.classList.remove("hidden");
    img.src = url;
  },

  triggerAddFiles() {
    const inp = document.getElementById("music-file-input");
    if (!inp) return;
    inp.value = "";
    inp.click();
  },

  async handleFileInput(event) {
    const files = Array.from(event?.target?.files || []);
    if (event?.target) event.target.value = "";
    if (files.length) await this.addFiles(files);
  },

  async addFiles(files, folderId = null) {
    const wasEmpty = this.tracks.length === 0;
    let addedCount = 0;
    let firstAddedId = null;

    for (const file of files) {
      if (!file.type.startsWith("audio/") && !/\.(mp3|mpeg|mpg|wav|ogg|m4a|flac|aac|webm)$/i.test(file.name)) {
        continue;
      }
      const trackId = `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const record = {
        track_id: trackId,
        name: this.stripExtension(file.name),
        mime: (file.type && file.type.startsWith("audio/")) ? file.type : "audio/mpeg",
        size: file.size || 0,
        blob: file,
        added_at: new Date().toISOString()
      };

      if (typeof DB !== "undefined" && DB.available) {
        try {
          await DB.saveAudioTrack(record);
        } catch (err) {
          console.warn("Erro ao salvar faixa no IndexedDB:", err);
        }
      }

      const url = URL.createObjectURL(file);
      this.objectUrlMap.set(trackId, url);
      this.tracks.push({
        track_id: record.track_id,
        kind: "local",
        name: record.name,
        mime: record.mime,
        size: record.size,
        added_at: record.added_at
      });
      if (folderId) window.MusicFiles?.place(trackId, folderId);
      if (!firstAddedId) firstAddedId = trackId;
      addedCount++;
    }

    if (this.shuffle && addedCount) {
      this.rebuildShuffledTracks(true);
    }

    if (!addedCount) {
      showToast("Nenhum arquivo de áudio válido selecionado.", "info");
      return;
    }

    if ((wasEmpty || !this.currentTrackId) && firstAddedId) {
      await this.playTrack(firstAddedId);
    } else if (this.isOpen) {
      this.renderPopover();
    }
    window.MusicFiles?.sync();
    showToast(`${addedCount} faixa(s) adicionada(s) ao player.`, "success");
  },

  async removeTrack(trackId) {
    const wasCurrent = this.currentTrackId === trackId;
    const wasPlaying = this.isPlaying;
    const idx = this.tracks.findIndex(t => t.track_id === trackId);
    if (idx === -1) return;

    const removed = this.tracks[idx];
    this.tracks.splice(idx, 1);
    const oldUrl = this.objectUrlMap.get(trackId);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      this.objectUrlMap.delete(trackId);
    }

    if (typeof DB !== "undefined" && DB.available) {
      try { await DB.deleteAudioTrack(trackId); } catch (e) { }
    }
    if (this.shuffle) {
      this.rebuildShuffledTracks(true);
    }
    if (this._ytShuffledState?.trackId === trackId) {
      this._ytShuffledState = null;
    }

    if (wasCurrent) {
      if (this.isYouTubeTrack(removed) && this.ytPlayer && this.ytReady) {
        try { this.ytPlayer.stopVideo(); } catch (_) { }
        this.stopYtPoll();
        this._ytLiveTitle = "";
        this._ytQueueInfo = "";
      } else {
        this.audio?.pause();
        if (this.audio) this.audio.removeAttribute("src");
      }
      this.isPlaying = false;
      const next = this.tracks[idx] || this.tracks[0] || null;
      this.currentTrackId = next ? next.track_id : null;
      this.savePrefs();
      if (next && wasPlaying) {
        await this.playTrack(next.track_id);
        return;
      }
    }

    this.syncHeaderButton();
    if (this.isOpen) this.renderPopover();
  },

  async clearAllTracks() {
    if (!this.tracks.length) return;
    this.audio?.pause();
    if (this.audio) this.audio.removeAttribute("src");
    if (this.ytPlayer && this.ytReady) {
      try { this.ytPlayer.stopVideo(); } catch (_) { }
    }
    this.stopYtPoll();
    this._ytLiveTitle = "";
    this._ytQueueInfo = "";
    this._shuffledTrackIds = [];
    this._ytShuffledState = null;
    this.isPlaying = false;
    this.currentTrackId = null;

    for (const url of this.objectUrlMap.values()) {
      URL.revokeObjectURL(url);
    }
    this.objectUrlMap.clear();

    if (typeof DB !== "undefined" && DB.available) {
      for (const t of this.tracks) {
        try { await DB.deleteAudioTrack(t.track_id); } catch (e) { }
      }
    }
    this.tracks = [];
    this.savePrefs();
    this.syncHeaderButton();
    if (this.isOpen) this.renderPopover();
    showToast("Playlist limpa.", "info");
  }
});
