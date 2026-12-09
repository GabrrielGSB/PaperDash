/* =========================================================================
   12. PLAYER DE MÚSICA LOCAL (INDEXEDDB + MINI-PLAYER NO CABEÇALHO)
========================================================================= */
const MusicPlayer = {
  PREFS_KEY: "paperdash-music-prefs",
  audio: null,
  tracks: [],
  objectUrlMap: new Map(),
  currentTrackId: null,
  isPlaying: false,
  isOpen: false,
  volume: 0.8,
  muted: false,
  loopMode: "all", // "all" | "one" | "off"
  shuffle: false,
  _eventsBound: false,

  async init() {
    this.loadPrefs();
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = "metadata";
      this.audio.volume = this.volume;
      this.audio.muted = this.muted;

      this.audio.addEventListener("timeupdate", () => this.updateProgressUI());
      this.audio.addEventListener("loadedmetadata", () => this.updateProgressUI());
      this.audio.addEventListener("play", () => {
        this.isPlaying = true;
        this.syncHeaderButton();
        if (this.isOpen) this.renderPopover();
      });
      this.audio.addEventListener("pause", () => {
        this.isPlaying = false;
        this.syncHeaderButton();
        if (this.isOpen) this.renderPopover();
      });
      this.audio.addEventListener("ended", () => this.handleTrackEnded());
      this.audio.addEventListener("error", () => {
        this.isPlaying = false;
        this.syncHeaderButton();
        showToast("Não foi possível reproduzir esta faixa de áudio.", "error");
      });
    }

    this.bindGlobalEventsOnce();

    if (typeof DB !== "undefined" && DB.available) {
      try {
        const records = await DB.getAllAudioTracks();
        this.tracks = (Array.isArray(records) ? records : [])
          .sort((a, b) => String(a.added_at || "").localeCompare(String(b.added_at || "")))
          .map(r => ({
            track_id: r.track_id,
            name: r.name,
            mime: r.mime || "audio/mpeg",
            size: r.size || 0,
            added_at: r.added_at || ""
          }));
        if (this.currentTrackId && !this.tracks.some(t => t.track_id === this.currentTrackId)) {
          this.currentTrackId = this.tracks[0]?.track_id || null;
        } else if (!this.currentTrackId && this.tracks.length) {
          this.currentTrackId = this.tracks[0].track_id;
        }
      } catch (err) {
        console.warn("Aviso ao carregar faixas de áudio:", err);
      }
    }

    this.syncHeaderButton();
  },

  loadPrefs() {
    try {
      const raw = localStorage.getItem(this.PREFS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.volume === "number" && p.volume >= 0 && p.volume <= 1) this.volume = p.volume;
      if (typeof p.muted === "boolean") this.muted = p.muted;
      if (["all", "one", "off"].includes(p.loopMode)) this.loopMode = p.loopMode;
      if (typeof p.shuffle === "boolean") this.shuffle = p.shuffle;
      if (typeof p.currentTrackId === "string") this.currentTrackId = p.currentTrackId;
    } catch (e) { }
  },

  savePrefs() {
    try {
      localStorage.setItem(this.PREFS_KEY, JSON.stringify({
        volume: this.volume,
        muted: this.muted,
        loopMode: this.loopMode,
        shuffle: this.shuffle,
        currentTrackId: this.currentTrackId
      }));
    } catch (e) { }
  },

  bindGlobalEventsOnce() {
    if (this._eventsBound) return;
    this._eventsBound = true;

    document.addEventListener("pointerdown", (e) => {
      if (!this.isOpen) return;
      if (!e.target.closest("#music-player-popover") && !e.target.closest("#header-music-btn")) {
        this.closePopover();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) {
        this.closePopover();
      }
    });
  },

  syncHeaderButton() {
    const btn = document.getElementById("header-music-btn");
    if (!btn) return;
    btn.dataset.playing = this.isPlaying ? "true" : "false";
    btn.dataset.active = this.isOpen ? "true" : "false";
    const cur = this.getCurrentTrack();
    btn.title = this.isPlaying && cur
      ? `Tocando: ${cur.name}`
      : "Player de Música";
  },

  togglePopover() {
    if (this.isOpen) this.closePopover();
    else this.openPopover();
  },

  openPopover() {
    const pop = document.getElementById("music-player-popover");
    if (!pop) return;
    this.isOpen = true;
    pop.classList.remove("hidden");
    this.syncHeaderButton();
    this.renderPopover();
  },

  closePopover() {
    const pop = document.getElementById("music-player-popover");
    this.isOpen = false;
    if (pop) pop.classList.add("hidden");
    this.syncHeaderButton();
  },

  getCurrentTrack() {
    return this.tracks.find(t => t.track_id === this.currentTrackId) || null;
  },

  formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? "0" : ""}${r}`;
  },

  stripExtension(name) {
    return String(name || "Faixa sem nome").replace(/\.[^.]+$/, "");
  },

  triggerAddFiles() {
    const inp = document.getElementById("music-file-input");
    if (!inp) return;
    inp.value = "";
    inp.click();
  },

  async handleFileInput(event) {
    const files = Array.from(event?.target?.files || []);
    if (!files.length) return;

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
        name: record.name,
        mime: record.mime,
        size: record.size,
        added_at: record.added_at
      });
      if (!firstAddedId) firstAddedId = trackId;
      addedCount++;
    }

    if (event?.target) event.target.value = "";

    if (!addedCount) {
      showToast("Nenhum arquivo de áudio válido selecionado.", "info");
      return;
    }

    if ((wasEmpty || !this.currentTrackId) && firstAddedId) {
      await this.playTrack(firstAddedId);
    } else if (this.isOpen) {
      this.renderPopover();
    }
    showToast(`${addedCount} faixa(s) adicionada(s) ao player.`, "success");
  },

  async getTrackUrl(trackId) {
    if (this.objectUrlMap.has(trackId)) {
      return this.objectUrlMap.get(trackId);
    }
    if (typeof DB !== "undefined" && DB.available) {
      const rec = await DB.getAudioTrack(trackId);
      if (rec?.blob) {
        const url = URL.createObjectURL(rec.blob);
        this.objectUrlMap.set(trackId, url);
        return url;
      }
    }
    return null;
  },

  async playTrack(trackId) {
    if (!this.audio || !trackId) return;
    const track = this.tracks.find(t => t.track_id === trackId);
    if (!track) return;

    this.currentTrackId = trackId;
    this.savePrefs();

    const url = await this.getTrackUrl(trackId);
    if (!url) {
      showToast("Áudio não encontrado no armazenamento local.", "error");
      return;
    }

    if (this.audio.src !== url) {
      this.audio.src = url;
    }
    try {
      await this.audio.play();
    } catch (err) {
      console.warn("Reprodução bloqueada ou interrompida:", err);
    }
    this.syncHeaderButton();
    if (this.isOpen) this.renderPopover();
  },

  async togglePlayPause() {
    if (!this.audio) return;
    if (!this.tracks.length) {
      this.triggerAddFiles();
      return;
    }
    if (!this.currentTrackId) {
      await this.playTrack(this.tracks[0].track_id);
      return;
    }
    if (!this.audio.src) {
      await this.playTrack(this.currentTrackId);
      return;
    }
    if (this.audio.paused) {
      try {
        await this.audio.play();
      } catch (err) {
        console.warn("Erro ao retomar áudio:", err);
      }
    } else {
      this.audio.pause();
    }
  },

  async prevTrack() {
    if (!this.tracks.length) return;
    if (this.audio && this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    const idx = this.tracks.findIndex(t => t.track_id === this.currentTrackId);
    const prevIdx = idx <= 0 ? this.tracks.length - 1 : idx - 1;
    await this.playTrack(this.tracks[prevIdx].track_id);
  },

  async nextTrack(fromEnded = false) {
    if (!this.tracks.length) return;
    if (this.shuffle && this.tracks.length > 1) {
      const candidates = this.tracks.filter(t => t.track_id !== this.currentTrackId);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) await this.playTrack(pick.track_id);
      return;
    }
    const idx = this.tracks.findIndex(t => t.track_id === this.currentTrackId);
    if (idx === this.tracks.length - 1) {
      if (fromEnded && this.loopMode === "off") {
        this.isPlaying = false;
        this.syncHeaderButton();
        if (this.isOpen) this.renderPopover();
        return;
      }
      await this.playTrack(this.tracks[0].track_id);
    } else {
      await this.playTrack(this.tracks[idx + 1].track_id);
    }
  },

  async handleTrackEnded() {
    if (this.loopMode === "one" && this.audio) {
      this.audio.currentTime = 0;
      try { await this.audio.play(); } catch (e) { }
      return;
    }
    await this.nextTrack(true);
  },

  seekToPercent(pct) {
    if (!this.audio || !Number.isFinite(this.audio.duration) || this.audio.duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, Number(pct) / 100));
    this.audio.currentTime = ratio * this.audio.duration;
    this.updateProgressUI();
  },

  setVolume(val) {
    const v = Math.max(0, Math.min(1, Number(val)));
    this.volume = v;
    if (v > 0 && this.muted) this.muted = false;
    if (this.audio) {
      this.audio.volume = this.volume;
      this.audio.muted = this.muted;
    }
    this.savePrefs();
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.audio) this.audio.muted = this.muted;
    this.savePrefs();
    if (this.isOpen) this.renderPopover();
  },

  cycleLoopMode() {
    const order = ["all", "one", "off"];
    const next = order[(order.indexOf(this.loopMode) + 1) % order.length];
    this.loopMode = next;
    this.savePrefs();
    if (this.isOpen) this.renderPopover();
  },

  toggleShuffle() {
    this.shuffle = !this.shuffle;
    this.savePrefs();
    if (this.isOpen) this.renderPopover();
  },

  async removeTrack(trackId) {
    const wasCurrent = this.currentTrackId === trackId;
    const wasPlaying = this.isPlaying;
    const idx = this.tracks.findIndex(t => t.track_id === trackId);
    if (idx === -1) return;

    this.tracks.splice(idx, 1);
    const oldUrl = this.objectUrlMap.get(trackId);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      this.objectUrlMap.delete(trackId);
    }

    if (typeof DB !== "undefined" && DB.available) {
      try { await DB.deleteAudioTrack(trackId); } catch (e) { }
    }

    if (wasCurrent) {
      this.audio?.pause();
      if (this.audio) this.audio.removeAttribute("src");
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
  },

  updateProgressUI() {
    if (!this.isOpen || !this.audio) return;
    const seekEl = document.getElementById("music-seek-range");
    const curEl = document.getElementById("music-time-current");
    const durEl = document.getElementById("music-time-duration");
    const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const cur = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    if (seekEl) seekEl.value = String(pct);
    if (curEl) curEl.textContent = this.formatTime(cur);
    if (durEl) durEl.textContent = this.formatTime(dur);
  },

  renderPopover() {
    const pop = document.getElementById("music-player-popover");
    if (!pop) return;

    const cur = this.getCurrentTrack();
    const dur = (this.audio && Number.isFinite(this.audio.duration)) ? this.audio.duration : 0;
    const pos = (this.audio && Number.isFinite(this.audio.currentTime)) ? this.audio.currentTime : 0;
    const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;

    const loopLabel = this.loopMode === "one" ? "Repetir 1" : (this.loopMode === "all" ? "Repetir lista" : "Sem repetição");

    pop.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>Player de Música</span>
            ${this.isPlaying ? `<span class="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>` : ""}
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            ${cur ? escapeHtml(cur.name) : "Nenhuma faixa selecionada"}
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="MusicPlayer.triggerAddFiles()" title="Adicionar músicas"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Adicionar</span>
          </button>
          <button type="button" onclick="MusicPlayer.closePopover()" aria-label="Fechar"
            class="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <div class="p-3.5 space-y-3">
        <!-- Barra de progresso -->
        <div class="space-y-1">
          <input id="music-seek-range" type="range" min="0" max="100" step="0.2" value="${pct.toFixed(1)}"
            oninput="MusicPlayer.seekToPercent(this.value)"
            class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-brand-600" />
          <div class="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span id="music-time-current">${this.formatTime(pos)}</span>
            <span id="music-time-duration">${this.formatTime(dur)}</span>
          </div>
        </div>

        <!-- Controles principais -->
        <div class="flex items-center justify-between gap-2">
          <button type="button" onclick="MusicPlayer.toggleShuffle()" title="Ordem aleatória"
            class="p-2 rounded-xl text-xs transition ${this.shuffle ? "bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-300" : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
          </button>

          <div class="flex items-center gap-2">
            <button type="button" onclick="MusicPlayer.prevTrack()" title="Anterior"
              class="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </button>
            <button type="button" onclick="MusicPlayer.togglePlayPause()" title="${this.isPlaying ? "Pausar" : "Tocar"}"
              class="w-10 h-10 rounded-full bg-brand-600 hover:bg-brand-700 text-white shadow-md flex items-center justify-center transition active:scale-95">
              ${this.isPlaying ? `
                <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                </svg>
              ` : `
                <svg class="w-5 h-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              `}
            </button>
            <button type="button" onclick="MusicPlayer.nextTrack()" title="Próxima"
              class="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          <button type="button" onclick="MusicPlayer.cycleLoopMode()" title="${loopLabel}"
            class="relative p-2 rounded-xl text-xs transition ${this.loopMode !== "off" ? "bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-300" : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            ${this.loopMode === "one" ? `<span class="absolute -top-0.5 -right-0.5 text-[9px] font-bold bg-brand-600 text-white rounded-full w-3.5 h-3.5 flex items-center justify-center">1</span>` : ""}
          </button>
        </div>

        <!-- Volume -->
        <div class="flex items-center gap-2 px-1">
          <button type="button" onclick="MusicPlayer.toggleMute()" title="${this.muted ? "Ativar som" : "Silenciar"}"
            class="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition">
            ${this.muted || this.volume === 0 ? `
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15zM17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
              </svg>
            ` : `
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
            `}
          </button>
          <input type="range" min="0" max="1" step="0.02" value="${this.muted ? 0 : this.volume}"
            oninput="MusicPlayer.setVolume(this.value)"
            class="flex-1 h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-brand-600" />
        </div>

        <!-- Lista de faixas -->
        <div class="pt-1 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Playlist (${this.tracks.length})</span>
            ${this.tracks.length ? `<button type="button" onclick="MusicPlayer.clearAllTracks()" class="text-rose-600 hover:underline">Limpar</button>` : ""}
          </div>
          <div class="max-h-44 overflow-y-auto space-y-1 pr-0.5">
            ${this.tracks.length ? this.tracks.map(t => {
              const active = t.track_id === this.currentTrackId;
              return `
                <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition ${active
                  ? "bg-brand-50/80 dark:bg-brand-950/40 border-brand-300 dark:border-brand-800 text-brand-700 dark:text-brand-300 font-semibold"
                  : "bg-slate-50/70 dark:bg-slate-800/50 border-transparent hover:border-slate-200 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200"}">
                  <button type="button" onclick="MusicPlayer.playTrack('${escapeHtml(t.track_id)}')"
                    class="flex-1 min-w-0 text-left truncate">
                    ${active && this.isPlaying ? "▶ " : ""}${escapeHtml(t.name)}
                  </button>
                  <button type="button" onclick="MusicPlayer.removeTrack('${escapeHtml(t.track_id)}')" title="Remover faixa"
                    class="p-1 rounded-md text-slate-400 hover:text-rose-600 transition shrink-0">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              `;
            }).join("") : `
              <div class="py-5 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                Clique em <strong>+ Adicionar</strong> para escolher arquivos .mp3, .mpeg, .m4a, .wav ou .ogg do seu dispositivo.
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }
};
