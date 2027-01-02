// Menus de configurações, ajuda e exportação, botões da mesa e janelas do estúdio 3D.
// Completa o window.Model3DStudio.
Object.assign(window.Model3DStudio, {
  // Botões deitados na mesa: cada um se liga ou desliga nas configurações (guardam-se os desligados)
  TABLE_BUTTONS: [["assembly", "Montagens", "Modelo principal e subpeças",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"><path d="M84 112l44 24v48l-44 24-44-24v-48zM40 136l44 24 44-24M84 160v48M172 112l44 24v48l-44 24-44-24v-48zM128 136l44 24 44-24M172 160v48"/><path d="M128 40l44 24v48l-44 24-44-24V64zM84 64l44 24 44-24M128 88v48" stroke="#fbbf24"/></g></svg>'],
    ["intersect", "Interseção (no esboço)", "Traz o corte das peças pelo plano (I)",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="M128 40l68 38v34M128 40L60 78v34M60 148v30l68 38 68-38v-30"/><path d="M32 130h192" stroke="#fbbf24" stroke-width="20"/></g></svg>'],
    ["center", "Centralizar peças", "Junta as peças no meio da mesa",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><path fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" d="M128 36v46M106 62l22 22 22-22M128 220v-46M106 194l22-22 22 22M36 128h46M62 106l22 22-22 22M220 128h-46M194 106l-22 22 22 22"/><circle cx="128" cy="128" r="17" fill="#fff"/></svg>'],
    ["import", "Importar SVG/DXF (no esboço)", "Traz o desenho de um arquivo para o esboço",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="M56 160v36a16 16 0 0 0 16 16h112a16 16 0 0 0 16-16v-36"/><path d="M128 40v120M84 118l44 44 44-44" stroke="#fbbf24" stroke-width="20"/></g></svg>'],
    ["params", "Parâmetros", "Medidas com nome, para usar nas cotas",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"><path d="M122 56c-28-8-40 6-44 34l-14 96c-4 22-14 28-30 22M50 108h62"/><path d="M134 116l72 80M206 116l-72 80" stroke="#fbbf24" stroke-width="20"/></g></svg>'],
    ["time", "Animação", "Linha do tempo: peças, juntas, câmera e parâmetros",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><circle cx="128" cy="128" r="84"/><path d="M108 90v76l60-38z" fill="#fbbf24" stroke="#fbbf24"/></g></svg>']],

  hiddenTableButtons() {
    try { return JSON.parse(localStorage.getItem("paperdash-model3d-table-hidden")) || []; } catch (_) { return []; }
  },

  tableButtonOn(id) { return !this.hiddenTableButtons().includes(id); },

  toggleTableButton(button) {
    const id = button.dataset.button;
    const on = this.tableButtonOn(id);
    const hidden = this.hiddenTableButtons().filter((i) => i !== id);
    localStorage.setItem("paperdash-model3d-table-hidden", JSON.stringify(on ? [...hidden, id] : hidden));
    button.setAttribute("aria-checked", String(!on));
    this.refresh();
    if (this.sketch) this.drawSketch();
  },

  toggleSettingsMenu(force) {
    const menu = this.root?.querySelector(".m3d-settings .m3d-menu");
    if (!menu) return;
    const open = force ?? menu.hidden;
    menu.hidden = !open;
    const font = open && menu.querySelector(".m3d-font");
    if (font) window.PDFonts?.row?.("model3d", font);
    this.root.querySelector('[data-act="settings"]').setAttribute("aria-expanded", String(open));
  },

  toggleHelpMenu(force) {
    const menu = this.root?.querySelector(".m3d-help-menu");
    if (!menu) return;
    const open = force ?? menu.hidden;
    if (open) menu.innerHTML = this.shortcutsHelp();
    menu.hidden = !open;
    this.root.querySelector('[data-act="help"]').setAttribute("aria-expanded", String(open));
  },

  toggleExportMenu(force) {
    const menu = this.root?.querySelector(".m3d-menu");
    if (!menu) return;
    const open = force ?? menu.hidden;
    menu.hidden = !open;
    // Como no SPICE: a seta mostra se a Lousa fica acima ou abaixo da Modelagem 3D na barra lateral
    const ids = getOrderedModules().map((m) => m.id);
    const label = menu.querySelector('[data-act="to-board"] b');
    if (label) {
      // Lousa oculta nas configurações: a opção fica apagada, com um traço no lugar da seta
      const off = isNavTabHidden("lousa"), option = label.parentElement;
      label.textContent = `${off ? "—" : ids.indexOf("lousa") < ids.indexOf("model3d") ? "↑" : "↓"} Lousa`;
      option.setAttribute("aria-disabled", String(off));
      option.title = off ? "A Lousa está oculta. Ative-a em Configurações para enviar." : "Enviar este modelo para a Lousa";
    }
    this.root.querySelector('[data-act="export"]').setAttribute("aria-expanded", String(open));
  },

  // Peças, Propriedades e Versões: ícones no menu superior que abrem como janelas
  togglePanel(key, open) {
    const win = (this.windows[key] ||= {});
    win.open = open ?? !win.open;
    this.saveWindows();
    this.refresh();
  },

  saveWindows() {
    localStorage.setItem("paperdash-model3d-windows", JSON.stringify(this.windows));
  },

  // `body`: o texto, ou a função que o monta. Janela fechada não é montada: isso levava a maior parte do tempo de escolher ou mover uma
  // peça. Ao abrir, ela é preenchida
  fillPanel(key, title, body) {
    const panel = this.root.querySelector(`.m3d-${key}`);
    const open = !!this.windows[key]?.open;
    panel.classList.toggle("docked", !open);
    const icon = this.root.querySelector(`[data-dock="${key}"]`);
    icon.classList.toggle("on", open);
    icon.setAttribute("aria-pressed", String(open));
    this.placeWindow(key);
    if (!open) return;
    if (typeof body === "function") body = body();
    const box = panel.querySelector(".m3d-side-body"), before = this.filled.get(panel);
    if (box && before?.title === title && !this.typedIn(box)) {
      if (before.body !== body) this.patchHTML(box, body);
      this.filled.set(panel, { title, body });
      return;
    }
    this.filled.set(panel, { title, body });
    const scroll = box?.scrollTop || 0;
    panel.innerHTML = `
      <div class="m3d-side-head">
        <h3>${title}</h3>
        <button type="button" class="m3d-close" data-close="${key}" title="Guardar no menu superior" aria-label="Guardar ${title} no menu superior">✕</button>
      </div>
      <div class="m3d-side-body">${body}</div>
      <span class="m3d-grip" aria-hidden="true"></span>`;
    panel.querySelector(".m3d-side-body").scrollTop = scroll;
  },

  filled: new WeakMap(), // janela → o que foi posto nela por último

  // Há algo digitado ou em foco? Nesse caso a janela é refeita inteira: um valor recusado volta ao anterior e o foco sai do campo
  typedIn(box) {
    const active = document.activeElement;
    if (box.contains(active) && !active.matches("button")) return true;
    for (const field of box.querySelectorAll("input, textarea, select")) {
      if (field.matches("select") ? [...field.options].some((o) => o.selected !== o.defaultSelected) : field.value !== field.defaultValue || field.checked !== field.defaultChecked) return true;
    }
    return false;
  },

  // Troca só os pedaços que mudaram: numa lista de 400 linhas, escolher uma peça mexe em duas
  patchHTML(box, html) {
    const next = document.createElement("template");
    next.innerHTML = html;
    const patch = (old, fresh) => {
      const a = [...old.childNodes], b = [...fresh.childNodes];
      let start = 0, tail = 0;
      const least = Math.min(a.length, b.length);
      // Mesmo número de linhas: compara uma a uma. Senão, troca o miolo entre o começo e o fim iguais
      if (a.length !== b.length) {
        while (start < least && a[start].isEqualNode(b[start])) start++;
        while (tail < least - start && a[a.length - 1 - tail].isEqualNode(b[b.length - 1 - tail])) tail++;
        a.slice(start, a.length - tail).forEach((node) => node.remove());
        const rest = a[a.length - tail] || null;
        b.slice(start, b.length - tail).forEach((node) => old.insertBefore(node, rest));
        return;
      }
      a.forEach((node, i) => {
        if (node.isEqualNode(b[i])) return;
        const holder = node.nodeType === 1 && node.childElementCount > 0 && !node.matches("svg") && !node.querySelector("input, select, textarea") && node.cloneNode(false).isEqualNode(b[i].cloneNode(false));
        if (holder) patch(node, b[i]); else node.replaceWith(b[i]);
      });
    };
    patch(box, next.content);
    // Refazer a janela inteira tirava o foco do botão clicado
    if (box.contains(document.activeElement)) document.activeElement.blur();
  },

  // Posição e tamanho das janelas viram variáveis CSS (ignoradas na tela estreita)
  placeWindow(key) {
    const panel = this.root.querySelector(`.m3d-${key}`);
    for (const [prop, value] of Object.entries(this.windows[key] || {})) {
      if (prop !== "open") panel.style.setProperty(`--${prop}`, `${value}px`);
    }
  },

  // Arrasta um ícone para a cena, move uma janela pelo título ou redimensiona pelo canto
  startWindowDrag(e) {
    const dock = e.target.closest("[data-dock]");
    const handle = e.target.closest(".m3d-grip, .m3d-side-head");
    if (!(dock || handle) || e.button !== 0 || (handle && e.target.closest("button"))) return;
    if (window.matchMedia("(max-width: 800px)").matches) return;
    const key = dock ? dock.dataset.dock : ["tree", "props", "history", "branches"].find((k) => handle.closest(".m3d-side").classList.contains(`m3d-${k}`));
    const panel = this.root.querySelector(`.m3d-${key}`);
    const area = panel.parentElement;
    const source = dock || panel;
    const resize = !!handle?.classList.contains("m3d-grip");
    const start = { px: e.clientX, py: e.clientY, x: panel.offsetLeft, y: panel.offsetTop, w: panel.offsetWidth, h: panel.offsetHeight };
    const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)));
    let moved = false, docking = false;
    e.preventDefault();
    source.setPointerCapture(e.pointerId);
    const front = () => area.querySelectorAll(".m3d-side").forEach((el) => el.classList.toggle("front", el === panel));
    if (!dock) front();
    const move = (ev) => {
      const dx = ev.clientX - start.px, dy = ev.clientY - start.py;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        if (dock) {
          const win = (this.windows[key] ||= {});
          win.h ||= Math.min(360, area.clientHeight - 16);
          this.togglePanel(key, true);
          front();
        }
      }
      const geo = { ...this.windows[key] };
      // Soltar em cima do menu superior guarda a janela
      docking = !resize && ev.clientY < area.getBoundingClientRect().top;
      panel.classList.toggle("docking", docking);
      if (resize) {
        Object.assign(geo, { x: start.x, y: start.y });
        geo.w = clamp(start.w + dx, 160, area.clientWidth - start.x);
        geo.h = clamp(start.h + dy, 120, area.clientHeight - start.y);
      } else {
        const rect = area.getBoundingClientRect();
        const x = dock ? ev.clientX - rect.left - panel.offsetWidth / 2 : start.x + dx;
        const y = dock ? ev.clientY - rect.top - 16 : start.y + dy;
        geo.x = clamp(x, 0, area.clientWidth - panel.offsetWidth);
        geo.y = clamp(y, 0, area.clientHeight - 130);
      }
      this.windows[key] = geo;
      this.placeWindow(key);
    };
    const end = () => {
      source.removeEventListener("pointermove", move);
      panel.classList.remove("docking");
      if (!moved) return;
      if (dock) this.dockClickUntil = Date.now() + 300;
      if (docking) this.togglePanel(key, false);
      else this.saveWindows();
    };
    source.addEventListener("pointermove", move);
    source.addEventListener("lostpointercapture", end, { once: true });
  },
});
