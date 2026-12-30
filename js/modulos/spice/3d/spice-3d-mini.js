/* =========================================================================
   SPICE Studio 3D — spice-3d-mini.js
   A miniatura do esquema no canto da bancada, com o guia ligado: o que falta fica
   claro, o que está errado fica vermelho, e clicar em um símbolo leva à peça.
   ========================================================================= */
const NS = "http://www.w3.org/2000/svg";
const onSegment = ([x, y], [ax, ay], [bx, by]) => Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) < 0.5 && x >= Math.min(ax, bx) - 0.5 && x <= Math.max(ax, bx) + 0.5 && y >= Math.min(ay, by) - 0.5 && y <= Math.max(ay, by) + 0.5;
const touches = (wire, point) => wire.points.some((p, i) => i > 0 && onSegment(point, wire.points[i - 1], p));

/** Os fios do esquema ligados a um destes pontos: Set de ids. */
export function wiresFrom(wires, points) {
  const found = new Set(), queue = [...points], list = wires.filter((w) => w.points?.length > 1);
  while (queue.length) {
    const point = queue.pop();
    for (const w of list) if (!found.has(w.id) && touches(w, point)) {
      found.add(w.id);
      queue.push(...w.points);
      // Um fio que termina no meio deste também é do mesmo nó
      for (const o of list) if (!found.has(o.id)) for (const end of [o.points[0], o.points.at(-1)]) if (touches(w, end)) queue.push(end);
    }
  }
  return found;
}

/**
 * createMini(ui, { open, onOpen, onPart, onFlat }): { draw, paint, show }
 * onPart(id, evento): apertaram um símbolo. onFlat(): duplo clique no fundo. onOpen(aberta): para lembrar.
 */
export function createMini(ui, { open = true, onOpen, onPart, onFlat }) {
  const el = document.createElement("section");
  el.className = "spice-3d-panel spice-3d-mini";
  el.hidden = true;
  el.setAttribute("aria-label", "Miniatura do esquema");
  el.innerHTML = '<button type="button" class="spice-3d-mini-top"><span>Esquema</span><i aria-hidden="true"></i></button>';
  const svg = el.appendChild(document.createElementNS(NS, "svg")), top = el.firstElementChild;
  svg.setAttribute("aria-hidden", "true");
  ui.append(el);
  const fold = () => { el.classList.toggle("is-folded", !open); top.setAttribute("aria-expanded", String(open)); top.title = open ? "Recolher o esquema" : "Mostrar o esquema"; };
  fold();
  top.addEventListener("click", () => { open = !open; fold(); onOpen(open); });
  const partAt = (e) => e.target.closest("[data-id]")?.dataset.id;
  svg.addEventListener("pointerdown", (e) => { const id = partAt(e); if (id && e.button === 0) { e.preventDefault(); onPart(id, e); } });
  svg.addEventListener("dblclick", (e) => { if (!partAt(e)) onFlat(); });
  let seen = "";

  return {
    show(on) { el.hidden = !on; },
    /** snapshot: { html, box: { x, y, w, h } }, de snapshot() do esquemático. */
    draw(snapshot) {
      if (!snapshot || snapshot.html === seen) return;
      seen = snapshot.html;
      const { x, y, w, h } = snapshot.box, pad = 24;
      svg.setAttribute("viewBox", `${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}`);
      svg.innerHTML = snapshot.html;
      // A seleção, as animações e os nomes de classe são do 2D
      for (const g of svg.querySelectorAll("[data-id]")) g.setAttribute("class", "spice-3d-mini-part");
      for (const line of svg.querySelectorAll(".spice-sch-wire")) { if (line.classList.contains("is-selected")) line.setAttribute("stroke", "currentColor"); line.removeAttribute("class"); }
      for (const g of svg.querySelectorAll(".is-entering")) g.classList.remove("is-entering");
    },
    /** missing e wrong: Set de ids · lit: ids em destaque · wires: Set dos fios do nó apontado. */
    paint({ missing, wrong, lit, wires }) {
      for (const g of svg.querySelectorAll("[data-id]")) {
        const id = g.dataset.id;
        g.dataset.state = wrong.has(id) ? "wrong" : lit.includes(id) ? "lit" : missing.has(id) ? "missing" : "";
      }
      for (const line of svg.querySelectorAll("[data-wire]")) line.classList.toggle("is-lit", wires.has(line.dataset.wire));
    }
  };
}
