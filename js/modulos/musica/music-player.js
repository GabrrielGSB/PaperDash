/* =========================================================================
   12. PLAYER DE MÚSICA (ARQUIVOS LOCAIS + YOUTUBE VÍDEO/PLAYLIST)
========================================================================= */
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

  syncHeaderButton() {
    window.MusicFiles?.sync();
    document.documentElement.classList.toggle("music-anim-off", !this.animationsEnabled());
    const btn = document.getElementById("header-music-btn");
    if (!btn) return;
    btn.dataset.playing = this.isPlaying ? "true" : "false";
    btn.dataset.active = this.isOpen ? "true" : "false";
    const cur = this.getCurrentTrack();
    const displayName = (cur && this.isYouTubeTrack(cur) && this._ytLiveTitle) ? this._ytLiveTitle : cur?.name;
    btn.title = this.isPlaying && displayName
      ? `Tocando: ${displayName}`
      : "Player de Música";
    this.updateVolumeRing();
  },

  // Luz em volta do ícone, preenchida conforme o volume (só aparece ao rolar)
  updateVolumeRing() {
    const wrap = document.getElementById("header-music-wrap");
    if (!wrap) return;
    let glow = document.getElementById("music-volume-ring");
    if (!glow) {
      wrap.insertAdjacentHTML("beforeend", `<span id="music-volume-ring" aria-hidden="true"><i></i></span>`);
      glow = document.getElementById("music-volume-ring");
    }
    glow.style.setProperty("--vol", this.muted ? 0 : Math.round(this.volume * 100));
  },

  flashVolumeRing() {
    const ring = document.getElementById("music-volume-ring");
    if (!ring) return;
    ring.classList.add("is-visible");
    clearTimeout(this._ringTimer);
    this._ringTimer = setTimeout(() => ring.classList.remove("is-visible"), 1000);
  },

  // Botão direito no ícone toca ou pausa; duas vezes seguidas passa para a próxima (no toque, segurar continua sendo para arrastar o botão)
  bindHeaderRightClick() {
    document.addEventListener("contextmenu", (e) => {
      if (!e.target.closest?.("#header-music-btn")) return;
      e.preventDefault();
      if (e.pointerType && e.pointerType !== "mouse") return;
      // espera um instante para saber se vem o segundo clique
      if (this._rightTimer) {
        clearTimeout(this._rightTimer);
        this._rightTimer = null;
        this.nextTrack();
        return;
      }
      this._rightTimer = setTimeout(() => {
        this._rightTimer = null;
        this.togglePlayPause();
      }, 350);
    });
  },

  // Roda do mouse sobre o ícone, com música tocando, muda o volume em passos de 5%
  bindVolumeWheel() {
    document.addEventListener("wheel", (e) => {
      if (!this.isPlaying || !e.target.closest?.("#header-music-btn") || e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      const current = this.muted ? 0 : Math.round(this.volume * 100);
      const next = Math.max(0, Math.min(100, current + (e.deltaY < 0 ? 5 : -5)));
      const wasMuted = this.muted;
      this.setVolume(next / 100);
      const range = document.querySelector('#music-player-popover input[oninput*="setVolume"]');
      if (wasMuted !== this.muted && this.isOpen) this.renderPopover();
      else if (range) this.setRange(range, this.volume, this.volume * 100);
      this.flashVolumeRing();
    }, { passive: false });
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
    this.settingsOpen = false;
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

  // O trecho preenchido do slider é desenhado pelo CSS (.music-range) a partir de --val
  setRange(el, value, pct) {
    el.value = String(value);
    el.style.setProperty("--val", pct);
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
    if (seekEl) this.setRange(seekEl, pct, pct);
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
      <div class="music-head pl-4 py-3 border-b flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>Player de Música</span>
          </div>
          <div id="music-current-title" class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            ${escapeHtml(headerTitle)}
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <div class="relative">
            <button type="button" id="music-settings-btn" onclick="MusicPlayer.toggleSettings()" title="Configurações do player" aria-label="Configurações do player" aria-expanded="${!!this.settingsOpen}"
              class="nav-icon-3d header-action-3d music-btn is-small">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
            <div id="music-settings-panel" class="music-settings${this.settingsOpen ? "" : " hidden"}">
              <button type="button" role="switch" id="music-anim-switch" aria-checked="${this.animationsEnabled()}" onclick="MusicPlayer.toggleAnimations()">
                <span>Animações do botão</span><i aria-hidden="true"></i>
              </button>
            </div>
          </div>
          <button type="button" id="music-files-btn" onclick="MusicFiles.toggle()" title="Gerenciador de arquivos" aria-label="Gerenciador de arquivos" aria-expanded="${!!window.MusicFiles?.open}" data-active="${!!window.MusicFiles?.open}"
            class="nav-icon-3d header-action-3d music-btn is-small">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
          </button>
          <button type="button" onclick="MusicPlayer.closePopover()" title="Fechar" aria-label="Fechar" class="files-win-close"></button>
        </div>
      </div>

      <div class="p-3.5 space-y-3">
        <!-- Capa do vídeo (YouTube) -->
        <img id="music-cover" class="music-cover${this.coverUrl(cur) ? "" : " hidden"}" ${this.coverUrl(cur) ? `src="${this.coverUrl(cur)}"` : ""}
          alt="Capa do vídeo" draggable="false" onerror="this.classList.add('hidden')" />

        <!-- Barra de progresso -->
        <div class="space-y-1">
          <input id="music-seek-range" type="range" min="0" max="100" step="0.2" value="${pct.toFixed(1)}"
            oninput="this.style.setProperty('--val', this.value); MusicPlayer.seekToPercent(this.value)"
            aria-label="Posição da música" style="--val:${pct.toFixed(1)}" class="music-range w-full" />
          <div class="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span id="music-time-current">${this.formatTime(pos)}</span>
            <span id="music-time-duration">${this.formatTime(dur)}</span>
          </div>
        </div>

        <!-- Controles principais -->
        <div class="flex items-center justify-between gap-2">
          <button type="button" onclick="MusicPlayer.toggleShuffle()" title="Ordem aleatória"
            data-active="${!!this.shuffle}" aria-pressed="${!!this.shuffle}" class="nav-icon-3d header-action-3d music-btn">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
          </button>

          <div class="flex items-center gap-2">
            <button type="button" onclick="MusicPlayer.prevTrack()" title="Anterior"
              class="nav-icon-3d header-action-3d music-btn">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </button>
            <button type="button" onclick="MusicPlayer.togglePlayPause()" title="${this.isPlaying ? "Pausar" : "Tocar"}"
              data-active="${!!this.isPlaying}" class="nav-icon-3d header-action-3d music-btn is-play">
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
              class="nav-icon-3d header-action-3d music-btn">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          <button type="button" onclick="MusicPlayer.cycleLoopMode()" title="${loopLabel}"
            data-active="${this.loopMode !== "off"}" class="nav-icon-3d header-action-3d music-btn">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            ${this.loopMode === "one" ? `<span class="absolute top-1 right-1 text-[9px] font-bold bg-white text-brand-700 rounded-full w-3.5 h-3.5 flex items-center justify-center">1</span>` : ""}
          </button>
        </div>

        <!-- Volume -->
        <div class="flex items-center gap-2 px-1">
          <button type="button" onclick="MusicPlayer.toggleMute()" title="${this.muted ? "Ativar som" : "Silenciar"}"
            class="nav-icon-3d header-action-3d music-btn is-small">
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
            oninput="this.style.setProperty('--val', this.value * 100); MusicPlayer.setVolume(this.value)"
            aria-label="Volume" style="--val:${this.muted ? 0 : this.volume * 100}" class="music-range flex-1 min-w-0" />
        </div>

        <!-- Lista de faixas -->
        <div class="music-list pt-2 border-t space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Playlist (${this.tracks.length})</span>
            ${this.tracks.length ? `<button type="button" onclick="MusicPlayer.clearAllTracks()" class="text-rose-600 hover:underline">Limpar</button>` : ""}
          </div>
          ${this.tracks.length ? `<div class="music-grid">${this.tracks.map(t => this.renderTrackTile(t)).join("")}</div>` : ""}
          ${this.renderStrip()}
        </div>
      </div>
    `;
    const strip = document.getElementById("music-strip");
    if (strip) strip.scrollLeft = this._stripScroll || 0;
  }
};
