/* =========================================================================
   SPICE Studio — arduino/oled-view.js
   Desenha os pontos da tela OLED em cima do símbolo. O estado vem do Worker (ssd1306.js).
   Exposto em window.OledView (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const W = 128, H = 64, SCREEN = { x: -56, y: -42, width: 192, height: 96 }; // dentro do símbolo: cada ponto, 1,5 por 1,5
  const lit = (dots, x, y) => !!((dots.charCodeAt((y >> 3) * W + x) >> (y & 7)) & 1);
  const el = (name, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

  let canvas = null;
  function picture(dots) {
    if (!canvas) canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const ctx = canvas.getContext("2d"), image = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lit(dots, x, y)) image.data.set([222, 244, 255, 255], (y * W + x) * 4);
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL();
  }

  function paint(g, view) {
    if (!g.firstChild) g.append(el("rect", { ...SCREEN, rx: 2, class: "oled-back" }), el("image", { ...SCREEN, preserveAspectRatio: "none", class: "oled-dots" }));
    const image = g.lastChild;
    if (g.shown !== view.dots) { g.shown = view.dots; image.setAttribute("href", picture(view.dots)); }
    image.style.opacity = view.glow.toFixed(2);
  }

  const api = { paint, lit, SCREEN };
  root.OledView = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
