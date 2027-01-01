// Medição de desempenho do Armazenamento. Não é um teste: roda com  node ferramentas/desempenho.mjs armazenamento
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

export const ficha = {
  modulo: "armazenamento", nome: "Armazenamento",
  volumes: {
    registros: { unidade: "registros guardados", pequeno: 30, medio: 200, grande: 1500, extremo: 25600 },
    imagens: { unidade: "imagens guardadas", pequeno: 10, medio: 60, grande: 400, extremo: 7680 }
  },
  contagens: {},
  tamanhos: { html: "letras de HTML" },
  trocados: ["a página", "IndexedDB", "localStorage", "o cache do navegador"],
  naoMede: ["o desenho na tela", "a leitura dos arquivos do cache", "a espera do banco e do disco", "baixar e excluir módulos", "a memória mostrada pelo navegador", "as miniaturas das imagens", "as animações", "o custo das regras de estilo"],
  naoSeAplica: { salvar: "a página não grava nada dela", tamanho: "a página não guarda nada dela" }
};

/* ---- o que está guardado: sempre o mesmo para a mesma quantidade ---- */
const QUANDO = "2026-01-02T03:04:05.000Z", TEXTO = "anotação do projeto com o resultado do ensaio e a conferência da medida ";
const paper = (id, texto = TEXTO) => ({ paper_id: id, meta: { title: `Projeto ${id}` }, sections: Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, summary: TEXTO.repeat(4), deep_dive: [{ id: `d${i}`, content: texto }] })), glossary: [] });
const lousa = (id, blocos, imagem) => ({ board_id: id, updated_at: QUANDO, viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: Array.from({ length: blocos }, (_, i) => (i % 4 || !imagem ? { id: `n${i}`, type: "note", x: i, y: i, text: TEXTO } : { id: `n${i}`, type: "image", assetId: imagem(i / 4) })), arrows: [], strokes: [{ id: "t", points: Array.from({ length: 40 }, (_, k) => [k, k]) }], cadShapes: [] });

function mundo(volume, n) {
  if (volume === "registros") {
    const por = Math.ceil(n / 6), lista = (f) => Array.from({ length: por }, (_, i) => f(i));
    return { stores: {
      papers: lista((i) => paper(`p${i}`)), user_states: lista((i) => ({ paper_id: `p${i}`, section_status: { s1: "reading" } })), boards: lista((i) => lousa(`paper:p${i}`, 20)),
      circuits: lista((i) => ({ circuit_id: `c${i}`, title: `Circuito ${i}`, paper_ref: `paper:p${i}`, updated_at: QUANDO, schematic: { components: Array.from({ length: 10 }, (_, k) => ({ id: `R${k}`, x: k, y: 0 })) } })),
      graphs: lista((i) => ({ graph_id: `g${i}`, name: `Gráfico ${i}`, paper_ref: `paper:p${i}`, updatedAt: 5, exprs2d: [{ text: "sin(x)" }] })),
      models3d: lista((i) => ({ model_id: `m${i}`, name: `Peça ${i}`, paper_ref: `paper:p${i}`, updated_at: QUANDO, features: Array.from({ length: 10 }, (_, k) => ({ id: `f${k}`, type: "box", params: { x: k } })) }))
    }, latex: [], local: { "paperdash-markdown-documentos:p0": JSON.stringify({ docs: lista((i) => ({ id: `d${i}`, title: `Nota ${i}.md`, content: TEXTO.repeat(3), updatedAt: 5 })).slice(0, 40) }) } };
  }
  // Uma imagem em cada quatro não é usada por ninguém; metade das outras está em uma lousa, metade em textos
  const id = (i) => `img_${String(i).padStart(6, "0")}_abcdef`, usadas = Array.from({ length: n }, (_, i) => i).filter((i) => i % 4), naLousa = usadas.filter((_, k) => k % 2), noTexto = usadas.filter((_, k) => !(k % 2));
  return { stores: {
    papers: [...Array.from({ length: 6 }, (_, p) => paper(`p${p}`, noTexto.filter((_, k) => k % 6 === p).map((i) => `figura ![x](pd-asset://${id(i)}) ${TEXTO}`).join("\n")))], user_states: [{ paper_id: "p0" }, { paper_id: "excluido", section_status: {} }],
    boards: Array.from({ length: 6 }, (_, p) => { const minhas = naLousa.filter((_, k) => k % 6 === p); return lousa(p === 5 ? "paper:excluido" : `paper:p${p}`, Math.max(40, minhas.length * 4), (k) => (minhas[k] === undefined ? "sem_imagem" : id(minhas[k]))); }),
    board_assets: Array.from({ length: n }, (_, i) => ({ asset_id: id(i), data_url: `data:image/png;base64,${"A".repeat(4000)}`, mime: "image/png", created_at: QUANDO }))
  }, latex: [], local: {} };
}

class No {
  constructor() { this.achados = new Map(); this.ouve = {}; this.dataset = {}; this.style = {}; this.html = ""; this.textContent = ""; }
  get classList() { return { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  set innerHTML(v) { this.html = String(v); this.aoMudar?.(this.html); } get innerHTML() { return this.html; } insertAdjacentHTML() {}
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } querySelector(q) { if (!this.achados.has(q)) this.achados.set(q, new No()); return this.achados.get(q); } querySelectorAll() { return []; }
  setAttribute() {} append() {} appendChild() {} closest() { return null; }
}
// O banco de mentira responde com setTimeout sem espera, que no Windows leva até 15 ms
const comEspera = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...resto) => (ms ? comEspera(f, ms, ...resto) : setImmediate(f, ...resto));
const volta = () => new Promise((r) => setImmediate(r));

export async function preparar(volume, n) {
  const app = openApp(mundo(volume, n)), { ctx, APP } = app, contas = { html: 0 }, nos = new Map();
  const no = (id) => { if (!nos.has(id)) { const x = new No(); x.aoMudar = (h) => { contas.html += h.length; }; nos.set(id, x); } return nos.get(id); };
  ctx.document = { baseURI: "http://localhost/", documentElement: new No(), body: new No(), head: new No(), visibilityState: "visible", createElement: () => new No(), getElementById: no, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  ctx.navigator.onLine = true;
  ctx.Image = class {};
  for (const f of ["sobras.js", "storage-manager.js"]) vm.runInContext(readFileSync(new URL(`../../js/modulos/armazenamento/${f}`, import.meta.url), "utf8"), ctx, { filename: f });
  APP.scopeId = "p0";
  APP.activeTab = "armazenamento";
  const m = { ...app, ctx, contas, no, nos, volume, n, contando: false };
  await abrir(m);
  return m;
}
export const contas = (m) => ({ ...m.contas });

// A página termina sozinha, aos poucos: espera os dados e as sobras aparecerem
async function abrir(m) {
  for (const id of ["storage-data", "storage-leftovers"]) m.no(id).innerHTML = "";
  m.ctx.PaperStorage.renderWorkspace();
  while (!m.no("storage-data").innerHTML || /Procurando|^$/.test(m.no("storage-leftovers").innerHTML)) await volta();
}
export const ciclo = abrir;
const pagina = (m) => m.no("main-content").querySelector(".storage-page");
// Um clique em um botão da página, que os trata todos juntos pelo data-act
function clicar(m, act, id) { const alvo = { dataset: { act, id } }; for (const f of pagina(m).ouve.click.slice(-1)) f({ target: { closest: () => alvo } }); }
function buscar(m, texto) { for (const f of pagina(m).querySelector("#storage-query").ouve.input.slice(-1)) f({ target: { value: texto } }); }
const TABELA = "core|PaperDashDB|papers";

export const acoes = [
  {
    id: "abrir-pagina", nome: "Abrir a página Armazenamento", grupo: "abrir", volume: "registros", tipo: "grande", contar: ["html"],
    fazer: abrir,
    conferir(m) { assert.match(m.no("storage-data").innerHTML, /papers/); assert.match(m.no("storage-summary").textContent, /registros/); }
  },
  {
    id: "medir-tudo", nome: "Medir o que está guardado", grupo: "carregar", volume: "registros", tipo: "grande",
    async fazer(m) { m.medido = await m.ctx.PaperStorage.measureAll(); },
    conferir: (m) => assert.equal(m.medido.core.data.tables.find((t) => t.store === "papers").items.length, Math.ceil(m.n / 6))
  },
  {
    id: "abrir-tabela", nome: "Abrir uma tabela de dados", grupo: "acoes", volume: "registros", tipo: "clique", contar: ["html"],
    fazer: (m) => clicar(m, "table", TABELA),
    voltar: (m) => clicar(m, "table", TABELA),
    conferir: (m) => assert.equal(m.no("storage-data").innerHTML.split('data-act="delete-item"').length - 1, Math.ceil(m.n / 6))
  },
  {
    id: "buscar-registro", nome: "Digitar na busca dos dados", grupo: "acoes", volume: "registros", tipo: "clique", contar: ["html"],
    fazer: (m) => buscar(m, "1"),
    voltar: (m) => buscar(m, ""),
    conferir: (m) => assert.match(m.no("storage-summary").textContent, /na busca/)
  },
  {
    id: "achar-sobras", nome: "Procurar sobras e imagens sem uso", grupo: "carregar", volume: "imagens", tipo: "grande",
    async fazer(m) { m.achou = await m.ctx.StorageLeftovers.find(); },
    conferir(m) { assert.equal(m.achou.images.length, Math.ceil(m.n / 4)); assert.deepEqual([...m.achou.documents].map((d) => d.id), ["excluido"]); }
  },
  {
    id: "achar-originais", nome: "Procurar originais de imagens recortadas", grupo: "carregar", volume: "imagens", tipo: "grande",
    async fazer(m) { m.originais = await m.ctx.PaperStorage.cutOriginals(); },
    conferir: (m) => assert.equal(m.originais.length, 0)
  }
];
