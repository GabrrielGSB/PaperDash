// O que vale para todas as abas: abrir, Visão Geral e mapas, trocar de documento, falha ao gravar, código de fora e o cronômetro.
//   node tests/estudo/abas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { ABAS, abrirEstudo, papel, plain } from "./mesa.mjs";

test("todas as abas mostram o conteúdo do documento, sem texto quebrado", async () => {
  const a = await abrirEstudo(), quer = { "visao-geral": ["resumo", "c1"], secoes: ["O gato subiu", "k2"], glossario: ["bicho", "taxa"], cofre: ["Energia"], criticas: ["Avaliação Crítica"], "estudo-ativo": ["Q1", "Q2"] };
  for (const aba of ABAS) {
    const h = a.aba(aba);
    for (const texto of quer[aba]) assert.ok(h.includes(texto), `${aba}: ${texto}`);
    assert.doesNotMatch(h.replace(/ on\w+="[^"]*"/g, ""), /undefined|\[object|NaN/, aba);
  }
});

/* ---------- Visão Geral ---------- */

test("editar um campo: salva, cancela, e trocar de campo guarda o que estava aberto", async () => {
  const a = await abrirEstudo(), escrever = (t) => { a.preencher({ "overview-field-editor": t }); a.ctx.onOverviewFieldInput(a.el("overview-field-editor")); }, campo = async (id) => (await a.guardado()).overview[id];
  a.aba("visao-geral");
  await a.ctx.startOverviewEdit("tldr");
  escrever("outro");
  a.ctx.renderActiveModule();
  assert.equal(a.el("overview-field-editor").value, "outro", "redesenhar não perde o rascunho");
  await a.ctx.startOverviewEdit("contributions");
  assert.equal(await campo("tldr"), "outro");
  escrever("um\n\n dois ");
  await a.ctx.saveOverviewEdit();
  assert.deepEqual(await campo("contributions"), ["um", "dois"]);
  await a.ctx.startOverviewEdit("problem");
  escrever("jogar fora");
  a.ctx.cancelOverviewEdit();
  assert.equal(await campo("problem"), "");
});

test("mapa em edição sobrevive a outro campo aberto; cancelar descarta e salvar grava", async () => {
  const a = await abrirEstudo(), mapa = () => a.el("overview-mermaid-editor-argument"), escrever = (t) => { mapa().value = t; const { attrs } = mapa(); assert.match(attrs.get("oninput"), /onOverviewMermaidInput/); a.ctx.onOverviewMermaidInput("argument", mapa()); };
  a.aba("visao-geral");
  a.ctx.startOverviewMermaidEdit("argument");
  escrever("flowchart TD");
  await a.ctx.startOverviewEdit("tldr");
  assert.equal(mapa().value, "flowchart TD");
  a.ctx.cancelOverviewMermaidEdit();
  a.ctx.startOverviewMermaidEdit("argument");
  assert.equal(mapa().value, "");
  escrever("flowchart LR");
  await a.ctx.saveOverviewMermaidEdit("argument");
  assert.equal((await a.guardado()).overview.argument_map_mermaid, "flowchart LR");
});

test("a ordem dos cartões: mover, um guardado estragado e nenhum cartão perdido", async () => {
  const a = await abrirEstudo(), { ctx } = a, mover = (...x) => plain(ctx.moveOverviewCard([["a", "b"], ["c"]], ...x)), todos = plain(ctx.overviewLayout()).flat().sort();
  assert.deepEqual([mover("c", "a", "left"), mover("a", "c", "right"), mover("a", "c", "above"), mover("b", "c", "below"), mover("a", "a", "left"), mover("a", "nada", "left")],
    [[["c", "a", "b"]], [["b"], ["c", "a"]], [["b"], ["a"], ["c"]], [["a"], ["c"], ["b"]], [["a", "b"], ["c"]], [["a", "b"], ["c"]]]);
  for (const guardado of ["{", "5", '[["tldr","tldr"],["sumiu"],7]', "[]"]) {
    ctx.localStorage.setItem("paperdash-visao-geral-layout", guardado);
    assert.deepEqual(plain(ctx.overviewLayout()).flat().sort(), todos, guardado);
  }
});

test("ocultar um cartão o tira da página e o guarda na gaveta; mostrar traz de volta", async () => {
  const a = await abrirEstudo(), tem = () => !!a.html.querySelector('#overview-rows [data-card="problem"]');
  a.ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
  a.aba("visao-geral");
  a.ctx.hideOverviewCard("problem");
  assert.equal(tem(), false);
  assert.equal(a.html.querySelectorAll("#overview-tray button").length, 1);
  a.ctx.showOverviewCard("problem");
  assert.equal(tem(), true);
});

/* ---------- entre documentos ---------- */

test("trocar de documento zera filtros e buscas, e não mistura o conteúdo", async () => {
  const outro = papel({ paper_id: "p2", glossary: [{ id: "x", kind: "concept", term: "mar", meaning: "água" }], sections: [{ id: "z", title: "Z", summary: "z" }], technical_vault: [{ id: "v", kind: "theorem", label: "Meu", section_ref: "z" }], qa_log: [{ id: "q", question: "outra", answer: "x", section_ref: "z" }] });
  const a = await abrirEstudo({ papers: [papel(), outro] });
  a.ctx.jumpToVaultBySection("s1");
  a.ctx.jumpToQaBySection("s1");
  Object.assign(a.APP, { vaultKind: "equation", glossarySearch: "gato", glossaryKind: "symbol" });
  await a.ctx.loadPaperById("p2");
  assert.ok(a.aba("cofre").includes("Meu") && a.aba("glossario").includes("água") && a.aba("estudo-ativo").includes("outra"));
  a.ctx.openVaultEditModal(null);
  a.preencher({ "vault-edit-label": "novo" });
  await a.ctx.saveVaultEdit();
  assert.equal((await a.guardado("p2")).technical_vault[1].section_ref, undefined);
  assert.deepEqual(await a.guardado("p1"), papel());
});

test("falha ao gravar: avisa uma vez até dar certo, e nunca diz que conseguiu", async () => {
  const acoes = {
    "novo flashcard": async (a) => { a.ctx.openFlashcardEditModal(null); a.preencher({ "flashcard-edit-question": "q", "flashcard-edit-answer": "r" }); await a.ctx.saveFlashcardEdit(); }, "excluir flashcard": (a) => a.ctx.executeDeleteFlashcard("f1"), avaliar: (a) => a.ctx.rateFlashcard("f1", "dominei"), arquivar: (a) => a.ctx.toggleGlossaryArchive("g1"),
    "excluir termo": (a) => a.ctx.executeDeleteGlossaryItem("g1"), "excluir do Cofre": (a) => a.ctx.executeDeleteVaultItem("v1"), status: (a) => a.ctx.updateSectionStatus("s1", "understood"), seção: async (a) => { a.ctx.openSectionEditModal("s1"); await a.ctx.saveSectionEdit(); }, aprofundamento: async (a) => { a.ctx.openDeepDiveEditModal("s1"); a.preencher({ "dd-edit-title": "t" }); await a.ctx.saveDeepDiveEdit(); }
  };
  for (const [nome, acao] of Object.entries(acoes)) {
    const a = await abrirEstudo();
    a.aba("estudo-ativo");
    a.falhar();
    await acao(a);
    assert.deepEqual(a.avisos.map(([text, kind]) => [/Não foi possível gravar/.test(text), kind]), [[true, "error"]], nome);
  }
  const a = await abrirEstudo(), gravar = () => a.ctx.persistUserState(a.APP.currentUserState);
  a.falhar();
  assert.equal(await gravar(), false);
  await gravar();
  a.falhar(false);
  assert.equal(await gravar(), true);
  a.falhar();
  await gravar();
  assert.equal(a.avisos.length, 2);
});

test("documento de fora não executa código: nem pelo texto, nem pelo tipo, nem pelo identificador", async () => {
  const mau = '<img src="x" onerror="alert(1)">', id = "x');alert(1);('";
  const a = await abrirEstudo({ papers: [papel({ overview: { tldr: mau, contributions: [mau], argument_map_mermaid: mau }, glossary: [{ id, kind: mau, term: "Termo", display: mau, meaning: mau, first_seen: id }], technical_vault: [{ id, kind: mau, label: mau, section_ref: id, intuition: mau, related_glossary_ids: [id], proof: { steps: [{ title: mau }] } }], flashcards: [{ id, level: mau, question: "Termo", answer: mau }], sections: [{ id, title: mau, summary: "Termo", key_points: [mau], deep_dive: [{ id, title: mau, content: mau }, { id: `${id}2`, title: mau, content: "" }] }], qa_log: [{ id, question: mau, answer: mau, section_ref: id, vault_ref: id }] })],
    states: [{ paper_id: "p1", glossary_groups: [{ id, name: mau }], glossary_item_groups: { [id]: [id] }, archived_flashcards: {}, flashcard_progress: {} }] });
  let alertas = 0;
  a.ctx.alert = () => { alertas++; };
  a.ctx.scrollTo = () => {};
  a.APP.showMermaidCode = true;
  for (const aba of [...ABAS, "qa"]) {
    if (aba === "qa") a.APP.activeStudySubtab = "qa";
    a.aba(aba === "qa" ? "estudo-ativo" : aba);
    const main = a.el("main-content");
    assert.equal(main.querySelectorAll("img").length, 0, `${aba}: o texto entrou como HTML`);
    for (const botao of main.querySelectorAll("*")) for (const [nome, codigo] of botao.attrs) if (nome.startsWith("on") && codigo.includes("alert")) assert.ok(!/(^|[^\\])'\);alert/.test(codigo), `${aba}: ${codigo}`);
  }
  a.APP.activeStudySubtab = "flashcards";
  for (const [aba, alvo] of [["secoes", "toggleSectionOpen"], ["glossario", "openGlossaryEditModal('x"], ["cofre", "openVaultEditModal('x"], ["estudo-ativo", "openFlashcardEditModal('x"]]) { a.aba(aba); await a.clicar(alvo); }
  assert.equal(alertas, 0);
  assert.equal(a.APP.editingFlashcardId, id, "e o botão continua funcionando com esse identificador");
});

/* ---------- cronômetro ---------- */

test("o cronômetro conta, pausa, guarda no documento e troca de tempo com ele", async () => {
  const a = await abrirEstudo({ papers: [papel(), papel({ paper_id: "p2" })], states: [{ paper_id: "p2", stopwatch_seconds: 100 }] }), { ctx } = a, total = () => ctx.getStopwatchTotalSeconds();
  // app.mjs troca estas duas por vazias; aqui valem as do app
  const fs = await import("node:fs"), vm = await import("node:vm"), fonte = fs.readFileSync(new URL("../../js/componentes/cronometro.js", import.meta.url), "utf8");
  for (const nome of ["loadStopwatchFromCurrentContext", "syncStopwatchToUserState"]) vm.runInContext(new RegExp(`function ${nome}\\([\\s\\S]*?\\n\\}`).exec(fonte)[0], ctx);
  ctx.toggleStopwatch();
  await a.esperar(65000);
  assert.equal(total(), 65);
  assert.ok((await a.estado()).stopwatch_seconds >= 60, "grava enquanto conta");
  ctx.toggleStopwatch();
  await a.esperar(30000);
  assert.deepEqual([total(), (await a.estado()).stopwatch_seconds], [65, 65]);
  ctx.adjustStopwatchTime(1, "min", -1);
  assert.equal(total(), 5);
  ctx.adjustStopwatchTime(9, "min", -1);
  assert.equal(total(), 0, "não fica negativo");
  await ctx.loadPaperById("p2");
  assert.equal(total(), 100);
  assert.deepEqual([0, 59, 3600, 3725].map((s) => ctx.formatStopwatchTime(s)), ["00:00", "00:59", "1:00:00", "1:02:05"]);
});

test("o alarme conta para trás, toca no fim e não mexe no tempo de estudo", async () => {
  const a = await abrirEstudo(), { ctx } = a;
  ctx.toggleTimerMode();
  ctx.toggleTimer();
  assert.match(a.avisos.at(-1)[0], /Defina o tempo/);
  ctx.adjustStopwatchTime(1, "min", 1);
  ctx.toggleTimer();
  await a.esperar(30000);
  assert.equal(ctx.clockSeconds(), 30);
  assert.equal(a.el("timer-alert"), null);
  await a.esperar(31000);
  assert.ok(a.el("timer-alert"));
  assert.equal(ctx.clockSeconds(), 60, "pronto para repetir");
  ctx.dismissTimerAlert();
  assert.deepEqual([a.el("timer-alert"), ctx.getStopwatchTotalSeconds()], [null, 0]);
});
