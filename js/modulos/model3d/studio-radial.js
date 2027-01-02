// Menu circular do estúdio 3D, o mesmo da Lousa, e as formas que ele oferece.
// Completa o window.Model3DStudio.
Object.assign(window.Model3DStudio, {
  shapeItems() {
    // Cada forma aparece como um sólido sombreado: claro em cima, escuro do lado
    const [light, mid, dark] = ["#c7d2fe", "#6366f1", "#4338ca"];
    const icons = {
      box: `<path fill="${light}" d="M12 3l8 4.5-8 4.5-8-4.5z"/><path fill="${mid}" d="M4 7.5l8 4.5v9l-8-4.5z"/><path fill="${dark}" d="M20 7.5L12 12v9l8-4.5z"/>`,
      cylinder: `<path fill="${mid}" d="M5 6v12c0 1.7 3.1 3 7 3V6z"/><path fill="${dark}" d="M19 6v12c0 1.7-3.1 3-7 3V6z"/><ellipse fill="${light}" cx="12" cy="6" rx="7" ry="3"/>`,
      sphere: `<defs><radialGradient id="m3d-ball" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#eef2ff"/><stop offset="0.45" stop-color="${mid}"/><stop offset="1" stop-color="#312e81"/></radialGradient></defs><circle fill="url(#m3d-ball)" cx="12" cy="12" r="9.5"/>`,
      cone: `<path fill="${mid}" d="M12 3L5 18c0 1.7 3.1 3 7 3z"/><path fill="${dark}" d="M12 3l7 15c0 1.700-3.100 3-7 3z"/>`,
      coil: `<path fill="none" stroke="${dark}" stroke-width="2.6" stroke-linecap="round" d="M6 6c0 2 12 2 12 0M6 11c0 3 12 3 12 0M6 16c0 3 12 3 12 0"/><path fill="none" stroke="${light}" stroke-width="2.6" stroke-linecap="round" d="M6 6c0-3 12-3 12 0 0 3-12 3-12 5s12 2 12 5-12 3-12 5"/>`,
      torus: `<path fill="${mid}" fill-rule="evenodd" d="M12 5c5.800 0 10.500 3.100 10.500 7s-4.700 7-10.500 7S1.500 15.900 1.500 12 6.200 5 12 5zm0 4.800c-2.200 0-4 1-4 2.200s1.800 2.200 4 2.200 4-1 4-2.200-1.800-2.200-4-2.200z"/><path fill="${dark}" d="M1.5 12c0 3.9 4.700 7 10.500 7s10.500-3.100 10.500-7c-1 2.800-5.300 4.6-10.500 4.6S2.500 14.800 1.500 12z"/><path fill="none" stroke="${light}" stroke-width="1.6" stroke-linecap="round" d="M5 9.5c1.500-1.500 4-2.400 7-2.400"/>`,
    };
    return Object.entries(this.SHAPES).map(([id, shape]) => [id, shape.label, icons[id]]);
  },

  openShapeMenu(x, y) {
    this.openRadial(x, y, [...this.shapeItems(),
      ["sketch", "Desenhar esboço", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"],
      ["form", "Forma livre", this.SOLID_ICONS.form],
      ["construct", "Construção (plano, eixo, ponto)", this.SOLID_ICONS.construct],
      ["electronics", "Eletrônica (SPICE 3D)", this.ELECTRONICS_ICON || "M7 7h10v10H7zM9 3v4M12 3v4M15 3v4M9 17v4M12 17v4M15 17v4M3 9h4M3 12h4M3 15h4M17 9h4M17 12h4M17 15h4"],
      ["import", "Importar (STL, OBJ, 3MF, STEP)", "M12 4v11M7.5 11L12 15.5 16.5 11M4 17v3h16v-3"],
      ...(this.otherModels?.().length ? [["component", "Inserir outro modelo", "M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM7.5 14v6M4.5 17h6"]] : [])],
      (type) => (type === "form" ? this.openFormMenu(x, y, () => this.openShapeMenu(x, y)) : type === "construct" ? this.openConstructMenu(x, y, null, () => this.openShapeMenu(x, y)) : type === "electronics" ? this.openElectronicsMenu(x, y, () => this.openShapeMenu(x, y)) : type === "component" ? this.openComponentMenu(x, y) : type === "sketch" ? this.startSketch() : type === "import" ? this.importSTL() : this.addShape(type)), undefined, false, "main");
  },

  // Menu circular igual ao da Lousa (mesmas classes .pdf-radial-*, medidas e animação)
  // `page` liga o menu à personalização (radial-config.js); `sub` vem de um submenu
  openRadial(x, y, items, onChoose, active, disabled, page, sub) {
    this.closeRadial(true);
    // Um atalho só quer saber o que este menu ofereceria agora, sem mostrá-lo
    if (this.radialProbe) return this.radialProbe.push({ items, onChoose, disabled });
    const layout = page && this.radialLayout ? this.radialLayout(page, items, onChoose)
      : { list: items.map((item) => ({ item, run: () => onChoose(item[0]) })), next: null };
    const entries = new Map(layout.list.map((e) => [e.item[0], e]));
    const open = (target) => this.openRadial(x, y, items, onChoose, active, disabled, target, { back: () => this.openRadial(x, y, items, onChoose, active, disabled, page, sub) });
    const next = layout.next && this.radialLayout(layout.next, items, onChoose).list.length ? layout.next : null;
    const menu = document.createElement("div");
    menu.id = "m3d-context-menu";
    menu.className = "fixed z-50 touch-none";
    menu.setAttribute("data-open", "false");
    const activeList = [].concat(active);
    const SLOT_KEYS = { Shift: "Shift", Control: "Ctrl", Alt: "Alt" };
    const variantsOf = (id) => (items.variants || (page === "part" || page === "multi" || page === "element" ? null : this.TOOL_VARIANTS))?.[id];
    const slotSpots = [];
    const itemsHtml = layout.list.map(({ item: [mode, label, path] }, i) => {
      const angle = -Math.PI / 2 + i * (Math.PI * 2 / layout.list.length);
      const at = (r) => [(Math.cos(angle) * r).toFixed(2), (Math.sin(angle) * r).toFixed(2)];
      const [rx, ry] = at(78), [rxh, ryh] = at(86);
      const vars = variantsOf(mode);
      if (vars) {
        const keys = Object.keys(vars);
        slotSpots.push({ id: mode, angle, keys, vars, dots: keys.map((k) => (activeList.includes(vars[k][0]) ? "is-active" : "")) });
      }
      return `<button type="button" class="pdf-radial-item" data-item-id="${mode}" data-label="${label}" data-active="${activeList.includes(mode)}" data-hovered="false"
        ${disabled ? "disabled" : ""} title="${label}" aria-label="${label}" style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px;">
        ${this.radialInner(path)}
      </button>`;
    }).join("");
    const slotDotsHtml = window.radialSlotDots ? window.radialSlotDots(slotSpots) : "";
    const hubLabel = sub ? "Voltar" : "Fechar menu";
    const hubStyle = next ? ' style="width:34px; height:34px;"' : "";
    menu.innerHTML = `<div class="pdf-radial-ring"></div>${itemsHtml}${slotDotsHtml}
      <div class="pdf-radial-hub"${next ? ' style="gap:6px;"' : ""}>
        <button type="button" class="pdf-radial-hub-btn" data-item-id="hub" data-label="${hubLabel}" data-hovered="false" title="${hubLabel}" aria-label="${hubLabel}"${hubStyle}>
          ${sub ? `<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
            : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`}
        </button>
        ${next ? `<button type="button" class="pdf-radial-hub-btn" data-item-id="next" data-label="${this.radialPageLabel(next)}" data-hovered="false" title="${this.radialPageLabel(next)}"${hubStyle}>
          <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>
        </button>` : ""}
      </div>
      <div class="pdf-radial-caption" data-visible="false"></div>`;
    const half = 112, margin = 14;
    const clamp = (v, max) => Math.min(Math.max(v, half + margin), max - half - margin);
    menu.style.left = `${Math.round(clamp(x, window.innerWidth) - half)}px`;
    menu.style.top = `${Math.round(clamp(y, window.innerHeight) - half)}px`;

    // Shift, Ctrl ou Alt sobre um botão com variantes troca o botão enquanto a tecla estiver apertada
    let hovered = null, over = null, worn = null, wornKey = null;
    // Um menu pode trazer as próprias variantes (items.variants); sem elas, valem as das ferramentas do esboço
    const variant = (id, key) => variantsOf(id)?.[key];
    const keyOf = (e) => (e.shiftKey ? "Shift" : e.ctrlKey ? "Control" : e.altKey ? "Alt" : null);
    const dotGroups = [...menu.querySelectorAll(":scope > .radial-slot-dots > g")];
    const syncSlotDots = () => {
      slotSpots.forEach((spot, si) => {
        const g = dotGroups[si];
        if (!g) return;
        const circles = g.querySelectorAll("circle");
        spot.keys.forEach((k, ki) => {
          const c = circles[ki];
          if (!c) return;
          const isOn = worn?.dataset.itemId === spot.id && wornKey === k;
          const isActive = !isOn && activeList.includes(spot.vars[k][0]);
          c.setAttribute("class", isOn ? "is-on" : isActive ? "is-active" : "");
        });
      });
    };
    const slotCaption = (btn) => {
      if (!btn) return "";
      const base = btn.dataset.label || "";
      if (worn === btn) return base;
      const vars = variantsOf(btn.dataset.itemId);
      if (!vars) return base;
      return [base, ...Object.entries(vars).map(([k, v]) => `${SLOT_KEYS[k] || k}: ${v[1]}`)].join(" · ");
    };
    const wear = (key) => {
      const next = over && variant(over.dataset.itemId, key) ? over : null;
      if (next === worn && (!next || key === wornKey)) return;
      if (worn && worn !== next) this.swapRadialItem(menu, worn, entries.get(worn.dataset.itemId).item);
      worn = next;
      wornKey = next && key;
      if (worn) this.swapRadialItem(menu, worn, variant(worn.dataset.itemId, key));
      syncSlotDots();
      if (over) hover(over);
    };
    this.radialKeys = new AbortController();
    for (const type of ["keydown", "keyup"]) {
      window.addEventListener(type, (e) => {
        if (!["Shift", "Control", "Alt"].includes(e.key)) return;
        // Soltar o Alt levaria o foco para o menu do navegador
        if (e.key === "Alt") e.preventDefault();
        wear(type === "keydown" ? e.key : keyOf(e));
      }, { signal: this.radialKeys.signal });
    }
    const hover = (btn) => {
      over = btn;
      hovered = btn?.dataset.itemId || null;
      menu.querySelectorAll("[data-item-id]").forEach((b) => b.setAttribute("data-hovered", String(b === btn)));
      const cap = menu.querySelector(".pdf-radial-caption");
      cap.textContent = slotCaption(btn);
      cap.setAttribute("data-visible", String(!!btn));
    };
    const choose = (id, key) => {
      const other = variant(id, key)?.[0];
      if (other) {
        this.closeRadial();
        if (items.variants) return onChoose(other);
        return this.sketch ? this.setSketchTool(other) : this.startSketch(null, () => this.setSketchTool(other));
      }
      if (id === "hub" && sub) return sub.back();
      const entry = entries.get(id);
      if (id === "next") return open(next);
      if (entry?.page) return open(entry.page);
      this.closeRadial();
      if (id !== "hub") entry?.run();
    };
    menu.querySelectorAll("[data-item-id]").forEach((b) => {
      b.addEventListener("mouseenter", (e) => { hover(b); wear(keyOf(e)); });
      // Saiu do botão: ele volta ao normal
      b.addEventListener("mouseleave", (e) => {
        // Passar do ícone para o resto do próprio setor mantém a variante
        if (e.relatedTarget?.classList.contains("pdf-radial-ring")) return;
        const was = over; over = null; wear(null); over = was;
      });
      b.addEventListener("click", (e) => { e.stopPropagation(); choose(b.dataset.itemId, keyOf(e)); });
      b.addEventListener("pointerdown", (e) => this.holdShape(b.dataset.itemId, e));
    });
    // Como na Lousa: clicar no anel confirma o item destacado
    menu.querySelector(".pdf-radial-ring").addEventListener("click", (e) => { if (hovered && hovered !== "hub") choose(hovered, keyOf(e)); });
    // O setor inteiro vale como o ícone, também para arrastar
    menu.querySelector(".pdf-radial-ring").addEventListener("pointerdown", (e) => { if (hovered) this.holdShape(hovered, e); });
    menu.addEventListener("contextmenu", (e) => { e.preventDefault(); this.finishMarks?.(); });
    document.body.appendChild(menu);
    requestAnimationFrame(() => requestAnimationFrame(() => menu.setAttribute("data-open", "true")));
  },

  // Troca o ícone de um botão do menu: a fatia atual sai para fora e para baixo e a nova chega por cima
  swapRadialItem(menu, btn, [, label, path]) {
    const slice = menu._radial?.list.find((i) => i.btn === btn)?.path;
    const parts = [btn, slice].filter(Boolean);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let old = [];
    if (!still) {
      menu.querySelectorAll(".m3d-radial-ghost").forEach((g) => g.remove());
      old = parts.map((part) => {
        const ghost = part.cloneNode(true);
        ghost.removeAttribute("data-item-id");
        ghost.classList.add("m3d-radial-ghost");
        part.after(ghost);
        return ghost;
      });
    }
    btn.innerHTML = this.radialInner(path);
    btn.title = btn.dataset.label = label;
    btn.setAttribute("aria-label", label);
    if (still) return;
    const x = parseFloat(btn.style.getPropertyValue("--rx")) / 78, y = parseFloat(btn.style.getPropertyValue("--ry")) / 78;
    const out = `${(x * 30).toFixed(1)}px ${(y * 30 + 26).toFixed(1)}px`;
    const above = `${(x * 30).toFixed(1)}px ${(y * 30 - 26).toFixed(1)}px`;
    // Do botão só o desenho se move: se ele próprio saísse do lugar, escaparia do mouse e desfaria a troca
    const moving = (part) => (part.matches("button") ? [...part.children].filter((c) => !c.classList.contains("radial-key")) : [part]);
    for (const ghost of old.flatMap(moving)) {
      ghost.animate([{ translate: "0px 0px", opacity: 1 }, { translate: out, opacity: 0 }], { duration: 240, easing: "ease-in", fill: "forwards" })
        .finished.finally(() => (ghost.closest(".m3d-radial-ghost") || ghost).remove());
    }
    for (const part of parts.flatMap(moving)) {
      part.animate([{ translate: above, opacity: 0 }, { translate: "0px 0px", opacity: 1 }], { duration: 280, delay: 60, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
    }
  },

  closeRadial(instant) {
    this.radialKeys?.abort();
    const menu = document.getElementById("m3d-context-menu");
    if (this.elementMarked) {
      this.elementMarked = false;
      this.view?.setMarks([]);
    }
    if (!menu) return false;
    const wasOpen = !menu.dataset.closing;
    menu.dataset.closing = "1";
    menu.setAttribute("data-open", "false");
    if (instant) menu.remove();
    else setTimeout(() => menu.remove(), 220);
    return wasOpen;
  },

  // Como na Lousa: o menu se recolhe, o editor cresce a partir da opção e depois volta para ela
  openRadialEditorFromSettings(button) {
    const menu = button?.closest(".m3d-menu");
    if (!menu) return this.openRadialEditor();
    const origin = button.getBoundingClientRect();
    const tucked = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px) scale(0.92)" }];
    const leave = menu.animate(tucked, { duration: 220, easing: "ease-in" });
    leave.onfinish = () => this.toggleSettingsMenu(false);
    this.openRadialEditor({
      origin,
      onClosed: () => {
        if (APP.activeTab !== "model3d" || !menu.isConnected) return;
        this.toggleSettingsMenu(true);
        menu.animate([tucked[1], tucked[0]], { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      },
    });
  },
});
