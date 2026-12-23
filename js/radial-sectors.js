/* Visual dos menus circulares (Lousa, Leitor de PDF, SPICE e Modelagem 3D):
   vidro transparente, um setor por ícone que se eleva inteiro e um feixe de neon fosco indo do centro à borda.
   Só decora o menu já desenhado; o destaque segue o atributo data-hovered de cada botão. */
(() => {
  const MENUS = "#pdf-context-menu, #board-context-menu, #m3d-context-menu, .spice-radial-menu, #board-radial-editor-ring";
  const NS = "http://www.w3.org/2000/svg";
  const INNER = 47, OUTER = 111, LIFT = 9;
  const ICON = 78 + LIFT, HALO = 20; // distância do ícone erguido e raio da luz em volta dele
  const ITEMS = ".pdf-radial-item[data-item-id], .spice-radial-item";

  const point = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const angleOf = (btn) => Math.atan2(parseFloat(btn.style.getPropertyValue("--ry")), parseFloat(btn.style.getPropertyValue("--rx")));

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
      if (menu.querySelector(".radial-fx")) update(menu);
      else decorate(menu);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-hovered", "data-active"] });

  // 3D e SPICE só destacavam com o mouse em cima do botão; aqui o setor inteiro vale
  let current = null;
  const fire = (btn, types) => types.forEach((type) => btn.dispatchEvent(new MouseEvent(type)));
  document.addEventListener("pointermove", (e) => {
    const menu = e.target.closest?.("#m3d-context-menu, .spice-radial-menu");
    if (!menu?._radial) { current = null; return; }
    if (e.target.closest("button")) { current = e.target.closest(ITEMS); return; }
    const r = menu.getBoundingClientRect();
    const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    const dist = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
    const hit = dist >= INNER && dist <= OUTER + LIFT
      ? menu._radial.list.find((s) => !s.btn.disabled && Math.abs(turn(angle - s.angle)) <= s.half)?.btn || null
      : null;
    if (hit === current && (!hit || hit.dataset.hovered === "true")) return;
    if (current && current !== hit) fire(current, ["pointerleave"]);
    current = hit;
    if (hit) fire(hit, ["mouseenter", "pointerenter"]);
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
    if (e.button !== 0 || !current || !e.target.closest?.(".spice-radial-menu .pdf-radial-ring")) return;
    e.preventDefault();
    e.stopPropagation();
    const btn = current;
    btn.dispatchEvent(new PointerEvent("pointerdown", e));
    addEventListener("pointerup", () => btn.click(), { once: true });
  }, true);
})();
