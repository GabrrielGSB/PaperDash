/* =========================================================================
   SPICE Studio 3D — spice-netlist-3d.js
   Do que está encaixado na protoboard para a netlist. Descobre o nó de cada
   pino e entrega ao gerador do esquemático 2D um esquema equivalente: modelos,
   análises, tempo real e nomes são os mesmos nos dois modos. Sem tela.
   ========================================================================= */
import { createBreadboardModel } from "./spice-breadboard-model.js";
import { packageOf } from "./spice-3d-packages.js";
import { ledModel } from "./spice-3d-values.js";

const TERRA = "__terra"; // a referência posta por conta própria quando não há terra na placa

/** O nome de um furo para a pessoa: "furo 12c", "furo 3 do trilho + de cima". */
export function holeName(id) {
  const [, col, row] = /^c(\d+)_([a-j])$/.exec(id) || [];
  if (col) return `furo ${col}${row}`;
  const [, side, sign, n] = /^(top|bot)_(pos|neg)_(\d+)$/.exec(id) || [];
  return side ? `furo ${n} do trilho ${sign === "pos" ? "+" : "−"} de ${side === "top" ? "cima" : "baixo"}` : `furo ${id}`;
}

/**
 * generateFrom3D(scene3d, options)
 * scene3d: { board: { kind, splitRails }, components: [{ id, kind, package, value…, pinHoles: { terminal: furo } }], jumpers: [{ id, from, to }] }
 * scene3d.sim, se houver, é o controle de simulação: os mesmos campos do componente sim_control do 2D.
 * options: title, directives e netHints, como em SpiceNetlistGen.generate.
 * Devolve também data, o esquema 2D equivalente ({ components, wires }), que as pontas de prova e o tempo real usam.
 * O resto é o mesmo que generate() (pinNets é "R1:0" → nó, na ordem do SPICE) e holeNets, "c12_a" → nó dos furos com algo ligado.
 */
export function generateFrom3D(scene3d, options = {}) {
  const Gen = globalThis.SpiceNetlistGen, Symbols = globalThis.SpiceSymbols;
  const board = createBreadboardModel(scene3d?.board?.kind, scene3d?.board);
  const parts = Array.isArray(scene3d?.components) ? scene3d.components : [], jumpers = Array.isArray(scene3d?.jumpers) ? scene3d.jumpers : [];
  const uf = new Gen.UnionFind(), erc = [];
  const note = (severity, code, message, refDes = null, holes = []) => erc.push({ severity, code, message, refDes, holes });

  // 1) O que já é um nó só: a coluna ou o trilho, por dentro da placa
  for (const [net, holes] of board.nets) for (const h of holes) uf.union(net, h.id);

  // 2) Quem está em cada furo. Um furo só segura um terminal
  const inHole = new Map();
  const plug = (who, id, refDes) => {
    if (!board.hole(id)) {
      note("error", "HOLE_MISSING", `${who}: esta placa não tem o ${holeName(id)}.`, refDes);
      return false;
    }
    if (inHole.has(id)) note("error", "HOLE_TAKEN", `O ${holeName(id)} tem dois terminais: ${inHole.get(id)} e ${who}.`, refDes, [id]);
    else inHole.set(id, who);
    return true;
  };

  for (const j of jumpers) {
    const ends = [j.from, j.to].map((id) => !!id && plug(`jumper ${j.id}`, id, j.id));
    if (ends.every(Boolean)) uf.union(j.from, j.to);
    else if (!j.from || !j.to) note("warning", "JUMPER_LOOSE", `O jumper ${j.id} está com uma ponta solta.`, j.id);
  }

  // 3) O nó de cada pino do SPICE. Terminal sem furo fica num nó próprio, só dele
  const placed = []; // { comp, pins: [{ name, node, holes, direct }] }
  for (const comp of parts) {
    const pack = packageOf(comp), symbol = Symbols.getSymbol(comp.kind);
    if (!pack || !symbol) {
      note("error", "UNKNOWN_3D", `${comp.id}: esta peça ainda não simula na bancada 3D.`, comp.id);
      continue;
    }
    const at = comp.pinHoles || {}, found = {};
    for (const t of pack.terminals) if (at[t] && plug(`${comp.id} (${t})`, at[t], comp.id)) found[t] = at[t];
    const pins = symbol.pins.map(({ name }) => {
      const node = `pin:${comp.id}:${name}`, holes = pack.pins[name].map((t) => found[t]).filter(Boolean);
      for (const h of holes) uf.union(node, h);
      return { name, node, holes, direct: holes.map((h) => board.hole(h).net) };
    });
    placed.push({ comp, pins });
  }

  // 4) A referência: o terra da placa ou, sem ele, o negativo da fonte (a marcada com reference, ou a primeira)
  const real = placed.filter((p) => p.comp.kind !== "ground"), sources = placed.filter((p) => p.comp.kind === "vsource");
  const grounded = placed.some((p) => p.comp.kind === "ground" && p.pins[0].holes.length);
  const reference = grounded ? null : sources.find((p) => p.comp.reference) || sources[0] || null;
  if (!parts.length) note("error", "EMPTY", "A placa está vazia: encaixe uma fonte e um componente.");
  else if (reference) note("warning", "GROUND_ASSUMED", `Sem terra na placa: o negativo de ${reference.comp.id} vale como 0 V.`, reference.comp.id);
  else if (!grounded) note("error", "NO_GROUND", "O circuito não tem referência de 0 V: ponha uma fonte na placa.");

  // 5) Ligações que não funcionam na placa de verdade
  const users = new Map(); // nó → quantos pinos de peças chegam nele
  for (const { pins } of real) for (const p of pins) users.set(uf.find(p.node), (users.get(uf.find(p.node)) || 0) + 1);
  if (grounded) for (const { comp, pins } of placed) if (comp.kind === "ground") users.set(uf.find(pins[0].node), (users.get(uf.find(pins[0].node)) || 0) + 1);
  for (const { comp, pins } of real) {
    const nodes = pins.map((p) => uf.find(p.node)), where = (p) => p.holes.map(holeName).join(" e ");
    if (new Set(nodes).size === 1) {
      const holes = pins.flatMap((p) => p.holes);
      if (comp.kind === "vsource") note("error", "SOURCE_SHORT", `${comp.id} está em curto: o + e o − estão ligados um ao outro.`, comp.id, holes);
      else note("warning", "PART_SHORTED", `${comp.id} está com os terminais ligados entre si e não faz nada no circuito.`, comp.id, holes);
    } else {
      // Com jumper pode ser de propósito (transistor como diodo); na mesma coluna quase sempre é engano
      const pair = pins.flatMap((p, i) => pins.slice(i + 1).map((q) => [p, q])).find(([p, q]) => p.direct.some((n) => q.direct.includes(n)));
      if (pair) note("warning", "SAME_STRIP", `${comp.id}: ${pair[0].name} e ${pair[1].name} estão no mesmo grupo de furos, ligados por dentro da placa.`, comp.id, pair.flatMap((p) => p.holes));
    }
    pins.forEach((p, i) => {
      if (!p.holes.length) note("warning", "PIN_LOOSE", `${comp.id}: o terminal ${p.name} não está em nenhum furo.`, comp.id);
      else if (users.get(nodes[i]) < 2) note("warning", "FLOATING_PIN", `${comp.id}: o terminal ${p.name}, no ${where(p)}, não está ligado a mais nada.`, comp.id, p.holes);
    });
  }

  /* 6) O esquema equivalente: cada peça longe das outras, e um fio de cada pino até o ponto do nó dele. Os pontos
     ficam fora da grade, para nenhum fio ser reto: só um fio reto se liga ao que está no caminho */
  const hubs = new Map(), wires = [], components = [];
  const hub = (node) => { const root = uf.find(node); if (!hubs.has(root)) hubs.set(root, [hubs.size * 20 + 7, -99993]); return hubs.get(root); };
  const add = (comp, nodes) => {
    const { pinHoles, package: _, rot, flipX, flipY, ...rest } = comp, spot = { ...rest, x: components.length * 1000, y: 0, rot: 0 };
    if (comp.kind === "led") spot.model = ledModel(comp);
    components.push(spot);
    Symbols.getPinsWorld(spot).forEach((p, i) => wires.push({ points: [[p.x, p.y], hub(nodes[i])] }));
  };
  for (const { comp, pins } of placed) if (comp.kind !== "ground" || pins[0].holes.length) add(comp, pins.map((p) => p.node));
  if (reference) add({ id: TERRA, kind: "ground" }, [reference.pins.find((p) => p.name === "-").node]);
  if (scene3d?.sim) components.push({ id: "SIM1", x: 0, y: 0, ...scene3d.sim, kind: "sim_control" });

  const data = { components, wires }, out = Gen.generate(data, { title: "PaperDash SPICE Bancada 3D", ...options });
  // Do gerador, fica só o que não foi dito acima com o nome do furo
  const said = new Set(["NO_GROUND", "FLOATING_NET"]);
  erc.push(...out.erc.filter((e) => !said.has(e.code)));

  delete out.pinNets[`${TERRA}:0`];
  const byRoot = new Map(), holeNets = {};
  for (const { comp, pins } of placed) pins.forEach((p, i) => { const net = out.pinNets[`${comp.id}:${i}`]; if (net !== undefined) byRoot.set(uf.find(p.node), net); });
  for (const h of board.holes) { const net = byRoot.get(uf.find(h.id)); if (net !== undefined) holeNets[h.id] = net; }

  return { ...out, data, holeNets, erc, errors: erc.filter((e) => e.severity === "error"), warnings: erc.filter((e) => e.severity === "warning") };
}
