/* YouTube no player: ler o link, o player escondido, tocar vídeo ou playlist e adicionar um link. */
Object.assign(MusicPlayer, {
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
        // em playlists o vídeo muda sozinho: guarda o atual para a capa acompanhar
        if (data?.video_id && data.video_id !== this._ytLive?.videoId) {
          this._ytLive = { trackId: this.currentTrackId, videoId: data.video_id };
          this.updateCover();
        }
        if (data?.title && data.title !== this._ytLiveTitle) {
          this._ytLiveTitle = data.title;
          this.syncHeaderButton();
          if (this.isOpen) {
            const titleEl = document.getElementById("music-current-title");
            if (titleEl) titleEl.textContent = this._ytLiveTitle;
          }
        }
        this.captureYtList();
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

  // Com o player aberto, Ctrl+V adiciona os links do YouTube copiados, de vídeo ou de playlist
  bindPaste() {
    window.addEventListener("paste", (e) => {
      if (!this.isOpen) return;
      // Num campo de texto a colagem é dele; na janela de arquivos, o link entra na pasta aberta (music-files.js)
      if (e.target.closest?.("input:not([type='range']), textarea, [contenteditable='true'], #music-files-win")) return;
      const links = [...new Set((e.clipboardData?.getData("text/plain") || "").split(/\s+/))].filter(text => this.parseYouTubeUrl(text));
      if (!links.length) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // o módulo que está por trás não cola o mesmo texto
      links.forEach(link => this.addYouTubeLink(link));
    }, true);
  },

  // folderId: pasta do gerenciador de arquivos (js/modulos/musica/music-files.js) em que o item entra. Devolve se adicionou
  addYouTubeLink(url, folderId = null) {
    const rawUrl = String(url || "").trim();
    if (!rawUrl) {
      showToast("Cole um link de vídeo ou playlist do YouTube.", "info");
      return false;
    }
    const parsed = this.parseYouTubeUrl(rawUrl);
    if (!parsed) {
      showToast("Link do YouTube inválido.", "error");
      return false;
    }
    if (location.protocol === "file:") {
      showToast("O player do YouTube exige abrir o app via http://localhost ou HTTPS (não file://).", "error");
      return false;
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

    if (folderId) window.MusicFiles?.place(trackId, folderId);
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

    // O link de um vídeo dentro de uma playlist daria o nome do vídeo: pergunta primeiro pela playlist
    const playlistTitle = isPlaylist ? this.fetchYouTubeOEmbedTitle(`https://www.youtube.com/playlist?list=${parsed.playlistId}`) : Promise.resolve(null);
    playlistTitle.then(title => title || this.fetchYouTubeOEmbedTitle(rawUrl)).then(async (fetchedTitle) => {
      if (!fetchedTitle) return;
      const t = this.tracks.find(item => item.track_id === trackId);
      if (!t || t.renamed) return;
      t.name = fetchedTitle;
      if (typeof DB !== "undefined" && DB.available) {
        try { await DB.saveAudioTrack({ ...record, name: fetchedTitle }); } catch (_) { }
      }
      this.syncHeaderButton();
      if (this.isOpen) this.renderPopover();
    });
    return true;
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
        if (this.muted || this.volume === 0) this.ytPlayer.mute();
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
                  if (this.muted || this.volume === 0) ev.target.mute();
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
              this.captureYtList();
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
  }
});
