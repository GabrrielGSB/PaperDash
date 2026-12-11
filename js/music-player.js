/* =========================================================================
   12. PLAYER DE MÚSICA (ARQUIVOS LOCAIS + YOUTUBE VÍDEO/PLAYLIST)
========================================================================= */
const MusicPlayer = {
  PREFS_KEY: "paperdash-music-prefs",
  audio: null,
  ytPlayer: null,
  ytReady: false,
  _ytApiPromise: null,
  _ytPollTimer: null,
  _pendingYtTrack: null,
  _shuffledTrackIds: [],
  _ytShuffledState: null,
  _ytLiveTitle: "",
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
    const displayName = (cur && this.isYouTubeTrack(cur) && this._ytLiveTitle) ? this._ytLiveTitle : cur?.name;
    btn.title = this.isPlaying && displayName
      ? `Tocando: ${displayName}`
      : "Player de Música";
  },

  isYouTubeTrack(track) {
    return !!(track && (track.kind === "yt-video" || track.kind === "yt-playlist"));
  },

  parseYouTubeUrl(rawUrl) {
    const str = String(rawUrl || "").trim();
    if (!str) return null;
    let u;
    try {
      u = new URL(str.startsWith("http") ? str : `https://${str}`);
    } catch (_) {
      return null;
    }
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    const isYt = host === "youtu.be" || host.endsWith("youtube.com") || host === "youtube-nocookie.com";
    if (!isYt) return null;

    let videoId = null;
    let playlistId = u.searchParams.get("list") || null;

    if (host === "youtu.be") {
      videoId = u.pathname.split("/").filter(Boolean)[0] || null;
    } else if (u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/live/") || u.pathname.startsWith("/embed/")) {
      videoId = u.pathname.split("/")[2] || null;
    } else {
      videoId = u.searchParams.get("v") || null;
    }

    if (videoId) videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (playlistId) playlistId = playlistId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!videoId && !playlistId) return null;
    return { videoId: videoId || null, playlistId: playlistId || null };
  },

  async fetchYouTubeOEmbedTitle(rawUrl) {
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`);
      if (!res.ok) return null;
      const data = await res.json();
      return data?.title ? String(data.title).trim() : null;
    } catch (_) {
      return null;
    }
  },

  ensureYouTubeApi() {
    if (window.YT && typeof window.YT.Player === "function") {
      return Promise.resolve();
    }
    if (this._ytApiPromise) return this._ytApiPromise;
    this._ytApiPromise = new Promise((resolve, reject) => {
      if (navigator.onLine === false) {
        this._ytApiPromise = null;
        reject(new Error("Sem internet para carregar o player do YouTube."));
        return;
      }
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === "function") {
          try { prevReady(); } catch (_) { }
        }
        resolve();
      };
      const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existing) {
        const s = document.createElement("script");
        s.src = "https://www.youtube.com/iframe_api";
        s.async = true;
        s.onerror = () => {
          this._ytApiPromise = null;
          reject(new Error("Falha ao carregar API do YouTube."));
        };
        document.head.appendChild(s);
      }
      setTimeout(() => {
        if (window.YT && typeof window.YT.Player === "function") resolve();
      }, 4500);
    });
    return this._ytApiPromise;
  },

  ensureYouTubeHost() {
    let host = document.getElementById("music-yt-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "music-yt-host";
      // Mantém dentro da viewport (sem left:-9999px) para o navegador não bloquear autoplay/visibilidade do iframe
      host.style.cssText = "position:fixed; right:12px; bottom:12px; width:200px; height:112px; pointer-events:none; opacity:0.01; z-index:1; overflow:hidden;";
      const inner = document.createElement("div");
      inner.id = "music-yt-iframe-target";
      host.appendChild(inner);
      document.body.appendChild(host);
    }
    return host;
  },

  startYtPoll() {
    this.stopYtPoll();
    this._ytPollTimer = setInterval(() => {
      const cur = this.getCurrentTrack();
      if (!this.isYouTubeTrack(cur) || !this.ytPlayer || !this.ytReady) return;
      try {
        const data = typeof this.ytPlayer.getVideoData === "function" ? this.ytPlayer.getVideoData() : null;
        if (data?.title && data.title !== this._ytLiveTitle) {
          this._ytLiveTitle = data.title;
          this.syncHeaderButton();
          if (this.isOpen) {
            const titleEl = document.getElementById("music-current-title");
            if (titleEl) titleEl.textContent = this._ytLiveTitle;
          }
        }
        if (cur.kind === "yt-playlist" && typeof this.ytPlayer.getPlaylist === "function") {
          const pl = this.ytPlayer.getPlaylist();
          const idx = this.ytPlayer.getPlaylistIndex();
          if (this.shuffle && Array.isArray(pl) && pl.length > 1) {
            if (!this._ytShuffledState || this._ytShuffledState.trackId !== cur.track_id || this._ytShuffledState.order.length !== pl.length) {
              this.rebuildYtPlaylistShuffle(cur.track_id, pl.length, idx >= 0 ? idx : 0);
            }
          }
          const dispIdx = (this.shuffle && this._ytShuffledState?.trackId === cur.track_id)
            ? this._ytShuffledState.pos
            : idx;
          const info = (Array.isArray(pl) && pl.length && dispIdx >= 0) ? `(${dispIdx + 1}/${pl.length})` : "";
          if (info !== this._ytQueueInfo) {
            this._ytQueueInfo = info;
            const qEl = document.getElementById("music-yt-queue-badge");
            if (qEl) qEl.textContent = info;
          }
        }
      } catch (_) { }
      this.updateProgressUI();
    }, 500);
  },

  stopYtPoll() {
    if (this._ytPollTimer) {
      clearInterval(this._ytPollTimer);
      this._ytPollTimer = null;
    }
  },

  async addYouTubeFromInput() {
    const inp = document.getElementById("music-yt-url-input");
    const rawUrl = (inp?.value || "").trim();
    if (!rawUrl) {
      showToast("Cole um link de vídeo ou playlist do YouTube.", "info");
      inp?.focus();
      return;
    }
    const parsed = this.parseYouTubeUrl(rawUrl);
    if (!parsed) {
      showToast("Link do YouTube inválido.", "error");
      inp?.focus();
      return;
    }
    if (location.protocol === "file:") {
      showToast("O player do YouTube exige abrir o app via http://localhost ou HTTPS (não file://).", "error");
      return;
    }

    const wasEmpty = this.tracks.length === 0;
    const isPlaylist = !!parsed.playlistId;
    const trackId = `yt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const fallbackName = isPlaylist
      ? `Playlist YouTube (${parsed.playlistId.slice(0, 10)})`
      : `YouTube (${parsed.videoId})`;

    const record = {
      track_id: trackId,
      kind: isPlaylist ? "yt-playlist" : "yt-video",
      name: fallbackName,
      videoId: parsed.videoId,
      playlistId: parsed.playlistId,
      url: rawUrl,
      mime: "video/youtube",
      size: 0,
      added_at: new Date().toISOString()
    };

    this.tracks.push({
      track_id: record.track_id,
      kind: record.kind,
      name: record.name,
      mime: record.mime,
      size: 0,
      videoId: record.videoId,
      playlistId: record.playlistId,
      url: record.url,
      added_at: record.added_at
    });

    if (inp) inp.value = "";
    if (this.shuffle) {
      this.rebuildShuffledTracks(true);
    }

    // Preserva o gesto do usuário iniciando o player antes de buscar metadados oEmbed
    if (wasEmpty || !this.currentTrackId) {
      this.playTrack(trackId);
    } else if (this.isOpen) {
      this.renderPopover();
    }
    showToast(isPlaylist ? "Playlist do YouTube adicionada." : "Link do YouTube adicionado.", "success");

    if (typeof DB !== "undefined" && DB.available) {
      DB.saveAudioTrack(record).catch(err => console.warn("Erro ao salvar faixa do YouTube:", err));
    }

    this.fetchYouTubeOEmbedTitle(rawUrl).then(async (fetchedTitle) => {
      if (!fetchedTitle) return;
      const t = this.tracks.find(item => item.track_id === trackId);
      if (!t) return;
      t.name = fetchedTitle;
      if (typeof DB !== "undefined" && DB.available) {
        try { await DB.saveAudioTrack({ ...record, name: fetchedTitle }); } catch (_) { }
      }
      this.syncHeaderButton();
      if (this.isOpen) this.renderPopover();
    });
  },

  async loadAndPlayYouTubeTrack(track) {
    if (location.protocol === "file:") {
      showToast("Links do YouTube não funcionam em file://. Use http://localhost ou HTTPS.", "error");
      return;
    }
    this._pendingYtTrack = track;
    try {
      await this.ensureYouTubeApi();
    } catch (err) {
      showToast(err?.message || "Erro ao carregar YouTube API.", "error");
      return;
    }

    this.ensureYouTubeHost();
    this._ytLiveTitle = "";
    this._ytQueueInfo = "";
    this._shuffledTrackIds = [];
    this._ytShuffledState = null;
    this._ytShuffledState = null;

    const startPlayback = (targetTrack) => {
      if (!this.ytPlayer || !this.ytReady || !targetTrack) return;
      try {
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
        if (this.muted) this.ytPlayer.mute();
        else this.ytPlayer.unMute();
        if (typeof this.ytPlayer.setShuffle === "function") {
          this.ytPlayer.setShuffle(!!this.shuffle);
        }
        if (typeof this.ytPlayer.setLoop === "function") {
          this.ytPlayer.setLoop(this.loopMode === "all");
        }
        if (targetTrack.kind === "yt-playlist" && targetTrack.playlistId) {
          this.ytPlayer.loadPlaylist({
            list: targetTrack.playlistId,
            listType: "playlist",
            index: 0
          });
        } else if (targetTrack.videoId) {
          this.ytPlayer.loadVideoById(targetTrack.videoId);
        }
        this.ytPlayer.playVideo?.();
      } catch (e) {
        console.warn("Erro ao carregar faixa YouTube:", e);
      }
    };

    if (!this.ytPlayer) {
      const playerVars = {
        autoplay: 1,
        controls: 0,
        disablekb: 1,
        fs: 0,
        rel: 0,
        playsinline: 1
      };
      if (location.origin && location.origin !== "null") {
        playerVars.origin = location.origin;
      }
      if (track.kind === "yt-playlist" && track.playlistId) {
        playerVars.listType = "playlist";
        playerVars.list = track.playlistId;
      }
      const playerConfig = {
        height: "112",
        width: "200",
        playerVars,
        events: {
          onReady: (ev) => {
            this.ytReady = true;
            const pending = this._pendingYtTrack || this.getCurrentTrack();
            if (pending && this.isYouTubeTrack(pending)) {
              if (pending.track_id !== track.track_id) {
                startPlayback(pending);
              } else {
                try {
                  ev.target.setVolume(Math.round(this.volume * 100));
                  if (this.muted) ev.target.mute();
                  else ev.target.unMute();
                  ev.target.playVideo();
                } catch (_) {
                  startPlayback(pending);
                }
              }
            }
          },
          onStateChange: (ev) => {
            const cur = this.getCurrentTrack();
            if (!this.isYouTubeTrack(cur)) return;
            const st = ev.data;
            if (st === window.YT.PlayerState.PLAYING) {
              this.isPlaying = true;
              this.startYtPoll();
              try {
                const title = this.ytPlayer.getVideoData?.()?.title;
                if (title) this._ytLiveTitle = title;
              } catch (_) { }
              this.syncHeaderButton();
              if (this.isOpen) this.renderPopover();
            } else if (st === window.YT.PlayerState.PAUSED) {
              this.isPlaying = false;
              this.stopYtPoll();
              this.syncHeaderButton();
              if (this.isOpen) this.renderPopover();
            } else if (st === window.YT.PlayerState.ENDED) {
              this.stopYtPoll();
              this.handleTrackEnded();
            }
          },
          onError: (ev) => {
            this.isPlaying = false;
            this.stopYtPoll();
            this.syncHeaderButton();
            const code = ev?.data;
            const msg = (code === 101 || code === 150 || code === 153)
              ? "Este vídeo/playlist do YouTube bloqueia reprodução incorporada."
              : "Erro ao reproduzir vídeo/playlist do YouTube.";
            showToast(msg, "error");
          }
        }
      };
      if (track.kind !== "yt-playlist" && track.videoId) {
        playerConfig.videoId = track.videoId;
      }
      this.ytPlayer = new window.YT.Player("music-yt-iframe-target", playerConfig);
    } else if (this.ytReady) {
      startPlayback(track);
    }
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
    if (location.protocol !== "file:" && navigator.onLine !== false) {
      this.ensureYouTubeApi().catch(() => { });
    }
  },

  closePopover() {
    const pop = document.getElementById("music-player-popover");
    this.isOpen = false;
    if (pop) pop.classList.add("hidden");
    this.syncHeaderButton();
    if (this.shuffle && this.tracks.length) {
      this.rebuildShuffledTracks(true);
    }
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
        kind: "local",
        name: record.name,
        mime: record.mime,
        size: record.size,
        added_at: record.added_at
      });
      if (!firstAddedId) firstAddedId = trackId;
      addedCount++;
    }

    if (event?.target) event.target.value = "";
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
        if (this.muted) this.ytPlayer.mute();
        else this.ytPlayer.unMute();
      } catch (_) { }
    }
    this.savePrefs();
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.audio) this.audio.muted = this.muted;
    if (this.ytPlayer && this.ytReady) {
      try {
        if (this.muted) this.ytPlayer.mute();
        else this.ytPlayer.unMute();
      } catch (_) { }
    }
    this.savePrefs();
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
  },

  updateProgressUI() {
    if (!this.isOpen) return;
    const seekEl = document.getElementById("music-seek-range");
    const curEl = document.getElementById("music-time-current");
    const durEl = document.getElementById("music-time-duration");
    const curTrack = this.getCurrentTrack();
    let dur = 0;
    let cur = 0;
    if (this.isYouTubeTrack(curTrack) && this.ytPlayer && this.ytReady) {
      try {
        dur = Number(this.ytPlayer.getDuration?.()) || 0;
        cur = Number(this.ytPlayer.getCurrentTime?.()) || 0;
      } catch (_) { }
    } else if (this.audio) {
      dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      cur = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    }
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    if (seekEl) seekEl.value = String(pct);
    if (curEl) curEl.textContent = this.formatTime(cur);
    if (durEl) durEl.textContent = this.formatTime(dur);
  },

  renderPopover() {
    const pop = document.getElementById("music-player-popover");
    if (!pop) return;

    const cur = this.getCurrentTrack();
    let dur = 0;
    let pos = 0;
    if (cur && this.isYouTubeTrack(cur) && this.ytPlayer && this.ytReady) {
      try {
        dur = Number(this.ytPlayer.getDuration?.()) || 0;
        pos = Number(this.ytPlayer.getCurrentTime?.()) || 0;
      } catch (_) { }
    } else if (this.audio) {
      dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      pos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    }
    const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;
    const headerTitle = (cur && this.isYouTubeTrack(cur) && this._ytLiveTitle)
      ? this._ytLiveTitle
      : (cur ? cur.name : "Nenhuma faixa selecionada");

    const loopLabel = this.loopMode === "one" ? "Repetir 1" : (this.loopMode === "all" ? "Repetir lista" : "Sem repetição");

    pop.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>Player de Música</span>
            ${this.isPlaying ? `<span class="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>` : ""}
            ${cur?.kind === "yt-playlist" ? `<span id="music-yt-queue-badge" class="text-[10px] font-semibold text-rose-500">${escapeHtml(this._ytQueueInfo || "")}</span>` : ""}
          </div>
          <div id="music-current-title" class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            ${escapeHtml(headerTitle)}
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

        <!-- Adicionar link YouTube (vídeo ou playlist) -->
        <div class="flex items-center gap-1.5">
          <input id="music-yt-url-input" type="url"
            placeholder="Link do YouTube ou playlist..."
            onkeydown="if(event.key==='Enter'){event.preventDefault();MusicPlayer.addYouTubeFromInput();}"
            class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
          <button type="button" onclick="MusicPlayer.addYouTubeFromInput()" title="Adicionar vídeo ou playlist do YouTube"
            class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition shrink-0">
            + YouTube
          </button>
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
              const isYt = this.isYouTubeTrack(t);
              const ytBadge = isYt
                ? `<span class="px-1 py-[1px] rounded text-[9px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-300 shrink-0">${t.kind === "yt-playlist" ? "YT Lista" : "YT"}</span>`
                : "";
              return `
                <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition ${active
                  ? "bg-brand-50/80 dark:bg-brand-950/40 border-brand-300 dark:border-brand-800 text-brand-700 dark:text-brand-300 font-semibold"
                  : "bg-slate-50/70 dark:bg-slate-800/50 border-transparent hover:border-slate-200 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200"}">
                  <button type="button" onclick="MusicPlayer.playTrack('${escapeHtml(t.track_id)}')"
                    class="flex-1 min-w-0 text-left flex items-center gap-1.5">
                    ${ytBadge}
                    <span class="truncate">${active && this.isPlaying ? "▶ " : ""}${escapeHtml(t.name)}</span>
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
                Clique em <strong>+ Adicionar</strong> para arquivos locais ou cole um link/playlist do <strong>YouTube</strong> acima.
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }
};
