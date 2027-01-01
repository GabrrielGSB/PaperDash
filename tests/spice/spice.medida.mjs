// Medição de desempenho do SPICE Studio. Não é um teste: roda com  node ferramentas/desempenho.mjs spice
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serialize } from "node:v8";
import { board, LED } from "./arduino/board.mjs";
import { esp } from "./esp32/placa.mjs";
import { Simulation } from "../../vendor/ngspice-wasm/ngspice-engine.mjs";

export const ficha = {
  modulo: "spice", nome: "SPICE Studio",
  vendor: ["ngspice-wasm", "avr8js", "esp32"],
  volumes: {
    pecas: { unidade: "peças no circuito", pequeno: 15, medio: 60, grande: 240, extremo: 3840 },
    pontos: { unidade: "pontos em cada curva", pequeno: 2000, medio: 20000, grande: 200000, extremo: 500000 },
    vivo: { unidade: "ms de circuito em tempo real", pequeno: 20, medio: 100, grande: 400, extremo: 1600 } // acima disso, o limite de 2 s acusaria até o que anda mais rápido que o relógio
  },
  contagens: { gravacoes: "gravações", nos: "elementos criados na tela", tracos: "traços desenhados", calculados: "pontos calculados" },
  tamanhos: { bytes: "bytes" },
  trocados: ["a árvore da página", "o contexto do canvas", "IndexedDB", "as linhas de trabalho (Workers)", "MutationObserver", "ResizeObserver"],
  naoMede: ["o desenho na tela", "a bancada 3D", "a compilação dos programas", "a abertura do motor", "a divisão do cálculo em duas linhas de trabalho", "a memória do ngspice, dos emuladores e dos pontos das curvas", "o motor de fora (ponte)", "as janelas de modelos e exemplos", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- uma página mínima: cada elemento guarda o que recebeu ---- */
const total = { nos: 0, tracos: 0 };
class No {
  constructor(tag = "div") { this.tagName = tag; this.filhos = []; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {} }; this.ouve = {}; this.classes = new Set(); this.html = ""; this.achados = new Map(); }
  get classList() { const c = this.classes; return { add: (...n) => n.forEach((x) => c.add(x)), remove: (...n) => n.forEach((x) => c.delete(x)), contains: (n) => c.has(n), toggle: (n, on = !c.has(n)) => (on ? c.add(n) : c.delete(n), on) }; }
  set innerHTML(v) { this.html = String(v); this.filhos = []; } get innerHTML() { return this.html; }
  get children() { return this.filhos; } get childElementCount() { return this.filhos.length; } get lastChild() { return this.filhos.at(-1); }
  appendChild(x) { this.filhos.push(x); return x; } append(...x) { this.filhos.push(...x); } replaceChildren(...x) { this.filhos = x; }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } removeEventListener(t, f) { this.ouve[t] = (this.ouve[t] || []).filter((x) => x !== f); }
  disparar(type, mais) { const e = { type, target: this, button: 0, pointerId: 1, pointerType: "mouse", clientX: 0, clientY: 0, deltaY: 0, deltaMode: 0, preventDefault() {}, stopPropagation() {}, ...mais }; for (const f of this.ouve[type] || []) f(e); }
  querySelector(q) { if (!this.achados.has(q)) this.achados.set(q, new No()); return this.achados.get(q); } querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1200, bottom: 700, width: 1200, height: 700 }; } getBBox() { return { x: 0, y: 0, width: 2000, height: 1200 }; }
  get clientWidth() { return 1200; } get clientHeight() { return 700; } get offsetWidth() { return 40; } get offsetHeight() { return 40; } get offsetLeft() { return 0; } get offsetTop() { return 0; }
  get isConnected() { return true; } get offsetParent() { return this; } contains() { return true; } closest() { return null; } focus() {} remove() {} setPointerCapture() {}
  getContext() { return (this.pincel ||= new Pincel()); }
}
class Pincel { lineTo() { total.tracos++; } measureText(t) { return { width: String(t).length * 6 }; } }
for (const f of "setTransform clearRect fillRect strokeRect beginPath moveTo stroke fill fillText strokeText save restore rect clip setLineDash arc closePath roundRect".split(" ")) Pincel.prototype[f] = () => {};

const achados = new Map(), novo = (tag) => { total.nos++; return new No(tag); };
const pergunta = globalThis.window?.prompt;
Object.assign(globalThis, {
  window: globalThis, prompt: pergunta, addEventListener() {}, removeEventListener() {}, escapeHtml: (t) => String(t ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), showToast() {}, devicePixelRatio: 1,
  document: { documentElement: new No(), body: new No(), createElement: novo, createElementNS: (_, t) => novo(t), getElementById: (id) => achados.get(id) || null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, activeElement: null },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} }
});
const require = createRequire(import.meta.url), pasta = "../../js/modulos/spice/";
for (const arquivo of ["spice-utils", "motor/spice-raw-parser", "motor/spice-engine-adapter", "esquematico/spice-symbols", "netlist/spice-netlist-gen", "esquematico/spice-probe", "esquematico/spice-radial", "esquematico/spice-schematic-helpers", "esquematico/spice-schematic-html", "esquematico/spice-schematic-menu", "esquematico/spice-schematic", "resultados/spice-waveforms", "motor/spice-live"]) require(`${pasta}${arquivo}.js`);
const { LiveRunner } = require(`${pasta}motor/spice-live-core.js`), { SpiceSchematic, SpiceWaveforms, SpiceNetlistGen, SpiceProbe, SpiceRawParser, SpiceEngineAdapter, SpiceLive, SpiceUtils } = globalThis;

/* ---- o circuito: uma fila de filtros RC, com um LED a cada cinco ---- */
function circuito(n) {
  const components = [{ id: "V1", kind: "vsource", x: 0, y: 40, rot: 0, value: "SIN(0 5 500)" }, { id: "G0", kind: "ground", x: 0, y: 80, rot: 0 }], wires = [];
  const partes = Math.max(1, Math.round((n - 2) / 3)), POR_LINHA = 12;
  for (let i = 0; i < partes; i++) {
    const k = i % POR_LINHA, y = Math.floor(i / POR_LINHA) * 200, x = 80 + k * 120, led = i % 5 === 4;
    // O começo de cada linha continua a de cima pelo mesmo nome
    if (!k && i) components.push({ id: `L${i}a`, kind: "net_label", x: x - 40, y, rot: 0, name: `LINHA${i}` });
    wires.push({ id: `w${i}`, points: [[x - (k ? 80 : i ? 40 : 80), y], [x - 40, y]] });
    components.push({ id: `R${i + 1}`, kind: "resistor", x, y, rot: 270, value: "100" });
    components.push(led ? { id: `D${i + 1}`, kind: "led", x: x + 40, y: y + 40, rot: 0, model: "LED_GEN" } : { id: `C${i + 1}`, kind: "capacitor", x: x + 40, y: y + 40, rot: 0, value: "10n" });
    components.push({ id: `G${i + 1}`, kind: "ground", x: x + 40, y: y + 80, rot: 0 });
    if (k === POR_LINHA - 1 && i < partes - 1) components.push({ id: `L${i}b`, kind: "net_label", x: x + 40, y, rot: 0, name: `LINHA${i + 1}` });
  }
  return { components, wires };
}
const ANALISE = ".tran 10u 4m";
const netlistDe = (data) => SpiceNetlistGen.generate(data, { title: "Medição", directives: [ANALISE] });

/* ---- um resultado do ngspice, com cinco curvas ---- */
function resultadoCru(n) {
  const nomes = [["time", "time"], ["v(a)", "voltage"], ["v(b)", "voltage"], ["v(c)", "voltage"], ["v(d)", "voltage"], ["v1#branch", "current"]], dados = new Float64Array(n * nomes.length);
  for (let i = 0; i < n; i++) { const t = (i / n) * 0.05; dados.set([t, 5 * Math.sin(t * 6283), 3 * Math.cos(t * 3141), Math.sin(t * 12566) + 0.2 * Math.sin(t * 90000), 2 + Math.sin(t * 700), 0.01 * Math.sin(t * 6283 + 1)], i * nomes.length); }
  let texto = `Title: medicao\nDate: hoje\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: ${nomes.length}\nNo. Points: ${n}\nVariables:\n${nomes.map(([a, b], i) => `\t${i}\t${a}\t${b}\n`).join("")}Binary:\n`;
  return Buffer.concat([Buffer.from(texto), Buffer.from(dados.buffer)]);
}
const CURVAS = ["v(a)", "v(b)", "v(c)", "i(v1)"].map((nome) => ({ key: nome, label: nome.toUpperCase(), unit: nome[0] === "v" ? "V" : "A", needs: {}, compute: (plot) => (plot.traces[nome] ? { re: plot.traces[nome].data } : null) }));
const ler = (m) => SpiceEngineAdapter._normalizePlot(SpiceRawParser.parseNgspiceRaw(m.cru.slice()).plots[0], 0);

let motor = null;
export async function preparar(volume, n) {
  const contas = { gravacoes: 0, calculados: 0 }, m = { volume, n, contas, contando: false };
  if (volume === "pecas") {
    m.data = circuito(n);
    m.quantas = m.data.components.length;
    m.caixa = new No();
    m.mudou = 0;
    m.esquema = SpiceSchematic.mount(m.caixa, { data: m.data, onChange: (d) => { m.mudou++; m.ultimo = d; } });
    m.svg = m.caixa.querySelector('[data-role="svg"]');
    m.pecas = m.caixa.querySelector('[data-layer="comps"]');
    // O JavaScript só acelera o desenho depois de umas dezenas de vezes: sem isto, a primeira ação medida oscilava até o triplo
    for (let i = 0; i < Math.min(100, 12000 / n); i++) m.esquema.setData(m.data);
    m.gerado = netlistDe(m.data);
    motor ||= await abrirMotor();
    m.registro = { circuit_id: "c1", title: "Medição", netlist: m.gerado.netlist, schematic: m.data };
    m.gravar = (r) => { contas.gravacoes++; m.gravado = structuredClone(r); };
  }
  if (volume === "pontos") {
    m.cru = Uint8Array.from(resultadoCru(n)).buffer;
    m.caixa = new No();
    m.grafico = SpiceWaveforms.mount(m.caixa, {});
    m.tela = m.caixa.querySelector('canvas[data-layer="overlay"]');
    m.resultado = { plots: [ler(m)] };
    m.grafico.setResult(m.resultado);
    for (const c of CURVAS) m.grafico.toggleProbe({ ...c });
    m.fita = new SpiceLive.Tape();
  }
  return m;
}
async function abrirMotor() { const s = new Simulation(); await s.start(); return s; }
export const contas = (m) => ({ ...m.contas, ...total });
export function fechar(m) { m.esquema?.destroy(); m.grafico?.destroy(); }

// Abrir e fechar como o app: o circuito e o gráfico montados de novo
export function ciclo(m) {
  m.esquema.destroy();
  m.caixa = new No();
  m.esquema = SpiceSchematic.mount(m.caixa, { data: m.data, onChange: () => {} });
  m.svg = m.caixa.querySelector('[data-role="svg"]');
  m.pecas = m.caixa.querySelector('[data-layer="comps"]');
  const g = SpiceWaveforms.mount(new No(), {});
  g.setResult({ plots: [{ id: "p", kind: "tran", xUnit: "s", xData: Float64Array.of(0, 1, 2), traces: {} }] });
  g.destroy();
}

// Dois cliques seguidos abrem a janela da peça: entre um preparo e outro, passa um segundo
let salto = 0;
const agora = Date.now;
Date.now = () => agora() + salto;
const comoNoComeco = (m) => { salto += 1000; m.esquema.setData(m.data); };
// O ponto da tela em que está um lugar do circuito: o primeiro arrasto diz quanto a vista andou
function pegar(m, x, y) { const [, tx, ty, z] = m.caixa.querySelector('[data-role="world"]').attrs.transform.match(/translate\(([-\d.]+),([-\d.]+)\) scale\(([\d.]+)\)/).map(Number); return { clientX: tx + x * z, clientY: ty + y * z }; }
const peca = (m, id) => m.pecas.children.find((g) => g.attrs["data-id"] === id);
const aoVivo = { antesDe: (abrir) => async (m, i) => { if (!i) m.placa = await abrir(); }, fim(m) { m.placa?.close?.(); m.placa = null; } };
async function andar(m) { const b = m.placa, de = b.points, ate = b.sync.time + m.n / 1000; b.text = ""; while (b.sync.time < ate - 1e-7) await b.go(Math.min(0.033, ate - b.sync.time)); m.contas.calculados += b.points - de; m.andou = b.sync.time; }
const DEMORADA = ["medio", "grande"]; // com o motor, o tamanho pequeno só gastaria tempo

export const acoes = [
  /* o circuito */
  {
    id: "abrir-circuito", nome: "Abrir um circuito", grupo: "abrir", volume: "pecas", tipo: "abrir", contar: ["nos"],
    fazer: (m) => m.esquema.setData(m.data),
    conferir: (m) => assert.equal(m.pecas.children.length, m.quantas)
  },
  {
    id: "arrastar-peca", nome: "Arrastar uma peça, a cada passo da grade", grupo: "acoes", volume: "pecas", tipo: "gesto", contar: ["nos"],
    antes(m, i) {
      if (i < 2) { comoNoComeco(m); const r = pegar(m, 80, 0); peca(m, "R1").disparar("pointerdown", r); m.pego = r; m.vez = 0; }
    },
    fazer(m) { m.vez++; const p = pegar(m, 80 + (m.vez % 2 ? 20 : 40), 40); m.svg.disparar("pointermove", p); },
    conferir(m) { assert.match(peca(m, "R1").attrs.transform, /translate\(100,40\)/); },
    fim(m) { m.svg.disparar("pointerup", m.pego); comoNoComeco(m); }
  },
  {
    id: "soltar-peca", nome: "Soltar a peça e refazer o netlist", grupo: "acoes", volume: "pecas", tipo: "clique",
    antes(m) { comoNoComeco(m); peca(m, "R1").disparar("pointerdown", pegar(m, 80, 0)); m.svg.disparar("pointermove", pegar(m, 80, 40)); m.mudou = 0; },
    fazer(m) { m.svg.disparar("pointerup", pegar(m, 80, 40)); m.saiu = netlistDe(m.esquema.getData()); },
    conferir(m) { assert.equal(m.mudou, 1); assert.equal(m.ultimo.components.find((c) => c.id === "R1").y, 40); assert.match(m.saiu.netlist, /^R1 /m); }
  },
  {
    id: "escolher-peca", nome: "Clicar em uma peça", grupo: "acoes", volume: "pecas", tipo: "clique", contar: ["nos"],
    antes: comoNoComeco,
    fazer(m) { const p = pegar(m, 80, 0); peca(m, "R1").disparar("pointerdown", p); m.svg.disparar("pointerup", p); },
    conferir: (m) => assert.match(peca(m, "R1").attrs.class, /is-selected/)
  },
  {
    id: "apagar-peca", nome: "Apagar uma peça", grupo: "acoes", volume: "pecas", tipo: "clique", contar: ["nos"],
    antes(m) { comoNoComeco(m); m.esquema.elementos.select("R1"); },
    fazer: (m) => m.svg.disparar("keydown", { key: "Delete" }),
    voltar: comoNoComeco,
    conferir: (m) => assert.equal(m.pecas.children.length, m.quantas - 1)
  },
  {
    id: "gerar-netlist", nome: "Gerar o netlist", grupo: "acoes", volume: "pecas", tipo: "clique",
    fazer(m) { m.saiu = netlistDe(m.data); },
    conferir(m) { assert.equal(m.saiu.errors.length, 0); assert.equal(m.saiu.netlist.match(/^R\d+ /gm).length, Math.max(1, Math.round((m.n - 2) / 3))); }
  },
  {
    id: "valores-ao-vivo", nome: "Atualizar os valores sobre o circuito", grupo: "acoes", volume: "pecas", tipo: "gesto",
    antes(m, i) {
      if (i) return;
      m.ancoras = SpiceProbe.create(m.data, m.gerado.pinNets).anchors(false);
      const nets = [...new Set(Object.values(m.gerado.pinNets))].filter((x) => x && x !== "0");
      m.cauda = { kind: "tran", xData: Float64Array.of(0, 1, 2), traces: Object.fromEntries(nets.map((x, k) => [`v(${x.toLowerCase()})`, { name: x, unit: "V", data: Float64Array.of(k, k, k + 0.5) }])) };
    },
    fazer(m, i) {
      m.cauda.traces[Object.keys(m.cauda.traces)[0]].data[2] = i / 7;
      m.esquema.setLiveValues(m.ancoras.map((a) => { const w = a.compute(m.cauda), v = w?.re.at(-1); return { ...a, text: Number.isFinite(v) ? SpiceUtils.formatSI(v, a.unit, 3) : "" }; }));
    },
    conferir(m) { const textos = m.caixa.querySelector('[data-layer="live"]').children; assert.ok(textos.length >= Math.round((m.n - 2) / 3)); assert.ok(textos.every((t) => t.textContent)); }
  },
  {
    id: "gravar-circuito", nome: "Gravar o circuito", grupo: "salvar", volume: "pecas", tipo: "salvar", contar: ["gravacoes"],
    fazer: (m) => m.gravar({ ...m.registro, schematic: m.esquema.getData() }),
    conferir: (m) => assert.equal(m.gravado.schematic.components.length, m.quantas)
  },
  {
    id: "tamanho-circuito", nome: "Tamanho do circuito gravado", grupo: "tamanho", volume: "pecas",
    valor: (m) => ({ bytes: serialize(m.registro).byteLength })
  },
  {
    id: "simular", nome: "Simular 4 ms do circuito", grupo: "carregar", volume: "pecas", tipo: "grande", contar: ["calculados"],
    // Como o Worker do app: o ngspice escreve o resultado em um arquivo, que é lido em seguida
    async fazer(m) { motor.setNetList(m.gerado.netlist); await motor.runSim(); const b = motor.spiceModule.FS.readFile("out.raw"); m.simulado = SpiceRawParser.parseNgspiceRaw(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)).plots[0]; m.contas.calculados += m.simulado.numPoints; },
    conferir(m) { assert.ok(m.simulado.numPoints > 300, `${m.simulado.numPoints}`); assert.ok(Math.abs(m.simulado.xData.at(-1) - 4e-3) < 1e-6); }
  },
  /* as curvas */
  {
    id: "ler-resultado", nome: "Ler o resultado do motor", grupo: "carregar", volume: "pontos", tipo: "abrir",
    fazer(m) { m.lido = ler(m); },
    conferir(m) { assert.equal(m.lido.numPoints, m.n); assert.ok(Math.abs(m.lido.traces["v(d)"].data[0] - 2) < 1e-9); }
  },
  {
    id: "mostrar-curvas", nome: "Mostrar quatro curvas", grupo: "abrir", volume: "pontos", tipo: "abrir", contar: ["tracos"],
    fazer: (m) => m.grafico.setResult(m.resultado),
    conferir: (m) => assert.match(m.caixa.querySelector('[data-role="legend"]').innerHTML, /I\(V1\)/)
  },
  {
    id: "aproximar", nome: "Aproximar o gráfico com a roda", grupo: "acoes", volume: "pontos", tipo: "gesto", contar: ["tracos"],
    antes(m, i) { if (i < 2) m.grafico.autoFit(); m.antesDe = total.tracos; },
    fazer: (m, i) => m.tela.disparar("wheel", { clientX: 600, clientY: 300, deltaY: i % 2 ? 1 : -1 }),
    conferir: (m) => assert.ok(total.tracos > m.antesDe)
  },
  {
    id: "apontar", nome: "Passar o mouse sobre as curvas", grupo: "acoes", volume: "pontos", tipo: "gesto",
    antes(m, i) { if (i < 2) m.grafico.autoFit(); },
    fazer: (m, i) => m.tela.disparar("pointermove", { clientX: 100 + (i * 37) % 900, clientY: 300 }),
    conferir: (m) => assert.ok(m.caixa.querySelector('[data-role="hover-info"]').textContent || m.caixa.querySelector('[data-role="metrics-info"]').textContent)
  },
  {
    id: "medidas", nome: "Calcular as medidas das curvas", grupo: "acoes", volume: "pontos", tipo: "abrir",
    antes(m, i) { if (i < 2) m.grafico.autoFit(); },
    fazer(m) { m.medidas = m.grafico.getActiveMetrics(); },
    conferir(m) { assert.equal(m.medidas.traces.length, 4); assert.ok(Math.abs(m.medidas.traces[0].rms - 5 / Math.SQRT2) < 0.02, `${m.medidas.traces[0].rms}`); assert.ok(Math.abs(m.medidas.traces[0].freq - 1000) < 2, `${m.medidas.traces[0].freq}`); }
  },
  {
    id: "quadro-ao-vivo", nome: "Andar o gráfico um quadro, ao vivo", grupo: "acoes", volume: "pontos", tipo: "gesto", contar: ["tracos"],
    antes(m, i) {
      if (i) return;
      const p = m.resultado.plots[0], names = ["v(a)", "v(b)", "v(c)", "i(v1)"];
      m.fita.clear();
      m.fita.append({ time: p.xData, names, cols: names.map((x) => p.traces[x].data) });
      m.passo = p.xData[1];
    },
    fazer(m) {
      const t = m.fita.time[m.fita.length - 1], novos = Math.max(4, Math.round(m.n / 60)), time = Float64Array.from({ length: novos }, (_, k) => t + (k + 1) * m.passo), col = time.map((x) => Math.sin(x * 6283));
      m.fita.append({ time, names: ["v(a)", "v(b)", "v(c)", "i(v1)"], cols: [col, col, col, col] });
      m.fita.trim(time.at(-1) - 0.05);
      m.grafico.setLive(m.fita.plot(), { span: 0.05, running: true });
    },
    conferir(m) { assert.ok(m.fita.length > m.n * 0.5 && m.fita.length < m.n * 1.5, `${m.fita.length}`); },
    fim(m) { m.fita.clear(); m.grafico.setLive(null); m.grafico.setResult(m.resultado); }
  },
  /* o tempo real */
  {
    id: "vivo-circuito", nome: "Tempo real de um circuito sem placa", grupo: "acoes", volume: "vivo", tipo: "grande", tamanhos: DEMORADA, contar: ["calculados"],
    async antes(m, i) {
      if (i) return;
      const data = circuito(30), g = netlistDe(data), sim = await abrirMotor();
      m.corredor = new LiveRunner(sim, SpiceRawParser.parseNgspiceRaw, abrirMotor);
      m.corredor.start(g.netlist, { maxStep: 1e-4, save: ["v(linha12)", ...[...new Set(Object.values(g.pinNets))].filter((x) => x && x !== "0").slice(0, 8).map((x) => `v(${x})`)].filter((x) => x !== "v(linha12)") });
      await m.corredor.advance(1e-3);
    },
    async fazer(m) { const ate = m.corredor.time + m.n / 1000; while (m.corredor.time < ate - 1e-7) m.contas.calculados += (await m.corredor.advance(Math.min(0.033, ate - m.corredor.time))).time.length; },
    conferir: (m) => assert.ok(m.corredor.time >= m.n / 1000),
    fim(m) { m.corredor = null; }
  },
  {
    id: "vivo-arduino", nome: "Tempo real de um Arduino com PWM e leitura", grupo: "acoes", volume: "vivo", tipo: "grande", tamanhos: DEMORADA, contar: ["calculados"],
    antes: aoVivo.antesDe(async () => { const b = await board("exemplos/ard_pwm", { pins: ["d9", "a0"], circuit: "Rf d9 a0 1k\nCf a0 0 2.2u", keep: false }); await b.go(0.02); return b; }),
    fazer: andar,
    conferir: (m) => assert.ok(m.andou >= 0.02 + m.n / 1000 - 1e-6 && m.placa.sync.uno),
    fim: aoVivo.fim
  },
  {
    id: "vivo-esp32", nome: "Tempo real de um ESP32 com um LED", grupo: "acoes", volume: "vivo", tipo: "grande", tamanhos: DEMORADA, contar: ["calculados"],
    antes: aoVivo.antesDe(async () => { const b = await esp("blink", { pins: { d2: "d2" }, circuit: LED, keep: false }); await b.run(0.1); return b; }),
    fazer: andar,
    conferir: (m) => assert.ok(m.andou >= 0.1 + m.n / 1000 - 1e-6),
    fim: aoVivo.fim
  }
];
