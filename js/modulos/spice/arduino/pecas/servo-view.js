/* =========================================================================
   SPICE Studio — arduino/servo-view.js
   Desenha o braço do servo na posição em que está, em cima do símbolo, com o ângulo escrito. O estado vem do Worker (servo.js).
   Exposto em window.ServoView (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const X = 30, Y = 0; // eixo, dentro do símbolo
  const el = (name, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const text = (view) => (view.power ? `${Math.round(view.angle)}°` : "");

  // 0° à direita, 90° para cima e 180° à esquerda, com o eixo visto de cima
  const turn = (angle) => `rotate(${-angle} ${X} ${Y})`;

  // c: o componente, para o número não ficar de cabeça para baixo nem espelhado
  function paint(g, view, c = {}) {
    if (!g.firstChild) {
      const arm = el("g", {});
      arm.append(el("path", { d: `M${X - 9} -6 Q${X - 13} 0 ${X - 9} 6 L${X + 46} 3.5 Q${X + 50} 0 ${X + 46} -3.5 Z`, class: "servo-arm" }), el("circle", { cx: X, cy: Y, r: 3, class: "servo-axis" }), el("circle", { cx: X + 42, cy: Y, r: 1.4, class: "servo-axis" }));
      g.append(arm, el("text", { class: "servo-angle", "text-anchor": "middle", "font-size": 11 }));
    }
    const [arm, label] = g.children, at = turn(view.angle), upright = `translate(${X} 44) scale(${c.flipX ? -1 : 1} ${c.flipY ? -1 : 1}) rotate(${-(c.rot || 0)}) translate(0 4)`;
    if (arm.getAttribute("transform") !== at) arm.setAttribute("transform", at);
    if (label.getAttribute("transform") !== upright) label.setAttribute("transform", upright);
    if (label.textContent !== text(view)) label.textContent = text(view);
    g.style.opacity = view.power ? "" : "0.45";
  }

  const api = { paint, turn, text };
  root.ServoView = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
