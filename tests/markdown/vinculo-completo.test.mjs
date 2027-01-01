// O documento vinculado a um arquivo do computador, do começo ao fim: vincular, acompanhar, conflito, permissão, sumiço e desvincular.
//   node tests/markdown/vinculo-completo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirMarkdown, doc, estado } from "./mesa.mjs";

// Os arquivos do computador: { id: texto ou { status } }
function abrir(docs, arquivos = {}) {
  const esquecidos = [], respostas = [];
  let escolhido = null;
  const LinkedFile = {
    supported: () => true, hash: (text) => `#${text}`, allow: async (id) => { if (arquivos[id]?.status === "permissao") arquivos[id] = arquivos[id].text; return true; }, pick: async () => escolhido, pickMany: async () => [].concat(escolhido || []), unlink: (id) => esquecidos.push(id),
    read: async (id) => (id in arquivos ? (typeof arquivos[id] === "string" ? { status: "ok", text: arquivos[id], lastModified: 1 } : arquivos[id]) : { status: "sem-vinculo" })
  };
  const q = abrirMarkdown({ salvo: estado(docs), extras: { LinkedFile } }), { M } = q;
  M.askVersion = async () => respostas.shift() ?? null; // a janela que pergunta qual versão manter
  return { ...q, arquivos, esquecidos, responder: (...escolhas) => respostas.push(...escolhas), escolher: (file) => { escolhido = file; }, aberto: () => M.getActiveDoc(), situacao: () => M.linkInfo(M.getActiveDoc().id).status };
}
const vinculado = (content, extra) => doc("a", "A.md", content, null, { vinculo: { id: "arq", nome: "a.md", auto: true, base: `#${content}`, ...extra } });

test("o arquivo mudou: o documento acompanha, avisa e grava", async () => {
  const q = abrir([vinculado("um")], { arq: "dois" });
  await q.M.checkLink(q.aberto());
  assert.deepEqual([q.aberto().content, q.ta.value, q.situacao(), q.guardado().docs[0].content, q.avisos.length], ["dois", "dois", "ok", "dois", 1]);
  await q.M.checkLink(q.aberto());
  assert.equal(q.avisos.length, 1, "sem mudança, sem aviso");
});

test("com o automático desligado, só mostra que há versão nova, até a pessoa pedir", async () => {
  const q = abrir([vinculado("um", { auto: false })], { arq: "dois" });
  await q.M.checkLink(q.aberto());
  assert.deepEqual([q.aberto().content, q.situacao()], ["um", "ha-nova"]);
  await q.M.refreshLink(q.aberto());
  assert.deepEqual([q.aberto().content, q.situacao()], ["dois", "ok"]);
});

test("mudou aqui e no arquivo: nada é trocado, e cada resposta faz o que diz", async () => {
  const conflito = async (resposta) => {
    const q = abrir([vinculado("um")], { arq: "deles" });
    q.aberto().content = "meu";
    await q.M.checkLink(q.aberto());
    assert.deepEqual([q.aberto().content, q.situacao()], ["meu", "conflito"]);
    if (resposta) q.responder(resposta);
    await q.M.refreshLink(q.aberto());
    return q;
  };
  const depois = await conflito(null);
  assert.deepEqual([depois.aberto().content, depois.situacao()], ["meu", "conflito"]);
  const meu = await conflito("here");
  assert.deepEqual([meu.aberto().content, meu.situacao()], ["meu", "editado"]);
  await meu.M.checkLink(meu.aberto());
  assert.equal(meu.situacao(), "editado", "a pergunta não volta enquanto o arquivo não mudar");
  const deles = await conflito("file");
  assert.deepEqual([deles.aberto().content, deles.M.state.docs.length], ["deles", 1]);
  const ambos = await conflito("both");
  assert.deepEqual(ambos.M.state.docs.map((d) => [d.title, d.content]).join("|"), "A.md,deles|A (versão daqui).md,meu");
  assert.equal(ambos.guardado().docs.length, 2);
});

test("arquivo que sumiu, sem permissão ou de outro computador: o texto fica, e a situação é a certa", async () => {
  for (const [resposta, situacao] of [[{ status: "sumiu" }, "sumiu"], [{ status: "erro" }, "sumiu"], [{ status: "permissao" }, "permissao"], [undefined, "outro-computador"]]) {
    const q = abrir([vinculado("um")], resposta ? { arq: resposta } : {});
    await q.M.checkLink(q.aberto());
    assert.deepEqual([q.aberto().content, q.situacao(), !!q.aberto().vinculo], ["um", situacao, true]);
  }
  const q = abrir([vinculado("um")], { arq: { status: "permissao", text: "dois" } });
  await q.M.checkLink(q.aberto());
  await q.M.allowLink(q.aberto());
  assert.equal(q.aberto().content, "dois", "liberado o acesso, atualiza");
});

test("vincular: igual entra direto; diferente pergunta, e desistir não muda nem deixa rastro", async () => {
  const novo = async (conteudo, resposta) => {
    const q = abrir([doc("a", "A.md", conteudo)], { novo: "arquivo" });
    q.escolher({ id: "novo", name: "novo.md" });
    if (resposta) q.responder(resposta);
    await q.M.linkDoc(q.aberto());
    return q;
  };
  assert.equal((await novo("arquivo")).aberto().vinculo.nome, "novo.md");
  assert.equal((await novo("outro", "file")).aberto().content, "arquivo");
  const desistiu = await novo("outro");
  assert.deepEqual([desistiu.aberto().content, desistiu.aberto().vinculo, desistiu.esquecidos], ["outro", undefined, ["novo"]]);
});

test("desvincular ou excluir esquece o acesso só se nenhum outro documento o usa", () => {
  const dois = () => abrir([vinculado("um"), { ...vinculado("um"), id: "b", title: "B.md" }], { arq: "um" });
  const q = dois();
  q.M.unlinkDoc(q.aberto());
  assert.deepEqual([q.aberto().content, q.aberto().vinculo, q.esquecidos.length], ["um", undefined, 0]);
  q.M.deleteItem("doc", "b");
  q.confirmar();
  assert.deepEqual(q.esquecidos, ["arq"]);
});

test("a leitura que termina depois de trocar de projeto não escreve no outro", async () => {
  const q = abrir([vinculado("um")], { arq: "dois" });
  let solta;
  q.ctx.LinkedFile.read = () => new Promise((ok) => { solta = () => ok({ status: "ok", text: "dois", lastModified: 1 }); });
  const lendo = q.M.checkLink(q.aberto());
  q.M.leaveProject();
  q.agora.projeto = "p2";
  q.M.enterProject();
  solta();
  await lendo;
  assert.doesNotMatch(JSON.stringify(q.M.state), /"dois"/);
  assert.equal(q.avisos.length, 0, "nem avisa no projeto errado");
  assert.equal(q.guardado("p1")?.docs[0].content, "um");
});

test("importar pelo navegador que acompanha arquivos já deixa vinculado, e pula o que não abriu", async () => {
  const q = abrir([doc("a", "A.md", "x")], { i1: "um", i2: { status: "erro" } });
  q.escolher([{ id: "i1", name: "Um.txt" }, { id: "i2", name: "Dois.md" }]);
  await q.M.importLinked();
  assert.deepEqual([q.titulos(), q.aberto().content, q.aberto().vinculo.id, q.esquecidos], [["Um.md", "A.md"], "um", "i1", ["i2"]]);
});
