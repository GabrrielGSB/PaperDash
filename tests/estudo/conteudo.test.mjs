// Glossário, Cofre Técnico e flashcards: criar, editar, arquivar, agrupar, avaliar e excluir, na tela e no banco.
//   node tests/estudo/conteudo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirEstudo, papel } from "./mesa.mjs";

/* ---------- Glossário ---------- */

test("termo: criar, editar e excluir mudam só ele, na lista e no banco", async () => {
  const a = await abrirEstudo();
  a.aba("glossario");
  await a.clicar("openGlossaryEditModal(null)");
  a.preencher({ "glossary-edit-term": " rede ", "glossary-edit-meaning": "malha", "glossary-edit-first-seen": "s2" });
  await a.ctx.saveGlossaryEdit();
  let lista = (await a.guardado()).glossary;
  assert.deepEqual({ ...lista[2], id: "" }, { id: "", kind: "concept", term: "rede", display: "rede", meaning: "malha", first_seen: "s2" });
  assert.ok(a.el("main-content").innerHTML.includes("malha"));
  await a.clicar(`openGlossaryEditModal('g1')`);
  assert.deepEqual([a.el("glossary-edit-term").value, a.el("glossary-edit-meaning").value], ["gato", "bicho"]);
  a.preencher({ "glossary-edit-meaning": "felino" });
  await a.ctx.saveGlossaryEdit();
  await a.ctx.executeDeleteGlossaryItem(lista[2].id);
  lista = (await a.guardado()).glossary;
  assert.deepEqual(lista, [{ id: "g1", kind: "concept", term: "gato", display: "Gato", meaning: "felino" }, papel().glossary[1]]);
});

test("termo ou significado vazio não é salvo", async () => {
  const a = await abrirEstudo();
  for (const campos of [{ "glossary-edit-term": " ", "glossary-edit-meaning": "x" }, { "glossary-edit-term": "x", "glossary-edit-meaning": "" }]) {
    a.ctx.openGlossaryEditModal(null);
    a.preencher(campos);
    await a.ctx.saveGlossaryEdit();
    assert.equal(a.avisos.at(-1)[1], "error");
  }
  assert.equal((await a.guardado()).glossary.length, 2);
});

test("arquivar tira da lista e o arquivo o mostra; ao restaurar o último, volta à lista normal", async () => {
  const a = await abrirEstudo(), tem = () => a.el("glossary-results").innerHTML.includes("bicho");
  a.aba("glossario");
  await a.clicar("toggleGlossaryArchive('g1')");
  assert.equal(tem(), false);
  assert.deepEqual((await a.estado()).archived_glossary, { g1: true });
  await a.clicar("toggleGlossaryArchivedView()");
  assert.equal(tem(), true);
  await a.clicar("toggleGlossaryArchive('g1')");
  assert.deepEqual([a.APP.glossaryShowArchived, tem()], [false, true]);
});

test("buscar e filtrar por tipo somam", async () => {
  const a = await abrirEstudo(), achados = (busca, tipo) => { Object.assign(a.APP, { glossarySearch: busca, glossaryKind: tipo }); a.aba("glossario"); const h = a.el("glossary-results").innerHTML; return ["bicho", "taxa"].filter((t) => h.includes(t)); };
  assert.deepEqual([achados("", "all"), achados("TAXA", "all"), achados("", "concept"), achados("taxa", "concept")], [["bicho", "taxa"], ["taxa"], ["bicho"], []]);
});

test("grupos: criar com termos, filtrar, tirar um termo e excluir sem apagar os termos", async () => {
  const a = await abrirEstudo();
  a.ctx.openGlossaryGroupModal();
  a.ctx.toggleGlossaryGroupModalItem("g1", true);
  a.preencher({ "glossary-group-name-input": "Animais" });
  await a.ctx.saveGlossaryGroupModal();
  const [grupo] = (await a.estado()).glossary_groups;
  assert.equal(grupo.name, "Animais");
  const h = a.aba("glossario");
  assert.ok(h.includes("bicho") && !h.includes("taxa"), "o grupo novo já filtra");
  await a.ctx.toggleGlossaryItemGroup("g1", grupo.id);
  assert.deepEqual((await a.estado()).glossary_item_groups, {});
  await a.ctx.toggleGlossaryItemGroup("g1", grupo.id);
  a.ctx.openGlossaryGroupModal(grupo.id);
  await a.ctx.deleteEditingGlossaryGroup();
  assert.deepEqual([(await a.estado()).glossary_groups, (await a.estado()).glossary_item_groups, a.APP.glossaryGroup, (await a.guardado()).glossary.length], [[], {}, "all", 2]);
});

test("termos viram ligação no texto: o maior primeiro, com & e sem partir palavras nem fórmulas", async () => {
  const termo = (id, term, kind = "concept") => ({ id, term, kind, meaning: "m" });
  const { ctx } = await abrirEstudo({ papers: [papel({ glossary: [termo("a", "rede"), termo("b", "rede neural"), termo("c", "R&D", "acronym"), termo("d", "amp"), termo("e", "x", "symbol")] })] });
  const ver = (t) => ctx.renderRichText(t).replace(/<span class="glossary[^>]*>(.*?)<\/span>/g, "[$1]");
  assert.equal(ver("a rede neural, a rede e as redes"), "a [rede neural], a [rede] e as redes");
  assert.equal(ver("R&D e A&B <b>"), "[R&amp;D] e A&amp;B &lt;b&gt;");
  assert.ok(!ver("$rede$").includes("[rede]"));
  assert.match(ctx.renderRichText("custa R$ 5 e R$ 10"), /^custa R\$ 5 e R\$ 10$/);
});

/* ---------- Cofre ---------- */

test("item do Cofre: criar com prova, editar e excluir", async () => {
  const a = await abrirEstudo();
  a.ctx.openVaultEditModal(null);
  a.ctx.addVaultEditProofStep();
  a.ctx.addVaultEditProofStep();
  Object.assign(a.APP.vaultEditProofSteps[1], { title: "passo", latex: "x" });
  a.ctx.toggleVaultEditGlossary("g1");
  a.preencher({ "vault-edit-kind": "theorem", "vault-edit-label": "Teorema", "vault-edit-section": "s2", "vault-edit-has-proof": true, "vault-edit-proof-assumptions": "h1\n\n h2 ", "vault-edit-proof-conclusion": "fim" });
  await a.ctx.saveVaultEdit();
  const { id, ...item } = (await a.guardado()).technical_vault[1];
  assert.match(id, /^thm_/);
  assert.deepEqual(item, { kind: "theorem", label: "Teorema", section_ref: "s2", intuition: "", formal_notes: "", related_glossary_ids: ["g1"], proof: { assumptions: ["h1", "h2"], steps: [{ step_number: 1, title: "passo", latex: "x" }], conclusion: "fim" } });
  const h = a.aba("cofre");
  assert.ok(h.includes("Teorema") && h.includes("Ver Prova (1)"));
  await a.ctx.executeDeleteVaultItem(id);
  assert.deepEqual((await a.guardado()).technical_vault, papel().technical_vault);
});

test("mudar só o título guarda o resto: partes da prova que a janela não mostra e um tipo de fora", async () => {
  const proof = { title: "t", assumptions: ["h"], steps: [{ step_number: 1, title: "a", nota: "minha" }], qed: "x" }, item = { ...papel().technical_vault[0], kind: "lemma", proof };
  const a = await abrirEstudo({ papers: [papel({ technical_vault: [item] })] });
  a.ctx.openVaultEditModal("v1");
  a.preencher({ "vault-edit-label": "Novo" });
  await a.ctx.saveVaultEdit();
  assert.deepEqual((await a.guardado()).technical_vault[0], { ...item, label: "Novo", intuition: "", formal_notes: "" });
  a.ctx.openVaultEditModal("v1");
  a.preencher({ "vault-edit-has-proof": false });
  await a.ctx.saveVaultEdit();
  assert.equal((await a.guardado()).technical_vault[0].proof, undefined, "desmarcar a prova a tira");
});

test("ligações para o Cofre e as dúvidas de uma seção filtram; ir a um item o destaca e rola até ele", async () => {
  const a = await abrirEstudo({ papers: [papel({ technical_vault: [...papel().technical_vault, { id: "v2", kind: "equation", label: "Outra", section_ref: "s2" }] })] });
  a.ctx.jumpToVaultBySection("s2");
  let h = a.el("main-content").innerHTML;
  assert.ok(h.includes(">Outra<") && !h.includes(">Energia<"));
  a.ctx.jumpToVaultItem("v1");
  const cartao = a.html.querySelector('[data-vault-card="v1"]');
  let rolou = 0;
  cartao.scrollIntoView = () => { rolou++; };
  await a.esperar(400);
  assert.ok(cartao.className.includes("border-brand-500") && !a.html.querySelector('[data-vault-card="v2"]').className.includes("border-brand-500"));
  assert.equal(rolou, 1);
  a.ctx.jumpToQaBySection("s2");
  h = a.el("main-content").innerHTML;
  assert.ok(h.includes("Nenhuma dúvida registrada"));
});

/* ---------- flashcards ---------- */

test("revelar, avaliar e contar: a barra, as revisões e o filtro acompanham", async () => {
  const a = await abrirEstudo(), dominio = () => /(\d+)% \((\d)\/(\d)\)/.exec(a.el("main-content").innerHTML)[0];
  let h = a.aba("estudo-ativo");
  assert.ok(h.includes("Q1") && !h.includes("A1"), "a resposta começa escondida");
  await a.clicar("APP.fcRevealed['f1']=true");
  h = a.el("main-content").innerHTML;
  assert.ok(h.includes("A1") && !h.includes("A2"));
  await a.clicar("rateFlashcard('f1', 'dominei')");
  assert.equal(dominio(), "50% (1/2)");
  assert.ok(!a.el("main-content").innerHTML.includes("A1"), "avaliado, esconde de novo");
  await a.ctx.rateFlashcard("f1", "quase");
  const { rating, reviews } = (await a.estado()).flashcard_progress.f1;
  assert.deepEqual([rating, reviews, dominio()], ["quase", 2, "0% (0/2)"]);
  for (const [filtro, quer] of [[{ fcStatus: "quase" }, ["Q1"]], [{ fcStatus: "novo" }, ["Q2"]], [{ fcLevel: "critica" }, ["Q2"]], [{ fcLevel: "conceito", fcStatus: "novo" }, []]]) {
    Object.assign(a.APP, { fcLevel: "all", fcStatus: "all" }, filtro);
    h = a.aba("estudo-ativo");
    assert.deepEqual(["Q1", "Q2"].filter((q) => h.includes(q)), quer, JSON.stringify(filtro));
  }
});

test("flashcard: criar, editar, arquivar e excluir com o progresso dele, sem tocar nos outros", async () => {
  const a = await abrirEstudo();
  a.ctx.openFlashcardEditModal(null);
  a.preencher({ "flashcard-edit-question": "nova", "flashcard-edit-answer": "r", "flashcard-edit-level": "aplicacao", "flashcard-edit-section": "s1" });
  await a.ctx.saveFlashcardEdit();
  const [, , { id, ...novo }] = (await a.guardado()).flashcards;
  assert.deepEqual(novo, { level: "aplicacao", section_ref: "s1", question: "nova", answer: "r" });
  a.ctx.openFlashcardEditModal("f1");
  a.preencher({ "flashcard-edit-answer": "A1b" });
  await a.ctx.saveFlashcardEdit();
  await a.ctx.rateFlashcard(id, "errei");
  await a.ctx.toggleFlashcardArchive(id);
  assert.match(a.aba("estudo-ativo"), /Flashcards \(2\)/);
  await a.ctx.executeDeleteFlashcard(id);
  assert.deepEqual((await a.guardado()).flashcards, [{ ...papel().flashcards[0], answer: "A1b" }, papel().flashcards[1]]);
  const e = await a.estado();
  assert.deepEqual([e.flashcard_progress, e.archived_flashcards, a.APP.fcShowArchived], [{}, {}, false]);
  a.ctx.openFlashcardEditModal(null);
  await a.ctx.saveFlashcardEdit();
  assert.equal((await a.guardado()).flashcards.length, 2, "vazio não entra");
});

test("as dúvidas aparecem com a seção e o item, e a busca olha pergunta e resposta", async () => {
  const a = await abrirEstudo({ papers: [papel({ qa_log: [{ id: "q1", question: "por quê", answer: "porque sim", section_ref: "s1", vault_ref: "v1" }, { id: "q2", question: "como", answer: "assim" }] })] });
  a.APP.activeStudySubtab = "qa";
  const h = a.aba("estudo-ativo");
  assert.ok(h.includes("por quê") && h.includes("jumpToVaultItem('v1')") && h.includes("jumpToSection('s1')"));
  a.APP.qaSearch = "PORQUE";
  a.ctx.updateQaList();
  assert.deepEqual(["por quê", "como"].filter((t) => a.el("qa-results").innerHTML.includes(`>${t}<`)), ["por quê"]);
});
