/* Visual dos menus circulares (Lousa, Leitor de PDF, SPICE, Modelagem 3D e Quadro):
   vidro transparente, um setor por ícone que se eleva inteiro e um feixe de neon fosco indo do centro à borda.
   Só decora o menu já desenhado; o destaque segue o atributo data-hovered de cada botão. */
(() => {
  const MENUS = "#pdf-context-menu, #board-context-menu, #m3d-context-menu, .spice-radial-menu, #board-radial-editor-ring, #pdt-color-menu, #kanban-list-radial, #pd-ctx-menu";
  const NS = "http://www.w3.org/2000/svg";
  const INNER = 47, OUTER = 111, LIFT = 9;
  const ICON = 78 + LIFT, HALO = 20; // distância do ícone erguido e raio da luz em volta dele
  const ITEMS = ".pdf-radial-item[data-item-id], .spice-radial-item";

  const point = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const angleOf = (btn) => Math.atan2(parseFloat(btn.style.getPropertyValue("--ry")), parseFloat(btn.style.getPropertyValue("--rx")));

  // Bolinhas das opções guardadas num espaço (Shift, Ctrl e Alt): em arco, perto da borda de fora, com folga para ela e para
  // os atalhos escritos ali. São do setor, e não do ícone: sobem junto com ele (update) e não mudam quando o ícone é trocado.
  // spots: [{ angle, dots: ["", "is-on" ou "is-active"] }]
  window.radialSlotDots = (spots) => {
    const R = 101, GAP = 7.5 / R;
    const groups = spots.filter(({ dots }) => dots.length).map(({ angle, dots }) => `<g data-angle="${angle}" style="--lx:${(Math.cos(angle) * LIFT).toFixed(2)}px; --ly:${(Math.sin(angle) * LIFT).toFixed(2)}px">${dots.map((state, i) => {
      const [x, y] = point(R, angle + (i - (dots.length - 1) / 2) * GAP).split(" ");
      return `<circle class="${state}" cx="${x}" cy="${y}" r="2.2"/>`;
    }).join("")}</g>`);
    return groups.length ? `<svg class="radial-slot-dots" viewBox="-112 -112 224 224" aria-hidden="true">${groups.join("")}</svg>` : "";
  };

  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent?.appendChild(node);
    return node;
  }

  // Meia abertura de cada setor: até a metade do caminho para o vizinho mais próximo
  function sectors(menu) {
    const buttons = [...menu.querySelectorAll(".pdf-radial-item")];
    const angles = buttons.map(angleOf);
    return buttons.map((btn, i) => {
      const gaps = angles.filter((_, j) => j !== i).map((a) => Math.abs(turn(a - angles[i])));
      return { btn, angle: angles[i], half: Math.min(gaps.length ? Math.min(...gaps) / 2 : Math.PI, Math.PI * 0.45) };
    });
  }

  function decorate(menu) {
    const ring = menu.querySelector(".pdf-radial-ring");
    if (!ring || menu.querySelector(".radial-fx")) return;
    menu.classList.add("radial-sectors");
    const svg = el("svg", { class: "radial-fx", viewBox: "-112 -112 224 224", "aria-hidden": "true" });
    const gradId = `radial-beam-${menu.id || "spice"}`;
    const defs = el("defs", {}, svg);
    // Feixe fosco do centro até a borda do setor
    const grad = el("radialGradient", { id: gradId, gradientUnits: "userSpaceOnUse", cx: 0, cy: 0, r: OUTER + LIFT }, defs);
    for (const [offset, opacity] of [[0, 0.34], [0.6, 0.24], [1, 0.14]]) el("stop", { offset, "stop-color": "#8b5cf6", "stop-opacity": opacity }, grad);
    const aura = el("radialGradient", { id: `${gradId}-aura` }, defs);
    for (const [offset, opacity] of [[0, 0.45], [0.6, 0.22], [1, 0]]) el("stop", { offset, "stop-color": "#c084fc", "stop-opacity": opacity }, aura);
    const list = sectors(menu);
    for (const s of list) {
      const a = s.angle - s.half + 0.012, b = s.angle + s.half - 0.012;
      const large = b - a > Math.PI ? 1 : 0;
      s.path = el("path", {
        class: "radial-slice",
        d: `M${point(INNER, a)}L${point(OUTER, a)}A${OUTER} ${OUTER} 0 ${large} 1 ${point(OUTER, b)}L${point(INNER, b)}A${INNER} ${INNER} 0 ${large} 0 ${point(INNER, a)}Z`,
      }, svg);
      s.path.style.setProperty("--lx", `${(Math.cos(s.angle) * LIFT).toFixed(2)}px`);
      s.path.style.setProperty("--ly", `${(Math.sin(s.angle) * LIFT).toFixed(2)}px`);
    }
    // Luz desenhada apontando para a direita e girada até o ícone: feixe fosco, névoa até o ícone e a aura no destino
    const beam = el("g", { class: "radial-beam" }, svg);
    const ray = el("g", { class: "radial-ray" }, beam);
    el("path", { class: "radial-cone", fill: `url(#${gradId})` }, ray);
    el("path", { class: "radial-mist", d: `M20 0L${ICON - HALO} 0` }, ray);
    const target = el("g", { class: "radial-target", transform: `translate(${ICON} 0)` }, beam);
    el("circle", { r: HALO * 1.6, fill: `url(#${gradId}-aura)` }, target);
    ring.after(svg);
    menu._radial = { list, beam, lit: null };
    update(menu);
  }

  function update(menu) {
    const fx = menu._radial;
    if (!fx) return;
    let lit = null;
    for (const s of fx.list) {
      const on = s.btn.dataset.hovered === "true" && !s.btn.disabled;
      s.path.classList.toggle("is-on", on);
      s.path.classList.toggle("is-active", s.btn.dataset.active === "true");
      if (on) lit = s;
    }
    for (const spot of menu.querySelectorAll(":scope > .radial-slot-dots > g")) {
      spot.classList.toggle("is-lifted", !!lit && Math.abs(turn(lit.angle - Number(spot.dataset.angle))) < 0.01);
    }
    fx.beam.classList.toggle("is-on", !!lit);
    if (lit === fx.lit) return;
    fx.lit = lit;
    if (!lit) return;
    // Do centro até exatamente as bordas do setor já erguido (que está LIFT mais longe do centro)
    const edge = lit.half - 0.012;
    const corner = (r, side) => `${(LIFT + Math.cos(edge) * r).toFixed(2)} ${(side * Math.sin(edge) * r).toFixed(2)}`;
    fx.beam.querySelector(".radial-cone").setAttribute("d",
      `M0 0L${corner(INNER, -1)}L${corner(OUTER, -1)}A${OUTER} ${OUTER} 0 0 1 ${corner(OUTER, 1)}L${corner(INNER, 1)}Z`);
    fx.beam.style.transform = `rotate(${lit.angle * 180 / Math.PI}deg)`;
    shine(fx.beam);
  }

  // A luz sai do centro e, ao chegar, clareia o ícone
  function shine(beam) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    beam.querySelector(".radial-ray").animate([{ transform: "scaleX(0.1)", opacity: 0 }, { transform: "scaleX(1)", opacity: 1 }], { duration: 170, easing: "ease-in" });
    const later = { delay: 150, fill: "backwards", easing: "ease-out" };
    beam.querySelector(".radial-target circle").animate([{ opacity: 0 }, { opacity: 0.45 }], { ...later, duration: 300 });
  }

  new MutationObserver((records) => {
    const touched = new Set();
    for (const r of records) {
      const menu = r.target.closest?.(MENUS);
      if (menu) touched.add(menu);
      // O editor é inserido inteiro: a prévia do menu vem dentro do que foi adicionado
      for (const node of r.addedNodes) {
        if (node.matches?.(MENUS)) touched.add(node);
        else node.querySelectorAll?.(MENUS).forEach((inner) => touched.add(inner));
      }
    }
    for (const menu of touched) {
      window.RadialShortcuts?.label(menu);
      if (menu.querySelector(".radial-fx")) update(menu);
      else decorate(menu);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-hovered", "data-active"] });

  // 3D e SPICE só destacavam com o mouse em cima do botão; aqui o setor inteiro vale
  let current = null;
  // Os eventos repassados levam as teclas apertadas: é por elas que um botão troca de variante
  const fire = (btn, types, from) => types.forEach((type) => btn.dispatchEvent(new MouseEvent(type, { shiftKey: from.shiftKey, ctrlKey: from.ctrlKey, altKey: from.altKey })));
  document.addEventListener("pointermove", (e) => {
    const menu = e.target.closest?.("#m3d-context-menu, .spice-radial-menu, #kanban-list-radial");
    if (!menu?._radial) { current = null; return; }
    if (e.target.closest("button")) { current = e.target.closest(ITEMS); return; }
    const r = menu.getBoundingClientRect();
    const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    const dist = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
    const hit = dist >= INNER && dist <= OUTER + LIFT
      ? menu._radial.list.find((s) => !s.btn.disabled && Math.abs(turn(angle - s.angle)) <= s.half)?.btn || null
      : null;
    if (hit === current && (!hit || hit.dataset.hovered === "true")) return;
    if (current && current !== hit) fire(current, ["pointerleave"], e);
    current = hit;
    if (hit) fire(hit, ["mouseenter", "pointerenter"], e);
  }, true);

  // Do setor para o botão do centro, para outro ícone ou para fora do menu, o anel não recebe mais o mouse e o
  // setor ficava aceso. No pointerover, porque o destaque do botão novo (pointerenter) tem de vir depois
  document.addEventListener("pointerover", (e) => {
    if (!current || e.target.closest?.(".pdf-radial-ring")) return;
    const next = e.target.closest?.(ITEMS) || null;
    if (next === current) return;
    fire(current, ["pointerleave"], e);
    current = next;
  }, true);

  // Na prévia do editor não há código de destaque: o setor sob o mouse acende
  document.addEventListener("pointermove", (e) => {
    const menu = document.getElementById("board-radial-editor-ring");
    if (!menu?._radial) return;
    let hit = e.target.closest?.("#board-radial-editor-ring .pdf-radial-item");
    if (!hit && menu.contains(e.target)) {
      const r = menu.getBoundingClientRect();
      const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
      const dist = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
      if (dist >= INNER && dist <= OUTER + LIFT) hit = menu._radial.list.find((s) => Math.abs(turn(angle - s.angle)) <= s.half)?.btn;
    }
    for (const { btn } of menu._radial.list) {
      const on = String(btn === hit);
      if (btn.dataset.hovered !== on) btn.dataset.hovered = on;
    }
  }, true);

  // No SPICE o anel não fazia nada: clicar no setor aceso vale como clicar no ícone (e permite arrastar)
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !current || !e.target.closest?.(":is(.spice-radial-menu, #kanban-list-radial) .pdf-radial-ring")) return;
    e.preventDefault();
    e.stopPropagation();
    const btn = current;
    btn.dispatchEvent(new PointerEvent("pointerdown", e));
    addEventListener("pointerup", () => btn.click(), { once: true });
  }, true);
})();

/* Passar para um submenu (ou voltar) é como arrastar a tela para o lado: os dois menus andam juntos. No
   submenu, o atual sai pela esquerda e o novo entra pela direita; ao voltar, o contrário. */
(() => {
  const MENUS = "#pdf-context-menu, #board-context-menu, #m3d-context-menu, .spice-radial-menu, #kanban-list-radial";

  // 1 = entra num submenu, -1 = volta, 0 = o clique não troca de menu
  const way = (target, menu) => {
    const button = target.closest("button");
    const id = (b) => b?.dataset.itemId || b?.dataset.hubAction || "";
    // Setas da Lousa: um clique só ativa a ferramenta, sem trocar de menu
    const opens = (b) => id(b).startsWith("page:") && id(b) !== "page:arrow";
    if (button?.classList.contains("pdf-radial-hub-btn")) {
      if (button.previousElementSibling?.classList.contains("pdf-radial-hub-btn")) return 1;
      return button.title === "Voltar" ? -1 : 0;
    }
    if (button) return opens(button) ? 1 : 0;
    // Clique no setor: vale o item aceso
    return target.closest(".pdf-radial-ring") && opens(menu.querySelector('[data-item-id^="page:"][data-hovered="true"]')) ? 1 : 0;
  };

  document.addEventListener("click", (e) => {
    const menu = e.target.closest?.(MENUS);
    if (!menu || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const side = way(e.target, menu);
    if (!side) return;
    // Cópia do menu que sai (sem id nem classe de menu, para ninguém a tratar como um menu de verdade)
    const rect = menu.getBoundingClientRect();
    const ghost = menu.cloneNode(true);
    ghost.removeAttribute("id");
    ghost.classList.remove("spice-radial-menu");
    ghost.setAttribute("aria-hidden", "true");
    Object.assign(ghost.style, { position: "fixed", left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      margin: "0", transform: "none", opacity: "1", transition: "none", pointerEvents: "none", zIndex: "49" });
    (document.fullscreenElement || document.body).appendChild(ghost);
    // Mesma distância, tempo e curva nos dois: parecem uma faixa só, arrastada
    const gap = rect.width + 24;
    const slide = { duration: 340, easing: "cubic-bezier(0.45, 0, 0.2, 1)" };
    ghost.animate([{ transform: "none", opacity: 1 }, { opacity: 0.8, offset: 0.5 }, { transform: `translateX(${-side * gap}px)`, opacity: 0 }],
      { ...slide, fill: "forwards" }).finished.finally(() => ghost.remove());
    // Depois que o módulo redesenhar: o menu novo vem do outro lado, no lugar da animação de surgir
    queueMicrotask(() => setTimeout(() => {
      const next = document.querySelector(MENUS);
      if (!next || next.dataset.closing) return;
      next.style.transition = "none";
      next.animate([{ transform: `translateX(${side * gap}px)`, opacity: 0 }, { opacity: 0.8, offset: 0.5 }, { transform: "none", opacity: 1 }], slide)
        .finished.finally(() => requestAnimationFrame(() => { next.style.transition = ""; }));
    }));
  }, true);
})();

/* Atalhos de teclado para os itens dos menus circulares. Cada módulo guarda os seus junto do próprio menu
   (campo `shortcuts`: id do item → "Ctrl+H") e registra em window.RadialShortcutRunners como executá-los:
   { active(): o módulo está na tela, run(id, x, y): faz o que o ícone faria, com o mouse em x,y }. */
(() => {
  const STORES = {
    board: { key: "paperdash-lousa-menu-circular", menu: "#board-context-menu" },
    spice: { key: "paperdash-spice-menu-circular", menu: ".spice-radial-menu" },
    m3d: { key: "paperdash-model3d-radial-menu", menu: "#m3d-context-menu" },
    pdf: { key: "paperdash-pdf-menu-circular", menu: "#pdf-context-menu" },
  };
  const read = (name) => {
    try { return JSON.parse(localStorage.getItem(STORES[name].key))?.shortcuts || {}; } catch (_) { return {}; }
  };

  // A tecla apertada como texto: "H", "Shift+H", "Ctrl+Alt+2". Só modificadoras não formam atalho
  const combo = (e) => {
    if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Dead", "Unidentified"].includes(e.key)) return null;
    const code = /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(e.code || "")?.[1];
    const key = code || (e.key === " " ? "Espaço" : e.key.length === 1 ? e.key.toUpperCase() : e.key);
    return [(e.ctrlKey || e.metaKey) && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", key].filter(Boolean).join("+");
  };

  const NS = "http://www.w3.org/2000/svg";
  const RIM = 111; // raio da borda de fora do menu, onde o atalho fica
  const node = (name, attrs, parent) => {
    const el = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  };

  // Escreve o atalho na borda do setor, acompanhando a curva do menu (no menu aberto e na prévia do editor).
  // Só redesenha quando algo muda: quem observa o menu chama de novo a cada alteração nele
  function label(menu) {
    const editor = menu.id === "board-radial-editor-ring";
    const name = !editor && Object.keys(STORES).find((n) => menu.matches(STORES[n].menu));
    if (!editor && !name) return;
    const map = editor ? window.RadialMenuEditor?._draft?.shortcuts || {} : read(name);
    const angle = (btn) => Math.atan2(parseFloat(btn.style.getPropertyValue("--ry")), parseFloat(btn.style.getPropertyValue("--rx")));
    const items = [...menu.querySelectorAll(".pdf-radial-item:not(.m3d-radial-ghost)")]
      .map((btn) => ({ btn, angle: angle(btn), text: map[btn.dataset.itemId || btn.dataset.edRingId] || "" }));
    const tagged = items.filter((i) => i.text && Number.isFinite(i.angle));
    let svg = menu.querySelector(":scope > .radial-keys");
    if (!tagged.length) return svg?.remove();
    if (!svg) svg = node("svg", { class: "radial-keys", viewBox: "-112 -112 224 224", "aria-hidden": "true" }, menu);
    const sig = JSON.stringify(tagged.map((i) => [i.angle.toFixed(3), i.text]));
    if (svg.dataset.sig !== sig) {
      svg.dataset.sig = sig;
      svg.replaceChildren();
      const uid = `radial-key-${menu.id || "spice"}`;
      tagged.forEach((item, n) => {
        const g = node("g", { class: "radial-key" }, svg);
        g.style.setProperty("--lx", `${(Math.cos(item.angle) * 9).toFixed(2)}px`);
        g.style.setProperty("--ly", `${(Math.sin(item.angle) * 9).toFixed(2)}px`);
        const band = node("path", { class: "radial-key-band" }, g);
        const track = node("path", { id: `${uid}-${n}`, fill: "none" }, g);
        const text = node("text", { dy: "0.35em", "text-anchor": "middle" }, g);
        const path = node("textPath", { href: `#${uid}-${n}`, startOffset: "50%" }, text);
        path.textContent = item.text;
        const length = text.getComputedTextLength() || item.text.length * 5.2;
        // Embaixo o arco corre no sentido contrário, para o texto não ficar de cabeça para baixo
        const flip = Math.sin(item.angle) > 0.2;
        const arc = (half) => {
          const at = (a) => `${(Math.cos(a) * RIM).toFixed(2)} ${(Math.sin(a) * RIM).toFixed(2)}`;
          const side = flip ? -half : half;
          return `M${at(item.angle - side)}A${RIM} ${RIM} 0 0 ${flip ? 0 : 1} ${at(item.angle + side)}`;
        };
        track.setAttribute("d", arc((length / 2 + 4) / RIM));
        band.setAttribute("d", arc(Math.max(2, length / 2 - 1) / RIM));
      });
    }
    // O atalho sobe junto com o setor destacado
    tagged.forEach((item, n) => svg.children[n].classList.toggle("is-on", item.btn.dataset.hovered === "true" && !item.btn.disabled));
  }

  let pointer = { x: -1, y: -1 };
  addEventListener("pointermove", (e) => { pointer = { x: e.clientX, y: e.clientY }; }, true);

  addEventListener("keydown", (e) => {
    if (e.repeat || document.getElementById("board-radial-editor-backdrop")) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const confirming = document.getElementById("confirm-modal");
    if (confirming && !confirming.classList.contains("hidden")) return;
    const keys = combo(e);
    if (!keys) return;
    for (const [name, runner] of Object.entries(window.RadialShortcutRunners || {})) {
      if (!runner.active()) continue;
      const id = Object.entries(read(name)).find(([, value]) => value === keys)?.[0];
      if (!id) continue;
      // O atalho escolhido pela pessoa vale mais que o do módulo
      e.preventDefault();
      e.stopImmediatePropagation();
      runner.run(id, pointer.x, pointer.y);
      return;
    }
  }, true);

  // Ponto do mouse dentro da área do módulo; fora dela, o centro
  const within = (area, x, y) => {
    const r = area.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? { x, y } : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  window.RadialShortcuts = { combo, label, within, read };
})();

/* Janela do botão "?" da Lousa, do SPICE e do PDF: os atalhos criados no menu circular e os fixos do módulo */
(() => {
  // Atalhos fixos: ao criar ou mudar um no código, atualize aqui
  const MODULES = {
    board: { title: "Atalhos da Lousa", sections: [
      ["Ferramentas", [
        ["V", "Selecionar"],
        ["A", "Seta"],
        ["P", "Desenho livre"],
        ["Shift (segurar)", "Selecionar, até soltar a tecla"],
        ["Shift · Ctrl · Alt no menu circular", "Trocar a opção do ícone sob o mouse; de novo, volta (ex.: Selecionar e Mover tela)"],
        ["Arrastar o ícone para fora do círculo (toque)", "O mesmo no tablet, já escolhendo a outra opção; se houver mais, arraste mais longe"],
      ]],
      ["Navegação", [
        ["Dois toques rápidos com o dedo", "Menu circular; sobre um elemento, escrever nele (com Desenho livre ou Borracha, sempre o menu)"],
        ["Dedo, com Desenho livre ou Borracha", "Mover a lousa (a caneta desenha)"],
        ["Pinça com dois dedos", "Zoom e mover; os dois dedos precisam andar"],
        ["Espaço+arrastar", "Mover a lousa"],
        ["Botão do meio ou direito + arrastar", "Mover a lousa"],
        ["Clique duplo, segurar e arrastar", "Mover a lousa"],
        ["Roda do mouse", "Aproximar e afastar"],
      ]],
      ["Edição", [
        ["Ctrl+Z", "Desfazer"],
        ["Ctrl+Y · Ctrl+Shift+Z", "Refazer"],
        ["Um dedo parado + outro para a esquerda", "Desfazer uma vez; para a direita, refazer"],
        ["Ctrl+C · Ctrl+V", "Copiar e colar (Ctrl+V também cola imagens)"],
        ["Segurar 2 s no vazio (Selecionar)", "Colocar a imagem copiada ou uma da galeria"],
        ["Ctrl+G · Ctrl+Shift+G", "Agrupar e desagrupar"],
        ["Shift+clique", "Somar ou tirar da seleção"],
        ["Alt+arrastar uma região", "Mover só a região, sem o que está dentro"],
        ["Shift ao girar", "Girar devagar, sem travar nos ângulos retos"],
        ["Delete · Backspace", "Apagar o selecionado"],
        ["Clique duplo num elemento", "Escrever nele"],
        ["Selecionar um trecho + botão direito", "Cor e tamanho daquelas letras"],
        ["Shift+Enter", "Concluir o texto (clicar fora também conclui)"],
        ["Ctrl+Enter", "Executar o fluxo C/C++ selecionado"],
        ["Esc", "Fechar o menu ou a janela aberta, sair do editor ou desmarcar o selecionado"],
      ]],
      ["Apresentação", [
        ["→ · ↓ · Espaço · clique", "Próxima região"],
        ["← · ↑ · botão direito", "Região anterior"],
        ["Home · End", "Primeira e última"],
        ["Esc", "Sair da apresentação"],
      ]],
      ["Desenho CAD", [
        ["Botão direito", "Ferramentas; sobre um traço, as cotas e restrições dele"],
        ["Números · Tab", "Digitar a medida e alternar entre os campos"],
        ["Shift", "Desenhar sem encaixar em nada"],
        ["Shift+clique", "Juntar mais de um traço na seleção"],
        ["Ctrl+C · Ctrl+V · Ctrl+D", "Copiar, colar e duplicar traços"],
        ["Arrastar com o botão direito", "Mover a lousa"],
        ["Enter · Esc", "Concluir o desenho"],
        ["Clique duplo num desenho", "Abrir as ferramentas dele"],
      ]],
    ] },
    spice: { title: "Atalhos do SPICE Studio", sections: [
      ["Esquemático", [
        ["W", "Desenhar fio (de novo, volta a selecionar)"],
        ["R", "Girar o selecionado (ou o componente sendo arrastado)"],
        ["H", "Espelhar o selecionado"],
        ["Delete · Backspace", "Apagar o selecionado"],
        ["Ctrl+Z", "Desfazer"],
        ["Ctrl+Y · Ctrl+Shift+Z", "Refazer"],
        ["Ctrl+C · Ctrl+V", "Copiar e colar"],
        ["Shift+clique", "Somar ou tirar da seleção"],
        ["Clique duplo", "Editar o componente"],
        ["Esc", "Fechar menus e voltar a selecionar"],
      ]],
      ["Navegação", [
        ["Espaço+arrastar", "Mover o esquemático"],
        ["Botão do meio ou direito + arrastar", "Mover o esquemático"],
        ["Clique duplo no vazio, segurar e arrastar", "Mover o esquemático"],
        ["Clique com Formas de onda aberta", "Curva de tensão daquele ponto (de novo, tira)"],
        ["Shift+clique com Formas de onda aberta", "Curva de corrente"],
        ["Ctrl+clique com Formas de onda aberta", "Curva de potência do componente"],
        ["Clique na Chave Manual com o tempo real rodando", "Abre ou fecha a chave"],
        ["Botão direito numa curva das Formas de onda", "Cor, espessura (role o mouse) e traço"],
        ["Roda do mouse", "Aproximar e afastar"],
        ["Shift+roda", "Mover o esquemático"],
      ]],
      ["Netlist", [["Ctrl+Enter", "Simular (no editor de netlist)"]]],
    ] },
    pdf: { title: "Atalhos do leitor de PDF", sections: [
      ["Leitura", [
        ["← · →", "Página anterior e seguinte"],
        ["Ctrl+roda · pinça", "Zoom"],
        ["Botão direito + arrastar", "Mover a página"],
        ["Deslizar para os lados", "Passar a página, no modo Uma página"],
        ["Clique duplo no meio da página", "Ligar e desligar a marcação"],
        ["Clique duplo no botão de marcação", "Mostrar e ocultar o painel de marcações"],
      ]],
      ["Marcação", [
        ["Botão direito", "Menu circular"],
        ["Dedo parado + dois toques", "Menu circular, com outro dedo ou com a caneta"],
        ["Shift · Ctrl · Alt no menu circular", "Trocar a opção do ícone sob o mouse; de novo, volta"],
        ["Arrastar o ícone para cima (toque)", "O mesmo no tablet: passa para a opção seguinte daquele ícone"],
        ["Roda · pinça no menu circular", "Espessura da caneta, do marca-texto ou do laser"],
        ["Segurar uma cor · arrastar", "Em Cor do traço: apagar · trocar de lugar"],
        ["Shift ao desenhar uma forma", "Proporção igual, ou a seta em ângulos de 45°"],
        ["Ctrl+Z", "Desfazer (com a mão livre ou a borracha)"],
        ["Ctrl+Y · Ctrl+Shift+Z", "Refazer o traço"],
        ["Esc", "Fechar o menu, a área escolhida ou o recorte aberto"],
      ]],
    ] },
  };

  let panel = null, anchor = null;

  function close() {
    panel?.remove();
    anchor?.setAttribute("aria-expanded", "false");
    panel = anchor = null;
  }

  // Abre ou fecha a janela do módulo logo abaixo do botão
  function toggle(name, button) {
    const open = anchor !== button;
    close();
    if (!open) return;
    const { title, sections } = MODULES[name];
    const runner = window.RadialShortcutRunners?.[name];
    const mine = Object.entries(window.RadialShortcuts.read(name)).map(([id, keys]) => [keys, runner?.describe?.(id) || id]);
    const list = (rows) => `<dl>${rows.map(([keys, text]) => `<dt><kbd>${escapeHtml(keys)}</kbd></dt><dd>${escapeHtml(text)}</dd>`).join("")}</dl>`;
    panel = document.createElement("div");
    panel.className = "keys-help";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", title);
    panel.innerHTML = `<h4>Seus atalhos do menu circular</h4>
      ${mine.length ? list(mine) : "<p>Nenhum ainda. Em Configurações → Editar o menu circular, clique com o botão direito num ícone e escolha Inserir atalho.</p>"}
      ${sections.map(([heading, rows]) => `<h4>${heading}</h4>${list(rows)}`).join("")}`;
    panel.addEventListener("wheel", (e) => e.stopPropagation());
    panel.addEventListener("pointerdown", (e) => e.stopPropagation());
    (document.fullscreenElement || document.body).appendChild(panel);
    anchor = button;
    anchor.setAttribute("aria-expanded", "true");
    const r = button.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom + 6)}px`;
    panel.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, r.right - panel.offsetWidth)))}px`;
    panel.style.maxHeight = `${Math.round(Math.min(520, window.innerHeight - r.bottom - 16))}px`;
  }

  addEventListener("pointerdown", (e) => {
    if (panel && !panel.contains(e.target) && !anchor.contains(e.target)) close();
  }, true);
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); }, true);
  addEventListener("resize", close);

  window.ShortcutsHelp = { toggle, close };
})();

/* Reordenar os ícones de um menu circular: o anel se refaz sem o que está no mouse e, perto de um
   setor, abre ali o lugar onde ele vai cair. Usada pelo editor do menu da Lousa e pelo menu de cores
   dos tutoriais. Devolve { show(info), stop() } */
window.RadialReorder = ({ ring, source, buttons, ghostHtml, full }) => {
  const svg = ring.querySelector(".radial-ed-drop");
  const slice = () => svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "path"));
  const place = (el, angle, half) => ({ el, path: slice(), angle, half, to: angle, toHalf: half });
  const others = buttons.filter((b) => b !== source).map((b) => place(b,
    Math.atan2(parseFloat(b.style.getPropertyValue("--ry")), parseFloat(b.style.getPropertyValue("--rx"))),
    Math.min(Math.PI / buttons.length, Math.PI * 0.45)));
  if (source) source.style.display = "none";

  // O lugar de destino: o próprio ícone, apagado, no setor tracejado
  const ghost = document.createElement("div");
  ghost.className = "pdf-radial-item radial-ed-ring-item radial-ed-preview";
  ghost.innerHTML = ghostHtml;
  ghost.hidden = true;
  ring.appendChild(ghost);
  const slot = place(ghost, 0, 0);
  slot.path.setAttribute("class", "radial-ed-drop-slot");
  others.forEach((o) => o.path.setAttribute("class", "radial-slice"));
  ring.classList.add("is-dragging");

  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let frame = 0, shown = false;
  const point = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  const draw = (n) => {
    const a = n.angle - n.half + 0.012, b = n.angle + n.half - 0.012;
    const large = b - a > Math.PI ? 1 : 0;
    n.path.setAttribute("d", `M${point(47, a)}L${point(111, a)}A111 111 0 ${large} 1 ${point(111, b)}L${point(47, b)}A47 47 0 ${large} 0 ${point(47, a)}Z`);
    n.el.style.setProperty("--rx", `${(Math.cos(n.angle) * 78).toFixed(2)}px`);
    n.el.style.setProperty("--ry", `${(Math.sin(n.angle) * 78).toFixed(2)}px`);
  };
  // Cada quadro anda uma fração do que falta, sempre pelo caminho mais curto do círculo
  const tick = () => {
    let moving = false;
    for (const n of shown ? [...others, slot] : others) {
      const turn = Math.atan2(Math.sin(n.to - n.angle), Math.cos(n.to - n.angle));
      const grow = n.toHalf - n.half;
      const k = still || (Math.abs(turn) < 0.004 && Math.abs(grow) < 0.004) ? 1 : 0.24;
      n.angle += turn * k;
      n.half += grow * k;
      if (k < 1) moving = true;
      draw(n);
    }
    frame = moving ? requestAnimationFrame(tick) : 0;
  };

  const show = (info) => {
    const gap = info && !full ? info.targetSlot : null;
    const list = [...others];
    if (gap !== null) list.splice(gap, 0, slot);
    const step = (Math.PI * 2) / Math.max(1, list.length);
    list.forEach((n, i) => {
      n.to = -Math.PI / 2 + i * step;
      n.toHalf = Math.min(step / 2, Math.PI * 0.45);
    });
    // Menu cheio: o ícone novo entra no lugar do que está sob o mouse
    const replaced = info && full ? others[info.hoverIdx] : null;
    others.forEach((n) => n.el.classList.toggle("radial-ed-replaced", n === replaced));
    const visible = gap !== null || !!replaced;
    if (visible) {
      const at = replaced || slot;
      // Aparecendo agora, o lugar já nasce no setor certo em vez de voar até lá
      if (!shown || replaced) Object.assign(slot, { angle: at.to, half: at.toHalf, to: at.to, toHalf: at.toHalf });
      if (replaced) draw(slot);
    }
    shown = visible;
    ghost.hidden = !visible;
    slot.path.style.display = visible ? "" : "none";
    if (!frame) frame = requestAnimationFrame(tick);
  };
  show(null);
  return { show, stop: () => cancelAnimationFrame(frame) };
};
