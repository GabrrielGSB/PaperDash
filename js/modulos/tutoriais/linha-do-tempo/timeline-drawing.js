/* Os desenhos da linha do tempo: símbolos, botões, a dica do trecho, a velocidade e a forma das marcações. */
(function () {
  "use strict";
  const core = window.PaperDashTourCore;
  if (!core) return;
  const { node, button } = core;

  const SVG = "http://www.w3.org/2000/svg";
  const HAND = '<path d="M9 11V5a1.500 1.500 0 013 0v5m0-1a1.500 1.500 0 013 0v2m0-1a1.500 1.500 0 013 0v4a6 6 0 01-6 6h-1a5 5 0 01-4.200-2.300L3.500 15a1.600 1.600 0 012.600-1.800L9 16"/>';

  // Símbolo de cada parte do cursor (a ação muda conforme o tipo do passo)
  const ICONS = {
    delay: '<path d="M6 3h12M6 21h12M8 3v2c0 3 4 4.5 4 7s-4 4-4 7v2M16 3v2c0 3-4 4.5-4 7s4 4 4 7v2"/>',
    mover: '<path d="M5 3l14 8-6 1.5-2.5 6z"/>',
    clicar: '<path d="M10 10l10 4-4.5 1.5L14 20zM9 3v3M4 5l2 2M3 11h3M5 17l2-2"/>',
    arrastar: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    soltar: '<path d="M12 4v10M8 10l4 4 4-4M5 20h14"/>',
    valor: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
    rolar: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 7v4"/>',
    pairar: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>',
  };
  ICONS.tecla = ICONS.valor;
  const icon = (name) => `<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${ICONS[name]}</svg>`;

  const menuIcon = (path) => `<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${path}</svg>`;
  const POP_ICON = menuIcon('<rect x="4" y="3" width="13" height="10" rx="2"/><path d="M8 17h11a1 1 0 001-1V8M12 21h9a1 1 0 001-1v-8"/>');
  const TYPE_ICON = menuIcon('<path d="M4 7V5h11v2M9.500 5v14M7 19h5M20 9v10"/>');

  // ---------- Setas, círculos e destaques ----------
  function shape(tag, attrs, parent) {
    const el = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    parent?.appendChild(el);
    return el;
  }

  function outline(m) {
    const x1 = m.x * innerWidth, y1 = m.y * innerHeight, x2 = m.x2 * innerWidth, y2 = m.y2 * innerHeight;
    const x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    if (m.tipo === "seta") return { d: `M${x1} ${y1}L${x2} ${y2}`, x1, y1, x2, y2 };
    if (m.tipo === "circulo") return { d: `M${x} ${y + h / 2}a${w / 2} ${h / 2} 0 1 0 ${w} 0a${w / 2} ${h / 2} 0 1 0 ${-w} 0z`, x1, y1, x2, y2 };
    const r = Math.min(10, w / 2, h / 2);
    return { d: `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`, x1, y1, x2, y2 };
  }

  // Desenhos dos controles: caracteres como ▶ ou ⏮ não ficam centrados (depende da fonte)
  const GLYPHS = {
    "●": '<circle cx="12" cy="12" r="7"/>',
    "■": '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    "▶": '<path d="M7.500 5l12 7-12 7z"/>',
    "❚❚": '<path d="M6.500 5h3.500v14H6.500zM14 5h3.500v14H14z"/>',
    "⏮": '<path d="M5 5h3v14H5zM20 5v14L9 12z"/>',
  };

  // Botão só com o símbolo; o nome fica na dica e para leitores de tela
  function symbol(glyph, name, onClick, className = "") {
    const b = button("", onClick, "pdt-symbol " + className);
    if (GLYPHS[glyph]) b.innerHTML = `<svg width="13" height="13" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[glyph]}</svg>`;
    else b.textContent = glyph;
    b.title = name;
    b.setAttribute("aria-label", name);
    return b;
  }

  const MARK_ICONS = {
    seta: '<path d="M5 19L19 5M9 5h10v10"/>',
    circulo: '<circle cx="12" cy="12" r="8"/>',
    retangulo: '<rect x="3" y="6" width="18" height="12" rx="2"/>',
    destaque: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  };

  Object.assign(ICONS, MARK_ICONS); // a linha do tempo usa os mesmos símbolos dos botões

  // Velocidade de reprodução: roda do mouse ou pinça do notebook sobre ela, de 0,1 em 0,1
  function speedControl() {
    const el = node("span", "pdt-speed");
    const show = () => { el.textContent = core.rate.toFixed(1).replace(".", ",") + "×"; };
    let gathered = 0;
    el.title = "Velocidade: role ou use a pinça (clique: 1×)";
    el.addEventListener("wheel", (e) => {
      e.preventDefault(); // sem isso a pinça daria zoom na página
      const delta = e.deltaY * (e.deltaMode ? 16 : 1);
      // Um clique da roda já vale um passo; a pinça manda muitos pedaços pequenos, que se somam
      gathered += delta;
      if (Math.abs(delta) < 50 && Math.abs(gathered) < 15) return;
      const step = gathered < 0 ? 0.1 : -0.1;
      gathered = 0;
      core.rate = Math.round(Math.min(4, Math.max(0.1, core.rate + step)) * 10) / 10;
      show();
    }, { passive: false });
    el.addEventListener("click", () => { core.rate = 1; show(); });
    show();
    return el;
  }

  // Dica abaixo do trecho sob o mouse: a duração e, se ele for estreito demais para mostrá-lo, o símbolo
  function hideHint() {
    document.querySelector(".pdt-hint:not(.pdt-time)")?.remove();
  }

  function hint(el, name, ms) {
    el.addEventListener("pointerenter", () => {
      hideHint();
      const tip = node("div", "pdt-hint");
      tip.dataset.tourUi = "";
      tip.innerHTML = `${name ? icon(name) : ""}<span>${(ms / 1000).toFixed(2)} s</span>`;
      const r = el.getBoundingClientRect();
      tip.style.left = r.left + r.width / 2 + "px";
      tip.style.top = r.bottom + 5 + "px";
      document.body.appendChild(tip);
    });
    el.addEventListener("pointerleave", hideHint);
  }

  // ---------- Marcações ----------
  const fraction = (x1, y1, x2, y2) => ({ x: x1 / innerWidth, y: y1 / innerHeight, x2: x2 / innerWidth, y2: y2 / innerHeight });
  const SIZES = { circulo: [90, 90], retangulo: [170, 80], destaque: [200, 110] };

  // Marcação solta no ponto (x, y): a seta aponta para ele; as formas ficam centradas nele
  function markAt(tipo, x, y) {
    if (tipo === "seta") return fraction(x + (x > innerWidth / 2 ? -120 : 120), y + (y > innerHeight / 2 ? -90 : 90), x, y);
    const [w, h] = SIZES[tipo];
    return fraction(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
  }

  window.PaperDashTimelineDrawing = {
    HAND, icon, POP_ICON, TYPE_ICON, shape, outline, symbol, MARK_ICONS, speedControl, hideHint, hint, markAt
  };
})();
