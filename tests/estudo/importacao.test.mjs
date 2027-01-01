// Importar documentos: novo, repetido, patch, malformado, fórmulas com a barra errada e backup. Nada que a pessoa criou pode sumir.
//   node tests/estudo/importacao.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { ABAS, abrirEstudo, papel, plain } from "./mesa.mjs";

test("documento novo entra, abre e conta o que trouxe", async () => {
  const a = await abrirEstudo({ papers: [] });
  assert.equal(await a.importar(papel()), "");
  assert.equal(a.APP.currentPaper.paper_id, "p1");
  assert.deepEqual(await a.guardado(), papel(), "gravado como veio");
  assert.match(a.avisos.at(-1)[0], /2 seção.*2 termo.*1 item.*2 flashcard/);
});

test("projeto em branco vazio dá lugar ao documento; com algo escrito, continua na biblioteca", async () => {
  const a = await abrirEstudo({ papers: [] });
  await a.ctx.createBlankProject({ quiet: true });
  await a.importar(papel());
  assert.deepEqual(a.ids(), ["p1"]);
  for (const campo of ["glossary", "flashcards", "technical_vault", "qa_log"]) {
    const b = await abrirEstudo({ papers: [] });
    await b.ctx.createBlankProject({ quiet: true });
    const { paper_id } = b.APP.currentPaper;
    b.APP.currentPaper[campo] = [{ id: "meu", term: "meu", question: "meu", label: "meu" }];
    await b.DB.savePaper(b.APP.currentPaper);
    await b.importar(papel());
    assert.equal((await b.guardado(paper_id))?.[campo][0].id, "meu", campo);
  }
});

test("documento que já existe: substituir, guardar como cópia ou cancelar", async () => {
  const novo = papel({ meta: { title: "Outra versão" } });
  for (const [resposta, ids, titulo] of [["primary", ["p1"], "Outra versão"], ["secondary", ["p1", "p1-copia"], "Artigo"], [null, ["p1"], "Artigo"]]) {
    const a = await abrirEstudo();
    a.responder(resposta);
    await a.importar(novo);
    assert.equal(a.perguntas.length, 1);
    assert.deepEqual([a.ids(), (await a.guardado()).meta.title], [ids, titulo], String(resposta));
  }
  const a = await abrirEstudo();
  a.responder("secondary");
  await a.importar(novo);
  await a.importar(novo);
  assert.deepEqual(a.ids(), ["p1", "p1-copia", "p1-copia-2"]);
  await a.importar(papel());
  assert.equal(a.perguntas.length, 2, "um arquivo idêntico ao guardado não pergunta");
});

test("a janela da pergunta: cada botão responde, Esc cancela, e ela volta ao normal depois", async () => {
  const a = await abrirEstudo(), janela = a.el("confirm-modal"), textos = () => janela.querySelectorAll("button").map((b) => b.textContent.trim()), antes = textos();
  a.perguntarDeVerdade();
  const abrir = () => a.ctx.askChoice({ title: "T", message: "M", primary: "Sim", secondary: "Outra" });
  for (const [botao, resposta] of [["Sim", "primary"], ["Outra", "secondary"], ["Cancelar", null]]) {
    const espera = abrir();
    await a.clicar(a.botaoDa("confirm-modal", botao));
    assert.equal(await espera, resposta);
    assert.deepEqual([textos(), janela.classList.contains("hidden")], [antes, true]);
  }
  const espera = abrir();
  a.ctx.closeModal("confirm-modal");
  await a.esperar(500);
  assert.equal(await espera, null);
  assert.deepEqual(textos(), antes);
});

test("o progresso continua quando o documento é importado de novo", async () => {
  const a = await abrirEstudo();
  await a.ctx.updateSectionStatus("s1", "understood");
  a.responder("primary");
  await a.importar(papel({ meta: { title: "Nova" } }));
  assert.equal(a.APP.currentUserState.section_status.s1, "understood");
});

/* ---------- patch ---------- */

const patch = async (operations, base = papel()) => { const { ctx } = await abrirEstudo(); return plain(ctx.applyPatchToPaper(base, { operations })); };

test("patch acrescenta e atualiza por id, sem tocar no resto nem no documento de entrada", async () => {
  const base = papel(), { updatedPaper: p, stats } = await patch({
    glossary_upsert: [{ id: "g1", meaning: "felino" }, { id: "g9", kind: "concept", term: "novo", meaning: "n" }], flashcards_upsert: [{ id: "f1", answer: "A1b" }], technical_vault_upsert: [{ id: "v1", label: "E" }],
    technical_vault_proof_upsert: [{ vault_id: "v1", proof: { steps: [{ title: "p" }] } }, { vault_id: "nada", proof: "x" }], qa_log_add: [{ id: "q1", question: "outra" }, { id: "q2", question: "nova", answer: "" }],
    overview_append: { contributions: ["c1", "c2"] }, overview_upsert: { argument_map_mermaid: "flowchart TD" }, sections_upsert: [{ id: "s1", summary: "novo" }, { section_id: "s3", title: "Três" }]
  }, base);
  assert.deepEqual(base, papel());
  assert.deepEqual([p.glossary.map((g) => g.meaning), p.glossary[0].term], [["felino", "taxa", "n"], "gato"]);
  assert.deepEqual([p.flashcards[0], p.flashcards.length], [{ id: "f1", level: "conceito", question: "Q1", answer: "A1b" }, 2]);
  assert.deepEqual([p.technical_vault[0].label, p.technical_vault[0].latex, p.technical_vault[0].proof.steps.length], ["E", "E=mc^2", 1]);
  assert.deepEqual([p.qa_log.map((q) => q.question), p.overview.contributions, p.overview.argument_map_mermaid], [["dúvida", "nova"], ["c1", "c2"], "flowchart TD"]);
  assert.deepEqual([p.sections[0].summary, p.sections[0].key_points, p.sections[2].id, p.sections[2].order], ["novo", ["k1", "k2"], "s3", 3]);
  assert.ok(stats.length >= 8);
});

test("patch em aprofundamentos: dentro de outro, atualizar, excluir e seção sem repetir os que já tem", async () => {
  const entradas = { sections_deep_dive_append: [{ section_id: "s1", entry: { id: "d1", title: "Pai", content: "x" } }, { section_id: "s1", entry: { id: "d2", title: "Filho", content: "y", parentId: "d1" } }] };
  const { updatedPaper: p } = await patch(entradas);
  assert.deepEqual(p.sections[0].deep_dive.map((d) => [d.id, d.parentId]), [["d1", undefined], ["d2", "d1"]]);
  const depois = (await patch({ sections_upsert: [{ id: "s1", title: "Novo" }], sections_deep_dive_upsert: [{ entry: { id: "d2", content: "z" } }], sections_deep_dive_delete: ["d1"] }, p)).updatedPaper.sections[0];
  assert.deepEqual(depois.deep_dive, [{ id: "d2", title: "Filho", content: "z", parentId: "d1" }]);
});

test("itens de patch sem id não se sobrescrevem, e o mesmo patch de novo não duplica", async () => {
  const ops = { glossary_upsert: [{ kind: "concept", term: "A", meaning: "1" }, { kind: "concept", term: "B", meaning: "2" }], flashcards_upsert: [{ question: "x", answer: "1" }, { question: "y", answer: "2" }], qa_log_add: [{ question: "m" }, { question: "n" }] };
  const { updatedPaper: p } = await patch(ops), { updatedPaper: q } = await patch(ops, p);
  assert.deepEqual([p.glossary.length, p.flashcards.length, p.qa_log.length], [4, 4, 3]);
  assert.ok([...p.glossary, ...p.flashcards, ...p.qa_log].every((i) => i.id));
  assert.deepEqual([q.glossary.length, q.flashcards.length, q.qa_log.length], [4, 4, 3]);
});

test("patch de um documento que não existe avisa e não grava nada", async () => {
  const a = await abrirEstudo();
  assert.equal(await a.importar({ type: "patch", paper_id: "outro", operations: {} }), "Falha ao importar");
  assert.match(a.el("import-error-msg").textContent, /não encontrado na biblioteca/);
  assert.deepEqual(a.ids(), ["p1"]);
  for (const ruim of ["", "{", "[]", '{"a":1}', '{"type":"x"}', '{"type":"init"}']) assert.notEqual(await a.importar(ruim), "", JSON.stringify(ruim));
});

/* ---------- documento malformado ---------- */

test("documento malformado abre em todas as abas, sem perder o que dá para aproveitar", async () => {
  const casos = {
    "contribuições em texto": [{ overview: { tldr: "a", contributions: "uma\nduas" } }, (p) => p.overview.contributions, ["uma", "duas"]], "pontos-chave em texto": [{ sections: [{ id: "s1", title: "A", summary: "x", key_points: "um só" }] }, (p) => p.sections[0].key_points, ["um só"]],
    "sem as partes": [{ overview: undefined, results: undefined, meta: undefined, sections: undefined, flashcards: undefined }], "item nulo": [{ glossary: [null, { id: "g", kind: "concept", term: "t", meaning: "m" }] }, (p) => p.glossary.map((g) => g.term), ["t"]],
    "lista que é objeto": [{ flashcards: { a: { question: "q", answer: "r" } } }, (p) => p.flashcards.map((c) => c.question), ["q"]], "texto que é objeto": [{ sections: [{ id: "s1", title: 3, summary: { a: 1 } }] }, (p) => p.sections[0].title, "3"],
    "ligações em texto": [{ technical_vault: [{ id: "v", kind: "equation", label: "a", related_glossary_ids: "g1, g2" }] }, (p) => p.technical_vault[0].related_glossary_ids, ["g1", "g2"]], "prova em texto": [{ technical_vault: [{ id: "v", kind: "equation", label: "a", proof: { assumptions: "h", steps: "p" } }] }, (p) => [p.technical_vault[0].proof.assumptions, p.technical_vault[0].proof.steps[0].explanation], [["h"], "p"]],
    "sem ids": [{ flashcards: [{ question: "1", answer: "" }, { question: "2", answer: "" }] }, (p) => new Set(p.flashcards.map((c) => c.id)).size, 2], "ids em número": [{ sections: [{ id: 7, title: "A", summary: "x" }], qa_log: [{ id: 1, question: "q", answer: "", section_ref: 7 }] }, (p) => [p.sections[0].id, p.qa_log[0].section_ref], ["7", "7"]]
  };
  for (const [nome, [extra, ver, quer]] of Object.entries(casos)) {
    const a = await abrirEstudo({ papers: [papel(extra)] });
    for (const aba of ABAS) assert.doesNotThrow(() => a.aba(aba), `${nome}, em ${aba}`);
    if (ver) assert.deepEqual(plain(ver(a.APP.currentPaper)), quer, nome);
  }
  const novo = await abrirEstudo({ papers: [] });
  assert.equal(await novo.importar(papel({ overview: { tldr: "a", contributions: "uma" } })), "");
  assert.deepEqual((await novo.guardado()).overview.contributions, ["uma"], "importado, já vai consertado para o banco");
  const { ctx } = await abrirEstudo();
  assert.equal(JSON.stringify(ctx.normalizePaper(papel())), JSON.stringify(papel()), "um documento bem formado sai igual");
});

test("estado antigo ou incompleto funciona, e status desconhecido vira A ler", async () => {
  for (const estado of [{}, { section_status: { s1: "feito" } }, { flashcard_progress: null, glossary_groups: {}, section_highlights: "x" }]) {
    const a = await abrirEstudo({ states: [{ paper_id: "p1", ...estado }] });
    for (const aba of ABAS) assert.doesNotThrow(() => a.aba(aba), `${JSON.stringify(estado)}, em ${aba}`);
    await a.ctx.rateFlashcard("f1", "quase");
    await a.ctx.updateSectionStatus("s2", "understood");
    assert.deepEqual([(await a.estado()).flashcard_progress.f1.rating, (await a.estado()).section_status.s2], ["quase", "understood"]);
  }
});

/* ---------- barras das fórmulas ---------- */

// Um documento com este trecho cru no resumo da primeira seção, como a IA o escreveria no JSON
const cru = (trecho) => JSON.stringify(papel()).replace("O gato subiu no telhado", () => trecho);
const resumo = async (trecho, resposta) => { const a = await abrirEstudo({ papers: [] }); a.responder(resposta); const erro = await a.importar(cru(trecho)); return [erro || a.APP.currentPaper.sections[0].summary, a.perguntas.length]; };

test("fórmula com uma barra só: pergunta, corrige ou importa como está; o que está certo não pergunta", async () => {
  assert.deepEqual(await resumo("$\\theta + \\nu$ e \\frac{a}{b}\\nfim", "primary"), ["$\\theta + \\nu$ e \\frac{a}{b}\nfim", 1]);
  assert.deepEqual(await resumo("$\\theta$", "secondary"), ["$\theta$", 1]);
  for (const [certo, quer] of [["$\\\\theta$", "$\\theta$"], ["O valor é\\nu = 2\\to fim", "O valor é\nu = 2\to fim"], ["R$ 5\\nou R$ 6", "R$ 5\nou R$ 6"]]) assert.deepEqual(await resumo(certo, null), [quer, 0], certo);
  const a = await abrirEstudo({ papers: [] });
  a.responder(null);
  await a.importar(cru("$\\theta$"));
  assert.deepEqual(a.ids(), [], "cancelar não importa");
});

test("campos que são LaTeX puro também são conferidos: latex, símbolo do Glossário e enunciado da prova", async () => {
  const { ctx } = await abrirEstudo();
  const doc = JSON.parse('{"glossary":[{"kind":"symbol","term":"\\theta_{\\nu}"},{"kind":"concept","term":"x\\nu"}],"technical_vault":[{"latex":"\\rho","proof":{"statement":"\\tau","steps":[{"latex":"\\times"}]}}]}');
  assert.equal(ctx.silentLatex(doc), 5);
  ctx.silentLatex(doc, true);
  assert.deepEqual([doc.glossary.map((g) => g.term), doc.technical_vault[0].latex, doc.technical_vault[0].proof.statement, doc.technical_vault[0].proof.steps[0].latex], [["\\theta_{\\nu}", "x\nu"], "\\rho", "\\tau", "\\times"]);
});

test("o botão do erro de sintaxe conserta só o que o JSON recusa, sem estragar as barras certas", async () => {
  const a = await abrirEstudo({ papers: [] }), texto = cru("$\\\\Delta e \\Omega e \\underline{x}$\\nfim");
  assert.equal(await a.importar(texto), "Erro de sintaxe JSON");
  assert.equal(a.el("import-escape-action").classList.contains("hidden"), false, "o botão aparece");
  a.ctx.applyAutoEscapeLatex();
  assert.equal(JSON.parse(a.el("import-textarea").value).sections[0].summary, "$\\Delta e \\Omega e \\underline{x}$\nfim");
});

test("backup não é conferido nem mudado: código com quebra de linha volta igual", async () => {
  const textos = ["int main() {\nu = 3;\n\to = 5;\n}", "$\nu$", "\\frac{a}{b}"], a = await abrirEstudo();
  let veio;
  a.ctx.restoreBackupPayload = async (p) => { veio = plain(p); return []; };
  assert.equal(await a.importar({ type: "backup", textos }), "");
  assert.deepEqual([veio.textos, a.perguntas.length], [textos, 0]);
});
