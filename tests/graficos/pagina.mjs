// Uma página mínima para abrir os Gráficos no Node nos testes do módulo.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

/* ---- uma página mínima, que anota os círculos desenhados ---- */
class Pincel {
  constructor() {
    this.circulos = [];
    this.tracos = [];
    this.lineTo = (x, y) => this.tracos.push(x + "," + y);
    for (const f of "setTransform fillRect clearRect beginPath moveTo closePath stroke save restore translate rotate rect clip setLineDash roundRect fillText strokeText quadraticCurveTo".split(" ")) this[f] = () => {};
  }
  arc(x, y) { this.arco = [x, y]; }
  fill() { if (this.arco) this.circulos.push([...this.arco, this.fillStyle].join(" ")); this.arco = null; }
  measureText(t) { return { width: String(t).length * 6 }; }
}
class No {
  constructor(tag = "div") { this.tagName = tag.toUpperCase(); this.achados = new Map(); this.ouve = {}; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {}, removeProperty() {} }; this.html = ""; this.value = ""; this.hidden = false; this.classes = new Set(); this.parentElement = null; }
  get classList() { const c = this.classes; return { add: (...n) => n.forEach((x) => c.add(x)), remove: (...n) => n.forEach((x) => c.delete(x)), contains: (n) => c.has(n), toggle: (n, on = !c.has(n)) => (on ? c.add(n) : c.delete(n), on) }; }
  set innerHTML(v) { this.html = String(v); this.listas = null; } get innerHTML() { return this.html; }
  insertAdjacentHTML(_, v) { this.html += v; } appendChild(x) { x.parentElement = this; return x; }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } removeEventListener() {}
  disparar(type, mais) { const e = { type, target: this, button: 0, pointerId: 1, pointerType: "mouse", clientX: 600, clientY: 350, deltaY: 0, preventDefault() {}, stopPropagation() {}, ...mais }; return (this.ouve[type] || []).map((f) => f(e)); }
  querySelector(q) { if (!this.achados.has(q)) this.achados.set(q, new No()); return this.achados.get(q); }
  querySelectorAll(q) {
    if (q === "#expFormatSeg button") return (this.formatos ||= [Object.assign(new No("button"), { attrs: { "data-format": "svg" } })]);
    const [dono, atributo] = q === ".eq-row" ? [this.querySelector("#eqList"), "data-eq"] : q === ".param" ? [this, "data-param"] : [null];
    if (!dono) return [];
    return (dono.listas ||= [...dono.html.matchAll(new RegExp(`${atributo}="([^"]+)"`, "g"))].map(([, v]) => { const no = new No(); no.attrs[atributo] = v; return no; }));
  }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1200, bottom: 700, width: 1200, height: 700 }; }
  getContext() { return (this.pincel ||= new Pincel()); }
  get clientWidth() { return 1200; } get clientHeight() { return 700; } get offsetWidth() { return 1200; } get isConnected() { return true; }
  closest() { return null; } contains() { return false; } focus() {} blur() {} click() {} remove() {} setPointerCapture() {}
}

export const curva = (text, color) => ({ text, color, visible: true, width: 2.4, dash: "solid", marker: "none", markerSize: 5, markerSpacing: 64, legendLabel: "", fillUnder: false, fillAlpha: 0.22, errMode: "none", errValue: 0.2 });
const grafico = (curvas, a, mais) => ({
  graph_id: "g0", name: "Gráfico", paper_ref: "paper:p1", createdAt: 1, updatedAt: 9e12, mode: "2d", showGrid: true, showNotable: true, density: 12, fillSurface: true,
  exprs2d: curvas, exprs3d: [], params: { a: { value: a, min: -5, max: 5, dir: 1 } }, view2: { cx: 0, cy: 0, scale: 56 }, view3: { az: -0.65, el: 1.02, scale: null, range: 5.5 }, ...mais
});
export const CURVAS = [curva("a*sin(x)", "#818cf8"), curva("x^2/4 - 1", "#f472b6")];

export async function abrir(curvas = CURVAS, a = 1.5, mais = {}) {
  const app = openApp({ stores: { papers: [{ paper_id: "p1", meta: { title: "Projeto" }, sections: [], glossary: [] }], user_states: [{ paper_id: "p1" }], graphs: [grafico(curvas, a, mais)] }, local: { "paperdash-graficos-last:p1": "g0", "paperdash-legacy-owner": "p1" } });
  const { ctx, APP } = app, quadros = [], nos = [], principal = new No(), m = { contas: 0 };
  Object.assign(ctx, {
    requestAnimationFrame: (f) => quadros.push(f), setTimeout: () => 0, clearTimeout() {}, AbortController, devicePixelRatio: 1,
    getComputedStyle: () => ({ getPropertyValue: () => "#334155" }), MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
    document: { documentElement: new No(), body: new No(), head: new No(), activeElement: null, fullscreenElement: null, createElement: (tag) => { const no = new No(tag); nos.push(no); return no; }, getElementById: (id) => (id === "main-content" ? principal : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} }
  });
  APP.activeTab = "graficos";
  await ctx.loadPaperById("p1");
  for (const arquivo of ["html", "expressions", "numbers", "drawing", "export-tools", "studio"]) {
    // Conta cada ponto calculado: o studio pega a função ao ser carregado
    if (arquivo === "studio") { const real = ctx.GraficosBase.evalAst; ctx.GraficosBase.evalAst = (no, env) => (m.contas++, real(no, env)); }
    vm.runInContext(readFileSync(new URL(`../../js/modulos/graficos/graficos-${arquivo}.js`, import.meta.url), "utf8"), ctx, { filename: `graficos-${arquivo}.js` });
    if (arquivo === "export-tools") ctx.GraficosBase.downloadBlob = (blob) => { m.baixado = blob; };
  }
  await ctx.GraficosStudio.renderWorkspace();
  m.raiz = nos.find((x) => x.className === "graf-root");
  m.tela = m.raiz.querySelector("#plot");
  // Um desenho da tela: devolve os círculos e quantas contas ele fez
  m.desenhar = () => {
    const pincel = m.tela.getContext();
    pincel.circulos = [];
    m.contas = 0;
    for (const f of quadros.splice(0)) f(0);
    return { circulos: pincel.circulos, contas: m.contas };
  };
  m.primeiro = m.desenhar();
  m.mover = (x) => { m.tela.disparar("pointermove", { clientX: x, clientY: 20 }); return m.desenhar(); };
  return m;
}
