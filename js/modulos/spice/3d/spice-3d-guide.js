/* =========================================================================
   SPICE Studio 3D — spice-3d-guide.js
   O guia de montagem: lê o esquemático 2D do circuito, diz que peças pôr na
   bancada e compara o que está montado com o que foi desenhado. Não monta nada
   sozinho. Sem tela.
   ========================================================================= */
import { createBreadboardModel } from "./spice-breadboard-model.js";
import { packageOf } from "./spice-3d-packages.js";
import { generateFrom3D } from "./spice-netlist-3d.js";

const HIDDEN = new Set(["ground", "net_label", "sim_control"]); // do desenho 2D, sem corpo na bancada
const EITHER_WAY = new Set(["resistor", "capacitor", "inductor", "sw_man"]); // tanto faz o lado
const FIELDS = ["value", "model", "subckt", "color", "closed", "ic"];
const number = (text) => globalThis.SpiceUtils.parseSpiceNumber(String(text ?? "").trim());
// "DC 5", "5" ou "5V"; nada em seno, pulso ou PWL
const dcVolts = (value) => { const m = /^\s*(?:dc\s+)?([\d.]+(?:e[+-]?\d+)?[a-z]*)\s*$/i.exec(String(value ?? "")); return m ? number(m[1]) : NaN; };

/** A peça da bancada para um componente do 2D: { comp } ou { reason }, se não há uma. */
export function partFor(c) {
  const comp = { id: c.id, kind: c.kind };
  for (const f of FIELDS) if (c[f] !== undefined) comp[f] = c[f];
  if (c.kind === "vsource") {
    const volts = dcVolts(c.value);
    if (!Number.isFinite(volts)) return { reason: "Fonte de sinal ainda não tem peça na bancada." };
    comp.package = volts === 5 ? "mb102_psu" : "battery_9v";
  }
  if (c.kind === "capacitor") { const f = number(c.value); comp.package = f >= 0.99e-6 ? "electrolytic_radial" : f >= 47e-9 ? "film_box" : "ceramic_disc"; }
  if (c.kind === "diode") comp.package = /4148/.test(c.model || "") ? "DO-35" : "DO-41";
  const pack = HIDDEN.has(c.kind) ? null : packageOf(comp);
  return pack ? { comp: { ...comp, package: pack.id } } : { reason: "Esta peça ainda não existe na bancada." };
}

/**
 * O que o esquema pede: { parts: [{ id, comp }], without: [{ id, reason }], nets: Map "R1:0" → nó, signature }.
 * nets só tem os pinos das peças que existem na bancada. signature muda quando a montagem pedida muda (e não quando só o desenho muda).
 */
export function planFrom2D(schematic) {
  const data = { components: schematic?.components || [], wires: schematic?.wires || [] }, parts = [], without = [], nets = new Map();
  if (data.components.length) {
    const { pinNets } = globalThis.SpiceNetlistGen.generate(data, { directives: [] });
    for (const c of data.components) {
      if (HIDDEN.has(c.kind)) continue;
      const { comp, reason } = partFor(c);
      if (!comp) { without.push({ id: c.id, reason }); continue; }
      parts.push({ id: c.id, comp });
      globalThis.SpiceSymbols.getSymbol(c.kind).pins.forEach((_, i) => nets.set(`${c.id}:${i}`, pinNets[`${c.id}:${i}`]));
    }
  }
  const groups = new Map();
  for (const [pin, net] of nets) groups.set(net, [...(groups.get(net) || []), pin]);
  const signature = JSON.stringify([parts.map((p) => [p.id, p.comp.kind, p.comp.value || p.comp.model || p.comp.subckt || ""]).sort(), [...groups.values()].map((g) => g.sort().join()).sort()]);
  return { parts, without, nets, signature };
}

const sameValue = (a, b) => {
  for (const f of ["value", "model", "subckt"]) {
    const x = String(a[f] ?? "").trim(), y = String(b[f] ?? "").trim();
    if (!x || !y || x.toLowerCase() === y.toLowerCase()) continue;
    const m = f === "value" ? (a.kind === "vsource" ? [dcVolts(x), dcVolts(y)] : [number(x), number(y)]) : [];
    if (!(m[0] > 0 && Math.abs(m[0] - m[1]) <= m[0] * 1e-6)) return false;
  }
  return true;
};

/* Um resistor montado ao contrário está certo. Então, para cada peça sem lado, procura qual dos dois terminais faz o papel do
   primeiro pino: o que deixa mais pares de pinos juntos como no esquema e menos pares juntos por engano. Começa pelo lado em que
   ela está e troca uma, ou duas de uma vez, enquanto melhorar */
function chooseSides(ids, pins, nodeOf, netOf) {
  const flipped = new Set();
  const score = () => {
    const nodes = new Map();
    for (const { id, i } of pins) {
      const node = nodeOf(id, flipped.has(id) ? 1 - i : i), net = netOf(id, i);
      if (!nodes.has(node)) nodes.set(node, new Map());
      nodes.get(node).set(net, (nodes.get(node).get(net) || 0) + 1);
    }
    let sum = 0;
    for (const counts of nodes.values()) {
      let all = 0, same = 0;
      for (const n of counts.values()) { all += n; same += (n * (n - 1)) / 2; }
      sum += same - 2 * ((all * (all - 1)) / 2 - same);
    }
    return sum;
  };
  const turn = (id) => { if (!flipped.delete(id)) flipped.add(id); };
  let best = score();
  const tries = [...ids.map((a) => [a]), ...ids.flatMap((a, k) => ids.slice(k + 1).map((b) => [a, b]))];
  for (let better = true; better;) {
    better = false;
    for (const group of tries) {
      group.forEach(turn);
      const now = score();
      if (now > best) { best = now; better = true; } else group.forEach(turn);
    }
  }
  return flipped;
}

/**
 * Compara a bancada com o que o esquema pede. Devolve:
 *   missing  as peças que faltam pôr, como em plan.parts
 *   placed   os ids já postos · extra os ids da bancada que não estão no esquema
 *   values   as postas com outro valor: [{ id, want, have }]
 *   links    as ligações que faltam: [{ net, from, to }], cada ponta { id, terminal, hole }; são o mínimo para juntar cada nó
 *   wrong    o que está junto e não devia: [{ holes, ends }], com uma ponta de cada nó do esquema
 *   total    { parts, links }: quanto é o circuito inteiro · made: quantas ligações já estão feitas · done: bate tudo o que existe na bancada
 */
export function compareWith2D(plan, scene) {
  const board = createBreadboardModel(scene?.board?.kind, scene?.board), bench = new Map((scene?.components || []).map((c) => [c.id, c]));
  const on = plan.parts.filter((p) => bench.get(p.id)?.kind === p.comp.kind), known = new Set(on.map((p) => p.id));
  const missing = plan.parts.filter((p) => !known.has(p.id)), extra = [...bench.keys()].filter((id) => !known.has(id));
  const values = on.filter((p) => !sameValue(p.comp, bench.get(p.id))).map((p) => { const have = bench.get(p.id), f = p.comp.value !== undefined ? "value" : p.comp.model !== undefined ? "model" : "subckt"; return { id: p.id, want: p.comp[f], have: have[f] }; });

  // Sem a referência que a bancada escolhe sozinha, dois nós só são um se a placa os liga
  const { pinNets } = generateFrom3D(scene), nodeOf = (id, i) => pinNets[`${id}:${i}`], netOf = (id, i) => plan.nets.get(`${id}:${i}`);
  const pins = on.flatMap((p) => globalThis.SpiceSymbols.getSymbol(p.comp.kind).pins.map((s, i) => ({ id: p.id, i, names: globalThis.SpiceSymbols.getSymbol(p.comp.kind).pins.map((x) => x.name) })));
  const flipped = chooseSides(on.filter((p) => EITHER_WAY.has(p.comp.kind)).map((p) => p.id), pins, nodeOf, netOf);

  const ends = pins.map(({ id, i, names }) => {
    const at = flipped.has(id) ? 1 - i : i, comp = bench.get(id), terminal = packageOf(comp)?.pins[names[at]].find((t) => comp.pinHoles?.[t]) ?? names[at];
    return { id, terminal, hole: comp.pinHoles?.[terminal] || null, net: netOf(id, i), node: nodeOf(id, at) };
  });
  const by = (key) => { const m = new Map(); for (const e of ends) m.set(e[key], [...(m.get(e[key]) || []), e]); return m; };
  const show = ({ id, terminal, hole }) => ({ id, terminal, hole });

  const links = [];
  let made = 0;
  for (const [net, group] of by("net")) {
    made += group.length - new Set(group.map((e) => e.node)).size;
    // As ligações mais curtas que juntam os pedaços do nó
    const root = new Map(), find = (n) => { while (root.has(n)) n = root.get(n); return n; }, pairs = [];
    group.forEach((a, k) => group.slice(k + 1).forEach((b) => {
      const p = board.hole(a.hole), q = board.hole(b.hole);
      if (a.node !== b.node && p && q) pairs.push({ a, b, far: Math.hypot(p.x - q.x, p.z - q.z) });
    }));
    for (const { a, b } of pairs.sort((x, y) => x.far - y.far)) {
      const x = find(a.node), y = find(b.node);
      if (x !== y) { root.set(x, y); links.push({ net, from: show(a), to: show(b) }); }
    }
  }
  const wrong = [];
  for (const group of by("node").values()) {
    const nets = new Map(group.map((e) => [e.net, e]));
    if (nets.size > 1) wrong.push({ holes: group.map((e) => e.hole).filter(Boolean), ends: [...nets.values()].map(show) });
  }
  const count = new Map();
  for (const net of plan.nets.values()) count.set(net, (count.get(net) || 0) + 1);
  const total = { parts: plan.parts.length, links: [...count.values()].reduce((s, n) => s + n - 1, 0) };
  return { missing, placed: [...known], extra, values, links, wrong, total, made, done: plan.parts.length > 0 && !missing.length && !extra.length && !values.length && !links.length && !wrong.length };
}

/**
 * Que nomes trocar para a bancada falar a língua do esquema: Map nome de agora → nome novo. Uma peça avulsa do mesmo tipo e valor de
 * uma que falta assume o nome dela; e uma que usa o nome de outra peça do esquema o libera.
 */
export function namesFrom2D(plan, scene) {
  const bench = scene?.components || [], byId = new Map(plan.parts.map((p) => [p.id, p.comp])), names = new Map();
  const matched = new Set(bench.filter((c) => byId.get(c.id)?.kind === c.kind).map((c) => c.id)), free = plan.parts.filter((p) => !matched.has(p.id));
  const used = new Set([...bench, ...(scene?.jumpers || [])].map((x) => x.id).concat([...byId.keys()]));
  for (const c of bench) {
    if (matched.has(c.id)) continue;
    const k = free.findIndex((p) => p.comp.kind === c.kind && sameValue(p.comp, c));
    if (k >= 0) names.set(c.id, free.splice(k, 1)[0].id);
    else if (byId.has(c.id)) {
      let n = 2;
      while (used.has(`${c.id}_${n}`)) n++;
      used.add(`${c.id}_${n}`);
      names.set(c.id, `${c.id}_${n}`);
    }
  }
  return names;
}

// Os grupos de furos ligados entre si, pela placa, pelos jumpers e por dentro das peças: strip → vizinhos, com o jumper que liga
function stripGraph(scene, board) {
  const graph = new Map(), link = (a, b, jumper) => { for (const [x, y] of [[a, b], [b, a]]) graph.set(x, [...(graph.get(x) || []), { to: y, jumper }]); };
  for (const j of scene.jumpers) { const a = board.hole(j.from)?.net, b = board.hole(j.to)?.net; if (a && b && a !== b) link(a, b, j.id); }
  for (const c of scene.components) for (const group of Object.values(packageOf(c)?.pins || {})) {
    const strips = [...new Set(group.map((t) => board.hole(c.pinHoles?.[t])?.net).filter(Boolean))];
    strips.slice(1).forEach((s) => link(strips[0], s, null));
  }
  return graph;
}
function reach(graph, from, without = null) {
  const seen = new Map([[from, null]]), queue = [from];
  while (queue.length) { const at = queue.shift(); for (const e of graph.get(at) || []) if (!seen.has(e.to) && !(without && e.jumper === without)) { seen.set(e.to, { from: at, jumper: e.jumper }); queue.push(e.to); } }
  return seen;
}

/** Por que duas pontas de `wrong` estão juntas: { jumper } (o fio mais novo que as une), { strip } (o mesmo grupo de furos) ou {}. */
export function causeOf(scene, { ends: [a, b] }) {
  const board = createBreadboardModel(scene.board?.kind, scene.board), s = board.hole(a.hole)?.net, t = board.hole(b.hole)?.net;
  if (!s || !t) return {};
  if (s === t) return { strip: s };
  const graph = stripGraph(scene, board), way = reach(graph, s), used = new Set();
  for (let at = t; way.get(at); at = way.get(at).from) if (way.get(at).jumper) used.add(way.get(at).jumper);
  const guilty = scene.jumpers.filter((j) => used.has(j.id) && !reach(graph, s, j.id).has(t));
  return guilty.length ? { jumper: guilty.at(-1).id } : {};
}

/**
 * Um fio para fazer a ligação que falta: { from, to, strips }, entre os dois furos livres mais próximos, ou null se um dos lados não tem
 * furo livre. strips: todos os grupos de furos que servem.
 */
export function wireFor(scene, { from, to }) {
  const board = createBreadboardModel(scene.board?.kind, scene.board), graph = stripGraph(scene, board), used = new Set(scene.jumpers.flatMap((j) => [j.from, j.to]));
  for (const c of scene.components) for (const h of Object.values(c.pinHoles || {})) used.add(h);
  const sides = [from, to].map((e) => [...reach(graph, board.hole(e.hole)?.net).keys()].filter(Boolean)), free = sides.map((strips) => strips.flatMap((s) => (board.nets.get(s) || []).filter((h) => !used.has(h.id))));
  let best = null;
  for (const a of free[0]) for (const b of free[1]) { const far = Math.hypot(a.x - b.x, a.z - b.z); if (!best || far < best.far - 1e-6) best = { from: a.id, to: b.id, far }; }
  return best && { from: best.from, to: best.to, strips: new Set(sides.flat()) };
}
