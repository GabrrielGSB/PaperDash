// Apoio: a Modelagem 3D no Node com as montagens de verdade (dados, telas, histórico e gerenciador) e uma página em árvore.
// O motor e a cena ficam de fora: toda peça tem 10 mm de largura. Não é um teste.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { El } from "../board/tela.mjs";

const code = (path) => readFileSync(new URL(`../../js/${path}`, import.meta.url), "utf8");
export const plain = (v) => JSON.parse(JSON.stringify(v));
export const caixa = (x = 10, id = "c") => ({ id, type: "box", name: "Caixa", params: { x, y: 10, z: 10 }, position: [0, 0, 0], rotation: [0, 0, 0], visible: true });

let foco = null;
El.prototype.focus = function () { foco = this; };
El.prototype.select = El.prototype.setSelectionRange = function () {};
const ligado = (nome) => ({ configurable: true, get() { return this[`_${nome}`] ?? this.attrs.has(nome); }, set(v) { this[`_${nome}`] = !!v; } });
Object.defineProperties(El.prototype, {
  disabled: ligado("disabled"), checked: ligado("checked"),
  offsetTop: { configurable: true, get() { return 0; } },
  nextElementSibling: { configurable: true, get() { const todos = this.parentElement.children; return todos[todos.indexOf(this) + 1] || null; } }
});

export function abrir() {
  const html = new El("html"), body = new El("body"), relogios = [], avisos = [], guardado = new Map(), banco = new Map();
  html.append(body);
  body.innerHTML = '<div id="raiz"><div class="m3d-stage"></div></div><div id="confirm-modal"><p id="confirm-modal-text"></p><button id="confirm-modal-btn">Excluir</button></div>';
  const $ = (s) => html.querySelector(s), $$ = (s) => html.querySelectorAll(s);
  const document = { body, documentElement: html, get activeElement() { return foco?.isConnected ? foco : body; }, createElement: (t) => new El(t), getElementById: (id) => html.porId(id), querySelector: $, querySelectorAll: $$, addEventListener() {}, removeEventListener() {} };
  const ctx = {
    console, structuredClone, btoa, atob, Uint8Array, Float32Array, ArrayBuffer, Blob, URL, document, performance, CSS: { escape: (s) => s }, navigator: {}, innerWidth: 1200, innerHeight: 800,
    matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 0, cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {}, StandardParts: {}, FileIcons: { svg: () => "" }, PDFileFx: { enter() {}, leave: (_, __, fim) => fim() },
    setTimeout: (fn) => relogios.push(fn), clearTimeout: (id) => { if (id) relogios[id - 1] = null; },
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) }, projectKey: (k) => k, projectRef: () => "", readStoredList: (k) => JSON.parse(guardado.get(k) || "[]"),
    showToast: (...a) => avisos.push(a), openModal() {}, closeModal() {}, escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    DB: { available: false, saveModel3d: async (m) => { banco.set(m.model_id, plain(m)); }, deleteModel3d: async (id) => { banco.delete(id); } }
  };
  ctx.window = ctx;
  // O menu circular é do componente (js/componentes/menu-contexto.js): aqui ele só desenha os botões do que recebeu, na janela
  let menu = null;
  ctx.MenuContexto = {
    em: () => ({}), segurar() {}, peloTeclado: () => null,
    fechar() { menu?.remove(); menu = null; },
    abrir({ itens, grade }) {
      this.fechar();
      const este = menu = new El("div");
      menu.setAttribute("class", "menu-redondo");
      for (const item of itens) {
        const botao = new El("button");
        botao.textContent = item.rotulo;
        botao.disabled = !!item.desativado;
        // Como no componente: um menu fechado não escolhe, nem o segundo clique de um duplo clique
        botao.addEventListener("click", (e) => { e.stopPropagation(); if (menu !== este || e.detail > 1 || botao.disabled) return; this.fechar(); item.aoEscolher(); });
        menu.append(botao);
      }
      grade.closest(".m3d-asm-win").append(menu);
    }
  };
  vm.createContext(ctx);
  for (const file of ["base/backup.js", "modulos/model3d/model3d-studio.js", "modulos/model3d/studio-models.js", "modulos/model3d/files-window.js", ...["montagem/assembly", "montagem/montagens", "montagem/montagens-tela", "pecas/tools", "historico/history"].map((f) => `modulos/model3d/${f}.js`)]) {
    const source = code(file);
    // O histórico e as juntas são módulos: aqui entram só as funções usadas pelas montagens
    if (file.endsWith("history.js")) funcoes(source, ["versions", "openVersionCopy"], "const clone = structuredClone;");
    else vm.runInContext(source, ctx, { filename: file });
  }
  function funcoes(source, nomes, antes) {
    const corpo = nomes.map((nome) => {
      const at = source.search(new RegExp(`^ +${nome}\\(`, "m"));
      if (at < 0) throw new Error(`não há ${nome}()`);
      const recuo = /^ +/.exec(source.slice(at))[0], linha = source.slice(at, source.indexOf("\n", at));
      return /\},?\s*$/.test(linha) ? linha.replace(/,?\s*$/, ",") : source.slice(at, source.indexOf(`\n${recuo}},`, at) + recuo.length + 3);
    }).join("\n");
    vm.runInContext(`{ ${antes} Object.assign(Model3DStudio, { ${corpo} }); }`, ctx);
  }
  funcoes(code("modulos/model3d/montagem/joints.js"), ["otherModels", "componentOf", "insertComponent"], "const round = (v) => Math.round(v * 1000) / 1000 || 0;");

  const studio = ctx.Model3DStudio, arquivos = ctx.Model3DFiles;
  let n = 0;
  Object.assign(studio, {
    root: $("#raiz"), images: [], uid: (prefixo) => `${prefixo}_${++n}`, view: { bounds: () => null, setLines() {} }, drawSolid: () => "data:,", call: async () => ({ vertices: [-5, 0, 0, 5, 0, 0] }),
    isFlat: (f) => f.type === "sketch", refresh() { this.toolRefreshed(); }, syncScene() {}, saveImages() {}, closeSketch() {}, selectedList: () => [], releaseMoved() {}, applyFeatureExpressions() {}, solveJoints() {}, catchUp() {}, recordStep() {}, lineRef: () => null, restoreLine() {}, modelMoved() {}, hasSketchReferences: () => false, paramsDirty: false
  });
  arquivos.el = new El("div");
  arquivos.el.innerHTML = '<div class="md-studio-ex-grid"></div>';
  arquivos.render = () => {};
  studio.model = studio.newModel("Modelo 1");
  studio.models = [studio.model];

  const respirar = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
  // Roda o que está no relógio (gravações, atualização das subpeças, "Criando...")
  const passar = async () => { for (let i = 0; i < 4; i++) { for (const fn of relogios.splice(0, relogios.length, ...relogios.map(() => null))) fn?.(); await respirar(); } };
  function mandar(alvo, type, extra = {}) {
    const el = typeof alvo === "string" ? $(alvo) : alvo;
    if (!el) throw new Error(`não há ${alvo}`);
    let preso = false;
    const e = { type, target: el, detail: 1, preventDefault() {}, stopPropagation() { preso = true; }, ...extra };
    for (let up = el; up && !preso; up = up.parentElement) for (const fn of [...(up.on[type] || [])]) fn(e);
  }
  const clicar = async (alvo, extra) => { const el = typeof alvo === "string" ? $(alvo) : alvo; if (!el) throw new Error(`não há ${alvo}`); if (!el.disabled) { if (el.onclick) el.onclick(); else mandar(el, "click", extra); } await respirar(); };
  const digitar = (alvo, valor, tipo = "input") => { const el = $(alvo); el.value = valor; mandar(el, tipo); };
  const modelo = (nome) => studio.models.find((m) => m.name === nome);
  const ir = async (model) => { studio.openModel(model.model_id); await passar(); };
  // A montagem "Robô" aberta, com as subpeças dadas; as que têm largura já vêm modeladas
  async function montar(pecas = { Base: 10, Braço: 0 }) {
    const id = studio.createAssembly({ title: "Robô", files: Object.keys(pecas).map((name) => ({ name, folderId: null })) });
    for (const [nome, x] of Object.entries(pecas)) if (x) modelo(nome).features = [caixa(x)];
    studio.openModel(id);
    await passar();
    return studio.model;
  }
  // Muda a largura da peça no arquivo da subpeça e volta ao que estava aberto
  const mudar = async (nome, x) => { const aqui = studio.model; await ir(modelo(nome)); studio.change((list) => { list[0].params.x = x; }); await ir(aqui); };
  const larguras = (model = studio.model) => plain(model.features.map((f) => f.children?.[0].params.x));
  const importar = (dados) => studio.importModelJSON({ name: "a.json", text: async () => JSON.stringify(dados) });
  return { studio, arquivos, ctx, avisos, banco, $, $$, mandar, clicar, digitar, passar, respirar, modelo, ir, montar, mudar, larguras, importar, falou: () => plain(avisos.splice(0)).map(([texto]) => texto), foco: () => foco };
}
