/* Menu de contexto circular dos gerenciadores de arquivos (`MenuContexto`): o anel dos menus circulares centrado no item, com o ícone e o
   nome dele no miolo, e o apertar e segurar com o dedo ou a caneta. Não conhece arquivos nem módulos: recebe o centro, o miolo e os itens
   prontos. Os setores de vidro e o feixe vêm de radial-sectors.js, que segue o data-hovered de cada botão. */
(function (root) {
  "use strict";

  const HIT_IN = 47, HIT_OUT = 120, FAR = 140, EDGE = 120, ITEM = 78, LIFT = 9, MOVE = 10, HOLD = 1000, QUIET = 700, RING = 251.33;

  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';
  const PAGE = '<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/>';
  // Um desenho, um sentido: o mesmo nome é o mesmo ícone em todos os gerenciadores
  const ICONS = {
    abrir: `${FOLDER}<path d="M10 13h6M13.5 10.5 16 13l-2.5 2.5"/>`,
    renomear: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4"/>',
    excluir: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    duplicar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    baixar: '<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5M4 17v3h16v-3"/>',
    baixarMarcas: '<path d="M12 3v10M8 9l4 4 4-4M4 20h5M13 20l7-7-2.5-2.5-7 7V20z"/>',
    importar: '<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5M4 17v3h16v-3"/>',
    exportar: '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M4 17v3h16v-3"/>',
    novaPasta: `${FOLDER}<path d="M12 10.5v5M9.5 13h5"/>`,
    novo: `${PAGE}<path d="M12 12v6M9 15h6"/>`,
    bib: '<path d="M5 4h5v16H5zM10 4h5v16h-5zM15.5 5l3.5-1 2.5 15-3.5 1z"/>',
    tocar: '<path d="M8 5l11 7-11 7z"/>',
    ver: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
    ocultar: '<path d="M4 4l16 16M9.5 6.4A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.6M6.3 7.8C3.5 9.6 2 12 2 12s3.5 6 10 6c1.4 0 2.7-.3 3.8-.7"/>',
    aplicar: '<path d="M5 12.5 10 17.5 19 7"/>',
    salvar: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8 3v5h7V3M8 21v-7h8v7"/>',
    salvarTodos: '<path d="M8 7h9l3 3v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM10 21v-5h7v5M4 17V4a1 1 0 0 1 1-1h10"/>',
    atualizar: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
    vincular: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1"/>',
    desvincular: '<path d="M11 6.5l1-1a4 4 0 0 1 5.700 5.700l-1.500 1.500M13 17.500l-1 1a4 4 0 0 1-5.700-5.700l1.500-1.500M4 4l16 16"/>',
    inserir: '<path d="M4 6h10M4 12h6M4 18h10M20 8v8M20 12h-7M16 9l-3 3 3 3"/>',
    copiar: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5V3.5h6V5M9 12h6M9 16h4"/>',
    principal: '<path d="M12 4l2.400 5 5.600.700-4 3.900 1 5.400-5-2.700-5 2.700 1-5.400-4-3.900 5.600-.700z"/>',
    tutorial: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
    backup: '<path d="M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 4h18v4H3zM12 11v6M9.500 14.500 12 17l2.500-2.500"/>',
    editar: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    mover: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 13h8M13 10l3 3-3 3"/>',
    tirar: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    limpar: '<path d="M6 6l12 12M18 6 6 18"/>',
    voltar: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    adicionar: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    mais: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
    juntar: '<path d="M7 4v4l5 5v7M17 4v4l-5 5"/>',
    par: '<path d="M7 8h13M16 4l4 4-4 4M17 16H4M8 12l-4 4 4 4"/>',
    design: '<path d="M7 4l13 8-13 8zM3 9h4M3 15h4"/>',
    subcircuito: '<rect x="7" y="4" width="10" height="16" rx="1.500"/><path d="M2.500 8.500H7M2.500 15.500H7M17 12h4.500"/>',
    link: '<rect x="3" y="6" width="18" height="12" rx="4"/><path d="M10 9.500l5 2.500-5 2.500z"/>'
  };

  // O que o ícone já diz: o atalho do gerenciador e o que é perigoso
  const PADRAO = { abrir: { atalho: "Enter" }, renomear: { atalho: "F2" }, excluir: { atalho: "Del", perigo: true } };

  let menu = null;     // o aberto: { el, caption, itens, centro, armado, aoFechar, foco, grade, dedo }
  let press = null;    // o segurar em andamento: { id, x, y, alvo, alvoEl, grade, anel, ligar }
  let mute = 0;        // até quando ignorar o contextmenu do navegador
  let muteClick = 0;   // até quando ignorar o clique que sobra do dedo que abriu
  let spare = null;    // o dedo a mais, que cancelou o segurar e não começa outro
  let pointer = { x: -1e9, y: -1e9 };

  const host = () => document.fullscreenElement || document.body;
  const clamp = (v, size) => (size < EDGE * 2 ? size / 2 : Math.max(EDGE, Math.min(size - EDGE, v)));
  const buttons = () => [...menu.el.querySelectorAll(".pdf-radial-item")];

  /* ---------- o menu ---------- */
  // O índice da opção sob o ponto: pelo botão ou pelo setor
  function hit(e) {
    const button = e.target?.closest?.(".pd-ctx .pdf-radial-item");
    if (button) return Number(button.dataset.itemId);
    const dx = e.clientX - menu.centro.x, dy = e.clientY - menu.centro.y, dist = Math.hypot(dx, dy);
    if (dist < HIT_IN || dist > HIT_OUT) return -1;
    const step = (Math.PI * 2) / menu.itens.length, angle = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
    const i = Math.round(angle / step) % menu.itens.length;
    const off = Math.abs(Math.atan2(Math.sin(angle - i * step), Math.cos(angle - i * step)));
    return off <= Math.min(step / 2, Math.PI * 0.45) && !menu.itens[i].desativado ? i : -1;
  }

  function light(i) {
    if (!menu || menu.aceso === i) return;
    menu.aceso = i;
    for (const b of buttons()) {
      const on = String(Number(b.dataset.itemId) === i);
      if (b.getAttribute("data-hovered") !== on) b.setAttribute("data-hovered", on);
    }
    const item = menu.itens[i];
    menu.el.classList.toggle("is-danger-on", !!item?.perigo);
    menu.caption.innerHTML = item ? `${escapeHtml(item.rotulo)}${item.atalho ? `<kbd class="pd-ctx-key">${escapeHtml(item.atalho)}</kbd>` : ""}` : "";
    menu.caption.setAttribute("data-visible", String(!!item));
  }

  function fechar(agora) {
    if (!menu) return;
    const { el, aoFechar } = menu;
    menu = null;
    el.setAttribute("data-open", "false");
    el.classList.add("is-closing");
    el.setAttribute("aria-hidden", "true");
    if (agora === true) el.remove();
    else setTimeout(() => el.remove(), 170);
    aoFechar?.();
  }

  function choose(i) {
    const item = menu?.itens[i];
    if (!item || item.desativado) return;
    fechar();
    item.aoEscolher();
  }

  // teclado: aberto pela tecla de menu, o foco vai para a primeira opção. foco: a quem devolvê-lo no Esc
  function abrir({ centro, miolo, itens, aoFechar, teclado = false, grade = null, foco = null }) {
    const list = (itens || []).filter((it) => it && !it.sep).map((it) => ({ ...PADRAO[it.icone], ...it,
      rotulo: it.rotulo ?? it.label, aoEscolher: it.aoEscolher ?? it.onClick, perigo: it.perigo ?? it.danger ?? PADRAO[it.icone]?.perigo }));
    if (!list.length || !centro) return false;
    fechar(true);
    const x = clamp(centro.x, root.innerWidth), y = clamp(centro.y, root.innerHeight);
    const el = document.createElement("div");
    el.setAttribute("id", "pd-ctx-menu"); // radial-sectors.js decora por ele
    el.className = `pd-ctx${y + 152 > root.innerHeight ? " is-caption-above" : ""}`;
    el.setAttribute("role", "menu");
    el.setAttribute("aria-label", `Ações de ${miolo?.nome || "arquivos"}`);
    el.setAttribute("data-open", "false");
    const step = (Math.PI * 2) / list.length, at = (r, a) => `--rx${r}:${(Math.cos(a) * (ITEM + (r ? LIFT : 0))).toFixed(2)}px; --ry${r}:${(Math.sin(a) * (ITEM + (r ? LIFT : 0))).toFixed(2)}px`;
    el.innerHTML = `<div class="pdf-radial-ring"></div>
      <div class="pdf-radial-hub pd-ctx-hub" aria-hidden="true"><span class="pd-ctx-hub-icon">${miolo?.icone || ""}</span><span class="pd-ctx-hub-name">${escapeHtml(miolo?.nome || "")}</span></div>
      ${list.map((it, i) => {
        const a = -Math.PI / 2 + i * step, name = escapeHtml(it.rotulo);
        return `<button type="button" role="menuitem" tabindex="-1" class="pdf-radial-item pd-ctx-item${it.perigo ? " is-danger" : ""}" data-item-id="${i}" data-hovered="false" aria-label="${name}" style="${at("", a)}; ${at("-hover", a)}"${it.desativado ? " disabled" : ""}>${ICONS[it.icone] ? svg(ICONS[it.icone]) : it.icone || ""}<span class="pd-ctx-label" aria-hidden="true">${escapeHtml(it.curto || it.rotulo)}</span></button>`;
      }).join("")}
      <div class="pdf-radial-caption" data-visible="false"></div>`;
    el.style.left = `${Math.round(x - 112)}px`;
    el.style.top = `${Math.round(y - 112)}px`;
    // Numa janela que fica fora das gravações de tutorial, o menu dela também fica
    if (grade?.closest?.("[data-tour-ui]")) el.setAttribute("data-tour-ui", "");
    host().appendChild(el);
    menu = { el, caption: el.querySelector(".pdf-radial-caption"), itens: list, centro: { x, y }, armado: Math.hypot(pointer.x - x, pointer.y - y) <= FAR, aoFechar, foco: foco || document.activeElement, grade, dedo: null, aceso: -1 };
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      // O segundo clique de um duplo clique não escolhe nada no menu que uma opção acabou de abrir ("Mover para…")
      if (!menu || menu.el !== el || e.detail > 1) return;
      const i = hit(e);
      if (i >= 0) choose(i);
      else fechar(); // no miolo
    });
    for (const type of ["pointerdown", "mousedown", "dblclick", "wheel", "contextmenu"]) {
      el.addEventListener(type, (e) => {
        e.stopPropagation();
        // mousedown: o foco fica onde está (um nome sendo digitado na janela não se perde ao apertar a opção)
        if (type === "contextmenu" || type === "mousedown") e.preventDefault();
      });
    }
    for (const b of buttons()) b.addEventListener("focus", () => light(Number(b.dataset.itemId)));
    void el.offsetWidth; // nasce pequeno e cresce
    el.setAttribute("data-open", "true");
    if (teclado) buttons().find((b) => !b.disabled)?.focus?.();
    return true;
  }

  // Tecla de menu do teclado ou Shift+F10
  const tecla = (e) => e.key === "ContextMenu" || (e.shiftKey && e.key === "F10");

  // O centro de um elemento na tela (o desenho do item, não o ponto do clique)
  function centroDe(el, reserva) {
    const r = el?.getBoundingClientRect?.();
    return r && (r.width || r.height) ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : reserva;
  }

  /* ---------- o que os gerenciadores têm em comum ---------- */
  // Onde abrir e o que vai no miolo. Sobre um item: o centro do desenho, ele e o nome, como o tile já mostra.
  // Na área vazia: o ponto e a pasta atual, com o nome que o caminho mostra no topo
  function em(tile, ponto, caminho, desenho = svg(FOLDER)) {
    if (!tile) return { centro: ponto, miolo: { icone: desenho, nome: (caminho?.querySelector(".is-current")?.textContent || "").trim() } };
    const icon = tile.querySelector('[class$="-ex-icon"], [class*="-ex-icon "]'), art = icon && (icon.querySelector("img") || icon.firstElementChild);
    return { centro: centroDe(icon || tile, ponto), miolo: { icone: art?.outerHTML || "", nome: (tile.querySelector('[class$="-ex-label"]')?.textContent || "").trim() } };
  }

  // Tecla de menu: o ponto em que abrir (no item selecionado ou, sem ele, na grade), ou null
  function peloTeclado(e, grade, selecionado) {
    if (!tecla(e) || e.target?.closest?.("input, textarea")) return null;
    e.preventDefault();
    e.stopPropagation();
    const r = (selecionado || grade).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 220) };
  }

  /* ---------- apertar e segurar (dedo ou caneta) ---------- */
  const drop = () => {
    if (!press) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    p.alvoEl?.classList.remove("pd-ctx-pressing");
    p.ligar?.(false);
    p.anel.classList.add("is-cancelling");
    setTimeout(() => p.anel.remove(), 150);
    mute = Date.now() + QUIET; // o navegador ainda pode pedir o menu dele ao soltar
  };

  const circle = (cls, extra = "") => `<circle class="${cls}" cx="50" cy="50" r="40"${extra}/>`;

  function full() {
    if (!press) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    p.alvoEl?.classList.remove("pd-ctx-pressing");
    p.anel.remove();
    const flash = document.createElement("div");
    flash.className = "pd-press-flash";
    flash.setAttribute("aria-hidden", "true");
    flash.style.left = `${p.x}px`;
    flash.style.top = `${p.y}px`;
    host().appendChild(flash);
    setTimeout(() => flash.remove(), 400);
    try { root.navigator?.vibrate?.(10); } catch (_) {}
    p.aoCompletar(p.x, p.y, p.alvo, p.id);
    held = { id: p.id, ligar: p.ligar };
    // O menu nasce embaixo do dedo: ele só escolhe depois de sair dali de propósito
    if (menu) Object.assign(menu, { dedo: p.id, parado: { x: p.x, y: p.y } });
  }

  let held = null; // o dedo que encheu o círculo e ainda está na tela

  // O dedo que abriu já andou o bastante para estar escolhendo
  function moved(e) {
    if (menu.parado && (Math.abs(e.clientX - menu.parado.x) > MOVE || Math.abs(e.clientY - menu.parado.y) > MOVE)) menu.parado = null;
    return !menu.parado;
  }

  function start(e, grade, { alvoDe, aoCompletar }) {
    drop();
    const alvo = alvoDe(e);
    if (alvo === false) return; // fora de onde há menu
    const alvoEl = alvo?.nodeType === 1 || alvo?.tagName ? alvo : null;
    const anel = document.createElement("div");
    anel.className = "pd-press-ring";
    anel.setAttribute("aria-hidden", "true");
    anel.innerHTML = `<svg viewBox="0 0 100 100">
      <defs><linearGradient id="pd-press-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="0.55" stop-color="#6366f1"/><stop offset="0.82" stop-color="#8b5cf6"/><stop offset="1" stop-color="#c084fc"/></linearGradient></defs>
      ${circle("pd-press-track")}${circle("pd-press-blur")}${circle("pd-press-fill", ' stroke="url(#pd-press-grad)"')}<g class="pd-press-tip"><circle cx="50" cy="10" r="4.2"/></g></svg>`;
    anel.style.left = `${e.clientX}px`;
    anel.style.top = `${e.clientY}px`;
    anel.style.setProperty("--pd-ring", String(RING));
    alvoEl?.classList.add("pd-ctx-pressing");
    host().appendChild(anel);
    // Depois que o menu abre, o dedo escolhe em vez de rolar a grade. No próprio alvo: ele pode sair da tela quando a grade é redesenhada
    const origin = e.target, keep = (ev) => { if (held) ev.preventDefault(); };
    const ligar = (on) => origin?.[on ? "addEventListener" : "removeEventListener"]?.("touchmove", keep, { passive: false });
    ligar(true);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, alvo, alvoEl, grade, anel, ligar, aoCompletar };
    anel.querySelector(".pd-press-fill").addEventListener("animationend", full);
    press.timer = setTimeout(full, HOLD + 200); // reserva, se o animationend não vier
  }

  function segurar(grade, handlers) {
    if (!grade) return;
    grade.classList.add("pd-ctx-hold");
    grade.addEventListener("pointerdown", (e) => {
      if (e.pointerId === spare || e.isPrimary === false) return; // segundo dedo
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return; // mouse: só o botão direito
      if (e.button || e.target.closest?.("input, textarea, select")) return;
      start(e, grade, handlers);
    });
    // Arrastar o tile pelo dedo não pode roubar o gesto antes de o círculo encher
    grade.addEventListener("dragstart", (e) => {
      if (!press && !held) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    grade.addEventListener("touchmove", (e) => { if (held) e.preventDefault(); }, { passive: false });
  }

  /* ---------- a página ---------- */
  function release(e, cancelled) {
    if (press && e.pointerId === press.id) drop();
    if (!held || e.pointerId !== held.id) return;
    held.ligar?.(false);
    held = null;
    mute = muteClick = Date.now() + QUIET;
    if (!menu || menu.dedo !== e.pointerId) return;
    menu.dedo = null;
    if (cancelled) return;
    // Sem ter saído do lugar, o menu fica para um toque numa opção. Arrastando: solta na opção executa; no miolo ou fora, fecha
    if (!moved(e)) return void (menu.parado = null);
    const i = hit({ target: document.elementFromPoint?.(e.clientX, e.clientY), clientX: e.clientX, clientY: e.clientY });
    if (i >= 0) choose(i);
    else fechar();
  }

  if (typeof document !== "undefined" && root.addEventListener) {
    root.addEventListener("pointerdown", (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      muteClick = 0; // um toque novo: o clique dele vale
      if (e.pointerType === "mouse") mute = 0;
      const other = press || held;
      spare = other && e.pointerId !== other.id ? e.pointerId : null;
      if (press && spare !== null) drop();
      if (menu && !menu.el.contains(e.target)) fechar();
    }, true);
    root.addEventListener("pointermove", (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      if (press && e.pointerId === press.id && (Math.abs(e.clientX - press.x) > MOVE || Math.abs(e.clientY - press.y) > MOVE)) drop();
      if (!menu || (menu.dedo === e.pointerId && !moved(e))) return;
      const dist = Math.hypot(e.clientX - menu.centro.x, e.clientY - menu.centro.y);
      if (dist <= FAR) menu.armado = true;
      else if (menu.armado) return fechar();
      // Com o dedo na tela, o alvo do evento é o de onde ele partiu: vale o que está embaixo
      light(hit(menu.dedo === null ? e : { target: document.elementFromPoint?.(e.clientX, e.clientY), clientX: e.clientX, clientY: e.clientY }));
    }, true);
    root.addEventListener("pointerup", (e) => release(e, false), true);
    root.addEventListener("pointercancel", (e) => release(e, true), true);
    root.addEventListener("contextmenu", (e) => {
      if (!press && !held && Date.now() >= mute) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    root.addEventListener("click", (e) => {
      // Só o clique do dedo: um .click() do próprio app (abrir o seletor de arquivos) passa. Sem um toque novo, nem o que cai no
      // menu vale: ao soltar parado, o dedo está sobre uma opção que não escolheu
      if (!e.isTrusted || Date.now() >= muteClick) return;
      muteClick = 0;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    root.addEventListener("scroll", (e) => {
      const moved = (grade) => grade && (e.target === document || e.target?.contains?.(grade) || grade.contains?.(e.target));
      if (press && moved(press.grade)) drop();
      if (menu && moved(menu.grade)) fechar();
    }, true);
    root.addEventListener("resize", () => { drop(); fechar(); });
    // Antes do fechar-com-esc.js: com o menu aberto, Esc fecha só ele
    root.addEventListener("keydown", (e) => {
      if (!menu || ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === "Escape") {
        eat();
        const back = menu.foco;
        fechar();
        return void (back?.isConnected && back.focus?.({ preventScroll: true }));
      }
      // Tecla segurada não escolhe de novo, nem no menu que a opção acabou de abrir ("Mover para…")
      if (e.repeat && (e.key === "Enter" || e.key === " ")) return eat();
      const list = buttons().filter((b) => !b.disabled), at = list.indexOf(document.activeElement);
      const step = e.key === "ArrowRight" || e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey) ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "Tab" ? -1 : 0;
      if (step || e.key === "Home" || e.key === "End") {
        eat();
        const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
        return void list[next]?.focus?.();
      }
      if (at >= 0 && (e.key === "Enter" || e.key === " ")) {
        eat();
        return choose(Number(list[at].dataset.itemId));
      }
      fechar(); // os atalhos do gerenciador seguem valendo, já sem o menu
    }, true);
  }

  root.MenuContexto = { abrir, fechar: () => fechar(), segurar, em, peloTeclado, aberto: () => !!menu };
})(window);
