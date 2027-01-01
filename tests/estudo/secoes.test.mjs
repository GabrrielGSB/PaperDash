// Trilha de Seções: status e progresso, editar, grifos que acompanham o texto e os aprofundamentos.
//   node tests/estudo/secoes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirEstudo, papel, plain } from "./mesa.mjs";

const comDives = (deep_dive) => papel({ sections: [{ ...papel().sections[0], deep_dive }, papel().sections[1]] });
const dive = (id, parentId) => ({ id, title: `T${id}`, content: `C${id}`, ...(parentId && { parentId }) });
const dives = async (a) => (await a.guardado()).sections[0].deep_dive;

test("mudar o status grava e move o progresso da Trilha e da Visão Geral", async () => {
  const a = await abrirEstudo();
  a.aba("secoes");
  await a.ctx.updateSectionStatus("s1", "understood");
  await a.ctx.updateSectionStatus("s2", "reading");
  assert.deepEqual((await a.estado()).section_status, { s1: "understood", s2: "reading" });
  assert.match(a.el("sections-progress-text").textContent, /\(1\/2\)/);
  assert.match(a.aba("visao-geral"), /1 de 2|\(1\/2\)/);
});

test("as seções seguem a ordem do documento, e recolher uma não mexe nas outras", async () => {
  const a = await abrirEstudo({ papers: [papel({ sections: [{ id: "b", title: "Segunda", order: 2, summary: "" }, { id: "a", title: "Primeira", order: 1, summary: "" }] })] });
  const h = a.aba("secoes"), aberta = (id) => a.el(`section-collapse-${id}`).getAttribute("data-open");
  assert.ok(h.indexOf("Primeira") < h.indexOf("Segunda"));
  await a.clicar("toggleSectionOpen('a')");
  assert.deepEqual([aberta("a"), aberta("b")], ["false", "true"]);
  a.ctx.toggleAllSections();
  assert.deepEqual([aberta("a"), aberta("b")], ["false", "false"]);
  a.ctx.toggleAllSections();
  assert.deepEqual([aberta("a"), aberta("b")], ["true", "true"]);
});

test("editar uma seção muda o texto dela e só dela; sem título não salva", async () => {
  const a = await abrirEstudo();
  a.ctx.openSectionEditModal("s1");
  assert.deepEqual([a.el("section-edit-title").value, a.el("section-edit-keypoints").value], ["Um", "k1\nk2"]);
  a.preencher({ "section-edit-title": " ", "section-edit-summary": "x" });
  await a.ctx.saveSectionEdit();
  assert.deepEqual(await a.guardado(), papel());
  a.preencher({ "section-edit-title": "Novo", "section-edit-summary": " texto ", "section-edit-keypoints": "a\n\n b " });
  await a.ctx.saveSectionEdit();
  const [um, dois] = (await a.guardado()).sections;
  assert.deepEqual([um.title, um.summary, um.key_points, dois], ["Novo", "texto", ["a", "b"], papel().sections[1]]);
});

/* ---------- grifos ---------- */

test("o grifo é reencontrado pelo texto: no lugar, deslocado, em outro ponto-chave e o mais perto", async () => {
  const { ctx } = await abrirEstudo();
  ctx.getSecVisibleTextNodes = (el) => [{ nodeValue: el.texto }];
  const campo = (secHlScope, texto) => ({ dataset: { secId: "s1", secHlScope }, texto });
  const achar = (hl, ...campos) => { const r = ctx.locateSecHighlight({ secId: "s1", ...hl }, campos); return r && [r.el.dataset.secHlScope, r.start, r.el.texto.slice(r.start, r.end)]; };
  const gato = { scope: "summary", start: 2, end: 6, text: "gato" };
  assert.deepEqual(achar(gato, campo("summary", "O gato subiu")), ["summary", 2, "gato"]);
  assert.deepEqual(achar(gato, campo("summary", "Naquele dia o gato subiu")), ["summary", 14, "gato"]);
  assert.deepEqual(achar({ ...gato, start: 20, end: 24 }, campo("summary", "gato e depois outro gato")), ["summary", 20, "gato"]);
  assert.deepEqual(achar({ scope: "kp-1", start: 0, end: 2, text: "k2" }, campo("kp-0", "k2")), ["kp-0", 0, "k2"]);
  assert.deepEqual(achar({ scope: "summary", start: 0, end: 7, text: "um dois" }, campo("summary", "x um  dois")), ["summary", 2, "um  dois"]);
  assert.equal(achar(gato, campo("summary", "O cão")), null, "sem o trecho, não marca outra coisa");
  assert.equal(achar({ ...gato, scope: "dd-1" }, campo("dd-1", "nada"), campo("summary", "O gato")), null, "o de um aprofundamento não vai para a seção");
});

test("grifar, mudar a cor e o comentário e apagar", async () => {
  const a = await abrirEstudo(), grifos = async () => (await a.estado()).section_highlights;
  a.ctx.getSelection = () => ({ removeAllRanges() {} });
  a.APP.pendingSecSelection = { secId: "s1", scope: "summary", start: 2, end: 6, text: "gato" };
  await a.ctx.commitSectionHighlight(false, "green");
  const [{ id, color, text, start }] = await grifos();
  assert.deepEqual([color, text, start, a.APP.pendingSecSelection], ["green", "gato", 2, null]);
  a.ctx.openSectionHighlightModal(id);
  a.APP.editingSecHighlightColor = "pink";
  a.preencher({ "sec-hl-comment": " nota " });
  await a.ctx.saveSectionHighlightModal();
  assert.deepEqual((await grifos()).map((h) => [h.color, h.comment]), [["pink", "nota"]]);
  a.ctx.openSectionHighlightModal(id);
  await a.ctx.deleteEditingSectionHighlight();
  assert.deepEqual(await grifos(), []);
});

test("se o trecho grifado sai do texto, o app pergunta antes de apagar; se só mudou de lugar, não", async () => {
  const hl = { id: "h", secId: "s1", scope: "summary", start: 2, end: 6, text: "gato", color: "yellow" };
  for (const [resumo, resposta, perguntas, sobra] of [["Hoje o gato subiu", null, 0, 1], ["O cão subiu", null, 1, 1], ["O cão subiu", "primary", 1, 0]]) {
    const a = await abrirEstudo({ states: [{ paper_id: "p1", section_highlights: [hl] }] });
    a.responder(resposta);
    a.ctx.openSectionEditModal("s1");
    a.preencher({ "section-edit-summary": resumo });
    await a.ctx.saveSectionEdit();
    assert.deepEqual([a.perguntas.length, (await a.estado()).section_highlights.length], [perguntas, sobra], resumo);
  }
});

/* ---------- aprofundamentos ---------- */

test("escrever grava sozinho, e Salvar conclui", async () => {
  const a = await abrirEstudo();
  a.ctx.openDeepDiveEditModal("s1");
  a.preencher({ "dd-edit-title": "T", "dd-edit-content": "parte" });
  await a.esperar(1100);
  assert.deepEqual((await dives(a)).map((d) => d.content), ["parte"]);
  a.preencher({ "dd-edit-content": "parte e fim" });
  await a.ctx.saveDeepDiveEdit();
  const lista = await dives(a);
  assert.deepEqual([lista.length, lista[0].title, lista[0].content, a.el("deep-dive-edit-modal").classList.contains("hidden")], [1, "T", "parte e fim", true]);
});

test("fechar no X, ou por fora, guarda até a última letra; Cancelar volta ao que havia", async () => {
  const fechar = { X: (a) => a.clicar(a.el("deep-dive-edit-modal").querySelector('[aria-label="Fechar editor de aprofundamento"]')), "por fora": (a) => a.ctx.closeModal("deep-dive-edit-modal"), Cancelar: (a) => a.clicar(a.botaoDa("deep-dive-edit-modal", "Cancelar")) };
  for (const [como, fn] of Object.entries(fechar)) {
    const a = await abrirEstudo({ papers: [comDives([dive("d1")])] });
    a.ctx.openDeepDiveEditModal("s1", "d1");
    a.preencher({ "dd-edit-content": "meio" });
    await a.esperar(1100);
    a.preencher({ "dd-edit-content": "meio e fim" });
    await fn(a);
    await a.esperar(1500);
    assert.deepEqual(await dives(a), [{ ...dive("d1"), content: como === "Cancelar" ? "Cd1" : "meio e fim" }], como);
  }
  const a = await abrirEstudo();
  a.ctx.openDeepDiveEditModal("s1");
  a.preencher({ "dd-edit-title": "novo" });
  await a.esperar(1100);
  await fechar.Cancelar(a);
  await a.esperar(1500);
  assert.deepEqual(await dives(a), [], "Cancelar também desfaz um que nasceu ali");
});

test("dentro de outro: aparece embaixo do pai, não pode entrar em si mesmo nem num filho", async () => {
  const a = await abrirEstudo({ papers: [comDives([dive("a"), dive("b", "a"), dive("c", "b"), dive("solto", "sumiu")])] });
  const h = a.aba("secoes");
  for (const id of ["a", "b", "c", "solto"]) assert.ok(h.includes(`>T${id}<`), id);
  assert.ok(a.html.querySelector('[data-dd-card="a"]').querySelector('[data-dd-card="c"]'));
  assert.equal(a.html.querySelector('[data-dd-card="a"]').querySelector('[data-dd-card="solto"]'), null);
  a.ctx.openDeepDiveEditModal("s1", "a");
  assert.deepEqual(a.el("dd-edit-parent").querySelectorAll("option").map((o) => o.value), ["", "solto"]);
  a.preencher({ "dd-edit-parent": "c" });
  await a.ctx.saveDeepDiveEdit();
  assert.equal((await dives(a))[0].parentId, undefined);
});

test("excluir leva os de dentro e avisa quantos; mudar a ordem troca só entre irmãos", async () => {
  const a = await abrirEstudo({ papers: [comDives([dive("a"), dive("a1", "a"), dive("b"), dive("a2", "a")])] });
  await a.ctx.moveSectionDeepDive("s1", "a2", -1);
  assert.deepEqual((await dives(a)).map((d) => d.id), ["a", "a2", "b", "a1"]);
  await a.ctx.moveSectionDeepDive("s1", "a", -1);
  assert.deepEqual((await dives(a)).map((d) => d.id), ["a", "a2", "b", "a1"], "o primeiro não sobe");
  a.ctx.deleteSectionDeepDive("s1", "a");
  assert.match(a.el("confirm-modal-text").textContent, /seus 2 aprofundamento/);
  await a.clicar(a.el("confirm-modal-btn"));
  assert.deepEqual(await dives(a), [dive("b")]);
});

test("imagem no aprofundamento vai para o depósito, e o texto guarda só o endereço dela", async () => {
  const a = await abrirEstudo(), salvas = [];
  a.ctx.ImageStore.save = async (id, data) => { salvas.push([id, data]); };
  a.ctx.openDeepDiveEditModal("s1");
  a.ctx.openDeepDiveImageModal();
  a.APP._ddImgDraft.items.push({ id: "ddimg_1", alt: 'a"b', dataUrl: "data:image/png;base64,AA", externalUrl: null }, { id: "u", alt: "U", dataUrl: "https://a.b/c.png", externalUrl: "https://a.b/c.png" });
  a.ctx.setDeepDiveImageLayout("row");
  await a.ctx.insertImagesIntoDeepDiveEditor();
  const texto = a.el("dd-edit-content").value;
  assert.deepEqual(plain(salvas), [["ddimg_1", "data:image/png;base64,AA"]]);
  assert.ok(texto.includes('class="dd-img-row dd-align-center"') && texto.includes('src="pd-asset://ddimg_1" alt="a&quot;b"') && texto.includes("https://a.b/c.png") && !texto.includes("base64"));
  assert.match(texto, /width: 47%/);
});
