/* Seletor de cores do app: a janelinha com a paleta, o hexadecimal e o RGB. Usado pelo Quadro, pela Lousa, pelo SPICE e pela
   Modelagem 3D. O visual está em css/componentes/seletor-de-cor.css. */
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
    };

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
      if (!pop.contains(ev.target) && ev.target !== anchorEl) {
        this.close();
      }
    };
    setTimeout(() => document.addEventListener("pointerdown", onDocDown, true), 0);

    this._open = {
      el: pop,
      cleanup: () => document.removeEventListener("pointerdown", onDocDown, true)
    };
    syncUI();
  },
};
window.ColorPicker = ColorPicker;
