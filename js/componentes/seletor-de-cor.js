/* Seletor de cores do app: a janelinha com a paleta, o hexadecimal, o RGB, o conta-gotas e as cores capturadas. O visual está em
   css/componentes/seletor-de-cor.css.

   Para quem tem o próprio seletor:
     ColorPicker.field(input)                 troca o seletor do navegador de um <input type="color"> pela janelinha
     ColorPicker.fields(caixa)                o mesmo para todos os que houver na caixa
     ColorPicker.strip(faixa, { current, onApply, skip, before })   capturadas antes do "+" e conta-gotas depois dele
     ColorPicker.canPick, .pick(), .captured(), .forget(cor), .DROPPER   para um menu próprio (a roda)
   captured() vem da mais antiga para a mais nova (a ordem na tela); recent(), ao contrário */
const ColorPicker = {
  // As cores prontas do app
  COLORS: [
    { id: "indigo", label: "Índigo", hex: "#6366f1" },
    { id: "sky", label: "Azul", hex: "#0ea5e9" },
    { id: "emerald", label: "Verde", hex: "#10b981" },
    { id: "amber", label: "Âmbar", hex: "#f59e0b" },
    { id: "rose", label: "Rosa", hex: "#f43f5e" },
    { id: "purple", label: "Roxo", hex: "#a855f7" },
    { id: "slate", label: "Cinza", hex: "#64748b" }
  ],

  // O Quadro põe aqui a paleta de capas do projeto, que a pessoa pode ter mudado
  projectPalette: null,
  palette() { return this.projectPalette?.() || this.COLORS; },

  /* ---------- conta-gotas e recentes ---------- */
  RECENT_KEY: "paperdash-cores-recentes", // vai no backup, com as configurações gerais
  MAX_RECENT: 8,
  DROPPER: '<path d="M14 6l4 4M13 7l-8.5 8.5L3.5 20.5l5-1L17 11M14.5 3.8a2.3 2.3 0 0 1 3.3 0l2.4 2.4a2.3 2.3 0 0 1 0 3.3L18 11.7 12.3 6z"/>',

  // Só o Chrome e o Edge deixam a página pegar uma cor da tela; sem isso, o botão não aparece
  get canPick() { return typeof window.EyeDropper === "function"; },

  // A mais nova primeiro
  recent() {
    try {
      const list = JSON.parse(localStorage.getItem(this.RECENT_KEY));
      return Array.isArray(list) ? list.map((c) => this.normalizeHex(c)).filter(Boolean).slice(0, this.MAX_RECENT) : [];
    } catch (_) {
      return [];
    }
  },

  // A ordem em que aparecem nos menus: depois das cores normais, a mais nova por último
  captured() { return this.recent().reverse(); },

  forget(hex) {
    const gone = this.normalizeHex(hex);
    this._store(this.recent().filter((c) => c !== gone));
  },

  _remember(hex) {
    this._store([hex, ...this.recent().filter((c) => c !== hex)].slice(0, this.MAX_RECENT));
  },

  _store(list) {
    try { localStorage.setItem(this.RECENT_KEY, JSON.stringify(list)); } catch (_) {}
    if (typeof Event === "function") window.dispatchEvent?.(new Event("paperdash:cores"));
  },

  _capture: null, // AbortController da captura em andamento

  // Chame direto no clique: o navegador exige. Devolve a cor, ou null se a pessoa desistir
  async pick() {
    if (!this.canPick || this._capture) return null;
    const capture = this._capture = new AbortController();
    // O Esc cancela só a captura: não chega às janelas e menus de baixo
    const hold = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); } };
    window.addEventListener("keydown", hold, true);
    try {
      const result = await new window.EyeDropper().open({ signal: capture.signal });
      const hex = this.normalizeHex(result?.sRGBHex);
      if (hex) this._remember(hex);
      return hex;
    } catch (err) {
      if (err?.name !== "AbortError") console.warn("Conta-gotas:", err);
      return null;
    } finally {
      window.removeEventListener("keydown", hold, true);
      this._capture = null;
    }
  },

  _dropperButton(className) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.title = "Conta-gotas: pegar uma cor da tela";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = `<svg fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${this.DROPPER}</svg>`;
    return button;
  },

  _armed: null, // { button, off }: a capturada que está mostrando o ×
  disarm() {
    this._armed?.off();
    this._armed = null;
  },

  _arm(button) {
    this.disarm();
    button.classList.add("is-armed");
    button.setAttribute("aria-label", `Apagar a cor ${button.getAttribute("data-color")}`);
    const outside = (e) => { if (e.target !== button) this.disarm(); };
    const escape = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation(); // o Esc só desarma: a janela e o menu de baixo ficam
      this.disarm();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape, true);
    this._armed = {
      button,
      off: () => {
        button.classList.remove("is-armed");
        button.setAttribute("aria-label", `Cor capturada ${button.getAttribute("data-color")}`);
        document.removeEventListener("pointerdown", outside, true);
        window.removeEventListener("keydown", escape, true);
      }
    };
  },

  _forgetArmed(hex) {
    this.disarm();
    this.forget(hex);
  },

  // Uma cor capturada: clicar usa; segurar meio segundo (ou Delete) apaga
  _recentButton(hex, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pd-color-recent";
    button.setAttribute("aria-label", `Cor capturada ${hex}`);
    button.title = `${hex} · segure para apagar`;
    button.setAttribute("data-color", hex);
    button.style.background = hex;
    let timer = 0, held = false;
    const stop = () => clearTimeout(timer);
    button.addEventListener("pointerdown", (e) => {
      held = false;
      stop();
      if (!e.button && this._armed?.button !== button) timer = setTimeout(() => { held = true; this._arm(button); }, 500);
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(type, stop);
    button.addEventListener("contextmenu", (e) => e.preventDefault()); // o toque longo não abre o menu do navegador
    button.addEventListener("keydown", (e) => {
      if (e.key !== "Delete") return;
      e.preventDefault();
      e.stopPropagation();
      this._forgetArmed(hex);
    });
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      if (held) held = false; // o clique que solta o toque longo não escolhe
      else if (this._armed?.button === button) this._forgetArmed(hex);
      else onClick(hex);
    });
    return button;
  },

  /* Em uma faixa de cores prontas: [normais][capturadas][+][conta-gotas], tudo aplicando na hora. current: a cor em uso.
     skip: as normais, para não repetir. before: o botão "+" (se não vier, é procurado na faixa). Devolve algo com
     style.setProperty, para o tamanho das bolinhas (--pd-color-size) */
  strip(container, { current = null, onApply, skip = [], before = null }) {
    this.disarm();
    container.querySelectorAll(".pd-color-strip").forEach((old) => old.remove());
    const normal = new Set(skip.map((c) => this.normalizeHex(c)));
    const list = this.captured().filter((c) => !normal.has(c));
    if (!list.length && !this.canPick) return null;
    const plus = before || [...container.children].find((c) => c.matches('[data-add], [data-do="add"], .is-add, .is-custom, label') || c.querySelector('.is-add, .is-custom, input[type="color"]'));

    const wrap = () => {
      const span = document.createElement("span");
      span.className = "pd-color-strip";
      return span;
    };
    const colors = wrap(), tool = wrap();
    for (const hex of list) {
      const button = this._recentButton(hex, onApply);
      if (hex === this.normalizeHex(current)) button.classList.add("is-current");
      colors.appendChild(button);
    }
    if (this.canPick) {
      const dropper = this._dropperButton("pd-color-dropper-round");
      dropper.addEventListener("click", async (e) => {
        e.stopPropagation();
        dropper.setAttribute("aria-pressed", "true");
        const hex = await this.pick();
        dropper.setAttribute("aria-pressed", "false");
        if (hex) onApply(hex);
      });
      tool.appendChild(dropper);
    }
    if (plus) {
      container.insertBefore(colors, plus);
      container.insertBefore(tool, plus.nextSibling);
    } else {
      container.appendChild(colors);
      container.appendChild(tool);
    }
    return { style: { setProperty: (name, value) => { colors.style.setProperty(name, value); tool.style.setProperty(name, value); } } };
  },

  // Um <input type="color"> passa a abrir a janelinha; "Aplicar" muda o valor e dispara input e change, como o do navegador
  field(input) {
    if (!input || input.getAttribute("data-pd-color")) return;
    input.setAttribute("data-pd-color", "1");
    input.addEventListener("click", (e) => {
      e.preventDefault();
      if (input.disabled) return;
      this.open({
        title: input.getAttribute("aria-label") || "Escolher cor",
        initialHex: input.value,
        anchorEl: input.closest("label") || input,
        onApply: (hex) => {
          input.value = hex;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    });
  },

  fields(root) {
    root?.querySelectorAll?.('input[type="color"]').forEach((input) => this.field(input));
  },

  /* ---------- contas ---------- */
  normalizeHex(str) {
    if (typeof str !== "string") return null;
    let s = str.trim();
    if (!s.startsWith("#")) s = `#${s}`;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    }
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : null;
  },

  hexToRgb(hex) {
    const h = this.normalizeHex(hex) || "#6366f1";
    return {
      r: parseInt(h.slice(1, 3), 16),
      g: parseInt(h.slice(3, 5), 16),
      b: parseInt(h.slice(5, 7), 16)
    };
  },

  rgbToHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    return `#${[clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, "0")).join("")}`;
  },

  hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return {
      r: Math.round((r + m) * 255),
      g: Math.round((g + m) * 255),
      b: Math.round((b + m) * 255)
    };
  },

  rgbToHsv(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rn) h = 60 * (((gn - bn) / d) % 6);
      else if (max === gn) h = 60 * ((bn - rn) / d + 2);
      else h = 60 * ((rn - gn) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : d / max;
    return { h, s, v: max };
  },

  /* ---------- janela ---------- */
  _open: null, // { el, cleanup }
  get isOpen() { return !!this._open; },

  close() {
    if (!this._open) return;
    this.disarm();
    this._capture?.abort();
    const { el, cleanup } = this._open;
    if (typeof cleanup === "function") cleanup();
    el?.remove();
    this._open = null;
  },

  // onApply recebe a cor em hexadecimal; anchorEl: o botão de onde a janela sai
  open({ title = "Escolher cor", initialHex = "#6366f1", anchorEl = null, onApply = null }) {
    this.close();
    const startHex = this.normalizeHex(initialHex) || "#6366f1";
    const startRgb = this.hexToRgb(startHex);
    let { h, s, v } = this.rgbToHsv(startRgb.r, startRgb.g, startRgb.b);

    const pop = document.createElement("div");
    pop.className = "kb-color-popover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", title);
    pop.innerHTML = `
      <div class="kb-color-head">
        <span class="kb-color-title">${escapeHtml(title)}</span>
        <button type="button" class="kb-color-close" data-cp-cancel aria-label="Fechar">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="kb-color-sv" data-cp-sv>
        <div class="kb-color-thumb" data-cp-sv-thumb></div>
      </div>
      <div class="kb-color-hue" data-cp-hue>
        <div class="kb-color-thumb" data-cp-hue-thumb></div>
      </div>
      <div class="kb-color-recents" data-cp-recents hidden></div>
      <div class="kb-color-fields">
        <div class="kb-color-hex-row">
          <div class="kb-color-preview" data-cp-preview></div>
          <div class="kb-color-field grow">
            <label>HEX</label>
            <input type="text" data-cp-hex maxlength="7" spellcheck="false" />
          </div>
        </div>
        <div class="kb-color-rgb-row">
          <div class="kb-color-field"><label>R</label><input type="number" min="0" max="255" data-cp-r /></div>
          <div class="kb-color-field"><label>G</label><input type="number" min="0" max="255" data-cp-g /></div>
          <div class="kb-color-field"><label>B</label><input type="number" min="0" max="255" data-cp-b /></div>
        </div>
      </div>
      <div class="kb-color-foot">
        <button type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition" data-cp-cancel>Cancelar</button>
        <button type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition" data-cp-apply>Aplicar</button>
      </div>
    `;
    document.body.appendChild(pop);

    const recentsEl = pop.querySelector("[data-cp-recents]");
    let shown = () => {}; // marca a recente igual à cor atual; definida mais abaixo
    let useColor = () => {};
    const drawRecents = () => {
      this.disarm();
      const list = this.captured();
      recentsEl.hidden = !list.length;
      recentsEl.innerHTML = '<div class="kb-color-recents-label">Conta-gotas</div><div class="kb-color-recents-list"></div>';
      const box = recentsEl.querySelector(".kb-color-recents-list");
      for (const hex of list) box.appendChild(this._recentButton(hex, (c) => useColor(c)));
    };
    drawRecents();
    // Cor apagada ou capturada em outro lugar: a faixa acompanha
    const onColors = () => { drawRecents(); shown(pop.querySelector("[data-cp-hex]").value); };
    window.addEventListener("paperdash:cores", onColors);

    // Posicionamento clamped à viewport
    const pw = pop.offsetWidth || 272;
    const ph = pop.offsetHeight || 340;
    if (anchorEl && typeof anchorEl.getBoundingClientRect === "function") {
      const r = anchorEl.getBoundingClientRect();
      let left = r.left + r.width / 2 - pw / 2;
      let top = r.bottom + 8;
      if (top + ph > window.innerHeight - 12) top = r.top - ph - 8;
      left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
      top = Math.max(8, Math.min(window.innerHeight - ph - 8, top));
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    } else {
      pop.style.left = `${Math.max(8, Math.round((window.innerWidth - pw) / 2))}px`;
      pop.style.top = `${Math.max(8, Math.round((window.innerHeight - ph) / 2))}px`;
    }

    const svEl = pop.querySelector("[data-cp-sv]");
    const svThumb = pop.querySelector("[data-cp-sv-thumb]");
    const hueEl = pop.querySelector("[data-cp-hue]");
    const hueThumb = pop.querySelector("[data-cp-hue-thumb]");
    const previewEl = pop.querySelector("[data-cp-preview]");
    const hexInp = pop.querySelector("[data-cp-hex]");
    const rInp = pop.querySelector("[data-cp-r]");
    const gInp = pop.querySelector("[data-cp-g]");
    const bInp = pop.querySelector("[data-cp-b]");

    const currentHex = () => {
      const rgb = this.hsvToRgb(h, s, v);
      return this.rgbToHex(rgb.r, rgb.g, rgb.b);
    };

    const syncUI = (skipInput = null) => {
      const pureRgb = this.hsvToRgb(h, 1, 1);
      svEl.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, rgb(${pureRgb.r},${pureRgb.g},${pureRgb.b}))`;
      svThumb.style.left = `${s * 100}%`;
      svThumb.style.top = `${(1 - v) * 100}%`;
      hueThumb.style.left = `${(h / 360) * 100}%`;
      const rgb = this.hsvToRgb(h, s, v);
      const hex = this.rgbToHex(rgb.r, rgb.g, rgb.b);
      previewEl.style.backgroundColor = hex;
      if (skipInput !== "hex") {
        hexInp.value = hex;
        hexInp.classList.remove("is-invalid");
      }
      if (skipInput !== "rgb") {
        rInp.value = String(rgb.r);
        gInp.value = String(rgb.g);
        bInp.value = String(rgb.b);
      }
      shown(hex);
    };

    shown = (hex) => recentsEl.querySelectorAll(".pd-color-recent").forEach((b) => b.classList.toggle("is-current", b.getAttribute("data-color") === hex));
    // Só preenche a janela: quem vale é o "Aplicar"
    useColor = (hex) => {
      const rgb = this.hexToRgb(hex);
      ({ h, s, v } = this.rgbToHsv(rgb.r, rgb.g, rgb.b));
      syncUI();
    };

    if (this.canPick) {
      const dropper = this._dropperButton("kb-color-dropper");
      pop.querySelector(".kb-color-hex-row").appendChild(dropper);
      dropper.addEventListener("click", async () => {
        dropper.setAttribute("aria-pressed", "true");
        const hex = await this.pick();
        dropper.setAttribute("aria-pressed", "false");
        if (!hex || !pop.isConnected) return;
        useColor(hex);
        previewEl.classList.remove("is-new");
        void previewEl.offsetWidth; // recomeça o pulso
        previewEl.classList.add("is-new");
        recentsEl.querySelectorAll(".pd-color-recent").forEach((b) => b.classList.toggle("is-new", b.getAttribute("data-color") === hex));
        // A faixa pode ter acabado de aparecer: a janela não pode passar do fim da tela
        const over = pop.getBoundingClientRect().bottom - (window.innerHeight - 8);
        if (over > 0) pop.style.top = `${Math.max(8, parseFloat(pop.style.top) - over)}px`;
      });
    }

    const bindDrag = (el, onChange) => {
      const update = (ev) => {
        const rect = el.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
        const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, rect.height)));
        onChange(x, y);
        syncUI();
      };
      el.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        try { el.setPointerCapture(ev.pointerId); } catch (_) {}
        update(ev);
        const onMove = (me) => update(me);
        const onUp = () => {
          el.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerup", onUp);
          el.removeEventListener("pointercancel", onUp);
        };
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", onUp);
        el.addEventListener("pointercancel", onUp);
      });
    };

    bindDrag(svEl, (x, y) => { s = x; v = 1 - y; });
    bindDrag(hueEl, (x) => { h = Math.min(359.99, x * 360); });

    hexInp.addEventListener("input", () => {
      const norm = this.normalizeHex(hexInp.value);
      if (!norm) {
        hexInp.classList.add("is-invalid");
        return;
      }
      hexInp.classList.remove("is-invalid");
      const rgb = this.hexToRgb(norm);
      ({ h, s, v } = this.rgbToHsv(rgb.r, rgb.g, rgb.b));
      syncUI("hex");
    });

    const onRgbInput = () => {
      const clamp = (val) => Math.max(0, Math.min(255, parseInt(val, 10) || 0));
      const r = clamp(rInp.value);
      const g = clamp(gInp.value);
      const b = clamp(bInp.value);
      ({ h, s, v } = this.rgbToHsv(r, g, b));
      syncUI("rgb");
    };
    rInp.addEventListener("input", onRgbInput);
    gInp.addEventListener("input", onRgbInput);
    bInp.addEventListener("input", onRgbInput);

    pop.querySelectorAll("[data-cp-cancel]").forEach(btn => {
      btn.addEventListener("click", () => this.close());
    });
    pop.querySelector("[data-cp-apply]").addEventListener("click", () => {
      const hex = currentHex();
      this.close();
      if (typeof onApply === "function") onApply(hex);
    });

    const onDocDown = (ev) => {
      // O clique que pega a cor não é um clique fora
      if (!this._capture && !pop.contains(ev.target) && ev.target !== anchorEl && !anchorEl?.contains?.(ev.target)) {
        this.close();
      }
    };
    setTimeout(() => document.addEventListener("pointerdown", onDocDown, true), 0);

    this._open = {
      el: pop,
      cleanup: () => {
        document.removeEventListener("pointerdown", onDocDown, true);
        window.removeEventListener("paperdash:cores", onColors);
      }
    };
    syncUI();
  },
};
window.ColorPicker = ColorPicker;
