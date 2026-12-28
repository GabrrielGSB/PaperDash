/* =========================================================================
   SPICE Studio — arduino/lcd-view.js
   Desenha o LCD 16×2 em cima do símbolo: os pontos de cada letra, a luz de fundo e o contraste. O estado vem do Worker
   (lcd1602.js). Letras do HD44780 mais comum (A00): ASCII, katakana e alguns símbolos; não há letras com acento do português.
   Exposto em window.LcdView (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  // Cinco colunas por letra, em hexadecimal; o bit 0 é o ponto de cima
  const FONT = {
    0x20: "0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649552250 0005030000 001C224100 0041221C00 14083E0814 08083E0808 0050300000 0808080808 0060600000 2010080402"
      + " 3E5149453E 00427F4000 4261514946 2141454B31 1814127F10 2745454539 3C4A494930 0171090503 3649494936 064949291E 0036360000 0056360000 0814224100 1414141414 0041221408 0201510906"
      + " 324979413E 7E1111117E 7F49494936 3E41414122 7F4141221C 7F49494941 7F09090901 3E4149497A 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F020C027F 7F0408107F 3E4141413E"
      + " 7F09090906 3E4151215E 7F09192946 4649494931 01017F0101 3F4040403F 1F2040201F 3F4038403F 6314081463 0708700807 6151494543 007F414100 15167C1615 0041417F00 0402010204 4040404040"
      + " 0001020400 2054545478 7F48444438 3844444420 384444487F 3854545418 087E090102 0C5252523E 7F08040478 00447D4000 2040443D00 7F10284400 00417F4000 7C04180478 7C08040478 3844444438"
      + " 7C14141408 081414187C 7C08040408 4854545420 043F444020 3C4040207C 1C2040201C 3C4030403C 4428102844 0C5050503C 4464544C44 0008364100 00007F0000 0041360800 08082A1C08 081C2A0808",
    0xa1: "7050700000 00000F0101 4040780000 1020400000 0018180000 0A4A4A2A1E 044434140C 2010780400 18084C4838 4848784848 4828187C08 087C082818 4048487840 5454547C00 1C005C403C"
      + " 0808080808 01413D0907 10087C0201 0E0243221E 42427E4242 22120A7F02 423F02423E 0A0A7F0A0A 084642221E 0403423E02 424242427E 024F221F02 4A4A40201C 4222122A46 023F424A46 064840201E"
      + " 08464A321E 0A4A3E0908 0E004E201E 04453D0504 007F081000 44241F0404 4042424240 422A122A06 22127B1622 0040201F00 7800020478 3F44444444 024242221E 0402040830 32027F0232 021222520E"
      + " 002A2A2A40 3824222070 4028102806 0A3E4A4A4A 047F04140C 4042427E40 4A4A4A4A7E 040545251C 0F40201F00 7C007E4030 7E40201008 7E4242427E 0E0242221E 4242402018 0204010200 0705070000"
      + " 384448304C 2055545578 F854545428 2854544420 FC4040207C 38444C5424 F048444438 38444444FC 20403C0404 04040E0000 0084857D00 0A040A0000 18247E2410 147E554040 7C09050578 3845444538"
      + " FC48444438 38444448FC 3C4A4A4A3C 3028102818 5864046458 3C4140217C 6355494141 443C047C44 4529112945 1CA0A0A07C 14147C1412 443C141474 7C141C147C 1010541010 0000000000 FFFFFFFFFF"
  };
  const ROM = [];
  for (const [first, text] of Object.entries(FONT)) text.split(" ").forEach((g, i) => { ROM[Number(first) + i] = g.match(/../g).map((h) => parseInt(h, 16)); });
  const BLANK = [0, 0, 0, 0, 0];

  // As cinco colunas de um código. De 0 a 15 são os desenhos do programa, guardados linha por linha
  function glyph(code, cg) {
    if (code > 15) return ROM[code] || BLANK;
    const rows = cg.slice((code & 7) * 8, (code & 7) * 8 + 8);
    return [4, 3, 2, 1, 0].map((bit) => rows.reduce((v, r, y) => v | (((r >> bit) & 1) << y), 0));
  }

  // Tela dentro do símbolo. Cada ponto ocupa DX por DY; uma letra são 5 pontos e um espaço
  const DX = 3, DY = 3.3, LEFT = -153, TOP = -22, GAP = 5;
  const SCREEN = { x: -168, y: -34, width: 316, height: 84 };
  const spot = (i) => [LEFT + (i & 15) * 6 * DX, TOP + (i >> 4) * (8 * DY + GAP)];
  const dot = (x, y) => `M${+x.toFixed(2)} ${+y.toFixed(2)}h${DX - 0.35}v${DY - 0.35}h-${DX - 0.35}z`;

  function dots(view) {
    let d = "";
    for (let i = 0; i < 32; i++) {
      const cols = view.blocks ? (i < 16 ? [255, 255, 255, 255, 255] : BLANK) : glyph(view.cells[i], view.cg), [x, y] = spot(i);
      cols.forEach((c, k) => { for (let r = 0; r < 8; r++) if (c & (1 << r)) d += dot(x + k * DX, y + r * DY); });
    }
    if (view.cursor && view.at >= 0) { const [x, y] = spot(view.at); for (let k = 0; k < 5; k++) d += dot(x + k * DX, y + 7 * DY); }
    return d;
  }
  // Todos os pontos: com contraste demais, até os apagados aparecem
  let every = "";
  const grid = () => { if (!every) for (let i = 0; i < 32; i++) { const [x, y] = spot(i); for (let k = 0; k < 5; k++) for (let r = 0; r < 8; r++) every += dot(x + k * DX, y + r * DY); } return every; };

  /* Quanto se vê de cada coisa, de 0 a 1. drive: tensão entre VDD e V0, que faz o contraste. O texto surge perto de 2,8 V e fica
     cheio aos 4,2 V; acima de 4,6 V, os pontos apagados começam a aparecer */
  const clamp = (x) => Math.min(1, Math.max(0, x));
  function looks({ power, drive, light }) {
    const seen = 0.3 + 0.7 * clamp(light);
    return { text: power ? clamp((drive - 2.8) / 1.4) * seen : 0, ghost: power ? clamp((drive - 4.6) / 0.8) * 0.28 * seen : 0, glow: clamp(light) };
  }

  const el = (name, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  // g: grupo do símbolo, já na posição; só refaz o que mudou
  function paint(g, view) {
    if (!g.firstChild) {
      g.append(el("rect", { ...SCREEN, rx: 5, class: "lcd-back" }), el("rect", { ...SCREEN, rx: 5, class: "lcd-glow" }), el("path", { d: grid(), class: "lcd-ghost" }), el("path", { class: "lcd-dots" }), el("rect", { width: 5 * DX, height: 8 * DY, class: "lcd-blink" }));
    }
    const [, glow, ghost, text, blink] = g.children, { text: a, ghost: b, glow: c } = looks(view), d = dots(view);
    if (g.shown !== d) { g.shown = d; text.setAttribute("d", d); }
    glow.style.opacity = c.toFixed(2); ghost.style.opacity = b.toFixed(2); text.style.opacity = a.toFixed(2);
    const on = view.blink && view.at >= 0 && a > 0;
    blink.style.display = on ? "" : "none";
    if (on) { const [x, y] = spot(view.at); blink.setAttribute("x", x); blink.setAttribute("y", y); blink.style.setProperty("--lcd", a.toFixed(2)); }
  }

  const api = { glyph, dots, looks, paint, SCREEN };
  root.LcdView = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
