/* Fundos da Lousa: os tipos, o tamanho do desenho e a janela circular para escolher. */
Object.assign(BoardEditor, {
  // Fundos: quatro tipos, cada um com as suas variações. `unit`: o que a roda do mouse afasta ou aproxima
  BACKGROUND_TYPES: [
    { id: "solid", label: "Liso" },
    { id: "dots", label: "Pontilhado", unit: "Pontos" },
    { id: "grid", label: "Quadriculado", unit: "Quadros" },
    { id: "lines", label: "Pautado", unit: "Linhas" }
  ],

  // `tiles`: tamanho de cada camada do desenho (css/modulos/lousa/fundos.css), em passos do fundo
  BACKGROUND_OPTIONS: [
    { id: "solid", type: "solid", label: "Clássico" },
    { id: "solid-contrast", type: "solid", label: "Contraste" },
    { id: "solid-cream", type: "solid", label: "Creme" },
    { id: "solid-blue", type: "solid", label: "Azul" },
    { id: "solid-green", type: "solid", label: "Menta" },
    { id: "solid-rose", type: "solid", label: "Rosado" },
    // `dark`: superfície escura nos dois temas; o que está na Lousa passa às cores claras, como giz
    { id: "solid-chalk", type: "solid", label: "Quadro negro", dark: true, tiles: [38, 27, 45, 8] },
    { id: "dots", type: "dots", label: "Clássico" },
    { id: "warm", type: "dots", label: "Creme" },
    { id: "dots-blue", type: "dots", label: "Azul" },
    { id: "dots-green", type: "dots", label: "Menta" },
    { id: "dots-big", type: "dots", label: "Pontos grandes" },
    { id: "dots-mix", type: "dots", label: "Intercalado", tiles: [1.5] },
    { id: "grid", type: "grid", label: "Clássico" },
    { id: "blueprint", type: "grid", label: "Blueprint" },
    { id: "grid-cream", type: "grid", label: "Creme" },
    { id: "grid-major", type: "grid", label: "Milimetrado", tiles: [5, 5, 1, 1] },
    { id: "grid-diamond", type: "grid", label: "Losangos", tiles: [1.5, 1.5] },
    { id: "grid-check", type: "grid", label: "Xadrez", tiles: [2, 2] },
    { id: "lines", type: "lines", label: "Clássico" },
    { id: "lines-cream", type: "lines", label: "Creme" },
    { id: "lines-note", type: "lines", label: "Caderno" },
    { id: "lines-hand", type: "lines", label: "Caligrafia", tiles: [3, 1] },
    { id: "lines-vertical", type: "lines", label: "Vertical" },
    { id: "lines-diagonal", type: "lines", label: "Diagonal", tiles: [1.5] }
  ],

  setBackgroundStyle(bgId) {
    if (!this.BACKGROUND_OPTIONS.some(o => o.id === bgId)) return;
    const wasDark = this.isDarkMode();
    this.bgStyle = bgId;
    this.savePrefs();
    const vp = document.getElementById("board-viewport");
    if (vp) vp.setAttribute("data-board-bg", bgId);
    this.applyViewportTransform();
    if (this.isDarkMode() !== wasDark) this.renderNodesAndSvg();
    else this.renderSmudges(document.getElementById("board-svg"));
    this.markBackgroundRing();
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  // Distância entre os pontos ou as linhas do fundo, em px com o zoom em 100%: a mesma para todos os fundos
  BG_STEP: 24,

  bgGridSize: 24,

  applyBackgroundSize(size) {
    const n = Number(size);
    this.bgGridSize = Number.isFinite(n) && n > 0 ? Math.min(120, Math.max(8, Math.round(n * 100) / 100)) : this.BG_STEP;
  },

  backgroundOption(id = this.bgStyle) {
    return this.BACKGROUND_OPTIONS.find(o => o.id === id) || this.BACKGROUND_OPTIONS.find(o => o.id === "dots");
  },

  backgroundType(id = this.bgStyle) {
    return this.BACKGROUND_TYPES.find(t => t.id === this.backgroundOption(id).type);
  },

  // Tamanho das camadas do desenho (background-size) para o zoom dado
  backgroundSizeCss(id = this.bgStyle, zoom = 1) {
    const step = this.backgroundType(id).unit ? this.bgGridSize : this.BG_STEP; // os lisos não seguem a distância escolhida
    return (this.backgroundOption(id).tiles || [1]).map(n => { const px = `${Number((n * step * zoom).toFixed(2))}px`; return `${px} ${px}`; }).join(", ");
  },

  // Roda do mouse (ou pinça) sobre uma amostra: para cima afasta os pontos ou as linhas, para baixo aproxima
  onBackgroundRingWheel(e) {
    const id = e.target.closest("[data-bg-id]")?.dataset.bgId;
    if (!id || !this.backgroundType(id).unit) return; // o liso não tem desenho
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    const before = this.bgGridSize;
    // Soma os passos miúdos do touchpad, que sozinhos se perderiam no arredondamento
    this._bgWheel = (this._bgWheel || 0) - delta * (e.ctrlKey ? 0.008 : 0.0015);
    if (Math.abs(this._bgWheel) >= 0.02) {
      this.applyBackgroundSize(before * Math.exp(Math.max(-0.2, Math.min(0.2, this._bgWheel))));
      this._bgWheel = 0;
    }
    if (this.bgStyle !== id) this.setBackgroundStyle(id);
    else if (this.bgGridSize !== before) {
      this.applyViewportTransform();
      this.markBackgroundRing();
      this.savePrefs();
    }
  },

  // Janela circular dos fundos: um anel com uma amostra de cada um e o meio vazio. Nada escurece a Lousa,
  // então a troca é vista na hora, por trás e por dentro do anel
  openBackgroundRing({ origin, onClosed } = {}) {
    const vp = document.getElementById("board-viewport");
    if (!vp || document.getElementById("board-bg-ring")) return;
    const SIZE = 460, OUTER = 214;
    const layer = document.createElement("div");
    layer.id = "board-bg-ring";
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-label", "Fundo da lousa");
    layer.innerHTML = `
      <div class="bg-ring-fit" style="--fit:${Math.min(1, (Math.min(vp.clientWidth, vp.clientHeight) - 16) / SIZE).toFixed(3)}">
        <div class="bg-ring">
          <div class="bg-ring-hub">
            <small>Fundo da lousa</small>
            <strong></strong>
            <em></em>
            <div>
              <button type="button" data-bg-back title="Voltar aos tipos" aria-label="Voltar aos tipos" hidden>
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7l-7 7 7 7"/></svg>
              </button>
              <button type="button" data-bg-close title="Fechar" aria-label="Fechar">
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>`;
    vp.appendChild(layer);
    this.fillBackgroundRing(null);

    const ring = layer.querySelector(".bg-ring");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A janela sai da opção que a abriu e, ao fechar, volta para ela
    const box = ring.getBoundingClientRect();
    const away = origin
      ? { transform: `translate(${origin.x + origin.width / 2 - box.x - box.width / 2}px, ${origin.y + origin.height / 2 - box.y - box.height / 2}px) scale(0.12) rotate(-40deg)`, opacity: 0 }
      : { transform: "scale(0.6) rotate(-40deg)", opacity: 0 };
    const rest = { transform: "none", opacity: 1 };
    if (!calm) ring.animate([away, rest], { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });

    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      window.removeEventListener("keydown", onKey, true);
      const done = () => {
        const shown = layer.isConnected;
        layer.remove();
        if (shown) onClosed?.();
      };
      if (calm || !layer.isConnected) return done();
      layer.style.pointerEvents = "none";
      ring.animate([rest, away], { duration: 300, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" }).onfinish = done;
    };
    const onKey = (e) => {
      if (!layer.isConnected) return close(); // a Lousa saiu da tela com a janela aberta
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (layer.dataset.type) this.fillBackgroundRing(null, -1); // do submenu, volta aos tipos
      else close();
    };
    window.addEventListener("keydown", onKey, true);
    // Nada daqui chega à Lousa; clicar fora do anel fecha
    for (const type of ["pointerdown", "pointerup", "pointermove", "click", "dblclick", "contextmenu"]) layer.addEventListener(type, (e) => e.stopPropagation());
    layer.addEventListener("wheel", (e) => { e.preventDefault(); e.stopPropagation(); this.onBackgroundRingWheel(e); }, { passive: false });
    layer.addEventListener("click", (e) => {
      const now = ring.getBoundingClientRect();
      const far = Math.hypot(e.clientX - now.x - now.width / 2, e.clientY - now.y - now.height / 2) > (now.width / SIZE) * (OUTER + 12);
      const pick = e.target.closest("[data-bg-id]");
      if (e.target.closest("[data-bg-close]") || (far && e.detail)) close();
      else if (e.target.closest("[data-bg-back]")) this.fillBackgroundRing(null, -1);
      else if (pick?.dataset.bgType) this.fillBackgroundRing(pick.dataset.bgType, 1);
      else if (pick) this.setBackgroundStyle(pick.dataset.bgId);
    });
    layer.querySelector(".is-active")?.focus({ preventScroll: true });
  },

  // Desenha as fatias do anel: os quatro tipos (`type` null) ou as variações de um deles. `turn`: 1 entra, -1 volta
  fillBackgroundRing(type, turn = 0) {
    const layer = document.getElementById("board-bg-ring");
    if (!layer) return;
    const HALF = 230, INNER = 116, OUTER = 214, GAP = 3;
    const at = (radius, angle) => [HALF + Math.cos(angle) * radius, HALF + Math.sin(angle) * radius].map(v => v.toFixed(1)).join(" ");
    const now = this.backgroundOption();
    // Cada tipo mostra a variação em uso ou, se não for o tipo em uso, a clássica
    const items = type
      ? this.BACKGROUND_OPTIONS.filter(o => o.type === type).map(o => ({ id: o.id, label: o.label }))
      : this.BACKGROUND_TYPES.map(t => ({ id: now.type === t.id ? now.id : t.id, label: t.label, type: t.id }));
    const unit = (id) => this.backgroundType(id).unit;
    const hint = { Pontos: "do espaço entre os pontos", Quadros: "dos quadros", Linhas: "do espaço entre as linhas" };
    const step = (Math.PI * 2) / items.length;
    layer.dataset.type = type || "";
    layer.querySelector("[data-bg-back]").hidden = !type;
    layer.querySelectorAll("[data-bg-id]").forEach(b => b.remove());
    layer.querySelector(".bg-ring-hub").insertAdjacentHTML("beforebegin", items.map((item, i) => {
      const mid = -Math.PI / 2 + i * step;
      const edge = (radius, side) => mid + side * (step / 2 - GAP / radius); // vão com a mesma largura por dentro e por fora
      const d = `M${at(INNER, edge(INNER, -1))}L${at(OUTER, edge(OUTER, -1))}A${OUTER} ${OUTER} 0 0 1 ${at(OUTER, edge(OUTER, 1))}L${at(INNER, edge(INNER, 1))}A${INNER} ${INNER} 0 0 0 ${at(INNER, edge(INNER, -1))}Z`;
      const [x, y] = at((INNER + OUTER) / 2, mid).split(" ");
      return `
        <button type="button" data-bg-id="${item.id}" ${item.type ? `data-bg-type="${item.type}"` : ""} aria-label="${item.label}" ${unit(item.id) ? `title="Gire a roda do mouse aqui para mudar o tamanho ${hint[unit(item.id)]}"` : ""}
          style="clip-path:path('${d}'); --lx:${(Math.cos(mid) * 10).toFixed(1)}px; --ly:${(Math.sin(mid) * 10).toFixed(1)}px;">
          <span data-board-bg="${item.id}" class="board-bg-preview"></span>
          <svg viewBox="0 0 460 460" aria-hidden="true"><path d="${d}"/></svg>
          <b style="left:${x}px; top:${y}px;">${item.label}${item.type ? " ›" : ""}</b>
        </button>`;
    }).join(""));
    this.markBackgroundRing();
    (layer.querySelector("[data-bg-id].is-active") || layer.querySelector("[data-bg-id]"))?.focus({ preventScroll: true });
    if (!turn || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    layer.querySelectorAll("[data-bg-id]").forEach(b => b.animate([
      { transform: `rotate(${turn * -50}deg) scale(${turn > 0 ? 0.75 : 1.2})`, opacity: 0 }, { transform: "none", opacity: 1 }
    ], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
  },

  // Acende no anel o fundo em uso, escreve o nome dele no meio e acerta o tamanho das amostras
  markBackgroundRing() {
    const layer = document.getElementById("board-bg-ring");
    if (!layer) return;
    const now = this.backgroundOption(), current = this.backgroundType();
    layer.querySelectorAll("[data-bg-id]").forEach(b => {
      const on = b.dataset.bgType ? b.dataset.bgType === current.id : b.dataset.bgId === now.id;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector(".board-bg-preview").style.backgroundSize = this.backgroundSizeCss(b.dataset.bgId, 0.75);
    });
    const open = this.BACKGROUND_TYPES.find(t => t.id === layer.dataset.type);
    layer.querySelector(".bg-ring-hub small").textContent = open?.label || "Fundo da lousa";
    layer.querySelector(".bg-ring-hub strong").textContent = open && open === current ? now.label : `${current.label} · ${now.label}`;
    layer.querySelector(".bg-ring-hub em").textContent = current.unit ? `${current.unit}: ${Math.round(this.bgGridSize / this.BG_STEP * 100)}%` : "";
  }
});
