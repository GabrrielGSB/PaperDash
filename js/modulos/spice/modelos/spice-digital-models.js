/* =========================================================================
   SPICE Studio — spice-digital-models.js
   Modelos de eletrônica digital que vêm com o programa: o código (.subckt) e o design.
   São comportamentais (fontes B), porque o ngspice offline não traz os módulos digitais do XSPICE.
   A tensão (VDD) e o atraso (TPD) são parâmetros: "NAND2 VDD=3.3 TPD=5n" no valor do componente.
   Quem coloca isto nas pastas é o spice-models-explorer.js (pasta Digital).
   Exposto em window.SpiceDigitalModels (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const VERSION = 1;
  const GROUPS = [
    { id: "portas", name: "Portas lógicas" },
    { id: "especiais", name: "Schmitt e saídas especiais" },
    { id: "flipflops", name: "Latches e flip-flops" },
    { id: "combinacionais", name: "Combinacionais" },
    { id: "contadores", name: "Contadores e registradores" },
    { id: "memorias", name: "Memórias" },
    { id: "temporizacao", name: "Clock e temporização" },
    { id: "interface", name: "Interface" },
    { id: "comerciais", name: "CIs comerciais" }
  ];
  const LIST = [];

  /* ---------------- expressões ---------------- */
  const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));
  const and = (...x) => `(${x.join("*")})`;
  const or = (...x) => `((${x.join("+")})>0.5)`;
  const not = (x) => `(1-${x})`;
  const xor = (a, b) => `(abs(${a}-${b}))`;
  const eq = (x, k) => `(abs(${x}-${k})<0.5)`;
  const iff = (c, a, b) => `((${c}>0.5) ? (${a}) : (${b}))`;
  const int = (x) => `floor(${x}+0.5)`;
  // Bit k de um número inteiro
  const bit = (x, k) => `(floor(${int(x)}/${2 ** k}+0.001)-2*floor(${int(x)}/${2 ** (k + 1)}+0.001))`;
  const mod = (x, m) => `(${x}-${m}*floor((${x})/${m}+0.001))`;

  /* ---------------- pinos ----------------
     "NOME" · "/NOME" ativo em baixo (o nó vira NOMEN) · ">NOME" clock · "nó=rótulo" quando os dois diferem */
  function pin(token) {
    const low = /^>?\//.test(token), clock = token.startsWith(">");
    const [, name, label] = /^[>/]*([^=]+)=?(.*)$/.exec(token);
    return { node: low ? `${name}N` : name, label: label || name, low, clock };
  }

  /* ---------------- código ----------------
     supply: a alimentação vem dos pinos VCC e GND, em vez do parâmetro VDD */
  function cell(name, pins, params, supply) {
    const L = [];
    let n = 0;
    const vth = supply ? "V(VCC,GND)/2" : "{VDD/2}";
    const v = (node) => (supply ? `V(${node},GND)` : `V(${node})`);
    const level = (e) => (supply ? `V(GND)+V(VCC,GND)*(${e})` : `{VDD}*(${e})`);
    const c = {
      add: (...l) => L.push(...l),
      // Entrada como 0 ou 1
      h: (node) => `(${v(node)}>${vth})`,
      // O mesmo, com transição suave: as portas podem ser ligadas em anel (latches e osciladores)
      s: (node) => `(0.5+0.5*tanh(20*(${v(node)}-${vth})/${supply ? "(V(VCC,GND)+1u)" : "{VDD}"}))`,
      num: (nodes) => `(${nodes.map((x, i) => (i ? `${2 ** i}*${c.h(x)}` : c.h(x))).join("+")})`,
      // Valor intermediário, sem atraso
      node: (id, e) => { L.push(`B${id} ${id} 0 V = ${e}`); return `V(${id})`; },
      // Estado guardado como carga num capacitor. rules: [condição, valor], a primeira que valer carrega o capacitor;
      // sem nenhuma, ele fica solto e só um vazamento de 1G o mantém no inteiro mais próximo. Realimentar o valor
      // com força (B = valor atual) dá duas soluções, e o ngspice troca de estado quando refaz um passo
      state(id, rules) {
        const held = `(V(${id})-${int(`V(${id})`)})/1G`;
        L.push(`B${id} ${id} 0 I = ${rules.reduceRight((e, [when, value]) => iff(when, `(V(${id})-(${value}))/1k`, e), held)}`, `C${id} ${id} 0 0.5p`, `Rz${id} ${id} 0 100G`);
        return `V(${id})`;
      },
      // Registrador mestre-escravo de n bits, na borda de subida de clk. Cada bit tem o seu capacitor: num só,
      // a tolerância do ngspice erraria números grandes, e um reset muito curto pararia no meio do caminho
      reg(id, next, clk, { rst, set } = {}, n = 1) {
        const async = [...(rst ? [[rst, 0]] : []), ...(set ? [[set, 1]] : [])];
        const flip = (q, d) => {
          c.state(`${q}_m`, [...async, [not(clk), d]]);
          return c.state(q, [...async, [clk, `(V(${q}_m)>0.5)`]]);
        };
        if (n === 1) return flip(id, next);
        const d = c.node(`${id}_d`, next);
        return c.node(id, range(n, (k) => `${2 ** k}*(${flip(`${id}_${k}`, bit(d, k))}>0.5)`).join("+"));
      },
      out(node, e) {
        n += 1;
        L.push(`Bo${n} o${n} 0 V = ${level(e)}`, `Ro${n} o${n} ${node} {ROUT}`, `Co${n} ${node} 0 {TPD/(0.693*ROUT)}`);
      },
      // Saída que pode se desligar (alta impedância)
      outz(node, e, en) {
        n += 1;
        L.push(
          `Bd${n} d${n}i 0 V = ${e}`, `Rd${n} d${n}i d${n} 1k`, `Cd${n} d${n} 0 {TPD/693}`,
          `Be${n} e${n}i 0 V = ${en}`, `Re${n} e${n}i e${n} 1k`, `Ce${n} e${n} 0 {TPD/693}`,
          `Bo${n} ${node} 0 I = (V(e${n})>0.5) ? ((V(${node})-(${level(`V(d${n})`)}))/{ROUT}) : (V(${node})*1n)`, `Co${n} ${node} 0 1p`);
      },
      // Entrada solta lê 0
      pulls: (nodes) => nodes.forEach((x) => L.push(`Rin_${x} ${x} ${supply ? "GND" : "0"} 1G`)),
      text(desc) {
        const p = Object.entries(params).map(([k, val]) => `${k}=${val}`).join(" ");
        return [`* ${name}: ${desc}`, `.subckt ${name} ${pins.map((x) => x.node).join(" ")}${p ? ` params: ${p}` : ""}`, ...L, `.ends ${name}`, ""].join("\n");
      }
    };
    return c;
  }

  /* ---------------- desenho ---------------- */
  const path = (d, strokeWidth = 2) => ({ kind: "path", d, strokeWidth });
  const label = (x, y, text, anchor = "middle", size = 9) => ({ kind: "text", x, y, text, anchor, size });
  const circle = (cx, cy, r = 4) => ({ kind: "circle", cx, cy, r, strokeWidth: 2 });
  const port = (p, i, role, x, y) => ({ id: `p${i + 1}`, name: p.label, role, order: i, x, y });

  // Retângulo com os pinos identificados. Cada linha tem 20 px, a grade do esquemático
  function box(left, right, { notch = false, bottom = [], top = [] } = {}) {
    const len = (list) => Math.max(0, ...list.map((p) => (p ? p.label.length + (p.clock ? 2 : 0) : 0)));
    const W = Math.max(40, Math.ceil(((len(left) + len(right)) * 5.6 + 18) / 40) * 20);
    const rows = Math.max(left.length, right.length, 1), y0 = -20 * Math.floor((rows - 1) / 2), y1 = y0 + 20 * (rows - 1);
    const shapes = [{ kind: "rect", x: -W, y: y0 - 16, w: 2 * W, h: y1 - y0 + 32, rx: 4, strokeWidth: 2 }], at = new Map();
    if (notch) shapes.push(path(`M-7 ${y0 - 16} A7 7 0 0 0 7 ${y0 - 16}`, 1.5));
    const side = (list, sx) => list.forEach((p, i) => {
      if (!p) return;
      const y = (list.length < rows ? -20 * Math.floor((list.length - 1) / 2) : y0) + 20 * i, edge = sx * W;
      shapes.push(path(`M${sx * (W + 20)} ${y} H${p.low ? sx * (W + 8) : edge}`));
      if (p.low) shapes.push(circle(sx * (W + 4), y));
      if (p.clock) shapes.push(path(`M${edge} ${y - 6} L${edge - sx * 8} ${y} L${edge} ${y + 6}`, 1.5));
      shapes.push(label(edge - sx * (p.clock ? 12 : 5), y + 3, p.label, sx < 0 ? "start" : "end"));
      at.set(p, [sx * (W + 20), y]);
    });
    side(left, -1);
    side(right, 1);
    for (const [list, y, dir] of [[top, y0 - 16, -1], [bottom, y1 + 16, 1]]) {
      list.forEach((p) => {
        const end = dir * 20 * Math.ceil((Math.abs(y) + 12) / 20);
        shapes.push(path(`M0 ${end} V${y}`), label(0, y - dir * (dir > 0 ? 4 : 10), p.label));
        at.set(p, [0, end]);
      });
    }
    return { shapes, at, top: Math.min(y0 - 16, ...[...at.values()].map((a) => a[1])) };
  }

  const AND = "M-22 -26 H0 A26 26 0 0 1 0 26 H-22 Z", OR = "M-24 -26 Q4 -26 26 0 Q4 26 -24 26 Q-12 0 -24 -26 Z", TRI = "M-20 -22 L20 0 L-20 22 Z";
  const HYST = "M-17 5 H-7 V-5 M-11 5 V-5 H-1";
  function gate(kind, inputs, output, bubble, extra = []) {
    const ys = { 1: [0], 2: [-20, 20], 3: [-20, 0, 20], 4: [-40, -20, 20, 40] }[inputs.length];
    const curved = kind === "or" || kind === "xor", tip = kind === "buf" ? 20 : 26, shift = kind === "xor" ? -6 : 0;
    const back = (y) => {
      if (!curved) return kind === "buf" ? -20 : -22;
      const t = Math.min(1, Math.max(0, (y + 26) / 52));
      return Math.round((-24 + shift + 24 * t * (1 - t)) * 10) / 10;
    };
    const shapes = [path(kind === "and" ? AND : curved ? OR : TRI)], at = new Map();
    if (kind === "xor") shapes.push(path("M-30 -26 Q-18 0 -30 26"));
    if (inputs.length === 4) shapes.push(path(`M${back(-40)} -44 V-26 M${back(40)} 26 V44`));
    inputs.forEach((p, i) => { shapes.push(path(`M-40 ${ys[i]} H${back(ys[i])}`)); at.set(p, [-40, ys[i]]); });
    if (bubble) shapes.push(circle(tip + 4, 0));
    shapes.push(path(`M${tip + (bubble ? 8 : 0)} 0 H40`), ...extra);
    at.set(output, [40, 0]);
    return { shapes, at, top: inputs.length === 4 ? -44 : -26 };
  }

  /* ---------------- registro ---------------- */
  function def(group, name, desc, opts) {
    const ins = (opts.in || []).map(pin), outs = (opts.out || []).map(pin), top = (opts.top || []).map(pin), bottom = (opts.bottom || []).map(pin);
    const dip = (opts.dip || []).map(pin), supply = !!opts.supply;
    const pins = dip.length ? dip : [...ins, ...outs, ...top, ...bottom];
    const params = { ...(supply || opts.noVdd ? {} : { VDD: 5 }), ...(opts.noTpd ? {} : { TPD: "10n", ROUT: 50 }), ...opts.params };
    const c = cell(name, pins, params, supply);
    opts.build(c);
    const outNodes = new Set([...(opts.outputs || []), ...outs.map((p) => p.node)]);
    c.pulls(pins.filter((p) => !outNodes.has(p.node) && p.node !== "GND" && !(opts.free || []).includes(p.node)).map((p) => p.node));
    const half = dip.length / 2;
    const art = opts.draw ? opts.draw(ins, outs, bottom)
      : dip.length ? box(dip.slice(0, half), dip.slice(half).reverse(), { notch: true })
        : box(ins, outs, { top, bottom });
    LIST.push({
      name, desc, group, code: c.text(desc), shapes: art.shapes,
      ports: pins.map((p, i) => port(p, i, outNodes.has(p.node) ? "output" : "input", ...art.at.get(p))),
      labelAnchor: { x: top.length || opts.side ? 12 : 0, y: art.top - 18, anchor: top.length || opts.side ? "start" : "middle" },
      value: opts.value ? `${name} ${opts.value}` : name
    });
  }

  /* ================ 1. Portas lógicas ================ */
  const IN = ["A", "B", "C", "D"];
  const prod = (x) => x.join("*");
  def("portas", "BUFFER", "buffer", { in: ["A"], out: ["Y"], draw: (i, o) => gate("buf", i, o[0], false), build: (c) => c.out("Y", c.s("A")) });
  def("portas", "NOT", "inversor", { in: ["A"], out: ["Y"], draw: (i, o) => gate("buf", i, o[0], true), build: (c) => c.out("Y", not(c.s("A"))) });
  for (const [name, kind, inv] of [["AND", "and", false], ["NAND", "and", true], ["OR", "or", false], ["NOR", "or", true]]) {
    for (const n of [2, 3, 4]) {
      def("portas", `${name}${n}`, `porta ${name} de ${n} entradas`, {
        in: IN.slice(0, n), out: ["Y"], draw: (i, o) => gate(kind, i, o[0], inv),
        build(c) {
          const x = IN.slice(0, n).map(c.s), all = kind === "and" ? prod(x) : prod(x.map(not)); // OU = não(nenhuma em 1)
          c.out("Y", (kind === "and") === inv ? `1-${all}` : all);
        }
      });
    }
  }
  const soft = (a, b) => `(${a}+${b}-2*${a}*${b})`;
  def("portas", "XOR2", "ou exclusivo de 2 entradas", { in: ["A", "B"], out: ["Y"], draw: (i, o) => gate("xor", i, o[0], false), build: (c) => c.out("Y", soft(c.s("A"), c.s("B"))) });
  def("portas", "XOR3", "ou exclusivo de 3 entradas (1 com número ímpar de entradas em 1)", { in: ["A", "B", "C"], out: ["Y"], draw: (i, o) => gate("xor", i, o[0], false), build: (c) => c.out("Y", soft(soft(c.s("A"), c.s("B")), c.s("C"))) });
  def("portas", "XNOR2", "ou exclusivo negado de 2 entradas", { in: ["A", "B"], out: ["Y"], draw: (i, o) => gate("xor", i, o[0], true), build: (c) => c.out("Y", `1-${soft(c.s("A"), c.s("B"))}`) });

  /* ================ 2. Schmitt e saídas especiais ================ */
  // Muda para 1 acima de HP x VDD e para 0 abaixo de HN x VDD
  const schmitt = (c, id, node) => c.state(id, [[`(V(${node})>{HP*VDD})`, 1], [`(V(${node})<{HN*VDD})`, 0]]);
  const HYS = { HP: 0.6, HN: 0.4 };
  def("especiais", "NOT_ST", "inversor com Schmitt trigger", { in: ["A"], out: ["Y"], params: HYS, draw: (i, o) => gate("buf", i, o[0], true, [path(HYST, 1.5)]), build: (c) => c.out("Y", not(`(${schmitt(c, "q", "A")}>0.5)`)) });
  def("especiais", "BUF_ST", "buffer com Schmitt trigger", { in: ["A"], out: ["Y"], params: HYS, draw: (i, o) => gate("buf", i, o[0], false, [path(HYST, 1.5)]), build: (c) => c.out("Y", `(${schmitt(c, "q", "A")}>0.5)`) });
  def("especiais", "NAND2_ST", "NAND de 2 entradas com Schmitt trigger", { in: ["A", "B"], out: ["Y"], params: HYS, draw: (i, o) => gate("and", i, o[0], true, [path(HYST, 1.5)]), build: (c) => c.out("Y", `1-(${schmitt(c, "qa", "A")}>0.5)*(${schmitt(c, "qb", "B")}>0.5)`) });
  const withEnable = (low, inv) => (i, o) => {
    const g = gate("buf", [i[0]], o[0], inv);
    g.shapes.push(path(low ? "M0 -40 V-19" : "M0 -40 V-11"));
    if (low) g.shapes.push(circle(0, -15));
    g.at.set(i[1], [0, -40]);
    g.top = -40;
    return g;
  };
  def("especiais", "TRI_BUF", "buffer tri-state, ligado com EN em 1", { side: true, in: ["A", "EN"], out: ["Y"], draw: withEnable(false), build: (c) => c.outz("Y", c.h("A"), c.h("EN")) });
  def("especiais", "TRI_BUF_N", "buffer tri-state, ligado com EN em 0", { side: true, in: ["A", "/EN"], out: ["Y"], draw: withEnable(true), build: (c) => c.outz("Y", c.h("A"), not(c.h("ENN"))) });
  def("especiais", "NOT_OD", "inversor de dreno aberto: puxa para 0 ou solta a saída (use um resistor até a alimentação)", {
    in: ["A"], out: ["Y"], draw: (i, o) => gate("buf", i, o[0], true, [path("M-12 -4 L-8 -8 L-4 -4 L-8 0 Z M-12 4 H-4", 1.5)]), build: (c) => c.outz("Y", "0", c.h("A"))
  });
  def("especiais", "TGATE", "porta de transmissão: liga A em B com EN em 1", {
    side: true, noTpd: true, params: { RON: 50 }, in: ["A", "EN"], out: ["B"],
    draw: (i, o) => ({ shapes: [path("M-20 -14 L20 14 V-14 L-20 14 Z"), path("M-40 0 H-20 M20 0 H40 M0 -40 V0")], at: new Map([[i[0], [-40, 0]], [i[1], [0, -40]], [o[0], [40, 0]]]), top: -40 }),
    build(c) { c.add("Be ei 0 V = " + c.h("EN"), "Re ei e 1k", "Ce e 0 1p", "Bsw A B I = (V(e)>0.5) ? (V(A,B)/{RON}) : (V(A,B)*1n)", "Rb B 0 1G", "Ca A 0 1p", "Cb B 0 1p"); }
  });

  /* ================ 3. Latches e flip-flops ================ */
  const Q = ["Q", "/Q"];
  // Os dois ao mesmo tempo seguem o circuito real: NOR leva as duas saídas a 0; NAND, a 1
  const latch = (c, set, rst) => `(${c.state("m", [[rst, 0], [set, 1]])}>0.5)`;
  def("flipflops", "SR_NOR", "latch SR (ativo em 1)", { in: ["S", "R"], out: Q, build(c) { const s = c.h("S"), r = c.h("R"), q = latch(c, s, r); c.out("Q", and(q, not(r))); c.out("QN", and(not(q), not(s))); } });
  def("flipflops", "SR_NAND", "latch SR (ativo em 0)", { in: ["/S", "/R"], out: Q, build(c) { const s = not(c.h("SN")), r = not(c.h("RN")), q = latch(c, s, r); c.out("Q", or(q, s)); c.out("QN", or(not(q), r)); } });
  def("flipflops", "SR_EN", "latch SR com habilitação", { in: ["S", "EN", "R"], out: Q, build(c) { const s = and(c.h("S"), c.h("EN")), r = and(c.h("R"), c.h("EN")), q = latch(c, s, r); c.out("Q", and(q, not(r))); c.out("QN", and(not(q), not(s))); } });
  def("flipflops", "D_LATCH", "latch D: transparente com EN em 1", { in: ["D", "EN"], out: Q, build(c) { const q = `(${c.state("m", [[c.h("EN"), c.h("D")]])}>0.5)`; c.out("Q", q); c.out("QN", not(q)); } });
  const ff = (c, next, clk, opt = {}) => {
    const q = `(${c.reg("s", next("(V(s)>0.5)"), clk, opt)}>0.5)`;
    c.out("Q", opt.set ? or(q, opt.set) : q);
    c.out("QN", opt.rst ? or(not(q), opt.rst) : not(q));
  };
  const PC = (c) => ({ set: not(c.h("PREN")), rst: not(c.h("CLRN")) });
  def("flipflops", "DFF", "flip-flop D, borda de subida", { in: ["D", ">CLK"], out: Q, build: (c) => ff(c, () => c.h("D"), c.h("CLK")) });
  def("flipflops", "DFF_PC", "flip-flop D com preset e clear assíncronos (ativos em 0)", { in: ["/PRE", "D", ">CLK", "/CLR"], out: Q, build: (c) => ff(c, () => c.h("D"), c.h("CLK"), PC(c)) });
  def("flipflops", "DFF_EN", "flip-flop D com habilitação", { in: ["D", "EN", ">CLK"], out: Q, build: (c) => ff(c, (q) => iff(c.h("EN"), c.h("D"), q), c.h("CLK")) });
  def("flipflops", "DFF_NEG", "flip-flop D, borda de descida", { in: ["D", ">/CLK"], out: Q, build: (c) => ff(c, () => c.h("D"), not(c.h("CLKN"))) });
  def("flipflops", "JKFF", "flip-flop JK com preset e clear assíncronos (ativos em 0)", { in: ["/PRE", "J", ">CLK", "K", "/CLR"], out: Q, build: (c) => ff(c, (q) => iff(q, not(c.h("K")), c.h("J")), c.h("CLK"), PC(c)) });
  def("flipflops", "TFF", "flip-flop T: inverte a cada borda com T em 1", { in: ["T", ">CLK"], out: Q, build: (c) => ff(c, (q) => xor(q, c.h("T")), c.h("CLK")) });

  /* ================ 4. Combinacionais ================ */
  const seq = (p, n, from = 0) => range(n, (i) => `${p}${i + from}`);
  const bits = (c, names, x) => names.forEach((q, k) => c.out(q, bit(x, k)));
  const pick = (c, sel, list) => list.map((d, k) => `${eq(sel, k)}*${c.h(d)}`).join("+");
  def("combinacionais", "MUX2", "multiplexador 2:1", { in: ["D0", "D1", "S"], out: ["Y"], build: (c) => c.out("Y", iff(c.h("S"), c.h("D1"), c.h("D0"))) });
  def("combinacionais", "MUX4", "multiplexador 4:1", { in: [...seq("D", 4), "S0", "S1"], out: ["Y"], build(c) { const s = c.node("sel", c.num(["S0", "S1"])); c.out("Y", pick(c, s, seq("D", 4))); } });
  def("combinacionais", "MUX8", "multiplexador 8:1 com habilitação (ativa em 0)", { in: [...seq("D", 8), "S0", "S1", "S2", "/EN"], out: ["Y"], build(c) { const s = c.node("sel", c.num(["S0", "S1", "S2"])); c.out("Y", `${not(c.h("ENN"))}*(${pick(c, s, seq("D", 8))})`); } });
  def("combinacionais", "DEMUX4", "demultiplexador 1:4", { in: ["D", "S0", "S1"], out: seq("Y", 4), build(c) { const s = c.node("sel", c.num(["S0", "S1"])); seq("Y", 4).forEach((y, k) => c.out(y, `${eq(s, k)}*${c.h("D")}`)); } });
  const decoder = (addr, n) => (c) => { const s = c.node("sel", c.num(addr)); seq("Y", n).forEach((y, k) => c.out(y, `${eq(s, k)}${addr.length < 4 ? `*${c.h("EN")}` : ""}`)); };
  def("combinacionais", "DEC2X4", "decodificador 2:4 com habilitação", { in: ["A0", "A1", "EN"], out: seq("Y", 4), build: decoder(["A0", "A1"], 4) });
  def("combinacionais", "DEC3X8", "decodificador 3:8 com habilitação", { in: ["A0", "A1", "A2", "EN"], out: seq("Y", 8), build: decoder(["A0", "A1", "A2"], 8) });
  def("combinacionais", "DEC_BCD10", "decodificador BCD para decimal", { in: seq("A", 4), out: seq("Y", 10), build: decoder(seq("A", 4), 10) });
  // Quais dígitos acendem cada segmento
  const SEG = { SA: [0, 2, 3, 5, 6, 7, 8, 9], SB: [0, 1, 2, 3, 4, 7, 8, 9], SC: [0, 1, 3, 4, 5, 6, 7, 8, 9], SD: [0, 2, 3, 5, 6, 8, 9], SE: [0, 2, 6, 8], SF: [0, 4, 5, 6, 8, 9], SG: [2, 3, 4, 5, 6, 8, 9] };
  def("combinacionais", "BCD7SEG", "decodificador BCD para 7 segmentos (cátodo comum); apagado acima de 9", {
    in: seq("D", 4), out: Object.keys(SEG).map((s) => `${s}=${s[1].toLowerCase()}`),
    build(c) { const x = c.node("num", c.num(seq("D", 4))); for (const [s, on] of Object.entries(SEG)) c.out(s, on.map((d) => eq(x, d)).join("+")); }
  });
  const encoder = (n, k) => (c) => {
    const x = c.node("num", seq("D", n).reduce((e, d, i) => iff(c.h(d), i, e), "0"));
    bits(c, seq("Y", k), x);
    c.out("V", or(...seq("D", n).map(c.h)));
  };
  def("combinacionais", "ENC4X2", "codificador de prioridade 4:2; V indica entrada válida", { in: seq("D", 4), out: ["Y0", "Y1", "V"], build: encoder(4, 2) });
  def("combinacionais", "ENC8X3", "codificador de prioridade 8:3; V indica entrada válida", { in: seq("D", 8), out: ["Y0", "Y1", "Y2", "V"], build: encoder(8, 3) });
  def("combinacionais", "HALF_ADDER", "meio somador", { in: ["A", "B"], out: ["S", "CO"], build(c) { c.out("S", xor(c.h("A"), c.h("B"))); c.out("CO", and(c.h("A"), c.h("B"))); } });
  const sum = (c, names, x) => { bits(c, names, x); c.out("CO", bit(x, names.length)); };
  def("combinacionais", "FULL_ADDER", "somador completo", { in: ["A", "B", "CI"], out: ["S", "CO"], build: (c) => sum(c, ["S"], c.node("x", `${c.h("A")}+${c.h("B")}+${c.h("CI")}`)) });
  const A4 = seq("A", 4), B4 = seq("B", 4);
  def("combinacionais", "ADD4", "somador de 4 bits", { in: [...A4, ...B4, "CI"], out: [...seq("S", 4), "CO"], build: (c) => sum(c, seq("S", 4), c.node("x", `${c.num(A4)}+${c.num(B4)}+${c.h("CI")}`)) });
  def("combinacionais", "ADDSUB4", "somador/subtrator de 4 bits: SUB em 1 faz A - B, e CO em 1 indica que não houve empréstimo", { in: [...A4, ...B4, "SUB"], out: [...seq("S", 4), "CO"], build: (c) => sum(c, seq("S", 4), c.node("x", `${c.num(A4)}+${iff(c.h("SUB"), `16-${c.num(B4)}`, c.num(B4))}`)) });
  def("combinacionais", "COMP4", "comparador de 4 bits", { in: [...A4, ...B4], out: ["GT=A>B", "EQ=A=B", "LT=A<B"], build(c) { const d = c.node("x", `${c.num(A4)}-${c.num(B4)}`); c.out("GT", `(${d}>0.5)`); c.out("EQ", eq(d, 0)); c.out("LT", `(${d}<-0.5)`); } });
  def("combinacionais", "PARITY8", "paridade de 8 bits", { in: seq("D", 8), out: ["EVEN=PAR", "ODD=IMPAR"], build(c) { const x = c.node("x", seq("D", 8).map(c.h).join("+")); c.out("EVEN", not(bit(x, 0))); c.out("ODD", bit(x, 0)); } });
  def("combinacionais", "ALU4", "ULA de 4 bits. S2 S1 S0: 000 A+B, 001 A-B, 010 E, 011 OU, 100 OU exclusivo, 101 não A, 110 A deslocado para a esquerda, 111 B", {
    in: [...A4, ...B4, "S0", "S1", "S2"], out: [...seq("F", 4), "CO", "Z"],
    build(c) {
      const a = c.node("a", c.num(A4)), b = c.node("b", c.num(B4)), s = c.node("sel", c.num(["S0", "S1", "S2"]));
      const each = (f) => A4.map((x, k) => `${2 ** k}*${f(c.h(x), c.h(B4[k]))}`).join("+");
      const e = c.node("andv", each(and));
      const x = c.node("x", [`${a}+${b}`, `${a}+16-${b}`, e, `${a}+${b}-${e}`, `${a}+${b}-2*${e}`, `15-${a}`, `2*${a}`, b].map((v, k) => `${eq(s, k)}*(${v})`).join("+"));
      sum(c, seq("F", 4), x);
      c.out("Z", eq(mod(int(x), 16), 0));
    }
  });

  /* ================ 5. Contadores e registradores ================ */
  const N = "V(s)", now = int(N), RST = (c) => ({ rst: not(c.h("CLRN")) });
  const counter = (n, max) => (c) => {
    const s = c.reg("s", iff(c.h("EN"), `(${now}>${max - 0.5}) ? 0 : (${now}+1)`, now), c.h("CLK"), RST(c), n);
    bits(c, seq("Q", n), s);
    c.out("TC", and(eq(s, max), c.h("EN")));
  };
  const CNT = [">CLK", "EN", "/CLR"];
  def("contadores", "CNT4", "contador binário de 4 bits, síncrono; TC em 1 na última contagem", { in: CNT, out: [...seq("Q", 4), "TC"], build: counter(4, 15) });
  def("contadores", "CNT8", "contador binário de 8 bits, síncrono; TC em 1 na última contagem", { in: CNT, out: [...seq("Q", 8), "TC"], build: counter(8, 255) });
  def("contadores", "CNT4_UD", "contador de 4 bits crescente (UP em 1) ou decrescente (UP em 0)", {
    in: [">CLK", "UP", "EN", "/CLR"], out: [...seq("Q", 4), "TC"],
    build(c) {
      const s = c.reg("s", iff(c.h("EN"), mod(`(${now}+${iff(c.h("UP"), 1, 15)})`, 16), now), c.h("CLK"), RST(c), 4);
      bits(c, seq("Q", 4), s);
      c.out("TC", `${c.h("EN")}*${iff(c.h("UP"), eq(s, 15), eq(s, 0))}`);
    }
  });
  def("contadores", "CNT_BCD", "contador de década (0 a 9), síncrono; TC em 1 no 9", { in: CNT, out: [...seq("Q", 4), "TC"], build: counter(4, 9) });
  def("contadores", "CNT4_RIPPLE", "contador assíncrono de 4 bits: cada saída é o clock da seguinte, na borda de descida", {
    in: [">/CLK", "/CLR"], out: seq("Q", 4),
    build: (c) => seq("Q", 4).forEach((q, k) => c.out(q, `(${c.reg(`s${k}`, not(`(V(s${k})>0.5)`), not(c.h(k ? `Q${k - 1}` : "CLKN")), RST(c))}>0.5)`))
  });
  const oneHot = (n) => (c) => { const s = c.reg("s", mod(`(${now}+1)`, n), c.h("CLK"), RST(c), n > 4 ? 4 : 2); seq("Q", n).forEach((q, k) => c.out(q, eq(s, k))); return s; };
  def("contadores", "RING4", "contador em anel de 4 saídas", { in: [">CLK", "/CLR"], out: seq("Q", 4), build: oneHot(4) });
  def("contadores", "JOHNSON10", "contador Johnson de 10 saídas; CO em 1 nas cinco primeiras", { in: [">CLK", "/CLR"], out: [...seq("Q", 10), "CO"], build: (c) => c.out("CO", `(${oneHot(10)(c)}<4.5)`) });
  const register = (n) => (c) => bits(c, seq("Q", n), c.reg("s", iff(c.h("EN"), c.num(seq("D", n)), now), c.h("CLK"), RST(c), n));
  def("contadores", "REG4", "registrador de 4 bits", { in: [...seq("D", 4), "EN", ">CLK", "/CLR"], out: seq("Q", 4), build: register(4) });
  def("contadores", "REG8", "registrador de 8 bits", { in: [...seq("D", 8), "EN", ">CLK", "/CLR"], out: seq("Q", 8), build: register(8) });
  def("contadores", "SHIFT_SIPO8", "registrador de deslocamento série-paralelo de 8 bits; o bit novo entra em Q0", { in: ["DS", ">CLK", "/CLR"], out: seq("Q", 8), build: (c) => bits(c, seq("Q", 8), c.reg("s", `${mod(`(2*${now})`, 256)}+${c.h("DS")}`, c.h("CLK"), RST(c), 8)) });
  def("contadores", "SHIFT_PISO8", "registrador de deslocamento paralelo-série de 8 bits: LD em 1 carrega; D7 sai primeiro", { in: [...seq("D", 8), "DS", "LD", ">CLK"], out: ["Q"], build: (c) => c.out("Q", `(${c.reg("s", iff(c.h("LD"), c.num(seq("D", 8)), `${mod(`(2*${now})`, 256)}+${c.h("DS")}`), c.h("CLK"), {}, 8)}>127.5)`) });
  def("contadores", "SHIFT_UNI4", "registrador universal de 4 bits. S1 S0: 00 mantém, 01 de Q0 para Q3 (entra SR), 10 de Q3 para Q0 (entra SL), 11 carrega", {
    in: ["SR", ...seq("D", 4), "SL", "S0", "S1", ">CLK", "/CLR"], out: seq("Q", 4),
    build(c) {
      const m = c.node("sel", c.num(["S0", "S1"]));
      const next = `${eq(m, 0)}*${now}+${eq(m, 1)}*(${mod(`(2*${now})`, 16)}+${c.h("SR")})+${eq(m, 2)}*(floor(${now}/2+0.001)+8*${c.h("SL")})+${eq(m, 3)}*${c.num(seq("D", 4))}`;
      bits(c, seq("Q", 4), c.reg("s", next, c.h("CLK"), RST(c), 4));
    }
  });

  /* ================ 6. Memórias ================ */
  def("memorias", "ROM16X4", "ROM de 16 palavras de 4 bits: W0 a W15 são os valores guardados (0 a 15)", {
    in: seq("A", 4), out: seq("Q", 4), params: Object.fromEntries(range(16, (k) => [`W${k}`, k])),
    build(c) { const a = c.node("adr", c.num(seq("A", 4))); bits(c, seq("Q", 4), c.node("x", range(16, (k) => `${eq(a, k)}*{W${k}}`).join("+"))); }
  });
  def("memorias", "RAM16X4", "RAM de 16 palavras de 4 bits: grava na subida de CLK com WE em 1; a leitura é direta", {
    in: [...seq("A", 4), ...seq("D", 4), "WE", ">CLK"], out: seq("Q", 4),
    build(c) {
      const clk = c.h("CLK"), hold = (id, e) => c.state(id, [[not(clk), e]]);
      const a = hold("la", c.num(seq("A", 4))), d = hold("ld", c.num(seq("D", 4))), w = hold("lw", c.h("WE"));
      range(16).forEach((k) => c.state(`w${k}`, [[`${clk}*(${w}>0.5)*${eq(a, k)}`, d]]));
      const adr = c.node("adr", c.num(seq("A", 4)));
      bits(c, seq("Q", 4), c.node("x", range(16, (k) => `${eq(adr, k)}*V(w${k})`).join("+")));
    }
  });

  /* ================ 7. Clock e temporização ================ */
  def("temporizacao", "CLOCK", "gerador de clock: FREQ em Hz e DUTY em %", {
    out: ["CLK"], noTpd: true, params: { FREQ: "1k", DUTY: 50, ROUT: 50 }, value: "FREQ=1k",
    draw: (i, o) => ({ shapes: [{ kind: "rect", x: -40, y: -20, w: 60, h: 40, rx: 4, strokeWidth: 2 }, path("M20 0 H40 M-32 8 H-24 V-8 H-12 V8 H0 V-8 H12")], at: new Map([[o[0], [40, 0]]]), top: -20 }),
    build: (c) => c.add("V1 i 0 PULSE(0 {VDD} {(1-DUTY/100)/FREQ} {0.0005/FREQ} {0.0005/FREQ} {(DUTY/100-0.0005)/FREQ} {1/FREQ})", "R1 i CLK {ROUT}")
  });
  def("temporizacao", "NE555", "temporizador 555", {
    supply: true, noTpd: true, free: ["CTRL", "VCC", "RESET"], in: ["TRIG", "THRES", "/RESET=RESET", "CTRL"], out: ["OUT", "DISCH"], top: ["VCC"], bottom: ["GND"],
    build(c) {
      c.add("Ra VCC CTRL 5k", "Rb CTRL lo 5k", "Rc lo GND 5k", "Rrst RESETN VCC 1Meg");
      const q = c.state("q", [["(V(RESETN,GND)<0.7)", 0], ["(V(TRIG)<V(lo))", 1], ["(V(THRES)>V(CTRL))", 0]]);
      c.add(`Bout oi 0 V = V(GND)+V(VCC,GND)*(${q}>0.5)`, "Rout oi OUT 10", "Cout OUT 0 100p", `Bdis DISCH GND I = (${q}>0.5) ? (V(DISCH,GND)*1n) : (V(DISCH,GND)/10)`, "Cdis DISCH 0 1p");
    }
  });
  def("temporizacao", "MONO", "monoestável: um pulso de duração TW a cada subida de T", {
    in: [">T"], out: Q, params: { TW: "1m" }, value: "TW=1m",
    build(c) {
      const t = c.h("T");
      c.add(`Bt ti 0 V = ${t}`, "Rt ti td 1k", "Ct td 0 10p");
      const q = `(${c.state("st", [["(V(tm)>1)", 0], [`${t}*(V(td)<0.5)`, 1]])}>0.5)`;
      c.add(`Btm tm 0 I = (V(st)>0.5) ? {-1n/TW} : (V(tm)/10)`, "Ctm tm 0 1n");
      c.out("Q", q);
      c.out("QN", not(q));
    }
  });
  def("temporizacao", "POR", "reset ao ligar: /RST fica em 0 durante TR", {
    out: ["/RST"], params: { TR: "1m" }, value: "TR=1m",
    build: (c) => { c.add("V1 i 0 PULSE(0 1 {TR} {TR/1000} {TR/1000} 1e6 2e6)"); c.out("RSTN", "(V(i)>0.5)"); }
  });
  def("temporizacao", "DELAY", "atraso puro de TD", {
    in: ["A"], out: ["Y"], params: { TD: "1u" }, value: "TD=1u",
    build(c) { c.add(`B1 i 0 V = 2*${c.h("A")}`, "R1 i a1 50", "T1 a1 0 a2 0 Z0=50 TD={TD}", "R2 a2 0 50"); c.out("Y", "(V(a2)>0.5)"); }
  });

  /* ================ 8. Interface ================ */
  const fixed = (text, e) => ({ out: ["Y"], noTpd: true, params: { ROUT: 50 }, draw: (i, o) => ({ shapes: [circle(0, 0, 14), label(0, 5, text, "middle", 15), path("M14 0 H40")], at: new Map([[o[0], [40, 0]]]), top: -14 }), build: (c) => c.add(`V1 i 0 ${e}`, "R1 i Y {ROUT}") });
  def("interface", "LOGIC1", "nível 1 fixo", fixed("1", "{VDD}"));
  def("interface", "LOGIC0", "nível 0 fixo", fixed("0", "0"));
  def("interface", "LEVEL_SHIFT", "conversor de nível: entrada de 0 a VIN, saída de 0 a VOUT", { noVdd: true, params: { VIN: 3.3, VOUT: 5 }, value: "VIN=3.3 VOUT=5", in: ["A"], out: ["Y"], build: (c) => c.add("B1 i 0 V = {VOUT}*(V(A)>{VIN/2})", "R1 i Y {ROUT}", "C1 Y 0 {TPD/(0.693*ROUT)}") });
  def("interface", "COMPARADOR", "comparador: 1 quando + é maior que -", {
    in: ["INP=+", "INM=-"], out: ["Y"],
    draw: (i, o) => ({ shapes: [{ kind: "polygon", points: [[-24, -32], [-24, 32], [28, 0]], strokeWidth: 2 }, path("M-40 -20 H-24 M-40 20 H-24 M28 0 H40 M-19 -16 H-11 M-15 -20 V-12 M-19 16 H-11"), path("M-8 5 H-2 V-5 H4", 1.5)], at: new Map([[i[0], [-40, -20]], [i[1], [-40, 20]], [o[0], [40, 0]]]), top: -32 }),
    build: (c) => c.out("Y", "0.5+0.5*tanh(1000*V(INP,INM))")
  });
  def("interface", "SAMPLE_HOLD", "amostra e retém: acompanha a entrada com S em 1 e retém em 0", {
    noTpd: true, in: ["IN", "S"], out: ["OUT"],
    build: (c) => c.add(`Be ei 0 V = ${c.h("S")}`, "Re ei e 1k", "Ce e 0 1p", "Bs h 0 I = (V(e)>0.5) ? (V(h,IN)/50) : 0", "Ch h 0 100p", "Rh h 0 1T", "E1 o 0 h 0 1", "R1 o OUT 10")
  });
  const adc = (n) => ({
    in: ["IN", ">CLK"], out: seq("D", n), params: { VREF: 5 },
    build: (c) => bits(c, seq("D", n), c.reg("s", `min(${2 ** n - 1},max(0,floor(V(IN)*${2 ** n}/{VREF}+1u)))`, c.h("CLK"), {}, n))
  });
  const dac = (n) => ({ in: seq("D", n), out: ["OUT"], params: { VREF: 5 }, build: (c) => c.add(`B1 i 0 V = {VREF}*${c.num(seq("D", n))}/${2 ** n}`, "R1 i OUT {ROUT}", "C1 OUT 0 {TPD/(0.693*ROUT)}") });
  def("interface", "ADC4", "conversor A/D de 4 bits, de 0 a VREF: converte na subida de CLK", adc(4));
  def("interface", "ADC8", "conversor A/D de 8 bits, de 0 a VREF: converte na subida de CLK", adc(8));
  def("interface", "DAC4", "conversor D/A de 4 bits: VREF x número / 16", dac(4));
  def("interface", "DAC8", "conversor D/A de 8 bits: VREF x número / 256", dac(8));
  const SEGS = ["A", "B", "C", "D", "E", "F", "G", "DP"];
  def("interface", "DISPLAY7", "display de 7 segmentos de cátodo comum, como carga: um LED por segmento (use resistores em série)", {
    noVdd: true, noTpd: true, free: [...SEGS, "COM"], in: SEGS.map((s) => (s === "DP" ? s : `${s}=${s.toLowerCase()}`)), bottom: ["COM"],
    draw(i, o, [com]) {
      const at = new Map([[com, [0, 120]]]), y = (k) => -60 + 20 * k;
      const shapes = [{ kind: "rect", x: -40, y: -76, w: 80, h: 172, rx: 4, strokeWidth: 2 }, path("M-6 -40 H22 M24 -38 V-2 M24 2 V38 M-6 40 H22 M-8 2 V38 M-8 -38 V-2 M-6 0 H22", 4), circle(32, 40, 2), path("M0 120 V96"), label(8, 90, "COM", "start")];
      i.forEach((p, k) => { shapes.push(path(`M-60 ${y(k)} H-40`), label(-35, y(k) + 3, p.label, "start")); at.set(p, [-60, y(k)]); });
      return { shapes, at, top: -76 };
    },
    build: (c) => c.add(".model LEDSEG D(IS=1e-19 N=1.8 RS=5)", ...SEGS.map((s) => `D${s} ${s} COM LEDSEG`))
  });

  /* ================ 9. CIs comerciais (pinagem DIP) ================ */
  const ci = (name, desc, dip, outputs, build) => def("comerciais", name, desc, { supply: true, free: ["VCC"], dip, outputs, build });
  // 4 portas de 2 entradas no 74HC00, 08, 32 e 86; o 02 tem outra pinagem
  const QUAD = ["A1=1A", "B1=1B", "Y1=1Y", "A2=2A", "B2=2B", "Y2=2Y", "GND", "Y3=3Y", "A3=3A", "B3=3B", "Y4=4Y", "A4=4A", "B4=4B", "VCC"];
  const QUAD02 = ["Y1=1Y", "A1=1A", "B1=1B", "Y2=2Y", "A2=2A", "B2=2B", "GND", "A3=3A", "B3=3B", "Y3=3Y", "A4=4A", "B4=4B", "Y4=4Y", "VCC"];
  const Y = (n) => seq("Y", n, 1);
  const quad = (name, desc, f, pins = QUAD) => ci(name, desc, pins, Y(4), (c) => range(4, (k) => c.out(`Y${k + 1}`, f(c.s(`A${k + 1}`), c.s(`B${k + 1}`)))));
  quad("74HC00", "4 portas NAND de 2 entradas", (a, b) => `1-${a}*${b}`);
  quad("74HC02", "4 portas NOR de 2 entradas", (a, b) => `${not(a)}*${not(b)}`, QUAD02);
  const HEX = ["A1=1A", "Y1=1Y", "A2=2A", "Y2=2Y", "A3=3A", "Y3=3Y", "GND", "Y4=4Y", "A4=4A", "Y5=5Y", "A5=5A", "Y6=6Y", "A6=6A", "VCC"];
  ci("74HC04", "6 inversores", HEX, Y(6), (c) => Y(6).forEach((y, k) => c.out(y, not(c.s(`A${k + 1}`)))));
  quad("74HC08", "4 portas AND de 2 entradas", (a, b) => `${a}*${b}`);
  ci("74HC14", "6 inversores com Schmitt trigger", HEX, Y(6), (c) => Y(6).forEach((y, k) => {
    const a = `V(A${k + 1},GND)`, q = c.state(`q${k}`, [[`(${a}>0.6*V(VCC,GND))`, 1], [`(${a}<0.4*V(VCC,GND))`, 0]]);
    c.out(y, not(`(${q}>0.5)`));
  }));
  quad("74HC32", "4 portas OR de 2 entradas", (a, b) => `1-${not(a)}*${not(b)}`);
  ci("74HC74", "2 flip-flops D com preset e clear", ["/CLR1=1CLR", "D1=1D", ">CLK1=1CK", "/PRE1=1PRE", "Q1=1Q", "/Q1=1Q", "GND", "/Q2=2Q", "Q2=2Q", "/PRE2=2PRE", ">CLK2=2CK", "D2=2D", "/CLR2=2CLR", "VCC"], ["Q1", "Q1N", "Q2", "Q2N"], (c) => [1, 2].forEach((k) => {
    const set = not(c.h(`PRE${k}N`)), rst = not(c.h(`CLR${k}N`)), q = `(${c.reg(`s${k}`, c.h(`D${k}`), c.h(`CLK${k}`), { set, rst })}>0.5)`;
    c.out(`Q${k}`, or(q, set));
    c.out(`Q${k}N`, or(not(q), rst));
  }));
  quad("74HC86", "4 portas XOR de 2 entradas", soft);
  ci("74HC138", "decodificador 3:8 com saídas ativas em 0", ["A", "B", "C", "/G2A", "/G2B", "G1", "/Y7", "GND", "/Y6", "/Y5", "/Y4", "/Y3", "/Y2", "/Y1", "/Y0", "VCC"], range(8, (k) => `Y${k}N`), (c) => {
    const s = c.node("sel", c.num(["A", "B", "C"])), en = c.node("en", and(c.h("G1"), not(c.h("G2AN")), not(c.h("G2BN"))));
    range(8, (k) => c.out(`Y${k}N`, `1-${en}*${eq(s, k)}`));
  });
  ci("74HC161", "contador binário de 4 bits, com carga síncrona e clear assíncrono", ["/CLR", ">CLK", "A", "B", "C", "D", "ENP", "GND", "/LOAD", "ENT", "QD", "QC", "QB", "QA", "RCO", "VCC"], ["QA", "QB", "QC", "QD", "RCO"], (c) => {
    const s = c.reg("s", iff(c.h("LOADN"), iff(and(c.h("ENP"), c.h("ENT")), mod(`(${now}+1)`, 16), now), c.num(["A", "B", "C", "D"])), c.h("CLK"), RST(c), 4);
    bits(c, ["QA", "QB", "QC", "QD"], s);
    c.out("RCO", and(eq(s, 15), c.h("ENT")));
  });
  const Q595 = [..."ABCDEFGH"].map((x) => `Q${x}`);
  ci("74HC595", "registrador de deslocamento de 8 bits com saídas em latch e tri-state", ["QB", "QC", "QD", "QE", "QF", "QG", "QH", "GND", "QHS=QH'", "/SRCLR", ">SRCLK", ">RCLK", "/OE", "SER", "QA", "VCC"], [...Q595, "QHS"], (c) => {
    const s = c.reg("s", `${mod(`(2*${now})`, 256)}+${c.h("SER")}`, c.h("SRCLK"), { rst: not(c.h("SRCLRN")) }, 8);
    const r = c.reg("r", int(s), c.h("RCLK"), {}, 8);
    Q595.forEach((q, k) => c.outz(q, bit(r, k), not(c.h("OEN"))));
    c.out("QHS", `(${s}>127.5)`);
  });
  ci("CD4017", "contador Johnson de 10 saídas", ["Q5", "Q1", "Q0", "Q2", "Q6", "Q7", "Q3", "GND=VSS", "Q8", "Q4", "Q9", "CO", "INH", ">CLK", "RST", "VCC=VDD"], [...seq("Q", 10), "CO"], (c) => {
    const s = c.reg("s", mod(`(${now}+1)`, 10), and(c.h("CLK"), not(c.h("INH"))), { rst: c.h("RST") }, 4);
    range(10, (k) => c.out(`Q${k}`, eq(s, k)));
    c.out("CO", `(${s}<4.5)`);
  });

  const api = { VERSION, GROUPS, MODELS: LIST };
  root.SpiceDigitalModels = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
