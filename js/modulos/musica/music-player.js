/* =========================================================================
   12. PLAYER DE MÚSICA (ARQUIVOS LOCAIS + YOUTUBE VÍDEO/PLAYLIST)
========================================================================= */
/* Aqui ficam o estado, as preferências e a reprodução. Os outros arquivos music-*.js acrescentam o resto ao mesmo objeto, por assunto,
   na ordem do index.html; music-files.js é a janela de arquivos, à parte. */
const MusicPlayer = {
  PREFS_KEY: "paperdash-musica-prefs",
  audio: null,
  ytPlayer: null,
  ytReady: false,
  _ytApiPromise: null,
  _ytPollTimer: null,
  _pendingYtTrack: null,
  _shuffledTrackIds: [],
  _ytShuffledState: null,
  _ytLiveTitle: "",
  _ytLists: {},
  _ytTitles: {},
  expandedTrackId: null,
  _ytQueueInfo: "",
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
    this.loadYtLists();

    if (typeof DB !== "undefined" && DB.available) {
      try {
        const records = await DB.getAllAudioTracks();
        this.tracks = (Array.isArray(records) ? records : [])
          .sort((a, b) => String(a.added_at || "").localeCompare(String(b.added_at || "")))
          .map(r => ({
            track_id: r.track_id,
            kind: r.kind || "local",
            name: r.name,
            mime: r.mime || "audio/mpeg",
            size: r.size || 0,
            videoId: r.videoId || null,
            playlistId: r.playlistId || null,
            url: r.url || null,
            added_at: r.added_at || ""
          }));
        this.applySavedOrder();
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
    if (this.shuffle && this.tracks.length) {
      this.rebuildShuffledTracks(true);
    }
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
    this.bindTileDrag();
    this.bindStripScroll();
    this.bindVolumeWheel();
    this.bindHeaderRightClick();
    this.bindPaste();

    document.addEventListener("pointerdown", (e) => {
      if (!this.isOpen) return;
      if (!e.target.closest("#music-player-popover, #header-music-btn, #music-files-win, #confirm-modal")) {
        this.closePopover();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) {
        this.closePopover();
      }
    });
  },

  animationsEnabled() {
    try {
      return localStorage.getItem("paperdash-musica-animations") !== "0";
    } catch (e) {
      return true;
    }
  },

  // só troca classes e atributos: redesenhar o player fecharia a janela no clique
  toggleSettings() {
    this.settingsOpen = !this.settingsOpen;
    document.getElementById("music-settings-panel")?.classList.toggle("hidden", !this.settingsOpen);
    document.getElementById("music-settings-btn")?.setAttribute("aria-expanded", String(this.settingsOpen));
  },

  toggleAnimations() {
    const next = !this.animationsEnabled();
    try {
      localStorage.setItem("paperdash-musica-animations", next ? "1" : "0");
    } catch (e) { }
    document.getElementById("music-anim-switch")?.setAttribute("aria-checked", String(next));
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
    if (!trackId) return;
    const track = this.tracks.find(t => t.track_id === trackId);
    if (!track) return;

    this.currentTrackId = trackId;
    this.savePrefs();

    if (this.isYouTubeTrack(track)) {
      if (this.audio && !this.audio.paused) this.audio.pause();
      await this.loadAndPlayYouTubeTrack(track);
      this.syncHeaderButton();
      if (this.isOpen) this.renderPopover();
      return;
    }

    this._ytLiveTitle = "";
    this._ytQueueInfo = "";
    this._shuffledTrackIds = [];
    this._ytShuffledState = null;
    this.stopYtPoll();
    if (this.ytPlayer && this.ytReady) {
      try { this.ytPlayer.pauseVideo(); } catch (_) { }
    }

    if (!this.audio) return;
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
    if (!this.tracks.length) {
      this.triggerAddFiles();
      return;
    }
    if (!this.currentTrackId) {
      await this.playTrack(this.tracks[0].track_id);
      return;
    }
    const cur = this.getCurrentTrack();
    if (this.isYouTubeTrack(cur)) {
      if (!this.ytPlayer || !this.ytReady) {
        await this.playTrack(cur.track_id);
        return;
      }
      try {
        const st = this.ytPlayer.getPlayerState?.();
        if (st === window.YT?.PlayerState?.PLAYING) {
          this.ytPlayer.pauseVideo();
        } else {
          this.ytPlayer.playVideo();
        }
      } catch (_) {
        await this.playTrack(cur.track_id);
      }
      return;
    }
    if (!this.audio) return;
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

  shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  },

  rebuildShuffledTracks(keepCurrentFirst = true) {
    const ids = this.tracks.map(t => t.track_id);
    if (keepCurrentFirst && this.currentTrackId && ids.includes(this.currentTrackId)) {
      const rest = ids.filter(id => id !== this.currentTrackId);
      this.shuffleArray(rest);
      this._shuffledTrackIds = [this.currentTrackId, ...rest];
    } else {
      this._shuffledTrackIds = this.shuffleArray(ids);
    }
  },

  rebuildYtPlaylistShuffle(trackId, length, currentIndex = 0) {
    if (!trackId || !length || length < 1) {
      this._ytShuffledState = null;
      return;
    }
    const indices = [];
    for (let i = 0; i < length; i++) {
      if (i !== currentIndex) indices.push(i);
    }
    this.shuffleArray(indices);
    const order = (currentIndex >= 0 && currentIndex < length)
      ? [currentIndex, ...indices]
      : this.shuffleArray(Array.from({ length }, (_, i) => i));
    this._ytShuffledState = { trackId, order, pos: 0 };
  },

  async prevTrack() {
    if (!this.tracks.length) return;
    const cur = this.getCurrentTrack();
    if (this.isYouTubeTrack(cur) && this.ytPlayer && this.ytReady) {
      try {
        const curTime = this.ytPlayer.getCurrentTime?.() || 0;
        if (curTime > 3) {
          this.ytPlayer.seekTo(0, true);
          return;
        }
        if (cur.kind === "yt-playlist") {
          if (this.shuffle && this._ytShuffledState?.trackId === cur.track_id) {
            if (this._ytShuffledState.pos > 0) {
              this._ytShuffledState.pos--;
              const targetIdx = this._ytShuffledState.order[this._ytShuffledState.pos];
              this.ytPlayer.playVideoAt(targetIdx);
              return;
            }
          } else {
            const plIdx = this.ytPlayer.getPlaylistIndex?.() ?? -1;
            if (plIdx > 0) {
              this.ytPlayer.previousVideo();
              return;
            }
          }
        }
      } catch (_) { }
    } else if (this.audio && this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    const orderIds = (this.shuffle && this._shuffledTrackIds.length === this.tracks.length)
      ? this._shuffledTrackIds
      : this.tracks.map(t => t.track_id);
    const idx = orderIds.indexOf(this.currentTrackId);
    const prevIdx = idx <= 0 ? orderIds.length - 1 : idx - 1;
    await this.playTrack(orderIds[prevIdx]);
  },

  async nextTrack(fromEnded = false) {
    if (!this.tracks.length) return;
    const cur = this.getCurrentTrack();
    if (!fromEnded && cur?.kind === "yt-playlist" && this.ytPlayer && this.ytReady) {
      try {
        const pl = this.ytPlayer.getPlaylist?.();
        const plIdx = this.ytPlayer.getPlaylistIndex?.() ?? -1;
        if (this.shuffle && Array.isArray(pl) && pl.length > 1) {
          if (!this._ytShuffledState || this._ytShuffledState.trackId !== cur.track_id || this._ytShuffledState.order.length !== pl.length) {
            this.rebuildYtPlaylistShuffle(cur.track_id, pl.length, plIdx >= 0 ? plIdx : 0);
          }
          const st = this._ytShuffledState;
          if (st.pos < st.order.length - 1) {
            st.pos++;
            this.ytPlayer.playVideoAt(st.order[st.pos]);
            return;
          }
          if (this.tracks.length === 1 && this.loopMode === "all") {
            const curYtIdx = st.order[st.pos];
            this.rebuildYtPlaylistShuffle(cur.track_id, pl.length, -1);
            if (this._ytShuffledState.order[0] === curYtIdx && pl.length > 1) {
              this._ytShuffledState.order.push(this._ytShuffledState.order.shift());
            }
            this.ytPlayer.playVideoAt(this._ytShuffledState.order[0]);
            return;
          }
        } else if (Array.isArray(pl) && plIdx >= 0 && plIdx < pl.length - 1) {
          this.ytPlayer.nextVideo();
          return;
        }
      } catch (_) { }
    }

    const orderIds = (this.shuffle && this._shuffledTrackIds.length === this.tracks.length)
      ? this._shuffledTrackIds
      : this.tracks.map(t => t.track_id);
    const idx = orderIds.indexOf(this.currentTrackId);
    if (idx === orderIds.length - 1 || idx === -1) {
      if (fromEnded && this.loopMode === "off") {
        this.isPlaying = false;
        this.syncHeaderButton();
        if (this.isOpen) this.renderPopover();
        return;
      }
      if (this.shuffle && orderIds.length > 1) {
        this.rebuildShuffledTracks(false);
        if (this._shuffledTrackIds[0] === this.currentTrackId) {
          this._shuffledTrackIds.push(this._shuffledTrackIds.shift());
        }
        await this.playTrack(this._shuffledTrackIds[0]);
        return;
      }
      await this.playTrack(orderIds[0]);
    } else {
      await this.playTrack(orderIds[idx + 1]);
    }
  },

  async handleTrackEnded() {
    const cur = this.getCurrentTrack();
    if (this.loopMode === "one") {
      if (this.isYouTubeTrack(cur) && this.ytPlayer && this.ytReady) {
        try {
          this.ytPlayer.seekTo(0, true);
          this.ytPlayer.playVideo();
        } catch (_) { }
        return;
      }
      if (this.audio) {
        this.audio.currentTime = 0;
        try { await this.audio.play(); } catch (e) { }
        return;
      }
    }
    await this.nextTrack(true);
  },

  seekToPercent(pct) {
    const cur = this.getCurrentTrack();
    const ratio = Math.max(0, Math.min(1, Number(pct) / 100));
    if (this.isYouTubeTrack(cur) && this.ytPlayer && this.ytReady) {
      try {
        const dur = this.ytPlayer.getDuration?.() || 0;
        if (dur > 0) this.ytPlayer.seekTo(ratio * dur, true);
      } catch (_) { }
      this.updateProgressUI();
      return;
    }
    if (!this.audio || !Number.isFinite(this.audio.duration) || this.audio.duration <= 0) return;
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
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
        if (this.muted || this.volume === 0) this.ytPlayer.mute();
        else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(this.volume * 100));
        }
      } catch (_) { }
    }
    this.savePrefs();
    this.updateVolumeRing();
  },

  toggleMute() {
    // no 0% o botão de som volta para um volume audível
    if (this.volume === 0) {
      this.muted = false;
      this.setVolume(0.5);
      if (this.isOpen) this.renderPopover();
      return;
    }
    this.muted = !this.muted;
    if (this.audio) this.audio.muted = this.muted;
    if (this.ytPlayer && this.ytReady) {
      try {
        if (this.muted || this.volume === 0) this.ytPlayer.mute();
        else this.ytPlayer.unMute();
      } catch (_) { }
    }
    this.savePrefs();
    this.updateVolumeRing();
    if (this.isOpen) this.renderPopover();
  },

  cycleLoopMode() {
    const order = ["all", "one", "off"];
    const next = order[(order.indexOf(this.loopMode) + 1) % order.length];
    this.loopMode = next;
    if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.setLoop === "function") {
      try { this.ytPlayer.setLoop(next === "all"); } catch (_) { }
    }
    this.savePrefs();
    if (this.isOpen) this.renderPopover();
  },

  toggleShuffle() {
    this.shuffle = !this.shuffle;
    if (this.shuffle) {
      this.rebuildShuffledTracks(true);
      const cur = this.getCurrentTrack();
      if (cur?.kind === "yt-playlist" && this.ytPlayer && this.ytReady) {
        try {
          const pl = this.ytPlayer.getPlaylist?.();
          const idx = this.ytPlayer.getPlaylistIndex?.() ?? 0;
          if (Array.isArray(pl) && pl.length > 1) {
            this.rebuildYtPlaylistShuffle(cur.track_id, pl.length, idx >= 0 ? idx : 0);
          }
        } catch (_) { }
      }
    } else {
      this._shuffledTrackIds = [];
      this._ytShuffledState = null;
      if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.setShuffle === "function") {
        try { this.ytPlayer.setShuffle(false); } catch (_) { }
      }
    }
    this.savePrefs();
    if (this.isOpen) this.renderPopover();
  }
};
