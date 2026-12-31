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
  if (!el) return;
  if (id === "app-settings-modal" && !el.classList.contains("hidden") && typeof animateSettingsModal === "function") {
    if (el.dataset.closing === "1") return;
    syncModalHeaderButton(id, false);
    const anim = animateSettingsModal(true);
    if (anim) {
      el.dataset.closing = "1";
      el.style.pointerEvents = "none";
      const done = () => {
        if (el.dataset.closing !== "1") return;
        delete el.dataset.closing;
        el.style.pointerEvents = "";
        el.getAnimations().forEach(a => a.cancel());
        el.firstElementChild?.getAnimations().forEach(a => a.cancel());
        el.classList.add("hidden");
        el.classList.remove("flex");
      };
      anim.finished.then(done, done);
      return;
    }
  }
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

  start(items, type = "success") {
    clearTimeout(this.timer);
    this.queue = Array.isArray(items) ? [...items] : [String(items)];
    this.totalCount = this.queue.length;
    this.shownCount = 0;
    this.type = type;
    this.paused = false;

    const container = document.getElementById("toast-container");
    container.classList.remove("is-paused");
    Array.from(container.children).forEach(el => this._dismissElement(el));

    this.phase = "entering";
    this._tick();
  },

  pause() {
    if (this.phase === "idle") return;
    this.paused = true;
    document.getElementById("toast-container").classList.add("is-paused"); // a pilha inteira fica legível
    clearTimeout(this.timer);
  },

  resume() {
    document.getElementById("toast-container").classList.remove("is-paused");
    if (!this.paused || this.phase === "idle") return;
    this.paused = false;
    const delay = this.phase === "holding" ? 1200 : this.intervalMs;
    this.timer = setTimeout(() => this._tick(), delay);
  },

  _applyStageStyle(card, stage) {
    card.dataset.stage = String(stage);
    card.style.opacity = String([1, 0.82, 0.66][stage] ?? 0.5);
    card.style.transform = `translateY(0) scale(${[1, 0.96, 0.93][stage] ?? 0.9})`;
    card.style.marginBottom = `${stage === 0 ? 0 : 8}px`;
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
    }, 240);
  },

  _pushCard(message, index, total, type) {
    const container = document.getElementById("toast-container");
    this._shiftExistingUp();

    const icons = {
      success: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/>`,
      error: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>`,
      warning: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 4l9 16H3zM12 10v4M12 17h.01"/>`,
      info: `<circle cx="12" cy="7.2" r="1.65" fill="currentColor" stroke="none"/><path stroke-linecap="round" stroke-width="3.2" d="M12 11.4v6.2"/>`
    };

    const kind = icons[type] ? type : "info";
    const card = document.createElement("div");
    card.className = `toast-card is-${kind} pointer-events-auto`;
    card.dataset.stage = "entering";
    if (kind === "error") card.setAttribute("role", "alert");

    card.innerHTML = `
      <span class="toast-icon">
        <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true">${icons[kind]}</svg>
      </span>
      <span class="toast-text">${escapeHtml(message)}</span>
      ${total > 1 ? `<span class="toast-count">${index}/${total}</span>` : ""}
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
