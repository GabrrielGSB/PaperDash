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
    return (Math.round(v / GRID) * GRID) || 0;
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

  // O contrário: um ponto do esquemático, nas coordenadas do símbolo
  function worldToPin(comp, w) {
    const r = ((comp.rot || 0) % 360 + 360) % 360, dx = w.x - comp.x, dy = w.y - comp.y;
    const [x, y] = r === 90 ? [dy, -dx] : r === 180 ? [-dx, -dy] : r === 270 ? [-dy, dx] : [dx, dy];
    return { x: comp.flipX ? -x : x, y: comp.flipY ? -y : y };
  }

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
    // Acende na simulação em tempo real, na cor escolhida para ele (vermelho, sem cor)
    led: {
      kind: "led", label: "LED", prefix: "D", category: "Semicondutores",
      pins: [{ name: "A", x: 0, y: -40 }, { name: "K", x: 0, y: 40 }],
      defaults: { model: "LED_GEN" },
      fields: ["model"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M0 -40 V-10 M-12 -10 H12 L0 10 Z M-12 10 H12 M0 10 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="M-14 -4 L-22 4 M-22 0 V4 H-18 M-11 3 L-19 11 M-19 7 V11 H-15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`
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
    // Chave que se abre e fecha com um clique, também com a simulação em tempo real rodando
    sw_man: {
      kind: "sw_man", label: "Chave Manual", prefix: "SW", category: "Controle",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { closed: false },
      fields: ["closed"],
      currentHint: "@r{id}[i]",
      svgBody: `<path d="M0 -40 V-17 M0 17 V40 M-2 14 L-16 -13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="0" cy="-15" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="0" cy="15" r="3" fill="none" stroke="currentColor" stroke-width="2"/>`,
      svgClosed: `<path d="M0 -40 V-17 M0 17 V40 M0 12 V-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="0" cy="-15" r="3" fill="currentColor" stroke="currentColor" stroke-width="2"/><circle cx="0" cy="15" r="3" fill="currentColor" stroke="currentColor" stroke-width="2"/>`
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
    },
    sim_control: {
      kind: "sim_control", label: "Controle de Simulação", prefix: "SIM", category: "Controle",
      pins: [],
      defaults: {
        analysisType: "tran", liveSpeed: 1,
        tstep: "10u", tstop: "5m", tstart: "", tmax: "", uic: false,
        acSweep: "dec", acPoints: "40", fstart: "1", fstop: "100k",
        dcSource: "V1", dcStart: "0", dcStop: "5", dcStep: "0.1",
        convergence: "standard", customOptions: "", extraDirectives: ""
      },
      fields: ["analysisType"],
      currentHint: null,
      svgBody: `<rect x="-24" y="-20" width="48" height="40" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>
        <circle cx="0" cy="0" r="11" fill="none" stroke="currentColor" stroke-width="1.8"/>
        <path d="M0 -7 V0 L5 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    }
  };

  // É uma placa com programa (Uno, Nano ou Mega)? Só cabe uma por esquemático
  const isBoard = (comp) => !!SYMBOLS[comp?.kind]?.board;

  function getSymbol(kind) {
    return SYMBOLS[kind] || null;
  }

  // Os ajustes de uma peça (knobs e check), dentro dos limites: { distance: 50, clear: false }
  function knobsOf(comp) {
    const { knobs = [], check } = getSymbol(comp.kind) || {}, number = (v) => (v === "" || v == null ? NaN : Number(v));
    return { ...Object.fromEntries(knobs.map((k) => [k.key, Number.isFinite(number(comp[k.key])) ? Math.min(k.max, Math.max(k.min, number(comp[k.key]))) : k.value])), ...(check ? { [check.key]: !!comp[check.key] } : {}) };
  }

  // O que a pessoa muda numa peça com a simulação rodando: ajustes, endereço ou teclas. Vai ao emulador sem mexer no circuito
  function partSet(comp) {
    const sym = getSymbol(comp.kind);
    if (sym?.keys) return { down: (Array.isArray(comp.down) ? comp.down : []).filter((k) => Number.isInteger(k) && k >= 0 && k < sym.keys.length) };
    return sym?.addressOf ? { address: sym.addressOf(comp) } : sym?.knobs ? knobsOf(comp) : null;
  }

  function getPinsWorld(comp) {
    const sym = getSymbol(comp.kind);
    if (!sym) return [];
    return sym.pins.map((p, index) => {
      const w = pinToWorld(comp, p);
      return { index, name: p.name, x: w.x, y: w.y };
    });
  }

  // Quadrado que cabe o símbolo inteiro, para ícones e miniaturas; min: metade do lado nos símbolos comuns
  function fitViewBox(pins, min = 50) {
    const r = Math.max(min, ...(pins || []).map(p => Math.max(Math.abs(p.x), Math.abs(p.y)) + 12));
    return `${-r} ${-r} ${2 * r} ${2 * r}`;
  }

  // Posição de rótulos sem deixar texto de cabeça para baixo em 180°/270°
  // others: os componentes do circuito, para o nome de um rótulo de nó não cair em cima do rótulo vizinho
  function getLabelOffset(comp, others = []) {
    const sym = getSymbol(comp.kind);
    const r = ((comp.rot || 0) % 360 + 360) % 360;
    if (comp.kind === "net_label") {
      // Centralizado logo depois da barra da seta, para onde ela estiver virada
      const bar = pinToWorld({ ...comp, x: 0, y: 0 }, { x: 0, y: -18 });
      if (bar.x) return { x: bar.x + Math.sign(bar.x) * 6, y: 4, anchor: bar.x > 0 ? "start" : "end" };
      const up = bar.y < 0;
      // Empilhados a menos de 40 px (barramentos), o nome vai para o lado: em cima está a seta do outro
      const stacked = others.some(o => o !== comp && o.kind === "net_label" && Math.abs(o.x - comp.x) <= 20 && (up ? comp.y - o.y : o.y - comp.y) > 0 && Math.abs(o.y - comp.y) < 40);
      if (stacked) return { x: 14, y: up ? -6 : 14, anchor: "start" };
      return { x: 0, y: up ? bar.y - 5 : bar.y + 14, anchor: "middle" };
    }
    if (sym && sym.labelOffset && Number.isFinite(Number(sym.labelOffset.x)) && Number.isFinite(Number(sym.labelOffset.y)) && r !== 90 && r !== 270) {
      return {
        x: Number(sym.labelOffset.x),
        y: Number(sym.labelOffset.y),
        anchor: sym.labelOffset.anchor || "start"
      };
    }
    if ((sym?.group || sym?.board || sym?.part) && (r === 90 || r === 270)) return { x: 0, y: -Math.max(...sym.pins.map(p => Math.abs(p.x))) - 18, anchor: "middle" };
    if (r === 90 || r === 270) return { x: 0, y: -26, anchor: "middle" };
    return { x: 24, y: -4, anchor: "start" };
  }

  function listPalette() {
    return Object.values(SYMBOLS).map(s => ({
      kind: s.kind, label: s.label, prefix: s.prefix, category: s.category
    }));
  }

  function escapeSvgText(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  const VALID_PORT_ROLES = new Set(["input", "output", "config"]);

  function normalizePortEntry(p, fallbackIdx) {
    const name = String(typeof p === "string" ? p : (p?.name || `P${fallbackIdx + 1}`)).trim() || `P${fallbackIdx + 1}`;
    const role = (p && typeof p === "object" && VALID_PORT_ROLES.has(p.role)) ? p.role : "input";
    const order = (p && typeof p === "object" && Number.isFinite(Number(p.order))) ? Number(p.order) : fallbackIdx;
    const x = (p && typeof p === "object" && Number.isFinite(Number(p.x))) ? snapToGrid(Number(p.x)) : 0;
    const y = (p && typeof p === "object" && Number.isFinite(Number(p.y))) ? snapToGrid(Number(p.y)) : 0;
    const entry = { name, role, order, x, y };
    if (p && typeof p === "object" && p.defaultValue !== undefined && p.defaultValue !== "") {
      entry.defaultValue = String(p.defaultValue);
    }
    return entry;
  }

  function registerCustomSymbol(opts = {}) {
    const {
      name,
      pins,
      ports,
      subcktDef,
      modelDef,
      modelName,
      spiceKind,
      category,
      prefix,
      label,
      kind: requestedKind,
      svgBody: customSvgBody,
      labelOffset,
      valueOffset,
      group,
      value,
      fromModelsExplorer
    } = opts;

    const safeName = String(name || modelName || "SUBCKT").replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "") || "SUBCKT";
    const resolvedSpiceKind = spiceKind === "model" ? "model" : "subckt";
    const resolvedKind = requestedKind
      ? String(requestedKind)
      : (resolvedSpiceKind === "model" ? `model_${safeName.toLowerCase()}` : `subckt_${safeName.toLowerCase()}`);
    const resolvedPrefix = prefix !== undefined
      ? String(prefix)
      : (resolvedSpiceKind === "model" ? "D" : "X");
    const resolvedCategory = String(category || "Subcircuitos").trim() || "Subcircuitos";

    let symPins = [];
    let finalSvgBody = "";

    const rawPorts = Array.isArray(ports) && ports.length
      ? ports
      : (Array.isArray(pins) && pins.length && typeof pins[0] === "object" && pins[0] !== null && ("x" in pins[0] || "y" in pins[0])
        ? pins
        : null);

    if (rawPorts) {
      symPins = rawPorts
        .map((p, idx) => normalizePortEntry(p, idx))
        .sort((a, b) => a.order - b.order)
        .map((p, idx) => ({ ...p, order: idx }));
      finalSvgBody = (typeof customSvgBody === "string" && customSvgBody.trim())
        ? customSvgBody
        : `<rect x="-24" y="-20" width="48" height="40" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>`;
    } else {
      const pinNames = Array.isArray(pins) && pins.length
        ? pins.map(p => String(typeof p === "string" ? p : p.name).trim()).filter(Boolean)
        : ["IN", "OUT"];

      const half = Math.ceil(pinNames.length / 2);
      const leftPins = pinNames.slice(0, half);
      const rightPins = pinNames.slice(half);
      const maxSide = Math.max(leftPins.length, rightPins.length, 1);
      const bodyHalfH = Math.max(GRID, Math.ceil((maxSide * GRID) / 2 / GRID) * GRID);
      const bodyHalfW = GRID * 2; // 40px
      const pinLead = GRID;       // 20px -> pin x = ±60 (múltiplo de GRID)

      const pinSvg = [];
      let orderIdx = 0;

      leftPins.forEach((pName, i) => {
        const yOffset = Math.round(((i - (leftPins.length - 1) / 2) * GRID));
        const ySnap = Math.round(yOffset / GRID) * GRID || 0;
        symPins.push({ name: pName, x: -(bodyHalfW + pinLead), y: ySnap, role: "input", order: orderIdx++ });
        pinSvg.push(`<line x1="${-(bodyHalfW + pinLead)}" y1="${ySnap}" x2="${-bodyHalfW}" y2="${ySnap}" stroke="currentColor" stroke-width="2"/>`);
        pinSvg.push(`<text x="${-bodyHalfW + 5}" y="${ySnap + 3}" font-size="9" fill="currentColor" font-family="monospace">${escapeSvgText(pName)}</text>`);
      });

      rightPins.forEach((pName, i) => {
        const yOffset = Math.round(((i - (rightPins.length - 1) / 2) * GRID));
        const ySnap = Math.round(yOffset / GRID) * GRID || 0;
        symPins.push({ name: pName, x: bodyHalfW + pinLead, y: ySnap, role: "output", order: orderIdx++ });
        pinSvg.push(`<line x1="${bodyHalfW}" y1="${ySnap}" x2="${bodyHalfW + pinLead}" y2="${ySnap}" stroke="currentColor" stroke-width="2"/>`);
        pinSvg.push(`<text x="${bodyHalfW - 5}" y="${ySnap + 3}" font-size="9" text-anchor="end" fill="currentColor" font-family="monospace">${escapeSvgText(pName)}</text>`);
      });

      finalSvgBody = (typeof customSvgBody === "string" && customSvgBody.trim())
        ? customSvgBody
        : [
          `<rect x="${-bodyHalfW}" y="${-bodyHalfH}" width="${bodyHalfW * 2}" height="${bodyHalfH * 2}" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>`,
          `<text x="0" y="${-bodyHalfH - 6}" font-size="10" text-anchor="middle" fill="currentColor" font-weight="600">${escapeSvgText(safeName)}</text>`,
          ...pinSvg
        ].join("");
    }

    const effectiveModelName = String(modelName || safeName);
    const def = {
      kind: resolvedKind,
      label: String(label || safeName),
      prefix: resolvedPrefix,
      category: resolvedCategory,
      group: group || null,
      isCustom: true,
      fromModelsExplorer: !!fromModelsExplorer,
      spiceKind: resolvedSpiceKind,
      modelName: effectiveModelName,
      subcktName: resolvedSpiceKind === "subckt" ? effectiveModelName : undefined,
      subcktDef: resolvedSpiceKind === "subckt" ? String(subcktDef || modelDef || "").trim() : "",
      modelDef: String(modelDef || subcktDef || "").trim(),
      pins: symPins,
      ports: symPins,
      defaults: resolvedSpiceKind === "model"
        ? { model: effectiveModelName }
        : { subckt: String(value || effectiveModelName) },
      fields: resolvedSpiceKind === "model" ? ["model"] : ["subckt"],
      currentHint: null,
      labelOffset: labelOffset ? { x: Number(labelOffset.x) || 0, y: Number(labelOffset.y) || 0, anchor: labelOffset.anchor || "start" } : null,
      valueOffset: valueOffset ? { x: Number(valueOffset.x) || 0, y: Number(valueOffset.y) || 0, anchor: valueOffset.anchor || "start" } : null,
      svgBody: finalSvgBody
    };
    SYMBOLS[resolvedKind] = def;
    return def;
  }

  function unregisterCustomSymbol(kind) {
    const sym = SYMBOLS[kind];
    if (!sym || !sym.isCustom) return false;
    delete SYMBOLS[kind];
    return true;
  }

  function clearExplorerSymbols() {
    let removed = 0;
    for (const [k, sym] of Object.entries(SYMBOLS)) {
      if (sym && sym.isCustom && sym.fromModelsExplorer) {
        delete SYMBOLS[k];
        removed += 1;
      }
    }
    return removed;
  }

  function listCustomSymbols() {
    return Object.values(SYMBOLS).filter(s => s.isCustom);
  }

  const api = {
    GRID, SYMBOLS, snapToGrid, pinToWorld, getSymbol, getPinsWorld, getLabelOffset, fitViewBox,
    listPalette, isBoard, knobsOf, partSet, worldToPin, registerCustomSymbol, unregisterCustomSymbol, clearExplorerSymbols, listCustomSymbols
  };
  root.SpiceSymbols = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
