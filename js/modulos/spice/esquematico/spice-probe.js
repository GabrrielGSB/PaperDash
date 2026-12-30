/* =========================================================================
   SPICE Studio — spice-probe.js
   Pontas de prova: a curva de tensão ou de corrente de um rótulo, fio ou componente do esquemático.
   Sem DOM. As tensões vêm dos nós; as correntes, do motor quando ele as entrega, ou das tensões (R e C).
   Exposto em window.SpiceProbe (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const Symbols = () => root.SpiceSymbols || (typeof require === "function" ? require("./spice-symbols.js") : null);
  const Utils = () => root.SpiceUtils || (typeof require === "function" ? require("../spice-utils.js") : null);
  const NetGen = () => root.SpiceNetlistGen || (typeof require === "function" ? require("../netlist/spice-netlist-gen.js") : null);
  const key = (x, y) => `${x},${y}`;

  // Grandeza interna do ngspice que é a corrente de cada tipo. Fontes de tensão, indutores e E já saem como i(id)
  const DEVICE_CURRENT = { diode: "id", led: "id", zener: "id", bjt_npn: "ic", bjt_pnp: "ic", mos_n: "id", mos_p: "id", isource: "current", sw_v: "i", g_src: "i" };
  const MODEL_CURRENT = { D: "id", Q: "ic", M: "id", J: "id", S: "i", R: "i", C: "i", L: "i" };
  const NATIVE = new Set(["vsource", "inductor", "e_src"]);
  const PIN_NAME = { ic: "Ic", id: "Id" };

  // O nome do componente na netlist: modelos do usuário ganham o prefixo do tipo
  function deviceOf(c) {
    const sym = Symbols()?.getSymbol(c.kind);
    if (c.kind === "sw_man") return { id: `R${c.id}`, param: "i" };
    if (DEVICE_CURRENT[c.kind]) return { id: c.id, param: DEVICE_CURRENT[c.kind] };
    if (sym?.isCustom && sym.spiceKind === "model") {
      const prefix = String(sym.prefix || "D").toUpperCase();
      return { id: c.id.toUpperCase().startsWith(prefix) ? c.id : prefix + c.id, param: MODEL_CURRENT[prefix] || null };
    }
    return { id: c.id, param: null };
  }

  // O ngspice só guarda a corrente dos semicondutores se for pedida. Em .ac ele não a tem
  function withCurrents(netlist, components) {
    if (!/^\s*\.(tran|dc)\b/im.test(netlist) || /^\s*\.(ac|save|noise)\b/im.test(netlist)) return netlist;
    const wanted = (components || []).map(deviceOf).filter((d) => d.param).map((d) => `@${d.id.toLowerCase()}[${d.param}]`);
    if (!wanted.length) return netlist;
    const lines = [];
    for (let i = 0; i < wanted.length; i += 12) lines.push(`.save ${i ? "" : "all "}${wanted.slice(i, i + 12).join(" ")}`);
    return netlist.replace(/^\s*\.end\s*$/im, `${lines.join("\n")}\n.end`);
  }

  /* O que o tempo real guarda. Sem `want`, tudo: os nós do esquemático e a corrente dos componentes.
     Com `want` ({ nets, currents, traces }: nós, ids de componentes e nomes crus de curva que a tela
     está usando), só o que foi pedido. As correntes das bobinas entram sempre: são o estado do
     circuito, e o recomeço do motor as lê das curvas guardadas. Os nós de dentro dos blocos ficam de fora */
  function liveSaves(netlist, components, pinNets, want) {
    const plain = (n) => /^\w+$/.test(n), out = new Set();
    const nets = want ? new Set([...(want.nets || [])].map((n) => String(n).toLowerCase())) : null;
    const currents = want ? new Set([...(want.currents || [])].map((id) => String(id).toLowerCase())) : null;
    for (const n of Object.values(pinNets)) if (n && n !== "0" && plain(n) && (!nets || nets.has(n.toLowerCase()))) out.add(`v(${n.toLowerCase()})`);
    if (nets) for (const n of nets) if (n !== "0" && plain(n)) out.add(`v(${n})`);
    for (const c of components || []) {
      if (currents && !currents.has(String(c.id).toLowerCase())) continue;
      const d = deviceOf(c), id = d.id.toLowerCase(), param = d.param || (c.kind === "resistor" || c.kind === "capacitor" ? "i" : null);
      if (!plain(id)) continue;
      if (NATIVE.has(c.kind)) out.add(`i(${id})`); else if (param) out.add(`@${id}[${param}]`);
    }
    for (const t of want?.traces || []) if (/^[@\w][\w@[\]()#]*$/.test(t)) out.add(String(t).toLowerCase());
    // As correntes das bobinas são o estado do circuito, mesmo as dos transformadores
    let depth = 0;
    for (const line of netlist.split("\n")) {
      if (/^\s*\.subckt\b/i.test(line)) depth++; else if (/^\s*\.ends\b/i.test(line)) depth--;
      const l = depth === 0 && /^\s*(l\w*)\s/i.exec(line);
      if (l) out.add(`i(${l[1].toLowerCase()})`);
    }
    return [...out];
  }

  const trace = (plot, names) => { for (const n of names) if (plot.traces[n]) return plot.traces[n]; return null; };
  const asWave = (t) => t && { re: t.data, im: t.imag || null };

  function voltageOf(plot, net) {
    if (net === "0") {
      const n = plot.xData.length;
      return { re: new Float64Array(n), im: plot.isComplex ? new Float64Array(n) : null };
    }
    return asWave(trace(plot, [`v(${net.toLowerCase()})`]));
  }

  function combine(a, b, f) {
    if (!a || !b) return null;
    const n = a.re.length, re = new Float64Array(n), im = a.im || b.im ? new Float64Array(n) : null;
    for (let i = 0; i < n; i++) {
      const [x, y] = f(a.re[i], a.im ? a.im[i] : 0, b.re[i], b.im ? b.im[i] : 0, i);
      re[i] = x;
      if (im) im[i] = y;
    }
    return { re, im };
  }
  const minus = (a, b) => combine(a, b, (ar, ai, br, bi) => [ar - br, ai - bi]);

  // "1k", "{rload}" (o valor vem do passo da varredura, "rload=50") ou NaN
  function numberOf(value, plot) {
    const text = String(value ?? "").trim(), inner = /^\{\s*([a-z_]\w*)\s*\}$/i.exec(text)?.[1];
    const swept = inner && new RegExp(`\\b${inner}\\s*=\\s*(\\S+)`, "i").exec(plot.stepLabel || "")?.[1];
    const n = Utils()?.parseSpiceNumber(swept || text.split(/\s+/)[0]);
    return Number.isFinite(n) ? n : NaN;
  }

  // Corrente entrando pelo primeiro pino
  function currentOf(plot, c, nets) {
    const d = deviceOf(c), id = d.id.toLowerCase();
    const native = trace(plot, [`i(${id})`, `${id}#branch`, ...(d.param ? [`i(@${id}[${d.param}])`, `@${id}[${d.param}]`, `${d.param}(${id})`, `ix(${id})`] : [`i(@${id}[i])`])]);
    if (native) return asWave(native);
    if (c.kind !== "resistor" && c.kind !== "capacitor") return null;
    const value = numberOf(c.value, plot), v = minus(voltageOf(plot, nets[0]), voltageOf(plot, nets[1]));
    if (!v || !(value > 0)) return null;
    if (c.kind === "resistor") return combine(v, v, (r, i) => [r / value, i / value]);
    const x = plot.xData;
    if (plot.isComplex) return combine(v, v, (r, i, _r, _i, k) => { const w = 2 * Math.PI * x[k] * value; return [-w * i, w * r]; }); // jωC·V
    if (plot.kind !== "tran") return combine(v, v, () => [0, 0]);
    const last = x.length - 1, re = new Float64Array(x.length);
    for (let k = 0; k <= last; k++) {
      const a = Math.max(0, k - 1), b = Math.min(last, k + 1), dt = x[b] - x[a];
      re[k] = dt > 0 ? (value * (v.re[b] - v.re[a])) / dt : 0;
    }
    return { re, im: null };
  }

  /* Prepara as consultas para um esquemático. describe({ comp } | { wire }, modo, ponto) devolve
     { key, label, unit, compute(plot) } ou { reason } quando não há o que mostrar ali. modo: "v", "i" ou "p" (potência) */
  // netHints: os nomes dos nós de um circuito que está rodando (de generate().pinNets)
  function create(data, netHints) {
    const S = Symbols(), { netMap } = NetGen().generate(data, { netHints });
    const comps = (data.components || []).filter((c) => c.kind !== "sim_control");
    const pinsOf = new Map(comps.map((c) => [c, S.getPinsWorld(c).map((p) => ({ ...p, net: netMap[key(p.x, p.y)] }))]));
    // needs: o que o tempo real precisa guardar para esta curva existir (nós, correntes de componentes, curvas cruas)
    const voltage = (a, b = "0") => {
      if (a === "0" && b === "0") return { reason: "Terra: 0 V" };
      const label = b === "0" ? `V(${a})` : `V(${a},${b})`;
      return { key: label.toLowerCase(), label, unit: "V", needs: { nets: [a, b].filter((n) => n && n !== "0") }, compute: (plot) => (b === "0" ? voltageOf(plot, a) : minus(voltageOf(plot, a), voltageOf(plot, b))) };
    };
    const current = (c) => {
      const param = deviceOf(c).param, label = `${PIN_NAME[param] && !/^(d|dz)/i.test(c.id) ? PIN_NAME[param] : "I"}(${c.id})`;
      return { key: label.toLowerCase(), label, unit: "A", needs: { currents: [c.id] }, compute: (plot) => currentOf(plot, c, pinsOf.get(c).map((p) => p.net)) };
    };
    // Tensão entre os terminais por onde a corrente passa, vezes a corrente. Positiva: o componente consome; negativa: fornece
    const TERMINALS = { bjt_npn: [0, 2], bjt_pnp: [0, 2], mos_n: [0, 2], mos_p: [0, 2] };
    const power = (c) => {
      const nets = pinsOf.get(c).map((p) => p.net), device = deviceOf(c).param;
      const [a, b] = TERMINALS[c.kind] || (nets.length > 2 && (device === "ic" || device === "id") ? [0, 2] : [0, 1]);
      return {
        key: `p(${c.id})`.toLowerCase(), label: `P(${c.id})`, unit: "W",
        needs: { nets: [nets[a], nets[b]].filter((n) => n && n !== "0"), currents: [c.id] },
        compute(plot) {
          if (plot.isComplex) return null;
          return combine(minus(voltageOf(plot, nets[a]), voltageOf(plot, nets[b])), currentOf(plot, c, nets), (v, _v, i) => [v * i, 0]);
        }
      };
    };
    const measurable = (c) => c.kind === "resistor" || c.kind === "capacitor" || NATIVE.has(c.kind) || !!deviceOf(c).param;

    function ofNet(net, mode) {
      if (!net || /^-?\d+(\.\d+)?,/.test(net)) return { reason: "Nada ligado aqui" };
      if (mode === "v") return voltage(net);
      if (mode === "p") return { reason: "Potência só em componentes" };
      // A corrente de um fio só é uma quando ele liga dois componentes
      const ends = comps.filter((c) => c.kind !== "net_label" && c.kind !== "ground").flatMap((c) => pinsOf.get(c).filter((p) => p.net === net).map(() => c));
      const one = ends.length === 2 && ends.find(measurable);
      return one ? current(one) : { reason: "A corrente se divide aqui: aponte para um componente" };
    }

    function describe(target, mode, point) {
      if (target.wire) {
        const [x, y] = target.wire.points[0];
        return ofNet(netMap[key(x, y)], mode);
      }
      const c = comps.find((x) => x.id === target.comp?.id), pins = c && pinsOf.get(c); // o alvo pode ser uma cópia
      if (!pins || !pins.length) return null;
      if (c.kind === "net_label") return ofNet(pins[0].net, mode);
      if (c.kind === "ground") return { reason: "Terra: 0 V" };
      if (mode === "p") return measurable(c) ? power(c) : { reason: "Sem potência para mostrar neste componente" };
      if (mode === "i") return measurable(c) ? current(c) : { reason: "Sem corrente para mostrar neste componente" };
      // Dois terminais: a tensão entre eles. Mais do que isso: a do pino mais perto do mouse
      if (pins.length === 2) return pins[0].net === "0" ? voltage(pins[1].net) : voltage(pins[0].net, pins[1].net);
      const near = pins.reduce((a, b) => (Math.hypot(b.x - point.x, b.y - point.y) < Math.hypot(a.x - point.x, a.y - point.y) ? b : a));
      return near.net === "0" ? { reason: "Terra: 0 V" } : voltage(near.net);
    }

    // Para as expressões: "i(r1)" e "p(r1)" pelo nome do componente
    function resolve(plot, ref) {
      if (ref === "v(0)") return voltageOf(plot, "0");
      const m = /^(i\w?|p)\((.+)\)$/.exec(ref), c = m && comps.find((x) => x.id.toLowerCase() === m[2] && measurable(x));
      return c ? (m[1] === "p" ? power(c) : current(c)).compute(plot) : null;
    }
    // O que guardar para uma referência de expressão ("v(out)", "i(r1)", "p(r1)") existir no tempo real
    function resolveNeeds(ref) {
      const v = /^v\((.+)\)$/.exec(ref);
      if (v) return { nets: v[1] === "0" ? [] : [v[1]] };
      const m = /^(i\w?|p)\((.+)\)$/.exec(ref), c = m && comps.find((x) => x.id.toLowerCase() === m[2] && measurable(x));
      if (c) return (m[1] === "p" ? power(c) : current(c)).needs;
      return /^[@\w][\w@[\]()#]*$/.test(ref) ? { traces: [ref] } : null;
    }
    // O que se pode escrever numa expressão: os nós com nome primeiro
    function names() {
      const nets = [...new Set(comps.flatMap((c) => pinsOf.get(c).map((p) => p.net)))].filter((n) => n && n !== "0" && !/^-?\d+(\.\d+)?,/.test(n));
      const auto = (n) => /^N\d{3}$/.test(n);
      return [...nets.filter((n) => !auto(n)), ...nets.filter(auto)].map((n) => `V(${n})`).concat(comps.filter(measurable).map((c) => current(c).label)).slice(0, 40);
    }

    // Onde escrever os valores ao vivo: uma tensão por nó e, com currents, a corrente dos componentes de dois terminais
    function anchors(currents) {
      const out = [], seen = new Set(["0"]), put = (net, x, y, anchor) => {
        if (!net || seen.has(net) || /^-?\d+(\.\d+)?,/.test(net)) return;
        seen.add(net);
        out.push({ x, y, anchor, unit: "V", needs: { nets: [net] }, compute: (plot) => voltageOf(plot, net) });
      };
      for (const c of comps) if (c.kind === "net_label" && S.getLabelOffset(c, comps).anchor === "middle") put(pinsOf.get(c)[0]?.net, c.x + 13, c.y - 6, "start");
      // Rótulo com o nome ao lado (barramentos): o valor vai no fio, longe do meio, onde o nome está
      const named = new Set(comps.filter((c) => c.kind === "net_label").map((c) => pinsOf.get(c)[0]?.net));
      const segments = (data.wires || []).flatMap((w) => w.points.slice(1).map((b, i) => ({ a: w.points[i], b, size: Math.hypot(b[0] - w.points[i][0], b[1] - w.points[i][1]) })));
      for (const { a, b } of segments.sort((p, q) => q.size - p.size)) {
        const flat = a[1] === b[1], net = netMap[key(a[0], a[1])], [lo, hi] = a[0] + a[1] < b[0] + b[1] ? [a, b] : [b, a], t = named.has(net) ? 0.8 : 0.5;
        put(net, lo[0] + (hi[0] - lo[0]) * t + (flat ? 0 : 6), lo[1] + (hi[1] - lo[1]) * t - (flat ? 6 : 0), flat ? "middle" : "start");
      }
      for (const c of comps) for (const p of pinsOf.get(c)) if (!S.isBoard(c)) put(p.net, p.x + 6, p.y - 6, "start"); // na placa, só os pinos com fio
      if (currents) for (const c of comps) {
        const [a, b] = pinsOf.get(c);
        if (!measurable(c) || !b || pinsOf.get(c).length > 2) continue;
        // Em cima do componente. arrows: a seta da corrente positiva (do primeiro pino para o segundo) e a da negativa
        const flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y), arrows = flat ? ["▶\uFE0E", "◀\uFE0E"] : ["▼", "▲"];
        if (flat ? b.x < a.x : b.y < a.y) arrows.reverse();
        out.push({ x: c.x, y: c.y + 2.5, anchor: "middle", unit: "A", arrows, needs: { currents: [c.id] }, compute: current(c).compute });
      }
      return out;
    }

    /* O que acende: LEDs, pela corrente, e segmentos do display de 7 segmentos, pela tensão sobre cada um.
       level(plot): brilho médio de 0 a 1 no trecho, como o olho vê um PWM ou um display multiplexado */
    function lamps() {
      const mean = (plot, wave, bright) => {
        const t = plot.xData, n = t.length;
        if (!wave || !n) return 0;
        if (n === 1) return bright(wave.re[0]);
        let sum = 0;
        for (let i = 1; i < n; i++) sum += ((bright(wave.re[i]) + bright(wave.re[i - 1])) / 2) * (t[i] - t[i - 1]);
        return sum / (t[n - 1] - t[0] || 1) || 0;
      };
      const clamp = (x) => (x > 0 ? Math.min(1, x) : 0); // também leva NaN a 0
      return comps.flatMap((c) => {
        const nets = pinsOf.get(c).map((p) => p.net);
        // 8 mA já é brilho cheio; a raiz deixa correntes pequenas à vista
        if (c.kind === "led") return [{ id: c.id, part: -1, needs: { currents: [c.id] }, level: (plot) => mean(plot, currentOf(plot, c, nets), (i) => (i > 1e-4 ? clamp(Math.sqrt(i / 8e-3)) : 0)) }];
        // Luz da placa do Arduino, no pino 13
        if (S.getSymbol(c.kind).lampRgb) return [{ id: c.id, part: -3, needs: {}, level: () => 0 }]; // a cor vem do Worker
        if (S.isBoard(c)) { const led = S.getSymbol(c.kind).led || "d13", net = pinsOf.get(c).find((p) => p.name.toLowerCase() === led).net; return [{ id: c.id, part: -2, needs: { nets: [net].filter((n) => n && n !== "0") }, level: (plot) => mean(plot, voltageOf(plot, net), (v) => clamp((v - 1.8) / 1.2)) }]; }
        if (S.getSymbol(c.kind)?.subcktName !== "DISPLAY7") return [];
        return nets.slice(0, 8).map((net, part) => ({ id: c.id, part, needs: { nets: [net, nets[8]].filter((n) => n && n !== "0") }, level: (plot) => mean(plot, minus(voltageOf(plot, net), voltageOf(plot, nets[8])), (v) => clamp((v - 1.55) / 0.3)) }));
      });
    }
    return { describe, resolve, resolveNeeds, names, anchors, lamps };
  }

  const api = { create, withCurrents, liveSaves };
  root.SpiceProbe = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
