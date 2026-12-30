/* =========================================================================
   SPICE Studio 3D — spice-3d-readout.js
   Os números sobre a bancada: a etiqueta do que se aponta, as linhas da ponta
   de prova, as etiquetas fixas dos nós e a marca de quem passou do limite. São
   elementos da página, levados a cada quadro para cima do ponto da cena.
   ========================================================================= */
const SIGN = { v: ["V", "#dc2626", "Tensão"], i: ["A", "#2563eb", "Corrente"], p: ["W", "#16a34a", "Potência"] };
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const move = (el, x, y) => { el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };

/** createReadout(ui, { onCurve, onPart }): onPart(id) quando uma marca é clicada; onCurve("v" | "i" | "p") quando, no toque, a pessoa aperta uma linha da ponta de prova. */
export function createReadout(ui, { onCurve, onPart }) {
  const tip = document.createElement("div"), layer = document.createElement("div");
  tip.className = "spice-3d-read";
  tip.hidden = true;
  layer.className = "spice-3d-labels";
  ui.append(layer, tip);
  let anchor = null, shape = "", wide = 0;
  const labels = [], marks = new Map(), spots = new Map(); // spots: avisos de montagem e curvas, presos a um furo ou a uma peça
  layer.addEventListener("click", (e) => { const b = e.target.closest("[data-part]"); if (b) onPart(b.dataset.part); });
  function setSpots(kind, list, dress) {
    const wanted = new Map(list.map((s) => [`${kind} ${s.key}`, s]));
    for (const [key, s] of spots) if (key.startsWith(kind) && !wanted.has(key)) { s.el.remove(); spots.delete(key); }
    for (const [key, s] of wanted) {
      const el = spots.get(key)?.el || layer.appendChild(document.createElement("span"));
      dress(el, s);
      spots.set(key, { ...s, el });
    }
  }
  // As curvas de uma mesma peça ficam lado a lado
  const side = (key) => { const kin = key[0] === "c" ? [..."vip"].filter((m) => spots.has(key.slice(0, -1) + m)) : []; return kin.length > 1 ? (kin.indexOf(key.at(-1)) - (kin.length - 1) / 2) * 14 : 0; };
  tip.addEventListener("click", (e) => { const b = e.target.closest("[data-curve]"); if (b) onCurve(b.dataset.curve); });

  // As partes ficam; só o texto muda, e a largura só cresce: assim os números não tremem
  function shell(next, html, target) {
    if (shape !== next) { shape = next; tip.innerHTML = html; wide = 0; tip.style.minWidth = ""; }
    if (anchor?.key !== target.key) { wide = 0; tip.style.minWidth = ""; }
    anchor = target;
    tip.hidden = false;
  }
  const settle = () => { const w = tip.offsetWidth; if (w > wide) { wide = w; tip.style.minWidth = `${w}px`; } };

  return {
    /** target: { key, x, y, z } na cena. parts: [{ text, unit?, limit? }] em uma linha só. */
    show(target, parts) {
      shell(`line${parts.length}`, parts.map(() => "<span></span>").join(""), target);
      tip.classList.remove("is-probe");
      parts.forEach((p, i) => {
        const el = tip.children[i];
        setText(el, p.text);
        for (const [k, v] of [["unit", p.unit], ["limit", p.limit]]) if ((el.dataset[k] || "") !== (v || "")) { if (v) el.dataset[k] = v; else delete el.dataset[k]; }
      });
      settle();
    },
    /** rows: [{ mode, text, on, color, next }], uma por grandeza. */
    showProbe(target, title, rows) {
      shell(`probe${rows.map((r) => r.mode).join("")}`, `<b></b>${rows.map((r) => `<button type="button" data-curve="${r.mode}"><i style="background:${SIGN[r.mode][1]}">${SIGN[r.mode][0]}</i><span></span><em hidden></em><small></small></button>`).join("")}`, target);
      tip.classList.add("is-probe");
      setText(tip.firstElementChild, title);
      rows.forEach((r, i) => {
        const b = tip.children[i + 1], [, text, dot, note] = b.children;
        setText(text, r.text);
        b.dataset.next = String(!!r.next);
        b.setAttribute("aria-pressed", String(!!r.on));
        b.setAttribute("aria-label", `${SIGN[r.mode][2]}: ${r.on ? "tirar do" : "pôr no"} gráfico`);
        dot.hidden = !r.on;
        dot.style.setProperty("--curve", r.color || "#6366f1");
        setText(note, r.on ? "no gráfico" : "");
      });
      settle();
    },
    hide() { tip.hidden = true; anchor = null; },
    get target() { return tip.hidden ? null : anchor; },

    /** As etiquetas fixas: [{ key, text, unit }]. Quem as põe no lugar é place(). */
    setLabels(list) {
      while (labels.length > list.length) labels.pop().remove();
      list.forEach((l, i) => {
        if (!labels[i]) { labels[i] = document.createElement("span"); labels[i].className = "spice-3d-live"; layer.append(labels[i]); }
        setText(labels[i], l.text);
        if (labels[i].dataset.unit !== l.unit) labels[i].dataset.unit = l.unit;
      });
    },
    sizeOf: (i) => ({ w: labels[i]?.offsetWidth || 0, h: labels[i]?.offsetHeight || 0 }),
    /** at: o centro da etiqueta i em px, ou null para escondê-la. */
    placeLabel(i, at) {
      const el = labels[i];
      if (!el) return;
      if (el.hidden !== !at) el.hidden = !at;
      if (at) move(el, at.x - el.offsetWidth / 2, at.y - el.offsetHeight / 2);
    },

    /** strains: Map id → { level }. No máximo oito, e quem passou vem primeiro. */
    setMarks(strains) {
      const wanted = new Map([...strains].sort(([, a], [, b]) => (b.level === "over") - (a.level === "over")).slice(0, 8));
      for (const [id, el] of marks) if (!wanted.has(id)) { el.remove(); marks.delete(id); }
      for (const [id, s] of wanted) {
        if (!marks.has(id)) { const el = document.createElement("span"); el.className = "spice-3d-mark"; el.textContent = "!"; el.setAttribute("aria-hidden", "true"); el.dataset.part = id; layer.append(el); marks.set(id, el); }
        marks.get(id).dataset.limit = s.level;
      }
    },
    /** Os avisos de montagem: [{ key, id, title, level: "warn" | "bad", hole }]. */
    setWarnings: (list) => setSpots("w", list, (el, s) => { el.className = "spice-3d-mark is-warning"; el.dataset.level = s.level; el.dataset.part = s.id; el.title = s.title; setText(el, "!"); }),
    /** As curvas que estão no gráfico: [{ key, id, hole, sign, color }]. */
    setPins: (list) => setSpots("c", list, (el, s) => { el.className = "spice-3d-curve"; el.style.background = s.color || "#6366f1"; setText(el, s.sign); }),
    /** toPixels(x, y, z) leva um ponto da cena à tela; topOf(id), o alto de uma peça. area: { w, h }. */
    painted(toPixels, topOf, area) {
      for (const [id, el] of marks) {
        const top = topOf(id), at = top && toPixels(top.x, top.y, top.z), half = el.offsetWidth / 2;
        el.hidden = !at;
        if (at) move(el, at.x - half, at.y - 12 - half);
      }
      for (const [key, s] of spots) {
        const top = !s.hole && topOf(s.id), at = s.hole ? toPixels(s.hole.x, 0, s.hole.z) : top && toPixels(top.x, top.y, top.z), half = s.el.offsetWidth / 2;
        s.el.hidden = !at;
        if (at) move(s.el, at.x - half + side(key), at.y - (key[0] === "c" ? 8 : 10) - half * 2);
      }
      if (tip.hidden || !anchor) return;
      const at = toPixels(anchor.x, anchor.y, anchor.z);
      if (!at) return;
      const w = tip.offsetWidth, h = tip.offsetHeight, above = at.y - 16 - h;
      move(tip, Math.max(6, Math.min(area.w - w - 6, at.x - w / 2)), above > 4 ? above : Math.min(area.h - h - 6, at.y + 16));
    }
  };
}
