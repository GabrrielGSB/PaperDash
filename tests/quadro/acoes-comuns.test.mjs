// O dia a dia do Quadro: criar e renomear, arrastar e agrupar com o mouse, buscar, filtrar, prazos e o que o cartão mostra.
//   node tests/quadro/acoes-comuns.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirQuadro, plain } from "./mesa.mjs";

/* ---------- criar e renomear ---------- */

test("criar uma lista: entra no fim, sem espaços nas pontas; sem nome, só avisa", () => {
  const { board, campo, avisos, listas } = abrirQuadro("a:");
  board.addingListOpen = true;
  campo("kanban-new-list-input").value = "  ";
  board.onNewListKeyDown({ key: "Enter", preventDefault() {} });
  assert.deepEqual([listas(), avisos.at(-1)[1], board.addingListOpen], [["a"], "error", true]);
  campo("kanban-new-list-input").value = " Nova ";
  board.onNewListKeyDown({ key: "Enter", preventDefault() {} });
  assert.deepEqual([listas(), board.addingListOpen], [["a", "Nova"], false]);
  assert.notEqual(board.kanban.lists[1].id, "a");
});

test("renomear uma lista com Enter ou saindo do campo; Esc e nome vazio deixam como estava", () => {
  const { board, listas } = abrirQuadro("a:", "b:");
  const renomear = (como, value) => { board.beginEditListTitle("a"); if (como === "sair") board.commitListTitle("a", value); else board.onListTitleKeyDown({ key: como, target: { value }, preventDefault() {} }, "a"); };
  renomear("Enter", " Um ");
  assert.deepEqual(listas(), ["Um", "b"]);
  renomear("sair", "Dois");
  assert.deepEqual(listas(), ["Dois", "b"]);
  renomear("Escape", "Três");
  board.commitListTitle("a", "Três"); // o campo perde o foco ao sumir
  renomear("Enter", "   ");
  assert.deepEqual(listas(), ["Dois", "b"]);
  assert.equal(board.editingListTitleId, null);
});

test("criar um cartão: Enter cria e deixa a caixa aberta, Shift+Enter não cria, Esc desiste", () => {
  const { board, campo, mostrar, avisos } = abrirQuadro("a: x", "b:");
  const tecla = (key, value, extra) => { board.addingCardListId = "a"; campo("kanban-new-card-title-a").value = value; board.onNewCardKeyDown({ key, preventDefault() {}, ...extra }, "a"); };
  tecla("Enter", " novo ");
  const novo = board.getListCards("a", false)[1];
  assert.deepEqual([novo.title, novo.priority, novo.dueDate, plain(novo.labelIds), plain(novo.checklist), board.addingCardListId], ["novo", "none", "", [], [], "a"]);
  tecla("Enter", "quebra", { shiftKey: true });
  tecla("Enter", "   ");
  assert.equal(avisos.at(-1)[1], "error");
  tecla("Escape", "desisti");
  assert.equal(board.addingCardListId, null);
  assert.equal(mostrar(), `a: x ${novo.id} | b:`);
});

test("gerar cartões das seções segue a ordem do artigo e não repete", () => {
  const { board, ctx } = abrirQuadro();
  ctx.APP.currentPaper = { sections: [{ id: "s2", title: "Método", order: 2 }, { id: "s1", title: "Introdução", order: 1, summary: "resumo" }] };
  board.generateCardsFromSections();
  ctx.APP.currentPaper.sections.push({ id: "s3", title: "Fim", order: 3 });
  board.generateCardsFromSections();
  assert.equal(board.kanban.lists.length, 1, "sem listas, cria a primeira");
  const cards = board.getListCards(board.kanban.lists[0].id, false);
  assert.deepEqual(cards.map((c) => [c.title, c.paperRef.id]), [["Introdução", "s1"], ["Método", "s2"], ["Fim", "s3"]]);
  assert.equal(cards[0].description, "resumo");
});

/* ---------- arrastar com o mouse ---------- */

test("arrastar leva o cartão para cada lugar possível, na mesma lista ou em outra", () => {
  const inicio = { a: ["x", "y", "z"], b: ["w"], c: [] };
  for (const id of ["x", "y", "z", "w"]) for (const lista of ["a", "b", "c"]) for (const antes of [...inicio[lista].filter((c) => c !== id), null]) {
    const q = abrirQuadro("a: x y z", "b: w", "c:"), esperado = Object.fromEntries(Object.entries(inicio).map(([l, cards]) => [l, cards.filter((c) => c !== id)]));
    esperado[lista].splice(antes ? esperado[lista].indexOf(antes) : esperado[lista].length, 0, id);
    q.arrastar(id, ...(antes ? q.antesDe(antes) : q.noFim(lista)));
    const texto = Object.entries(esperado).map(([l, cards]) => `${l}:${cards.map((c) => ` ${c}`).join("")}`).join(" | ");
    assert.equal(q.mostrar(), texto, `${id} em ${lista}, antes de ${antes}`);
    assert.equal(q.board._dragState, null);
  }
});

test("um tremor da mão não arrasta, e o gesto interrompido deixa tudo no lugar", () => {
  const q = abrirQuadro("a: x y", "b:");
  assert.equal(q.arrastar("x", ...q.noFim("b"), { passo: 4 }), false);
  assert.equal(q.mostrar(), "a: x y | b:");
  assert.equal(q.arrastar("x", ...q.noFim("b"), { fim: "pointercancel" }), true);
  assert.equal(q.mostrar(), "a: x y | b:");
});

test("com a busca ligada, os cartões não se arrastam: a posição na tela não é a real", () => {
  const q = abrirQuadro("a: x y", "b:");
  q.board.searchQuery = "x";
  assert.equal(q.arrastar("x", ...q.noFim("b")), false);
  assert.equal(q.mostrar(), "a: x y | b:");
});

test("soltar no meio de outro cartão agrupa, no lugar do alvo; sobre um grupo, entra no fim dele", () => {
  const casos = [["a: x y z", "x", "y", "a: x(y) z"], ["a: x y z", "x", "z", "a: y x(z)"], ["a: x y z", "z", "x", "a: z(x) y"], ["a: x | b: w k", "x", "w", "a: | b: x(w) k"], ["a: x p(f g)", "x", "p", "a: p(f g x)"], ["a: p(f g) | b: w", "p", "w", "a: | b: p(f g w)"]];
  for (const [quadro, id, alvo, esperado] of casos) {
    const q = abrirQuadro(...quadro.split(" | "));
    q.arrastar(id, ...q.sobre(alvo));
    assert.equal(q.mostrar(), esperado, `${quadro}: ${id} sobre ${alvo}`);
  }
});

test("arrastar o cartão principal leva os agrupados junto", () => {
  const q = abrirQuadro("a: p(f g) x", "b: w");
  q.arrastar("p", ...q.antesDe("w"));
  assert.equal(q.mostrar(), "a: x | b: p(f g) w");
  assert.ok(["f", "g"].every((id) => q.cartao(id).listId === "b"));
});

test("em qualquer sequência de mudanças, nenhum cartão some, se repete ou perde o lugar", () => {
  let seed = 7;
  const sorteio = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let vez = 0; vez < 60; vez++) {
    const { board, cartao } = abrirMemo(), ids = board.kanban.cards.map((c) => c.id), todos = [...ids].sort().join(), passos = [];
    for (let i = 0; i < 25; i++) {
      const a = ids[sorteio(ids.length)], b = ids[sorteio(ids.length)], lista = ["a", "b", "c"][sorteio(3)], acao = ["agrupar", "mover", "tirar", "arquivar"][sorteio(4)];
      passos.push(`${acao} ${a} ${b} ${lista}`);
      if (acao === "agrupar") board.groupCards(a, b);
      else if (acao === "mover") board.moveCardToPosition(a, lista, sorteio(5));
      else if (acao === "tirar") board.takeCardOut(a);
      else { board.archiveLists([lista]); board.restoreLists([lista]); }
      const onde = passos.join("; "), listas = board.kanban.lists.map((l) => board.getListCards(l.id, false));
      assert.equal(listas.flat().flatMap((c) => [c.id, ...board.getGroupChildren(c.id).map((k) => k.id)]).sort().join(), todos, onde);
      for (const cards of listas) assert.equal(new Set(cards.map((c) => c.order)).size, cards.length, `posição repetida: ${onde}`);
      for (const c of board.kanban.cards) if (c.parentId) assert.ok(cartao(c.parentId).listId === c.listId && !cartao(c.parentId).parentId, `agrupado solto: ${onde}`);
    }
  }
});
// O mesmo quadro de novo, sem recarregar os arquivos a cada vez
let memo;
function abrirMemo() {
  memo ||= (() => { const q = abrirQuadro("a: a1 a2(a3 a4) a5", "b: b1 b2(b3)", "c:"); return { q, inicio: JSON.stringify(q.board.kanban) }; })();
  memo.q.board.kanban = memo.q.board.normalizeRecord(JSON.parse(memo.inicio), "global");
  return memo.q;
}

/* ---------- buscar e filtrar ---------- */

test("a busca olha título, descrição e etiqueta, sem ligar para maiúsculas, e acha dentro dos grupos", () => {
  const { board, cartao } = abrirQuadro("a: x y z", "b: p(f)");
  cartao("x").title = "Cálculo";
  cartao("y").description = "Integral dupla";
  cartao("z").labelIds = ["e2"];
  cartao("f").title = "dentro";
  const achados = (texto) => { board.setSearch(texto); return ["a", "b"].flatMap((l) => board.getListCards(l).map((c) => c.id)).join(" "); };
  assert.equal(achados("CÁLC"), "x");
  assert.equal(achados("integral"), "y");
  assert.equal(achados("prova"), "z");
  assert.equal(achados("dentro"), "p");
  assert.equal(achados("nada disso"), "");
  assert.equal(achados("  "), "x y z p");
});

test("os filtros do topo, por prioridade e etiqueta, somam entre si, e Limpar mostra tudo", () => {
  const { board, cartao } = abrirQuadro("a: x y z");
  Object.assign(cartao("x"), { priority: "high", labelIds: ["e1"] });
  Object.assign(cartao("y"), { priority: "high" });
  Object.assign(cartao("z"), { labelIds: ["e1"] });
  const visiveis = () => board.getListCards("a").map((c) => c.id).join(" ");
  board.setPriorityFilter("high");
  assert.equal(visiveis(), "x y");
  board.setLabelFilter("e1");
  assert.equal(visiveis(), "x");
  board.setPriorityFilter("all");
  assert.equal(visiveis(), "x z");
  board.setSearch("z");
  assert.equal(visiveis(), "z");
  board.clearFilters();
  assert.equal(visiveis(), "x y z");
  assert.equal(board.hasActiveFilter(), false);
});

/* ---------- o que aparece ---------- */

test("prazos: vencido, hoje e depois, também na virada do ano", () => {
  const { board } = abrirQuadro("a:");
  const prazo = (dia) => { const p = board.getDueBadgeInfo(dia); return p && [p.status, p.text]; };
  assert.deepEqual(["2026-03-09", "2026-03-10", "2026-03-11", "2025-12-31", "2027-01-01"].map(prazo), [["overdue", "09/03"], ["soon", "Hoje"], ["normal", "11/03"], ["overdue", "31/12"], ["normal", "01/01"]]);
  assert.equal(prazo(""), null);
  assert.deepEqual([0, 1, 7, 22].map((n) => board.addDaysYmd(n)), ["2026-03-10", "2026-03-11", "2026-03-17", "2026-04-01"]);
});

test("o cartão mostra o que tem, e nada do que não tem", () => {
  const { board, cartao } = abrirQuadro("a: x y");
  Object.assign(cartao("x"), { title: "Título", description: "d", priority: "high", dueDate: "2026-03-09", labelIds: ["e1", "sumiu"], coverColor: "#112233", checklist: [{ id: "1", text: "a", done: true }, { id: "2", text: "b", done: false }] });
  const cheio = board.buildCardHTML(cartao("x")), vazio = board.buildCardHTML(cartao("y"));
  for (const parte of [/Título/, /Alta/, /kanban-due-overdue/, />09\/03</, />Lab</, />1\/2</, /Possui descrição/, /background-color:#112233/]) {
    assert.match(cheio, parte);
    assert.doesNotMatch(vazio, parte);
  }
  assert.doesNotMatch(cheio + vazio, /undefined|NaN|\[object/);
});

test("o contador da lista diz quantos há e, filtrando, quantos aparecem", () => {
  const { board, cartao } = abrirQuadro("a: x p(f)", "b:");
  cartao("f").priority = "high";
  const contadores = () => [...board.buildColumnsHTML().matchAll(/kanban-list-count"[^>]*>\s*([\d/]+)\s*</g)].map((m) => m[1]);
  assert.deepEqual(contadores(), ["3", "0"]);
  board.setPriorityFilter("high");
  assert.deepEqual(contadores(), ["1/3", "0/0"]);
});

test("nomes com código aparecem como texto", () => {
  const { board, cartao } = abrirQuadro("a: x p(f)"), mal = '<img src=x onerror="alert(1)">';
  board.kanban.lists[0].title = mal;
  board.kanban.labels[0].name = mal;
  for (const id of ["x", "p", "f"]) Object.assign(cartao(id), { title: mal, labelIds: ["e1"] });
  assert.doesNotMatch(board.buildColumnsHTML(), /<img src=x/);
});
