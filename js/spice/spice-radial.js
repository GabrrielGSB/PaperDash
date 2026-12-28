/* =========================================================================
   SPICE Studio — spice-radial.js
   Menu circular de ações, com o desenho do da Lousa (js/radial-sectors.js decora), e a roda de cores.
   Usado nos componentes e fios do esquemático e no gráfico e nas curvas das Formas de onda.
   Exposto em window.SpiceRadial.
========================================================================= */
(function (root) {
  "use strict";

  const SIZE = 224;
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const icon = (body, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  // Um passo a cada 50 ms, no máximo, tanto na roda do mouse quanto no touchpad. Rolar para cima aumenta
  const WHEEL_STEP = 60;
  let wheel = { at: 0, sum: 0, stepped: -1000 };
  function wheelStep(e) {
    const delta = e.deltaY || e.deltaX, px = e.deltaMode === 1 ? delta * 33 : e.deltaMode === 2 ? delta * 100 : delta, now = performance.now();
    const sum = (now - wheel.at < 300 && wheel.sum * px >= 0 ? wheel.sum : 0) + px; // parar ou inverter recomeça a conta
    const step = Math.abs(sum) >= WHEEL_STEP && now - wheel.stepped >= 50;
    wheel = { at: now, sum: step ? 0 : Math.sign(sum) * Math.min(Math.abs(sum), WHEEL_STEP), stepped: step ? now : wheel.stepped };
    return step ? -Math.sign(sum) : 0;
  }

  /* actions: [id, nome, ícone (desenho 24×24) ou { html }, ação, deixa o menu aberto?, em uso?, rolagem(passo, evento) → { nome, selo }?]
     back: o centro volta em vez de fechar · ignoreClick(): verdadeiro para um clique que não conta */
  function render(menu, actions, { back = null, close, ignoreClick = () => false }) {
    const hub = back ? "Voltar" : "Fechar menu";
    menu.innerHTML = `
      <div class="pdf-radial-ring"></div>
      <div class="pdf-radial-hub">
        <button type="button" class="pdf-radial-hub-btn" data-comp-label="${hub}" title="${hub}" aria-label="${hub}" data-hovered="false">${back ? '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 19l-7-7 7-7v14z"/></svg>' : icon('<path d="M6 18L18 6M6 6l12 12"/>', 16)}</button>
      </div>
      ${actions.map(([id, text, art, , , active], i) => {
        const a = (i / actions.length) * Math.PI * 2 - Math.PI / 2, at = (r) => [Math.cos(a) * r, Math.sin(a) * r].map(v => `${v.toFixed(2)}px`);
        const [x, y] = at(78), [xh, yh] = at(86);
        return `<button type="button" class="pdf-radial-item spice-radial-item" data-item-id="${id.startsWith("page:") ? id : `comp:${id}`}" data-index="${i}" data-comp-label="${esc(text)}" title="${esc(text)}" aria-label="${esc(text)}" data-hovered="false" data-active="${!!active}"
          style="--rx:${x}; --ry:${y}; --rx-hover:${xh}; --ry-hover:${yh};">${art.html || icon(art, id.startsWith("toggle") ? 27 : 21)}</button>`;
      }).join("")}
      <div class="pdf-radial-caption" data-visible="false"></div>`;
    const caption = menu.querySelector(".pdf-radial-caption");
    menu.querySelectorAll("[data-comp-label]").forEach((btn) => {
      const light = (on) => () => {
        btn.setAttribute("data-hovered", String(on));
        caption.textContent = on ? btn.dataset.compLabel : "";
        caption.setAttribute("data-visible", String(on));
      };
      btn.addEventListener("pointerenter", light(true));
      btn.addEventListener("pointerleave", light(false));
      btn.onclick = (ev) => {
        ev.stopPropagation();
        if (ignoreClick()) return;
        const [, , , run, stay] = actions[Number(btn.dataset.index)] || [];
        if (!run) return back ? back() : close();
        if (!stay) close();
        run();
      };
    });
    bindWheel(menu, actions);
  }

  // Rolar sobre uma opção que tem valor muda o valor; as outras opções somem enquanto isso, para ver o resultado
  function bindWheel(menu, actions) {
    let fade = null;
    menu.onwheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const btn = menu.querySelector('[data-item-id][data-hovered="true"]'), turn = actions[Number(btn?.dataset.index)]?.[6];
      const step = turn ? wheelStep(e) : 0, now = step && turn(step, e);
      if (!now) return;
      btn.dataset.compLabel = btn.title = now.label;
      btn.setAttribute("aria-label", now.label);
      const badge = btn.querySelector(".spice-radial-badge"), caption = menu.querySelector(".pdf-radial-caption");
      if (badge) badge.textContent = now.badge;
      caption.textContent = now.label;
      const others = [...menu.children].filter(x => x !== btn && x !== caption);
      others.forEach(x => { x.style.opacity = "0.12"; });
      clearTimeout(fade);
      fade = setTimeout(() => others.forEach(x => { x.style.opacity = ""; }), 650);
    };
  }

  function reveal(menu) {
    menu.setAttribute("data-open", "false");
    menu.classList.remove("hidden");
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!menu.classList.contains("hidden")) menu.setAttribute("data-open", "true"); }));
  }

  function place(menu, clientX, clientY) {
    const half = SIZE / 2, margin = 14;
    const fit = (v, max) => Math.min(Math.max(v, half + margin), Math.max(half + margin, max - half - margin));
    const x = fit(clientX, root.innerWidth), y = fit(clientY, root.innerHeight);
    menu.style.left = `${Math.round(x - half)}px`;
    menu.style.top = `${Math.round(y - half)}px`;
    return { x, y };
  }

  /* ---------- cores ----------
     Como na roda "Cor do traço" da Lousa: cores padrão, + para acrescentar e segurar uma cor para apagá-la.
     A cor é um id (que acompanha o tema, num tom mais claro no escuro) ou um hex; a roda é a mesma em todo o SPICE */
  const COLORS = {
    ink: { label: "Preto / Branco", light: "#0f172a", dark: "#f8fafc" },
    blue: { label: "Azul", light: "#2563eb", dark: "#60a5fa" },
    red: { label: "Vermelho", light: "#dc2626", dark: "#f87171" },
    green: { label: "Verde", light: "#16a34a", dark: "#4ade80" },
    amber: { label: "Âmbar", light: "#d97706", dark: "#fbbf24" }
  };
  const MAX_COLORS = 10; // o que cabe na roda
  const PREFS = "paperdash_spice_prefs_v1";
  const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || "");
  const colorHex = (c) => (isHex(c) ? c : COLORS[c] ? COLORS[c][document.documentElement.classList.contains("dark") ? "dark" : "light"] : null);
  const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch (_) { return {}; } };
  const saveColors = (itemColors) => { try { localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), itemColors })); } catch (_) { /* sem storage */ } };

  function palette() {
    const saved = readPrefs().itemColors;
    const list = Array.isArray(saved) ? saved.filter(c => COLORS[c] || isHex(c)) : Object.keys(COLORS);
    return [...new Set(["ink", ...list])].slice(0, MAX_COLORS);
  }

  // A ação que abre a roda, com a cor de agora
  const colorAction = (current, open) => ["page:item-color", `Cor: ${COLORS[current]?.label || current}`, { html: `<span class="spice-color-dot is-page" style="--c:${colorHex(current)}"></span>` }, open, true];

  let held = { armed: null, timer: null, until: 0, redraw: null };

  // current: a cor em uso · pick(cor) · back() volta para as ações
  function colorPage(menu, options) {
    clearTimeout(held.timer);
    held = { armed: null, timer: null, until: 0, redraw: () => drawColors(menu, options) };
    if (!menu._colorHold) {
      menu._colorHold = true;
      menu.addEventListener("pointerdown", startHold, true);
    }
    held.redraw();
  }

  function drawColors(menu, { current, pick, back, close }) {
    const colors = palette(), full = colors.length >= MAX_COLORS;
    const actions = colors.map((c) => {
      const name = COLORS[c]?.label || c, hex = colorHex(c);
      if (held.armed === c) return [`color-delete:${c}`, "Apagar esta cor da roda", { html: `<span class="board-radial-delete" style="--c:${hex}"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></span>` }, () => {
        saveColors(colors.filter(x => x !== c)); // o que já usa a cor continua com ela
        held.armed = null;
        held.redraw();
      }, true];
      return [`color:${c}`, c === "ink" ? name : `${name} · segure para apagar`, { html: `<span class="spice-color-dot" style="background:${hex}"></span>` }, () => pick(c), false, current === c];
    });
    const add = () => {
      const initialHex = isHex(current) ? current : "#6366f1";
      const onApply = (hex) => {
        const color = String(hex).toLowerCase(), list = palette();
        if (!list.includes(color)) saveColors([...list, color]);
        close();
        pick(color);
      };
      // O seletor do app mora no módulo do Quadro; sem ele baixado, o do navegador
      if (typeof KanbanBoard !== "undefined" && KanbanBoard.openColorPicker) {
        KanbanBoard.openColorPicker({ title: "Nova cor", initialHex, anchorEl: menu.querySelector('[data-item-id="comp:color-add"]'), onApply });
        return;
      }
      const input = Object.assign(document.createElement("input"), { type: "color", value: initialHex });
      input.addEventListener("change", () => onApply(input.value), { once: true });
      input.click();
    };
    actions.push(["color-add", full ? `A roda já tem ${MAX_COLORS} cores: apague uma antes` : "Adicionar uma cor",
      { html: '<span class="kanban-cover-btn is-custom board-radial-add"><svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg></span>' }, add, true]);
    // O clique de quando se solta uma cor segurada não conta
    render(menu, actions, { back, close, ignoreClick: () => Date.now() < held.until });
    if (full) menu.querySelector('[data-item-id="comp:color-add"]').disabled = true;
  }

  function startHold(e) {
    clearTimeout(held.timer);
    const menu = e.currentTarget, lit = e.target.closest("[data-item-id]") || menu.querySelector('[data-item-id][data-hovered="true"]');
    const color = lit?.dataset.itemId?.startsWith("comp:color:") ? lit.dataset.itemId.slice(11) : null;
    if (held.armed && !menu.querySelector('[data-item-id^="comp:color-delete:"]')) held.armed = null; // já é outra página
    if (held.armed && !lit?.dataset.itemId?.startsWith("comp:color-delete:")) {
      held.armed = null; // tocar em outro lugar só esconde o ×
      held.until = Date.now() + 400;
      held.redraw();
    } else if (e.button === 0 && color && color !== "ink") {
      held.timer = setTimeout(() => {
        held.armed = color;
        held.until = Infinity;
        held.redraw();
      }, 500);
    }
  }
  const endHold = () => {
    clearTimeout(held.timer);
    if (held.until === Infinity) held.until = Date.now() + 80;
  };
  root.addEventListener("pointerup", endHold, true);
  root.addEventListener("pointercancel", endHold, true);

  /* Um menu avulso, fora de qualquer janela (que o cortaria na borda). Fecha com um clique fora ou Esc.
     actions: a lista, ou uma função que a devolve e recebe { menu, close, show(ações, voltar) } para trocar de página */
  function open(id, clientX, clientY, actions) {
    document.getElementById(id)?.remove();
    const menu = Object.assign(document.createElement("div"), { id, className: "spice-radial-menu hidden" });
    menu.setAttribute("role", "menu");
    const close = () => {
      menu.remove();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey, true);
    };
    const outside = (e) => { if (!menu.contains(e.target) && !e.target.closest?.(".kb-color-popover")) close(); };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    menu.addEventListener("contextmenu", (e) => e.preventDefault());
    document.body.appendChild(menu);
    place(menu, clientX, clientY);
    const show = (list, back = null) => render(menu, list, { back, close });
    show(typeof actions === "function" ? actions({ menu, close, show }) : actions);
    reveal(menu);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey, true);
    return close;
  }

  root.SpiceRadial = { render, reveal, place, open, COLORS, colorHex, colorAction, colorPage };
})(window);
