/* Abrir e fechar janelas, avisos em cascata e as animações dos gerenciadores de arquivos. */

// Animações dos menus de arquivos (as mesmas da Biblioteca Local): surgir ao criar, sumir ao excluir
window.PDFileFx = {
  seen: {},
  id(tile) { return tile.dataset.key || `${tile.dataset.kind}:${tile.dataset.id}`; },
  // Chamada depois de desenhar a grade: só o que apareceu na pasta atual ganha a entrada
  enter(scope, folder, grid) {
    const tiles = [...grid.children].filter(t => t.dataset.key || t.dataset.id);
    let seen = this.seen[scope];
    if (!seen || seen.folder !== folder) seen = this.seen[scope] = { folder, ids: new Set(tiles.map(t => this.id(t))), born: {} };
    const now = Date.now();
    tiles.forEach(t => {
      const id = this.id(t);
      if (!seen.ids.has(id)) seen.born[id] = now;
      if (now - seen.born[id] < 400) t.classList.add("is-new");
    });
    seen.ids = new Set(tiles.map(t => this.id(t)));
  },
  // Encolhe o item e só então executa a exclusão
  leave(grid, id, done) {
    const tile = [...(grid?.children || [])].find(t => (t.dataset.key || t.dataset.id) === id);
    if (!tile || !tile.offsetParent) return done();
    if (tile.classList.contains("is-leaving")) return;
    tile.classList.add("is-leaving");
    setTimeout(done, 240);
  }
};

const MODAL_HEADER_BTN_MAP = {
  "import-modal": "header-import-btn",
  "gdrive-modal": "header-gdrive-btn",
  "app-settings-modal": "settings-btn"
};

function syncModalHeaderButton(id, isOpen) {
  const btnId = MODAL_HEADER_BTN_MAP[id];
  if (!btnId) return;
  const btn = document.getElementById(btnId);
  if (btn) btn.dataset.active = isOpen ? "true" : "false";
}

function openModal(id) {
  PDSelect.close();
  const el = document.getElementById(id);
  el.classList.remove("hidden");
  el.classList.add("flex");
  syncModalHeaderButton(id, true);
  initCustomSelects(el);
}

function closeModal(id) {
  PDSelect.close();
  const el = document.getElementById(id);
  el.classList.add("hidden");
  el.classList.remove("flex");
  syncModalHeaderButton(id, false);
}

const ToastManager = {
  timer: null,
  queue: [],
  totalCount: 0,
  shownCount: 0,
  type: "success",
  paused: false,
  phase: "idle",
  intervalMs: 500,
  holdMs: 2800,
  minOpacity: 0.40,

  start(items, type = "success") {
    clearTimeout(this.timer);
    this.queue = Array.isArray(items) ? [...items] : [String(items)];
    this.totalCount = this.queue.length;
    this.shownCount = 0;
    this.type = type;
    this.paused = false;

    const container = document.getElementById("toast-container");
    Array.from(container.children).forEach(el => this._dismissElement(el));

    this.phase = "entering";
    this._tick();
  },

  pause() {
    if (this.phase === "idle") return;
    this.paused = true;
    clearTimeout(this.timer);
  },

  resume() {
    if (!this.paused || this.phase === "idle") return;
    this.paused = false;
    const delay = this.phase === "holding" ? 1200 : this.intervalMs;
    this.timer = setTimeout(() => this._tick(), delay);
  },

  _applyStageStyle(card, stage) {
    const opacity = Math.max(this.minOpacity, +(this.minOpacity + (1 - this.minOpacity) * Math.pow(0.62, stage)).toFixed(3));
    const scale = Math.max(0.90, +(0.90 + 0.10 * Math.pow(0.75, stage)).toFixed(3));
    const marginBottom = stage === 0 ? 0 : 18;

    card.dataset.stage = String(stage);
    card.style.opacity = String(opacity);
    card.style.transform = `translateY(0) scale(${scale})`;
    card.style.marginBottom = `${marginBottom}px`;
  },

  _clearStageInlineStyles(el) {
    el.style.opacity = "";
    el.style.transform = "";
    el.style.marginBottom = "";
  },

  _tick() {
    if (this.paused) return;

    if (this.queue.length > 0) {
      const text = this.queue.shift();
      this.shownCount += 1;
      this._pushCard(text, this.shownCount, this.totalCount, this.type);

      if (this.queue.length > 0) {
        this.phase = "entering";
        this.timer = setTimeout(() => this._tick(), this.intervalMs);
      } else {
        this.phase = "holding";
        this.timer = setTimeout(() => this._tick(), this.holdMs);
      }
      return;
    }

    const container = document.getElementById("toast-container");
    const activeCards = Array.from(container.querySelectorAll('.toast-card:not([data-stage="exiting"])'));
    if (activeCards.length > 0) {
      this.phase = "exiting";
      this._dismissElement(activeCards[0]);
      this._shiftExistingUp();
      this.timer = setTimeout(() => this._tick(), this.intervalMs);
    } else {
      this.phase = "idle";
    }
  },

  _shiftExistingUp() {
    const container = document.getElementById("toast-container");
    const activeCards = Array.from(container.querySelectorAll('.toast-card:not([data-stage="exiting"])'));
    activeCards.forEach(card => {
      const currentStage = card.dataset.stage === "entering" ? 0 : parseInt(card.dataset.stage || "0", 10);
      this._applyStageStyle(card, currentStage + 1);
    });
  },

  _dismissElement(el) {
    if (el.dataset.stage === "exiting") return;
    this._clearStageInlineStyles(el);
    el.dataset.stage = "exiting";
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 460);
  },

  _pushCard(message, index, total, type) {
    const container = document.getElementById("toast-container");
    this._shiftExistingUp();

    const themes = {
      success: {
        card: "bg-emerald-600 text-white border border-emerald-400/50 shadow-2xl",
        badge: "bg-emerald-600 text-white border-2 border-emerald-300",
        countBadge: "bg-emerald-500/50 text-emerald-50 border border-emerald-300/30",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/>`
      },
      error: {
        card: "bg-rose-600 text-white border border-rose-400/50 shadow-2xl",
        badge: "bg-rose-600 text-white border-2 border-rose-300",
        countBadge: "bg-rose-500/50 text-rose-50 border border-rose-300/30",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>`
      },
      warning: {
        card: "toast-warning border shadow-2xl",
        badge: "toast-warning-badge border-2",
        countBadge: "toast-warning-count",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 4l9 16H3zM12 10v4M12 17h.01"/>`
      },
      info: {
        card: "bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border border-slate-700/60 dark:border-slate-300 shadow-2xl",
        badge: "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-2 border-slate-400 dark:border-slate-400",
        countBadge: "bg-slate-700/70 dark:bg-slate-200 text-slate-200 dark:text-slate-700",
        icon: `<circle cx="12" cy="7.2" r="1.65" fill="currentColor" stroke="none"/><path stroke-linecap="round" stroke-width="3.2" d="M12 11.4v6.2"/>`
      }
    };

    const style = themes[type] || themes.info;
    const card = document.createElement("div");
    card.className = `toast-card pointer-events-auto text-xs sm:text-sm font-medium flex items-center justify-center gap-2.5 text-center ${style.card}`;
    card.dataset.stage = "entering";

    card.innerHTML = `
      <span class="toast-dock-badge ${style.badge}">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">${style.icon}</svg>
      </span>
      <span class="leading-snug">${escapeHtml(message)}</span>
      ${total > 1 ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${style.countBadge}">${index}/${total}</span>` : ""}
    `;

    container.appendChild(card);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (card.dataset.stage === "entering") {
          this._applyStageStyle(card, 0);
        }
      });
    });
  }
};

function showToastSequence(items, type = "success") {
  ToastManager.start(items, type);
}

function showToast(message, type = "info") {
  ToastManager.start([message], type);
}
