/* =========================================================================
   SPICE Studio — spice-symbols.js
   Catálogo paramétrico de símbolos (grade normalizada GRID = 20px) +
   matemática única de pinos usada tanto no desenho quanto no netlist.
   Exposto em window.SpiceSymbols (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const GRID = 20;

  function snapToGrid(v) {
    return Math.round(v / GRID) * GRID;
  }

  // Transformação afim única — usada TANTO para desenhar quanto para extrair o netlist.
  function pinToWorld(comp, pin) {
    let x = pin.x;
    let y = pin.y;
    if (comp.flipX) x = -x;
    if (comp.flipY) y = -y;
    const r = ((comp.rot || 0) % 360 + 360) % 360;
    let rx = x, ry = y;
    if (r === 90) { rx = -y; ry = x; }
    else if (r === 180) { rx = -x; ry = -y; }
    else if (r === 270) { rx = y; ry = -x; }
    return { x: comp.x + rx, y: comp.y + ry };
  }

  // Catálogo em ordem exata de pinos do SPICE (todos em múltiplos inteiros de GRID = 20).
  const SYMBOLS = {
    resistor: {
      kind: "resistor", label: "Resistor", prefix: "R", category: "Passivos",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { value: "1k" },
      fields: ["value", "tc", "rtemp"],
      currentHint: "@{id}[i]",
      svgBody: `<path d="M0 -40 V-24 L-9 -19 L9 -11 L-9 -3 L9 5 L-9 13 L9 21 L0 24 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    capacitor: {
      kind: "capacitor", label: "Capacitor", prefix: "C", category: "Passivos",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { value: "1u" },
      fields: ["value", "ic"],
      currentHint: "@{id}[i]",
      svgBody: `<path d="M0 -40 V-6 M-16 -6 H16 M-16 6 H16 M0 6 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    inductor: {
      kind: "inductor", label: "Indutor", prefix: "L", category: "Passivos",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { value: "100u" },
      fields: ["value", "ic", "rser"],
      currentHint: "i({id})",
      svgBody: `<path d="M0 -40 V-24 A6 6 0 0 1 0 -12 A6 6 0 0 1 0 0 A6 6 0 0 1 0 12 A6 6 0 0 1 0 24 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    vsource: {
      kind: "vsource", label: "Fonte de Tensão", prefix: "V", category: "Fontes",
      pins: [{ name: "+", x: 0, y: -40 }, { name: "-", x: 0, y: 40 }],
      defaults: { value: "DC 5" },
      fields: ["value"],
      currentHint: "i({id})",
      svgBody: `<circle cx="0" cy="0" r="18" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M0 -40 V-18 M0 18 V40 M-5 -8 H5 M0 -13 V-3 M-5 9 H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    isource: {
      kind: "isource", label: "Fonte de Corrente", prefix: "I", category: "Fontes",
      pins: [{ name: "+", x: 0, y: -40 }, { name: "-", x: 0, y: 40 }],
      defaults: { value: "DC 1m" },
      fields: ["value"],
      currentHint: null,
      svgBody: `<circle cx="0" cy="0" r="18" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M0 -40 V-18 M0 18 V40 M0 -10 V10 M-5 4 L0 10 L5 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    diode: {
      kind: "diode", label: "Diodo", prefix: "D", category: "Semicondutores",
      pins: [{ name: "A", x: 0, y: -40 }, { name: "K", x: 0, y: 40 }],
      defaults: { model: "D_IDEAL" },
      fields: ["model"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M0 -40 V-10 M-12 -10 H12 L0 10 Z M-12 10 H12 M0 10 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    zener: {
      kind: "zener", label: "Diodo Zener", prefix: "D", category: "Semicondutores",
      pins: [{ name: "A", x: 0, y: -40 }, { name: "K", x: 0, y: 40 }],
      defaults: { model: "DZ_5V1" },
      fields: ["model", "bv"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M0 -40 V-10 M-12 -10 H12 L0 10 Z M-16 6 L-12 10 H12 L16 14 M0 10 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    bjt_npn: {
      kind: "bjt_npn", label: "BJT NPN", prefix: "Q", category: "Semicondutores",
      // Ordem SPICE: [C, B, E]
      pins: [{ name: "C", x: 20, y: -40 }, { name: "B", x: -40, y: 0 }, { name: "E", x: 20, y: 40 }],
      defaults: { model: "NPN_GEN" },
      fields: ["model"],
      currentHint: "@{id}[ic]",
      svgBody: `<path d="M-40 0 H-10 M-10 -18 V18 M-10 -8 L20 -24 V-40 M-10 8 L20 24 V40 M10 23 L19 23 L14 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    bjt_pnp: {
      kind: "bjt_pnp", label: "BJT PNP", prefix: "Q", category: "Semicondutores",
      // Ordem SPICE: [C, B, E]
      pins: [{ name: "C", x: 20, y: 40 }, { name: "B", x: -40, y: 0 }, { name: "E", x: 20, y: -40 }],
      defaults: { model: "PNP_GEN" },
      fields: ["model"],
      currentHint: "@{id}[ic]",
      svgBody: `<path d="M-40 0 H-10 M-10 -18 V18 M-10 -8 L20 -24 V-40 M-10 8 L20 24 V40 M-1 -14 L-9 -8 L0 -6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    mos_n: {
      kind: "mos_n", label: "MOSFET N", prefix: "M", category: "Semicondutores",
      // Ordem SPICE: [D, G, S] (bulk B amarrado a S no netlist-gen)
      pins: [{ name: "D", x: 20, y: -40 }, { name: "G", x: -40, y: 0 }, { name: "S", x: 20, y: 40 }],
      defaults: { model: "NMOS_GEN", W: "100u", L: "1u" },
      fields: ["model", "W", "L"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M-40 0 H-14 M-14 -16 V16 M-6 -18 V-8 M-6 -5 V5 M-6 8 V18 M-6 -13 H20 V-40 M-6 13 H20 V40 M-6 0 H20 V13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    mos_p: {
      kind: "mos_p", label: "MOSFET P", prefix: "M", category: "Semicondutores",
      // Ordem SPICE: [D, G, S]
      pins: [{ name: "D", x: 20, y: 40 }, { name: "G", x: -40, y: 0 }, { name: "S", x: 20, y: -40 }],
      defaults: { model: "PMOS_GEN", W: "100u", L: "1u" },
      fields: ["model", "W", "L"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M-40 0 H-14 M-14 -16 V16 M-6 -18 V-8 M-6 -5 V5 M-6 8 V18 M-6 -13 H20 V-40 M-6 13 H20 V40 M-6 0 H20 V-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    sw_v: {
      kind: "sw_v", label: "Chave SW", prefix: "S", category: "Controle",
      // Ordem SPICE: [n+, n-, nc+, nc-]
      pins: [
        { name: "n+", x: 20, y: -40 }, { name: "n-", x: 20, y: 40 },
        { name: "nc+", x: -40, y: -20 }, { name: "nc-", x: -40, y: 20 }
      ],
      defaults: { model: "SWMOD", Vt: "2.5", Vh: "0.1", Ron: "0.05", Roff: "1e6" },
      fields: ["Vt", "Vh", "Ron", "Roff"],
      currentHint: "@{id}[i]",
      svgBody: `<rect x="-24" y="-24" width="52" height="48" rx="4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="M20 -40 V-14 L8 12 M20 14 V40 M-40 -20 H-24 M-40 20 H-24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    e_src: {
      kind: "e_src", label: "VCVS (E)", prefix: "E", category: "Controle",
      pins: [
        { name: "n+", x: 20, y: -40 }, { name: "n-", x: 20, y: 40 },
        { name: "nc+", x: -40, y: -20 }, { name: "nc-", x: -40, y: 20 }
      ],
      defaults: { gain: "10" },
      fields: ["gain"],
      currentHint: "i({id})",
      svgBody: `<polygon points="20,-20 40,0 20,20 0,0" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M20 -40 V-20 M20 20 V40 M-40 -20 H-12 M-40 20 H-12" fill="none" stroke="currentColor" stroke-width="2"/>`
    },
    g_src: {
      kind: "g_src", label: "VCCS (G)", prefix: "G", category: "Controle",
      pins: [
        { name: "n+", x: 20, y: -40 }, { name: "n-", x: 20, y: 40 },
        { name: "nc+", x: -40, y: -20 }, { name: "nc-", x: -40, y: 20 }
      ],
      defaults: { gain: "1m" },
      fields: ["gain"],
      currentHint: null,
      svgBody: `<polygon points="20,-20 40,0 20,20 0,0" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M20 -40 V-20 M20 20 V40 M20 -8 V8 M15 3 L20 8 L25 3 M-40 -20 H-12 M-40 20 H-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    opamp_ideal: {
      kind: "opamp_ideal", label: "Amp-Op Ideal", prefix: "X", category: "Analógico",
      // Ordem SPICE: [in+, in-, out]
      pins: [{ name: "in+", x: -40, y: -20 }, { name: "in-", x: -40, y: 20 }, { name: "out", x: 40, y: 0 }],
      defaults: { subckt: "PD_OPAMP_IDEAL" },
      fields: ["subckt"],
      currentHint: null,
      svgBody: `<polygon points="-24,-32 -24,32 28,0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        <path d="M-40 -20 H-24 M-40 20 H-24 M28 0 H40 M-18 -16 H-10 M-14 -20 V-12 M-18 16 H-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    transformer: {
      kind: "transformer", label: "Transformador", prefix: "K", category: "Passivos",
      pins: [
        { name: "p1", x: -20, y: -40 }, { name: "p2", x: -20, y: 40 },
        { name: "s1", x: 20, y: -40 }, { name: "s2", x: 20, y: 40 }
      ],
      defaults: { L1: "10m", L2: "10m", k: "0.99" },
      fields: ["L1", "L2", "k"],
      currentHint: null,
      svgBody: `<path d="M-20 -40 V-24 A6 6 0 0 1 -20 -12 A6 6 0 0 1 -20 0 A6 6 0 0 1 -20 12 A6 6 0 0 1 -20 24 V40
        M20 -40 V-24 A6 6 0 0 0 20 -12 A6 6 0 0 0 20 0 A6 6 0 0 0 20 12 A6 6 0 0 0 20 24 V40
        M-3 -24 V24 M3 -24 V24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    ground: {
      kind: "ground", label: "Terra (0)", prefix: "", category: "Conexões",
      pins: [{ name: "0", x: 0, y: 0 }],
      defaults: {},
      fields: [],
      currentHint: null,
      svgBody: `<path d="M0 0 V14 M-14 14 H14 M-9 20 H9 M-4 26 H4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    net_label: {
      kind: "net_label", label: "Rótulo de Nó", prefix: "", category: "Conexões",
      pins: [{ name: "0", x: 0, y: 0 }],
      defaults: { name: "VOUT" },
      fields: ["name"],
      currentHint: null,
      svgBody: `<path d="M0 0 V-10 L-8 -18 H8 L0 -10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`
    }
  };

  function getSymbol(kind) {
    return SYMBOLS[kind] || null;
  }

  function getPinsWorld(comp) {
    const sym = getSymbol(comp.kind);
    if (!sym) return [];
    return sym.pins.map((p, index) => {
      const w = pinToWorld(comp, p);
      return { index, name: p.name, x: w.x, y: w.y };
    });
  }

  // Posição de rótulos sem deixar texto de cabeça para baixo em 180°/270°
  function getLabelOffset(comp) {
    const r = ((comp.rot || 0) % 360 + 360) % 360;
    if (r === 90 || r === 270) return { x: 0, y: -26, anchor: "middle" };
    return { x: 24, y: -4, anchor: "start" };
  }

  function listPalette() {
    return Object.values(SYMBOLS).map(s => ({
      kind: s.kind, label: s.label, prefix: s.prefix, category: s.category
    }));
  }

  const api = { GRID, SYMBOLS, snapToGrid, pinToWorld, getSymbol, getPinsWorld, getLabelOffset, listPalette };
  root.SpiceSymbols = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
