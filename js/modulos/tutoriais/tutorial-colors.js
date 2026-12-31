// Menu circular das marcações dos tutoriais (botão direito na tela): cor e brilho. Mesmo desenho
// do menu da Lousa; a reordenação é a do editor desse menu (RadialReorder, em radial-sectors.js).
(function () {
  "use strict";

  const STORE = "paperdash-tour-colors-v2"; // sessionStorage: a paleta vale até fechar a aba
  const DEFAULTS = ["#f43f5e", "#facc15", "#3b82f6"];
  const MAX = 10;
  const HOLD = 250;
  const HOLD_RECENT = 500; // segurar apaga uma cor capturada ou abre a página delas
  const ROOM = 14; // itens que cabem na roda
  const CLOSE = '<svg width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg>';
  const TRASH = '<svg width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 002 2h8a2 2 0 002-2l1-12M9 7V4h6v3"/></svg>';
  const PLUS = '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
  const GLOW = '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>';

  const WIDTH = '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-linecap="round" viewBox="0 0 24 24"><path stroke-width="1.2" d="M4 5h16"/><path stroke-width="2.8" d="M4 11h16"/><path stroke-width="5" d="M4 18.500h16"/></svg>';

  const BACK = '<svg width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';

  let menu = null, target = null; // target: { color, glow, width, onColor, onGlow, onWidth }
  let recents = false; // a roda está mostrando a página das cores capturadas
  let armed = null; // a capturada que está mostrando o ×
  let popover = null; // a janelinha de cor aberta pelo "+"
  let note = null, gathered = 0; // aviso da grossura e o que a pinça já somou

  function palette() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE));
      if (Array.isArray(saved)) return saved;
    } catch (_) {}
    return [...DEFAULTS];
  }
  const keep = (colors) => sessionStorage.setItem(STORE, JSON.stringify(colors));

  const swatch = (color) => `<span style="display:block;width:22px;height:22px;border-radius:50%;background:${color};border:1.5px solid rgba(100,116,139,.7);pointer-events:none"></span>`;

  const cross = '<span style="display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:rgba(15,23,42,.8);color:#fff;font:700 16px/1 Inter,system-ui,sans-serif;pointer-events:none">×</span>';

  const captured = (id, hex) => ({ id, label: armed === hex ? "Apagar a cor " + hex : "Cor capturada " + hex,
    note: armed === hex ? "Apagar " + hex : hex + " · segure para apagar", html: armed === hex ? cross : swatch(hex), active: hex === target.color });

  // As capturadas que não repetem uma normal, da mais antiga para a mais nova, e quantas cabem na roda
  function extras() {
    const normal = palette();
    const all = ColorPicker.captured().filter((c) => !normal.includes(c));
    const room = Math.max(0, ROOM - normal.length - (ColorPicker.canPick ? 4 : 3)); // grossura, "+", brilho e conta-gotas
    return { shown: room ? all.slice(-room) : [], left: all.length > room };
  }

  function items() {
    if (target.items) return target.items.map((i) => ({ ...i, label: i.label }));
    if (recents) return ColorPicker.captured().map((c) => captured("recente:" + c, c));
    const colors = palette().map((c) => ({ id: "cor:" + c, label: c, html: swatch(c), active: c === target.color }));
    const { shown, left } = extras();
    return [...colors,
      ...shown.map((c) => captured("cap:" + c, c)),
      { id: "nova", label: "Adicionar cor", html: PLUS },
      ...(ColorPicker.canPick ? [{ id: "conta-gotas", label: left ? "Conta-gotas · segure para as recentes" : "Conta-gotas", html: dropper() }] : []),
      { id: "grossura", label: "Grossura da linha: role ou use a pinça", html: WIDTH },
      { id: "brilho", label: target.glow ? "Desativar brilho" : "Ativar brilho", html: GLOW, active: target.glow }];
  }

  const dropper = () => `<svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${ColorPicker.DROPPER}</svg>`;

  function render() {
    if (recents && !ColorPicker.captured().length) recents = false;
    const list = items();
    const step = (Math.PI * 2) / list.length;
    const at = (i, r) => [(Math.cos(-Math.PI / 2 + i * step) * r).toFixed(2), (Math.sin(-Math.PI / 2 + i * step) * r).toFixed(2)];
    // Roda cheia: os itens (44px) encolhem para não se encostarem
    const size = Math.min(44, Math.floor(2 * 78 * Math.sin(Math.PI / Math.max(2, list.length))) - 1);
    const fit = size < 44 ? `;width:${size}px;height:${size}px` : "";
    menu.innerHTML = '<div class="pdf-radial-ring"></div>' + list.map((item, i) => {
      const [rx, ry] = at(i, 78), [hx, hy] = at(i, 87);
      return `<button type="button" class="pdf-radial-item radial-ed-ring-item" data-item-id="${item.id}" data-active="${!!item.active}" aria-label="${item.label}"${item.note ? ` data-note="${item.note}"` : ""}
        style="--rx:${rx}px;--ry:${ry}px;--rx-hover:${hx}px;--ry-hover:${hy}px${fit}">${item.html}</button>`;
    }).join("") + `<svg class="radial-ed-drop" viewBox="-112 -112 224 224" aria-hidden="true"></svg>
      <div class="pdf-radial-hub"><button type="button" class="pdf-radial-hub-btn" aria-label="${recents ? "Voltar" : "Fechar menu"}">${recents ? BACK : CLOSE}</button></div>`;
  }

  const buttons = () => [...menu.querySelectorAll(".pdf-radial-item[data-item-id]:not(.radial-ed-preview)")];

  // Posição do ponteiro em relação ao centro, e o setor em que está
  function reading(e) {
    const r = menu.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const count = buttons().length, step = (Math.PI * 2) / count;
    const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
    return { dist: Math.hypot(dx, dy), slot: Math.floor((fromTop + step / 2) / step) % count };
  }

  function hover(button) {
    buttons().forEach((b) => {
      const on = String(b === button);
      if (b.dataset.hovered !== on) b.dataset.hovered = on;
    });
  }

  function under(e) {
    const { dist, slot } = reading(e);
    return dist >= 47 && dist <= 120 ? buttons()[slot] : null;
  }

  function choose(id) {
    if (id === "grossura") return; // só responde ao gesto
    if (target.items) {
      const item = target.items.find((i) => i.id === id);
      item.active = !item.active;
      item.run(item.active);
      render();
      return;
    }
    if (id === "brilho") {
      target.glow = !target.glow;
      target.onGlow(target.glow);
      render();
    } else if (id === "nova") pick();
    else if (id === "conta-gotas") capture();
    else {
      target.onColor(id.slice(id.indexOf(":") + 1));
      close();
    }
  }

  const capturedHex = (id) => /^(cap|recente):/.test(id || "") ? id.slice(id.indexOf(":") + 1) : null;

  function forget(hex) {
    armed = null;
    ColorPicker.forget(hex); // o evento "paperdash:cores" redesenha a roda
  }

  // O Esc desarma o ×; sem ele, fecha a roda (ou a janelinha)
  function escape() {
    if (!armed) return close();
    armed = null;
    render();
  }

  // Pega uma cor da tela e aplica no mesmo alvo; ela não entra na paleta
  async function capture() {
    const current = target;
    close();
    const hex = await ColorPicker.pick(); // direto no clique: o navegador exige
    if (hex) current.onColor(hex);
  }

  // Qualquer cor, pela janelinha do app; a escolhida entra no menu
  function pick() {
    const current = target;
    const x = menu.offsetLeft + 112, y = menu.offsetTop + 112;
    close();
    ColorPicker.open({
      title: "Cor da marcação",
      initialHex: current.color,
      anchorEl: { getBoundingClientRect: () => ({ left: x, width: 0, top: y, bottom: y }) },
      onApply: (hex) => {
        const colors = palette().filter((c) => c !== hex);
        keep([...colors, hex].slice(-MAX));
        current.color = hex;
        current.onColor(hex);
      },
    });
    popover = document.querySelector(".kb-color-popover");
    if (!popover) return;
    popover.dataset.tourUi = ""; // o que se faz nela não entra em gravações
    popover.style.zIndex = 2147483646; // por cima da janela do tutorial
  }

  // Roda do mouse ou pinça com o ponteiro sobre o ícone de grossura: muda de 1 em 1
  function thickness(e) {
    e.preventDefault(); // sem isso a pinça daria zoom na página
    e.stopPropagation();
    if (under(e)?.dataset.itemId !== "grossura") return;
    const delta = e.deltaY * (e.deltaMode ? 16 : 1);
    // Um clique da roda já vale um passo; a pinça manda muitos pedaços pequenos, que se somam
    gathered += delta;
    if (Math.abs(delta) < 50 && Math.abs(gathered) < 15) return;
    const step = gathered < 0 ? 1 : -1;
    gathered = 0;
    target.width = Math.min(24, Math.max(1, target.width + step));
    target.onWidth(target.width);
    showWidth();
  }

  function showWidth() {
    showNote("Grossura " + target.width);
  }

  function showNote(text) {
    if (!note) {
      note = document.createElement("div");
      note.className = "pdt-width";
      note.dataset.tourUi = "";
      document.body.appendChild(note);
    }
    note.textContent = text;
    note.style.left = menu.offsetLeft + 112 + "px";
    // Abaixo do menu; sem espaço, acima dele
    const below = menu.offsetTop + 232;
    note.style.top = (below + 30 > innerHeight ? menu.offsetTop - 34 : below) + "px";
  }

  function hideWidth() {
    note?.remove();
    note = null;
    gathered = 0;
  }

  // Clique escolhe; segurar (ou puxar) uma cor a leva: noutro lugar do anel reordena, fora dele apaga
  function press(e) {
    e.stopPropagation();
    if (e.button !== 0) return;
    const wasArmed = armed;
    if (armed) { armed = null; render(); } // tocar em outro lugar desarma
    if (e.target.closest(".pdf-radial-hub")) {
      if (!recents) return close();
      recents = false;
      return render();
    }
    const button = under(e);
    if (!button) return;
    e.preventDefault();
    const id = button.dataset.itemId;
    const start = { x: e.clientX, y: e.clientY };
    let last = e, live = null, ghost = null;
    const count = palette().length;
    const lift = () => {
      if (!id.startsWith("cor:") || live) return;
      live = window.RadialReorder({ ring: menu, source: button, buttons: buttons(), ghostHtml: swatch(id.slice(4)), full: false });
      ghost = document.createElement("div");
      ghost.className = "pdt-color-ghost";
      ghost.dataset.tourUi = "";
      ghost.innerHTML = swatch(id.slice(4));
      document.body.appendChild(ghost);
      menu.querySelector(".pdf-radial-hub-btn").innerHTML = TRASH;
      carry(last);
    };
    const drop = (ev) => {
      const { dist, slot } = reading(ev);
      return dist < 47 || dist > 146 ? null : Math.min(slot, count - 1);
    };
    const carry = (ev) => {
      ghost.style.left = ev.clientX + "px";
      ghost.style.top = ev.clientY + "px";
      const to = drop(ev);
      ghost.classList.toggle("is-removing", to === null);
      live.show(to === null ? null : { targetSlot: to, hoverIdx: to });
    };
    let held = false;
    const current = target;
    const openRecents = () => {
      if (target !== current || !extras().left) return;
      held = recents = true;
      hideWidth();
      render();
    };
    const arm = () => {
      if (target !== current) return;
      held = true;
      armed = capturedHex(id);
      render();
    };
    const remove = wasArmed && capturedHex(id) === wasArmed; // clicou no ×
    const timer = capturedHex(id) ? (remove ? 0 : setTimeout(arm, HOLD_RECENT))
      : id === "conta-gotas" ? setTimeout(openRecents, HOLD_RECENT) : setTimeout(lift, HOLD);
    const move = (ev) => {
      if (!ev.isTrusted) return;
      last = ev;
      if (!live && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 5) lift();
      if (live) carry(ev);
    };
    const end = (ev) => {
      if (!ev.isTrusted) return;
      clearTimeout(timer);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      if (held) return; // soltar depois do toque longo não escolhe nada
      if (remove) return ev.type === "pointerup" && target === current ? forget(wasArmed) : undefined;
      if (!live) return ev.type === "pointerup" && target === current ? choose(id) : undefined;
      live.stop();
      ghost.remove();
      if (!menu) return;
      if (ev.type === "pointerup") {
        const to = drop(ev);
        const colors = palette().filter((c) => c !== id.slice(4));
        if (to !== null) colors.splice(to, 0, id.slice(4));
        keep(colors);
      }
      menu.classList.remove("is-dragging");
      render();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
  }

  function mountStyle() {
    if (document.getElementById("pdt-color-style")) return;
    const style = document.createElement("style");
    style.id = "pdt-color-style";
    style.textContent = `
      #pdt-color-menu{position:fixed;width:224px;height:224px;z-index:2147483646;opacity:0;transform:scale(.74);transition:opacity .2s ease,transform .22s cubic-bezier(.22,1,.36,1);user-select:none;touch-action:none;cursor:pointer}
      #pdt-color-menu[data-open="true"]{opacity:1;transform:scale(1)}
      #pdt-color-menu .radial-ed-ring-item{pointer-events:none}
      .pdt-width{position:fixed;transform:translateX(-50%);z-index:2147483647;padding:4px 10px;border-radius:9999px;background:#0f172a;color:#f8fafc;border:1px solid #a78bfa;font:600 12px Inter,system-ui,sans-serif;pointer-events:none;white-space:nowrap}
      .pdt-color-ghost{position:fixed;z-index:2147483647;transform:translate(-50%,-50%) scale(1.4);pointer-events:none;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))}
      .pdt-color-ghost.is-removing{opacity:.5;outline:3px solid #dc2626;outline-offset:2px;border-radius:50%}`;
    document.head.appendChild(style);
  }

  function open(x, y, options) {
    close();
    mountStyle();
    target = { ...options };
    menu = document.createElement("div");
    menu.id = "pdt-color-menu";
    menu.dataset.tourUi = "";
    menu.dataset.open = "false";
    menu.style.left = Math.min(Math.max(x - 112, 12), innerWidth - 236) + "px";
    menu.style.top = Math.min(Math.max(y - 112, 12), innerHeight - 236) + "px";
    menu.addEventListener("pointerdown", press);
    menu.addEventListener("pointermove", (e) => {
      if (menu.classList.contains("is-dragging")) return;
      const item = under(e);
      hover(item);
      const id = item?.dataset.itemId;
      if (id === "grossura") showWidth();
      else if (target.items && id) showNote(item.getAttribute("aria-label") + (item.dataset.active === "true" ? ": ligado" : ": desligado"));
      else if (id === "conta-gotas" || item?.dataset.note) showNote(item.dataset.note || item.getAttribute("aria-label"));
      else hideWidth();
    });
    menu.addEventListener("pointerleave", () => { hover(null); hideWidth(); });
    ["click", "mousedown"].forEach((t) => menu.addEventListener(t, (e) => e.stopPropagation()));
    menu.addEventListener("wheel", thickness, { passive: false });
    gathered = 0;
    menu.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); });
    menu.addEventListener("keydown", (e) => {
      const hex = e.key === "Delete" && capturedHex(e.target.closest?.("[data-item-id]")?.dataset.itemId);
      if (!hex) return;
      e.preventDefault();
      e.stopPropagation();
      forget(hex);
    });
    document.body.appendChild(menu);
    render();
    requestAnimationFrame(() => { if (menu) menu.dataset.open = "true"; });
  }

  function close() {
    if (popover?.isConnected) ColorPicker.close();
    menu?.remove();
    note?.remove();
    menu = target = note = popover = armed = null;
    recents = false;
  }

  window.addEventListener("pointerdown", (e) => { if (e.isTrusted && menu && !menu.contains(e.target)) close(); }, true);
  window.addEventListener("paperdash:cores", () => { if (menu && !target.items && !menu.classList.contains("is-dragging")) render(); });
  // isOpen: a roda ou a janelinha aberta por ela
  window.PaperDashColorMenu = { open, close, escape, isOpen: () => !!menu || !!popover?.isConnected };
})();
