// Medição de desempenho da Lousa. Não é um teste: roda com  node ferramentas/desempenho.mjs lousa
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { montar } from "./carga.mjs";
import { abrirMesa, sobre } from "./mesa.mjs";

export const ficha = {
  modulo: "lousa", nome: "Lousa",
  pastas: ["js/modulos/lousa", "js/modulos/model3d/motor/spline.js", "js/modulos/model3d/esboco/sketch-tools.js"], // o desenho técnico usa dois arquivos da Modelagem 3D
  volumes: {
    elementos: { unidade: "elementos", pequeno: 30, medio: 500, grande: 5000, extremo: 100000 },
    blocos: { unidade: "blocos de C/C++", pequeno: 10, medio: 50, grande: 500, extremo: 5000 }
  },
  contagens: { elementos: "elementos refeitos na tela", textos: "textos formatados", gravacoes: "gravações pedidas", registros: "registros gravados", previas: "saídas de C/C++ recalculadas" },
  tamanhos: { html: "letras de HTML", bytes: "bytes" },
  // O que a bancada troca por uma função vazia ou mais simples e, por isso, não é medido. As três primeiras têm as chamadas contadas
  trocados: ["renderRichText", "renderMarkdownRichText", "makeElements", "initTypingRiseMirrors", "initCustomSelects", "IndexedDB", "inkCanvas", "bulkBar", "BoardFiles.mount", "BoardLayers.mount", "paceOn", "BULK_MIN"],
  naoMede: ["o desenho na tela", "as animações", "o custo das regras de estilo", "as fórmulas e o Markdown dos blocos", "o efeito de digitação", "a visão de longe", "o traço enquanto é feito", "o giz", "a apresentação", "a sala de colaboração", "a pausa entre as fatias das operações com milhares de elementos"],
  naoSeAplica: {}
};

const ler = (arquivo) => fs.readFileSync(new URL(`../../js/${arquivo}`, import.meta.url), "utf8");
const ID = "global-board"; // a lousa de quem não tem documento aberto
const VISTA = { panX: 120, panY: 80, zoom: 1 }; // deixa uma margem vazia à esquerda, onde o traço e a borracha trabalham

// Um relógio que só anda quando se manda, e os quadros que o app pediu
function relogio() {
  const marcados = new Map();
  let agora = 0, id = 0, quadros = new Map();
  const r = {
    marcar: (fn, ms = 0) => { marcados.set(++id, { fn, em: agora + ms }); return id; },
    desmarcar: (n) => { marcados.delete(n); },
    pedir: (fn) => { quadros.set(++id, fn); return id; },
    cancelar: (n) => { quadros.delete(n); },
    // Os quadros pedidos, e os que eles pedirem
    desenhar() { for (let i = 0; i < 60 && quadros.size; i++) { const estes = quadros; quadros = new Map(); for (const fn of estes.values()) fn(performance.now()); } },
    passar(ms) {
      agora += ms;
      for (let i = 0, andou = true; andou && i < 100; i++) { andou = false; for (const [n, t] of marcados) if (t.em <= agora) { marcados.delete(n); t.fn(); andou = true; } }
    },
    ligados: () => marcados.size + quadros.size
  };
  return r;
}

// Quem ouve a página e a janela, e os observadores ligados
function ouvidos() {
  const lista = new Set(), observadores = new Set();
  const classe = () => class { observe() { observadores.add(this); } disconnect() { observadores.delete(this); } takeRecords() { return []; } };
  return {
    por: (onde) => ({
      addEventListener: (tipo, fn, op) => { const um = { onde, tipo, fn }; lista.add(um); op?.signal?.addEventListener("abort", () => lista.delete(um)); },
      removeEventListener: (tipo, fn) => { for (const um of lista) if (um.onde === onde && um.tipo === tipo && um.fn === fn) lista.delete(um); }
    }),
    classe, ligados: () => lista.size + observadores.size
  };
}

// As tabelas da Lousa na memória, sem a espera do IndexedDB. Copiar cada registro, que trava a tela no app, continua
function banco(contas) {
  const b = { linhas: new Map() }, chave = (tabela, k) => `${tabela}|${[k].flat().join("|")}`;
  b.tx = async (_tabelas, _modo, fn) => fn((tabela) => ({
    get: (k) => structuredClone(b.linhas.get(chave(tabela, k))),
    put: (v) => { contas.registros++; b.linhas.set(chave(tabela, tabela === "boards" ? v.board_id : [v.board_id, v.part]), structuredClone(v)); },
    delete: (k) => { if (Array.isArray(k)) b.linhas.delete(chave(tabela, k)); else for (const c of b.linhas.keys()) if (c.startsWith(`${tabela}|${k.dono}|`)) b.linhas.delete(c); }
  }), (v) => v);
  return b;
}

export async function preparar(volume, n) {
  const contas = { html: 0, elementos: 0, textos: 0, gravacoes: 0, registros: 0, previas: 0 }, r = relogio(), o = ouvidos(), previas = new Map();
  const formatar = (t) => { contas.textos++; return String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); };
  const mesa = abrirMesa({
    setTimeout: r.marcar, clearTimeout: r.desmarcar, requestAnimationFrame: r.pedir, cancelAnimationFrame: r.cancelar, ...o.por("janela"),
    MutationObserver: o.classe(), ResizeObserver: o.classe(), IntersectionObserver: o.classe(), IDBKeyRange: { bound: ([dono]) => ({ dono }) },
    innerWidth: 1200, innerHeight: 800, renderRichText: formatar, renderMarkdownRichText: formatar,
    // A prévia de cada saída de C/C++ que está à vista existe na página: é ela que faz a Lousa recalcular
    document: { ...o.por("pagina"), querySelector: (s) => {
      const id = /^\[data-cpp-out-preview="(.+)"\]$/.exec(s)?.[1];
      if (!id || !m.B._live?.node.has(id)) return null;
      contas.previas++;
      if (!previas.has(id)) previas.set(id, { innerHTML: "", scrollTop: 0, scrollHeight: 0 });
      return previas.get(id);
    } }
  });
  const { B, ctx } = mesa, m = { ...mesa, B, ctx, r, o, contas, n, previas, contando: false };
  // A gravação de verdade: o banco do app, com as tabelas daqui
  vm.runInContext(`${ler("base/dados.js")}; globalThis.DB = DB;`, ctx, { filename: "dados.js" });
  m.DB = ctx.DB;
  m.banco = banco(contas);
  m.DB._txAll = m.banco.tx;
  delete B.scheduleSave; // a bancada o troca por um que só avisa o diário
  vm.runInContext(ler("modulos/lousa/motor/board-store.js"), ctx, { filename: "board-store.js" });
  // Ao contar, o pedido de gravação é anotado e não grava: o banco ficaria diferente para a próxima ação
  const gravar = B.flushBoardSave;
  B.flushBoardSave = function (como) {
    if (this._pendingBoard) contas.gravacoes++;
    if (m.contando && !m.gravando) { ctx.clearTimeout(this.saveTimer); this._pendingBoard = null; return this._saving; }
    return gravar.call(this, como);
  };
  const montarElementos = B.makeElements;
  B.makeElements = (htmls) => { contas.elementos += htmls.length; for (const h of htmls) contas.html += h.length; return montarElementos(htmls); };
  ctx.BoardFiles.mount = ctx.BoardLayers.mount = () => {}; // as janelas de lousas e de camadas, que a bancada não tem
  B.bulkBar = () => ({ set() {}, fix() {}, close() {} }); // a barra de avanço da lousa grande, que precisa da página
  B.inkCanvas = () => ({ canvas: null, ctx: null }); // não há onde pintar o traço ao vivo
  B.paceOn = () => {}; // mede o ritmo dos quadros, que aqui não existe, e mudaria a qualidade no meio

  const lousa = { ...montar(volume === "blocos" ? "cpp" : "misturada", n, B), board_id: ID, viewport: { ...VISTA } };
  if (volume === "blocos") lousa.nodes.forEach((node, i) => { node.x = (i % 5) * 320; node.y = Math.floor(i / 5) * 240; }); // cada corrente de 10 cabe na tela
  B.board = ctx.APP.boardMemory[ID] = lousa;
  if (volume === "blocos") B.syncBoundArrows();
  await m.DB.saveBoard(lousa);
  B.renderWorkspace();
  arrumar(m);
  m.linhas = new Map(m.banco.linhas);
  m.grupos = JSON.stringify(m.DB.boardLayouts.get(ID) || null);
  return m;
}

// Solta o que a ação anterior deixou, sem gravar: nada escolhido, nada no Desfazer, o diário em dia e o relógio parado
function arrumar(m) {
  const { B } = m, it = B.interaction;
  B.interaction = null;
  B.activePointers.clear();
  Object.assign(B, { activeTool: "select", lastMouseClick: null, _pendingMouseClick: null, editingNodeId: null });
  if (it?.mode === "pan") { Object.assign(B.board.viewport, VISTA); B.applyViewportTransform(); }
  if (it?.mode === "move-selection") B.shiftSelection(it, 0, 0);
  if (B.selectedItems.length) { B.clearSelection(); B.syncSelectionDOMClasses(); }
  m.ctx.clearTimeout(B.saveTimer);
  B._pendingBoard = null;
  m.r.desenhar();
  m.r.passar(1000);
  B.settleJournal();
  B._unsaved = new Set();
  B.history = [];
  B.redoStack = [];
}

// Ao contar, o relógio anda até a gravação que a ação deixou marcada
export function contas(m) {
  // No meio de um gesto, a gravação espera. Fora dele, a Lousa grande confere o que mudou em fatias antes de gravar: espera todas
  if (m.contando && !m.B.interaction) for (let i = 0; i < 200 && (!i || m.B._pendingBoard); i++) m.r.passar(1000);
  return { ...m.contas };
}

// O app troca os elementos da página ao redesenhar a aba: o lugar antigo não serve mais
const sairDaAba = (m) => { if (m.B._live) m.B._live = { ...m.B._live, host: null }; };

// Abrir e fechar como o app faz: a aba, um traço, a gravação, a saída do projeto e a leitura da lousa de novo
export async function ciclo(m) {
  sairDaAba(m);
  m.B.renderWorkspace();
  riscar(m);
  soltar(m);
  const { id } = m.B.board.strokes.at(-1);
  await m.B.flushBoardSave();
  m.B.takeOut("stroke", [id]);
  m.B.scheduleSave(true);
  await m.B.leaveProject();
  await m.B.flushBoardSave();
  delete m.ctx.APP.boardMemory[ID];
  await m.B.loadForCurrentContext();
  arrumar(m);
}
export const sobras = (m) => ({ ouvintes: m.o.ligados(), relogios: m.r.ligados() });

/* ---- os gestos ---- */
const PONTOS = Array.from({ length: 60 }, (_, i) => [40 + (i % 7) * 6, 150 + i * 6]); // na margem vazia
function riscar(m) {
  m.B.activeTool = "draw";
  m.B.onViewportPointerDown(m.evento(...PONTOS[0]));
  for (const p of PONTOS) m.B.onViewportPointerMove(m.evento(...p));
}
const soltar = (m) => m.B.onViewportPointerUp(m.evento(...PONTOS.at(-1)));
function tirarTraco(m) {
  const sobra = m.B.board.strokes.slice(m.tracos).map((s) => s.id);
  if (sobra.length) m.B.takeOut("stroke", sobra);
  arrumar(m);
}
const bloco = (m, id) => m.B.nodeById(id);

export const acoes = [
  {
    id: "abrir-lousa", nome: "Abrir a aba da Lousa", grupo: "abrir", volume: "elementos", tipo: "abrir", contar: ["elementos", "textos", "html"],
    antes: sairDaAba,
    fazer: (m) => m.B.renderWorkspace(),
    voltar: arrumar,
    conferir: (m) => assert.ok(m.B._live.node.size > 0 && m.B._live.node.has("node_0"))
  },
  {
    id: "carregar-lousa", nome: "Abrir uma lousa guardada", grupo: "carregar", volume: "elementos", tipo: "abrir", contar: ["elementos"],
    antes(m) { sairDaAba(m); delete m.ctx.APP.boardMemory[ID]; m.antiga = m.B.board; },
    fazer: (m) => m.B.loadForCurrentContext(),
    voltar: arrumar,
    conferir(m) { assert.notEqual(m.B.board, m.antiga); assert.equal(m.B.countItems(), m.n); }
  },
  {
    id: "terminar-traco", nome: "Terminar um traço", grupo: "acoes", volume: "elementos", tipo: "clique", contar: ["elementos", "html", "gravacoes"],
    antes(m) { m.tracos = m.B.board.strokes.length; riscar(m); },
    fazer: soltar,
    voltar: tirarTraco,
    conferir: (m) => assert.equal(m.B.board.strokes.length, m.tracos + 1)
  },
  {
    id: "arrastar-bloco", nome: "Arrastar um bloco com setas", grupo: "acoes", volume: "elementos", tipo: "gesto", contar: ["elementos", "html"],
    antes(m, i) { if (i < 2) { m.de = bloco(m, "node_3").x; m.B.onViewportPointerDown(m.evento(950, 120, sobre("node", "node_3"))); } },
    fazer: (m, i) => m.B.onViewportPointerMove(m.evento(i % 2 ? 990 : 1010, i % 2 ? 150 : 170, sobre("node", "node_3"))),
    fim: arrumar,
    conferir: (m) => assert.ok(bloco(m, "node_3").x > m.de + 20)
  },
  {
    id: "mover-tela", nome: "Mover a tela para o lado", grupo: "acoes", volume: "elementos", tipo: "gesto", contar: ["elementos", "html"],
    antes(m, i) { if (i < 2) m.B.onViewportPointerDown(m.evento(1100, 400, undefined, { button: 1 })); },
    fazer(m, i) { m.B.onViewportPointerMove(m.evento(i % 2 ? 1100 : 200, 400)); m.r.desenhar(); },
    fim: arrumar,
    conferir: (m) => assert.equal(m.B.board.viewport.panX, VISTA.panX - 900)
  },
  {
    id: "apagar-traco", nome: "Apagar um traço com a borracha", grupo: "acoes", volume: "elementos", tipo: "clique", contar: ["elementos", "gravacoes"],
    antes(m) {
      m.tracos = m.B.board.strokes.length;
      riscar(m);
      soltar(m);
      arrumar(m);
      m.B.activeTool = "erase";
      m.B.onViewportPointerDown(m.evento(60, 20));
    },
    fazer(m) { m.B.onViewportPointerMove(m.evento(...PONTOS[30])); m.B.onViewportPointerUp(m.evento(...PONTOS[30])); },
    voltar: tirarTraco,
    conferir: (m) => assert.equal(m.B.board.strokes.length, m.tracos)
  },
  {
    id: "concluir-texto", nome: "Concluir o texto de um bloco", grupo: "acoes", volume: "elementos", tipo: "clique", contar: ["elementos", "textos", "gravacoes"],
    antes(m, i) {
      const campo = m.ctx.document.getElementById("board-node-textarea-node_2");
      campo.value = m.texto = bloco(m, "node_2").text;
      m.B.beginNodeEdit("node_2", true);
      campo.value = `Texto novo ${i}`;
    },
    fazer: (m) => m.B.commitNodeEdit("node_2"),
    voltar(m) { const node = bloco(m, "node_2"); node.text = m.texto; m.B.paintItems([["node", node]]); arrumar(m); },
    conferir: (m) => assert.equal(bloco(m, "node_2").text, "Texto novo 0")
  },
  {
    id: "desfazer-exclusao", nome: "Desfazer a exclusão de 10 blocos", grupo: "acoes", volume: "elementos", tipo: "clique", contar: ["elementos", "gravacoes"],
    antes(m) { m.quantos = m.B.countItems(); m.B.selectedItems = m.B.board.nodes.slice(0, 10).map((n) => ({ kind: "node", id: n.id })); m.B.deleteSelected(); m.sem = m.B.countItems(); },
    fazer: (m) => m.B.undo(),
    voltar: arrumar,
    conferir(m) { assert.equal(m.sem, m.quantos - 10); assert.equal(m.B.countItems(), m.quantos); }
  },
  {
    id: "gravar-traco", nome: "Gravar depois de um traço", grupo: "salvar", volume: "elementos", tipo: "salvar", contar: ["registros"],
    antes(m) { m.tracos = m.B.board.strokes.length; riscar(m); soltar(m); m.r.desenhar(); m.gravando = true; },
    fazer: (m) => m.B.flushBoardSave(),
    // O banco volta ao que era
    voltar(m) {
      m.gravando = false;
      tirarTraco(m);
      m.banco.linhas = new Map(m.linhas);
      if (m.grupos === "null") m.DB.boardLayouts.delete(ID);
      else m.DB.boardLayouts.set(ID, JSON.parse(m.grupos));
    },
    conferir: (m) => assert.match(JSON.stringify([...m.banco.linhas.values()]), new RegExp(m.B.board.strokes.at(-1).id))
  },
  {
    id: "tamanho-lousa", nome: "Tamanho da lousa gravada", grupo: "tamanho", volume: "elementos",
    valor: (m) => ({ bytes: [...m.linhas.values()].reduce((soma, v) => soma + Buffer.byteLength(JSON.stringify(v)), 0) })
  },
  {
    id: "abrir-fluxo", nome: "Abrir a aba com blocos de C/C++", grupo: "abrir", volume: "blocos", tipo: "abrir", contar: ["elementos", "html"],
    antes: sairDaAba,
    fazer: (m) => m.B.renderWorkspace(),
    voltar: arrumar,
    conferir: (m) => assert.ok(m.B._live.node.has("node_9"))
  },
  {
    id: "mudar-valor", nome: "Digitar em um bloco de C/C++", grupo: "acoes", volume: "blocos", tipo: "clique", contar: ["elementos", "previas", "gravacoes"],
    antes(m) { m.codigo = bloco(m, "node_0").text; m.valor = m.B.evaluateCppOutputNode("node_9").items[0].value; },
    fazer: (m, i) => m.B.onCppNodeInput("node_0", `int a = ${20 + i % 50};\nint b = 3;`),
    voltar(m) { bloco(m, "node_0").text = m.codigo; arrumar(m); },
    conferir: (m) => assert.notEqual(m.B.evaluateCppOutputNode("node_9").items[0].value, m.valor)
  }
];
