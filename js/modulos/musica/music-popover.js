/* O botão no cabeçalho, com a luz do volume, e a janela do player. */
Object.assign(MusicPlayer, {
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
});
