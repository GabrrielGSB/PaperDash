// Medição de desempenho dos Gráficos. Não é um teste: roda com  node ferramentas/desempenho.mjs graficos
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

export const ficha = {
  modulo: "graficos", nome: "Gráficos",
  volumes: {
    curvas: { unidade: "curvas no gráfico", pequeno: 1, medio: 4, grande: 15, extremo: 256 },
    malha: { unidade: "quadrados por lado da superfície", pequeno: 12, medio: 36, grande: 64, extremo: 64 },
    guardados: { unidade: "gráficos guardados", pequeno: 10, medio: 50, grande: 400, extremo: 12800 }
  },
  contagens: { gravacoes: "gravações", leituras: "leituras do banco", pontos: "pontos desenhados", telas: "desenhos do gráfico" },
  tamanhos: { bytes: "bytes", letras: "letras no arquivo" },
  trocados: ["a página", "o contexto do canvas", "IndexedDB", "requestAnimationFrame", "os relógios", "o download do arquivo"],
  naoMede: ["o desenho na tela", "a criação da imagem PNG", "a leitura do HTML pelo navegador", "os presets e estilos de exportação", "as anotações", "a pasta do computador", "a espera do banco", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- os gráficos: sempre os mesmos para a mesma quantidade ---- */
const FORMAS = [(k) => `a*sin(${k}*x)`, (k) => `x^2/${k + 3} - ${k}`, (k) => `exp(-x^2/${k + 2})*cos(${k}*x)`, (k) => `(x^3 - ${k}*x)/(x^2 + ${k + 1})`, (k) => `sqrt(abs(x))*b - ${k}/2`];
const CORES = ["#818cf8", "#f472b6", "#34d399", "#fbbf24", "#38bdf8"];
const curva = (text, i) => ({ text, color: CORES[i % 5], visible: true, width: 2.4, dash: "solid", marker: "none", markerSize: 5, markerSpacing: 64, legendLabel: "", fillUnder: false, fillAlpha: 0.22, errMode: "none", errValue: 0.2 });
const grafico = (id, curvas, malha) => ({
  graph_id: id, name: `Gráfico ${id}`, paper_ref: "paper:p1", createdAt: 1, updatedAt: id === "g0" ? 9e12 : 5, mode: malha ? "3d" : "2d", showGrid: true, showNotable: true, density: malha || 36, fillSurface: true,
  exprs2d: Array.from({ length: curvas }, (_, i) => curva(FORMAS[i % 5](1 + (i % 7)), i)), exprs3d: [curva("sin(x)*cos(y)", 0), curva("(x^2+y^2)/4 - 2", 1)],
  params: { a: { value: 1.5, min: -5, max: 5, dir: 1 }, b: { value: 2, min: -5, max: 5, dir: 1 } }, view2: { cx: 0, cy: 0, scale: 56 }, view3: { az: -0.65, el: 1.02, scale: null, range: 5.5 }
});

/* ---- uma página mínima ---- */
const total = { pontos: 0, telas: 0 };
class Pincel {
  constructor() { for (const f of "setTransform fillRect clearRect beginPath moveTo closePath stroke fill save restore translate rotate rect clip setLineDash arc roundRect fillText strokeText quadraticCurveTo".split(" ")) this[f] = () => {}; }
  lineTo() { total.pontos++; } measureText(t) { return { width: String(t).length * 6 }; }
}
class No {
  constructor(tag = "div") { this.tagName = tag.toUpperCase(); this.achados = new Map(); this.ouve = {}; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {}, removeProperty() {} }; this.html = ""; this.value = ""; this.hidden = false; this.classes = new Set(); this.parentElement = null; }
  get classList() { const c = this.classes; return { add: (...n) => n.forEach((x) => c.add(x)), remove: (...n) => n.forEach((x) => c.delete(x)), contains: (n) => c.has(n), toggle: (n, on = !c.has(n)) => (on ? c.add(n) : c.delete(n), on) }; }
  set innerHTML(v) { this.html = String(v); this.listas = null; } get innerHTML() { return this.html; }
  insertAdjacentHTML(_, v) { this.html += v; } appendChild(x) { x.parentElement = this; return x; }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } removeEventListener() {}
  disparar(type, mais) { const e = { type, target: this, button: 0, pointerId: 1, pointerType: "mouse", clientX: 600, clientY: 350, deltaY: 0, preventDefault() {}, stopPropagation() {}, ...mais }; return Promise.all((this.ouve[type] || []).map((f) => f(e))); }
  querySelector(q) { if (!this.achados.has(q)) this.achados.set(q, new No(q === "#plot" || q === "#previewCanvas" ? "canvas" : "div")); return this.achados.get(q); }
  // As linhas que o navegador criaria ao ler o HTML do painel: uma por equação e uma por parâmetro
  querySelectorAll(q) {
    const [dono, atributo] = q === ".eq-row" ? [this.querySelector("#eqList"), "data-eq"] : q === ".param" ? [this, "data-param"] : [null];
    if (!dono) return [];
    return (dono.listas ||= [...dono.html.matchAll(new RegExp(`${atributo}="([^"]+)"`, "g"))].map(([, v]) => { const no = new No(); no.attrs[atributo] = v; return no; }));
  }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1200, bottom: 700, width: 1200, height: 700 }; }
  getContext() { return (this.pincel ||= new Pincel()); } toDataURL() { return "data:,"; }
  get clientWidth() { return 1200; } get clientHeight() { return 700; } get offsetWidth() { return 1200; } get isConnected() { return true; }
  closest() { return null; } contains() { return false; } focus() {} blur() {} click() {} remove() {} setPointerCapture() {}
}

// O banco de mentira responde com setTimeout sem espera, que no Windows leva até 15 ms
const comEspera = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...resto) => (ms ? comEspera(f, ms, ...resto) : setImmediate(f, ...resto));

export async function preparar(volume, n) {
  const guardados = Array.from({ length: volume === "guardados" ? n : 3 }, (_, i) => grafico(`g${i}`, volume === "curvas" ? n : 3, volume === "malha" ? n : 0));
  const app = openApp({ stores: { papers: [{ paper_id: "p1", meta: { title: "Projeto" }, sections: [], glossary: [] }], user_states: [{ paper_id: "p1" }], graphs: guardados }, local: { "paperdash-graficos-last:p1": "g0", "paperdash-legacy-owner": "p1" } });
  const { ctx, DB, APP } = app, contas = { gravacoes: 0, leituras: 0 }, real = DB._tx, quadros = [], relogios = new Map(), nos = [];
  DB._tx = function (tabela, modo, ...resto) { contas[modo === "readwrite" ? "gravacoes" : "leituras"]++; return real.call(this, tabela, modo, ...resto); };
  let proximo = 0;
  const principal = new No(), criar = (tag) => { const no = new No(tag); nos.push(no); return no; };
  Object.assign(ctx, {
    requestAnimationFrame: (f) => quadros.push(f), setTimeout: (f) => (relogios.set(++proximo, f), proximo), clearTimeout: (id) => relogios.delete(id), AbortController, devicePixelRatio: 1,
    getComputedStyle: () => ({ getPropertyValue: () => "#334155" }), MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
    document: { documentElement: new No(), body: new No(), head: new No(), activeElement: null, fullscreenElement: null, createElement: criar, getElementById: (id) => (id === "main-content" ? principal : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} }
  });
  APP.activeTab = "graficos";
  await ctx.loadPaperById("p1");
  for (const arquivo of ["html", "expressions", "numbers", "drawing", "export-tools", "studio"]) {
    vm.runInContext(readFileSync(new URL(`../../js/modulos/graficos/graficos-${arquivo}.js`, import.meta.url), "utf8"), ctx, { filename: `graficos-${arquivo}.js` });
    // O arquivo exportado fica aqui, em vez de ir para o disco
    if (arquivo === "export-tools") ctx.GraficosBase.downloadBlob = (blob, nome) => { m.baixado = { blob, nome }; };
  }
  const m = { ...app, contas, principal, quadros, relogios, nos, volume, n, contando: false };
  m.desenhar = () => { const lista = quadros.splice(0); if (lista.length) total.telas++; for (const f of lista) f(performance.now()); };
  await abrir(m);
  // O JavaScript só acelera o desenho depois de umas dezenas de vezes
  for (let i = 0; i < Math.min(40, volume === "curvas" ? 200 / n : 40); i++) { arrastar(m, i); m.desenhar(); }
  m.tela.disparar("pointerup", {});
  await abrir(m);
  return m;
}
export const contas = (m) => ({ ...m.contas, ...total });
export const sobras = (m) => ({ relogios: m.relogios.size });
export function fechar(m) { m.ctx.GraficosStudio.enterProject(); }

// O gráfico aberto de novo, como ao entrar na aba
async function abrir(m) {
  m.relogios.clear(); m.quadros.length = 0; m.nos.length = 0;
  m.ctx.GraficosStudio.enterProject();
  await m.ctx.GraficosStudio.renderWorkspace();
  m.raiz = m.nos.find((x) => x.className === "graf-root");
  m.tela = m.raiz.querySelector("#plot");
  m.desenhar();
}
function arrastar(m, i) {
  if (!i) m.tela.disparar("pointerdown", { clientX: 600, clientY: 350 });
  m.tela.disparar("pointermove", { clientX: 600 + (i % 2 ? 6 : 0), clientY: 350 + (i % 2 ? 3 : 0) });
}
const comecar = async (m, i) => { if (i < 2) await abrir(m); };

// Abrir e fechar como o app: a aba, um arrasto, a gravação e a saída do projeto
export async function ciclo(m) {
  await abrir(m);
  arrastar(m, 0); m.desenhar(); arrastar(m, 1); m.desenhar();
  m.tela.disparar("pointerup", {});
  await m.ctx.GraficosStudio.leaveProject();
}
const DESENHOU = (m) => assert.ok(total.pontos > m.antes, "a curva foi desenhada");
async function exportando(m, i, formato) {
  await comecar(m, i);
  m.raiz.querySelector("#exportBtn").onclick();
  m.desenhar();
  m.raiz.querySelector("#expFormatSeg button");
  m.formato = formato;
}

export const acoes = [
  {
    id: "abrir-grafico", nome: "Abrir um gráfico", grupo: "abrir", volume: "curvas", tipo: "abrir", contar: ["leituras", "pontos"],
    antes(m) { m.antes = total.pontos; },
    fazer: abrir,
    conferir(m) { DESENHOU(m); assert.equal(m.raiz.querySelectorAll(".eq-row").length, m.n); }
  },
  {
    id: "arrastar-grafico", nome: "Arrastar o gráfico", grupo: "acoes", volume: "curvas", tipo: "gesto", contar: ["pontos", "telas"],
    async antes(m, i) { await comecar(m, i); if (i < 2) { arrastar(m, 0); m.desenhar(); } m.antes = total.pontos; },
    fazer(m, i) { arrastar(m, 1 + i); m.desenhar(); },
    conferir: DESENHOU,
    fim: (m) => m.tela.disparar("pointerup", {})
  },
  {
    id: "passar-mouse", nome: "Passar o mouse sobre o gráfico", grupo: "acoes", volume: "curvas", tipo: "gesto", contar: ["pontos", "telas"],
    async antes(m, i) { await comecar(m, i); m.antes = total.pontos; },
    fazer(m, i) { m.tela.disparar("pointermove", { clientX: 300 + (i * 37) % 600, clientY: 300 }); m.desenhar(); },
    conferir(m) { DESENHOU(m); assert.match(m.raiz.querySelector("#coords").textContent, /x = /); }
  },
  {
    id: "aproximar", nome: "Aproximar o gráfico com a roda", grupo: "acoes", volume: "curvas", tipo: "gesto", contar: ["telas"],
    async antes(m, i) { await comecar(m, i); m.antes = total.pontos; },
    fazer(m, i) { m.tela.disparar("wheel", { deltaY: i % 2 ? 60 : -60 }); m.desenhar(); },
    conferir: DESENHOU
  },
  {
    id: "digitar-equacao", nome: "Digitar em uma equação", grupo: "acoes", volume: "curvas", tipo: "gesto", contar: ["telas"],
    async antes(m, i) { await comecar(m, i); m.campo = m.raiz.querySelectorAll(".eq-row")[0].querySelector('[data-act="text"]'); m.campo.value = `a*sin(${1 + (i % 8)}*x)+${i % 5}`; m.antes = total.pontos; },
    fazer(m) { m.campo.disparar("input"); m.desenhar(); },
    conferir(m) { DESENHOU(m); m.relogios.clear(); }
  },
  {
    id: "mexer-parametro", nome: "Mexer em um parâmetro", grupo: "acoes", volume: "curvas", tipo: "gesto", contar: ["telas"],
    async antes(m, i) { await comecar(m, i); m.controle = m.raiz.querySelector("#paramSec").querySelectorAll(".param")[0].querySelector('[data-role="slider"]'); m.controle.value = String(((i % 20) - 10) / 4); m.antes = total.pontos; },
    fazer(m) { m.controle.disparar("input"); m.desenhar(); },
    conferir: DESENHOU
  },
  {
    id: "gravar-grafico", nome: "Gravar o gráfico", grupo: "salvar", volume: "curvas", tipo: "salvar", contar: ["gravacoes"],
    async antes(m, i) { await comecar(m, i); m.raiz.querySelector("#graphTitle").value = `Nome ${i}`; },
    fazer: (m) => m.ctx.GraficosStudio.leaveProject(),
    async conferir(m) { const g = (await m.DB.getAllGraphs()).find((x) => x.graph_id === "g0"); assert.equal(g.name, "Nome 0"); assert.equal(g.exprs2d.length, m.n); },
    fim: abrir
  },
  {
    id: "tamanho-grafico", nome: "Tamanho do gráfico gravado", grupo: "tamanho", volume: "curvas",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify(grafico("g0", m.n, 0))) })
  },
  {
    id: "abrir-exportacao", nome: "Abrir a janela de exportação", grupo: "abrir", volume: "curvas", tipo: "abrir", contar: ["pontos"],
    async antes(m, i) { await comecar(m, i); m.antes = total.pontos; },
    fazer(m) { m.raiz.querySelector("#exportBtn").onclick(); m.desenhar(); m.desenhar(); },
    voltar: (m) => m.raiz.querySelector("#exportClose").onclick(),
    conferir(m) { DESENHOU(m); assert.equal(m.raiz.querySelector("#exportModal").hidden, false); }
  },
  {
    id: "exportar-png", nome: "Desenhar a imagem exportada", grupo: "acoes", volume: "curvas", tipo: "grande", contar: ["pontos"],
    async antes(m, i) { await comecar(m, i); m.raiz.querySelector("#exportBtn").onclick(); m.desenhar(); m.desenhar(); m.antes = total.pontos; },
    fazer: (m) => m.raiz.querySelector("#exportConfirm").onclick(),
    conferir(m) { DESENHOU(m); assert.equal(m.raiz.querySelector("#exportModal").hidden, true); }
  },
  /* a superfície */
  {
    id: "girar-superficie", nome: "Girar duas superfícies em 3D", grupo: "acoes", volume: "malha", tipo: "gesto", contar: ["pontos", "telas"],
    async antes(m, i) { await comecar(m, i); if (i < 2) { arrastar(m, 0); m.desenhar(); } m.antes = total.pontos; },
    fazer(m, i) { arrastar(m, 1 + i); m.desenhar(); },
    conferir: (m) => assert.ok(total.pontos - m.antes >= m.n * m.n * 2 * 3),
    fim: (m) => m.tela.disparar("pointerup", {})
  },
  /* a lista */
  {
    id: "abrir-lista", nome: "Abrir a lista de gráficos", grupo: "abrir", volume: "guardados", tipo: "abrir", contar: ["leituras"],
    antes(m) { m.raiz.querySelector("#grafFilesMenu").hidden = true; },
    fazer: (m) => m.raiz.querySelector("#grafFilesBtn").disparar("click"),
    conferir(m) { const menu = m.raiz.querySelector("#grafFilesMenu"); assert.equal(menu.hidden, false); assert.equal(menu.innerHTML.split("data-open=").length - 1, m.n); }
  }
];
