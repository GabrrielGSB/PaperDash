// Medição de desempenho do Quadro. Não é um teste: roda com  node ferramentas/desempenho.mjs quadro
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { abrirQuadro } from "./mesa.mjs";

export const ficha = {
  modulo: "quadro", nome: "Quadro",
  volumes: {
    cartoes: { unidade: "cartões", pequeno: 20, medio: 200, grande: 2000, extremo: 20000 },
    checklist: { unidade: "itens em um cartão", pequeno: 5, medio: 30, grande: 300, extremo: 3000 }
  },
  contagens: { cartoes: "cartões desenhados", efeitos: "campos com efeito de digitação", gravacoes: "gravações" },
  tamanhos: { html: "letras de HTML", bytes: "bytes" },
  // O que a bancada troca por uma função vazia e, por isso, não é medido
  trocados: ["initTypingRiseMirrors", "animateCardOpening", "closeCardWindow", "checkCardLink", "renderRichText", "KanbanFiles.mount"],
  naoMede: ["o desenho na tela", "as animações", "o custo das regras de estilo", "o arraste do cartão"],
  naoSeAplica: { salvar: "gravar é só entregar o quadro ao banco: contamos as gravações de cada ação" }
};

// Números sorteados com semente fixa: o mesmo volume é sempre o mesmo quadro
const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PALAVRAS = "revisar capítulo prova relatório medir circuito bancada artigo método dados gráfico entrega grupo leitura resumo cálculo motor sensor ensaio tabela".split(" ");
const CORES = ["rose", "indigo", "amber", "emerald", "#7c3aed", "#0ea5e9"];

function montar(n, itens) {
  const rnd = sorteio(), um = (lista) => lista[Math.floor(rnd() * lista.length)], frase = (k) => Array.from({ length: k }, () => um(PALAVRAS)).join(" ");
  const lists = Array.from({ length: Math.min(12, Math.max(4, Math.round(n / 25))) }, (_, i) => ({ id: `l${i}`, title: `Lista ${i + 1}` }));
  const labels = CORES.map((color, i) => ({ id: `e${i}`, name: `${PALAVRAS[i]} ${i + 1}`, color }));
  const checklist = (k) => Array.from({ length: k }, (_, i) => ({ id: `i${i}`, text: frase(5), done: i % 3 === 0 }));
  const cards = Array.from({ length: n }, (_, i) => ({
    id: `c${i}`, listId: lists[i % lists.length].id, order: Math.floor(i / lists.length), title: frase(4), description: rnd() < 0.6 ? frase(30) : "",
    labelIds: labels.filter(() => rnd() < 0.25).map((l) => l.id), priority: um(["none", "none", "low", "medium", "high"]), dueDate: rnd() < 0.4 ? `2026-03-${10 + Math.floor(rnd() * 20)}` : "",
    coverColor: rnd() < 0.2 ? um(CORES) : "", checklist: i === 0 && itens ? checklist(itens) : rnd() < 0.3 ? checklist(4) : [], createdAt: "2026-03-01T12:00:00.000Z"
  }));
  // Um cartão em cada dez fica agrupado dentro do primeiro da lista dele
  cards.forEach((c, i) => { if (i >= lists.length * 2 && i % 10 === 9) c.parentId = `c${i % lists.length}`; });
  return { labels, lists, cards, listGroups: [], archived: [] };
}

export function preparar(volume, n) {
  const registro = montar(volume === "cartoes" ? n : 20, volume === "checklist" ? n : 0), q = abrirQuadro({ registro, desenho: true });
  const m = { ...q, registro, n, set contando(v) { q.contas.contando = v; } };
  q.ctx.KanbanFiles.mount = () => {}; // a janela de arquivos, que a bancada não tem
  m.board.renderWorkspace();
  m.guardado = m.board.kanban;
  m.ordem = m.guardado.cards.map((c) => [c, { ...c }]);
  return m;
}

// Ao contar, o relógio anda até a gravação que a ação deixou marcada
export function contas(m) {
  if (m.contas.contando) m.esperar(1000);
  return { ...m.contas };
}

// Abrir e fechar como o app faz: a aba, um cartão, e a saída do projeto
export async function ciclo(m) {
  await m.board.renderWorkspace();
  m.board.openCardModal("c0");
  m.board.closeCardWindow();
  m.board.editingCardId = null;
  m.esperar(1000);
  await m.board.leaveProject();
}
export const sobras = (m) => m.ligados();

// O quadro como era antes da ação: os mesmos cartões, com lugar, grupo e lista de volta
function desfazer(m) {
  const k = m.board.kanban;
  k.cards = m.ordem.map(([c, antes]) => Object.assign(c, antes));
  m.board._deletions = [];
  m.board.editingCardId = null;
}
const html = (m, id = "kanban-board-scroll") => m.campo(id).innerHTML;
const abrir = (m) => m.board.openCardModal("c0");

export const acoes = [
  {
    id: "abrir-quadro", nome: "Abrir o Quadro", grupo: "abrir", volume: "cartoes", tipo: "abrir", contar: ["cartoes", "html"],
    fazer: (m) => m.board.renderWorkspace(),
    conferir: (m) => assert.equal(html(m, "main-content").split("<article").length - 1, m.n)
  },
  {
    id: "carregar-quadro", nome: "Ler um quadro guardado", grupo: "carregar", volume: "cartoes", tipo: "abrir",
    fazer(m) { m.lido = m.board.normalizeRecord(m.registro, "global"); },
    conferir: (m) => assert.equal(m.lido.cards.length, m.n)
  },
  {
    id: "mover-cartao", nome: "Mover um cartão para outra lista", grupo: "acoes", volume: "cartoes", tipo: "clique", contar: ["cartoes", "html", "gravacoes"],
    fazer(m) { m.board.moveCardToPosition("c5", "l2", 1); m.board.scheduleSave(); m.board.renderBoardColumns(); }, // como ao soltar o cartão
    voltar: desfazer,
    conferir: (m) => assert.equal(m.board.getListCards("l2")[1].id, "c5")
  },
  {
    id: "criar-cartao", nome: "Criar um cartão", grupo: "acoes", volume: "cartoes", tipo: "clique", contar: ["cartoes", "html", "gravacoes"],
    antes(m) { m.campo("kanban-new-card-title-l1").value = "Cartão novo"; },
    fazer: (m) => m.board.submitNewCard("l1"),
    voltar: desfazer,
    conferir: (m) => assert.equal(m.board.kanban.cards.length, m.n + 1)
  },
  {
    id: "buscar", nome: "Digitar na busca", grupo: "acoes", volume: "cartoes", tipo: "clique", contar: ["cartoes"],
    fazer: (m) => m.board.setSearch("circuito"),
    voltar(m) { m.board.searchQuery = ""; },
    conferir: (m) => assert.match(html(m), /circuito/)
  },
  {
    id: "filtrar-etiqueta", nome: "Filtrar por etiqueta", grupo: "acoes", volume: "cartoes", tipo: "clique", contar: ["cartoes"],
    fazer: (m) => m.board.setLabelFilter("e2"),
    voltar(m) { m.board.filterLabelId = "all"; },
    conferir: (m) => assert.ok(html(m).split("<article").length - 1 < m.n)
  },
  {
    id: "desfazer-exclusao", nome: "Desfazer a exclusão de um cartão", grupo: "acoes", volume: "cartoes", tipo: "clique", contar: ["cartoes", "gravacoes"],
    antes(m) { m.board.rememberDeletion({ cardIds: ["c5"] }); m.board.removeCards(new Set(["c5"])); },
    fazer: (m) => m.board.undoDeletion(),
    voltar: desfazer,
    conferir: (m) => assert.ok(m.board.kanban.cards.some((c) => c.id === "c5"))
  },
  {
    id: "tamanho-quadro", nome: "Tamanho do quadro gravado", grupo: "tamanho", volume: "cartoes",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify(m.guardado)) })
  },
  {
    id: "abrir-cartao", nome: "Abrir um cartão com checklist", grupo: "abrir", volume: "checklist", tipo: "clique", contar: ["html", "efeitos"],
    fazer: abrir,
    voltar: desfazer,
    conferir: (m) => assert.equal(html(m, "kanban-card-chk-list").split("kb-chk-row").length - 1, m.n)
  },
  {
    id: "marcar-item", nome: "Marcar um item da checklist", grupo: "acoes", volume: "checklist", tipo: "clique", contar: ["html"],
    antes: (m, i) => { if (i < 2) abrir(m); },
    fazer: (m) => m.board.toggleChecklistItem(1),
    conferir: (m) => assert.equal(m.board.modalChecklist[1].done, true)
  },
  {
    id: "criar-item", nome: "Acrescentar um item à checklist", grupo: "acoes", volume: "checklist", tipo: "clique", contar: ["html", "efeitos"],
    antes(m, i) { if (i < 2) abrir(m); m.campo("kanban-card-chk-input").value = "Item novo"; },
    fazer: (m) => m.board.addChecklistItem(),
    voltar(m) { m.board.modalChecklist.length = m.n; },
    conferir: (m) => assert.equal(m.board.modalChecklist.length, m.n + 1)
  },
  {
    id: "salvar-cartao", nome: "Salvar o cartão aberto", grupo: "acoes", volume: "checklist", tipo: "clique", contar: ["cartoes", "gravacoes"],
    antes: abrir,
    fazer: (m) => m.board.saveCardModal(),
    voltar: desfazer,
    conferir: (m) => assert.equal(m.board.editingCardId, null)
  }
];
